// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StateCreator } from 'zustand'
import type { AppState, LigneeFiltre, TaxoLineageKey } from './types'
import type { FilterState, HoverState, FilterEvent } from '../../types'
import { isExcludableFilterKey } from '../../utils/filterHelpers'
import { reduceFilterEvent } from '../reducers/filterReducer'
import { track } from '@/lib/analytics/track'

/**
 * Sentinelle stable retournée par les sélecteurs Zustand fins quand le `hoverState`
 * courant ne correspond pas au chart abonné. Référence figée → bail-out reconciliation
 * (Object.is égalité côté Zustand) tant que le composant n'est pas concerné.
 */
export const EMPTY_HOVER: HoverState = Object.freeze({
  chartType: null,
  dataKey: null,
  value: null,
})

export type FiltersSlice = Pick<AppState,
  | 'filters' | 'hoverState' | 'isViewLocked'
  | 'setFilter' | 'removeFilter' | 'clearFilters' | 'resetFiltersOnCommuneChange'
  | 'applyFilterEvent' | 'applyYearRangeEvent' | 'setTaxoFocus' | 'setLineageFocus'
  | 'clearTaxoLineage' | 'restaurerLignee'
  | 'setHoverState' | 'clearHoverState' | 'setIsViewLocked'
>

// Les 5 niveaux taxonomiques hiérarchiques (parcours de l'arbre du vivant). Réutilisés
// par `setTaxoFocus` pour réinitialiser le parcours à chaque clic de nœud. `selectedGroup2`
// (groupe INPN) est orthogonal au parcours hiérarchique → volontairement exclu. Le type
// `TaxoLineageKey` (exporté depuis `./types`) restreint la signature publique de
// `setTaxoFocus` : ces 5 clés acceptent `null`, ce qui autorise le reset typé `lineageReset`.
const TAXO_LINEAGE_KEYS: TaxoLineageKey[] = [
  'selectedRegne', 'selectedPhylum', 'selectedClasse', 'selectedOrdre', 'selectedFamille',
]

const EMPTY_FILTERS: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  selectedDate: null,
  selectedDiffusion: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: true,
  activeFilters: [],
}

