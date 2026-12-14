// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Adaptateurs FICHE (story 16-5, T4) — fonctions PURES `payload (16-1/16-2) → props`
 * des présentations de charts légers (`src/components/dashboards/presentation/*`).
 *
 * C'est le **câblage n°2** (A.9) : prouver que chaque présentation extraite se branche
 * sur la donnée fiche **sans store Zustand ni lecture des observations** : l'adaptateur consomme le
 * payload des hooks fiche (`useFicheEspeceData`/`useFicheTaxonData`, A.12 « cube
 * mutualisé »). **Binding de données, PAS un composant graphique neuf** (A.14 #1).
 *
 * - Temporel (16-1) : `annuel` / `pheno` → props observations / richesse (taxon) / phéno.
 * - Statuts (16-2, **taxon-only**) : projection du cube statuts → props waffle / listes
 *   rouges / treemap statuts.
 *
 * La traduction du geste `onSelect` → `FicheFilterEvent` est faite par
 * {@link chartSelectionToFicheFilterEvent} (axe `temporal`/`annee` ; statuts → `none` →
 * `null`). Le **placement** sur la fiche rendue (registre, getColSpan, curation) est la
 * story 16-7 — 16-5 livre les adaptateurs testés en isolation.
 *
 * ⚠️ Aucune dépendance React/store ici : module pur, testable hors rendu.
 */

// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par les présentations partagées avec le territoire (`*Presentation.tsx`).
import { getIucnCategoryLabel, REGL_TREEMAP_LABEL } from '@/lib/especeStatuts'
import { trierSelonOrdreUicn } from '@/lib/charts/codeUicnAxe'
import {
  categorieDeCleStatut,
  estCleSansStatutLr,
  estCleStatutCanonique,
} from '@/lib/statutsNomenclature'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TaxonStatutCubeEspece } from '@/types/fiche-taxon'
import type { FunnelData } from '@/types'
import type { ObservationsAnnuellesBarDatum } from '@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation'
import type { AccumulationPoint } from '@/components/dashboards/presentation/AccumulationCurvePresentation'
import type { RichesseAnnuelleBarDatum } from '@/components/dashboards/presentation/RichesseAnnuelleBarPresentation'
import {
  DECOUVERTES_SERIE_KEY,
  type DecouvertesAnnuellesBarDatum,
} from '@/components/dashboards/presentation/DecouvertesAnnuellesBarPresentation'
import {
  EFFORT_RICHESSE_SERIE_IDS,
  type EffortRichesseRawSerie,
} from '@/components/dashboards/presentation/EffortRichesseLinePresentation'
import type { PhenoLineSerie } from '@/components/dashboards/presentation/PhenoLinePresentation'
import type { RadialBarPhenoSerie } from '@/components/dashboards/presentation/RadialBarPhenologiePresentation'
import type { WaffleStatutItem } from '@/components/dashboards/presentation/WaffleStatutsConservationPresentation'
import type { RedListBarDatum } from '@/components/dashboards/presentation/RedListBarPresentation'
import type { StatusTreemapNode } from '@/components/dashboards/presentation/StatusTreemapPresentation'
import type {
  RadarPresentationDatum,
  RadarRawValues,
} from '@/components/dashboards/presentation/RadarComparaisonPresentation'
import type { RadarFamilleSerie } from '@/lib/fiches/crossFilterDerive'
import type { ChartSelectionDim } from '@/components/dashboards/presentation/types'
import type { TaxoCol, DrillTerminalCol } from '@/lib/fiches/ficheDrillLevel'
import { getFicheDrillLevel } from '@/lib/fiches/ficheDrillLevel'
import { MOIS_COURTS } from '@/lib/moisLibelles'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'

export {
  chartSelectionToFicheFilterEvent,
  taxoNodeSelectionToFicheFilterEvent,
} from '@/components/dashboards/presentation/translators'

/* Labels des mois — alignés sur les présentations territoire (rendu identique). */
const MONTH_NAMES_FULL = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]
const MONTH_LABELS_SHORT = MOIS_COURTS

/* Clés de série mono-dimension (la fiche n'a pas de drilldown taxo territoire). */
export const FICHE_OBSERVATIONS_KEY = 'Observations'
export const FICHE_RICHESSE_KEY = 'Espèces'

