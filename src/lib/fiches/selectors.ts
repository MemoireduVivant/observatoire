// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sélecteurs PURS du moteur fiche (Epic 15, story 15-6).
 *
 * Filtrage `AND inter-axes / OR intra-axe` de la matière `TerritoireBreakdownRow[]`
 * (sémantique IDENTIQUE au territoire via `isValueInFilter`), dérivation des valeurs
 * disponibles (années / mois / territoires — source temporelle unique D6 de 15-5),
 * et `deriveFiltreSansObservation` (état vide d'un filtre à 0 observation).
 *
 * Pur, zéro I/O, zéro React. Aucune mutation de `rows` / `state`.
 */
import { isValueInFilter } from '@/utils/filterHelpers'
import { taxoSubgroupCol, type TaxonRangSupra } from '@/lib/taxonRang'
import type { TerritoireBreakdownRow } from './territoiresQuery'
import type { ObservationFiltrableRow, StatutEspece } from './observationsFiltrablesQuery'
import type { FicheFilterState, TaxoFilterCol } from './types'
import type { LieuSelection } from './geoFilterParams'
import type { EspeceStatsKpi } from '@/types/fiche-espece'
import type { TaxonStatsKpi, TaxonStatutCubeEspece, TaxonEspeceItem, TaxonStructureEspece } from '@/types/fiche-taxon'
import { especeKey, addEspece } from '@/lib/especeComptable'
import { lrSeverityRank } from '@/lib/especeStatuts'
// Story `backlog-statuts-s2` — l'axe `listeRouge` porte une identité (type, sig, catégorie),
// plus un code nu. Le vocabulaire vit dans le module pur de S1, jamais ici.
import {
  cleStatutFiltrable,
  categorieDeCleStatut,
  statutFiltrableMatchAny,
  CLE_SANS_STATUT_LR,
} from '@/lib/statutsNomenclature'

/**
 * Contrat structurel MINIMAL lu par les prédicats du moteur fiche (story 17-5). Les
 * champs Phase 1 (lieu/mois/année) sont requis ; les colonnes grain-ligne (`cd_ref` +
 * taxo) sont OPTIONNELLES — l'UNION 15-5 (`TerritoireBreakdownRow`) ET le grain-ligne
 * 17-2 (`ObservationFiltrableRow`) y sont tous deux assignables. C'est ce qui permet à
 * `filterRows` d'être **un seul moteur instancié sur la matière adaptée** (la matière
 * Phase 1 ne porte pas les axes grain-ligne → ils ne s'y déclenchent jamais).
 */
export interface FicheFilterableRow {
  type_territoire: string
  code_zone: string
  an_obs: number
  mois_obs: number
  nb_obs: number
  cd_ref?: string
  /** [20-2b] Espèce repliée (sous-espèce → parente) — tout comptage passe par `especeKey()`
   *  (`src/lib/especeComptable.ts`). ⛔ JAMAIS `cd_ref_sp ?? cd_ref` : `null` (« pas une
   *  espèce ») et `undefined` (« feed sans la colonne ») ont des sens OPPOSÉS — INV-004. */
  cd_ref_sp?: string | null
  nom_valide?: string | null
  ordre?: string | null
  famille?: string | null
  classe?: string | null
  phylum?: string | null
  regne?: string | null
}

/**
 * Accesseurs INJECTÉS des axes grain-ligne (story 17-5). Le moteur reste **agnostique**
 * de la sémantique (rang de la fiche, lookup statut) : le consommateur fournit les
 * accesseurs via `ficheTaxoAccessor(rang)` / `makeStatutAccessors(statutsParEspece)`.
 * Absents (Phase 1 / fiche espèce dégénérée) ⇒ les prédicats correspondants ne
 * s'exécutent pas → matière filtrée BYTE-IDENTIQUE à 15-5 (non-régression AC-9).
 */
export interface FicheGrainPredicateOpts<R> {
  /**
   * Accesseur de l'axe taxo. Reçoit la COLONNE ciblée (`state.taxoCol`, story 18-9 Option B) :
   * `null`/absent ⇒ sous-niveau immédiat du rang (chemin dropdown 17-5) ; `'ordre'`/`'famille'`/…
   * ⇒ drill-down sur cette colonne. Le 2ᵉ paramètre est OPTIONNEL → un accesseur mono-colonne
   * historique `(row) => …` reste assignable (rétro-compat dure).
   */
  taxoAccessor?: (row: R, col?: TaxoFilterCol | null) => string | null
  listeRougeAccessor?: (row: R) => string | null
  /** Tags réglementaires présents sur la ligne (`['protege','znieff']`…). */
  statutReglementaireAccessor?: (row: R) => readonly string[]
  /** Accesseur de l'axe `groupe` (`group2_inpn`, story 18-9) — injecté, jamais structurel. */
  groupeAccessor?: (row: R) => string | null
}

/**
 * Normalise une valeur d'axe multi (scalaire | tableau | null) en tableau de chaînes.
 * Nécessaire au seul axe `listeRouge`, dont le matching ne passe plus par `isValueInFilter`
 * (story `backlog-statuts-s2` — voir le prédicat dans `filterRows`).
 */
function toFilterValues(v: string | string[] | null | undefined): string[] {
  if (v == null) return []
  return Array.isArray(v) ? v : [v]
}

/** `true` si l'axe est contraint (non null ET pas un tableau vide → jamais « tout exclure »). */
function axisActive(
  v: string | string[] | number | number[] | null | undefined,
): v is string | string[] | number | number[] {
  return v != null && (!Array.isArray(v) || v.length > 0)
}

/**
 * Filtre les lignes : AND entre axes (chaque axe contraint doit matcher), OR à
 * l'intérieur d'un axe (n'importe quelle valeur sélectionnée matche, via
 * `isValueInFilter`). Un axe `null` ne contraint pas → à l'état non filtré, retourne
 * TOUTES les lignes (invariant AC1bis : `sum === kpi.nb_obs`, support de la garde A.8).
 */
export function filterRows<R extends FicheFilterableRow>(
  rows: R[],
  state: FicheFilterState,
  opts: FicheGrainPredicateOpts<R> = {},
): R[] {
  return rows.filter((row) => {
    if (state.temporal !== null && !isValueInFilter(state.temporal, row.mois_obs)) return false
    if (state.geographic !== null && !isValueInFilter(state.geographic, row.code_zone)) return false
    // Story `backlog-filtres-especes-8` (AC1/AC5) : le type du lieu, quand l'état le porte, départage
    // un code présent sous deux types (une seule VM par sélection). Absent ⇒ le code seul, comme avant.
    if (state.geographic !== null && state.typeLieu && row.type_territoire !== state.typeLieu) return false
    // Axe année BORNE (prep-postEpic15-6) : plage `an_obs`, bornes ouvertes par null. Zéro
    // changement API — le grain `an_obs` est déjà dans la matière UNION (territoiresQuery).
    if (state.annee != null) {
      if (state.annee.min !== null && row.an_obs < state.annee.min) return false
      if (state.annee.max !== null && row.an_obs > state.annee.max) return false
    }
    // Axe année SET (prep-postepic16-10) : appliqué APRÈS la borne — OR intra-axe sur `an_obs`
    // (parité `temporal`/`geographic`). Vide (`[]`/absent) ⇒ aucune contrainte (invariant de
    // non-régression AC4 : `selectedAnnees:[]` ⇒ comportement strictement identique à avant).
    if (
      state.selectedAnnees != null &&
      state.selectedAnnees.length > 0 &&
      !isValueInFilter(state.selectedAnnees, row.an_obs)
    ) {
      return false
    }
    // ── Axes grain-ligne (story 17-5) — appliqués SEULEMENT si l'état les contraint ET
    // qu'un accesseur est fourni. Phase 1 (UNION, opts absent + état null) ⇒ jamais
    // exécutés → byte-identique 15-5. Un axe `single` (taxo) est porté par un `string[]`
    // 1-élément et filtré EXACTEMENT comme un multi via `isValueInFilter` (AC-9.4 :
    // sélecteur mode-agnostique).
    if (axisActive(state.taxo) && opts.taxoAccessor) {
      // Story 18-9 : la colonne ciblée (`state.taxoCol`) est passée à l'accesseur. Null ⇒
      // sous-niveau immédiat (dropdown 17-5) ; sinon drill-down sur la colonne du clic chart.
      const v = opts.taxoAccessor(row, state.taxoCol ?? null)
      if (v == null || !isValueInFilter(state.taxo as string[], v)) return false
    }
    if (axisActive(state.groupe) && opts.groupeAccessor) {
      // Axe `groupe` (story 18-9) — miroir EXACT du prédicat grain-ligne (mode-agnostique,
      // `isValueInFilter`). OR intra-axe (plusieurs groupes), AND inter-axes.
      const v = opts.groupeAccessor(row)
      if (v == null || !isValueInFilter(state.groupe as string | string[], v)) return false
    }
    if (axisActive(state.listeRouge) && opts.listeRougeAccessor) {
      // ⚠️ Story `backlog-statuts-s2` — **PAS `isValueInFilter` ici**, et c'est le seul axe
      // grain-ligne dans ce cas. Son égalité de chaîne comparerait un filtre « toutes portées »
      // (`'VU'`, ce qu'émet tout clic de graphique) à une clé de ligne portée (`'LRN|TERFXFR|VU'`)
      // et rendrait le filtre MUET : zéro espèce, aucune erreur, aucun test rouge naturel.
      // `statutFiltrableMatchAny` applique le joker de portée — champ `null` du FILTRE = non
      // contraint, champ `null` de la LIGNE = aucun joker (asymétrie voulue, cf. son JSDoc).
      const cle = opts.listeRougeAccessor(row)
      if (!statutFiltrableMatchAny(toFilterValues(state.listeRouge), cle)) return false
    }
    if (axisActive(state.statutReglementaire) && opts.statutReglementaireAccessor) {
      const tags = opts.statutReglementaireAccessor(row)
      const reglFilter = state.statutReglementaire as string | string[]
      if (!tags.some((t) => isValueInFilter(reglFilter, t))) return false
    }
    return true
  })
}

/**
 * Axe de filtre fiche tel qu'exposé par la barre (`src/lib/filterConfig.ts`,
 * `FICHE_FILTER_KEYS = ['lieu','mois','annee']`). Vocabulaire de la BARRE
 * (`lieu`/`mois`/`annee`) ≠ vocabulaire d'ÉTAT (`geographic`/`temporal`/`annee`) :
 * le mappage explicite ci-dessous est le SEUL point de traduction (testé).
 */
export type FicheFilterAxisName = 'lieu' | 'mois' | 'annee' | 'taxo' | 'liste_rouge' | 'statuts_regl' | 'groupe'

/** Axe (barre) → champ de `FicheFilterState`. Mappage explicite, vérifié en test. */
const AXIS_TO_FILTER_KEY: Record<FicheFilterAxisName, keyof FicheFilterState> = {
  lieu: 'geographic',
  mois: 'temporal',
  annee: 'annee',
  // Axes grain-ligne (story 17-5) — clé barre `liste_rouge`/`statuts_regl` (registre) →
  // champ d'état homonyme camelCase `listeRouge`/`statutReglementaire` (Q2).
  taxo: 'taxo',
  liste_rouge: 'listeRouge',
  statuts_regl: 'statutReglementaire',
  // Axe `groupe` (story 18-9) — clé registre `groupe` → champ d'état homonyme `groupe`.
  groupe: 'groupe',
}

/**
 * `filterRows` en EXCLUANT le prédicat d'UN axe (prep-postepic16-6, AC2/AC3 — P4).
 *
 * Une visu dont l'ABSCISSE *est* l'axe filtré s'auto-annule si on n'exclut pas cet
 * axe : la phéno filtrée par mois → un seul point. On neutralise donc l'axe de rendu
 * tout en appliquant les AUTRES axes.
 *
 * Réutilisée par la phéno (`axis='mois'`). Pour les charts d'axe année, préférer
 * `filterRowsExcludingYearSelection` (prep-postepic16-10) qui GARDE la borne `annee`
 * tout en neutralisant uniquement le SET cliqué. Si `axis='annee'` est passé ici, les
 * DEUX parties de l'axe année (`annee` borne + `selectedAnnees` set) sont neutralisées
 * — comportement sûr mais plus restrictif que `filterRowsExcludingYearSelection`.
 * Pur, ne mute pas.
 */
export function filterRowsExcludingAxis<R extends FicheFilterableRow>(
  rows: R[],
  state: FicheFilterState,
  axis: FicheFilterAxisName,
  opts: FicheGrainPredicateOpts<R> = {},
): R[] {
  if (axis === 'annee') {
    // prep-postepic16-10 : l'axe année est DOUBLE (borne `annee` + set `selectedAnnees`) —
    // neutraliser les deux. Pour les charts d'axe année, préférer `filterRowsExcludingYearSelection`
    // qui garde la borne et n'exclut que le set.
    return filterRows(rows, { ...state, annee: null, selectedAnnees: [] }, opts)
  }
  // Mode-AGNOSTIQUE (AC-9.4) : neutraliser un axe `single` (taxo) ou `multi` revient à
  // poser son champ d'état à `null` — le sélecteur ne consulte NI `mode` NI `availableAxes`.
  return filterRows(rows, { ...state, [AXIS_TO_FILTER_KEY[axis]]: null }, opts)
}

/**
 * `filterRows` en EXCLUANT le seul SET d'années (`selectedAnnees`), tout en GARDANT la
 * BORNE `annee` (prep-postepic16-10, AC5 — corrige l'écart 1a « axe X part de 1973 »).
 *
 * Les charts dont l'ABSCISSE *est* l'année (`observationsAnnuelles` ET `accumulationObs`)
 * s'effondreraient si on appliquait le set cliqué (1 barre / 1 point). On neutralise donc le
 * SEUL set (le clic surligne, il ne re-dérive pas) — MAIS on garde la borne, qui CLIPPE l'axe
 * (« Depuis 2000 » → la courbe repart de 2000, pas de 1973). C'est la DIFFÉRENCE clé vs
 * `filterRowsExcludingAxis(…, 'annee')` (qui jetait la borne entière, bug latent fermé ici).
 *
 * Générique + opts (story 17-1, miroir EXACT de `filterRowsExcludingAxis`) : l'espèce
 * passe `TerritoireBreakdownRow[]` sans opts (axes grain-ligne jamais exécutés ⇒
 * byte-identique 16-10) ; le taxon passe `ObservationFiltrableRow[]` + les accesseurs
 * taxo/LR/réglementaire pour que ces axes s'appliquent à l'annuel/la richesse. Pur, ne mute pas.
 */
export function filterRowsExcludingYearSelection<R extends FicheFilterableRow>(
  rows: R[],
  state: FicheFilterState,
  opts: FicheGrainPredicateOpts<R> = {},
): R[] {
  return filterRows(rows, { ...state, selectedAnnees: [] }, opts)
}

/* ══════════════════════════════════════════════════════════════════════════════
 * SOURCE DES COMPTAGES D'OBSERVATIONS (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`)
 *
 * ⛔ UNE OBSERVATION N'EST PAS UN RATTACHEMENT. La matière de zone (`rows`, `obsFiltrables`) porte
 * `nb_obs` au grain `zone × an × mois (× cd_ref)` : une observation dont la géométrie touche deux
 * communes y a DEUX lignes. Sommer ces lignes sur UNE zone est exact ; les sommer sur toutes les
 * communes (ce que faisait l'ancien `ficheBaseUniverse` sans lieu) compte l'observation deux fois,
 * et pas uniformément dans le temps : la pente est fausse (INV-009). Mesuré le 2026-09-30 sur la
 * Bergeronnette printanière (3741) « depuis 2000 » : 15 848 affichés pour 12 629 observations.
 *
 * D'où DEUX matières, et UNE fonction qui choisit :
 *   - `zone_unique` (un lieu posé) : les lignes de zone, restreintes à ce lieu par `filterRows` ;
 *   - `distinct`   (aucun lieu)    : la matière SANS dimension zone, au même grain temporel et
 *                                    taxonomique (`cd_ref × an × mois`), où chaque observation
 *                                    n'occupe qu'une ligne. Elle s'additionne exactement sur
 *                                    `cd_ref`, l'année et le mois (0 observation portant deux
 *                                    `cd_ref`, mesuré), JAMAIS sur la zone.
 *
 * ⚠️ La décision ne dépend QUE de l'axe `geographic`. Ni `isFicheFilterEmpty` (serveur), ni les
 * `anyAxis` des bindings : deux prédicats qui ne s'accordent pas sur « quelle matière compter ? »
 * afficheraient deux chiffres contradictoires sur la même page.
 * ══════════════════════════════════════════════════════════════════════════════ */

/** Valeur des champs de zone d'une ligne de matière distincte : elle n'a PAS de zone. */
export const ZONE_ABSENTE = ''

/** D'où viennent les comptes d'observations sous cet état de filtre. */
export type SourceComptageObs = 'zone_unique' | 'distinct'

/**
 * ⛔ LA DÉCISION, écrite une fois (D2). Un lieu posé ⇒ `zone_unique` : la somme ne franchit
 * aucune frontière de zone, elle est exacte. Sinon ⇒ `distinct`.
 *
 * ⚠️ Plusieurs lieux d'UN type (lien typé `?type_lieu=com&lieu=a,b`, story
 * `backlog-filtres-especes-8`) restent sur la matière de zone : `filterRows` somme les zones
 * choisies (Q3 option A, même forme que la surcouche de
 * l'accueil). Une observation à cheval y compte une fois par lieu, et la barre de filtres le dit
 * (`MENTION_SOMME_LIEUX`). Le dédoublonnage depuis la source ne tient pas à froid (38,7 s mesurés).
 * Un lien SANS type est ramené à son premier code au parse (`parseFicheShareState`).
 */
export function sourceComptageObs(state: Pick<FicheFilterState, 'geographic'>): SourceComptageObs {
  const geoEmpty =
    state.geographic == null ||
    (Array.isArray(state.geographic) && state.geographic.length === 0)
  return geoEmpty ? 'distinct' : 'zone_unique'
}

/**
 * Univers de ZONE (comportement d'avant la story) — PRIVÉ au module.
 *
 * Sans lieu, restreint à `type_territoire === 'com'` (anti double-compte cross-VM, bug 3439 : une
 * même observation vit dans sa commune ET son EPCI ET sa ZNIEFF) ; avec lieu, garde tout (le lieu
 * épingle une zone). ⛔ Ses `nb_obs` sans lieu sont des RATTACHEMENTS de commune : il ne sert qu'à
 * compter des ZONES (`nb_communes`, `nb_zones`) et de repli quand la matière distincte manque.
 * ⛔ Ne pas l'exporter : un appelant qui compterait des observations dessus rétablirait la faute,
 * et la garde de câblage (`comptageSourceCablage.test.ts`) exige `ficheBaseUniverse` en tête de
 * tout filtrage hors de ce module.
 */
function universZone<R extends { type_territoire: string; an_obs: number }>(
  rows: R[],
  state: FicheFilterState,
  currentYear: number | undefined,
): R[] {
  const base = sourceComptageObs(state) === 'distinct' ? rows.filter((r) => r.type_territoire === 'com') : rows
  // Story 18-29 (AC3) — CHOKEPOINT de l'exclusion « année en cours » : `availableYears` (slider),
  // `filterRows`, KPI héritent tous de l'exclusion (D4 → pas de désync des deux étages P14).
  return excludeIncompleteYearRows(base, state, currentYear)
}

/**
 * Univers de référence des CHIFFRES re-dérivés (KPI / annuel / phéno / listes…) — prep-postepic16-6,
 * devenu le SÉLECTEUR DE SOURCE des comptes d'observations (D2, story comptage 3).
 *
 *  - **aucun lieu posé** et matière distincte fournie → la matière DISTINCTE (une ligne par
 *    observation au grain `cd_ref × an × mois`). À filtre vide, `Σ nb_obs === stats.kpi.nb_obs`
 *    du chemin froid, qui lit les mêmes VM (`observatoire_espece_temporel` et sœurs) ;
 *  - **aucun lieu posé** et matière distincte ABSENTE (`null` : VM absente sur l'instance, flux
 *    en échec) → les lignes de commune, c'est-à-dire le comportement d'avant la story. ⛔ Jamais
 *    un tableau vide à la place : un compteur à 0 est un mensonge pire que le gonflement ;
 *  - **un lieu posé** → les lignes de zone telles quelles : `filterRows` épingle la zone choisie.
 *
 * ⚠️ `distinct` est OBLIGATOIRE à la signature, et c'est ce qui rend l'oubli impossible : chaque
 * site d'appel doit dire quelle matière distincte il possède, ou écrire `null` et en assumer la
 * raison. ⚠️ Les lignes distinctes n'ont pas de zone (`ZONE_ABSENTE`) : tout compte de ZONES se
 * fait sur `universZone`, dans ce module (`deriveKpiFromRows`, `deriveTaxonKpiFromRows`).
 */
export function ficheBaseUniverse<R extends { type_territoire: string; an_obs: number }>(
  rows: R[],
  state: FicheFilterState,
  currentYear: number | undefined,
  distinct: R[] | null,
): R[] {
  // `distinct ?? null` : un appelant non typé (test) qui omet l'argument retombe sur le repli.
  if (sourceComptageObs(state) === 'distinct' && distinct != null) {
    return excludeIncompleteYearRows(distinct, state, currentYear)
  }
  return universZone(rows, state, currentYear)
}

/**
 * Matière distincte de la fiche ESPÈCE, tirée de la réponse FROIDE de `/stats` (D3) : `anMois`
 * y est servi au grain `an × mois` en observations distinctes (`observatoire_espece_temporel`).
 * C'est exactement la matière distincte d'un `cd_ref` : aucune route de plus.
 *
 * ⛔ `null` (repli sur la matière de zone) plutôt qu'un tableau vide dans deux cas : champ absent
 * (réponse d'avant 16-1 resservie par un cache) et `anMois` vide alors que l'espèce a des
 * observations (état incohérent). Sinon la fiche afficherait 0 observation sous un filtre.
 *
 * ⚠️ Sur une instance sans la VM, la route sert `anMois` par son repli live (somme de zone sur les
 * communes) : la fiche filtrée retrouve alors exactement le comportement d'avant la story.
 */
export function lignesDistinctesEspece(stats: {
  kpi: { nb_obs: number }
  anMois?: ReadonlyArray<{ an_obs: number; mois_obs: number; nb_obs: number }> | null
}): TerritoireBreakdownRow[] | null {
  const anMois = stats.anMois
  if (!Array.isArray(anMois)) return null
  if (anMois.length === 0 && stats.kpi.nb_obs > 0) return null
  return anMois.map((p) => ({
    type_territoire: ZONE_ABSENTE,
    code_zone: ZONE_ABSENTE,
    nom_zone: ZONE_ABSENTE,
    an_obs: p.an_obs,
    mois_obs: p.mois_obs,
    nb_obs: p.nb_obs,
  }))
}

/**
 * Matière distincte du GROUPE de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`,
 * D4/D7) : le flux `/api/especes/[cd_ref]/obs-distinctes/?sse=1` (`cd_ref × an × mois`) REPLIÉ sur
 * `an × mois`, au format de `stats.anMois`. C'est la matière distincte de la fiche en mode groupe :
 * les pastilles sortent du MÊME flux, donc somme des pastilles = KPI par construction (D7).
 *
 * Exact : une observation n'a qu'un `cd_ref` (0 sur ~1,5 M, mesuré), la somme sur le groupe est
 * donc une somme d'observations distinctes. `null` ⇒ flux indisponible (repli sur `stats.anMois`).
 */
export function lignesDistinctesGroupe(
  flux: ReadonlyArray<ObservationFiltrableRow> | null,
): Array<{ an_obs: number; mois_obs: number; nb_obs: number }> | null {
  if (flux == null) return null
  const parAnMois = new Map<string, { an_obs: number; mois_obs: number; nb_obs: number }>()
  for (const l of flux) {
    const cle = `${l.an_obs}-${l.mois_obs}`
    const cur = parAnMois.get(cle)
    if (cur) cur.nb_obs += l.nb_obs
    else parAnMois.set(cle, { an_obs: l.an_obs, mois_obs: l.mois_obs, nb_obs: l.nb_obs })
  }
  return [...parAnMois.values()].sort((a, b) => a.an_obs - b.an_obs || a.mois_obs - b.mois_obs)
}

/** Une pastille du bloc « Observations » (story `backlog-fiche-espece-perimetre-sous-especes`, D6). */
export interface PastillePerimetreEspece {
  cd_ref: string
  nom_valide: string | null
  nom_vern: string | null
  /** Observations sous les filtres courants (période, mois, lieu). `0` est une valeur, jamais masquée. */
  nb_obs: number
  /** La pastille de l'espèce de la fiche (en tête, non cliquable). */
  estEspece: boolean
}

/**
 * Pastilles du bloc « Observations » : une par `cd_ref` du groupe, l'espèce d'abord, puis les
 * sous-espèces par nombre d'observations DÉCROISSANT sous le filtre courant (D6).
 *
 * ⛔ SOURCE DE COMPTAGE (Comptage 3, D2), la même que le KPI :
 *   - aucun lieu : `mesure` absente, on compte la matière DISTINCTE `reference` ;
 *   - un lieu    : `mesure` = le flux du serveur restreint à CE lieu (somme de zone unique, exacte).
 * Le lieu est donc déjà appliqué côté serveur : il est retiré de l'état avant `filterRows`, qui ne
 * garde que le temps (borne, set d'années, mois) et l'exclusion de l'année en cours.
 *
 * `reference` = flux SANS lieu, territoire entier : il porte TOUS les taxons du groupe et leurs
 * noms. Une sous-espèce qui tombe à 0 sous un filtre garde donc sa pastille (« 0 obs. »), et le bloc
 * ne clignote jamais (présence décidée hors filtres).
 */
export function pastillesPerimetreEspece(
  cdRefEspece: string,
  reference: ReadonlyArray<ObservationFiltrableRow>,
  mesure: ReadonlyArray<ObservationFiltrableRow> | null,
  state: FicheFilterState,
  currentYear: number | undefined,
): PastillePerimetreEspece[] {
  const sansLieu: FicheFilterState = { ...state, geographic: null }
  const source = [...(mesure ?? reference)]
  const lignes = filterRows(ficheBaseUniverse(source, sansLieu, currentYear, source), sansLieu)
  const parCdRef = new Map<string, number>()
  for (const l of lignes) {
    if (l.cd_ref == null) continue
    parCdRef.set(l.cd_ref, (parCdRef.get(l.cd_ref) ?? 0) + l.nb_obs)
  }
  const noms = new Map<string, { nom_valide: string | null; nom_vern: string | null }>()
  for (const r of reference) {
    if (r.cd_ref != null && !noms.has(r.cd_ref)) noms.set(r.cd_ref, { nom_valide: r.nom_valide ?? null, nom_vern: r.nom_vern ?? null })
  }
  if (!noms.has(cdRefEspece)) noms.set(cdRefEspece, { nom_valide: null, nom_vern: null })
  const pastilles = [...noms.entries()].map(([cd_ref, n]) => ({
    cd_ref,
    ...n,
    nb_obs: parCdRef.get(cd_ref) ?? 0,
    estEspece: cd_ref === cdRefEspece,
  }))
  const espece = pastilles.filter((p) => p.estEspece)
  const sous = pastilles
    .filter((p) => !p.estEspece)
    .sort((a, b) => b.nb_obs - a.nb_obs || (a.nom_valide ?? a.cd_ref).localeCompare(b.nom_valide ?? b.cd_ref, 'fr'))
  return [...espece, ...sous]
}

/**
 * Retire les rows de l'ANNÉE EN COURS quand le flag admin l'exige (story 18-29, AC3) — SOURCE
 * UNIQUE du prédicat d'exclusion, partagée par `ficheBaseUniverse` (univers KPI/charts/phéno) ET
 * le slider d'années (`useFicheDerivedData`), pour que le slider ne propose JAMAIS une année déjà
 * exclue (V3, piège n°3). Retrait des rows `an_obs >= currentYear` (miroir littéral du
 * territoire `obs['An Obs'] >= currentYear`, [filterUtils.ts:101] — `>=` car aucune donnée future).
 *
 * `currentYear` INJECTÉ (jamais `new Date()` dans un sélecteur pur). Absent OU flag ≠ `true` ⇒
 * AUCUNE exclusion (rétro-compat fixtures pures + flag coché). En prod le store pose toujours le
 * flag et les call-sites passent `currentYear`. Pur, ne mute pas.
 */
export function excludeIncompleteYearRows<R extends { an_obs: number }>(
  rows: R[],
  state: FicheFilterState,
  currentYear?: number,
): R[] {
  if (state.excludeIncompleteYear === true && typeof currentYear === 'number') {
    return rows.filter((r) => r.an_obs < currentYear)
  }
  return rows
}

/**
 * Représentations à AXE ANNÉE éligibles à la pastille « année partielle » (story 18-29, D6).
 *
 * Whitelist EXPLICITE — on filtre PLUS SERRÉ que le territoire (`category === 'temporel'`) car
 * la phénologie fiche est à axe MOIS agrégés tous millésimes (« année partielle » n'y a aucun
 * sens) et le calendrier est au grain JOUR. Seules ces reps portent un axe année où la
 * dernière année incomplète peut tromper la lecture de tendance :
 *   - `observationsAnnuelles` (espèce + taxon), `richesseAnnuelle` (taxon), `fiche.accumulationObs`,
 *     `bumpStatutsLR` (taxon — multi-lignes « Évolution des listes rouges », année en abscisse).
 * `phenologie` / `calendarObs` en sont volontairement EXCLUS (AC7).
 *
 * ⚠️ `bumpStatutsLR` est un CUBE STATIQUE reconstruit des `annees[]` du payload `/statuts` (≠ rows) :
 * l'exclusion de l'année en cours ne passe donc PAS par `ficheBaseUniverse` mais par
 * `excludeIncompleteYearBound` appliqué à `clipBumpByYear` côté binding taxon (parité territoire
 * [ZoneDashboards.tsx:288], qui traite `bumpStatutsLR` en cas spécial à côté de `category === 'temporel'`).
 */
export const YEAR_AXIS_REPS: ReadonlySet<string> = new Set([
  'observationsAnnuelles',
  'richesseAnnuelle',
  'fiche.accumulationObs',
  // story 18-57 — `effortRichesse` (effort + richesse en abscisse ANNÉE) : pastille « année partielle »
  // quand le flag admin est décoché + année en cours affichée (parité stricte annuels, Décision E).
  // `YEAR_AXIS_REPS` ne pilote QUE la pastille (showPartialYearPill) ; la neutralisation du SET d'années
  // est portée par `excludeYearSelection` dans `annuelFinal`, jamais ici.
  'effortRichesse',
  // story 18-58 — `decouvertesAnnuelles` (histogramme à abscisse ANNÉE) : pastille « année partielle »
  // quand le flag admin est décoché + année en cours affichée (parité stricte annuels, Décision E).
  // `YEAR_AXIS_REPS` ne pilote QUE la pastille ; la neutralisation du SET d'années est portée par
  // `excludeYearSelection` dans `decouvertesFinal`, jamais ici.
  'decouvertesAnnuelles',
  'bumpStatutsLR',
  // story 18-45 — `bumpFamilles` (classement des familles par année) a l'année en abscisse comme
  // `bumpStatutsLR` → parité stricte avec le territoire (capture PO) : il porte la pastille « année
  // partielle » quand le flag admin est coché. ⚠️ `YEAR_AXIS_REPS` ne pilote QUE l'affichage de la
  // pastille (showPartialYearPill l.303), JAMAIS la neutralisation du set d'années (excludeYearSelection,
  // non utilisé ici — Option A). Aucune collision avec le gate natif « min 3 années » de la présentation.
  'bumpFamilles',
  // story 18-46 — `areaBumpFamilles` (jumeau VOLUME, année en abscisse) : même pastille « année
  // partielle » (parité capture PO). N'enclenche PAS la neutralisation du set d'années (Option A).
  'areaBumpFamilles',
  // story 18-53 — `evolutionGroupes` (stream, année en abscisse) : même pastille « année partielle ».
  // ⚠️ `YEAR_AXIS_REPS` ne pilote QUE la pastille, JAMAIS la neutralisation du SET d'années — celle-ci
  // est faite par le strip manuel `{ ...filters, selectedAnnees: [] }` côté binding (Décision C/L), pas
  // par `excludeYearSelection` (incompatible avec `excludeAxis:'groupe'`). L'exclusion de l'année
  // incomplète hérite de la BORNE `annee` appliquée au redrive/repli.
  'evolutionGroupes',
])

/**
 * Décision PURE d'affichage de la pastille « {année} : année partielle » (story 18-29, AC4).
 *
 * Miroir EXACT du territoire ([ZoneDashboards.tsx:288], `!excludeIncompleteYear`), où la
 * whitelist `YEAR_AXIS_REPS` remplace le test `category === 'temporel'`. La pastille s'affiche ssi :
 *   1. `rep` est une rep à axe année (`YEAR_AXIS_REPS`) — jamais phéno/calendrier (AC7) ;
 *   2. le flag admin est COCHÉ (`excludeIncompleteYear === false`) — l'année en cours est montrée ;
 *   3. `currentYear` est EFFECTIVEMENT affichée (`displayedYears.includes(currentYear)`) — couvre
 *      le cas borne `annee.max < currentYear` (utilisateur) ET le cas espèce/taxon sans obs récente
 *      → pas de pastille FANTÔME sur un chart qui ne montre pas l'année en cours.
 *
 * `currentYear` INJECTÉ (pur, déterministe en test). `excludeIncompleteYear` absent/`undefined`
 * (jamais en prod) ⇒ `=== false` est faux ⇒ pas de pastille (défaut sûr).
 */
export function showPartialYearPill(
  rep: string,
  state: FicheFilterState,
  displayedYears: readonly number[],
  currentYear: number,
): boolean {
  return (
    YEAR_AXIS_REPS.has(rep) &&
    state.excludeIncompleteYear === false &&
    displayedYears.includes(currentYear)
  )
}

/**
 * KPI espèce RE-DÉRIVÉ client (prep-postepic16-6, AC1/AC4 ; source des observations : story comptage 3).
 *
 *  - `nb_obs`          = Σ `nb_obs` de la SOURCE (`ficheBaseUniverse` : distincte sans lieu, zone
 *                        unique avec lieu) — jamais une somme de rattachements sur plusieurs communes ;
 *  - `nb_communes`     = nombre de `code_zone` distincts de l'univers de ZONE (la matière distincte
 *                        n'a pas de zone) — `COUNT(DISTINCT insee)`, juste des deux côtés (D7) ;
 *  - `an_min`/`an_max` = MIN/MAX `an_obs` de la source (null si aucune ligne).
 *
 * INVARIANT (AC4) : à filtre vide, champ à champ égal au `stats.kpi` du chemin froid. Le KPI est
 * l'intersection de TOUS les axes (pas d'exclusion d'axe). Pur, ne mute pas.
 */
export function deriveKpiFromRows(
  rows: TerritoireBreakdownRow[],
  state: FicheFilterState,
  currentYear: number | undefined,
  distinct: TerritoireBreakdownRow[] | null,
): EspeceStatsKpi {
  const filtered = filterRows(ficheBaseUniverse(rows, state, currentYear, distinct), state)
  if (filtered.length === 0) {
    return { nb_obs: 0, nb_communes: 0, an_min: null, an_max: null }
  }
  let nb_obs = 0
  let an_min = filtered[0].an_obs
  let an_max = filtered[0].an_obs
  for (const r of filtered) {
    nb_obs += r.nb_obs
    if (r.an_obs < an_min) an_min = r.an_obs
    if (r.an_obs > an_max) an_max = r.an_obs
  }
  const zones = new Set<string>()
  for (const r of filterRows(universZone(rows, state, currentYear), state)) zones.add(r.code_zone)
  return { nb_obs, nb_communes: zones.size, an_min, an_max }
}

/**
 * KPI taxon supra RE-DÉRIVÉ client de la matière GRAIN-LIGNE filtrée (prep-postepic17-2 ; source
 * des observations : story comptage 3). Miroir de `deriveKpiFromRows` (espèce).
 *
 *  - `nb_obs`, `nb_especes`, `an_min`/`an_max` : sur la SOURCE (`ficheBaseUniverse`). `nb_especes`
 *    (COUNT(DISTINCT cd_ref_sp), INV-004, via `especeKey()`) est identique sur les deux matières :
 *    elles portent le même ensemble d'observations, à la dimension zone près (D7) ;
 *  - `nb_zones` : sur l'univers de ZONE, la matière distincte n'ayant pas de zone.
 *
 * `opts` (accesseurs taxo/groupe/LR/réglementaire) restreint aussi le KPI. La source DOIT être le
 * grain-ligne (`ObservationFiltrableRow[]`), seule matière portant `cd_ref`.
 *
 * INVARIANT (AC2) : à filtre vide, champ à champ égal au `stats.kpi` du chemin froid. Pur.
 */
// INV-004 (énoncé canonique: docs/invariants/README.md)
// @invariant-unchanged:INV-004 — `nb_especes` reste COUNT(DISTINCT cd_ref_sp) via `especeKey()`
// (`taxonKpiFromRows`), identique sur les deux matières ; seule la source de `nb_obs` change.
export function deriveTaxonKpiFromRows(
  rows: ObservationFiltrableRow[],
  state: FicheFilterState,
  opts: FicheGrainPredicateOpts<ObservationFiltrableRow>,
  currentYear: number | undefined,
  distinct: ObservationFiltrableRow[] | null,
): TaxonStatsKpi {
  const source = taxonKpiFromRows(filterRows(ficheBaseUniverse(rows, state, currentYear, distinct), state, opts))
  if (sourceComptageObs(state) === 'zone_unique' || distinct == null) return source
  const zones = taxonKpiFromRows(filterRows(universZone(rows, state, currentYear), state, opts))
  return { ...source, nb_zones: zones.nb_zones }
}

/**
 * RÉDUCTEUR PUR du KPI taxon (story 18-34, AC3) — la boucle d'agrégation EXTRAITE de
 * `deriveTaxonKpiFromRows`, SANS aucun filtrage (`ficheBaseUniverse`/`filterRows` retirés). Reçoit
 * des lignes DÉJÀ filtrées (contrat du moteur `redriveSurface` : « le sélecteur reçoit la matière
 * filtrée »). Permet au binding taxon de passer le KPI par le MOTEUR UNIQUE
 * (`redriveSurface(rows, state, taxonKpiFromRows, { grainOpts, currentYear })`) au lieu d'une
 * composition inline — `deriveTaxonKpiFromRows` reste un MINCE wrapper byte-identique (mêmes
 * `ficheBaseUniverse`+`filterRows`+boucle) pour ses appelants/tests existants (17-2).
 *
 * `nb_obs`=Σ ; `nb_especes`=COUNT(DISTINCT cd_ref_sp) (ADR-20-04, via `especeKey()`) ; `nb_zones`=COUNT(DISTINCT code_zone) ;
 * `an_min`/`an_max`=MIN/MAX `an_obs` (null si vide). Vide ⇒ zéros (jamais NaN). Pur, ne mute pas.
 */
export function taxonKpiFromRows(rows: ReadonlyArray<ObservationFiltrableRow>): TaxonStatsKpi {
  if (rows.length === 0) {
    return { nb_obs: 0, nb_especes: 0, an_min: null, an_max: null, nb_zones: 0 }
  }
  let nb_obs = 0
  let an_min = rows[0].an_obs
  let an_max = rows[0].an_obs
  const especes = new Set<string>()
  const zones = new Set<string>()
  for (const r of rows) {
    nb_obs += r.nb_obs
    // INV-004 (énoncé canonique: docs/invariants/README.md)
    // @invariant:INV-004
    // [20-2b / ADR-20-04] KPI fiche client : le « nombre d'espèces » replie sous-espèce →
    // espèce parente (cd_ref_sp), exactement comme le KPI serveur (buildTaxonKpiSql / VM
    // observatoire_taxon_rangs). Les deux chemins (cold serveur + filtré client) doivent
    // replier ENSEMBLE (AC15/AC16) — sinon l'incohérence §7 lien #7 réapparaît au 1ᵉʳ filtre.
    // `especeKey()` = repli gracieux si la colonne est absente, exclusion si elle vaut
    // `null` (pas une espèce). `zones` inchangé (compte code_zone).
    addEspece(especes, r)
    zones.add(r.code_zone)
    if (r.an_obs < an_min) an_min = r.an_obs
    if (r.an_obs > an_max) an_max = r.an_obs
  }
  return { nb_obs, nb_especes: especes.size, an_min, an_max, nb_zones: zones.size }
}

/**
 * Distribution de STATUTS taxon RE-DÉRIVÉE de la matière GRAIN-LIGNE filtrée
 * (prep-postepic17-3, AC1/AC2/AC3/AC5). Projette les ESPÈCES DISTINCTES (`Set(cd_ref)`)
 * de l'univers filtré sur le lookup `statutsParEspece` (keyed `cd_ref`, contrat 17-2),
 * pour alimenter `listesRouges` (barre par catégorie LR) ET `statutsReglementaires`
 * (protégé/ZNIEFF/non réglementé) via les adaptateurs `ficheStatutsCubeToRedListProps`/
 * `ficheStatutsCubeToTreemapProps` INCHANGÉS (ils ne lisent que `lrCode`/`protege`/`znieff`).
 *
 * Source = `filterRows(ficheBaseUniverse(rows, state), state, opts)` : `ficheBaseUniverse`
 * restreint à `com` sans lieu posé (= univers serveur exact, anti double-compte cross-VM, AC5) ;
 * PAS d'exclusion d'axe (intersection complète, comme le KPI — un filtre LR/réglo RESTREINT la
 * distribution mais reste cohérent). Une espèce vue N fois ⇒ comptée 1× (`Set` sur `cd_ref`).
 *
 * ⚠️ AC3 — une espèce présente dans `rows` SANS entrée dans `statutsParEspece` (cas réel
 * 15 clés / 16 espèces, spike 17-0) est projetée en `{ lrCode: null, protege: false,
 * znieff: false }` → catégorie « Non évalué » côté adaptateur LR, « Non réglementé » côté
 * treemap. JAMAIS un crash ni un `undefined` propagé en aval.
 *
 * Retour typé `TaxonStatutCubeEspece[]` (forme du cube `/statuts`) : `group2_inpn`/`annees`
 * sont NEUTRES (`null`/`[]`, jamais lus par les 2 surfaces câblées) — ils existent UNIQUEMENT
 * pour rester ASSIGNABLE aux adaptateurs SANS les modifier (un objet à 4 champs ne satisfait
 * pas le contrat structurel à 6 champs requis). Pur, zéro I/O, zéro React.
 */
export function statutsFromRows(
  rows: ObservationFiltrableRow[],
  statutsParEspece: Record<string, StatutEspece>,
  state: FicheFilterState,
  opts: FicheGrainPredicateOpts<ObservationFiltrableRow> = {},
  currentYear?: number,
): TaxonStatutCubeEspece[] {
  // D7 (story comptage 3) — ATTRIBUTION DE STATUT sur un ensemble de `cd_ref` : identique sur la
  // matière de zone et sur la matière distincte (mêmes observations, à la zone près). Aucune somme
  // d'observations ici ⇒ l'univers de zone, explicitement, et pas de matière distincte à fournir.
  const filtered = filterRows(universZone(rows, state, currentYear), state, opts)
  // INV-004 (énoncé canonique: docs/invariants/README.md)
  // @invariant:INV-004
  // [20-2b / AC12] ⚠️ CLÉ VOLONTAIREMENT `cd_ref` (PAS cd_ref_sp) : c'est une ATTRIBUTION DE
  // STATUT (une ligne par taxon observé → son statut LR/protégé/ZNIEFF propre), pas un pur
  // dénombrement de richesse. Une sous-espèce peut porter un statut LR distinct de son espèce ;
  // replier la clé mélangerait les statuts. La DISTRIBUTION de statut (Waffle/RedList/Treemap)
  // reste donc calculée sur les cd_ref réels, tandis que les COMPTEURS de richesse (taxonKpiFromRows,
  // scatter, radar nb_esp, sankey/bump/chord) replient sur cd_ref_sp. Divergence IDENTIQUE au
  // territoire (20-2 : nbMenacees/nbProtegees sur cd_ref, totalEspeces replié) ⇒ cohérente, non-bug.
  //
  // [S4/T1] ⚠️ Le cube TRANSPORTE `cd_ref_sp` — sans en faire sa clé. Les deux moitiés
  // d'INV-004 vivent donc côte à côte dans le même objet, et c'est voulu : une ligne par
  // `cd_ref` (attribution de statut, ci-dessus) qui porte AUSSI de quoi COMPTER des espèces
  // (`especeKey`, jamais `?? cd_ref`). Sans ce transport, `cd_ref_sp` valait `undefined` sur
  // toute ligne du cube re-dérivé — c'est-à-dire l'état « feed sans la colonne » — et tout
  // consommateur qui compte des espèces dessus (le bloc `fiche.repartitionLr` de S4)
  // repliait gracieusement sur `cd_ref`, donc sur-comptait chaque sous-espèce, EN SILENCE.
  // Mesuré sur une base réelle : 146 grappes à ≥ 2 `cd_ref` observés, dont 56 divergentes en code LR.
  //
  // Le `Map` (et non un `Set` + lookup) est ce qui préserve les TROIS états : la valeur d'une
  // clé absente d'un `Map` et celle d'une clé présente-à-`undefined` sont indiscernables au
  // `.get()`, mais ici la clé est TOUJOURS posée par la ligne elle-même — on relaie donc
  // `r.cd_ref_sp` verbatim, `null` compris. Le premier `cd_ref` gagne : la relation
  // `cd_ref → cd_ref_sp` est 1:1 par construction (`taxref_species_map`).
  const cdRefSpParCdRef = new Map<string, string | null | undefined>()
  for (const r of filtered) {
    if (!cdRefSpParCdRef.has(r.cd_ref)) cdRefSpParCdRef.set(r.cd_ref, r.cd_ref_sp)
  }
  return [...cdRefSpParCdRef].map(([cd_ref, cd_ref_sp]) => {
    const s = statutsParEspece[cd_ref] ?? { lrCode: null, protege: false, znieff: false }
    return {
      cd_ref,
      cd_ref_sp,
      group2_inpn: null,
      lrCode: s.lrCode,
      protege: s.protege,
      znieff: s.znieff,
      annees: [],
    }
  })
}

/** Ligne d'espèce repliée (grain `cd_ref_sp`) produite par `foldEspecesByRepr`. */
export interface FoldedEspeceRow {
  /** Clé d'agrégation = espèce repliée (`cd_ref_sp`). Sert le TIE-BREAK d'ORDRE (AC9). */
  cd_ref_sp: string
  /** cd_ref RÉEL représentatif (identité, statut, navigation) — jamais `cd_ref_sp` si le parent n'est pas observé. */
  cd_ref: string
  nom_vern: string | null
  nom_valide: string | null
  group2_inpn: string | null
  nb_obs: number
}

/**
 * [20-2c / ADR-20-04] Map « espèce repliée (`cd_ref_sp`) → cd_ref RÉEL REPRÉSENTATIF »,
 * miroir FICHE de `buildSpeciesRepresentatives` (20-3, territoire). La différence : la
 * ligne fiche porte elle-même le nom (`r.nom_valide`/`nom_vern`/`group2_inpn`) → le helper
 * opère uniquement sur `rows` (le territoire lit un `speciesData` séparé).
 *
 * Règle du représentant (BYTE-IDENTIQUE au serveur `buildTaxonEspecesSql`,
 * `array_agg(cd_ref ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC)[1]`) :
 *  1. `sp = especeKey(r)` (repli gracieux si colonne absente → identité = 20-2b ; `null` ⇒
 *     pas une espèce, la ligne ne produit pas de représentant) ;
 *  2. PRÉFÉRENCE : un cd_ref observé `=== sp` (l'espèce elle-même) gagne (label binôme propre) ;
 *  3. SINON `min(cd_ref)` observé pour ce `sp` (tie-break déterministe, ≡ `cd_ref ASC` serveur).
 *
 * ⚠️ Divergence VOULUE vs 20-3 (« premier rencontré ») : la fiche a un chemin SERVEUR FROID
 * (`buildTaxonEspecesSql`) que le territoire n'avait pas → le tie-break DOIT être `min(cd_ref)`
 * pour la parité cold↔client (contrat 18-37). Chaque `cd_ref_sp` distinct ⇒ EXACTEMENT un
 * représentant (représentants distincts entre espèces : `cd_ref_sp` est fixe 1:1 par cd_ref).
 * Pur, zéro I/O, zéro React.
 */
export function buildFicheSpeciesRepr(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null }>,
): Map<string, string> {
  const repr = new Map<string, string>()
  for (const r of rows) {
    const sp = especeKey(r)
    if (sp === null) continue
    const cur = repr.get(sp)
    if (cur === undefined) {
      repr.set(sp, r.cd_ref)
      continue
    }
    if (cur === sp) continue // l'espèce elle-même est déjà le représentant : rien ne la bat
    if (r.cd_ref === sp) {
      repr.set(sp, sp) // l'espèce elle-même l'emporte sur toute SSES
      continue
    }
    if (Number(r.cd_ref) < Number(cur)) repr.set(sp, r.cd_ref) // tie-break min(cd_ref)
  }
  return repr
}

