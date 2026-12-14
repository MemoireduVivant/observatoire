// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Re-dérivation PURE des charts de fiche depuis la matière filtrée (Epic 15,
 * story 15-10a — câblage cross-filtering, A.4 / AD5).
 *
 * `phenoFromRows` recalcule la phénologie à partir des `TerritoireBreakdownRow[]`
 * filtrées par le moteur (15-6), pour que cliquer une stat re-filtre les AUTRES (CS1).
 * Vit ici (pur, zéro I/O, zéro React) pour être testé isolément.
 *
 * ⚠️ DOUBLE-COMPTAGE CROSS-TYPE — `phenoFromRows` n'est appelée que lorsqu'un
 * filtre GÉOGRAPHIQUE est posé (mono-territoire en V1 → une seule zone d'un seul
 * type → aucun double-compte). À l'état non contraint, le binding sert la
 * vérité-terrain `/stats` (déjà dédupliquée côté serveur).
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par les présentations partagées avec le territoire (`*Presentation.tsx`).
import type { EspeceStatsPhenoPoint, EspeceStatsAnnuelPoint } from '@/types/fiche-espece'
import type { TaxonStructureEspece, TaxonSaisonGroupePoint, TaxonStatutCubeEspece } from '@/types/fiche-taxon'
import type { FunnelData } from '@/types'
import type { FicheAnneeRange } from './types'
import type { TaxoCol } from './ficheDrillLevel'
import { buildFicheSpeciesRepr, foldEspecesByRepr } from './selectors'
import { especeKey, addEspece } from '@/lib/especeComptable'

/**
 * Prédicat de BORNE année PARTAGÉ (story 18-5 + 18-13). Vrai ssi `year` est dans la borne
 * `filters.annee`. Sémantique BYTE-IDENTIQUE à la borne `annee` de `filterRows` (selectors.ts) :
 * exclut une année ssi `min !== null && year < min` OU `max !== null && year > max`. Source de
 * vérité UNIQUE consommée par `clipAnnuelByYear` (série plate `{an_obs}`) ET `clipBumpByYear`
 * (cube temporel `{x}`), pour que les deux clips appliquent EXACTEMENT la même règle. L'appelant
 * doit avoir écarté le cas « pas de borne » (`annee` nul/bornes nulles ⇒ identité) en amont.
 */
export function isYearWithinAnneeBound(year: number, annee: FicheAnneeRange): boolean {
  return (annee.min === null || year >= annee.min) && (annee.max === null || year <= annee.max)
}

/** Vrai ssi la borne `annee` est « vide » (absente ou bornes toutes deux nulles) ⇒ identité (AC4). */
export function isAnneeBoundEmpty(annee: FicheAnneeRange | null | undefined): annee is null | undefined {
  return annee == null || (annee.min === null && annee.max === null)
}

/**
 * Borne année EFFECTIVE incluant l'exclusion « année en cours » (story 18-29, P16). Quand le flag
 * admin est décoché (`excludeIncompleteYear === true`), on resserre la borne MAX à `currentYear - 1`
 * (l'exclusion `an_obs >= currentYear` ≡ un plafond `<= currentYear - 1`), en préservant le MIN et
 * tout `max` utilisateur plus serré. Sert les branches VERBATIM des bindings (`clipAnnuelByYear`
 * sur `stats.annuel` au cold-start / à l'état non filtré) : ainsi le chart à axe année n'affiche
 * JAMAIS l'année en cours quand le flag l'exclut, AVANT même que la matière grain-ligne ne re-dérive
 * (parité stricte AC5 avec le territoire dès le 1ᵉʳ paint). Flag ≠ `true` ⇒ borne RENVOYÉE TELLE
 * QUELLE (`annee ?? null`). Pur, ne mute pas.
 */
export function excludeIncompleteYearBound(
  annee: FicheAnneeRange | null | undefined,
  excludeIncompleteYear: boolean | undefined,
  currentYear: number,
): FicheAnneeRange | null {
  if (excludeIncompleteYear !== true) return annee ?? null
  const cap = currentYear - 1
  const max = annee?.max != null ? Math.min(annee.max, cap) : cap
  return { min: annee?.min ?? null, max }
}

/**
 * Clippe une SÉRIE ANNUELLE déjà agrégée (`{ an_obs, … }[]`) à la BORNE année
 * `filters.annee` (story 18-5, AC1/AC4). Pendant utilisé par les branches VERBATIM
 * des bindings cross-filter : quand la matière grain-ligne n'est PAS (encore) chargée
 * (`!redrivable` taxon / `!filterable` espèce au 1ᵉʳ rendu), on sert `stats.annuel`
 * du serveur tel quel (1970+) — mais le défaut admin « Depuis 2000 » DOIT déjà clipper
 * l'axe X. Cette fonction applique la borne à la série précalculée, sans matière
 * grain-ligne, là où `filterRowsExcludingYearSelection` (qui opère sur des LIGNES)
 * n'est pas mobilisable.
 *
 * `annee` nul/absent OU bornes toutes deux `null` ⇒ série RENVOYÉE TELLE QUELLE (AC4 :
 * aucun défaut ⇒ plage complète inchangée). Générique `P extends { an_obs }` →
 * préserve `nb_obs`/`nb_especes` (sert observations ET richesse). Pur, ne mute pas.
 */
export function clipAnnuelByYear<P extends { an_obs: number }>(
  serie: ReadonlyArray<P>,
  annee: FicheAnneeRange | null | undefined,
): P[] {
  if (isAnneeBoundEmpty(annee)) return [...serie]
  return serie.filter((p) => isYearWithinAnneeBound(p.an_obs, annee))
}

/**
 * Clippe un CUBE TEMPOREL « bump » (`{ series: [{ id, data: [{ x: année, y }] }], yMax }`) à la
 * BORNE année `filters.annee` (story 18-13, AC1/AC2/AC4 — FRÈRE de `clipAnnuelByYear`). Le bump
 * (`bumpStatutsLR`) est servi VERBATIM depuis le cube `/statuts` serveur (toute la plage, 1970+)
 * et n'a JAMAIS été clippé — au cold-start (et après) son axe X ignorait le plancher admin
 * « Depuis 2000 ». Cette fonction filtre chaque série par l'année (`x`), DROP les séries devenues
 * entièrement nulles (miroir du filtre de `cubeStatutsToBumpSeries`) et RECOMPOSE `yMax` depuis les
 * valeurs restantes — sinon l'échelle log garderait un plafond fantôme issu d'une année amputée.
 *
 * Sémantique de borne IDENTIQUE à `clipAnnuelByYear` (même prédicat `isYearWithinAnneeBound`).
 * `annee` nul/bornes nulles ⇒ props RENVOYÉES TELLES QUELLES (copie défensive, AC2). Générique
 * structurel (`S extends { id; data: {x; y}[] }`) → pas d'import du type composant `BumpLineSerie`.
 * PUR : ne mute NI l'entrée NI ses séries (recopie `data`). NE rend PAS le cube « affecté par les
 * filtres » : c'est un clip de PLAGE AFFICHÉE (plancher non-retirable), le cube reste statique.
 */
export function clipBumpByYear<S extends { id: string; data: { x: number; y: number | null }[] }>(
  props: { series: S[]; yMax: number },
  annee: FicheAnneeRange | null | undefined,
): { series: S[]; yMax: number } {
  if (isAnneeBoundEmpty(annee)) {
    return { series: props.series.map((s) => ({ ...s, data: [...s.data] })), yMax: props.yMax }
  }
  const series = props.series
    .map((s) => ({ ...s, data: s.data.filter((p) => isYearWithinAnneeBound(p.x, annee)) }))
    .filter((s) => s.data.some((p) => p.y !== null))
  const allValues = series.flatMap((s) =>
    s.data.map((d) => d.y).filter((v): v is number => v !== null),
  )
  const yMax = allValues.length > 0 ? Math.max(...allValues) : 10
  return { series, yMax }
}

/**
 * Agrège les lignes filtrées par mois (`mois_obs` 1-12) → points de phénologie.
 * Hors-bornes ignorés. Trié croissant. À n'appeler que sous contrainte géographique
 * (cf. avertissement double-comptage en tête de module).
 *
 * Générique STRUCTUREL (story 17-5) : ne lit que `mois_obs`/`nb_obs`, donc accepte
 * indifféremment l'UNION `TerritoireBreakdownRow` (Phase 1) ET le grain-ligne
 * `ObservationFiltrableRow` (axes taxo/LR/réglementaire). Élargissement PUR (les
 * appelants existants passent `TerritoireBreakdownRow`, qui satisfait la contrainte).
 */
export function phenoFromRows(
  rows: ReadonlyArray<{ mois_obs: number; nb_obs: number }>,
): EspeceStatsPhenoPoint[] {
  const byMonth = new Map<number, number>()
  for (const r of rows) {
    if (r.mois_obs >= 1 && r.mois_obs <= 12) {
      byMonth.set(r.mois_obs, (byMonth.get(r.mois_obs) ?? 0) + r.nb_obs)
    }
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([mois_obs, nb_obs]) => ({ mois_obs, nb_obs }))
}

/**
 * Agrège les lignes filtrées par année (`an_obs`) → points d'évolution annuelle
 * (prep-postepic16-6, AC2). Miroir de `phenoFromRows` côté année : `SUM(nb_obs)
 * GROUP BY an_obs`, trié croissant.
 *
 * Générique STRUCTUREL (story 17-1) : ne lit que `an_obs`/`nb_obs`, donc accepte
 * indifféremment l'UNION `TerritoireBreakdownRow` (Phase 1, espèce) ET le grain-ligne
 * `ObservationFiltrableRow` (taxon — porte `cd_ref` en plus). `nb_obs` est re-dérivable
 * depuis TOUTE matière `{an_obs, nb_obs}` ; la richesse annuelle `nb_especes`/an (qui
 * exige `cd_ref`, présent dans le grain-ligne 17-2) passe par `richesseFromRows`.
 * À appeler après `filterRowsExcludingYearSelection` pour que toutes les années bornées
 * restent présentes (anti-effondrement).
 */
export function annuelFromRows(
  rows: ReadonlyArray<{ an_obs: number; nb_obs: number }>,
): EspeceStatsAnnuelPoint[] {
  const byYear = new Map<number, number>()
  for (const r of rows) {
    byYear.set(r.an_obs, (byYear.get(r.an_obs) ?? 0) + r.nb_obs)
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([an_obs, nb_obs]) => ({ an_obs, nb_obs }))
}

/**
 * Série « bump » de CLASSEMENT DES FAMILLES (story 18-45, AC3) — `y` = RANG par année
 * (1 = plus observée), `null` aux années sans observation. Forme STRUCTURELLE identique à
 * `BumpFamilleSerie` (présentation) → assignable au prop `series` sans importer le composant
 * (lib pure, miroir de `clipBumpByYear`).
 */
export type FamilleRankSerie = { id: string; data: { x: number; y: number | null }[] }

/** Taille du top affiché (parité stricte territoire — `MAX_FAMILIES`). */
const FAMILLE_RANK_MAX = 10