/**
 * Maillon de drill `TaxoCol` (18-63) → dimension de geste neutre `ChartSelectionDim` (story 18-67).
 * Sert à câbler `legendDim` de `ObservationsAnnuellesBarPresentation` au niveau d'empilement courant de
 * l'annuel ventilé : clic légende → `onSelect({ dim, value })` → traduit par
 * `chartSelectionToFicheFilterEvent` (`group2`→axe `groupe` ; `ordre`/`famille`/`classe`/`phylum`→axe
 * `taxo`). L'union `TaxoCol` ⊆ `ChartSelectionDim` par identité de chaîne pour tous les niveaux
 * EMPILABLES (`group2`/`phylum`/`classe`/`ordre`/`famille`). `'regne'` n'est JAMAIS un niveau
 * d'empilement (la chaîne 18-63 est tronquée SOUS le rang de la fiche) → défaut défensif `'group2'`.
 */
export function chartSelectionDimFor(col: TaxoCol): ChartSelectionDim {
  return col === 'regne' ? 'group2' : col
}

/* ------------------------------------------------------------------ */
/* Temporel (socle 16-1)                                               */
/* ------------------------------------------------------------------ */

/**
 * `stats.annuel` (espèce+taxon) → props de `ObservationsAnnuellesBarPresentation`.
 * Série unique (pas de drilldown taxo en fiche) keyée `Observations`.
 */
export function ficheAnnuelToObservationsProps(
  annuel: ReadonlyArray<{ an_obs: number; nb_obs: number }>,
): { data: ObservationsAnnuellesBarDatum[]; keys: string[] } {
  const data: ObservationsAnnuellesBarDatum[] = [...annuel]
    .sort((a, b) => a.an_obs - b.an_obs)
    .map((p) => ({ year: String(p.an_obs), [FICHE_OBSERVATIONS_KEY]: p.nb_obs }))
  return { data, keys: [FICHE_OBSERVATIONS_KEY] }
}

/**
 * `stats.annuel` (espèce+taxon) → props de `AccumulationCurvePresentation` (story
 * prep-postepic16-9). Trie par `an_obs` croissant et calcule le **cumul d'OBSERVATIONS**
 * (`y_i = Σ nb_obs` jusqu'à l'année i) ; `previousY` = cumul de l'année précédente
 * (`undefined` au 1ᵉʳ point, pour la ligne delta « +N … cette année » du tooltip).
 *
 * ⚠️ Cumul de `nb_obs`, **JAMAIS** de `nb_especes` : le payload annuel a perdu l'identité
 * `cd_ref`, une somme de richesse double-compterait les espèces vues plusieurs années
 * (même avertissement que `buildFunnelCohortsFromAnnuel`). La richesse cumulée d'espèces
 * reste donc hors-périmètre côté fiche (espèce comme taxon).
 */
export function ficheAnnuelToAccumulationProps(
  annuel: ReadonlyArray<{ an_obs: number; nb_obs: number }>,
): { data: AccumulationPoint[] } {
  let cumul = 0
  const data: AccumulationPoint[] = [...annuel]
    .sort((a, b) => a.an_obs - b.an_obs)
    .map((p, i) => {
      const prev = cumul
      cumul += p.nb_obs
      return { x: p.an_obs, y: cumul, previousY: i > 0 ? prev : undefined }
    })
  return { data }
}

/**
 * `stats.annuel.nb_especes` (**taxon-only**) → props de `RichesseAnnuelleBarPresentation`.
 * Série unique keyée `Espèces` (richesse = `COUNT(DISTINCT cd_ref)` par année, 16-1).
 */
export function ficheAnnuelToRichesseProps(
  annuel: ReadonlyArray<{ an_obs: number; nb_especes: number }>,
): { data: RichesseAnnuelleBarDatum[]; keys: string[] } {
  const data: RichesseAnnuelleBarDatum[] = [...annuel]
    .sort((a, b) => a.an_obs - b.an_obs)
    .map((p) => ({ year: String(p.an_obs), [FICHE_RICHESSE_KEY]: p.nb_especes }))
  return { data, keys: [FICHE_RICHESSE_KEY] }
}

/**
 * `stats.decouvertes` / `decouvertesFinal.decouvertes` (**taxon-only**) → props de
 * `DecouvertesAnnuellesBarPresentation` (story 18-58). Une barre = une année, valeur = nb de
 * nouvelles espèces (`nb_especes` = comptage à la primeur). Série unique keyée `'Nouvelles espèces'`
 * (`DECOUVERTES_SERIE_KEY`, partagée wrapper territoire ↔ fiche). Trié par année croissante.
 */
