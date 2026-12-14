// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lanceur de la sonde de concordance. Story `backlog-concordance-0-harnais`.
 *
 *   npm run concordance                                   # mesure vivante, serveur http://localhost:3000
 *   npm run concordance -- --base-url https://…           # autre serveur (le code livré qu'on vérifie)
 *   npm run concordance -- --cache-revalide               # atteste la fraîcheur des lectures cachées
 *   npm run concordance -- --rejeu <releve.json>          # rejoue les paires sur un relevé archivé
 *   npm run concordance -- --json <répertoire>            # archive le rapport en JSON horodaté
 *
 * La CI garde le code, la sonde garde la donnée (D-C0-7) : ce lanceur ne tourne PAS en CI, n'est
 * PAS dans `/api/health`, et ne bloque aucun déploiement. Ce qu'il bloque : la déclaration qu'un
 * refresh est terminé (runbook 02), et une démonstration.
 *
 * Code de sortie : 0 tout vert ou non applicable ; 1 au moins un ROUGE ; 2 aucun rouge mais au
 * moins un INDÉTERMINÉ (rien n'est prouvé : relancer) ; 3 arrêt avant verdict (registre invalide,
 * arguments, relevé illisible, exception imprévue). ⛔ Une panne n'est JAMAIS un 1.
 *
 * ⛔ NON DESTRUCTIF : `SELECT` seuls, sur un pool dédié en lecture seule (`infra.ts`).
 */
import './env'
import fs from 'fs'
import path from 'path'
import type { PoolClient } from 'pg'
import { vm, DB_SCHEMA } from '@/lib/dbSchema'
import { resolvePerimetreRegnes, type PerimetreRegnes } from '@/lib/perimetreRegnesCore'
import { CLE_ADMIN_PERIMETRE_REGNES, SQL_RELATIONS_DU_SCHEMA, etatInstance, schemasLus, type EtatInstance } from './applicabilite'
import { raisonIndetermine } from './erreurs'
import { executerRejeu, executerVivant, type ResultatPaire } from './executer'
import { creerPoolSonde, fabriquerContexte } from './infra'
import { codeDeSortie, rendreRapport, type EnteteRapport } from './rapport'
import { chargerRegistre } from './registre'
import { indetermine, type DateIso, type Paire } from './types'
import { CLE_VERROU_DONNEES } from './verrou'

interface Arguments {
  readonly serveur: string
  readonly rejeu: string | null
  readonly json: string | null
  readonly cacheRevalide: boolean
}

const DRAPEAUX_A_VALEUR = ['--base-url', '--rejeu', '--json'] as const
const DRAPEAUX = new Set<string>([...DRAPEAUX_A_VALEUR, '--cache-revalide'])

/**
 * Arguments STRICTS : un drapeau inconnu ou sans valeur arrête au démarrage. Un `--rejeu` sans
 * chemin qui retomberait en silence sur le mode vivant mesurerait la base au lieu du relevé.
 */
export function lireArguments(argv: readonly string[]): Arguments {
  for (const a of argv) {
    if (a.startsWith('--') && !DRAPEAUX.has(a.split('=')[0])) throw new Error(`argument inconnu « ${a} »`)
  }
  const valeurDe = (drapeau: (typeof DRAPEAUX_A_VALEUR)[number]): string | null => {
    const egal = argv.find((a) => a.startsWith(`${drapeau}=`))
    const i = argv.indexOf(drapeau)
    if (!egal && i === -1) return null
    const v = egal ? egal.slice(drapeau.length + 1) : argv[i + 1]
    if (!v || v.startsWith('--')) throw new Error(`${drapeau} attend une valeur`)
    return v
  }
  const serveur = valeurDe('--base-url') ?? 'http://localhost:3000'
  let url: URL
  try {
    url = new URL(serveur)
  } catch {
    throw new Error(`--base-url invalide : « ${serveur} »`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`--base-url doit être en http(s) : « ${serveur} »`)
  return {
    serveur,
    rejeu: valeurDe('--rejeu'),
    json: valeurDe('--json'),
    cacheRevalide: argv.includes('--cache-revalide'),
  }
}

function aujourdhuiParis(): DateIso {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()) as DateIso
}

/** Toutes les paires INDÉTERMINÉES pour une même raison (base, verrou, catalogue illisibles). */
function toutesIndeterminees(paires: readonly Paire[], raison: string): ResultatPaire[] {
  return paires.map((p) => ({ id: p.id, question: p.question, verdict: indetermine(raison), lignes: 0, dureeMs: 0 }))
}