/**
 * CLASSEMENT DES 10 FAMILLES les plus observées, re-dérivé PUR de la matière GRAIN-LIGNE filtrée
 * (story 18-45, AC3). Reproduit **littéralement** la pipeline territoire ([BumpFamilles.tsx]) :
 *  (a) nb_obs cumulé par `(famille, an_obs)` (`famille` nul ⇒ `'Inconnu'`, miroir `sp.famille || 'Inconnu'`) ;
 *  (b) top-10 familles par nb_obs cumulé toutes années (même tri `b-a`, même tie-break stable) ;
 *  (c) rang par année sur le top-10 (rang 1 = max nb_obs cette année-là, tri stable) ;
 *  (d) séries `{ x: année, y: rang|null }` sur TOUTES les années (null = aucune obs), filtre ≥ 2 points.
 *
 * `id` de série = `lb_nom` famille (= `row.famille`) — biais homonymie inter-règne HÉRITÉ du
 * territoire (`perimetreSupra WHERE famille=$1`), hors-scope de correction (Décision F). PAS de
 * gate « min 3 années » ici (porté par la présentation, AC9) ni d'inclusion de la famille
 * sélectionnée (highlight-filter territoire — la fiche s'auto-exclut via `excludeAxis:'taxo'`).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `compositionTaxoFromRows`/`phenoFromRows`) :
 * AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeAxis:'taxo')`
 * qui les applique. Générique STRUCTUREL (`{ an_obs, nb_obs, famille }`) → accepte
 * `ObservationFiltrableRow[]`. Pur, zéro I/O, zéro React.
 */
export function famillesRankFromRows(
  rows: ReadonlyArray<{ an_obs: number; nb_obs: number; famille: string | null }>,
): FamilleRankSerie[] {
  // (a) nb_obs cumulé par (famille, an_obs)
  const familleByYear = new Map<string, Map<number, number>>()
  const yearsSet = new Set<number>()
  for (const r of rows) {
    const famille = r.famille || 'Inconnu'
    yearsSet.add(r.an_obs)
    let ym = familleByYear.get(famille)
    if (!ym) { ym = new Map(); familleByYear.set(famille, ym) }
    ym.set(r.an_obs, (ym.get(r.an_obs) ?? 0) + r.nb_obs)
  }
  const years = [...yearsSet].sort((a, b) => a - b)

  // (b) total par famille → top-10 par nb_obs cumulé
  const familleTotal = new Map<string, number>()
  familleByYear.forEach((ym, f) => {
    let t = 0
    ym.forEach((n) => { t += n })
    familleTotal.set(f, t)
  })
  const topFamilles = [...familleTotal.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, FAMILLE_RANK_MAX)
    .map(([f]) => f)

  // (c) rang par année sur le top-10 (rang 1 = max nb_obs)
  const rankByYear = new Map<number, Map<string, number>>()
  years.forEach((year) => {
    const rankList = topFamilles
      .map((f) => ({ f, nb: familleByYear.get(f)?.get(year) ?? 0 }))
      .sort((a, b) => b.nb - a.nb)
    const yr = new Map<string, number>()
    rankList.forEach(({ f }, i) => yr.set(f, i + 1))
    rankByYear.set(year, yr)
  })

  // (d) séries : null aux années sans obs (conserve l'ordre X), filtre ≥ 2 points
  return topFamilles
    .map((famille) => ({
      id: famille,
      data: years.map((year) => {
        const nbThis = familleByYear.get(famille)?.get(year) ?? 0
        return nbThis === 0
          ? { x: year, y: null }
          : { x: year, y: rankByYear.get(year)?.get(famille) ?? null }
      }),
    }))
    .filter((s) => s.data.filter((d) => d.y !== null).length >= 2)
}

/**
 * Classement des familles RE-DÉRIVÉ du CUBE `/structure` (story 18-45 — repli serveur verbatim).
 * Aplatit les espèces du cube (`{ famille, annees:[{an_obs,nb_obs}] }`) en lignes
 * `{ famille, an_obs, nb_obs }` puis délègue à `famillesRankFromRows` — **le MÊME sélecteur pur**
 * que la re-dérivation grain-ligne ⇒ classement IDENTIQUE (parité garantie).
 *
 * C'est le pendant de `compositionTaxoFromRows`↔cube pour `sunburstTaxo`/`treemapTaxo` : en mode
 * dégradé volume (`obsFiltrables` non fetché), le bump n'a pas de grain → il sert ce cube verbatim
 * (toujours fetché car `bumpFamilles` ∈ `STRUCTURE_CONSUMERS`). À filtre vide non dégradé, cube
 * verbatim et grain re-dérivé coïncident (invariant `composeTaxonStructureCube` ≡ grain, 18-36).
 * `annees` somme déjà par `an_obs` côté serveur ; `famillesRankFromRows` ré-agrège par famille×année
 * (idempotent).
 *
 * `annee` (borne effective, défaut admin « Depuis 2000 » + exclusion année en cours via
 * `excludeIncompleteYearBound`) est appliquée AVANT le classement : le repli verbatim clippe l'axe X
 * ET re-tranche top-10/rang sur le périmètre temporel (parité territoire `filterObservations`). Borne
 * nulle/vide ⇒ toutes les années. Pur, zéro I/O, zéro React.
 */
export function famillesRankFromStructure(
  especes: ReadonlyArray<TaxonStructureEspece>,
  annee: FicheAnneeRange | null = null,
): FamilleRankSerie[] {
  // Borne année APPLIQUÉE AVANT le classement (parité territoire `filterObservations`) : le défaut
  // admin « Depuis 2000 » (+ exclusion année en cours) doit clipper l'axe X ET re-trancher le top-10/
  // rang sur le périmètre temporel, comme le ferait la re-dérivation grain. Borne vide ⇒ toutes les
  // années. ⚠️ Source de vérité de borne UNIQUE (`isYearWithinAnneeBound`) partagée avec les clips.
  const within = isAnneeBoundEmpty(annee) ? () => true : (y: number) => isYearWithinAnneeBound(y, annee)
  const rows = especes.flatMap((e) =>
    e.annees
      .filter((a) => within(a.an_obs))
      .map((a) => ({ famille: e.famille, an_obs: a.an_obs, nb_obs: a.nb_obs })),
  )
  return famillesRankFromRows(rows)
}

/**
 * Datum « RICHESSE vs ABONDANCE » (story 18-49, AC3) — une famille = un point, valeurs BRUTES.
 * `richesse` = nb d'espèces distinctes (X), `nbObs` = nb d'observations (Y, échelle hybride appliquée
 * par la PRÉSENTATION). Forme STRUCTURELLE identique à `ScatterRichessePoint` (présentation) →
 * assignable au prop `points` sans importer le composant (lib pure, miroir de
 * `famillesRankFromRows`/`groupesBubbleFromRows`).
 */
export type ScatterRichesseDatum = { id: string; richesse: number; nbObs: number; groupe: string }

/**
 * RICHESSE vs ABONDANCE re-dérivé PUR de la matière GRAIN-LIGNE filtrée (story 18-49, AC3). Reproduit
 * **byte-identité** la pipeline territoire ([ScatterRichesseAbondance.tsx] `computeFamilleStats`) sur les
 * familles RENSEIGNÉES :
 *  (a) regroupe par `famille` ; `richesse` = `COUNT(DISTINCT cd_ref)` par famille (Set), `nbObs` = somme ;
 *  (b) `groupe` = `group2_inpn || 'Autre'` du **1er point rencontré** (miroir `sp.groupe || 'Autre'`,
 *      affecté à la création de l'entrée famille) ;
 *  (c) filtre `nbObs > 0 && richesse > 0` (parité du build territoire, points vides écartés).
 *
 * ⚠️ `famille` NULLE/VIDE → ligne ÉCARTÉE (PAS de point `'Inconnu'`). Divergence ASSUMÉE vs le territoire
 * (qui montre `sp.famille || 'Inconnu'`) — miroir EXACT de `groupesBubbleFromRows`/`swarmEspecesFromRows` :
 * un point `'Inconnu'` serait un DEAD-END au clic en fiche (le clic poserait l'axe `taxo` col `famille`
 * = `'Inconnu'`, valeur JAMAIS présente dans les VMs → re-scope à 0 ligne → fiche vidée sans issue). La
 * byte-identité territoire reste tenue pour toutes les familles renseignées (seules cliquables).
 *
 * ORDRE d'insertion (1ère occurrence de chaque famille) préservé — PAS de tri, comme le territoire
 * (`familleStats.forEach`). `id` de point = `lb_nom` famille (= `row.famille`) — biais homonymie
 * inter-règne HÉRITÉ du territoire (`perimetreSupra WHERE famille=$1`), hors-scope (risque résiduel).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `famillesRankFromRows`/`groupesBubbleFromRows`) :
 * AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeAxis:'taxo')` qui
 * les applique. Générique STRUCTUREL (`{ cd_ref, nb_obs, famille, group2_inpn }`) → accepte
 * `ObservationFiltrableRow[]`. Valeurs BRUTES (pas de `yTransform`). Pur, zéro I/O, zéro React.
 */
export function scatterRichesseFromRows(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null; nb_obs: number; famille: string | null; group2_inpn: string | null }>,
): ScatterRichesseDatum[] {
  const byFamille = new Map<string, { nbObs: number; cdRefs: Set<string>; groupe: string }>()
  for (const r of rows) {
    // ⚠️ famille nulle/vide ÉCARTÉE (anti DEAD-END, miroir groupesBubbleFromRows/swarmEspecesFromRows).
    if (r.famille == null || r.famille === '') continue
    const famille = r.famille
    let stat = byFamille.get(famille)
    if (!stat) {
      stat = { nbObs: 0, cdRefs: new Set(), groupe: r.group2_inpn || 'Autre' }
      byFamille.set(famille, stat)
    }
    stat.nbObs += r.nb_obs
    // [20-2b] richesse (nb d'espèces par famille) repliée sous-espèce → espèce parente.
    addEspece(stat.cdRefs, r)
  }
  const result: ScatterRichesseDatum[] = []
  byFamille.forEach((stat, famille) => {
    if (stat.nbObs > 0 && stat.cdRefs.size > 0) {
      result.push({ id: famille, richesse: stat.cdRefs.size, nbObs: stat.nbObs, groupe: stat.groupe })
    }
  })
  return result
}

/**
 * RICHESSE vs ABONDANCE RE-DÉRIVÉ du CUBE `/structure` (story 18-49 — repli verbatim en dégradé
 * volume). Aplatit les espèces du cube (`{ cd_ref, famille, group2_inpn, annees:[{an_obs,nb_obs}] }`)
 * en lignes `{ cd_ref, famille, group2_inpn, nb_obs }` (une par année dans la borne) puis délègue à
 * `scatterRichesseFromRows` — **le MÊME sélecteur pur** que la re-dérivation grain ⇒ projection
 * IDENTIQUE (parité garantie). Le `Set` de `cd_ref` dédoublonne les multiples années d'une même
 * espèce (richesse = espèces distinctes, non additive sur l'année).
 *
 * C'est le pendant de `famillesRankFromStructure` : en mode dégradé volume (`obsFiltrables` non
 * fetché), le scatter n'a pas de grain → il sert ce cube verbatim (toujours fetché car
 * `scatterRichesse` ∈ `STRUCTURE_CONSUMERS`). `annee` (borne effective, défaut admin « Depuis 2000 »
 * + exclusion année en cours via `excludeIncompleteYearBound`) est appliquée AVANT l'agrégation : le
 * repli verbatim clippe le périmètre temporel (parité territoire `filterObservations`). Borne
 * nulle/vide ⇒ toutes les années. ⚠️ Source de borne UNIQUE (`isYearWithinAnneeBound`). Le cube
 * `especes.annees` porte `an_obs` (≠ `groupes`/18-47) → la borne EST applicable. Pur, zéro I/O.
 */