export const createFiltersSlice: StateCreator<AppState, [], [], FiltersSlice> = (set, get) => ({
  filters: { ...EMPTY_FILTERS },
  isViewLocked: false,
  hoverState: {
    chartType: null,
    dataKey: null,
    value: null,
  },

  setIsViewLocked: (v) => set({ isViewLocked: v }),

  setFilter: (filterType, value, opts) => set((state) => {
    // Garde `?lock=1` (vue figée). Les bootstraps légitimes (URL restore, reset
    // territoire, init admin) passent `{ force: true }` pour contourner.
    if (state.isViewLocked && !opts?.force) return {}
    return {
      filters: {
        ...state.filters,
        [filterType]: value,
      },
    }
  }),

  removeFilter: (filterType, opts) => set((state) => {
    // Garde `?lock=1` symétrique à `setFilter` (R6 AC6). Les bootstraps légitimes
    // (cleanup auto FilterBar post-applyFiltersFromURL, reset territoire, init admin)
    // passent `{ force: true }` pour contourner.
    if (state.isViewLocked && !opts?.force) return {}
    return {
      filters: {
        ...state.filters,
        [filterType]: null,
      },
    }
  }),

  clearFilters: () => {
    set((state) => ({
      filters: {
        ...EMPTY_FILTERS,
        excludeIncompleteYear: state.filters.excludeIncompleteYear,
        anneeDebut: state.adminDefaultAnneeDebut,
      },
    }))
  },

  clearTaxoLineage: () => {
    set((state) => {
      const lineageReset: Pick<FilterState, TaxoLineageKey> = {
        selectedRegne: null,
        selectedPhylum: null,
        selectedClasse: null,
        selectedOrdre: null,
        selectedFamille: null,
      }
      const newFilters: FilterState = { ...state.filters, ...lineageReset }
      const activeFilters = Object.entries(newFilters)
        .filter(([key, val]) => val !== null && !isExcludableFilterKey(key))
        .map(([key]) => key)
      return { filters: { ...newFilters, activeFilters } }
    })
  },

  // Story `backlog-especes-vue-derivee-du-filtre-2` (H5) : jumelle de `clearTaxoLineage` : même
  // recalcul d'`activeFilters`, filtres hors lignée intacts. ⚠️ Contrairement à elle, garde
  // `isViewLocked` (comme `setLineageFocus`) : c'est une pose, pas un vidage.
  restaurerLignee: (lignee: LigneeFiltre) => {
    set((state) => {
      if (state.isViewLocked) return {}
      // ⚠️ Cast assumé : `FilterState` type la lignée `string | null`, le store y porte déjà des
      // tableaux (listes déroulantes multi-sélection) ; on restaure ce qui était là.
      const newFilters = { ...state.filters, ...lignee } as FilterState
      const activeFilters = Object.entries(newFilters)
        .filter(([key, val]) => val !== null && !isExcludableFilterKey(key))
        .map(([key]) => key)
      return { filters: { ...newFilters, activeFilters } }
    })
  },

  resetFiltersOnCommuneChange: () => {
    set((state) => ({
      filters: {
        ...EMPTY_FILTERS,
        excludeIncompleteYear: state.filters.excludeIncompleteYear,
        anneeDebut: state.adminDefaultAnneeDebut,
      },
    }))
  },

  // Délègue au réducteur PUR partagé `reduceFilterEvent` (story 15-6, C-extract) :
  // toggle intelligent multi-sélection + recompute `activeFilters`. La garde
  // `isViewLocked` (concern store territoire) reste ici, le réducteur en est neutre.
  // Iso-comportement garanti par `useAppStore.test.ts` (inchangé + vert).
  // Mesure d'audience (story analytics-4, AC1/AC2) — @invariant-unchanged:INV-006
  // ⚠️ L'émission est GARDÉE PAR LE LOCK et posée APRÈS le `set`, jamais dans l'updater :
  //  1. `isViewLocked` fait retourner `{}` — le filtre n'est PAS appliqué. Compter ce clic
  //     donnerait un chiffre plausible et faux à quelqu'un qui décidera de retirer une
  //     fonctionnalité sur sa foi (même grief de véracité que `/admin` en analytics-2 et les
  //     bots en analytics-3). D'où la lecture de `get().isViewLocked` AVANT le `set`.
  //  2. l'updater passé à `set` reste PUR. ⚠️ Le motif n'est PAS « Zustand pourrait le rappeler »
  //     (il l'appelle exactement une fois — ce n'est pas le `useState` de React, et invoquer ce
  //     faux argument invitait un futur lecteur à le vérifier, le trouver faux, et remettre le
  //     `track()` dedans). Le vrai motif : un updater est une **transformation d'état
  //     rejouable**, lue et testée comme telle (`useAppStore.test.ts`, `filterReducer.test.ts`
  //     s'exécutent hors DOM) ; y placer un effet réseau attache une émission d'audience au
  //     calcul d'un état, si bien qu'un futur `set(reduceFilterEvent(…))` appelé pour rejouer
  //     ou hydrater émettrait sans qu'un humain ait cliqué.
  // `filterKey` est nommé ainsi EXPRÈS : l'ancre-test INV-006 whiteliste ce nom, jamais `key`
  // (dont le fossile de mutation-check doit rester rouge). On émet la CLÉ de l'axe — jamais
  // `event.value`, qui peut porter un nom d'espèce ou de territoire.
  applyFilterEvent: (event: FilterEvent) => {
    if (get().isViewLocked) return
    const filterKey: string = event.filterKey
    set((state) => reduceFilterEvent(state, event))
    track('filter_apply', { target: filterKey })
  },

  setTaxoFocus: (filterKey, value) => {
    set((state) => {
      if (state.isViewLocked) return {}

      // Toggle off : le nœud cliqué est DÉJÀ l'unique parcours actif (valeur unique
      // sur `filterKey`, tous les autres niveaux vides) → on revient à l'état de base
      // (arbre tout coloré). Sinon on remplace le parcours par celui du nœud cliqué.
      const isSoleFocus =
        state.filters[filterKey] === value &&
        TAXO_LINEAGE_KEYS.every((k) => k === filterKey || state.filters[k] === null)

      const lineageReset: Pick<FilterState, TaxoLineageKey> = {
        selectedRegne: null,
        selectedPhylum: null,
        selectedClasse: null,
        selectedOrdre: null,
        selectedFamille: null,
      }

      const newFilters: FilterState = {
        ...state.filters,
        ...lineageReset,
        [filterKey]: isSoleFocus ? null : value,
      }

      const activeFilters = Object.entries(newFilters)
        .filter(([key, val]) => val !== null && !isExcludableFilterKey(key))
        .map(([key]) => key)

      return { filters: { ...newFilters, activeFilters } }
    })
  },

  setLineageFocus: (filterKey, value) => {
    set((state) => {
      if (state.isViewLocked) return {}

      // Set IDEMPOTENT (jamais de toggle off, contrairement à `setTaxoFocus`) : on
      // vide le parcours hiérarchique puis on fixe `filterKey = value`. Re-poser la
      // même valeur ne l'efface pas → cliquer une 2ᵉ espèce de la même famille (liste
      // facettée) maintient le focus au lieu de le faire disparaître.
      const lineageReset: Pick<FilterState, TaxoLineageKey> = {
        selectedRegne: null,
        selectedPhylum: null,
        selectedClasse: null,
        selectedOrdre: null,
        selectedFamille: null,
      }

      const newFilters: FilterState = {
        ...state.filters,
        ...lineageReset,
        [filterKey]: value,
      }

      const activeFilters = Object.entries(newFilters)
        .filter(([key, val]) => val !== null && !isExcludableFilterKey(key))
        .map(([key]) => key)

      return { filters: { ...newFilters, activeFilters } }
    })
  },

  applyYearRangeEvent: (anneeDebut) => set((state) => {
    if (state.isViewLocked) return {}
    return {
      filters: {
        ...state.filters,
        anneeDebut,
        anneeFin: null,
      },
    }
  }),

  setHoverState: (state: HoverState) => set({ hoverState: state }),

  clearHoverState: () => set({ hoverState: { chartType: null, dataKey: null, value: null } }),
})