/**
 * [20-2c] Repli PARTAGÉ « une entrée par espèce (`cd_ref_sp`) » alimentant `especesFromRows`
 * (table) ET `topEspecesFromRows` (barre, contrat 18-56 `= especesFromRows.slice(0,15)`). Une
 * SEULE fonction ⇒ MÊME clé, MÊME représentant, MÊME tri sur les deux surfaces (piège #2 20-2c).
 *
 * Agrège `nb_obs` sur toutes les SSES + ES de l'espèce ; `nom_*`/`group2_inpn`/`cd_ref` de sortie =
 * ceux du REPRÉSENTANT (`buildFicheSpeciesRepr`). Le nom est capturé UNIQUEMENT sur les lignes du
 * représentant (`r.cd_ref === representative`) → cohérence nom↔représentant (≡ serveur
 * `array_agg(nom_vern ORDER BY …)[1]`, divergence VOULUE vs l'ancien `MAX(nom_vern)`).
 *
 * TRI FINAL = `nb_obs DESC` puis **`cd_ref_sp::int` ASC** (PAS le cd_ref représentatif) — LYNCHPIN
 * de parité avec le `ORDER BY SUM(nb_obs) DESC, cd_ref_sp::int ASC` serveur (AC9). Dans le cas
 * commun (parent observé) représentant === `cd_ref_sp` → identique ; le cas résiduel (représentant
 * ≠ `cd_ref_sp`) NE DOIT PAS faire diverger l'ordre. Feed sans `cd_ref_sp` ⇒ `sp = cd_ref` ⇒
 * comportement IDENTITÉ (byte-identique au pré-20-2c). Pur, zéro I/O, zéro React.
 */