export function ficheAnnuelToDecouvertesProps(
  decouvertes: ReadonlyArray<{ an_obs: number; nb_especes: number }>,
): { points: DecouvertesAnnuellesBarDatum[] } {
  const points: DecouvertesAnnuellesBarDatum[] = [...decouvertes]
    .sort((a, b) => a.an_obs - b.an_obs)
    .map((p) => ({ année: String(p.an_obs), [DECOUVERTES_SERIE_KEY]: p.nb_especes }))
  return { points }
}

/**
 * `annuelFinal.annuel` (effort = `nb_obs`/an) + `annuelFinal.richesse` (richesse = `nb_especes`/an,
 * **taxon-only**) → props de `EffortRichesseLinePresentation` (story 18-57). Combine les DEUX
 * métriques que les cartes annuelles 18-34 produisent déjà en **2 séries VALEURS BRUTES**
 * `[richesse (Espèces), effort (Observations)]` — la NORMALISATION `% du max` reste à la
 * présentation. **AUCUN sélecteur neuf** : `annuelFinal` (4ᵉ consommateur, comme `accumulationObs`)
 * est la source unique. Ordre des séries figé sur `EFFORT_RICHESSE_SERIE_IDS` (couleurs/tooltip).
 */
export function ficheAnnuelToEffortRichesseProps(
  annuel: ReadonlyArray<{ an_obs: number; nb_obs: number }>,
  richesse: ReadonlyArray<{ an_obs: number; nb_especes: number }>,
): { series: EffortRichesseRawSerie[] } {
  const richesseSerie: EffortRichesseRawSerie = {
    id: EFFORT_RICHESSE_SERIE_IDS.richesse,
    data: [...richesse]
      .sort((a, b) => a.an_obs - b.an_obs)
      .map((p) => ({ an_obs: p.an_obs, value: p.nb_especes })),
  }
  const effortSerie: EffortRichesseRawSerie = {
    id: EFFORT_RICHESSE_SERIE_IDS.effort,
    data: [...annuel]
      .sort((a, b) => a.an_obs - b.an_obs)
      .map((p) => ({ an_obs: p.an_obs, value: p.nb_obs })),
  }
  return { series: [richesseSerie, effortSerie] }
}

/**
 * `stats.pheno` (mensuel, 12 pts) → props de `PhenoLinePresentation`. Densifié sur 12
 * mois (barres/points à 0 pour les mois absents — préserve l'échelle calendaire).
 */
export function fichePhenoToLineProps(
  pheno: ReadonlyArray<{ mois_obs: number; nb_obs: number }>,
): { data: PhenoLineSerie[] } {
  const byMonth = new Map<number, number>()
  pheno.forEach((p) => {
    if (p.mois_obs >= 1 && p.mois_obs <= 12) byMonth.set(p.mois_obs, p.nb_obs)
  })
  return {
    data: [{
      id: FICHE_OBSERVATIONS_KEY,
      data: MONTH_NAMES_FULL.map((name, i) => ({ x: name, y: byMonth.get(i + 1) ?? 0 })),
    }],
  }
}

/**
 * `stats.pheno` (mensuel) → props de `RadialBarPhenologiePresentation` (mode simple,
 * 1 série, labels courts Jan→Déc).
 */
export function fichePhenoToRadialProps(
  pheno: ReadonlyArray<{ mois_obs: number; nb_obs: number }>,
): { data: RadialBarPhenoSerie[] } {
  const byMonth = new Map<number, number>()
  pheno.forEach((p) => {
    if (p.mois_obs >= 1 && p.mois_obs <= 12) byMonth.set(p.mois_obs, p.nb_obs)
  })
  return {
    data: [{
      id: FICHE_OBSERVATIONS_KEY,
      data: MONTH_LABELS_SHORT.map((label, i) => ({ x: label, y: byMonth.get(i + 1) ?? 0 })),
    }],
  }
}

// Somme nb_obs par fenêtre emboîtée (metric « observations » — ne pas sommer nb_especes : le
// payload annuel a perdu l'identité cd_ref, une somme double-compterait les espèces vues plusieurs
// années. C'est aussi la décision produit A.7 — convergence contrainte data + choix éditorial).
export function buildFunnelCohortsFromAnnuel(
  annuel: ReadonlyArray<{ an_obs: number; nb_obs: number }>,
  currentYear: number,
): FunnelData {
  let total = 0
  let depuis10 = 0
  let depuis5 = 0
  let cetteAnnee = 0
  for (const p of annuel) {
    total += p.nb_obs
    if (p.an_obs >= currentYear - 10) depuis10 += p.nb_obs
    if (p.an_obs >= currentYear - 5) depuis5 += p.nb_obs
    if (p.an_obs >= currentYear) cetteAnnee += p.nb_obs
  }
  return {
    total_historique: total,
    depuis_10_ans: depuis10,
    depuis_5_ans: depuis5,
    cette_annee: cetteAnnee,
  }
}