export function scatterRichesseFromStructure(
  especes: ReadonlyArray<TaxonStructureEspece>,
  annee: FicheAnneeRange | null = null,
): ScatterRichesseDatum[] {
  const within = isAnneeBoundEmpty(annee) ? () => true : (y: number) => isYearWithinAnneeBound(y, annee)
  const rows = especes.flatMap((e) =>
    e.annees
      .filter((a) => within(a.an_obs))
      // [20-2b] propage cd_ref_sp du cube → richesse repliée aussi en dégradé volume.
      .map((a) => ({ cd_ref: e.cd_ref, cd_ref_sp: e.cd_ref_sp, famille: e.famille, group2_inpn: e.group2_inpn, nb_obs: a.nb_obs })),
  )
  return scatterRichesseFromRows(rows)
}

/**
 * 5 métriques BRUTES par famille pour le radar « Profil biodiversité » (story 18-51, AC3) —
 * DISPLAY-ONLY, séries = familles. Valeurs SANS normalisation (la normalisation per-axe-max est un
 * concern de CONTEXTE, faite en aval par l'adaptateur fiche — ≠ 18-49 où l'échelle vivait dans la
 * présentation). Type défini SANS import composant (lib pure).
 */
export type RadarFamilleRawValues = {
  /** Richesse spécifique = `COUNT(DISTINCT cd_ref)` de la famille. */
  nb_esp: number
  /** Abondance = `Σ nb_obs`. */
  nb_obs: number
  /** % d'espèces menacées (UICN ∈ {CR,EN,VU}), arrondi 1 décimale. */
  taux_menacees: number
  /** Étendue saisonnière = `COUNT(DISTINCT mois_obs)` (1..12). */
  saisonnalite: number
  /** Ancienneté des données = `COUNT(DISTINCT an_obs)`. */
  anciennete: number
}

/** Une série radar = une famille + ses 5 métriques brutes (story 18-51). */
export type RadarFamilleSerie = { famille: string; raw: RadarFamilleRawValues }

/**
 * Catégories UICN « menacées » du radar = `{CR, EN, VU}` STRICT — IDENTIQUE à la sémantique du
 * radar territoire (`startsWith('VU'|'EN'|'CR')`, [RadarComparaison.tsx]) et de `KpiCards` / la
 * table famille de `statDataExtractors`. ⚠️ Distinct de `LR_MENACE_CATEGORIES` (= M3 = `CR+EN+VU+NT`,
 * inclut la quasi-menacée) : le radar reste sur la définition STRICTE (axe « espèces menacées (%) »).
 */
const RADAR_MENACEES_CODES = new Set<string>(['CR', 'EN', 'VU'])

/**
 * PROFIL BIODIVERSITÉ re-dérivé PUR de la matière GRAIN-LIGNE filtrée (story 18-51, AC3). Regroupe
 * par `famille || 'Inconnu'` (display-only ⇒ AUCUN risque de DEAD-END au clic, donc on CONSERVE
 * `'Inconnu'` — divergence ASSUMÉE vs `scatterRichesseFromRows`/18-49 qui l'écarte par anti-dead-end ;
 * ici le radar n'émet aucun filtre). Pour chaque famille, 5 métriques BRUTES :
 *  - `nb_esp` = `COUNT(DISTINCT cd_ref)` (Set) ;
 *  - `nb_obs` = `Σ nb_obs` ;
 *  - `taux_menacees` = `round((cd_ref menacés / nb_esp) × 1000) / 10`, menacé = `statutsParEspece[cd_ref].lrCode`
 *    ∈ `RADAR_MENACEES_CODES` (classification 18-35 RÉUTILISÉE via le `lrCode` normalisé, jamais ré-implémentée) ;
 *  - `saisonnalite` = `COUNT(DISTINCT mois_obs)` ;
 *  - `anciennete` = `COUNT(DISTINCT an_obs)`.
 *
 * `id`/`famille` = `lb_nom` famille brut — biais homonymie inter-règne HÉRITÉ du grain (`perimetreSupra
 * WHERE famille=$1`), hors-scope (aligné territoire). PAS de dédoublonnage par `cd_ref` (garde-fou story).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `scatterRichesseFromRows`/`groupesBubbleFromRows`) :
 * AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, SANS excludeAxis)` qui les
 * applique (display-only : TOUS les filtres, y compris `taxo`). Générique STRUCTUREL → accepte
 * `ObservationFiltrableRow[]`. `statutsParEspece` typé structurellement (`{ lrCode }`) → accepte
 * `StatutEspece`. Pur, zéro I/O, zéro React.
 */
export function radarFromRows(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null; nb_obs: number; mois_obs: number; an_obs: number; famille: string | null }>,
  statutsParEspece: Record<string, { lrCode: string | null }>,
): RadarFamilleSerie[] {
  // [20-2b / AC10] Repli du DÉNOMBREMENT sur cd_ref_sp, lecture du STATUT sur cd_ref réel :
  // `cdRefsSp` (espèces repliées → nb_esp + dénominateur du taux) et `menaceesSp` (espèces
  // repliées ayant AU MOINS un cd_ref réel menacé). Le statut « menacé » est évalué sur le cd_ref
  // réel (statutsParEspece[r.cd_ref]) mais dédupliqué par cd_ref_sp → menaceesSp ⊆ cdRefsSp, donc
  // `menacees ≤ nb_esp` toujours (taux borné à 100 %). Une espèce compte comme « menacée » dès
  // qu'un de ses taxons infra l'est. (Review 20-2b : évite un taux > 100 % si ≥2 SSES menacées.)
  const byFamille = new Map<
    string,
    { cdRefsSp: Set<string>; menaceesSp: Set<string>; nbObs: number; mois: Set<number>; annees: Set<number> }
  >()
  for (const r of rows) {
    const famille = r.famille != null && r.famille !== '' ? r.famille : 'Inconnu'
    let stat = byFamille.get(famille)
    if (!stat) {
      stat = { cdRefsSp: new Set(), menaceesSp: new Set(), nbObs: 0, mois: new Set(), annees: new Set() }
      byFamille.set(famille, stat)
    }
    // ⚠️ [backlog-comptage-especes-rangs-supra / D4] Le gate porte sur les SEULS axes
    // « espèces » (nb_esp, taux menacées). Le VOLUME — nb_obs, saisonnalité, ancienneté —
    // continue d'intégrer les taxons déterminés au genre : leurs observations sont réelles,
    // et les retirer amputerait le volume affiché de la famille (pire que le sur-comptage
    // qu'on corrige). C'est le mode d'échec le plus probable de la story ; il se joue ici.
    const sp = especeKey(r)
    if (sp !== null) {
      stat.cdRefsSp.add(sp)
      const lr = statutsParEspece[r.cd_ref]?.lrCode
      if (lr && RADAR_MENACEES_CODES.has(lr)) stat.menaceesSp.add(sp)
    }
    stat.nbObs += r.nb_obs
    if (r.mois_obs) stat.mois.add(r.mois_obs)
    if (r.an_obs) stat.annees.add(r.an_obs)
  }
  const result: RadarFamilleSerie[] = []
  byFamille.forEach((stat, famille) => {
    const nb_esp = stat.cdRefsSp.size
    if (nb_esp === 0) return
    const menacees = stat.menaceesSp.size
    result.push({
      famille,
      raw: {
        nb_esp,
        nb_obs: stat.nbObs,
        taux_menacees: Math.round((menacees / nb_esp) * 1000) / 10,
        saisonnalite: stat.mois.size,
        anciennete: stat.annees.size,
      },
    })
  })
  return result
}

/**
 * Bulle plate de GROUPE TAXONOMIQUE (story 18-47, AC3) — `{ id: group2_inpn, value: nb_obs }`.
 * Forme STRUCTURELLE identique à `GroupBubbleDatum` (présentation) → assignable au prop `bubbles`
 * sans importer le composant (lib pure, miroir de `compositionTaxoFromRows`/`famillesRankFromRows`).
 */
export type GroupBubbleDatum = { id: string; value: number }

/**
 * GROUPES TAXONOMIQUES (`group2_inpn`) re-dérivés PUR de la matière GRAIN-LIGNE filtrée (story 18-47,
 * AC3). Reproduit la pipeline territoire ([GroupBubble.tsx] `computeStats`) au niveau `group2` PLAT
 * (Décision E — pas de drill-stack en fiche) : somme `nb_obs` par `group2_inpn`, trié desc.
 *
 * ⚠️ `group2_inpn` NUL → ligne ÉCARTÉE (pas de bulle `'Inconnu'`). Parité de CONTENU avec le repli
 * cube `groupesBubbleFromSaison` : `buildTaxonSaisonnaliteGroupeSql` filtre `group2_inpn IS NOT NULL`
 * (le cube ne fabrique JAMAIS d'`'Inconnu'`), donc le grain doit l'écarter aussi — sinon la bulle
 * `'Inconnu'` (chemin grain uniquement) serait un DEAD-END au clic : l'axe `groupe` de la fiche (18-9,
 * `groupeAccessor` → `group2_inpn` brut, prédicat `v == null ⇒ exclu`) ne sait pas honorer la valeur
 * `'Inconnu'` → re-scope sur ce groupe ⇒ fiche vidée. Divergence assumée vs le territoire (qui montre
 * `species.group2 || 'Inconnu'`) : l'axe `groupe` fiche est mono-niveau et calé sur le cube.
 *
 * `id` de bulle = `group2_inpn` brut — biais homonymie inter-règne HÉRITÉ du territoire, hors-scope
 * (risque résiduel assumé). ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `compositionTaxoFromRows`) :
 * AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeAxis:'groupe')` qui
 * les applique. Générique STRUCTUREL (`{ group2_inpn, nb_obs }`) → accepte `ObservationFiltrableRow[]`.
 * Pur, zéro I/O, zéro React.
 */
export function groupesBubbleFromRows(
  rows: ReadonlyArray<{ nb_obs: number } & TaxoColsRow>,
  // story S3 (ADR-18Cx-01) — colonne de regroupement PARAMÉTRABLE (= `currentCol` du moteur de drill
  // 18-63). Défaut `group2` ⇒ comportement BYTE-IDENTIQUE à 18-47 (bulle group2 plate, non-régression
  // garantie par les tests existants). Réutilise `taxoColValue` (≠ ré-implémenter `group2 → group2_inpn`).
  opts: { groupeCol: TaxoCol } = { groupeCol: 'group2' },
): GroupBubbleDatum[] {
  const byGroupe = new Map<string, number>()
  for (const r of rows) {
    const g = taxoColValue(r, opts.groupeCol)
    if (g == null || g === '') continue
    byGroupe.set(g, (byGroupe.get(g) ?? 0) + r.nb_obs)
  }
  return [...byGroupe.entries()]
    .map(([id, value]) => ({ id, value }))
    .sort((a, b) => b.value - a.value)
}