export function foldEspecesByRepr(
  rows: ReadonlyArray<{
    cd_ref: string
    cd_ref_sp?: string | null
    nom_vern: string | null
    nom_valide: string | null
    group2_inpn: string | null
    nb_obs: number
  }>,
): FoldedEspeceRow[] {
  const repr = buildFicheSpeciesRepr(rows)
  const byEspece = new Map<string, FoldedEspeceRow>()
  for (const r of rows) {
    const sp = especeKey(r)
    if (sp === null) continue
    const representative = repr.get(sp) ?? r.cd_ref
    let acc = byEspece.get(sp)
    if (!acc) {
      acc = { cd_ref_sp: sp, cd_ref: representative, nom_vern: null, nom_valide: null, group2_inpn: null, nb_obs: 0 }
      byEspece.set(sp, acc)
    }
    acc.nb_obs += r.nb_obs
    if (r.cd_ref === representative) {
      acc.nom_vern ??= r.nom_vern
      acc.nom_valide ??= r.nom_valide
      acc.group2_inpn ??= r.group2_inpn
    }
  }
  return [...byEspece.values()].sort(
    (a, b) => b.nb_obs - a.nb_obs || Number(a.cd_ref_sp) - Number(b.cd_ref_sp),
  )
}

/**
 * Liste « Espèces de ce taxon » RE-DÉRIVÉE de la matière GRAIN-LIGNE filtrée (story 18-33,
 * AC2/AC3 — bug P0 « liste qui ment »). Réplique la sémantique de `buildTaxonEspecesSql` +
 * `composeTaxonEspecesPayload` mais SUR LES LIGNES FILTRÉES : poser un filtre LR/année/…
 * restreint RÉELLEMENT la liste, au lieu de servir le payload statique (qui ment par omission
 * sur les supra denses).
 *
 * [20-2c] REGROUPE par `cd_ref_sp` (via `foldEspecesByRepr`) : une sous-espèce et son espèce
 * parente comptent pour UNE seule ligne (nb_obs sommé), nom/statut/cd_ref = ceux du REPRÉSENTANT
 * (`buildFicheSpeciesRepr`). Ferme la dissonance « liste montre la SSES, compteur dit N-1 »
 * (le KPI `nb_especes` replie déjà sur `cd_ref_sp` depuis 20-2b). Feed sans `cd_ref_sp` ⇒ repli
 * gracieux = comportement 20-2b (`GROUP BY cd_ref`).
 *
 * Source = `filterRows(ficheBaseUniverse(rows, state), state, opts)` — intersection COMPLÈTE de
 * tous les axes (comme le KPI/les statuts, PAS d'exclusion d'axe : la table n'a pas d'abscisse-axe
 * à neutraliser). Statut projeté depuis `statutsParEspece` (keyed `cd_ref` du REPRÉSENTANT, contrat
 * 17-2 ; lecture de statut sur un cd_ref RÉEL, divergence assumée identique 20-2/20-2b) — une espèce
 * SANS entrée ⇒ `{ lrCode:null, protege:false, znieff:false }` (parité `statutsFromRows`, jamais un
 * crash).
 *
 * INVARIANT (AC3) : à filtre vide (`EMPTY_FICHE_FILTERS`, sans `currentYear`), produit la MÊME liste
 * (mêmes entrées repliées, mêmes `nb_obs`, même ordre `cd_ref_sp`) que le payload `/especes` serveur
 * non filtré. Écart documenté = `ficheBaseUniverse`→`com` sans lieu posé (univers serveur exact, anti
 * double-comptage cross-VM bug 3439). Pur, zéro I/O, zéro React.
 */
