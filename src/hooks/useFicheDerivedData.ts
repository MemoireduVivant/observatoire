// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook de DÉRIVATION de la fiche explorable (Epic 15, story 15-9 — câblage data).
 *
 * Pont entre la matière territoriale chargée par les hooks data
 * (`useFicheEspeceData` / `useFicheTaxonData`, champ `territoires`) et le store
 * FACTORY 15-8 (context-scoped) :
 *   1. **Alimente le store** (`setRows`) → les consommateurs (charts 15-10) lisent
 *      `rows` du store (D2).
 *   2. **Dérive la shape filtrée** (`filterRows`) + les valeurs disponibles
 *      (`availableYears/Months/Territoires`, source temporelle unique D3) via les
 *      sélecteurs PURS 15-6 (AC2).
 *   3. **Calcule `donneesLimitees` avec garde A.8 / CS4** : `kpi.nb_obs < seuil`
 *      (EXACTEMENT le comportement Epic 9/10), et `filtreSansObservation` : un filtre
 *      utilisateur qui ne laisse AUCUNE observation (état vide). ⛔ Le seuil ne s'applique
 *      jamais à la somme filtrée (story `backlog-fiche-filtre-sous-seuil`).
 *   4. **Expose `tooLarge`/`count`** (AC4bis) pour le message éditorial distinct du
 *      fallback `{ rows: [] }` nu (AC4).
 *
 * SÉPARATION VS HOOK DATA (décision archi 15-9) : la liaison au store vit ICI (et
 * non dans `useFicheEspeceData`/`useFicheTaxonData`) parce qu'elle requiert le
 * `<FicheStoreProvider>` (THROW hors Provider, hérité de `useFicheStore`). Garder
 * les hooks data store-agnostiques préserve leur testabilité sans Provider
 * (non-régression de leurs suites existantes) et la divergence assumée vs
 * `useTerritoireData`. INTERDICTION DURE (AD1/CS4) : aucune écriture du singleton
 * territoire `useAppStore` — le store fiche est une instance factory isolée.
 */
import { useEffect } from 'react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { vueSousEnsemble } from '@/lib/fiches/filterEngine'
import {
  filterRows,
  availableYears as selectAvailableYears,
  availableMonths as selectAvailableMonths,
  availableTerritoires as selectAvailableTerritoires,
  deriveFiltreSansObservation,
  excludeIncompleteYearRows,
  type AvailableTerritoire,
} from '@/lib/fiches/selectors'
import { DONNEES_LIMITEES_THRESHOLD } from '@/lib/ficheThresholds'
import type {
  TerritoireBreakdownRow,
  TerritoiresBreakdownPayload,
} from '@/lib/fiches/territoiresQuery'

/** Référence stable pour le cas « pas encore de matière » (évite un effet en boucle). */
const EMPTY_ROWS: TerritoireBreakdownRow[] = []

export interface FicheDerivedData {
  /** Lignes filtrées (AND inter-axes / OR intra-axe, 15-6) — data fournie aux charts (15-10). */
  data: TerritoireBreakdownRow[]
  /** Années présentes — bornent l'axe année filtrable (prep-postEpic15-6). */
  availableYears: number[]
  /** Mois (1-12) présents — axe temporel filtrable. */
  availableMonths: number[]
  /** Territoires présents (une entrée par `code_zone`) — axe géographique filtrable. */
  availableTerritoires: AvailableTerritoire[]
  /**
   * Repli « données limitées » : espèce/taxon globalement rare (`kpi.nb_obs < seuil`, CS4), OU
   * filtre sans observation (le repli masque alors la grille sous l'état vide).
   */
  donneesLimitees: boolean
  /**
   * Un filtre UTILISATEUR est posé et ne laisse aucune observation ⇒ état vide « Aucune observation
   * sur ce filtre ». ⛔ 0, jamais « sous le seuil » : 2 observations en 2015 restent une grille.
   */
  filtreSansObservation: boolean
  /**
   * Ce que le bouton de l'état vide réinitialise : `'lieu'` si le lieu est le SEUL filtre utilisateur
   * posé, `'tout'` sinon. Une année cliquée sans lieu proposait « Réinitialiser le lieu », un bouton
   * sans effet qui laissait le visiteur coincé.
   */
  sortieEtatVide: 'lieu' | 'tout'
  /** Au moins un axe contraint (≠ état initial non filtré). */
  isFiltered: boolean
  /**
   * Taxon supra trop large (D5bis/AC4bis) → cross-filtering territorial ET temporel
   * indisponible (`available*` vides). Message éditorial DISTINCT du fallback AC4.
   */
  tooLarge: boolean
  /** Nombre de lignes agrégées côté serveur quand `tooLarge` (affichable). */
  count: number | null
  /** Matière territoriale exploitable (rows non vides) → filtre territoire disponible. */
  hasTerritoires: boolean
}