/**
 * Groupes taxonomiques RE-DÉRIVÉS du CUBE `/structure` (story 18-47 — repli verbatim en dégradé
 * volume). Agrège la saisonnalité par groupe (`saisonnaliteGroupe`, grain `mois × group2_inpn`) par
 * `group2_inpn` ⇒ MÊME forme que `groupesBubbleFromRows` (parité de forme garantie : à fixture
 * équivalente, `groupesBubbleFromSaison(saison) ≡ groupesBubbleFromRows(grain)` — total `nb_obs` par
 * group2). C'est le pendant de `compositionTaxoFromRows`↔cube : en mode dégradé volume
 * (`obsFiltrables` non fetché), la bulle n'a pas de grain → elle sert ce cube verbatim (déjà fetché
 * car `groupes` ∈ `STRUCTURE_CONSUMERS`, comme `heatmapGroupe` qui lit la même source).
 *
 * ⚠️ PAS de borne année : `TaxonSaisonGroupePoint` est grainé `(mois × group2_inpn)`, SANS `an_obs`
 * (≠ `especes.annees` du repli `bumpFamilles`). La bulle n'a d'ailleurs PAS d'axe X = année
 * (Décision F) → rien à clipper temporellement ; le repli verbatim affiche les totaux toute-période
 * par groupe (honnête, lecture seule, `unfilteredHint` affiché). Divergence assumée vs la mention
 * « borne année » de l'AC3 (résidu du patron `bumpFamilles` dont le cube source porte l'année).
 * `nb_obs` ré-agrégé par groupe (idempotent). Pur, zéro I/O, zéro React.
 */
export function groupesBubbleFromSaison(
  saison: ReadonlyArray<TaxonSaisonGroupePoint>,
): GroupBubbleDatum[] {
  return groupesBubbleFromRows(saison.map((p) => ({ group2_inpn: p.group2_inpn, nb_obs: p.nb_obs })))
}

/**
 * SAISONNALITÉ `(mois × group2_inpn)` re-dérivée PUR de la matière GRAIN-LIGNE filtrée (story 18-69) —
 * le pendant grain de `buildTaxonSaisonnaliteGroupeSql` (cube `saisonnaliteGroupe`). Agrège `nb_obs`
 * par couple `(mois_obs × group2_inpn)` ⇒ MÊME forme `TaxonSaisonGroupePoint[]` que le cube (parité de
 * forme garantie : à fixture équivalente, `heatmapPointsFromRows(grain) ≡ cube` au total `nb_obs` par
 * cellule). Câblé en double-chemin avec le cube verbatim côté `FicheTaxonCrossFilterBinding` (heatmap
 * RE-DÉRIVE sur la borne année — parité territoire `HeatmapMoisGroupe` qui applique aussi l'année —
 * quand `obsFiltrables` est présent ; repli cube en dégradé tooLarge).
 *
 * ⚠️ Parité de CONTENU avec le cube (`buildTaxonSaisonnaliteGroupeSql` filtre `group2_inpn IS NOT NULL
 * AND mois_obs IS NOT NULL`) : on ÉCARTE `group2_inpn` nul/vide (jamais de bucket `'Inconnu'`, miroir
 * `groupesBubbleFromRows` — sinon DEAD-END au clic, l'axe `groupe` fiche n'honore pas `'Inconnu'`) ET
 * `mois_obs` hors [1,12]. Sélecteur PUR sur lignes DÉJÀ filtrées (style `groupesBubbleFromRows`) : AUCUN
 * `filterRows`/`ficheBaseUniverse` interne — c'est le binding (patron manuel `chordStatuts`, neutralisant
 * les DEUX axes surlignés `temporal`+`groupe`) qui les applique. Générique STRUCTUREL → accepte
 * `ObservationFiltrableRow[]`. Pur, zéro I/O, zéro React.
 */
export function heatmapPointsFromRows(
  rows: ReadonlyArray<{ mois_obs: number | null; nb_obs: number } & TaxoColsRow>,
  // story S3 (ADR-18Cx-01) — colonne de LIGNE PARAMÉTRABLE (= `currentCol` du moteur de drill 18-63).
  // Défaut `group2` ⇒ BYTE-IDENTIQUE à 18-69 (lignes = group2). Le champ porteur reste `group2_inpn`
  // (la présentation lit le `serieId` = id de ligne sans connaître le rang réel — carrier neutre).
  opts: { groupeCol: TaxoCol } = { groupeCol: 'group2' },
): TaxonSaisonGroupePoint[] {
  const byGroupeMois = new Map<string, Map<number, number>>()
  for (const r of rows) {
    const g = taxoColValue(r, opts.groupeCol)
    if (g == null || g === '') continue
    const m = r.mois_obs
    if (m == null || m < 1 || m > 12) continue
    let moisMap = byGroupeMois.get(g)
    if (!moisMap) {
      moisMap = new Map()
      byGroupeMois.set(g, moisMap)
    }
    moisMap.set(m, (moisMap.get(m) ?? 0) + r.nb_obs)
  }
  const points: TaxonSaisonGroupePoint[] = []
  for (const [g, moisMap] of byGroupeMois) {
    for (const [m, nb_obs] of moisMap) {
      points.push({ mois_obs: m, group2_inpn: g, nb_obs })
    }
  }
  return points
}

/**
 * Projection du STREAM « Évolution des groupes » (story 18-53, AC3) — `{ data, keys, years }` au
 * format `ResponsiveStream` (X = année, séries empilées = `group2_inpn`, valeur = `nb_obs`). Forme
 * STRUCTURELLE assignable aux props `GroupsEvolutionStreamPresentation` sans importer le composant
 * (lib pure ; `data` ≡ `StreamDatum[]`). FUSION : axe X = année (de `famillesRankFromRows`/18-45) ×
 * séries = `group2_inpn` (de `groupesBubbleFromRows`/18-47).
 */
export type EvolutionGroupesProjection = {
  data: Array<Record<string, number | string>>
  keys: string[]
  years: number[]
}

/**
 * ÉVOLUTION DES GROUPES re-dérivée PUR de la matière GRAIN-LIGNE filtrée (story 18-53, AC3).
 * Reproduit la pipeline territoire ([GroupsEvolutionStream.tsx]) : somme `nb_obs` par
 * `(an_obs × group2_inpn)` ; `keys` = groupes triés alphabétiquement (parité tri territoire
 * `Array.from(allGroups).sort()`), `years` = années triées asc ; `data` = une ligne par année
 * `{ year: String(an_obs), [group]: nb_obs }` (0 si le groupe est absent cette année-là).
 *
 * ⚠️ `group2_inpn` NUL/VIDE → ligne ÉCARTÉE (PAS de série `'Inconnu'`). Parité de CONTENU 18-47
 * (miroir `groupesBubbleFromRows`/`swarmEspecesFromRows`) ET anti DEAD-END : cliquer la LÉGENDE pose
 * `groupe=<group2_inpn>` que l'axe `groupe` fiche (18-9, prédicat `v == null ⇒ exclu`) ne sait pas
 * honorer pour `'Inconnu'` → fiche vidée. Divergence assumée vs le STREAM territoire (qui montre
 * `sp[taxoField] || 'Inconnu'`) : l'axe `groupe` fiche est mono-niveau, calé sur le cube ; même
 * mécanique de clic-par-groupe que `groupes`/18-47. `id` de série = `group2_inpn` brut — biais
 * homonymie inter-règne HÉRITÉ du territoire, hors-scope (risque résiduel assumé).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `groupesBubbleFromRows`/`famillesRankFromRows`) :
 * AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeAxis:'groupe')`
 * qui les applique. Générique STRUCTUREL (`{ an_obs, nb_obs, group2_inpn }`) → accepte
 * `ObservationFiltrableRow[]`. Pur, zéro I/O, zéro React.
 */
/**
 * CŒUR PARTAGÉ de la projection « empilé par groupe × année » (story 18-67). Extrait
 * d'`evolutionGroupesFromRows` (18-53) pour être réutilisé à colonne d'empilement PARAMÉTRABLE
 * par `annuelGroupeFromRows` : `SUM(nb_obs) GROUP BY (an_obs × accessor(row))`, `keys` triés alpha,
 * `years` triés asc, `data` = `{ year, [group]: nb_obs }` (0 si le groupe est absent l'année).
 *
 * `accessor` lit la colonne d'empilement (group2_inpn hard-codé pour `evolutionGroupes` ; `currentCol`
 * dynamique pour l'annuel ventilé). ⚠️ Valeur d'empilement NULLE/VIDE → ligne ÉCARTÉE (anti DEAD-END
 * au clic légende, miroir `groupesBubbleFromRows`/`evolutionGroupesFromRows`). PUR, zéro I/O, zéro React.
 */
function groupeProjFromRows<R extends { an_obs: number; nb_obs: number }>(
  rows: ReadonlyArray<R>,
  accessor: (row: R) => string | null,
): EvolutionGroupesProjection {
  const yearGroup = new Map<number, Map<string, number>>()
  const groupsSet = new Set<string>()
  for (const r of rows) {
    const g = accessor(r)
    if (g == null || g === '') continue
    groupsSet.add(g)
    let ym = yearGroup.get(r.an_obs)
    if (!ym) { ym = new Map(); yearGroup.set(r.an_obs, ym) }
    ym.set(g, (ym.get(g) ?? 0) + r.nb_obs)
  }
  const years = [...yearGroup.keys()].sort((a, b) => a - b)
  const keys = [...groupsSet].sort()
  const data: Array<Record<string, number | string>> = years.map((year) => {
    const entry: Record<string, number | string> = { year: year.toString() }
    const ym = yearGroup.get(year)
    keys.forEach((g) => { entry[g] = ym?.get(g) ?? 0 })
    return entry
  })
  return { data, keys, years }
}

export function evolutionGroupesFromRows(
  rows: ReadonlyArray<{ an_obs: number; nb_obs: number; group2_inpn: string | null }>,
): EvolutionGroupesProjection {
  // Délègue au cœur partagé avec l'accesseur group2_inpn HARD-CODÉ → comportement BYTE-IDENTIQUE
  // à l'implémentation 18-53 (non-régression garantie par le test existant).
  return groupeProjFromRows(rows, (r) => r.group2_inpn)
}

/** Sous-ensemble des colonnes taxo d'empilement, PARTAGÉ par les ventilations annuel (18-67) et richesse (18-68). */
type TaxoColsRow = {
  group2_inpn?: string | null
  ordre?: string | null
  famille?: string | null
  classe?: string | null
  phylum?: string | null
  regne?: string | null
}

/** Ligne minimale portant TOUTES les colonnes taxo d'empilement (sous-ensemble d'`ObservationFiltrableRow`). */
type AnnuelGroupeRow = { an_obs: number; nb_obs: number } & TaxoColsRow

/**
 * Valeur d'empilement d'une ligne pour un maillon `TaxoCol` (story 18-67) — résout le décalage de
 * nom entre le maillon de chaîne `'group2'` (18-63) et la colonne dénormalisée `group2_inpn` de la VM ;
 * les autres maillons (`ordre`/`famille`/`classe`/`phylum`/`regne`) portent le MÊME nom que la colonne.
 * Lit UNIQUEMENT les colonnes taxo (`TaxoColsRow`) → réutilisable par l'annuel (`nb_obs`) ET la richesse
 * (`cd_ref`) sans coupler au reste de la ligne.
 */
function taxoColValue(row: TaxoColsRow, col: TaxoCol): string | null {
  switch (col) {
    case 'group2': return row.group2_inpn ?? null
    case 'ordre': return row.ordre ?? null
    case 'famille': return row.famille ?? null
    case 'classe': return row.classe ?? null
    case 'phylum': return row.phylum ?? null
    case 'regne': return row.regne ?? null
  }
}