async function principal(): Promise<number> {
  const args = lireArguments(process.argv.slice(2))
  const paires = await chargerRegistre()
  const aujourdhui = aujourdhuiParis()
  const horodatage = new Date().toISOString()

  if (args.rejeu) {
    const releve: unknown = JSON.parse(fs.readFileSync(args.rejeu, 'utf8'))
    if (!releve || typeof releve !== 'object') throw new Error(`relevé ${args.rejeu} : un objet JSON est attendu`)
    const r = releve as { horodatage?: string; code_sha?: string; instance?: string; schema?: string }
    const resultats = executerRejeu(paires, releve, aujourdhui)
    const entete: EnteteRapport = {
      instance: r.instance ?? '(non déclarée par le relevé)',
      schema: r.schema ?? '(non déclaré par le relevé)',
      serveur: '(aucun : rejeu)',
      horodatage,
      mode: `REJEU de ${args.rejeu} (relevé du ${r.horodatage ?? '?'}, code ${r.code_sha ?? '?'}) : état archivé, pas l’état vivant`,
      verrou: 'sans objet (aucune base interrogée)',
      fraicheur: 'déclarée par chaque paire d’après le relevé',
    }
    return conclure(entete, resultats, paires, args)
  }

  const pool = creerPoolSonde()
  let client: PoolClient | null = null
  // Un objet, pas un `let` : il est écrit par l'écouteur d'erreur, que l'analyse de flux ne voit pas.
  const verrou = { tenu: false, perdu: null as string | null }
  try {
    try {
      client = await pool.connect()
    } catch (err) {
      const raison = `base injoignable : ${raisonIndetermine(err)}`
      return conclure(enteteVivant(args, horodatage, 'non tenté (base injoignable)'), toutesIndeterminees(paires, raison), paires, args)
    }
    // pg-pool retire son écouteur au checkout : sans celui-ci, la mort de la connexion qui tient
    // le verrou (tunnel coupé) lèverait une exception non capturée, sortie en code 1, lue « ROUGE ».
    client.on('error', (err) => {
      verrou.perdu ??= `connexion du verrou perdue pendant la mesure (${raisonIndetermine(err)})`
    })
    try {
      // AC9 : AVANT toute mesure, en `try` : la sonde n'attend jamais son tour.
      const r = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [CLE_VERROU_DONNEES])
      verrou.tenu = r.rows[0]?.ok === true
    } catch (err) {
      const raison = `verrou consultatif : la tentative a échoué (${raisonIndetermine(err)})`
      return conclure(enteteVivant(args, horodatage, 'tentative en échec'), toutesIndeterminees(paires, raison), paires, args)
    }
    const libelleVerrou = verrou.tenu
      ? `obtenu (pg_try_advisory_lock, clé ${CLE_VERROU_DONNEES})`
      : `NON obtenu (clé ${CLE_VERROU_DONNEES}) : refresh ou add_indexes.sql en cours`

    const requeteSql = async (texte: string, params: readonly unknown[]) =>
      (await pool.query(texte, params as unknown[])).rows as Record<string, unknown>[]
    let instance: EtatInstance = { schema: DB_SCHEMA, relations: new Map() }
    let perimetre: PerimetreRegnes = resolvePerimetreRegnes(null)
    if (verrou.tenu) {
      try {
        instance = await lireInstance(requeteSql)
      } catch (err) {
        const raison = `présence des relations illisible (${raisonIndetermine(err)}) : l’applicabilité ne peut pas être calculée`
        return conclure(enteteVivant(args, horodatage, libelleVerrou), toutesIndeterminees(paires, raison), paires, args)
      }
      perimetre = await lirePerimetre(requeteSql)
    }
    const memoPartage = new Map<string, Promise<unknown>>()

    let resultats = await executerVivant(
      paires,
      (paire) =>
        fabriquerContexte({
          serveur: args.serveur,
          schema: DB_SCHEMA,
          aujourdhui,
          perimetre,
          budget: paire.budgetLignes,
          requeteSql,
          memoPartage,
        }),
      { aujourdhui, verrouObtenu: verrou.tenu, instance, fraicheurAttestee: args.cacheRevalide }
    )

    // Le verrou était-il ENCORE tenu à la fin ? `pg_advisory_unlock` rend `false` sinon : la
    // session est morte, le serveur l'a libéré, et un refresh a pu démarrer pendant la mesure.
    if (verrou.tenu) {
      try {
        const r = await client.query<{ ok: boolean }>('SELECT pg_advisory_unlock($1) AS ok', [CLE_VERROU_DONNEES])
        if (r.rows[0]?.ok !== true) verrou.perdu ??= 'verrou plus tenu à la fin de la mesure'
      } catch (err) {
        verrou.perdu ??= `verrou invérifiable à la fin de la mesure (${raisonIndetermine(err)})`
      }
      verrou.tenu = false
    }
    const perdu = verrou.perdu
    if (perdu) {
      const raison = `${perdu} : un refresh a pu démarrer pendant la mesure, rien n’est prouvé`
      resultats = resultats.map((r) => (r.verdict.etat === 'NON_APPLICABLE' ? r : { ...r, verdict: indetermine(raison) }))
    }
    return conclure(enteteVivant(args, horodatage, perdu ? `${libelleVerrou}, puis PERDU` : libelleVerrou), resultats, paires, args)
  } finally {
    if (client) {
      if (verrou.tenu) await client.query('SELECT pg_advisory_unlock($1)', [CLE_VERROU_DONNEES]).catch(() => undefined)
      // Un client dont la connexion est morte est détruit, jamais rendu au pool.
      client.release(verrou.perdu ? true : undefined)
    }
    await pool.end().catch(() => undefined)
  }
}

