// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce qu'une ligne du feed territoire dit de la diffusion de ses observations (story
 * `backlog-sensibilite-7`). Module pur, sans `pool` : importé par les routes (fragment SQL) et par
 * les Client Components (lecture des lignes).
 *
 * Trois mesures par ligne du feed (zone × an × mois × `cd_ref`), lues sur les VMs zonales :
 *   - `Nb Obs`           toutes les observations que la zone liste ;
 *   - `Nb Obs Diluees`   dont celles qu'elle ne connaît qu'à l'échelle d'une unité de diffusion
 *                        (commune, maille 5 ou 10 km) : non localisées précisément ;
 *   - `Nb Obs Signalees` dont celles dont l'unité DÉBORDE de la zone. Une unité contenue dans la
 *                        zone (grain `commune` sur sa commune ou son EPCI, `maille10` sur sa maille)
 *                        dit une observation bien faite ici : diluée, pas signalée.
 * `Nb Obs - Nb Obs Signalees` est exactement le nombre d'observations faites dans la zone.
 * S'y ajoutent `Grain Dilue`, le grain le plus fin des diluées (contenues comprises), et `Grains
 * Signales` (story `backlog-diffusion-etiquette-compte`), le masque des grains des seules signalées.
 *
 * ⚠️ Repli : un feed CSV statique, ou une VM construite avant la couche de diffusion, ne porte pas
 * ces champs. Ils valent alors 0 et `null` : toutes les observations sont précises, ce qui est
 * vrai d'une VM construite depuis la source, et l'écran est celui d'avant la story. Jamais une
 * étiquette, un compteur ni une trame inventés.
 *
 * Les grains se lisent ici, jamais ne se déduisent d'une surface : la règle de grille vit dans la
 * couche (`diffusion.unite_zone`). Le grain `departement` n'atteint aucune zone des VMs
 * (contenance) : il n'est jamais une valeur de `Grain Dilue`.
 */
import type { PhenoMoisInsee, SyntheseInsee } from '@/types'

/** Les grains de dilution qu'une zone peut recevoir, du plus fin au plus large. */
export const GRAINS_DILUTION = ['commune', 'maille5', 'maille10'] as const

export type GrainDilution = (typeof GRAINS_DILUTION)[number]

export function estGrainDilution(v: unknown): v is GrainDilution {
  return typeof v === 'string' && (GRAINS_DILUTION as readonly string[]).includes(v)
}

/** Le grain le plus fin d'une liste (une valeur inconnue est ignorée), `null` s'il n'y en a aucun. */
export function grainLePlusFin(grains: Iterable<unknown>): GrainDilution | null {
  let rang = Infinity
  for (const g of grains) {
    if (!estGrainDilution(g)) continue
    rang = Math.min(rang, GRAINS_DILUTION.indexOf(g))
  }
  return rang === Infinity ? null : GRAINS_DILUTION[rang]
}

const entierPositif = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/** Observations diluées de la ligne, bornées à `[0, Nb Obs]`. Champ absent : 0. */
export function nbDiluees(o: SyntheseInsee): number {
  return Math.min(entierPositif(o['Nb Obs Diluees']), entierPositif(o['Nb Obs']))
}

/** Observations signalées de la ligne, bornées à `[0, nbDiluees]`. Champ absent : 0. */
export function nbSignalees(o: SyntheseInsee): number {
  return Math.min(entierPositif(o['Nb Obs Signalees']), nbDiluees(o))
}

/**
 * Le filtre « Afficher : observées ici seulement » (décision D-R21, sens posé à la relecture du
 * 2026-10-11) : chaque ligne perd ses observations signalées, une ligne qui tombe à 0 disparaît.
 * Un taxon mixte reste donc listé avec ses seules observations faites ici, et toute mesure qui
 * lit le feed filtré (KPI, liste, graphiques) suit d'un coup. Les observations diluées contenues
 * restent : elles sont faites ici, seulement pas localisées finement.
 * Rend de nouveaux objets, jamais les lignes du store modifiées.
 */
export function retirerSignalees(rows: readonly SyntheseInsee[]): SyntheseInsee[] {
  const sortie: SyntheseInsee[] = []
  for (const o of rows) {
    const sig = nbSignalees(o)
    if (sig === 0) {
      sortie.push(o)
      continue
    }
    const nb = entierPositif(o['Nb Obs']) - sig
    if (nb <= 0) continue
    // `Grain Dilue` était le plus fin de TOUTES les diluées, signalées comprises : il est périmé
    // une fois celles-ci retirées. `null` plutôt qu'un grain plus fin que ce qui reste (l'export
    // dit alors `mixte`, jamais un grain inventé).
    sortie.push({ ...o, 'Nb Obs': nb, 'Nb Obs Diluees': nbDiluees(o) - sig, 'Nb Obs Signalees': 0, 'Grain Dilue': null })
  }
  return sortie
}

/** Somme des observations diluées d'un jeu de lignes déjà filtré (compteur sous les KPI). */
export function sommeDiluees(rows: readonly SyntheseInsee[]): number {
  return rows.reduce((s, o) => s + nbDiluees(o), 0)
}

/** Somme des observations signalées d'un jeu de lignes (le filtre « Afficher » a-t-il un effet ?). */
export function sommeSignalees(rows: readonly SyntheseInsee[]): number {
  return rows.reduce((s, o) => s + nbSignalees(o), 0)
}

/** Bit de chaque grain dans `grains_signales` (story `backlog-diffusion-etiquette-compte`, D2). */
export const BITS_GRAINS: Readonly<Record<GrainDilution, number>> = { commune: 1, maille5: 2, maille10: 4 }

/**
 * Les grains d'un masque `Grains Signales`, dans l'ordre de {@link GRAINS_DILUTION}. Un bit hors des
 * trois est ignoré ; une valeur qui n'est pas un entier positif ne cite aucun grain.
 */
export function decoderGrains(masque: unknown): GrainDilution[] {
  if (typeof masque !== 'number' || !Number.isInteger(masque) || masque <= 0) return []
  return GRAINS_DILUTION.filter((g) => (masque & BITS_GRAINS[g]) !== 0)
}

/**
 * Repli D4 : sans masque, le grain se lit dans `Grain Dilue`, le plus fin de TOUTES les diluées de
 * la ligne, contenues comprises. Il borne par en bas les grains des signalées : `maille10` les dit
 * exactement (c'est le plus large qu'une zone reçoive) ; un grain plus fin ouvre la fourchette
 * jusqu'à la maille 10 ; sans grain (incohérence), la fourchette entière. Jamais un grain inventé.
 */
function grainsDuRepli(grain: unknown): GrainDilution[] {
  const g = grainLePlusFin([grain])
  return g === null ? [...GRAINS_DILUTION] : GRAINS_DILUTION.slice(GRAINS_DILUTION.indexOf(g))
}

/** Ce que dit l'étiquette d'une ligne de la liste des espèces. */
export interface EtiquetteDiffusionLigne {
  /** Observations signalées du taxon (l'unité déborde de la zone) : le nombre de l'étiquette. */
  nbSignalees: number
  /** Toutes ses observations dans la zone, sous les mêmes filtres. */
  nbObs: number
  /** Les grains des signalées, dans l'ordre de {@link GRAINS_DILUTION}. */
  grains: GrainDilution[]
  /** `false` : lus par le repli D4 (VM sans `grains_signales`), une fourchette toujours vraie. */
  grainsExacts: boolean
  /** Aucune observation du taxon n'est faite ici : variante d'infobulle et tri D-R21. */
  toutesSignalees: boolean
}

/**
 * L'étiquette d'une ligne de la liste (les lignes du feed d'un `cd_ref`, sous les filtres actifs),
 * ou `null` : aucune observation signalée, pas d'étiquette.
 *
 * Story `backlog-diffusion-etiquette-compte` : tout taxon qui a une signalée a son étiquette, taxon
 * mixte compris (D5). Le critère négatif 10 du cadrage (« jamais de rétrogradation ni de promotion
 * de présence ») tient autrement (D8) : l'étiquette chiffre une part des observations, jamais la
 * présence du taxon. Un taxon mixte n'a jamais `toutesSignalees`, donc ni la variante d'infobulle
 * « aucune observation faite ici » ni le rang du tri D-R21, et son nombre n'est jamais son total.
 * Les diluées contenues ne comptent pas : elles sont faites ici, seulement pas localisées finement.
 */
export function etiquetteDiffusionLigne(rows: readonly SyntheseInsee[]): EtiquetteDiffusionLigne | null {
  let nbObs = 0
  let nbSig = 0
  let masque = 0
  let exacts = true
  const repli = new Set<GrainDilution>()
  for (const o of rows) {
    nbObs += entierPositif(o['Nb Obs'])
    const sig = nbSignalees(o)
    if (sig === 0) continue
    nbSig += sig
    const grains = decoderGrains(o['Grains Signales'])
    if (grains.length > 0) {
      for (const g of grains) masque |= BITS_GRAINS[g]
    } else {
      // Pas de masque (VM d'avant la colonne), ou masque nul malgré des signalées (incohérence).
      exacts = false
      for (const g of grainsDuRepli(o['Grain Dilue'])) repli.add(g)
    }
  }
  if (nbSig === 0) return null
  return {
    nbSignalees: nbSig,
    nbObs,
    grains: GRAINS_DILUTION.filter((g) => (masque & BITS_GRAINS[g]) !== 0 || repli.has(g)),
    grainsExacts: exacts,
    toutesSignalees: nbSig === nbObs,
  }
}

/** Valeur de la colonne `grain_diffusion` des exports de données : jamais vide (critère négatif 2). */
export type GrainDiffusionExport = 'precis' | GrainDilution | 'mixte'

/**
 * `precis` : aucune observation diluée ; le grain le plus fin : toutes diluées ; `mixte` : les
 * deux. Une ligne toute diluée dont le grain manque (incohérence de VM) sort en `mixte` : jamais
 * un grain inventé, jamais `precis` pour une observation qui ne l'est pas.
 */
export function grainDiffusionExport(rows: readonly SyntheseInsee[]): GrainDiffusionExport {
  let nb = 0
  let dil = 0
  for (const o of rows) {
    nb += entierPositif(o['Nb Obs'])
    dil += nbDiluees(o)
  }
  if (dil === 0) return 'precis'
  if (dil < nb) return 'mixte'
  return grainLePlusFin(rows.filter((o) => nbDiluees(o) > 0).map((o) => o['Grain Dilue'])) ?? 'mixte'
}

/**
 * Les mois (1 à 12) dont toutes les observations, sous les filtres actifs, sont non localisées
 * précisément (critère négatif 9 : jamais en plein). Un mois mixte reste plein. Un mois sans
 * observation n'est pas tramé.
 */
export function moisNonLocalises(rows: readonly SyntheseInsee[]): Set<number> {
  const parMois = new Map<number, { nb: number; dil: number }>()
  for (const o of rows) {
    const m = o['Mois Obs']
    if (m === undefined || m < 1 || m > 12) continue
    const c = parMois.get(m) ?? { nb: 0, dil: 0 }
    c.nb += entierPositif(o['Nb Obs'])
    c.dil += nbDiluees(o)
    parMois.set(m, c)
  }
  const sortie = new Set<number>()
  for (const [m, c] of parMois) if (c.nb > 0 && c.dil === c.nb) sortie.add(m)
  return sortie
}

/** Même règle sur le feed phénologique (`Nb Donnees`, `Nb Donnees Diluees`) des exports PDF. */
export function moisNonLocalisesPheno(rows: readonly PhenoMoisInsee[]): Set<number> {
  const parMois = new Map<number, { nb: number; dil: number }>()
  for (const o of rows) {
    const m = o['Mois Obs']
    const c = parMois.get(m) ?? { nb: 0, dil: 0 }
    const nb = entierPositif(o['Nb Donnees'])
    c.nb += nb
    c.dil += Math.min(entierPositif(o['Nb Donnees Diluees']), nb)
    parMois.set(m, c)
  }
  const sortie = new Set<number>()
  for (const [m, c] of parMois) if (m >= 1 && m <= 12 && c.nb > 0 && c.dil === c.nb) sortie.add(m)
  return sortie
}

// ── Côté serveur : lecture des VMs zonales ──────────────────────────────────────────────────

const LISTE_GRAINS_SQL = `ARRAY[${GRAINS_DILUTION.map((g) => `'${g}'`).join(', ')}]::text[]`

/**
 * Colonnes de dilution d'une lecture agrégée de VM zonale, pour un `SELECT … GROUP BY` : sommes,
 * et le grain le plus fin dans l'ordre de {@link GRAINS_DILUTION} (jamais `MIN(grain_dilue)`, qui
 * trierait par ordre alphabétique et rendrait `maille10` avant `maille5`).
 * Constantes du module seulement : aucune valeur venue d'une requête n'y entre.
 */
export const SQL_COLONNES_DILUTION_VM = `SUM(nb_obs_diluees)::int AS nb_obs_diluees,
        SUM(nb_obs_signalees)::int AS nb_obs_signalees,
        (${LISTE_GRAINS_SQL})[MIN(array_position(${LISTE_GRAINS_SQL}, grain_dilue))] AS grain_dilue`

/**
 * `grain_diffusion` d'une lecture agrégée de VM zonale (`GROUP BY` d'une zone) : même règle que
 * {@link grainDiffusionExport}, en SQL. Toute diluée sans grain (incohérence) : `mixte`.
 */
export const SQL_GRAIN_DIFFUSION_VM = `CASE
          WHEN SUM(nb_obs_diluees) = 0 THEN 'precis'
          WHEN SUM(nb_obs_diluees) < SUM(nb_obs) THEN 'mixte'
          ELSE COALESCE((${LISTE_GRAINS_SQL})[MIN(array_position(${LISTE_GRAINS_SQL}, grain_dilue))], 'mixte')
        END AS grain_diffusion`

/**
 * Premier repli de {@link SQL_GRAIN_DIFFUSION_VM} : une VM d'avant la story 7 porte `nb_obs_diluees`
 * (story 4) mais pas `grain_dilue`. Le grain est inconnu : `mixte` dès qu'une observation est
 * diluée, jamais `precis` pour une observation qui ne l'est pas.
 */
export const SQL_GRAIN_DIFFUSION_SANS_GRAIN = `CASE WHEN SUM(nb_obs_diluees) = 0 THEN 'precis' ELSE 'mixte' END AS grain_diffusion`

/** Dernier repli, sur une VM sans aucune colonne de dilution : construite depuis la source, tout est précis. */
export const SQL_GRAIN_DIFFUSION_SANS_COLONNES = `'precis'::text AS grain_diffusion`

/**
 * Palier de tête (story `backlog-diffusion-etiquette-compte`, D3) : les colonnes de la story 7 et les
 * grains des signalées, en OU de bits sur le `GROUP BY` (sans perte). Une VM construite avant la
 * colonne fait `42703` : la route retombe sur {@link SQL_COLONNES_DILUTION_VM}, l'étiquette sur le repli.
 */
export const SQL_COLONNES_DILUTION_VM_V5 = `${SQL_COLONNES_DILUTION_VM},
        bit_or(grains_signales)::int AS grains_signales`

/** Première colonne de dilution : celle des VMs construites par la story 4, sans les colonnes de la story 7. */
export const SQL_COLONNES_DILUTION_VM_V3 = `SUM(nb_obs_diluees)::int AS nb_obs_diluees`

/** `undefined_column` : la VM a été construite avant la story (ou avant la couche). */
export const PG_COLONNE_ABSENTE = '42703'

export function estColonneAbsente(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === PG_COLONNE_ABSENTE
}