export function especesFromRows(
  rows: ObservationFiltrableRow[],
  statutsParEspece: Record<string, StatutEspece>,
  state: FicheFilterState,
  opts: FicheGrainPredicateOpts<ObservationFiltrableRow> = {},
  currentYear: number | undefined,
  distinct: ObservationFiltrableRow[] | null,
): TaxonEspeceItem[] {
  // Story comptage 3 — `nb_obs` de chaque ligne est une SOMME d'observations : la source décide (D2).
  const filtered = filterRows(ficheBaseUniverse(rows, state, currentYear, distinct), state, opts)
  return foldEspecesByRepr(filtered).map((agg) => {
    const s = statutsParEspece[agg.cd_ref] ?? { lrCode: null, protege: false, znieff: false }
    return {
      cd_ref: agg.cd_ref,
      nom_vern: agg.nom_vern,
      nom_valide: agg.nom_valide,
      group2_inpn: agg.group2_inpn,
      nb_obs: agg.nb_obs,
      lrCode: s.lrCode,
      protege: s.protege,
      znieff: s.znieff,
    }
  })
}

/**
 * Liste « Espèces de ce taxon » d'un taxon VOLUMINEUX, filtres activés (story
 * `backlog-visites-13-retours-2026-10-29`, retours du 2026-10-30). La matière grain-ligne n'est pas
 * chargée (`donneesVolumineuses`) : `especesFromRows` ne peut rien re-dériver, et la liste restait
 * complète, pastille « Non filtré », alors que les graphiques suivaient les filtres. Le cube de
 * statuts que le serveur recalcule sous TOUS les filtres (lieu, mois, années, LR, réglementaire :
 * route `/api/taxons/[rang]/[cd_ref]/statuts/`) dit quelles espèces passent et combien
 * d'observations elles gardent (`Σ annees.nb_obs`).
 *
 * Noms, groupe et statuts : ceux de la liste complète (`liste`, payload `/especes`), dont chaque
 * ligne est déjà le REPRÉSENTANT repliée de son espèce (20-2c). Une ligne du cube rejoint la ligne
 * de son `cd_ref`, sinon celle de son espèce (`cd_ref_sp`) : une sous-espèce compte pour son espèce.
 * Quand seules des sous-espèces passent le filtre, la ligne prend le statut LR de la plus grave d'entre
 * elles (`lrCode` du cube, même verdict que le filtre) : jamais « NT » sous un filtre « EN ».
 * Une ligne sans observation, ou sans ligne dans la liste complète, est écartée. Tri : observations
 * décroissantes, puis `cd_ref` (parité `especesFromRows`). Pur, zéro I/O, zéro React.
 */