/* ------------------------------------------------------------------ */
/* Statuts (socle 16-2, TAXON-ONLY)                                    */
/* ------------------------------------------------------------------ */

/** Projection LR : `Map<label, nb_espèces distinctes>` triée décroissant. */
function lrCountsByLabel(especes: ReadonlyArray<TaxonStatutCubeEspece>): Array<[string, number]> {
  const counts = new Map<string, number>()
  especes.forEach((e) => {
    const label = e.lrCode ? getIucnCategoryLabel(e.lrCode) : 'Non évalué'
    counts.set(label, (counts.get(label) ?? 0) + 1)
  })
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1])
}

/**
 * Cube statuts (16-2) → props de `WaffleStatutsConservationPresentation`.
 * Une catégorie LR × nb d'espèces distinctes ; total = nb d'espèces du cube.
 */
export function ficheStatutsCubeToWaffleProps(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): { data: WaffleStatutItem[]; total: number } {
  const sorted = lrCountsByLabel(especes)
  const data: WaffleStatutItem[] = sorted.map(([label, count]) => ({
    id: label,
    label: `${label} (${count})`,
    value: count,
  }))
  const total = sorted.reduce((s, [, c]) => s + c, 0)
  return { data, total }
}

/**
 * Cube statuts (16-2) → props de `RedListBarPresentation`. Une barre par catégorie LR, de NE à EX.
 */
export function ficheStatutsCubeToRedListProps(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): { data: RedListBarDatum[] } {
  // Ordre UICN de NE à EX (l'axe, pas l'effectif) ; la table de la fiche le reprend.
  const sorted = trierSelonOrdreUicn(lrCountsByLabel(especes), ([label]) => label)
  const data: RedListBarDatum[] = sorted.map(([label, count]) => ({
    id: label,
    category: label,
    value: count,
  }))
  return { data }
}

/**
 * Cube statuts (16-2) → props de `StatusTreemapPresentation` (treemap PLAT).
 * Projection réglementaire coarse (le cube ne porte que `protege`/`znieff`) : une
 * espèce protégée **et** déterminante ZNIEFF compte dans les deux nœuds (cohérent avec
 * le comptage par-statut côté territoire). `null` si aucune espèce.
 */
export function ficheStatutsCubeToTreemapProps(
  especes: ReadonlyArray<TaxonStatutCubeEspece>,
): { data: StatusTreemapNode | null } {
  let protege = 0
  let znieff = 0
  let nonReglemente = 0
  especes.forEach((e) => {
    if (e.protege) protege += 1
    if (e.znieff) znieff += 1
    if (!e.protege && !e.znieff) nonReglemente += 1
  })

  // Libellés = source unique `REGL_TREEMAP_LABEL` (especeStatuts) — le traducteur fiche
  // (`reglTreemapLabelToTag`, story 18-11) les reconvertit en tags d'axe au clic.
  const children: StatusTreemapNode[] = [
    { id: REGL_TREEMAP_LABEL.protege, value: protege },
    { id: REGL_TREEMAP_LABEL.znieff, value: znieff },
    { id: REGL_TREEMAP_LABEL.nonReglemente, value: nonReglemente },
  ].filter((c) => c.value > 0).sort((a, b) => b.value - a.value)

  if (children.length === 0) return { data: null }
  return { data: { id: 'Statuts Réglementaires', value: 0, children } }
}

/* ------------------------------------------------------------------ */
/* Surlignage statuts fiche → `activeSelection` des présentations       */
/* (story 18-31 — grisage des catégories hors-sélection)               */
/* ------------------------------------------------------------------ */