function enteteVivant(args: Arguments, horodatage: string, verrou: string): EnteteRapport {
  return {
    instance: `${process.env.DB_NAME ?? '?'} sur ${process.env.DB_HOST ?? '?'}`,
    schema: DB_SCHEMA,
    serveur: args.serveur,
    horodatage,
    mode: 'vivant',
    verrou,
    fraicheur: args.cacheRevalide
      ? 'ATTESTÉE par l’opérateur (--cache-revalide : cache revalidé après le dernier refresh)'
      : 'non attestée : une divergence entre un côté caché et un côté direct est INDÉTERMINÉE, jamais ROUGE',
  }
}

async function lireInstance(
  requeteSql: (t: string, p: readonly unknown[]) => Promise<Record<string, unknown>[]>
): Promise<EtatInstance> {
  // Schéma applicatif et couche de diffusion : une paire peut exiger `diffusion.obs_diffusion` (D1).
  const rows = await requeteSql(SQL_RELATIONS_DU_SCHEMA, [schemasLus(DB_SCHEMA)])
  return etatInstance(DB_SCHEMA, rows as { schema: unknown; nom: unknown; peuplee: unknown }[])
}

/** Le périmètre de règnes, lu comme l'application le lit, repli « libre » comme elle (fail-open). */
async function lirePerimetre(
  requeteSql: (t: string, p: readonly unknown[]) => Promise<Record<string, unknown>[]>
): Promise<PerimetreRegnes> {
  try {
    const rows = await requeteSql(`SELECT value FROM ${vm('admin_config')} WHERE key = $1`, [CLE_ADMIN_PERIMETRE_REGNES])
    return resolvePerimetreRegnes(rows[0]?.value ?? null)
  } catch {
    return resolvePerimetreRegnes(null)
  }
}

function conclure(entete: EnteteRapport, resultats: readonly ResultatPaire[], paires: readonly Paire[], args: Arguments): number {
  console.log(rendreRapport(entete, resultats, paires))
  const code = codeDeSortie(resultats)
  if (args.json) {
    try {
      fs.mkdirSync(args.json, { recursive: true })
      const fichier = path.join(args.json, `concordance-${entete.horodatage.replace(/[:.]/g, '-')}.json`)
      // Les séries complètes ne s'archivent que pour les paires non vertes : pour un vert, le nombre
      // de points concordants suffit, et P2 en compte des milliers.
      const archive = resultats.map((r) => (r.verdict.etat === 'VERT' ? { ...r, mesures: undefined } : r))
      fs.writeFileSync(fichier, JSON.stringify({ entete, resultats: archive }, null, 2) + '\n')
      console.log(`\nArchivé : ${fichier}`)
    } catch (err) {
      // L'archive manquée se signale, elle ne remplace jamais le verdict (un ROUGE resterait 1).
      console.error(`[concordance] archive JSON non écrite : ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return code
}

/** Sortie APRÈS le vidage de stdout : sur un pipe (macOS), `process.exit` tronquerait le rapport. */
function terminer(code: number): void {
  process.exitCode = code
  process.stdout.write('', () => process.exit(code))
}

if (require.main === module) {
  // Filet : une exception imprévue est un ARRÊT (3), jamais un code 1 qui se lirait « ROUGE ».
  // Posé ici et non à l'import : les tests importent `lireArguments`.
  process.on('uncaughtException', (err) => {
    console.error(`[concordance] arrêt sur exception imprévue : ${err.message}`)
    terminer(3)
  })
  principal().then(terminer, (err) => {
    // Registre invalide, arguments, relevé illisible : arrêt AU DÉMARRAGE, règle nommée (AC5, AC10, AC14).
    console.error(`[concordance] arrêt : ${err instanceof Error ? err.message : String(err)}`)
    terminer(3)
  })
}
