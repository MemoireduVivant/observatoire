// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rapport des scripts d'ingestion enrichissement — helpers **purs** (story
 * backlog-instances-gbif-6, D-A6-3 et D-A6-8). Partagé par
 * `scripts/ingest_taxon_{media,repartition,descriptions}.ts` : un seul endroit, pas trois
 * copies.
 *
 *   - `formatCibleIngestion` : la ligne de tête qui dit DANS QUELLE BASE on écrit. Une
 *     variable exportée l'emporte en silence sur `.env.local` (qui pointe sur une autre base) :
 *     sans cette ligne, rien dans la sortie ne le disait. Jamais le mot de passe.
 *   - la ventilation `règne × (espèces | infraspécifiques | non-espèces)` : un taux global de 70 % peut masquer
 *     5 % chez les champignons, et les non-espèces (genres…) n'ont pas de photo iNat
 *     (`rank=species`) par construction — les mélanger ferait baisser le taux pour une raison
 *     qui n'est pas une défaillance de source.
 */

type EnvCible = Record<string, string | undefined>

/** Ligne de tête : `base@hôte:port`, rôle, schéma, table. ⛔ Jamais `DB_PASSWORD`. */
export function formatCibleIngestion(env: EnvCible, schema: string, table: string): string {
  const base = env.DB_NAME || '?'
  const hote = env.DB_HOST || '?'
  const port = env.DB_PORT || '5432'
  const role = env.DB_USER || '?'
  return `[cible] ${base}@${hote}:${port} · rôle ${role} · schéma ${schema} · table ${table}`
}

export type NatureTaxon = 'espèces' | 'infraspécifiques' | 'non-espèces' | 'nature inconnue'

/**
 * Même découpage que les fiches d'instance (`docs/instances/*.md`), pour que le taux lu en
 * fin de script se compare à celui qu'elles consignent (revue A6, 2026-09-25 : le script
 * comptait les infraspécifiques avec les espèces, 108/147 contre 87/92 dans la fiche) :
 *   - `cd_ref_sp = cd_ref` ⇒ espèce ;
 *   - `cd_ref_sp` renseigné et différent ⇒ infraspécifique (sous-espèce, variété…) ;
 *   - `cd_ref_sp` NULL ⇒ pas une espèce (genre, famille…) ;
 *   - `cd_ref_sp` `undefined` (colonne absente de la ligne lue) ⇒ on ne décide pas à sa place.
 * Comparaison par `Number()` : `pg` rend un `bigint` en chaîne.
 */
export function natureTaxon(row: { cd_ref?: number | string | null; cd_ref_sp?: number | string | null }): NatureTaxon {
  if (row.cd_ref_sp === undefined) return 'nature inconnue'
  if (row.cd_ref_sp === null) return 'non-espèces'
  if (row.cd_ref === undefined || row.cd_ref === null) return 'nature inconnue'
  return Number(row.cd_ref_sp) === Number(row.cd_ref) ? 'espèces' : 'infraspécifiques'
}

/** Libellé d'un règne vide ou absent du catalogue (jamais fusionné avec un vrai règne). */
export const REGNE_INCONNU = '(règne non renseigné)'

export type CompteurVentilation = 'traites' | 'apparies' | 'rejets'

interface Case {
  traites: number
  apparies: number
  rejets: number
}

export type Ventilation = Map<string, Case>

const SEP = '\u0000'
const LARGEUR_NATURE = 'nature inconnue'.length

export function creerVentilation(): Ventilation {
  return new Map()
}

export function noterVentilation(
  v: Ventilation,
  row: { regne?: string | null; cd_ref?: number | string | null; cd_ref_sp?: number | string | null },
  compteur: CompteurVentilation
): void {
  const regne = row.regne?.trim() || REGNE_INCONNU
  const cle = `${regne}${SEP}${natureTaxon(row)}`
  const c = v.get(cle) ?? { traites: 0, apparies: 0, rejets: 0 }
  c[compteur]++
  v.set(cle, c)
}

/** Une ligne par (règne, nature), triée : `appariés/traités (taux)` [+ rejets]. */
export function formatVentilation(v: Ventilation): string[] {
  if (v.size === 0) return ['   (aucun taxon traité)']
  const cles = [...v.keys()].sort((a, b) => a.localeCompare(b, 'fr'))
  const largeurRegne = Math.max(...cles.map((k) => k.split(SEP)[0].length))
  return cles.map((cle) => {
    const [regne, nature] = cle.split(SEP)
    const c = v.get(cle)!
    // Arrondi INFÉRIEUR : 199/200 ne doit pas s'afficher « 100 % », le rapport sert à voir les trous.
    const taux = c.traites > 0 ? Math.floor((c.apparies / c.traites) * 100) : 0
    const rejets = c.rejets > 0 ? ` · ${c.rejets} règne incohérent` : ''
    return `   ${regne.padEnd(largeurRegne)}  ${nature.padEnd(LARGEUR_NATURE)} : ${c.apparies}/${c.traites} (${taux} %)${rejets}`
  })
}