export function especesFromCubeServeur(
  cube: readonly TaxonStatutCubeEspece[],
  liste: readonly TaxonEspeceItem[],
): TaxonEspeceItem[] {
  const parCdRef = new Map(liste.map((e) => [e.cd_ref, e]))
  const nbObs = new Map<string, number>()
  /** Les lignes passées elles-mêmes (`cd_ref` de la liste) : leur propre statut fait foi. */
  const passeesEllesMemes = new Set<string>()
  /** Le statut le plus grave des seules sous-espèces passées, par ligne de la liste. */
  const lrDesSousEspeces = new Map<string, string | null>()
  for (const ligne of cube) {
    const directe = parCdRef.get(ligne.cd_ref)
    const cible = directe ?? (ligne.cd_ref_sp ? parCdRef.get(ligne.cd_ref_sp) : undefined)
    if (!cible) continue
    const n = ligne.annees.reduce((somme, a) => somme + a.nb_obs, 0)
    if (n <= 0) continue
    nbObs.set(cible.cd_ref, (nbObs.get(cible.cd_ref) ?? 0) + n)
    if (directe) {
      passeesEllesMemes.add(cible.cd_ref)
    } else {
      const avant = lrDesSousEspeces.get(cible.cd_ref) ?? null
      const plusGrave = avant === null || (ligne.lrCode !== null && lrSeverityRank(ligne.lrCode) < lrSeverityRank(avant))
      lrDesSousEspeces.set(cible.cd_ref, plusGrave ? ligne.lrCode : avant)
    }
  }
  return [...nbObs]
    .map(([cdRef, n]) => {
      const e = parCdRef.get(cdRef)!
      // Retours du 2026-10-30 (herpéto, *Bufotes viridis* NT, *B. viridis viridis* EN) : sous un
      // filtre que seule une sous-espèce passe, la ligne montrait le statut de l'espèce (NT) sous le
      // filtre EN. Elle montre alors celui des sous-espèces passées, le plus grave.
      return passeesEllesMemes.has(cdRef) ? { ...e, nb_obs: n } : { ...e, nb_obs: n, lrCode: lrDesSousEspeces.get(cdRef) ?? e.lrCode }
    })
    .sort((a, b) => b.nb_obs - a.nb_obs || Number(a.cd_ref) - Number(b.cd_ref))
}