/**
 * Convertit la valeur de l'axe fiche `listeRouge` en LIBELLÉ(s) de catégorie (`'Vulnérable'`)
 * pour piloter le surlignage (`activeSelection.value`) de `RedListBarPresentation` /
 * `WaffleStatutsConservationPresentation`.
 *
 * ⚠️ Indispensable (story 18-31) : ces présentations grisent en comparant `activeValue` au
 * `category`/`id` des barres/cellules = le LIBELLÉ (cf. `ficheStatutsCubeToRedListProps` /
 * `…ToWaffleProps`, `id/category: label`). Passer la valeur BRUTE de l'axe en `activeSelection`
 * matcherait `'VU' === 'Vulnérable'` → faux → la catégorie ACTIVE serait grisée (pire bug).
 *
 * ⚠️ Story `backlog-statuts-s2` — l'axe stocke désormais une CLÉ D'IDENTITÉ, pas un code nu.
 * On en extrait la CATÉGORIE avant de projeter le libellé : un cube n'a pas de dimension
 * « portée », ses barres sont des catégories. Sans cette projection, `'LRN|TERFXFR|VU'` ne
 * matcherait aucune barre et la carte s'afficherait entièrement grisée — silencieusement.
 * La sentinelle « sans statut LR » n'a pas de catégorie ⇒ écartée (aucun grisage).
 * `null` ⇒ `null` (couleurs normales). Idempotent sur une entrée déjà-libellé.
 */
export function ficheListeRougeHighlightValue(
  v: string | string[] | null | undefined,
): string | string[] | null {
  if (v == null) return null
  if (!Array.isArray(v)) {
    const c = categorieOuIdentite(v)
    return c === null ? null : getIucnCategoryLabel(c)
  }
  const labels = categoriesRetenues(v).map(getIucnCategoryLabel)
  return labels.length === 0 ? null : labels
}

/**
 * Catégorie d'une **vraie** clé de statut, l'entrée inchangée, ou `null` quand la valeur ne
 * désigne AUCUNE catégorie grisable.
 *
 * ⚠️ Le garde-fou d'idempotence (contrat 18-31) : `parseStatutFiltrable` est tolérant et
 * accepterait `'Vulnérable'` — un LIBELLÉ déjà résolu — comme une catégorie, qu'il rendrait
 * CAPITALISÉE. On ne projette donc que ce qui est une clé canonique (`estCleStatutCanonique`).
 *
 * ⚠️ **La sentinelle « sans statut LR » rend `null`, et ce n'est pas un détail** : elle n'est
 * pas une catégorie, donc aucune barre ne peut la matcher. La relayer telle quelle laissait
 * `isHighlighting` à `true` avec une valeur active introuvable ⇒ **toutes** les barres grisées,
 * y compris celles que le visiteur regarde — exactement le pire bug de surlignage que la
 * projection ci-dessus existe pour empêcher, par l'autre porte. Le cas est atteignable
 * aujourd'hui : `parseFicheShareState` admet volontairement `?lr=aucun`.
 */
function categorieOuIdentite(v: string): string | null {
  if (estCleSansStatutLr(v)) return null
  return estCleStatutCanonique(v) ? (categorieDeCleStatut(v) ?? v) : v
}

/** Catégories grisables d'une liste de valeurs d'axe — les non-catégories sont ÉCARTÉES. */
function categoriesRetenues(v: readonly string[]): string[] {
  return v.map(categorieOuIdentite).filter((x): x is string => x !== null)
}

/**
 * Catégorie(s) IUCN portée(s) par l'axe `listeRouge`, pour les présentations qui grisent sur le
 * CODE brut (chord / sankey / bump : `activeLR`) et non sur le libellé.
 *
 * ⚠️ Même raison que ci-dessus, autre porte : ces cartes comparent `activeLR` au code de leurs
 * arcs/nœuds. Depuis `backlog-statuts-s2`, l'axe peut porter une clé longue — la leur passer
 * telle quelle grisait TOUT, sans erreur. La projection est la seule adaptation nécessaire :
 * elles n'ont pas de dimension « portée » à griser.
 *
 * ⚠️ Même écart que ci-dessus pour la sentinelle « sans statut LR » : elle n'est pas une
 * catégorie ⇒ écartée. Une liste qui n'en contenait qu'elle rend `null` (aucun grisage), jamais
 * un tableau vide — que les présentations liraient comme « une sélection existe ».
 */
export function ficheListeRougeCategories(
  v: string | string[] | null | undefined,
): string | string[] | null {
  if (v == null) return null
  if (!Array.isArray(v)) return categorieOuIdentite(v)
  const out = categoriesRetenues(v)
  return out.length === 0 ? null : out
}