/**
 * « OBSERVATIONS PAR ANNÉE » VENTILÉE par groupe taxonomique (story 18-67, AC1/AC5/AC10) — re-dérivée
 * PURE de la matière GRAIN-LIGNE filtrée. CALQUE 1:1 d'`evolutionGroupesFromRows` (même grain
 * `(an_obs × <groupeCol>)`, même cœur `groupeProjFromRows`, même écart valeur nulle/vide, même forme
 * `{ data, keys, years }`) MAIS à colonne d'empilement PARAMÉTRABLE (`opts.groupeCol` = le `currentCol`
 * du moteur de drill 18-63, ≠ `group2_inpn` hard-codé) : Gastéropodes au plancher → empile par `ordre` ;
 * après drill ordre→famille → empile par `famille`.
 *
 * ⚠️ INVARIANT DE PARITÉ TOTALE (AC5) : à fixture SANS valeur de groupe nulle, pour chaque année
 * `Σ_keys data[year] === annuelFromRows(rows)[year].nb_obs` (= la hauteur de la barre mono-série d'avant).
 * Les lignes à `groupeCol` nul/vide sont écartées (anti DEAD-END) → écart documenté par fixture si nulls.
 *
 * Sélecteur PUR sur lignes DÉJÀ filtrées (style `evolutionGroupesFromRows`) : AUCUN `filterRows`
 * interne — c'est `redriveSurface(…, excludeAxis:<seriesAxis>)` qui applique les filtres. Générique
 * STRUCTUREL (`AnnuelGroupeRow` ⊆ `ObservationFiltrableRow`). Pur, zéro I/O, zéro React.
 */
export function annuelGroupeFromRows(
  rows: ReadonlyArray<AnnuelGroupeRow>,
  opts: { groupeCol: TaxoCol },
): EvolutionGroupesProjection {
  return groupeProjFromRows(rows, (r) => taxoColValue(r, opts.groupeCol))
}

/** Ligne minimale pour la ventilation RICHESSE (story 18-68) : porte `cd_ref` (+ [20-2b] `cd_ref_sp`, COUNT DISTINCT replié) + les colonnes taxo. */
type RichesseGroupeRow = { an_obs: number; cd_ref: string; cd_ref_sp?: string | null } & TaxoColsRow

/**
 * CŒUR PARTAGÉ de la projection « richesse empilée par groupe × année » (story 18-68) — JUMELLE
 * `COUNT(DISTINCT cd_ref)` de `groupeProjFromRows` : au lieu de SOMMER `nb_obs`, accumule un
 * `Set<cd_ref>` par `(an_obs × accessor(row))` et projette sa CARDINALITÉ. Fusion structurelle de
 * `richesseFromRows` (primitif `Set<cd_ref>` par année) et de la dimension groupe d'`annuelGroupeFromRows`.
 *
 * ⚠️ Sémantique NON négociable (ADR-18D-07) : la cellule = `Set<cd_ref>.size`, JAMAIS `Σ nb_obs`. Une
 * espèce vue N fois la même année dans le même groupe compte 1 ; une espèce vue sur N années compte 1
 * PAR année (`Set` propre à chaque `(année × groupe)`, jamais fusionné entre années). Valeur d'empilement
 * NULLE/VIDE → ligne ÉCARTÉE (anti DEAD-END légende, parité Décision E). `keys` triés alpha, `years` triés
 * asc, `data` = `{ year, [group]: Set.size }` (0 si le groupe est absent l'année). PUR, zéro I/O, zéro React.
 */
function richesseGroupeProjFromRows<R extends { an_obs: number; cd_ref: string; cd_ref_sp?: string | null }>(
  rows: ReadonlyArray<R>,
  accessor: (row: R) => string | null,
): EvolutionGroupesProjection {
  const yearGroup = new Map<number, Map<string, Set<string>>>()
  const groupsSet = new Set<string>()
  for (const r of rows) {
    const g = accessor(r)
    if (g == null || g === '') continue
    groupsSet.add(g)
    let ym = yearGroup.get(r.an_obs)
    if (!ym) { ym = new Map(); yearGroup.set(r.an_obs, ym) }
    let set = ym.get(g)
    if (!set) { set = new Set(); ym.set(g, set) }
    // [20-2b] richesse par (année × groupe) repliée sous-espèce → espèce parente.
    addEspece(set, r)
  }
  const years = [...yearGroup.keys()].sort((a, b) => a - b)
  const keys = [...groupsSet].sort()
  const data: Array<Record<string, number | string>> = years.map((year) => {
    const entry: Record<string, number | string> = { year: year.toString() }
    const ym = yearGroup.get(year)
    keys.forEach((g) => { entry[g] = ym?.get(g)?.size ?? 0 })
    return entry
  })
  return { data, keys, years }
}

/**
 * « RICHESSE PAR ANNÉE » VENTILÉE par groupe taxonomique (story 18-68, AC1/AC5) — JUMELLE
 * `COUNT(DISTINCT cd_ref)` de `annuelGroupeFromRows` (≠ `SUM(nb_obs)`, distinction sémantique NON
 * négociable ADR-18D-07 : c'est le test qui prouve que 18-68 ≠ 18-67). Re-dérivée PURE de la matière
 * GRAIN-LIGNE filtrée, colonne d'empilement PARAMÉTRABLE (`opts.groupeCol` = le `currentCol ?? floor` du
 * moteur de drill 18-63) : Gastéropodes au plancher → empile par `ordre` ; après drill ordre→famille →
 * empile par `famille`.
 *
 * ⚠️ INVARIANT DE PARITÉ TOTALE (AC5) : à fixture SANS valeur de groupe nulle, pour chaque année
 * `Σ_keys data[year] === richesseFromRows(rows)[year].nb_especes` (= la richesse mono-série actuelle) —
 * car `groupeCol` PARTITIONNE les `cd_ref` (un taxon a exactement une valeur de la colonne), donc les
 * groupes partitionnent les espèces, sans double-comptage. Les lignes à `groupeCol` nul/vide sont
 * écartées (anti DEAD-END) → la somme empilée est alors INFÉRIEURE au total de cette cohorte (caveat AC5.13).
 *
 * Sélecteur PUR sur lignes DÉJÀ filtrées (style `richesseFromRows`/`annuelGroupeFromRows`) : AUCUN
 * `filterRows` interne — c'est `redriveSurface(…, excludeAxis:<seriesAxis>)` qui applique les filtres.
 * Générique STRUCTUREL (`RichesseGroupeRow` ⊆ `ObservationFiltrableRow`). Pur, zéro I/O, zéro React.
 */
export function richesseGroupeFromRows(
  rows: ReadonlyArray<RichesseGroupeRow>,
  opts: { groupeCol: TaxoCol },
): EvolutionGroupesProjection {
  return richesseGroupeProjFromRows(rows, (r) => taxoColValue(r, opts.groupeCol))
}

/**
 * Évolution des groupes RE-DÉRIVÉE du CUBE `/structure` (story 18-53, AC3 — repli verbatim en dégradé
 * volume). Aplatit les espèces du cube (`{ group2_inpn, annees:[{an_obs,nb_obs}] }`) en lignes
 * `{ group2_inpn, an_obs, nb_obs }` puis délègue à `evolutionGroupesFromRows` — **le MÊME sélecteur
 * pur** que la re-dérivation grain-ligne ⇒ projection IDENTIQUE (parité cube↔grain garantie).
 *
 * ⚠️ Source = `especes` (PAS `saisonnaliteGroupe`) : `evolutionGroupes` a un axe X = année, et seul
 * `especes.annees` porte `an_obs` (≠ `groupes`/18-47 dont le repli `saisonnaliteGroupe` est sans
 * `an_obs`). C'est un rollup compositionTaxo-like keyé `group2_inpn` (clone de `famillesRankFromStructure`).
 *
 * `annee` (borne effective, défaut admin « Depuis 2000 » + exclusion année en cours via
 * `excludeIncompleteYearBound`) est appliquée AVANT l'agrégation : le repli verbatim clippe l'axe X
 * sur le périmètre temporel (parité territoire `filterObservations` ; `especes.annees` porte `an_obs`
 * ⇒ borne applicable, ≠ `groupesBubbleFromSaison`). Borne nulle/vide ⇒ toutes les années. Pur, zéro I/O.
 */
export function evolutionGroupesFromStructure(
  especes: ReadonlyArray<TaxonStructureEspece>,
  annee: FicheAnneeRange | null = null,
): EvolutionGroupesProjection {
  const within = isAnneeBoundEmpty(annee) ? () => true : (y: number) => isYearWithinAnneeBound(y, annee)
  const rows = especes.flatMap((e) =>
    e.annees
      .filter((a) => within(a.an_obs))
      .map((a) => ({ group2_inpn: e.group2_inpn, an_obs: a.an_obs, nb_obs: a.nb_obs })),
  )
  return evolutionGroupesFromRows(rows)
}

/**
 * Point d'espèce du SWARM « Distribution individuelle espèces » (story 18-50, AC3) — un `cd_ref`
 * dimensionné au nb d'observations, réparti en COLONNE par `group2_inpn`. Forme STRUCTURELLE identique
 * à `SwarmEspeceDatum` (présentation) → assignable au prop `data` sans importer le composant (lib pure,
 * miroir de `GroupBubbleDatum`/`ScatterRichesseDatum`).
 */
export type SwarmEspeceDatum = { id: string; groupe: string; nbObs: number; nomValide: string; nomVern: string }

/**
 * ESPÈCES INDIVIDUELLES (grain `cd_ref`) re-dérivées PUR de la matière GRAIN-LIGNE filtrée (story 18-50,
 * AC3). Reproduit la pipeline territoire ([SwarmplotEspeces.tsx] `cdRefObs`) : somme `nb_obs` par
 * `cd_ref`, **top-300 par nb_obs DESC** ; champ de colonne = `group2_inpn` (mono-niveau en fiche,
 * Décision B). `nomValide`/`nomVern` portés par le grain (fonctionnellement déterminés par `cd_ref`).
 *
 * ⚠️ `group2_inpn` NUL/VIDE → espèce ÉCARTÉE (pas de colonne `'Inconnu'`). Parité de CONTENU avec le
 * repli cube `swarmEspecesFromStructure` ET anti DEAD-END (miroir `groupesBubbleFromRows`, fix 31f6a54
 * de 18-47) : cliquer un point pose `groupe=<group2_inpn>` que l'axe `groupe` fiche (18-9, prédicat
 * `v == null ⇒ exclu`) ne sait pas honorer pour `'Inconnu'` → fiche vidée. Divergence assumée vs le
 * territoire (qui montre `sp[groupField] || 'Inconnu'`) : l'axe `groupe` fiche est mono-niveau, calé
 * sur le cube ; même mécanique de clic-par-groupe que `groupes`/18-47.
 *
 * `id` de point = `cd_ref` ; `groupe` = `group2_inpn` brut — biais homonymie inter-règne HÉRITÉ du
 * territoire, hors-scope (risque résiduel assumé). ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style
 * `groupesBubbleFromRows`/`scatterRichesseFromRows`) : AUCUN `filterRows`/`ficheBaseUniverse` interne —
 * c'est `redriveSurface(…, excludeAxis:'groupe')` qui les applique. Générique STRUCTUREL
 * (`{ cd_ref, nb_obs, group2_inpn, nom_valide, nom_vern }`) → accepte `ObservationFiltrableRow[]`.
 * Pur, zéro I/O, zéro React.
 */