/**
 * @param territoires Payload `/territoires` exposé par le hook data (`null` tant
 *   que non chargé ; `{ rows: [] }` route absente AC4 ; `tooLarge` AC4bis).
 * @param kpiNbObs `kpi.nb_obs` du `/stats` (HORS moteur pur) — porte la garde A.8.
 * @param rowsDistinctes Matière DISTINCTE de la fiche (story comptage 3, D3 — espèce : `stats.anMois`
 *   froid ; taxon : flux `/obs-distinctes`). `null` ⇒ repli sur les communes. ⛔ Obligatoire : la
 *   somme dynamique de `donneesLimitees` est un compte d'observations.
 */
export function useFicheDerivedData(
  territoires: TerritoiresBreakdownPayload | null,
  kpiNbObs: number,
  rowsDistinctes: TerritoireBreakdownRow[] | null,
): FicheDerivedData {
  const setRows = useFicheStore((s) => s.setRows)
  const filters = useFicheStore((s) => s.filters)
  // Année de début par défaut admin (story 12-3) — neutralisée par la garde ci-dessous
  // (le défaut UX ne compte pas comme un filtre utilisateur, AC5).
  const adminDefaultAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)

  const rows = territoires?.rows ?? EMPTY_ROWS
  const tooLarge = territoires?.tooLarge === true
  const count = territoires?.count ?? null

  // Alimente le store fiche (D2). La dérivation ci-dessous lit `rows` (prop)
  // directement → résultat cohérent dès le 1ᵉʳ render, sans lag d'un tick.
  useEffect(() => {
    setRows(rows)
  }, [rows, setRows])

  // « Vierge du point de vue UTILISATEUR » (story 12-3, AC5) : non filtré OU contraint
  // par le SEUL défaut année admin. Le défaut UX élargissable ne doit JAMAIS faire
  // basculer la garde donneesLimitees (sinon une fiche tomberait en fallback à sa seule
  // présence). `adminDefaultAnneeDebut === null` ⇒ dégénère à `isFicheFilterEmpty` (INV-E).
  //
  // Story `backlog-fiche-espece-perimetre-sous-especes` (D2) : le choix « avec ses sous-espèces » ne
  // compte PAS ici : il change la matière (le groupe entier), il ne la restreint pas. Seul, il laisse
  // la page sur les TOTAUX de son périmètre ⇒ `isFiltered` reste faux, et la garde
  // `donneesLimitees` se lit sur le KPI de ce périmètre (`kpiNbObs`, celui du groupe en mode groupe).
  const empty = !vueSousEnsemble(filters, adminDefaultAnneeDebut)

  // GARDE A.8 (CS4) : `kpi.nb_obs < seuil` (identique Epic 9/10 — la matière `tooLarge`/`[]` vide
  // ne déclenche JAMAIS le fallback). Story `backlog-fiche-filtre-sous-seuil` : sous filtre, seule une
  // somme NULLE bascule (état vide). Le seuil appliqué à la somme filtrée annonçait « Aucune
  // observation » sur 1 à 4 observations et masquait la grille. `tooLarge` court-circuite la somme :
  // rows=[] → sum=0 serait toujours vrai avec filtres actifs (invariant AC4bis).
  const filtreSansObservation =
    !empty && !tooLarge && deriveFiltreSansObservation(rows, filters, rowsDistinctes ?? null)
  const donneesLimitees = kpiNbObs < DONNEES_LIMITEES_THRESHOLD || filtreSansObservation

  // Le lieu est-il le SEUL filtre utilisateur ? Même prédicat que `isFiltered`, lieu retiré.
  const lieuPose = filters.geographic != null && (!Array.isArray(filters.geographic) || filters.geographic.length > 0)
  const autreFiltre = vueSousEnsemble({ ...filters, geographic: null, typeLieu: null }, adminDefaultAnneeDebut)
  const sortieEtatVide: 'lieu' | 'tout' = lieuPose && !autreFiltre ? 'lieu' : 'tout'

  // Story 18-29 (AC3/V3) — le slider d'années ne doit JAMAIS proposer l'année en cours quand le
  // flag admin l'exclut (sinon désync : le slider offrirait une borne max déjà retirée de
  // l'univers KPI/charts par `ficheBaseUniverse`). Même prédicat d'exclusion que le chokepoint
  // (source unique `excludeIncompleteYearRows`). `currentYear` côté React (hook = edge, jamais un
  // sélecteur pur). Flag coché ⇒ no-op (rows inchangés). Les autres `available*` (mois/territoires)
  // ne portent pas l'axe année → inchangés.
  const currentYear = new Date().getFullYear()
  const yearScopedRows = excludeIncompleteYearRows(rows, filters, currentYear)

  return {
    // comptage-source-exempt: lignes EXPOSÉES (aucun consommateur ne les somme en production)
    data: filterRows(rows, filters),
    availableYears: selectAvailableYears(yearScopedRows),
    availableMonths: selectAvailableMonths(rows),
    availableTerritoires: selectAvailableTerritoires(rows),
    donneesLimitees,
    filtreSansObservation,
    sortieEtatVide,
    isFiltered: !empty,
    tooLarge,
    count,
    hasTerritoires: rows.length > 0,
  }
}