/**
 * Valeur de SURLIGNAGE du « bump » classement des familles (story 18-45, AC6, P6 ; étendu 18-60) —
 * lit l'axe fiche `taxo` et retourne le LIBELLÉ famille courant (= `lb_nom`, qui matche l'`id` de
 * série), ou `undefined`. La carte s'AUTO-EXCLUT de l'axe `taxo` au redrive (`excludeAxis:'taxo'`,
 * AC4) : le grisage est PUREMENT visuel (la famille active reste affichée, grisée — miroir
 * territoire qui exclut `selectedFamille` des données et ne s'en sert que pour le grisage).
 *
 * Deux niveaux de drill grisent une série famille :
 * - `taxoCol === 'famille'` (clic sur le bump/treemap niveau famille) → la valeur EST le libellé
 *   famille → retournée telle quelle (1ʳᵉ valeur ; axe `taxo` « single » = partition hiérarchique).
 * - `taxoCol === 'nom_valide'` (story 18-60 — clic ESPÈCE feuille du treemap) → on résout la
 *   famille ASCENDANTE de l'espèce filtrée depuis le dataset `especes` (déjà chargé client-side,
 *   `compositionFinal.especes`) : 1ʳᵉ ligne `nom_valide === value` → sa `famille`. Espèce absente
 *   (ou `especes` non fourni) ⇒ `undefined`.
 *
 * Tout autre `taxoCol` (`ordre`, `classe`…) ⇒ `undefined` (sa valeur ne matche aucun `id` famille).
 * `null`/vide ⇒ `undefined` (couleurs normales). PUR : ne lit que `filters` + l'argument `especes`.
 */
export function activeFamilleFromFilters(
  filters: FicheFilterState,
  especes?: ReadonlyArray<{ nom_valide?: string | null; famille?: string | null }>,
): string | undefined {
  const v = filters.taxo
  if (v == null) return undefined
  const first = Array.isArray(v) ? v[0] : v
  if (first == null) return undefined
  const value = String(first)

  if (filters.taxoCol === 'famille') return value

  // Clic espèce (18-60) : résolution locale espèce→famille ascendante (aucune requête).
  if (filters.taxoCol === 'nom_valide') {
    const hit = especes?.find((e) => e.nom_valide === value)
    return hit?.famille != null ? String(hit.famille) : undefined
  }

  return undefined
}

/**
 * Valeur de SURLIGNAGE des bulles de GROUPES TAXONOMIQUES (story 18-47, AC6, P6) — lit l'axe fiche
 * `groupe` (`group2_inpn`) et retourne le/les LIBELLÉ(S) du/des groupe(s) courant(s) (qui matchent
 * l'`id` de bulle), ou `undefined`. La carte s'AUTO-EXCLUT de l'axe `groupe` au redrive
 * (`excludeAxis:'groupe'`, AC4) : le grisage est PUREMENT visuel (les groupes actifs restent affichés,
 * grisés — miroir territoire qui exclut `selectedGroup2` des données et ne s'en sert que pour le grisage).
 *
 * ⚠️ L'axe `groupe` est `multi` (≠ `taxo` « single ») : on retourne la valeur TELLE QUELLE
 * (scalaire ou tableau, parité de grisage avec `heatmapGroupe` qui passe `filters.groupe ?? null`).
 * `null`/vide ⇒ `undefined` (couleurs normales). Pur, ne lit que `filters.groupe`. La valeur de l'axe
 * `groupe` EST déjà le `group2_inpn` brut (aucune traduction de libellé, ≠ `listeRouge`).
 */
export function activeGroupeFromFilters(filters: FicheFilterState): string | string[] | undefined {
  const v = filters.groupe
  if (v == null) return undefined
  if (Array.isArray(v)) return v.length > 0 ? v : undefined
  return v
}