export function swarmEspecesFromRows(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null; nb_obs: number; nom_valide: string | null; nom_vern: string | null } & TaxoColsRow>,
  // story S3 (ADR-18Cx-01) — colonne de RÉPARTITION (axe X = `groupe` du point) PARAMÉTRABLE
  // (= `currentCol` du moteur de drill 18-63). Défaut `group2` ⇒ BYTE-IDENTIQUE à 18-50 (colonne
  // group2). Le terminal du swarm est l'ESPÈCE (`nom_valide`, S1) : à ce niveau chaque espèce devient
  // sa propre colonne (1 point/colonne) ⇒ le grisage `activeGroupe = espèce sélectionnée` isole 1 point.
  opts: { groupeCol: TaxoCol | 'nom_valide' } = { groupeCol: 'group2' },
): SwarmEspeceDatum[] {
  // [20-2c] Dédup désormais par ESPÈCE (`cd_ref_sp`) : une SSES et son espèce parente = 1 point
  // (nbObs sommé), `id`/nom/groupe portés par le REPRÉSENTANT (`buildFicheSpeciesRepr`, MÊME règle
  // que la table/top). Le `group2`/nom d'un `cd_ref_sp` est partagé entre ses membres (une SSES a la
  // famille/le groupe de son espèce) → capture sur les lignes du représentant. Feed sans `cd_ref_sp`
  // ⇒ `sp = cd_ref` ⇒ dédup identité (byte-identique 18-50). Clic INCHANGÉ (filtre par groupe).
  const repr = buildFicheSpeciesRepr(rows)
  const bySp = new Map<string, { id: string; nbObs: number; groupe: string; nomValide: string; nomVern: string }>()
  for (const r of rows) {
    const g = opts.groupeCol === 'nom_valide' ? (r.nom_valide ?? null) : taxoColValue(r, opts.groupeCol)
    if (g == null || g === '') continue
    const sp = especeKey(r)
    if (sp === null) continue
    const representative = repr.get(sp) ?? r.cd_ref
    let stat = bySp.get(sp)
    if (!stat) {
      stat = { id: representative, nbObs: 0, groupe: g, nomValide: r.nom_valide || representative, nomVern: r.nom_vern || '' }
      bySp.set(sp, stat)
    }
    stat.nbObs += r.nb_obs
    // Nom/groupe = ceux du représentant (au terminal `nom_valide`, sa colonne = binôme de l'ES).
    if (r.cd_ref === representative) {
      stat.groupe = g
      stat.nomValide = r.nom_valide || representative
      stat.nomVern = r.nom_vern || ''
    }
  }
  return [...bySp.values()]
    .map((s) => ({ id: s.id, groupe: s.groupe, nbObs: s.nbObs, nomValide: s.nomValide, nomVern: s.nomVern }))
    .sort((a, b) => b.nbObs - a.nbObs)
    .slice(0, 300)
}

/**
 * Espèces individuelles RE-DÉRIVÉES du CUBE `/structure` (story 18-50 — repli verbatim SERVER-BACKED en
 * dégradé volume). Aplatit les espèces du cube (`{ cd_ref, group2_inpn, nom_valide, nom_vern,
 * annees:[{an_obs,nb_obs}] }`) en une ligne par espèce (valeur = somme `annees[].nb_obs`) puis délègue à
 * `swarmEspecesFromRows` — **le MÊME sélecteur pur** ⇒ MÊME forme (parité de forme garantie : à fixture
 * équivalente, `swarmEspecesFromStructure(especes) ≡ swarmEspecesFromRows(grain)`). C'est le pendant de
 * `scatterRichesseFromStructure` : en mode dégradé volume (`obsFiltrables` non fetché), le swarm n'a pas
 * de grain → il sert ce cube verbatim (toujours fetché car `swarmplotEspeces` ∈ `STRUCTURE_CONSUMERS`).
 *
 * ⚠️ PAS de borne année (Décision I) : le swarm n'a PAS d'axe X = année (l'axe X est le groupe) → rien à
 * clipper temporellement ; le repli verbatim affiche les totaux toute-période par espèce (honnête,
 * lecture seule, `unfilteredHint`). Divergence assumée vs `scatterRichesseFromStructure`/18-49 (dont le
 * scatter ne porte pas non plus d'axe année mais clippe le périmètre par parité annuels) — ici aucun
 * axe temporel n'est ni l'abscisse ni l'ordonnée. `cd_ref` nul-group2 écarté par le sélecteur partagé.
 * Pur, zéro I/O, zéro React.
 */
export function swarmEspecesFromStructure(
  especes: ReadonlyArray<TaxonStructureEspece>,
): SwarmEspeceDatum[] {
  return swarmEspecesFromRows(
    especes.map((e) => ({
      cd_ref: e.cd_ref,
      // [20-2c] cube `/structure` porte `cd_ref_sp` (20-2b) → dédup par espèce ; absent ⇒ identité.
      cd_ref_sp: e.cd_ref_sp,
      nb_obs: e.annees.reduce((s, a) => s + a.nb_obs, 0),
      group2_inpn: e.group2_inpn,
      nom_valide: e.nom_valide,
      nom_vern: e.nom_vern,
    })),
  )
}

/* ------------------------------------------------------------------ */
/* « Top espèces » — classement en barres des 15 espèces (story 18-56) */
/* ------------------------------------------------------------------ */

/**
 * Barre du « Top espèces » (story 18-56, AC3) — une espèce (`cd_ref`) dimensionnée au nb
 * d'observations. Forme STRUCTURELLE identique à `TopEspeceBar` (présentation
 * `TopEspecesBarPresentation`) → assignable au prop `bars` sans importer le composant (lib pure,
 * miroir de `SwarmEspeceDatum`). Ordre = RANG DESC (#1 en tête) — la présentation possède le
 * `.reverse()` d'affichage Nivo. C'est la version graphique (barre) de `fiche.especes` (table
 * `especesFromRows`), sliced top-15.
 */
export type TopEspeceDatum = { cdRef: string; nomVern: string; nomValide: string; groupe: string; nbObs: number }

/** Taille du top affiché (parité stricte territoire — `buildTopEspecesData` slice 15). */
const TOP_ESPECES_MAX = 15

/**
 * TOP 15 ESPÈCES re-dérivé PUR de la matière GRAIN-LIGNE filtrée (story 18-56, AC3). Reproduit
 * **byte-identité** la pipeline territoire ([TopEspecesBar.tsx] `buildTopEspecesData`, HORS
 * highlight-filter `selectedEspece` qui n'existe pas en fiche) :
 *  (a) regroupe par `cd_ref` ; `nbObs` = somme `nb_obs` ; `nomVern`/`nomValide`/`groupe` du **1ᵉʳ
 *      point non nul** (≡ `MAX` ignorant les null, comme `especesFromRows`) ;
 *  (b) `groupe` = `group2_inpn || 'Autre'` (miroir `sp.group2 || sp.groupe || 'Autre'` — le grain
 *      ne porte que `group2_inpn`) ; `nomVern` = `nom_vern || nom_valide || cd_ref` (jamais null,
 *      la présentation tronque `.length`) ;
 *  (c) tri `nbObs DESC` + `cd_ref ASC` (tie-break stable, IDENTIQUE à `especesFromRows`), **slice
 *      top 15**.
 *
 * Le « top 15 » du territoire EST exactement le `slice(0, 15)` de la liste triée de `fiche.especes`
 * (`especesFromRows(...).slice(0, 15)`, même chaîne d'agrégation, sans la jointure statut inutile à
 * la barre) → parité de set/ordre garantie (test 18-56).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `swarmEspecesFromRows`/`phenoFromRows`) : AUCUN
 * `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…)` SANS `excludeAxis`
 * (`filterRows` COMPLET, la barre n'a pas d'abscisse-axe à neutraliser, comme `especesFromRows`) qui
 * les applique. Générique STRUCTUREL (`{ cd_ref, nb_obs, nom_vern, nom_valide, group2_inpn }`) →
 * accepte `ObservationFiltrableRow[]`. Pur, zéro I/O, zéro React.
 */
export function topEspecesFromRows(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null; nb_obs: number; nom_vern: string | null; nom_valide: string | null; group2_inpn: string | null }>,
): TopEspeceDatum[] {
  // [20-2c] Repli PARTAGÉ `foldEspecesByRepr` (MÊME clé/représentant/tri que `especesFromRows`)
  // ⇒ contrat 18-56 `topEspecesFromRows ≡ especesFromRows(...).slice(0,15)` PRÉSERVÉ après repli.
  // `agg.cd_ref` = représentant (identité/navigation `especeFicheHref`), `agg.nb_obs` sommé.
  return foldEspecesByRepr(rows)
    .slice(0, TOP_ESPECES_MAX)
    .map((agg) => ({
      cdRef: agg.cd_ref,
      nomVern: agg.nom_vern || agg.nom_valide || agg.cd_ref,
      nomValide: agg.nom_valide || '',
      groupe: agg.group2_inpn || 'Autre',
      nbObs: agg.nb_obs,
    }))
}

/**
 * TOP 15 ESPÈCES RE-DÉRIVÉ du CUBE `/structure` (story 18-56 — repli VERBATIM en dégradé volume).
 * Aplatit les espèces du cube (`{ cd_ref, nom_vern, nom_valide, group2_inpn, annees:[{an_obs,nb_obs}] }`)
 * en lignes `{ cd_ref, nb_obs, nom_vern, nom_valide, group2_inpn }` (une par année dans la borne) puis
 * délègue à `topEspecesFromRows` — **le MÊME sélecteur pur** ⇒ MÊME forme/ordre (parité de forme
 * garantie : à fixture équivalente, `topEspecesFromStructure(especes) ≡ topEspecesFromRows(grain)`).
 * C'est le pendant de `scatterRichesseFromStructure` : en mode dégradé volume (`obsFiltrables` non
 * fetché), la barre n'a pas de grain → elle sert ce cube verbatim (toujours fetché car `topEspeces`
 * ∈ STRUCTURE_CONSUMERS).
 *
 * `annee` (borne effective, défaut admin « Depuis 2000 » + exclusion année en cours via
 * `excludeIncompleteYearBound`) est appliquée AVANT l'agrégation : le repli verbatim clippe le
 * périmètre temporel (parité territoire `filterObservations`). Le cube `especes.annees` porte
 * `an_obs` (≠ `groupes`/18-47) → la borne EST applicable. Borne nulle/vide ⇒ toutes les années.
 * ⚠️ Source de borne UNIQUE (`isYearWithinAnneeBound`). Pur, zéro I/O, zéro React.
 */
export function topEspecesFromStructure(
  especes: ReadonlyArray<TaxonStructureEspece>,
  annee: FicheAnneeRange | null = null,
): TopEspeceDatum[] {
  const within = isAnneeBoundEmpty(annee) ? () => true : (y: number) => isYearWithinAnneeBound(y, annee)
  const rows = especes.flatMap((e) =>
    e.annees
      .filter((a) => within(a.an_obs))
      .map((a) => ({
        cd_ref: e.cd_ref,
        // [20-2c] cube `/structure` porte `cd_ref_sp` (20-2b, composeTaxonStructureCube) → la
        // délégation `foldEspecesByRepr` replie automatiquement ; colonne absente ⇒ `especeKey()`
        // retombe sur `cd_ref` (identité) ; `null` ⇒ pas une espèce, écartée (INV-004).
        cd_ref_sp: e.cd_ref_sp,
        nb_obs: a.nb_obs,
        nom_vern: e.nom_vern,
        nom_valide: e.nom_valide,
        group2_inpn: e.group2_inpn,
      })),
  )
  return topEspecesFromRows(rows)
}