/**
 * Set de `cd_ref` (nombres) passant le filtre courant — MÊME chaîne que `especesFromRows`
 * (story 18-37, AC3 anti-divergence). Sert à remplir le paramètre `?cd_refs=` de la route
 * `/mailles` (option B spike) : carte et table « Espèces de ce taxon » s'accordent toujours
 * sur « quelles espèces passent ». Pur, zéro I/O, zéro React.
 *
 * Filtre LR/statut vide ⇒ helper généralement NON appelé par le client (cd_refs non passé,
 * invariant byte-identique 17-6). Retourne `number[]` (cd_ref PostgreSQL est un int).
 */
export function filteredCdRefs(
  rows: ObservationFiltrableRow[],
  state: FicheFilterState,
  opts: FicheGrainPredicateOpts<ObservationFiltrableRow> = {},
  currentYear?: number,
): number[] {
  // D7 — un ENSEMBLE de `cd_ref` (paramètre `?cd_refs=` de la carte) : identique sur les deux
  // matières, aucune somme d'observations ⇒ l'univers de zone, explicitement.
  const filtered = filterRows(universZone(rows, state, currentYear), state, opts)
  const seen = new Set<string>()
  for (const r of filtered) {
    seen.add(r.cd_ref)
  }
  return [...seen].map(Number)
}