/**
 * Valeur de SURLIGNAGE au NIVEAU DE DRILL COURANT (story S3, ADR-18Cx-01 D3/D4 — AC3). Généralise
 * {@link activeGroupeFromFilters} (axe `groupe`/group2 SEUL) et {@link activeFamilleFromFilters}
 * (axe `taxo` famille) en UN accesseur qui suit le `currentCol` du moteur de drill 18-63 : retourne
 * le LIBELLÉ du nœud sélectionné au niveau courant (qui matche l'`id`/`serieId`/colonne rendu après
 * le zoom S3 à `groupeCol = currentCol`), pour griser ses FRÈRES (le sélectionné garde sa couleur, D4) :
 *  - `currentCol === 'group2'` → `filters.groupe` (1ʳᵉ valeur ; mécanique `activeGroupeFromFilters`) ;
 *  - `currentCol ∈ {ordre, famille, classe, phylum}` → `filters.taxo[0]` (mécanique `activeFamilleFromFilters`,
 *    axe `taxo` single = partition hiérarchique — la valeur EST le libellé du maillon) ;
 *  - **terminal espèce** (`taxoCol === 'nom_valide'`, swarm — hors chaîne 18-63, le plus profond) →
 *    `filters.taxo[0]` (lu en PREMIER, miroir `resolveDrill`/`isFicheDrillLeaf`).
 *
 * Au TERMINAL, c'est EXACTEMENT `resolveDrill(...).selectedNode` (même lecture de `filters` — source
 * unique). Au PLANCHER (`currentCol` null, aucune sélection latérale) ⇒ `undefined` ⇒ couleurs normales
 * (AC3). PUR : ne lit que `rang` + `filters` (aucun `row`, aucun store — `selectedNode` est dérivable
 * des seuls filtres). `null`/vide ⇒ `undefined`.
 */
export function activeNodeAtCurrentCol(
  rang: TaxonRang,
  filters: FicheFilterState,
  terminal: DrillTerminalCol = 'famille',
): string | undefined {
  // ⚠️ Le nœud actif DOIT être lu au niveau de RENDU effectif de la carte = le `groupeCol` clampé des
  // memos S3 (`groupeCol = level ∈ {ordre, famille} ? level : group2`, + `nom_valide` pour les cartes à
  // terminal espèce). Sinon le libellé renvoyé ne matche aucun `id`/`serieId` du dataset ⇒ grisage TOTAL.
  //
  // `nom_valide` (feuille espèce, hors chaîne 18-63) n'est un niveau de RENDU que pour les cartes à
  // terminal espèce (swarm/treemap). Pour les 4 charts « par groupe » (terminal famille), une espèce
  // posée laisse le dataset au group2 (clamp memo) ⇒ le nœud actif = l'ANCÊTRE group2 (`filters.groupe`),
  // PAS l'espèce — miroir EXACT de `resolveDrill` (qui retombe `level=null` quand `currentCol` ∉ chaîne).
  if (terminal === 'nom_valide' && (filters.taxoCol ?? null) === 'nom_valide') {
    const first = Array.isArray(filters.taxo) ? filters.taxo[0] : filters.taxo
    return first != null ? String(first) : undefined
  }
  // Seuls `ordre`/`famille` déplacent le rendu sur l'axe `taxo` (mirror clamp memo). Tout le reste
  // (group2, ou un maillon AU-DESSUS de group2 comme classe/phylum, ou nom_valide hors carte espèce)
  // rend au group2 ⇒ nœud = `filters.groupe` (ou `undefined` au plancher ⇒ aucun grisage, AC3).
  const { currentCol } = getFicheDrillLevel(rang, filters)
  if (currentCol === 'ordre' || currentCol === 'famille') {
    const first = Array.isArray(filters.taxo) ? filters.taxo[0] : filters.taxo
    return first != null ? String(first) : undefined
  }
  const g = filters.groupe
  const first = Array.isArray(g) ? g[0] : g
  return first != null ? String(first) : undefined
}

/** Tag d'axe `statutReglementaire` (`'protege'`/`'znieff'`) → LIBELLÉ de nœud du treemap. */
const REGL_TAG_TO_TREEMAP_LABEL: Record<string, string> = {
  protege: REGL_TREEMAP_LABEL.protege,
  znieff: REGL_TREEMAP_LABEL.znieff,
}

/**
 * Convertit la valeur de l'axe fiche `statutReglementaire` (TAG(s), `'protege'`/`'znieff'`) en
 * LIBELLÉ(s) de nœud du treemap (`REGL_TREEMAP_LABEL`) pour le surlignage (`activeSelection.value`)
 * de `StatusTreemapPresentation` — qui grise en comparant au libellé de nœud (`node.id`). Miroir
 * réglementaire de {@link ficheListeRougeHighlightValue}. `null`/tag inconnu relayé tel quel ⇒
 * jamais un crash ; `null` ⇒ pas de grisage. (story 18-31)
 */
export function ficheStatutReglHighlightValue(
  v: string | string[] | null | undefined,
): string | string[] | null {
  if (v == null) return null
  const map = (t: string) => REGL_TAG_TO_TREEMAP_LABEL[t] ?? t
  return Array.isArray(v) ? v.map(map) : map(v)
}