/* ------------------------------------------------------------------ */
/* « Groupes × Statuts LR » — diagramme de cordes (story 18-52)        */
/* ------------------------------------------------------------------ */

/** Catégories LR du chord, dans l'ordre des arcs (story 18-52). DOIT rester aligné sur
 *  `LR_CATEGORIES` de `ChordGroupesStatutsPresentation` (codes UICN + `'Non évalué'`).
 *  ⚠️ Écart connu : le conteneur TERRITOIRE ajoute les disparues (`LR_DISPARUES_CHORD`, story
 *  `backlog-lr-badge-disparues-infobulle`) ; ce dérivé fiche les range encore en « Non évalué »
 *  (fiche hors périmètre de la story, consigné au travail différé). */
const CHORD_LR_CATEGORIES = ['CR', 'EN', 'VU', 'NT', 'LC', 'Non évalué']
const CHORD_LR_SET = new Set(CHORD_LR_CATEGORIES)

/**
 * Matrice symétrique projetée du chord « Groupes × Statuts LR » (story 18-52, AC3). `keys` =
 * `[...top10 group2_inpn, ...CHORD_LR_CATEGORIES]` ; `matrix[i][j]` = nb d'espèces distinctes au
 * croisement (symétrique). `null` ⇒ aucune donnée LR (garde `hasLRData`, comme le territoire
 * `return null`). Forme STRUCTURELLE assignable au prop `{ matrix, keys }` de la présentation pure
 * sans importer le composant (lib pure, miroir de `GroupBubbleDatum`/`SwarmEspeceDatum`).
 */
export type ChordMatrix = { matrix: number[][]; keys: string[] } | null

/** Tuple interne (un croisement espèce) consommé par le cœur d'agrégation partagé. */
type ChordTuple = { cd_ref: string; cd_ref_sp?: string | null; group2_inpn: string | null; nb_obs: number; lrCode: string | null }

/**
 * Cœur d'agrégation PARTAGÉ (story 18-52, AC3) — reproduit la pipeline territoire
 * ([ChordGroupesStatuts.tsx] `useEffect`) : comptage `cd_ref` DISTINCTS par (group2 × catégorie LR)
 * + somme `nb_obs` par group2, garde `hasLRData` (≥ 1 espèce dans CR/EN/VU/NT/LC ⇒ sinon `null`),
 * **top-10 groupes par nb_obs DESC**, matrice symétrique `N×N` (`keys=[...top10,...LR_CATEGORIES]`).
 * Source de vérité UNIQUE consommée par les deux portes d'entrée (grain-ligne ET cube `/statuts`)
 * ⇒ parité de forme garantie. Pur, zéro I/O, zéro React.
 *
 * ⚠️ `group2_inpn` NUL/VIDE → espèce ÉCARTÉE (pas de bucket `'Inconnu'`) : anti DEAD-END (miroir
 * `groupesBubbleFromRows`/`swarmEspecesFromRows`, fix 31f6a54 de 18-47) — cliquer un arc groupe pose
 * `groupe=<group2_inpn>` que l'axe `groupe` fiche (mono-niveau, prédicat `v==null ⇒ exclu`) ne sait
 * pas honorer pour `'Inconnu'` → fiche vidée. Divergence assumée vs le territoire (`|| 'Inconnu'`) :
 * l'axe `groupe` fiche est mono-niveau, calé sur le cube. La catégorie LR inconnue/hors-liste
 * (`lrCode` null ou ∉ LR_CATEGORIES) tombe dans `'Non évalué'` — strictement aligné territoire.
 */
function chordGroupesStatutsFromTuples(tuples: ReadonlyArray<ChordTuple>): ChordMatrix {
  // [20-2b] Repli sous-espèce → espèce parente : on collapse d'abord les tuples par cd_ref_sp
  // (représentant = 1ᵉʳ vu → porte le groupe + le statut LR lus sur son cd_ref RÉEL ; nb_obs sommé
  // sur l'espèce repliée). Ainsi une espèce n'est comptée QUE dans UN croisement group×LR, même si
  // sous-espèce et espèce divergent de statut (miroir « un représentant par cd_ref_sp » du sankey/
  // bump territoire 20-2). Le `cd_ref` du tuple collapsé devient la clé cd_ref_sp → le `Set.add`
  // en aval dénombre bien les espèces repliées. `especeKey()` = repli gracieux si le tuple ne
  // porte pas la colonne, exclusion si elle vaut `null` (pas une espèce — INV-004).
  //
  // ⚠️ Le `continue` ci-dessous ne touche AUCUN volume (D4/AC4) : la matrice du chord porte des
  // COMPTAGES d'espèces (`set.size`), et `groupeNbObs` ne sert qu'à ORDONNER le top 10 des
  // groupes. Aucun `nb_obs` affiché ne dépend de cette ligne.
  const bySp = new Map<string, ChordTuple>()
  for (const t of tuples) {
    const sp = especeKey(t)
    if (sp === null) continue
    const existing = bySp.get(sp)
    if (existing) existing.nb_obs += t.nb_obs
    else bySp.set(sp, { cd_ref: sp, cd_ref_sp: sp, group2_inpn: t.group2_inpn, nb_obs: t.nb_obs, lrCode: t.lrCode })
  }

  const groupeLRMap = new Map<string, Map<string, Set<string>>>()
  const groupeNbObs = new Map<string, number>()
  for (const t of bySp.values()) {
    const g = t.group2_inpn
    if (g == null || g === '') continue
    const cat = t.lrCode != null && CHORD_LR_SET.has(t.lrCode) ? t.lrCode : 'Non évalué'
    let lrMap = groupeLRMap.get(g)
    if (!lrMap) { lrMap = new Map(); groupeLRMap.set(g, lrMap) }
    let set = lrMap.get(cat)
    if (!set) { set = new Set(); lrMap.set(cat, set) }
    set.add(t.cd_ref)
    groupeNbObs.set(g, (groupeNbObs.get(g) ?? 0) + t.nb_obs)
  }

  const hasLRData = [...groupeLRMap.values()].some((lrMap) =>
    CHORD_LR_CATEGORIES.slice(0, 5).some((cat) => (lrMap.get(cat)?.size ?? 0) > 0),
  )
  if (!hasLRData) return null

  const top10 = [...groupeLRMap.keys()]
    .sort((a, b) => (groupeNbObs.get(b) ?? 0) - (groupeNbObs.get(a) ?? 0))
    .slice(0, 10)

  const keys = [...top10, ...CHORD_LR_CATEGORIES]
  const N = keys.length
  const matrix: number[][] = Array.from({ length: N }, () => new Array(N).fill(0))
  top10.forEach((groupe, gi) => {
    const lrMap = groupeLRMap.get(groupe)
    if (!lrMap) return
    CHORD_LR_CATEGORIES.forEach((cat, ci) => {
      const val = lrMap.get(cat)?.size ?? 0
      const lrIdx = top10.length + ci
      matrix[gi][lrIdx] = val
      matrix[lrIdx][gi] = val
    })
  })
  return { matrix, keys }
}

/**
 * Chord RE-DÉRIVÉ PUR de la matière GRAIN-LIGNE filtrée (story 18-52, AC3). `group2_inpn` est porté
 * par le grain ; le statut LR par `cd_ref` est résolu via le lookup `statutsParEspece` (contrat 17-2,
 * `statutsFromRows` PERD `group2_inpn` → null, d'où la lecture directe du grain ici). ⚠️ Sélecteur PUR
 * sur lignes DÉJÀ filtrées (style `groupesBubbleFromRows`) : AUCUN `filterRows`/`ficheBaseUniverse`
 * interne — c'est le binding qui compose (façon 18-35, deux axes possédés neutralisés). Générique
 * structurel (`{ cd_ref, group2_inpn, nb_obs }`) → accepte `ObservationFiltrableRow[]`. Type du lookup
 * volontairement minimal (`{ lrCode }`) → assignable depuis `Record<string, StatutEspece>`.
 */
export function chordGroupesStatutsFromRows(
  rows: ReadonlyArray<{ cd_ref: string; cd_ref_sp?: string | null; group2_inpn: string | null; nb_obs: number }>,
  statutsParEspece: Record<string, { lrCode: string | null }>,
): ChordMatrix {
  return chordGroupesStatutsFromTuples(
    rows.map((r) => ({
      cd_ref: r.cd_ref,
      cd_ref_sp: r.cd_ref_sp, // [20-2b] dénombrement replié (statut lu sur cd_ref réel)
      group2_inpn: r.group2_inpn,
      nb_obs: r.nb_obs,
      lrCode: statutsParEspece[r.cd_ref]?.lrCode ?? null,
    })),
  )
}

/**
 * Chord RE-DÉRIVÉ du CUBE `/statuts` (story 18-52 — repli VERBATIM en dégradé volume). Le cube
 * `statutsEspeces` PORTE `group2_inpn` + `lrCode` (≠ `statutsFromRows`) → repli possible (note sankey
 * 18-11). 1 entrée = 1 `cd_ref` distinct ; `nb_obs` = somme `annees[].nb_obs`. Délègue au MÊME cœur
 * `chordGroupesStatutsFromTuples` ⇒ MÊME forme (parité de forme garantie : à fixture équivalente,
 * `chordGroupesStatutsFromStatutsEspeces(cube) ≡ chordGroupesStatutsFromRows(grain)`). Pendant de
 * `swarmEspecesFromStructure`. Pur, zéro I/O, zéro React.
 */
export function chordGroupesStatutsFromStatutsEspeces(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): ChordMatrix {
  return chordGroupesStatutsFromTuples(
    especes.map((e) => ({
      cd_ref: e.cd_ref,
      cd_ref_sp: e.cd_ref_sp, // [20-2b] dénombrement replié en dégradé volume (cube)
      group2_inpn: e.group2_inpn,
      nb_obs: e.annees.reduce((s, a) => s + a.nb_obs, 0),
      lrCode: e.lrCode,
    })),
  )
}

/**
 * Série « area bump » (streamgraph) de VOLUME DES FAMILLES (story 18-46, AC3) — `y` = NB_OBS BRUT
 * par année (`0` aux années sans observation, JAMAIS `null` : `ResponsiveAreaBump` ne le supporte
 * pas). Le rang est calculé VISUELLEMENT par Nivo ; le sélecteur porte les valeurs brutes. Forme
 * STRUCTURELLE identique à `AreaBumpFamilleSerie` (présentation) → assignable au prop `series` sans
 * importer le composant (lib pure). Jumeau VOLUME de {@link famillesRankFromRows} (rang).
 */
export type FamilleValueSerie = { id: string; data: { x: number; y: number }[] }

