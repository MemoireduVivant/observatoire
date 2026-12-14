// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helper partagé pour mocker `useAppStore` dans les tests vitest.
 *
 * Objectif : fournir un `defaultStoreState` complet qui inclut toutes les clés
 * exposées par les slices du store (filters, notifications, chartRenderMode, etc.),
 * afin d'éviter les `TypeError: X is not a function` quand un composant accède
 * à une action du store qui n'a pas été mockée dans le fixture local.
 *
 * Usage typique :
 *   import { createMockStoreState, defaultFilters } from '@/test/mockStore'
 *
 *   vi.mock('@/store/useAppStore', () => ({
 *     useAppStore: vi.fn((selector: (s: unknown) => unknown) =>
 *       selector(createMockStoreState({ communeData: myMap }))
 *     ),
 *   }))
 *
 * Les tests peuvent surcharger n'importe quelle clé via `overrides`.
 *
 * ⚠️  Attention : `overrides.filters` remplace l'objet `filters` EN BLOC (pas de merge).
 * Pour surcharger un seul filtre, utiliser le spread explicite :
 *   createMockStoreState({ filters: { ...createMockStoreState().filters, selectedGroupe: 'Oiseaux' } })
 */
import { vi } from 'vitest'
import type { FilterState } from '@/types'

export const defaultFilters: FilterState = {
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
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: false,
  selectedDiffusion: null,
  activeFilters: [],
}

export type MockStoreOverrides = Partial<Record<string, unknown>>

