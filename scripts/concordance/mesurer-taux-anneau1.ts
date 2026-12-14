// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * HARNAIS DE MESURE DU TAUX DE DÉCLENCHEMENT DE L'ANNEAU 1 (story `backlog-concordance-1-garde-ci`,
 * D-C1-6, AC12). Équivalent, pour cette garde, de `scripts/measure-trigger-rate.ts` : il rend la
 * décision « bloquant ou non » OPPOSABLE plutôt que remesurée au jugé.
 *
 * ⚠️ IL NE REJOUE PAS LA GARDE, IL REJOUE SA DÉTECTION. L'inventaire et les valves n'existaient
 * pas dans l'historique : on ne peut donc pas savoir si un commit passé AURAIT été vert. On mesure
 * ce qui, en régime établi, oblige un auteur à se prononcer : un commit déclenche l'anneau si
 * l'ENSEMBLE des routes qui servent un chiffre change entre son parent et lui (une route apparaît
 * ou se met à compter : il faut se prononcer ; une route disparaît ou cesse de compter : il faut
 * retirer son entrée). Une route modifiée qui compte toujours ne déclenche rien, et c'est voulu.
 *
 * Lecture : ni base, ni réseau. Chaque arbre est extrait par `git archive` dans un répertoire
 * temporaire (seuls `src/` et `scripts/create_web_mv*.sql`), puis lu par le module de la garde.
 *
 * Usage :
 *   npx tsx scripts/concordance/mesurer-taux-anneau1.ts [--n 60] [--ref main]
 */
import { execFileSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { etatDesRoutes, familleDeCles, motifDesCles } from './anneau1'

const RACINE = path.resolve(__dirname, '..', '..')

function git(args: string[], opts: { encoding?: 'buffer' } = {}): string {
  return execFileSync('git', args, { cwd: RACINE, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, ...opts }) as string
}

function arg(nom: string, defaut: string): string {
  const i = process.argv.indexOf(nom)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : defaut
}

/** Touche-t-il ce que la détection lit ? Sinon, l'ensemble ne peut pas changer. */
export function toucheLaDetection(fichiers: readonly string[]): boolean {
  return fichiers.some((f) => (/^src\//.test(f) && /\.tsx?$/.test(f)) || /^scripts\/create_web_mv.*\.sql$/.test(f))
}

const cache = new Map<string, Set<string> | null>()

/**
 * L'ensemble des routes qui servent un chiffre à un commit donné, ou `null` si l'arbre n'est pas
 * rejouable (pas de `scripts/`, pas de `src/`, aucun `create_web_mv*.sql` : famille vide). Un
 * vieux commit ne doit pas arrêter la mesure : il est sauté, et compté comme tel.
 */
function routesQuiComptent(sha: string): Set<string> | null {
  if (cache.has(sha)) return cache.get(sha)!
  try {
    return routesQuiComptentOuLeve(sha)
  } catch {
    cache.set(sha, null)
    return null
  }
}

function routesQuiComptentOuLeve(sha: string): Set<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `anneau1-${sha.slice(0, 8)}-`))
  try {
    const sql = git(['ls-tree', '--name-only', `${sha}:scripts`])
      .split('\n')
      .filter((f) => /^create_web_mv.*\.sql$/.test(f))
      .map((f) => `scripts/${f}`)
    const tar = execFileSync('git', ['archive', '--format=tar', sha, 'src', ...sql], {
      cwd: RACINE,
      maxBuffer: 512 * 1024 * 1024,
    })
    execFileSync('tar', ['-x', '-C', dir], { input: tar })
    const ens = new Set(
      etatDesRoutes(dir, motifDesCles(familleDeCles(dir)))
        .filter((e) => e.preuve)
        .map((e) => e.chemin)
    )
    cache.set(sha, ens)
    return ens
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

export interface Tir {
  sha: string
  sujet: string
  apparues: string[]
  disparues: string[]
}

function main() {
  const n = Number(arg('--n', '60'))
  const ref = arg('--ref', 'main')
  if (!Number.isInteger(n) || n < 1) {
    console.error(`--n attend un entier positif (reçu : ${arg('--n', '60')}).`)
    process.exit(2)
  }
  const shas = git(['rev-list', '--no-merges', `-n`, String(n), ref]).trim().split('\n').filter(Boolean)
  const tirs: Tir[] = []
  let rejoues = 0
  let sautes = 0
  for (const sha of shas) {
    const parent = git(['rev-list', '--parents', '-n', '1', sha]).trim().split(' ')[1]
    if (!parent) continue // commit racine : aucun « avant » à comparer
    const fichiers = git(['diff', '--name-only', parent, sha]).trim().split('\n').filter(Boolean)
    if (!toucheLaDetection(fichiers)) continue
    const avant = routesQuiComptent(parent)
    const apres = routesQuiComptent(sha)
    if (!avant || !apres) {
      sautes++
      continue
    }
    rejoues++
    const apparues = [...apres].filter((r) => !avant.has(r)).sort()
    const disparues = [...avant].filter((r) => !apres.has(r)).sort()
    if (apparues.length || disparues.length) {
      tirs.push({ sha: sha.slice(0, 8), sujet: git(['log', '-1', '--format=%s', sha]).trim(), apparues, disparues })
    }
  }
  const head = git(['rev-parse', '--short=8', ref]).trim()
  console.log(`Anneau 1, taux de déclenchement : ${tirs.length} commit(s) sur ${shas.length} non-merge de ${ref} (${head})`)
  console.log(`  ${rejoues} commit(s) touchaient src/**/*.ts(x) ou scripts/create_web_mv*.sql et ont été rejoués ; les autres ne peuvent pas déclencher.`)
  if (sautes) console.log(`  ⚠️ ${sautes} commit(s) non rejouable(s) (arbre sans DDL de vues ou sans src/), sautés.`)
  for (const t of tirs) {
    console.log(`  ${t.sha} ${t.sujet}`)
    for (const r of t.apparues) console.log(`      + ${r}`)
    for (const r of t.disparues) console.log(`      - ${r}`)
  }
  const taux = tirs.length / shas.length
  console.log(`  ⇒ ${(taux * 100).toFixed(1)} % ; seuil de D-C1-6 : 10 % (1 commit sur 10) ⇒ ${taux <= 0.1 ? 'BLOQUANT' : 'NON BLOQUANT, avec une date de re-décision'}`)
}

if (require.main === module) main()
