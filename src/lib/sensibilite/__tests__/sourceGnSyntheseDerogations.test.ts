// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique de la source (story `backlog-sensibilite-6a`, AC5, puis story
 * `backlog-sensibilite-5b`, AC5 ; D-R13 et D-R16 du cadrage).
 *
 * L'application ne lit plus la source : depuis la story 5b, chaque lecture d'observations passe
 * par la couche de diffusion (`src/lib/sensibilite/lectureObservations.ts`), et le compte
 * applicatif n'a plus le droit de lire `gn_synthese` (INV-012). Le cliquet de dérogations figées
 * de la story 6a (9 fichiers et 16 occurrences à sa création, 4 et 9 après la 5a) est vidé puis
 * supprimé ; la règle devient :
 *
 *   **aucune occurrence de `gn_synthese` ni de `cor_area_synthese` dans `src/`, commentaires
 *   compris.**
 *
 * Commentaires compris, parce qu'un commentaire qui nomme la source est la porte d'une requête qui
 * la lit : on le réécrit (« la source », « les observations brutes »), on ne le filtre pas. Les
 * fichiers de test sont exclus : ils nomment la source pour prouver son absence.
 *
 * Une seule exemption, de catalogue : `barriereSource.ts` passe le nom du schéma en PARAMÈTRE
 * d'une requête sur `pg_namespace`, pour vérifier que le compte ne peut pas lire la source. Elle
 * est réduite au littéral `'gn_synthese'`, une fois, jamais qualifié ; elle survit à cette story
 * (story 6a, AC5).
 *
 * Non-vacuité : le détecteur est prouvé sur une arborescence synthétique (lecture qualifiée,
 * commentaire JS, commentaire SQL dans un gabarit, JSDoc, JSX), et le scan voit au moins 500
 * fichiers de `src/`.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { describe, expect, it } from 'vitest'

const SRC_ROOT = path.resolve(__dirname, '../../..')

/** La seule exemption : le nom du schéma comme donnée du catalogue, jamais comme relation lue. */
export const EXEMPTION_CATALOGUE = 'src/lib/barriereSource.ts'

const MOTIF = /\b(?:gn_synthese|cor_area_synthese)\b/g

/** Extensions scannées : tout ce que `src/` porte de texte (code, styles, données, prose). */
const EXTENSIONS = /\.(?:[cm]?[jt]sx?|json|css|md|sql|txt|html)$/

function exclu(rel: string): boolean {
  return (
    rel.includes('__tests__/') ||
    rel.includes('__mocks__/') ||
    rel.startsWith('test/') ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel)
  )
}

function parcourir(dir: string): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...parcourir(full))
    else if (EXTENSIONS.test(e.name)) out.push(full)
  }
  return out
}

/** Occurrences de la source par fichier (`src/…`), sur le texte BRUT : commentaires compris. */
export function compterSource(racine = SRC_ROOT): { occurrences: Record<string, number>; fichiersVus: number } {
  const occurrences: Record<string, number> = {}
  let fichiersVus = 0
  for (const abs of parcourir(racine)) {
    const rel = path.relative(racine, abs).split(path.sep).join('/')
    if (exclu(rel)) continue
    fichiersVus++
    const n = (fs.readFileSync(abs, 'utf8').match(MOTIF) ?? []).length
    if (n) occurrences[`src/${rel}`] = n
  }
  return { occurrences, fichiersVus }
}

describe('garde de la source (story 5b, AC5) : zéro occurrence dans src/, commentaires compris', () => {
  const { occurrences, fichiersVus } = compterSource()

  it('aucun fichier de src/ ne nomme gn_synthese ni cor_area_synthese, hors exemption de catalogue', () => {
    const fautifs = Object.entries(occurrences)
      .filter(([f]) => f !== EXEMPTION_CATALOGUE)
      .map(([f, n]) => `${f} (${n})`)
    expect(
      fautifs,
      `Mention(s) de la source : ${fautifs.join(', ')}. Lire la couche par l'accesseur ` +
        '(src/lib/sensibilite/lectureObservations.ts) ; en commentaire, écrire « la source » ou « les observations brutes ».',
    ).toEqual([])
  })

  it('l’exemption de catalogue nomme la source une fois, en littéral, jamais qualifiée', () => {
    const brut = fs.readFileSync(path.join(SRC_ROOT, '..', EXEMPTION_CATALOGUE), 'utf8')
    expect(occurrences[EXEMPTION_CATALOGUE], `${EXEMPTION_CATALOGUE} : exemption sans occurrence, la retirer`).toBe(1)
    expect(brut).toContain("'gn_synthese'")
    expect(brut).not.toMatch(/\bgn_synthese\s*\./)
    expect(brut).not.toMatch(/\bcor_area_synthese\b/)
  })

  it('non-vacuité : le scan voit au moins 500 fichiers de src/', () => {
    expect(fichiersVus).toBeGreaterThanOrEqual(500)
  })

  it('bout en bout : le détecteur mord sur le code ET sur chaque forme de commentaire, ignore les tests', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'garde-source-'))
    try {
      fs.mkdirSync(path.join(tmp, '__tests__'))
      const ecrire = (nom: string, contenu: string) => fs.writeFileSync(path.join(tmp, nom), contenu)
      ecrire('lecture.ts', "const sql = 'SELECT 1 FROM gn_synthese.synthese s'")
      ecrire('commentaire.ts', '// lisait gn_synthese avant la couche\nconst a = 1')
      ecrire('gabarit.ts', 'const sql = `\n  SELECT 1 -- jointure cor_area_synthese retirée\n  FROM diffusion.obs_diffusion o`')
      ecrire('jsdoc.ts', '/**\n * Ancien SQL : gn_synthese.cor_area_synthese\n */\nexport const b = 2')
      ecrire('vue.tsx', 'export const V = () => <div>{/* gn_synthese en prose */}</div>')
      ecrire('propre.ts', "const sql = 'SELECT 1 FROM diffusion.obs_diffusion' // la source n'est jamais lue")
      ecrire(path.join('__tests__', 'x.test.ts'), "expect(sql).not.toContain('gn_synthese.synthese')")
      const { occurrences: o, fichiersVus: n } = compterSource(tmp)
      expect(o).toEqual({
        'src/lecture.ts': 1,
        'src/commentaire.ts': 1,
        'src/gabarit.ts': 1,
        'src/jsdoc.ts': 2,
        'src/vue.tsx': 1,
      })
      expect(n).toBe(6)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })
})