/**
 * Cube STRUCTURE (composition taxonomique : `sunburstTaxo` / `treemapTaxo`) RE-DÉRIVÉ de la
 * matière GRAIN-LIGNE filtrée (story 18-36, AC1/AC3). Réplique la sémantique de
 * `buildTaxonStructureSql` + `composeTaxonStructureCube` (`GROUP BY cd_ref` → `annees[]` sommées
 * par `an_obs`, ascendance `group2_inpn`/`famille`/`ordre`/`classe`/`phylum`/`regne` /
 * `nom_valide`/`nom_vern` par `MAX()`) mais SUR LES LIGNES FILTRÉES : poser un filtre
 * année/mois/lieu/groupe/LR/réglo recompose RÉELLEMENT l'arbre taxonomique, au lieu de servir le
 * cube `/structure` statique (qui ment par omission sur « depuis 2000 » / « Vulnérable »).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `phenoFromRows` ≠ `especesFromRows`/
 * `statutsFromRows`) : AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface`
 * qui les applique, avec `excludeAxis: 'taxo'` (l'abscisse de la carte EST la hiérarchie
 * taxonomique → le drill `taxo` ne doit PAS rétrécir l'arbre lui-même, miroir EXACT de la phéno
 * qui exclut `'mois'`). Tous les AUTRES axes (lieu/mois/année/groupe/LR/réglo) recomposent l'arbre.
 *
 * Ascendance : toutes les lignes d'un `cd_ref` portent la même valeur (déterminée par `cd_ref`,
 * `MAX()` côté SQL) → on retient la 1ʳᵉ valeur NON nulle (≡ `MAX` ignorant les null, patron
 * `especesFromRows`). `annees` sommées par `an_obs`. Ordre des espèces par `cd_ref::int` ASC,
 * années par `an_obs` ASC (parité `ORDER BY cd_ref::int, an_obs` du SQL → support de l'invariant
 * byte-identité AC3). Type de retour `TaxonStructureEspece[]` (assignable aux adaptateurs
 * sunburst/treemap SANS les modifier). Pur, zéro I/O, zéro React.
 *
 * INVARIANT (AC3) : à filtre vide, `compositionTaxoFromRows(filterRows(ficheBaseUniverse(rows,
 * EMPTY), EMPTY))` produit la MÊME liste (mêmes `cd_ref`, mêmes `Σ nb_obs`, même ascendance, même
 * ordre) que `composeTaxonStructureCube` non filtré. Écart documenté = `ficheBaseUniverse`→`com`
 * sans lieu posé (univers serveur exact, anti double-comptage cross-VM bug 3439).
 */
export function compositionTaxoFromRows(
  rows: ObservationFiltrableRow[],
): TaxonStructureEspece[] {
  const byEspece = new Map<
    string,
    {
      nom_valide: string | null
      nom_vern: string | null
      group2_inpn: string | null
      famille: string | null
      ordre: string | null
      classe: string | null
      phylum: string | null
      regne: string | null
      annees: Map<number, number>
    }
  >()
  for (const r of rows) {
    const acc = byEspece.get(r.cd_ref)
    if (acc) {
      acc.nom_valide ??= r.nom_valide
      acc.nom_vern ??= r.nom_vern
      acc.group2_inpn ??= r.group2_inpn
      acc.famille ??= r.famille
      acc.ordre ??= r.ordre
      acc.classe ??= r.classe
      acc.phylum ??= r.phylum
      acc.regne ??= r.regne
      acc.annees.set(r.an_obs, (acc.annees.get(r.an_obs) ?? 0) + r.nb_obs)
    } else {
      byEspece.set(r.cd_ref, {
        nom_valide: r.nom_valide,
        nom_vern: r.nom_vern,
        group2_inpn: r.group2_inpn,
        famille: r.famille,
        ordre: r.ordre,
        classe: r.classe,
        phylum: r.phylum,
        regne: r.regne,
        annees: new Map([[r.an_obs, r.nb_obs]]),
      })
    }
  }
  return [...byEspece.entries()]
    .map(([cd_ref, agg]) => ({
      cd_ref,
      nom_valide: agg.nom_valide,
      nom_vern: agg.nom_vern,
      group2_inpn: agg.group2_inpn,
      famille: agg.famille,
      ordre: agg.ordre,
      classe: agg.classe,
      phylum: agg.phylum,
      regne: agg.regne,
      annees: [...agg.annees.entries()]
        .map(([an_obs, nb_obs]) => ({ an_obs, nb_obs }))
        .sort((a, b) => a.an_obs - b.an_obs),
    }))
    .sort((a, b) => Number(a.cd_ref) - Number(b.cd_ref))
}

/**
 * Valeur de SURLIGNAGE de l'axe année pour l'annuel / l'accumulation (prep-postepic16-10,
 * AC6 — corrige l'écart 1b « anneaux parasites sur CHAQUE année »).
 *
 * Le surlignage lit désormais le SET cliqué (`selectedAnnees`), PLUS la borne `annee` :
 * c'est l'intersection des années cliquées avec celles présentes au rendu (`years`). À set
 * vide (`[]`/absent) ⇒ `null` ⇒ AUCUN anneau peint (la borne seule ne surligne rien — elle
 * ne fait que clipper la data). Clic(s) ⇒ anneaux sur les seules années cliquées présentes.
 */
export function anneeHighlightValue(
  selectedAnnees: number[] | null | undefined,
  years: number[],
): number[] | null {
  if (selectedAnnees == null || selectedAnnees.length === 0) return null
  const present = new Set(years)
  const hits = selectedAnnees.filter((y) => present.has(y))
  return hits.length > 0 ? hits : null
}

/** Années présentes dans `rows`, dédupliquées et triées croissant (D4 / D6). */
export function availableYears(rows: TerritoireBreakdownRow[]): number[] {
  return [...new Set(rows.map((r) => r.an_obs))].sort((a, b) => a - b)
}

/** Mois (1-12) présents dans `rows`, dédupliqués et triés croissant (D4 / D6). */
export function availableMonths(rows: TerritoireBreakdownRow[]): number[] {
  return [...new Set(rows.map((r) => r.mois_obs))].sort((a, b) => a - b)
}

/** Territoire disponible — une entrée par `code_zone` (clé de filtre géographique). */
export interface AvailableTerritoire {
  type_territoire: string
  code_zone: string
  nom_zone: string
}

/**
 * Territoires présents dans `rows`, une entrée par `code_zone` (dédup), triés par
 * `nom_zone` (locale fr). Objet riche pour l'affichage (15-10) ; la clé de filtre
 * reste `code_zone` (cohérent avec `filterRows`).
 */
export function availableTerritoires(rows: TerritoireBreakdownRow[]): AvailableTerritoire[] {
  const byCode = new Map<string, AvailableTerritoire>()
  for (const r of rows) {
    if (!byCode.has(r.code_zone)) {
      byCode.set(r.code_zone, {
        type_territoire: r.type_territoire,
        code_zone: r.code_zone,
        nom_zone: r.nom_zone,
      })
    }
  }
  return [...byCode.values()].sort((a, b) => a.nom_zone.localeCompare(b.nom_zone, 'fr'))
}

/**
 * Résout le LIEU (`{ type, codes[] }`) pour le re-fetch stats serveur (story 17-7, D-STATS.1 ;
 * pluriel, story `backlog-filtres-especes-8-lieu-pluriel-fiche`, AC1/AC5). L'axe `geographic` ne
 * porte que des `code_zone`. UN SEUL type par sélection (une seule VM) :
 *  - `typeLieu` déclaré (lien partagé, héritage de l'accueil, typeahead) : il fait foi, les codes
 *    passent tels quels. C'est le seul chemin d'une fiche `tooLarge`, dont la matière de zone
 *    (`available`) n'est pas servie ; il départage aussi un code présent sous deux types ;
 *  - sinon (lien d'avant la story) : le type du PREMIER code, retrouvé dans `available` (`null` si
 *    introuvable, comme avant) ; les codes d'un autre type sont écartés.
 */
export function resolveStatsLieu(
  geographic: string | string[] | null | undefined,
  available: AvailableTerritoire[],
  typeLieu?: string | null,
): LieuSelection | null {
  const brut = geographic == null ? [] : Array.isArray(geographic) ? geographic : [geographic]
  const codes = [...new Set(brut.filter((c) => c !== ''))]
  if (codes.length === 0) return null
  if (typeLieu) return { type: typeLieu, codes }
  const typeDe = (code: string) => available.find((a) => a.code_zone === code)?.type_territoire
  const type = typeDe(codes[0])
  if (!type) return null
  return { type, codes: codes.filter((c) => typeDe(c) === type) }
}

/**
 * Le filtre posé ne laisse-t-il AUCUNE observation ? (story `backlog-fiche-filtre-sous-seuil`)
 *
 * Seule condition de l'état vide « Aucune observation sur ce filtre ». ⛔ Jamais le seuil « données
 * limitées » (5) : il a été conçu pour l'espèce globalement rare, non filtrée. Appliqué à un filtre,
 * il annonçait « aucune » sur 1 à 4 observations et masquait toute la grille (mesuré le 2026-10-02 :
 * Leucorrhinia rubicunda, 2 observations en 2015).
 *
 * La somme passe par `ficheBaseUniverse` (story comptage 3) : sans lieu, la matière distincte ; avec
 * lieu, les lignes de la zone. `currentYear` n'est pas passé : l'exclusion de l'année en cours ne
 * gouverne pas ce prédicat.
 */
export function deriveFiltreSansObservation(
  rows: TerritoireBreakdownRow[],
  state: FicheFilterState,
  distinct: TerritoireBreakdownRow[] | null,
): boolean {
  const sum = filterRows(ficheBaseUniverse(rows, state, undefined, distinct), state).reduce((acc, r) => acc + r.nb_obs, 0)
  return sum === 0
}

// ─── Accesseurs grain-ligne de l'axe taxo + statuts (story 17-5, T3/T1) ──────────
//
// Le moteur (`filterRows`/`availableAxes`) est agnostique ; ces builders fournissent
// les accesseurs concrets pour la matière grain-ligne `ObservationFiltrableRow`.