export function createMockStoreState(overrides: MockStoreOverrides = {}): Record<string, unknown> {
  return {
    // Carte
    selectedCommune: null,
    isLoading: false,
    mapLoading: false,
    communeDataLoading: false,
    speciesDataLoading: false,
    show3D: false,
    // Composition du panneau « Couches » (story backlog-couches-composition-admin).
    // ⚠️ `null` = « le bootstrap n'a pas parlé » ⇒ les consommateurs replient sur le STATU
    // QUO. C'est bien l'état de départ d'une instance vierge, donc le bon défaut de fixture :
    // un test qui ne dit rien de la composition doit voir le panneau d'avant la story.
    layersConfig: null,
    setLayersConfig: vi.fn(),
    show3DTouched: false,
    showCommunes: true,
    mapStyle: '',
    communeData: null,
    speciesData: null,

    // Filtres
    filters: defaultFilters,

    // Interactions
    hoverState: { type: null, value: null },

    // Territoire
    activeTerritoireType: 'com',
    activeTerritoireCode: null,
    selectedZone: null,
    clickToNavigateMode: false,

    // Panneau stats
    showStatsPanel: false,
    statsPanelCommune: null,

    // Stats visibles / ordre
    visibleStats: {},
    statsOrder: [],

    // Chart render mode (cf. ChartRenderContext)
    chartRenderMode: 'dashboard',
    setChartRenderMode: vi.fn(),

    // Admin config
    adminEnabledStats: null,
    adminStatsLabels: {},
    typesTerritoire: null,
    adminFeaturesConfig: null,
    adminFiltersConfig: null,
    adminBasemapsConfig: null,
    adminThemeConfig: null,
    // Les 2 clés de composition (14-5) : `null`/`null` ⇒ `getShareConfig` retombe sur
    // les défauts (étape 3 de la cascade), soit le fail-open tout-ON.
    adminShareConfig: null,
    adminShareMenu: null,
    adminStatsOverrides: null,
    adminConfigSignature: null,
    adminDefaultAnneeDebut: null,

    // Choropleth (home) — modèle 1D (story backlog-choropleth-b)
    choroplethEnabled: false,
    choroplethMetric: 'obs',
    choroplethData: null,
    choroplethLoading: false,
    choroplethError: null,
    choroplethColorConfig: null,
    // Story backlog-admin-26 : épaisseur des contours, défaut « Normal ».
    choroplethOutlineWidthFactor: 1,
    setChoroplethOutlineWidthFactor: vi.fn(),
    choroplethConfigRows: null,
    choroplethFiltre: null,
    choroplethAllowedRanks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
    choroplethOpacity: 1,
    // Canal de réessai (story backlog-choropleth-g1) — ⚠️ leur absence ici serait MUETTE :
    // la signature de retour est `Record<string, unknown>`, donc un composant qui rend le
    // bouton « Réessayer » recevrait `onClick={undefined}` et le test resterait vert sur un
    // bouton mort. C'est exactement ce que cette fixture existe pour empêcher.
    choroplethReloadToken: 0,
    retryChoroplethLoad: vi.fn(),
    setChoroplethEnabled: vi.fn(),
    setChoroplethMetric: vi.fn(),
    setChoroplethData: vi.fn(),
    setChoroplethLoading: vi.fn(),
    setChoroplethError: vi.fn(),
    setChoroplethColorConfig: vi.fn(),
    setChoroplethConfigRows: vi.fn(),
    setChoroplethFiltre: vi.fn(),
    setChoroplethAllowedRanks: vi.fn(),
    setChoroplethOpacity: vi.fn(),
    // ⚠️ Story backlog-choropleth-g2 — MÊME piège que `retryChoroplethLoad` ci-dessus : sans
    // ces entrées, le curseur d'opacité et le bouton « aperçu » reçoivent `undefined` comme
    // handler et les tests restent VERTS sur des contrôles morts.
    setChoroplethOpacityByUser: vi.fn(),
    setChoroplethZoomMasked: vi.fn(),
    choroplethOpacityTouched: false,
    choroplethZoomMasked: false,

    // Notifications (Toaster)
    notifications: [],
    notify: vi.fn(),
    dismissNotification: vi.fn(),

    // Actions carte
    setSelectedCommune: vi.fn(),
    setLoading: vi.fn(),
    setMapLoading: vi.fn(),
    setCommuneDataLoading: vi.fn(),
    setSpeciesDataLoading: vi.fn(),
    setShow3D: vi.fn(),
    setShowCommunes: vi.fn(),
    setMapStyle: vi.fn(),
    setCommuneData: vi.fn(),
    updateCommuneData: vi.fn(),
    setSpeciesData: vi.fn(),
    updateSpeciesData: vi.fn(),
    resetMapView: vi.fn(),

    // Vue figée
    isViewLocked: false,
    setIsViewLocked: vi.fn(),

    // Actions filtres
    setFilter: vi.fn(),
    removeFilter: vi.fn(),
    clearFilters: vi.fn(),
    resetFiltersOnCommuneChange: vi.fn(),
    applyFilterEvent: vi.fn(),
    applyYearRangeEvent: vi.fn(),

    // Interaction
    setHoverState: vi.fn(),
    clearHoverState: vi.fn(),

    // Territoire
    setActiveTerritoireType: vi.fn(),
    setActiveTerritoireCode: vi.fn(),
    setSelectedZone: vi.fn(),
    setClickToNavigateMode: vi.fn(),
    setShowStatsPanel: vi.fn(),
    setStatsPanelCommune: vi.fn(),

    // Stats visibles
    toggleStatVisibility: vi.fn(),
    setStatVisibility: vi.fn(),
    setStatsFromURL: vi.fn(),
    clearAllStats: vi.fn(),

    // Init admin
    initFromAdminConfig: vi.fn(),
    initPublicConfig: vi.fn(),
    // Story A3 (AC11) — mention de source des contours. `null` par défaut = aucune
    // mention, l'état de la quasi-totalité des instances.
    adminAttributionGeo: null,
    // Story backlog-sommaire-9 (AC1 bis) : monde territoire non hydraté.
    adminLayoutTerritoire: null,
    setAttributionGeo: vi.fn(),
    resetAdminFiltersConfig: vi.fn(),

    ...overrides,
  }
}