/**
 * VOLUME des 10 familles les plus observées, re-dérivé PUR de la matière GRAIN-LIGNE filtrée
 * (story 18-46, AC3). Reproduit **littéralement** le build store territoire ([AreaBumpFamilles.tsx]) :
 *  (a) nb_obs cumulé par `(famille, an_obs)` (`famille` nul ⇒ `'Inconnu'`, miroir `sp.famille || 'Inconnu'`) ;
 *  (b) top-10 familles par nb_obs cumulé toutes années (même tri `b-a`, même tie-break stable) ;
 *  (c) séries `{ x:année, y: nb_obs(famille,année) ?? 0 }` sur TOUTES les années distinctes (pas de trous).
 *
 * ⚠️ Delta propre à l'AreaBump (Décision G) vs `famillesRankFromRows` : `y` = VALEUR BRUTE (pas un
 * rang), `0` en remplissage (JAMAIS `null`), et **PAS** de filtre « ≥ 2 points » (cette garde est
 * propre au Bump — elle effondrerait des rubans légitimes). L'étape top-10 (b) est **DUPLIQUÉE** de
 * `famillesRankFromRows` (cohorte = invariant produit : les deux charts montrent les mêmes 10
 * familles) — PAS de pivot partagé à flag `mode` (sorties de type incompatibles, anti-pattern H).
 *
 * `id` de série = `lb_nom` famille (= `row.famille`) — biais homonymie inter-règne HÉRITÉ du
 * territoire, hors-scope (Décision F). PAS de gate « min 3 années » ici (porté par la présentation,
 * AC9) ni d'inclusion de la famille sélectionnée (la fiche s'auto-exclut via `excludeAxis:'taxo'`).
 *
 * Sélecteur PUR sur lignes DÉJÀ filtrées (style `famillesRankFromRows`) : AUCUN
 * `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeAxis:'taxo')` qui les
 * applique. Générique STRUCTUREL (`{ an_obs, nb_obs, famille }`) → accepte `ObservationFiltrableRow[]`.
 * Pur, zéro I/O, zéro React.
 */
export function famillesValuesFromRows(
  rows: ReadonlyArray<{ an_obs: number; nb_obs: number; famille: string | null }>,
): FamilleValueSerie[] {
  // (a) nb_obs cumulé par (famille, an_obs)
  const familleByYear = new Map<string, Map<number, number>>()
  const yearsSet = new Set<number>()
  for (const r of rows) {
    const famille = r.famille || 'Inconnu'
    yearsSet.add(r.an_obs)
    let ym = familleByYear.get(famille)
    if (!ym) { ym = new Map(); familleByYear.set(famille, ym) }
    ym.set(r.an_obs, (ym.get(r.an_obs) ?? 0) + r.nb_obs)
  }
  const years = [...yearsSet].sort((a, b) => a - b)

  // (b) total par famille → top-10 par nb_obs cumulé (DUPLIQUÉ de famillesRankFromRows, Décision H —
  //     cohorte partagée par invariant produit, mais PAS via un flag mode : sortie de type différent)
  const familleTotal = new Map<string, number>()
  familleByYear.forEach((ym, f) => {
    let t = 0
    ym.forEach((n) => { t += n })
    familleTotal.set(f, t)
  })
  const topFamilles = [...familleTotal.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, FAMILLE_RANK_MAX)
    .map(([f]) => f)

  // (c) séries VALEURS BRUTES : y = nb_obs(famille,année) ?? 0 sur TOUTES les années (jamais null,
  //     pas de filtre ≥ 2 points — Décision G).
  return topFamilles.map((famille) => ({
    id: famille,
    data: years.map((year) => ({ x: year, y: familleByYear.get(famille)?.get(year) ?? 0 })),
  }))
}

/**
 * Volume des familles RE-DÉRIVÉ du CUBE `/structure` (story 18-46 — repli serveur verbatim, jumeau
 * VOLUME de {@link famillesRankFromStructure}). Aplatit les espèces du cube
 * (`{ famille, annees:[{an_obs,nb_obs}] }`) en lignes `{ famille, an_obs, nb_obs }` puis délègue à
 * `famillesValuesFromRows` — **le MÊME sélecteur pur** que la re-dérivation grain-ligne ⇒ classement
 * top-10 IDENTIQUE (parité cube↔grain garantie). Cf. `famillesRankFromStructure` (AC9bis) :
 * `bumpFamilles`/`areaBumpFamilles` ∈ `STRUCTURE_CONSUMERS` (cube toujours fetché).
 *
 * `annee` (borne effective, défaut admin « Depuis 2000 » + exclusion année en cours via
 * `excludeIncompleteYearBound`) est appliquée AVANT le top-10 : le repli verbatim clippe l'axe X ET
 * re-tranche le top-10 sur le périmètre temporel (parité territoire `filterObservations`). Borne
 * nulle/vide ⇒ toutes les années. Pur, zéro I/O, zéro React.
 */
export function famillesValuesFromStructure(
  especes: ReadonlyArray<TaxonStructureEspece>,
  annee: FicheAnneeRange | null = null,
): FamilleValueSerie[] {
  const within = isAnneeBoundEmpty(annee) ? () => true : (y: number) => isYearWithinAnneeBound(y, annee)
  const rows = especes.flatMap((e) =>
    e.annees
      .filter((a) => within(a.an_obs))
      .map((a) => ({ famille: e.famille, an_obs: a.an_obs, nb_obs: a.nb_obs })),
  )
  return famillesValuesFromRows(rows)
}

/**
 * Richesse annuelle RE-DÉRIVÉE (story 17-1, AC1/AC2) — `COUNT(DISTINCT cd_ref) GROUP BY
 * an_obs`, trié croissant. Miroir structurel de `annuelFromRows` (même patron Map + sort)
 * mais sur l'axe richesse : c'est la SEULE métrique annuelle qui exige `cd_ref`, donc la
 * SEULE qui n'est calculable que depuis la matière GRAIN-LIGNE (`ObservationFiltrableRow`,
 * contrat 17-2), jamais depuis l'UNION agrégée Phase 1. Taxon-only (l'espèce est mono-espèce :
 * pas de richesse). À appeler après `filterRowsExcludingYearSelection` (anti-effondrement de
 * l'axe X). Une même espèce vue sur N années est comptée 1× PAR année (Set par an_obs). Pur,
 * zéro I/O, zéro React.
 */
export function richesseFromRows(
  rows: ReadonlyArray<{ an_obs: number; cd_ref: string; cd_ref_sp?: string | null }>,
): Array<{ an_obs: number; nb_especes: number }> {
  const byYear = new Map<number, Set<string>>()
  for (const r of rows) {
    // [20-2b] richesse annuelle repliée sous-espèce → espèce parente (parité KPI/serveur).
    const sp = especeKey(r)
    if (sp === null) continue
    const set = byYear.get(r.an_obs)
    if (set) set.add(sp)
    else byYear.set(r.an_obs, new Set([sp]))
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([an_obs, set]) => ({ an_obs, nb_especes: set.size }))
}

/**
 * RYTHME DE DÉCOUVERTE re-dérivé (story 18-58, AC2) — nombre de NOUVELLES espèces par année :
 * `MIN(an_obs)` PAR `cd_ref` (première année observée), PUIS `COUNT` par première année, trié
 * croissant. MIROIR structurel de `richesseFromRows` (même matière `{ an_obs, cd_ref }`) mais sur
 * l'axe « première année » au lieu du group-by année. **Byte-identité de la pipeline TERRITOIRE**
 * ([DecouvertesAnnuellesBar.tsx] `buildDecouvertesData` : `firstYearByCdRef` min PUIS count/an).
 * Taxon-only (la découverte d'une ESPÈCE est triviale : 1 barre l'année de sa 1ʳᵉ obs, Décision A).
 *
 * ⚠️ « Première année » = within-window (Décision Étape 0) : le `MIN(an_obs)` est calculé sur les
 * lignes DÉJÀ bornées par le moteur (`redriveSurface(…, excludeYearSelection:true)` applique la borne
 * année AVANT ce sélecteur). Une espèce vue avant ET dans la fenêtre est comptée à son MIN DANS la
 * fenêtre — parité stricte territoire (`filterObservations` PUIS min).
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `richesseFromRows`/`fraicheurFromRows`) : AUCUN
 * `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeYearSelection:true)` qui
 * les applique (l'abscisse de la carte EST l'année ; le SET cliqué est neutralisé, la borne gardée).
 * Générique STRUCTUREL (`{ an_obs, cd_ref }`) → accepte `ObservationFiltrableRow[]`. Pur, zéro I/O.
 */
export function decouvertesFromRows(
  rows: ReadonlyArray<{ an_obs: number; cd_ref: string; cd_ref_sp?: string | null }>,
): Array<{ an_obs: number; nb_especes: number }> {
  // [20-2b] « découverte » repliée sur l'ESPÈCE (cd_ref_sp) : première année = 1ʳᵉ obs de
  // n'importe lequel de ses taxons infra (parité serveur buildTaxonDecouvertesSql GROUP BY cd_ref_sp).
  const firstYearByCdRef = new Map<string, number>()
  for (const r of rows) {
    const sp = especeKey(r)
    if (sp === null) continue
    const current = firstYearByCdRef.get(sp)
    if (current === undefined || r.an_obs < current) {
      firstYearByCdRef.set(sp, r.an_obs)
    }
  }
  const byYear = new Map<number, number>()
  firstYearByCdRef.forEach((year) => {
    byYear.set(year, (byYear.get(year) ?? 0) + 1)
  })
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([an_obs, nb_especes]) => ({ an_obs, nb_especes }))
}

/**
 * COHORTES de FRAÎCHEUR re-dérivées (story 18-54, AC2) — `COUNT(DISTINCT cd_ref)` par fenêtre
 * de fraîcheur emboîtée relative à `currentYear` : `total_historique` (tout) ⊇ `depuis_10_ans`
 * (`an_obs >= currentYear-10`) ⊇ `depuis_5_ans` (`>= currentYear-5`) ⊇ `cette_annee`
 * (`>= currentYear`). MIROIR structurel de `richesseFromRows` (même primitif `Set<cd_ref>`) mais
 * sur 4 fenêtres imbriquées au lieu d'un group-by année. **Byte-identité de la pipeline TERRITOIRE**
 * ([FunnelFraicheur.tsx] `data` : 4 `Set(o['Cd Ref'])` filtrés par `An Obs >= currentYear - N`,
 * bornes INCLUSIVES). Une même espèce vue sur N années compte 1× dans CHAQUE fenêtre qu'elle atteint
 * (Set par fenêtre). `metricType='especes'` côté présentation.
 *
 * ⚠️ Sélecteur PUR sur lignes DÉJÀ filtrées (style `richesseFromRows`/`famillesRankFromRows`) :
 * AUCUN `filterRows`/`ficheBaseUniverse` interne — c'est `redriveSurface(…, excludeAxis:'annee')` qui
 * les applique (l'abscisse de la carte EST le temps : les 4 fenêtres sont son propre découpage). `currentYear`
 * INJECTÉ (jamais `new Date()` dans le pur). Générique STRUCTUREL (`{ an_obs, cd_ref }`) → accepte
 * `ObservationFiltrableRow[]`. Pur, zéro I/O, zéro React.
 */
export function fraicheurFromRows(
  rows: ReadonlyArray<{ an_obs: number; cd_ref: string; cd_ref_sp?: string | null }>,
  currentYear: number,
): FunnelData {
  const total = new Set<string>()
  const depuis10 = new Set<string>()
  const depuis5 = new Set<string>()
  const cetteAnnee = new Set<string>()
  for (const r of rows) {
    // [20-2b] cohortes de fraîcheur = nb d'ESPÈCES par fenêtre → repli sous-espèce → parente.
    const sp = especeKey(r)
    if (sp === null) continue
    total.add(sp)
    if (r.an_obs >= currentYear - 10) depuis10.add(sp)
    if (r.an_obs >= currentYear - 5) depuis5.add(sp)
    if (r.an_obs >= currentYear) cetteAnnee.add(sp)
  }
  return {
    total_historique: total.size,
    depuis_10_ans: depuis10.size,
    depuis_5_ans: depuis5.size,
    cette_annee: cetteAnnee.size,
  }
}