/**
 * Colonne grain-ligne du **sous-groupe** « Affiner sous ce <rang> » (Dev Notes
 * §Granularité, Q4 — TRANCHÉ). On affine au rang **immédiatement inférieur DISPONIBLE**
 * dans le contrat 17-2 :
 *
 *   regne→phylum, phylum→classe, classe→ordre, ordre→famille (colonnes `RANG_COL`),
 *   **famille→`nom_valide` (ESPÈCE)** : le `genre` étant délibérément absent des VMs
 *   (archi D1) ET du contrat 17-2, on affine au plus fin disponible. Cas terminal codé
 *   EXPLICITEMENT ici (il n'est PAS dans `RANG_COL`).
 *
 * On s'arrête à UN niveau (pas d'arbre multi-niveaux — ce serait recréer `/especes`, A6).
 */
export function ficheTaxoSubgroupKey(rang: TaxonRangSupra): keyof ObservationFiltrableRow {
  // Délègue à `taxoSubgroupCol` (taxonRang.ts) — source UNIQUE du sous-niveau immédiat,
  // partagée avec la résolution serveur de l'axe `taxo` (story opt-in #1).
  return taxoSubgroupCol(rang) as keyof ObservationFiltrableRow
}

/**
 * Accesseur de l'axe taxo pour `filterRows`/`availableAxes` : lit la colonne de
 * sous-groupe résolue par le rang de la fiche. Renvoie `null` si la valeur est absente
 * (la ligne ne matche alors aucun sous-groupe ⇒ exclue quand l'axe est contraint).
 */
export function ficheTaxoAccessor(
  rang: TaxonRangSupra,
): (row: ObservationFiltrableRow, col?: TaxoFilterCol | null) => string | null {
  const defaultCol = ficheTaxoSubgroupKey(rang)
  return (row, col) => {
    // Story 18-9 (Option B) : `col` (de `state.taxoCol`) PRIME quand fourni (drill-down chart) ;
    // sinon sous-niveau immédiat du rang (chemin dropdown 17-5 — byte-identique, `col` undefined).
    const target = (col ?? defaultCol) as keyof ObservationFiltrableRow
    const v = row[target]
    return typeof v === 'string' && v !== '' ? v : null
  }
}

/**
 * Accesseur de l'axe `groupe` (`group2_inpn`) pour `filterRows`/`availableAxes` (story 18-9).
 * Lit la colonne `group2_inpn` du grain-ligne — INJECTÉ via `opts.groupeAccessor`, JAMAIS via
 * `DEFAULT_FICHE_AXIS_ACCESSORS` (réservé Phase 1 lieu/mois/année) : sur la matière UNION
 * espèce (sans `group2_inpn`), l'axe ne se déclenche pas. Renvoie `null` si la valeur est
 * absente (ligne exclue quand l'axe est contraint), miroir de `ficheTaxoAccessor`.
 */
export function ficheGroupeAccessor(): (row: ObservationFiltrableRow) => string | null {
  return (row) => {
    const v = row.group2_inpn
    return typeof v === 'string' && v !== '' ? v : null
  }
}

/**
 * ─── Domaines de filtre SOURCÉS DES CUBES (story opt-in #5, AC3) ─────────────────────
 *
 * En mode DÉGRADÉ volume + opt-in armé, la matière grain-ligne (`ObservationFiltrableRow[]`)
 * est SAUTÉE (jamais fetchée ≥ seuil) et le découpage `/territoires` est ABSENT (tooLarge).
 * Les domaines des contrôles LR / réglementaire / sous-taxon ne peuvent donc plus être dérivés
 * du grain-ligne. On les source des CUBES déjà calculés (2ᵉ passe bornée par le nombre d'espèces,
 * disponible même sur Aves) : `/statuts` (LR + réglementaire) et `/structure` (sous-taxon).
 *
 * Sémantique IDENTIQUE aux dérivations grain-ligne (mêmes ordres, mêmes tags) — seule la SOURCE
 * change. Purs, zéro I/O, zéro React.
 */

/** Ordre de sévérité LR (décroissant) — partagé avec la dérivation grain-ligne de l'Explorable. */
const LR_SEVERITE_ORDER = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE']

/**
 * Codes Liste Rouge présents dans le cube `/statuts` (story opt-in #5) — distincts, triés par
 * sévérité décroissante. Miroir EXACT de `lrCodes` (Explorable) mais sur le cube au lieu du grain-ligne.
 */
export function cubeListeRougeDomain(especes: ReadonlyArray<TaxonStatutCubeEspece>): string[] {
  const set = new Set<string>()
  for (const e of especes) if (e.lrCode) set.add(e.lrCode)
  return [...set].sort((a, b) => {
    const ia = LR_SEVERITE_ORDER.indexOf(a)
    const ib = LR_SEVERITE_ORDER.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })
}

/** État réglementaire combiné d'une espèce du cube (combo de tags ou `aucun`) — miroir `reglStateAccessor`. */
function cubeReglState(e: TaxonStatutCubeEspece): string {
  const tags: string[] = []
  if (e.protege) tags.push('protege')
  if (e.znieff) tags.push('znieff')
  return tags.length ? tags.slice().sort().join('|') : 'aucun'
}

/**
 * Tags réglementaires présents dans le cube `/statuts` (`'protege'`/`'znieff'`, ordre fixe) —
 * miroir de `reglTags` (Explorable). Vide si aucune espèce protégée/ZNIEFF.
 */
export function cubeStatutReglDomain(especes: ReadonlyArray<TaxonStatutCubeEspece>): string[] {
  const present = new Set<string>()
  for (const e of especes) {
    if (e.protege) present.add('protege')
    if (e.znieff) present.add('znieff')
  }
  return ['protege', 'znieff'].filter((t) => present.has(t))
}

/**
 * Variété réglementaire (≥ 2 états distincts) du cube `/statuts` — parité du garde-fou
 * `availableAxes(['regl'])` (≥ 2 états : un contrôle à choix unique inerte n'est pas offert).
 */
export function cubeStatutReglHasVariety(especes: ReadonlyArray<TaxonStatutCubeEspece>): boolean {
  const states = new Set<string>()
  for (const e of especes) {
    states.add(cubeReglState(e))
    if (states.size >= 2) return true
  }
  return false
}

/**
 * Sous-taxons (domaine de l'axe « Affiner sous ce <rang> ») présents dans le cube `/structure`
 * (story opt-in #5) — distincts, triés (locale fr). Colonne du sous-niveau immédiat résolue par
 * `taxoSubgroupCol(rang)` (source UNIQUE partagée serveur/client : regne→phylum … famille→nom_valide).
 * Miroir de `subgroups` (Explorable) mais sur le cube structure au lieu du grain-ligne.
 */
export function cubeSubgroupDomain(
  especes: ReadonlyArray<TaxonStructureEspece>,
  rang: TaxonRangSupra,
): string[] {
  const col = taxoSubgroupCol(rang) as keyof TaxonStructureEspece
  const set = new Set<string>()
  for (const e of especes) {
    const v = e[col]
    if (typeof v === 'string' && v !== '') set.add(v)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'fr'))
}

/**
 * Construit les accesseurs LR / réglementaire à partir du lookup `statutsParEspece`
 * (keyed `cd_ref`, contrat 17-2). `statutReglementaire` → tags présents (`'protege'` /
 * `'znieff'`), intersectés au filtre multi côté `filterRows`. Miroir de la jointure client
 * `cd_ref → statut` (`dataJoiner`).
 *
 * ⚠️ **`listeRouge` rend une CLÉ D'IDENTITÉ, plus un code nu** (story `backlog-statuts-s2`) :
 * `'LRN|TERFXFR|VU'` quand la portée est connue, `'VU'` sinon. Les deux se comparent avec
 * {@link statutFiltrableMatchAny}, jamais avec `isValueInFilter` — dont l'égalité de chaîne
 * ignorerait le joker de portée et rendrait tout filtre de graphique muet.
 *
 * ⚠️ **`listeRougeCategorie` n'est PAS un doublon** : c'est la même valeur PROJETÉE sur sa
 * seule catégorie, pour les surfaces qui ne raisonnent que là-dessus (options de la barre de
 * filtres, `availableAxes`, surlignage des cubes). Elle est DÉRIVÉE de la clé, jamais calculée
 * en parallèle — un second chemin de dérivation serait, un cran plus bas, la divergence que C2
 * a mesurée. Ces surfaces l'utilisent parce qu'aujourd'hui elles n'offrent que des filtres
 * « toutes portées » : les faire raisonner sur la clé longue changerait le nombre d'options
 * offertes et la visibilité de l'axe — soit tout sauf un no-op.
 *
 * Espèce SANS aucune ligne Liste Rouge ⇒ {@link CLE_SANS_STATUT_LR}, jamais `null` : `null`
 * n'est pas une valeur d'axe (il ne se distingue pas de « aucun filtre »), et « Non évalué »
 * doit rester filtrable le jour où S3/S4 le rendent cliquable.
 */
export function makeStatutAccessors(statutsParEspece: Record<string, StatutEspece>): {
  listeRouge: (row: ObservationFiltrableRow) => string
  listeRougeCategorie: (row: ObservationFiltrableRow) => string | null
  statutReglementaire: (row: ObservationFiltrableRow) => string[]
} {
  const cleDe = (row: ObservationFiltrableRow): string => {
    const s = statutsParEspece[row.cd_ref]
    if (!s || s.lrCode === null) return CLE_SANS_STATUT_LR
    return (
      cleStatutFiltrable({
        cd_type_statut: s.lrTypeStatut ?? null,
        cd_sig: s.lrCdSig ?? null,
        categorie: s.lrCode,
      }) ?? CLE_SANS_STATUT_LR
    )
  }
  return {
    listeRouge: cleDe,
    listeRougeCategorie: (row) => categorieDeCleStatut(cleDe(row)),
    statutReglementaire: (row) => {
      const s = statutsParEspece[row.cd_ref]
      if (!s) return []
      const tags: string[] = []
      if (s.protege) tags.push('protege')
      if (s.znieff) tags.push('znieff')
      return tags
    },
  }
}