/* ------------------------------------------------------------------ */
/* Profil biodiversité — radar familles (story 18-51)                  */
/* ------------------------------------------------------------------ */

/** Ordre canonique des 5 axes du radar FICHE (saisonnalité remplace la diversité taxonomique). */
const FICHE_RADAR_AXES = ['nb_esp', 'nb_obs', 'taux_menacees', 'saisonnalite', 'anciennete'] as const
type FicheRadarAxis = (typeof FICHE_RADAR_AXES)[number]

/**
 * Libellés des 5 axes du radar FICHE (story 18-51). `\n` = saut de ligne (rendu par
 * `RadarComparaisonPresentation.gridLabel`). Diffère du territoire : `saisonnalite` (étendue mensuelle)
 * remplace `diversite_taxonomique` (dégénérée par famille — une famille = une famille).
 */
export const FICHE_RADAR_AXIS_LABELS: Record<string, string> = {
  nb_esp: 'Richesse\nspécifique',
  nb_obs: 'Abondance\n(nb obs)',
  taux_menacees: 'Espèces\nmenacées (%)',
  saisonnalite: 'Saisonnalité\n(nb mois)',
  anciennete: 'Ancienneté\n(nb années)',
}

/**
 * Top-N familles affichées sur le radar (Q3 PO, story 18-51) — au-delà de ~8 polygones superposés
 * le radar devient illisible. Le SÉLECTEUR (`radarFromRows`) reste EXHAUSTIF ; seule la PROJECTION
 * tronque (les familles les plus observées sont retenues, `nb_obs` DESC). Réversible ici.
 */
export const FICHE_RADAR_TOP_N = 8

export interface FicheRadarProps {
  /** 1 ligne par axe, colonnes = familles, valeurs NORMALISÉES [0-100] (per-axe-max). */
  data: RadarPresentationDatum[]
  /** Familles affichées (top-N par nb_obs). */
  keys: string[]
  /** Valeurs BRUTES par famille (tooltip). */
  rawValuesByKey: Record<string, RadarRawValues>
}

/**
 * Projette `RadarFamilleSerie[]` (brutes, story 18-51 AC3) → props Nivo radar NORMALISÉS (AC5).
 * NORMALISATION PER-AXE-MAX : pour chaque axe, la valeur de chaque famille est rapportée au MAX de
 * cet axe parmi les familles AFFICHÉES × 100 (la famille la plus forte d'un axe = 100). Rend la
 * FORME comparative lisible quelle que soit la taille du taxon (≠ `AXIS_REF_MAX` fixe du territoire,
 * justifié : les familles d'un taxon couvrent une autre échelle que des territoires).
 *
 * Axe à max 0 ⇒ toutes les familles à 0 sur cet axe (pas de division par zéro). `rawValuesByKey`
 * conserve les valeurs BRUTES (tooltip). Top-N par `nb_obs` (Q3 PO, sélecteur exhaustif en amont).
 * PUR — pas de hooks (les COULEURS stables par famille sont calculées côté binding via `useStableColors`).
 */
export function ficheRadarSeriesToProps(series: RadarFamilleSerie[]): FicheRadarProps {
  const top = [...series].sort((a, b) => b.raw.nb_obs - a.raw.nb_obs).slice(0, FICHE_RADAR_TOP_N)
  if (top.length === 0) return { data: [], keys: [], rawValuesByKey: {} }

  const keys = top.map((s) => s.famille)
  const axisMax: Record<FicheRadarAxis, number> = {
    nb_esp: 0,
    nb_obs: 0,
    taux_menacees: 0,
    saisonnalite: 0,
    anciennete: 0,
  }
  for (const s of top) {
    for (const axe of FICHE_RADAR_AXES) {
      if (s.raw[axe] > axisMax[axe]) axisMax[axe] = s.raw[axe]
    }
  }

  const data: RadarPresentationDatum[] = FICHE_RADAR_AXES.map((axe) => {
    const row: RadarPresentationDatum = { axe }
    for (const s of top) {
      const max = axisMax[axe]
      row[s.famille] = max > 0 ? Math.round((s.raw[axe] / max) * 100) : 0
    }
    return row
  })

  const rawValuesByKey: Record<string, RadarRawValues> = {}
  for (const s of top) rawValuesByKey[s.famille] = { ...s.raw }

  return { data, keys, rawValuesByKey }
}
