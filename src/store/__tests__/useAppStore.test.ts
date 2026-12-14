// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useAppStore } from '../useAppStore'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { aplatirMonde, resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'

// Réinitialiser les filtres avant chaque test
beforeEach(() => {
  useAppStore.getState().clearFilters()
})

describe('applyFilterEvent — filtres multi-sélection (selectedMois)', () => {
  it('ajoute une valeur absente (filtre initialement null)', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toBe(3)
  })

  it('supprime la valeur existante si c\'est la seule (toggle → null)', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toBeNull()
  })

  it('passe d\'une valeur unique à un tableau lors d\'un second clic différent', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 6, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toEqual([3, 6])
  })

  it('ajoute une valeur à un tableau existant', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 6, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 9, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toEqual([3, 6, 9])
  })

  it('retire une valeur d\'un tableau (retour à un scalaire si 1 restant)', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 6, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toBe(6)
  })

  it('retourne null si l\'unique valeur du tableau est retirée', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 6, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 3, source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: 6, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toBeNull()
  })
})

describe('applyFilterEvent — filtres multi-sélection (selectedRedListCategory)', () => {
  it('passe de null à une valeur string', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedRedListCategory', value: 'EN', source: 'test' })
    expect(useAppStore.getState().filters.selectedRedListCategory).toBe('EN')
  })

  it('passe d\'une valeur unique à un tableau', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedRedListCategory', value: 'EN', source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedRedListCategory', value: 'VU', source: 'test' })
    expect(useAppStore.getState().filters.selectedRedListCategory).toEqual(['EN', 'VU'])
  })

  it('toggle off sur une valeur scalaire → null', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedRedListCategory', value: 'EN', source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedRedListCategory', value: 'EN', source: 'test' })
    expect(useAppStore.getState().filters.selectedRedListCategory).toBeNull()
  })
})

describe('applyFilterEvent — filtre scalaire simple (selectedGroupe)', () => {
  it('applique une valeur', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    expect(useAppStore.getState().filters.selectedGroupe).toBe('Oiseaux')
  })

  it('toggle off sur la même valeur → null', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    expect(useAppStore.getState().filters.selectedGroupe).toBeNull()
  })

  it('remplace la valeur par une autre (pas de multi-sélection sur ce filtre)', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Mammifères', source: 'test' })
    expect(useAppStore.getState().filters.selectedGroupe).toBe('Mammifères')
  })

  it('gère value null → reset complet', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: null, source: 'test' })
    expect(useAppStore.getState().filters.selectedGroupe).toBeNull()
  })
})

describe('setTaxoFocus — parcours taxonomique unique (focus-map arbre du vivant)', () => {
  const get = () => useAppStore.getState()

  it('pose un parcours sur un filtre initialement vide', () => {
    get().setTaxoFocus('selectedClasse', 'Actinopterygii')
    expect(get().filters.selectedClasse).toBe('Actinopterygii')
  })

  it('vide les autres niveaux hiérarchiques en posant un nouveau parcours (bug Isopoda→Actinopterygii)', () => {
    // Parcours initial : Malacostraca → Isopoda (cumul comme produit par applyFilterEvent).
    get().setFilter('selectedClasse', 'Malacostraca')
    get().setFilter('selectedOrdre', 'Isopoda')
    // Clic sur la classe Actinopterygii (autre branche).
    get().setTaxoFocus('selectedClasse', 'Actinopterygii')
    expect(get().filters.selectedClasse).toBe('Actinopterygii')
    expect(get().filters.selectedOrdre).toBeNull()
    expect(get().filters.selectedRegne).toBeNull()
    expect(get().filters.selectedPhylum).toBeNull()
    expect(get().filters.selectedFamille).toBeNull()
  })

  it('toggle off : re-cliquer le nœud déjà seul focus vide tout le parcours', () => {
    get().setTaxoFocus('selectedOrdre', 'Isopoda')
    get().setTaxoFocus('selectedOrdre', 'Isopoda')
    expect(get().filters.selectedOrdre).toBeNull()
    expect(get().filters.selectedClasse).toBeNull()
  })

  it('ne toggle PAS off si d\'autres niveaux taxo sont actifs (remplace le parcours)', () => {
    get().setFilter('selectedClasse', 'Malacostraca')
    get().setFilter('selectedOrdre', 'Isopoda')
    // Re-cliquer Isopoda alors que selectedClasse est aussi posée → remplace, pas toggle off.
    get().setTaxoFocus('selectedOrdre', 'Isopoda')
    expect(get().filters.selectedOrdre).toBe('Isopoda')
    expect(get().filters.selectedClasse).toBeNull()
  })

  it('laisse selectedGroup2 (groupe INPN, orthogonal) intact', () => {
    get().setFilter('selectedGroup2', 'Crustacés')
    get().setTaxoFocus('selectedClasse', 'Actinopterygii')
    expect(get().filters.selectedGroup2).toBe('Crustacés')
    expect(get().filters.selectedClasse).toBe('Actinopterygii')
  })

  it('recalcule activeFilters (parcours unique = un seul niveau hiérarchique)', () => {
    get().setFilter('selectedClasse', 'Malacostraca')
    get().setFilter('selectedOrdre', 'Isopoda')
    get().setTaxoFocus('selectedClasse', 'Actinopterygii')
    const active = get().filters.activeFilters
    expect(active).toContain('selectedClasse')
    expect(active).not.toContain('selectedOrdre')
  })
})

describe('setLineageFocus — set lignée idempotent (clic CardEspece → focus famille)', () => {
  const get = () => useAppStore.getState()

  it('pose un parcours sur un filtre initialement vide', () => {
    get().setLineageFocus('selectedFamille', 'Fringillidae')
    expect(get().filters.selectedFamille).toBe('Fringillidae')
  })

  it('vide les autres niveaux hiérarchiques en posant le focus (parcours unique)', () => {
    get().setFilter('selectedClasse', 'Mammalia')
    get().setFilter('selectedOrdre', 'Carnivora')
    get().setLineageFocus('selectedFamille', 'Fringillidae')
    expect(get().filters.selectedFamille).toBe('Fringillidae')
    expect(get().filters.selectedClasse).toBeNull()
    expect(get().filters.selectedOrdre).toBeNull()
    expect(get().filters.selectedRegne).toBeNull()
    expect(get().filters.selectedPhylum).toBeNull()
  })

  it('NE toggle PAS off : re-poser la même valeur maintient le focus (2ᵉ espèce même famille)', () => {
    get().setLineageFocus('selectedFamille', 'Fringillidae')
    get().setLineageFocus('selectedFamille', 'Fringillidae')
    expect(get().filters.selectedFamille).toBe('Fringillidae')
  })

  it('laisse selectedGroup2 (groupe INPN, orthogonal) intact', () => {
    get().setFilter('selectedGroup2', 'Oiseaux')
    get().setLineageFocus('selectedFamille', 'Fringillidae')
    expect(get().filters.selectedGroup2).toBe('Oiseaux')
    expect(get().filters.selectedFamille).toBe('Fringillidae')
  })

  it('recalcule activeFilters (un seul niveau hiérarchique actif)', () => {
    get().setFilter('selectedClasse', 'Mammalia')
    get().setLineageFocus('selectedFamille', 'Fringillidae')
    const active = get().filters.activeFilters
    expect(active).toContain('selectedFamille')
    expect(active).not.toContain('selectedClasse')
  })
})

describe('applyFilterEvent — cas edge : value null ou undefined', () => {
  it('value null sur filtre multi-sélection initialement null → reste null (guard !currentValue)', () => {
    // null est traité comme "pas de filtre" par le guard !currentValue → newValue = null
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: null, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toBeNull()
  })

  it('value null sur filtre multi-sélection initialement null → reste null', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedMois', value: null, source: 'test' })
    expect(useAppStore.getState().filters.selectedMois).toBeNull()
  })

  it('value undefined sur filtre scalaire → toggle (currentValue === undefined → false, retourne undefined)', () => {
    // undefined n'est pas un état valide ; vérifier qu'aucune exception n'est levée
    expect(() =>
      useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: undefined as any, source: 'test' })
    ).not.toThrow()
  })
})

describe('applyYearRangeEvent — transition atomique du duo (anneeDebut, anneeFin)', () => {
  it('positionne anneeDebut et garde anneeFin à null par défaut', () => {
    const currentYear = new Date().getFullYear()
    useAppStore.getState().applyYearRangeEvent(currentYear - 10)
    const { filters } = useAppStore.getState()
    expect(filters.anneeDebut).toBe(currentYear - 10)
    expect(filters.anneeFin).toBeNull()
  })

  it('réinitialise systématiquement anneeFin à null (signature mono-arg post-AC2)', () => {
    // backlog-cleanup-filter-slice-coherence AC2 : la signature spéculative
    // `(debut, fin?)` a été simplifiée à `(debut)` — `anneeFin` est toujours
    // remise à null pour garantir un état atomique cohérent. Si une borne sup
    // était posée auparavant via setState, elle est effacée par cette transition.
    const currentYear = new Date().getFullYear()
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, anneeFin: 2020 },
    })
    useAppStore.getState().applyYearRangeEvent(currentYear - 5)
    expect(useAppStore.getState().filters.anneeDebut).toBe(currentYear - 5)
    expect(useAppStore.getState().filters.anneeFin).toBeNull()

    useAppStore.getState().applyYearRangeEvent(null)
    expect(useAppStore.getState().filters.anneeDebut).toBeNull()
    expect(useAppStore.getState().filters.anneeFin).toBeNull()
  })

  it('préserve les autres filtres (selectedGroupe, excludeIncompleteYear, activeFilters)', () => {
    const currentYear = new Date().getFullYear()
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    useAppStore.setState({
      filters: {
        ...useAppStore.getState().filters,
        excludeIncompleteYear: true,
      },
    })
    const before = useAppStore.getState().filters

    useAppStore.getState().applyYearRangeEvent(currentYear - 10)
    const after = useAppStore.getState().filters

    expect(after.selectedGroupe).toBe('Oiseaux')
    expect(after.excludeIncompleteYear).toBe(true)
    expect(after.activeFilters).toEqual(before.activeFilters)
    expect(after.anneeDebut).toBe(currentYear - 10)
    expect(after.anneeFin).toBeNull()
  })

  it('isViewLocked = true → no-op (vue figée) : valeur sentinel préservée', () => {
    const sentinelDebut = 2020
    const sentinelFin = 2024
    const currentYear = new Date().getFullYear()
    useAppStore.setState({
      filters: {
        ...useAppStore.getState().filters,
        anneeDebut: sentinelDebut,
        anneeFin: sentinelFin,
      },
      isViewLocked: true,
    })
    useAppStore.getState().applyYearRangeEvent(currentYear - 10)
    const { filters } = useAppStore.getState()
    expect(filters.anneeDebut).toBe(sentinelDebut)
    expect(filters.anneeFin).toBe(sentinelFin)
    useAppStore.setState({ isViewLocked: false })
  })
})

describe('removeFilter — garde isViewLocked (backlog-cleanup-filter-slice-coherence AC1)', () => {
  it('isViewLocked = true → removeFilter sans opts est no-op (UI inerte sous lock)', () => {
    const sentinel = 'Aves'
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, selectedGroupe: sentinel },
      isViewLocked: true,
    })
    useAppStore.getState().removeFilter('selectedGroupe')
    // La valeur n'est PAS reset à null — la cleanup de chip / clic UI est bloquée
    expect(useAppStore.getState().filters.selectedGroupe).toBe(sentinel)
    useAppStore.setState({ isViewLocked: false })
  })

  it('isViewLocked = true → removeFilter avec opts.force=true mute (cleanup auto FilterBar bootstrap)', () => {
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, selectedGroupe: 'Aves' },
      isViewLocked: true,
    })
    useAppStore.getState().removeFilter('selectedGroupe', { force: true })
    expect(useAppStore.getState().filters.selectedGroupe).toBeNull()
    useAppStore.setState({ isViewLocked: false })
  })

  it('isViewLocked = false → removeFilter sans opts mute normalement (cas nominal)', () => {
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, selectedGroupe: 'Aves' },
      isViewLocked: false,
    })
    useAppStore.getState().removeFilter('selectedGroupe')
    expect(useAppStore.getState().filters.selectedGroupe).toBeNull()
  })
})

describe('setFilter — garde isViewLocked (R6 AC6)', () => {
  it('isViewLocked = true → setFilter sans opts est no-op (FilterBar inerte sous lock)', () => {
    const sentinel = 'Aves'
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, selectedGroupe: sentinel },
      isViewLocked: true,
    })
    useAppStore.getState().setFilter('selectedGroupe', 'Mammalia')
    expect(useAppStore.getState().filters.selectedGroupe).toBe(sentinel)
    useAppStore.setState({ isViewLocked: false })
  })

  it('isViewLocked = true → setFilter avec opts.force=true mute (bootstrap URL/reset/init admin)', () => {
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, selectedGroupe: 'Aves' },
      isViewLocked: true,
    })
    useAppStore.getState().setFilter('selectedGroupe', 'Mammalia', { force: true })
    expect(useAppStore.getState().filters.selectedGroupe).toBe('Mammalia')
    useAppStore.setState({ isViewLocked: false })
  })

  it('isViewLocked = false → setFilter sans opts mute normalement (cas nominal)', () => {
    useAppStore.setState({
      filters: { ...useAppStore.getState().filters, selectedGroupe: null },
      isViewLocked: false,
    })
    useAppStore.getState().setFilter('selectedGroupe', 'Aves')
    expect(useAppStore.getState().filters.selectedGroupe).toBe('Aves')
  })
})

describe('resetMapView', () => {
  it('réinitialise activeTerritoireType à "com"', () => {
    useAppStore.setState({ activeTerritoireType: 'znieff' })
    useAppStore.getState().resetMapView()
    expect(useAppStore.getState().activeTerritoireType).toBe('com')
  })

  it('réinitialise selectedCommune et selectedZone à null', () => {
    useAppStore.setState({ selectedCommune: '80001', selectedZone: { code: 'z1', nom: 'Zone1', nb_obs: 10, nb_esp: 5 } })
    useAppStore.getState().resetMapView()
    expect(useAppStore.getState().selectedCommune).toBeNull()
    expect(useAppStore.getState().selectedZone).toBeNull()
  })

  it('réinitialise showStatsPanel à false', () => {
    useAppStore.setState({ showStatsPanel: true })
    useAppStore.getState().resetMapView()
    expect(useAppStore.getState().showStatsPanel).toBe(false)
  })
})

describe('applyFilterEvent — activeFilters mis à jour', () => {
  it('ajoute le filtre aux activeFilters quand une valeur est sélectionnée', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    expect(useAppStore.getState().filters.activeFilters).toContain('selectedGroupe')
  })

  it('retire le filtre des activeFilters quand la valeur est désélectionnée', () => {
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    useAppStore.getState().applyFilterEvent({ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'test' })
    expect(useAppStore.getState().filters.activeFilters).not.toContain('selectedGroupe')
  })
})

// --- statsOrder ---

describe('statsOrder — initialisation', () => {
  it('est initialisé avec les stats defaultVisible dans l\'ordre du registre', () => {
    const { statsOrder, visibleStats } = useAppStore.getState()
    // Toutes les clés de statsOrder doivent être visibles
    statsOrder.forEach(key => {
      expect(visibleStats[key]).toBe(true)
    })
    // Toutes les stats defaultVisible doivent être dans statsOrder
    const defaultKeys = ['groupes', 'phenologie', 'listesRouges', 'statutsReglementaires',
      'heatmapGroupe', 'sunburstTaxo', 'waffleStatuts', 'richesseAnnuelle', 'listeEspeces']
    defaultKeys.forEach(k => {
      expect(statsOrder).toContain(k)
    })
  })
})

describe('toggleStatVisibility — ordre de clic', () => {
  beforeEach(() => {
    // Réinitialiser le store aux valeurs initiales
    useAppStore.setState({
      statsOrder: [],
      visibleStats: Object.fromEntries(
        ['groupes', 'phenologie', 'listesRouges', 'statutsReglementaires',
          'evolutionGroupes', 'observationsAnnuelles', 'bumpFamilles', 'scatterRichesse',
          'networkGalaxie', 'heatmapGroupe', 'sunburstTaxo', 'chordStatuts',
          'parallelCoordFamilles', 'waffleStatuts', 'treemapTaxo', 'richesseAnnuelle',
          'bumpStatutsLR', 'radarComparaison', 'swarmplotEspeces', 'listeEspeces', 'cartePointages']
          .map(k => [k, false])
      ) as any,
    })
  })

  it('ajoute la stat à statsOrder lors de l\'activation', () => {
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any)
    expect(useAppStore.getState().statsOrder).toEqual(['evolutionGroupes'])
    expect(useAppStore.getState().visibleStats['evolutionGroupes' as any]).toBe(true)
  })

  it('retire la stat de statsOrder lors de la désactivation', () => {
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any)
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any)
    expect(useAppStore.getState().statsOrder).toEqual([])
    expect(useAppStore.getState().visibleStats['evolutionGroupes' as any]).toBe(false)
  })

  it('respecte l\'ordre de clic pour les stats full', () => {
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any)
    useAppStore.getState().toggleStatVisibility('observationsAnnuelles' as any)
    useAppStore.getState().toggleStatVisibility('bumpFamilles' as any)
    expect(useAppStore.getState().statsOrder).toEqual(['evolutionGroupes', 'observationsAnnuelles', 'bumpFamilles'])
  })
})

// Story `backlog-sommaire-11b` (AC2, AC10) : le store ne replie plus, il garde l'ordre de clic brut.
// Le face-à-face des `half` est fait par l'affichage (`ordonnerPourAffichage`) : ces attentes, qui
// portaient le repli, sont réécrites en littéral sur l'ordre de clic.
describe('toggleStatVisibility — ordre de clic brut, half compris (le store ne replie plus)', () => {
  beforeEach(() => {
    useAppStore.setState({
      statsOrder: [],
      visibleStats: Object.fromEntries(
        ['groupes', 'phenologie', 'listesRouges', 'statutsReglementaires',
          'evolutionGroupes', 'observationsAnnuelles', 'bumpFamilles', 'scatterRichesse',
          'networkGalaxie', 'heatmapGroupe', 'sunburstTaxo', 'chordStatuts',
          'parallelCoordFamilles', 'waffleStatuts', 'treemapTaxo', 'richesseAnnuelle',
          'bumpStatutsLR', 'radarComparaison', 'swarmplotEspeces', 'listeEspeces', 'cartePointages']
          .map(k => [k, false])
      ) as any,
    })
  })

  it('deux halfs s\'ajoutent en séquence simple', () => {
    useAppStore.getState().toggleStatVisibility('groupes' as any)      // half #1
    useAppStore.getState().toggleStatVisibility('phenologie' as any)   // half #2
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'phenologie'])
  })

  it('un half seul puis un full puis un second half → le second half reste en fin (ordre de clic)', () => {
    useAppStore.getState().toggleStatVisibility('groupes' as any)          // half #1 (orphelin)
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any) // full
    useAppStore.getState().toggleStatVisibility('phenologie' as any)       // half #2
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'evolutionGroupes', 'phenologie'])
  })

  it('deux halfs (pair) puis un full puis un troisième half → ajouté en fin', () => {
    useAppStore.getState().toggleStatVisibility('groupes' as any)           // half #1
    useAppStore.getState().toggleStatVisibility('phenologie' as any)        // half #2
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any)  // full
    useAppStore.getState().toggleStatVisibility('listesRouges' as any)      // half #3
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'phenologie', 'evolutionGroupes', 'listesRouges'])
  })

  it('trois halfs (3e orphelin) puis un full puis un quatrième half → ajouté en fin, jamais remonté', () => {
    useAppStore.getState().toggleStatVisibility('groupes' as any)           // half #1
    useAppStore.getState().toggleStatVisibility('phenologie' as any)        // half #2
    useAppStore.getState().toggleStatVisibility('listesRouges' as any)      // half #3 orphelin
    useAppStore.getState().toggleStatVisibility('evolutionGroupes' as any)  // full
    useAppStore.getState().toggleStatVisibility('statutsReglementaires' as any) // half #4
    expect(useAppStore.getState().statsOrder).toEqual([
      'groupes', 'phenologie', 'listesRouges', 'evolutionGroupes', 'statutsReglementaires',
    ])
  })
})

describe('setStatsFromURL', () => {
  it('met à jour statsOrder avec les clés valides', () => {
    useAppStore.getState().setStatsFromURL(['groupes', 'evolutionGroupes'])
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'evolutionGroupes'])
  })

  it('met visibleStats à true pour les clés fournies, false pour les autres', () => {
    useAppStore.getState().setStatsFromURL(['groupes', 'evolutionGroupes'])
    const { visibleStats } = useAppStore.getState()
    expect(visibleStats['groupes' as any]).toBe(true)
    expect(visibleStats['evolutionGroupes' as any]).toBe(true)
    expect(visibleStats['phenologie' as any]).toBe(false)
  })

  it('ignore les clés inconnues', () => {
    useAppStore.getState().setStatsFromURL(['groupes', 'cléInconnue', 'evolutionGroupes'])
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'evolutionGroupes'])
  })

  it('avec un tableau vide → statsOrder vide et tout masqué', () => {
    useAppStore.getState().setStatsFromURL([])
    expect(useAppStore.getState().statsOrder).toEqual([])
    const { visibleStats } = useAppStore.getState()
    Object.values(visibleStats).forEach(v => expect(v).toBe(false))
  })

  it('filtre les clés désactivées en admin via adminEnabledStats', () => {
    useAppStore.setState({ adminEnabledStats: ['groupes', 'phenologie'] })
    useAppStore.getState().setStatsFromURL(['groupes', 'evolutionGroupes', 'phenologie'])
    // 'evolutionGroupes' n'est pas dans adminEnabledStats → ignorée
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'phenologie'])
    useAppStore.setState({ adminEnabledStats: null }) // Reset
  })

  it('adminEnabledStats null → aucun filtrage admin (non initialisé)', () => {
    useAppStore.setState({ adminEnabledStats: null })
    useAppStore.getState().setStatsFromURL(['groupes', 'evolutionGroupes'])
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'evolutionGroupes'])
  })

  it('adminEnabledStats [] → tout bloqué (admin a tout désactivé)', () => {
    useAppStore.setState({ adminEnabledStats: [] })
    useAppStore.getState().setStatsFromURL(['groupes', 'evolutionGroupes'])
    expect(useAppStore.getState().statsOrder).toEqual([])
  })
})

describe('initFromAdminConfig', () => {
  beforeEach(() => {
    // Réinitialiser aux valeurs STATS_REGISTRY + invalider la signature pour
    // que chaque test reparte d'un état propre (sinon le garde anti-stale skip
    // les init dont la signature serait identique à un test précédent).
    useAppStore.setState({
      adminEnabledStats: null,
      adminConfigSignature: null,
      visibleStats: Object.fromEntries(
        ['groupes', 'phenologie', 'listesRouges', 'statutsReglementaires',
          'evolutionGroupes', 'observationsAnnuelles', 'bumpFamilles', 'scatterRichesse',
          'networkGalaxie', 'heatmapGroupe', 'sunburstTaxo', 'chordStatuts',
          'parallelCoordFamilles', 'waffleStatuts', 'treemapTaxo', 'richesseAnnuelle',
          'bumpStatutsLR', 'radarComparaison', 'swarmplotEspeces', 'listeEspeces', 'cartePointages']
          .map(k => [k, false])
      ) as any,
      statsOrder: [],
    })
  })

  it('config vide → fallback : ne modifie pas le store (adminEnabledStats reste null)', () => {
    const before = useAppStore.getState().statsOrder
    useAppStore.getState().initFromAdminConfig([], [])
    expect(useAppStore.getState().statsOrder).toEqual(before)
    expect(useAppStore.getState().adminEnabledStats).toBeNull()
  })

  it('config pleine → visibleStats et statsOrder dérivés de la config', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
      { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: false },
      { key: 'listesRouges', label: 'Listes rouges', enabled: true, visible_by_default: true },
    ]
    useAppStore.getState().initFromAdminConfig(statsConfig, [])
    const { visibleStats, statsOrder, adminEnabledStats } = useAppStore.getState()
    expect(visibleStats['groupes' as any]).toBe(true)
    expect(visibleStats['phenologie' as any]).toBe(false)
    expect(visibleStats['listesRouges' as any]).toBe(true)
    // statsOrder = visible_by_default dans l’ordre du tableau (sans layout, AC2 bis), puis les défauts du registre absents
    expect(statsOrder[0]).toBe('groupes')
    expect(statsOrder[1]).toBe('listesRouges')
    // Explicitly enabled stats in adminEnabledStats + new registry stats not yet in config
    expect(adminEnabledStats).toContain('groupes')
    expect(adminEnabledStats).toContain('phenologie')
    expect(adminEnabledStats).toContain('listesRouges')
  })

  it('stat disabled → absente de visibleStats (mise à false) et de adminEnabledStats', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
      { key: 'phenologie', label: 'Phénologie', enabled: false, visible_by_default: true },
    ]
    useAppStore.getState().initFromAdminConfig(statsConfig, [])
    const { visibleStats, adminEnabledStats } = useAppStore.getState()
    expect(visibleStats['groupes' as any]).toBe(true)
    expect(visibleStats['phenologie' as any]).toBe(false)
    // Explicitly disabled stat not in adminEnabledStats
    expect(adminEnabledStats).toContain('groupes')
    expect(adminEnabledStats).not.toContain('phenologie')
  })

  it('positionne adminFeaturesConfig quand fourni', () => {
    const featuresConfig = { share: false, download: true, comparison: false }
    useAppStore.getState().initFromAdminConfig([], [], featuresConfig)
    expect(useAppStore.getState().adminFeaturesConfig).toEqual(featuresConfig)
  })

  it('positionne adminFiltersConfig quand fourni', () => {
    const filtersConfig = [
      { key: 'regne', label: 'Règne', enabled: true, order: 0 },
      { key: 'annees', label: 'Années', enabled: false, order: 1 },
    ]
    useAppStore.getState().initFromAdminConfig([], [], undefined, filtersConfig)
    expect(useAppStore.getState().adminFiltersConfig).toEqual(filtersConfig)
  })

  it('positionne adminBasemapsConfig quand fourni', () => {
    const basemapsConfig = {
      predefined: ['ign'],
      custom: [],
      api_keys: {},
      default: 'ign',
    }
    useAppStore.getState().initFromAdminConfig([], [], undefined, undefined, basemapsConfig)
    expect(useAppStore.getState().adminBasemapsConfig).toEqual(basemapsConfig)
  })

  it('ne modifie pas adminFeaturesConfig si le paramètre est undefined', () => {
    useAppStore.setState({ adminFeaturesConfig: { share: true, download: true, comparison: true } })
    useAppStore.getState().initFromAdminConfig([], [])
    // undefined → ne touche pas le champ existant
    expect(useAppStore.getState().adminFeaturesConfig).toEqual({ share: true, download: true, comparison: true })
  })

  it('adminStatsOverrides peuplé si icone ou titre_alt présents', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true, icone: 'Waves', titre_alt: 'Biodiversité aquatique' },
      { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: false },
    ]
    useAppStore.getState().initFromAdminConfig(statsConfig, [])
    const overrides = useAppStore.getState().adminStatsOverrides
    expect(overrides).not.toBeNull()
    expect(overrides?.get('groupes')).toEqual({ icone: 'Waves', titre_alt: 'Biodiversité aquatique' })
    expect(overrides?.has('phenologie')).toBe(false)
  })

  it('adminStatsOverrides reste null si statsConfig est vide', () => {
    useAppStore.getState().initFromAdminConfig([], [])
    expect(useAppStore.getState().adminStatsOverrides).toBeNull()
  })

  it('adminStatsOverrides est null si aucun item n\'a icone ni titre_alt', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
      { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: false },
    ]
    useAppStore.getState().initFromAdminConfig(statsConfig, [])
    expect(useAppStore.getState().adminStatsOverrides).toBeNull()
  })

  // Bug 4-5-4 : garde anti-stale sur navigation territoire ↔ comparaison
  it('garde signature : 2e appel avec config identique préserve les filtres utilisateur', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
    ]
    const featuresConfig = { share: true, download: true, comparison: true, default_year_start: 2000 } as any

    // 1er appel : init normale (anneeDebut posé à 2000 par la config)
    useAppStore.getState().initFromAdminConfig(statsConfig, [], featuresConfig)
    expect(useAppStore.getState().filters.anneeDebut).toBe(2000)

    // L'utilisateur modifie un filtre
    useAppStore.getState().setFilter('anneeDebut', 2010)
    expect(useAppStore.getState().filters.anneeDebut).toBe(2010)

    // 2e appel avec EXACTEMENT la même config (transition territoire ↔ comparaison)
    useAppStore.getState().initFromAdminConfig(statsConfig, [], featuresConfig)

    // Le filtre utilisateur doit être préservé (pas reset à 2000)
    expect(useAppStore.getState().filters.anneeDebut).toBe(2010)
  })

  it('garde signature : 2e appel avec config différente ré-applique la config', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
    ]
    const featuresA = { share: true, download: true, comparison: true, default_year_start: 2000 } as any
    const featuresB = { share: true, download: true, comparison: true, default_year_start: 2015 } as any

    useAppStore.getState().initFromAdminConfig(statsConfig, [], featuresA)
    expect(useAppStore.getState().filters.anneeDebut).toBe(2000)

    // Changement de config → la signature change → re-init
    useAppStore.getState().initFromAdminConfig(statsConfig, [], featuresB)
    expect(useAppStore.getState().filters.anneeDebut).toBe(2015)
  })

  // Story 14-5 — même piège que 14-4 (beta), dans l'autre sens : la garde anti-stale doit
  // « voir » `share_config`, sinon un changement de composition SEUL produirait la même
  // signature et l'early return avalerait l'init. Léa réordonnerait ses onglets pour rien.
  it('garde signature : un changement de share_config SEUL est bien pris en compte', () => {
    const compo = (tabs: string[]) => ({
      territoire: { tabs, options: { partager: ['qrcode'] } },
      fiche: { tabs: ['partager'], options: { partager: [] } },
    }) as any

    useAppStore.getState().initFromAdminConfig([], [], undefined, undefined, undefined, undefined, undefined, undefined, undefined, compo(['partager']))
    expect(useAppStore.getState().adminShareConfig?.territoire.tabs).toEqual(['partager'])

    // SEULE `share_config` change — tout le reste est identique au 1er appel.
    useAppStore.getState().initFromAdminConfig([], [], undefined, undefined, undefined, undefined, undefined, undefined, undefined, compo(['donnees', 'partager']))
    expect(useAppStore.getState().adminShareConfig?.territoire.tabs).toEqual(['donnees', 'partager'])
  })

  it('initPublicConfig hydrate share_config (l\'oublier serait un échec MUET sur /territoires)', () => {
    const compo = {
      territoire: { tabs: ['partager'], options: { partager: ['qrcode'] } },
      fiche: { tabs: ['partager'], options: { partager: [] } },
    } as any

    useAppStore.getState().initPublicConfig({} as any, {} as any, undefined, undefined, undefined, undefined, compo)

    expect(useAppStore.getState().adminShareConfig).toEqual(compo)
  })

  it('garde signature : initPublicConfig invalide la signature', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
    ]
    const featuresConfig = { share: true, download: true, comparison: true, default_year_start: 2000 } as any

    useAppStore.getState().initFromAdminConfig(statsConfig, [], featuresConfig)
    expect(useAppStore.getState().adminConfigSignature).not.toBeNull()

    useAppStore.getState().initPublicConfig({ predefined: [], custom: [], api_keys: {} } as any, featuresConfig)
    expect(useAppStore.getState().adminConfigSignature).toBeNull()

    // Re-init après visite home → ré-applique car signature null
    useAppStore.setState({ filters: { ...useAppStore.getState().filters, anneeDebut: 9999 } })
    useAppStore.getState().initFromAdminConfig(statsConfig, [], featuresConfig)
    expect(useAppStore.getState().filters.anneeDebut).toBe(2000)
  })
})

describe('initPublicConfig', () => {
  it('positionne adminBasemapsConfig et adminFeaturesConfig', () => {
    const basemapsConfig = {
      predefined: ['basic-v2'],
      custom: [],
      api_keys: { 'basic-v2': 'testkey' },
      default: 'basic-v2',
    }
    const featuresConfig = { share: true, download: false, comparison: true }
    useAppStore.getState().initPublicConfig(basemapsConfig, featuresConfig)
    expect(useAppStore.getState().adminBasemapsConfig).toEqual(basemapsConfig)
    expect(useAppStore.getState().adminFeaturesConfig).toEqual(featuresConfig)
  })
})

describe('resetAdminFiltersConfig', () => {
  it('remet adminFiltersConfig à null', () => {
    useAppStore.setState({
      adminFiltersConfig: [{ key: 'regne', label: 'Règne', enabled: true, order: 0 }],
    })
    useAppStore.getState().resetAdminFiltersConfig()
    expect(useAppStore.getState().adminFiltersConfig).toBeNull()
  })

  // Régression code review 7-22 : sans invalidation de la signature, un cleanup
  // d'unmount (territoire → comparaison) suivi d'un re-mount avec mêmes props
  // skipperait via early return et laisserait adminFiltersConfig à null.
  it('invalide adminConfigSignature pour autoriser la re-init au remount', () => {
    const statsConfig = [
      { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
    ]
    const filtersConfig = [{ key: 'regne', label: 'Règne', enabled: true, order: 0 }]

    // 1er mount : init pose adminFiltersConfig + adminConfigSignature
    useAppStore.getState().initFromAdminConfig(statsConfig, [], undefined, filtersConfig)
    expect(useAppStore.getState().adminFiltersConfig).toEqual(filtersConfig)
    const sig1 = useAppStore.getState().adminConfigSignature
    expect(sig1).not.toBeNull()

    // Cleanup d'unmount : reset clear filtersConfig ET invalide la signature
    useAppStore.getState().resetAdminFiltersConfig()
    expect(useAppStore.getState().adminFiltersConfig).toBeNull()
    expect(useAppStore.getState().adminConfigSignature).toBeNull()

    // Remount avec EXACTEMENT les mêmes props : la re-init doit s'appliquer
    // (et non skipper via early return) → adminFiltersConfig est restauré
    useAppStore.getState().initFromAdminConfig(statsConfig, [], undefined, filtersConfig)
    expect(useAppStore.getState().adminFiltersConfig).toEqual(filtersConfig)
  })
})

// --- notificationSlice ---

describe('notificationSlice', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useAppStore.setState({ notifications: [] })
  })

  afterEach(() => {
    vi.runAllTimers()
    vi.useRealTimers()
  })

  it('notify() génère un id au format UUID v4 (ou fallback non-UUID en contexte non-secure)', () => {
    useAppStore.getState().notify({ type: 'info', message: 'test' })
    const [notif] = useAppStore.getState().notifications
    // Accepte UUID v4 OU fallback (n-<timestamp>-<random>) pour HTTP non-localhost
    expect(notif.id).toMatch(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|n-\d+-[a-z0-9]+)$/)
  })

  it('notify() ×2 → IDs distincts (pas de collision module-level)', () => {
    useAppStore.getState().notify({ type: 'info', message: 'a' })
    useAppStore.getState().notify({ type: 'info', message: 'b' })
    const [n1, n2] = useAppStore.getState().notifications
    expect(n1.id).not.toBe(n2.id)
  })

  it('notify() puis dismissNotification() → clearTimeout appelé (timer annulé, pas juste filtré)', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    useAppStore.getState().notify({ type: 'success', message: 'ok', duration: 1000 })
    const id = useAppStore.getState().notifications[0].id

    const callsBefore = clearSpy.mock.calls.length
    useAppStore.getState().dismissNotification(id)
    // clearTimeout doit avoir été invoqué exactement une fois sur ce dismiss
    expect(clearSpy.mock.calls.length).toBeGreaterThan(callsBefore)
    expect(useAppStore.getState().notifications).toHaveLength(0)

    // Espionner setState pour prouver qu'aucun update ne vient du timer après dismiss
    const setStateSpy = vi.spyOn(useAppStore, 'setState')
    vi.runAllTimers()
    expect(setStateSpy).not.toHaveBeenCalled()
    expect(useAppStore.getState().notifications).toHaveLength(0)

    clearSpy.mockRestore()
    setStateSpy.mockRestore()
  })

  it('notify({ duration: 100 }) → auto-retirée après expiration', () => {
    useAppStore.getState().notify({ type: 'warning', message: 'expire', duration: 100 })
    expect(useAppStore.getState().notifications).toHaveLength(1)

    vi.advanceTimersByTime(100)
    expect(useAppStore.getState().notifications).toHaveLength(0)
  })
})

describe('setChoroplethEnabled — reset du filtre 1D au disable (backlog-choropleth-b, ex-7.12)', () => {
  it('disable → vide le filtre taxo unique (choroplethFiltre)', () => {
    const s = useAppStore.getState()
    // Préparer un état "choroplèthe avec filtre actif"
    s.setChoroplethEnabled(true)
    s.setChoroplethFiltre({ kind: 'espece', rang: 'espece', id: 4587, label: 'Turdus merula' })

    expect(useAppStore.getState().choroplethFiltre?.label).toBe('Turdus merula')

    // Disable doit reset le filtre
    useAppStore.getState().setChoroplethEnabled(false)
    const after = useAppStore.getState()
    expect(after.choroplethEnabled).toBe(false)
    expect(after.choroplethFiltre).toBeNull()
  })

  it('enable → ne touche pas au filtre existant', () => {
    const s = useAppStore.getState()
    s.setChoroplethFiltre({ kind: 'supra', rang: 'groupe', id: 'Mammifères', label: 'Mammifères' })

    s.setChoroplethEnabled(true)
    const after = useAppStore.getState()
    expect(after.choroplethEnabled).toBe(true)
    expect(after.choroplethFiltre?.id).toBe('Mammifères')
  })
})

describe('retryChoroplethLoad — bouton « Réessayer » de la légende (backlog-choropleth-g1, AC3)', () => {
  it('⭐ chaque appel avance le jeton — deux réessais font DEUX fetch', () => {
    // Un drapeau booléen qu'il faudrait rabaisser laisserait le second clic sans effet :
    // un bouton qui ne marche qu'une fois sur deux, dans l'écran où le visiteur est déjà
    // en train de douter que l'application fonctionne.
    const avant = useAppStore.getState().choroplethReloadToken
    useAppStore.getState().retryChoroplethLoad()
    useAppStore.getState().retryChoroplethLoad()
    expect(useAppStore.getState().choroplethReloadToken).toBe(avant + 2)
  })

  it('ne touche à RIEN d’autre — ni erreur, ni filtre, ni activation', () => {
    // En particulier pas à `choroplethError` : l'effet de fetch le reset lui-même, et
    // l'effacer d'avance ferait clignoter la légende vers 'loading' avant que le fetch
    // ne parte. Et surtout pas à `choroplethEnabled` — la manœuvre « désactivez puis
    // réactivez » que ce bouton remplace effaçait le filtre du visiteur au passage.
    const s = useAppStore.getState()
    s.setChoroplethEnabled(true)
    s.setChoroplethFiltre({ kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' })
    s.setChoroplethError('Impossible de charger les données du choroplèthe.')

    useAppStore.getState().retryChoroplethLoad()

    const apres = useAppStore.getState()
    expect(apres.choroplethError).toBe('Impossible de charger les données du choroplèthe.')
    expect(apres.choroplethFiltre?.id).toBe('Oiseaux')
    expect(apres.choroplethEnabled).toBe(true)
  })
})

describe('choroplethAllowedRanks — policy tenant (D1/D2)', () => {
  it('défaut = toutes les dimensions ; setter remplace', () => {
    expect(useAppStore.getState().choroplethAllowedRanks).toEqual(
      ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
    )
    useAppStore.getState().setChoroplethAllowedRanks(['groupe', 'ordre'])
    expect(useAppStore.getState().choroplethAllowedRanks).toEqual(['groupe', 'ordre'])
  })
})

describe('choroplethOpacity — opacité réglable du choroplèthe (backlog-choropleth-c)', () => {
  it('AC3 — défaut = 1 (100 %, = valeur historique en dur dans Map.tsx : rendu inchangé)', () => {
    expect(useAppStore.getState().choroplethOpacity).toBe(1)
  })

  it('le setter met à jour la valeur', () => {
    useAppStore.getState().setChoroplethOpacity(0.7)
    expect(useAppStore.getState().choroplethOpacity).toBe(0.7)
  })

  it('AC6 — désactiver le choroplèthe ne touche PAS choroplethOpacity (réglage d\'affichage, pas de filtre)', () => {
    const s = useAppStore.getState()
    s.setChoroplethEnabled(true)
    s.setChoroplethOpacity(0.6)
    expect(useAppStore.getState().choroplethOpacity).toBe(0.6)

    // Le disable vide le filtre taxo (AC6 de la story B) mais l'opacité survit.
    useAppStore.getState().setChoroplethEnabled(false)
    const after = useAppStore.getState()
    expect(after.choroplethEnabled).toBe(false)
    expect(after.choroplethFiltre).toBeNull()
    expect(after.choroplethOpacity).toBe(0.6)
  })
})

/**
 * backlog-carte-credits-1 (AC2) : une clé de fond retirée du catalogue, encore stockée en base,
 * se résout à la lecture vers le premier fond disponible du tenant, ou Positron à défaut.
 * ⚠️ Des clés admin MapTiler : sans clé, un fond MapTiler n'est pas servable (backlog-fonds-libres-4).
 */
describe('clé de fond retirée : résolue à la lecture du store', () => {
  const stockee = {
    predefined: ['basic-v2', 'satellite', 'carto-light'],
    dark_basemaps: ['satellite'],
    custom: [],
    api_keys: { 'basic-v2': 'cle-admin', satellite: 'cle-admin' },
    labels: {},
    default: 'carto-light',
  }

  beforeEach(() => {
    useAppStore.setState({ adminConfigSignature: null, mapStyle: 'basic-v2', adminBasemapsConfig: null })
  })

  it('initPublicConfig : `mapStyle` et `adminBasemapsConfig` ne portent plus `carto-light`', () => {
    useAppStore.getState().initPublicConfig(stockee as any, undefined as any, undefined as any)
    const s = useAppStore.getState()
    expect(s.mapStyle).toBe('basic-v2')
    expect(s.adminBasemapsConfig?.default).toBe('basic-v2')
    expect(s.adminBasemapsConfig?.predefined).toEqual(['basic-v2', 'satellite'])
  })

  it('initFromAdminConfig : même résolution', () => {
    useAppStore.getState().initFromAdminConfig([], [], undefined, undefined, { ...stockee, predefined: ['satellite'] } as any)
    const s = useAppStore.getState()
    expect(s.mapStyle).toBe('satellite')
    expect(s.adminBasemapsConfig?.default).toBe('satellite')
  })
})

// ─── Story backlog-sommaire-9 : l'ordre initial vient du monde `territoire` de `layout_config` ───

describe('initFromAdminConfig, le layout territoire (backlog-sommaire-9)', () => {
  /** Les paramètres 3 à 10, absents : seul le layout varie d'un appel à l'autre. */
  const SANS = [undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined] as const
  const init = (statsConfig: any[], layout?: LayoutMondePublic<'territoire'>) =>
    useAppStore.getState().initFromAdminConfig(statsConfig, [], ...SANS, layout)
  const resolu = (stored: unknown, statsConfig: unknown = []): LayoutMondePublic<'territoire'> => {
    const { blocs, presentation, origine } = resolveLayoutConfig('territoire', stored, { stats_config: statsConfig, visu_config: undefined })
    return { blocs, presentation, origine }
  }
  const regle = (blocs: unknown[]) => ({ version: 1, mondes: { territoire: { blocs } } })
  const section = (id: string, titre: string, cles: string[]) => ({ type: 'section', id, titre, blocs: cles.map(cle => ({ type: 'stat', cle })) })
  const stat = (cle: string) => ({ type: 'stat', cle })
  const STATS = [
    { key: 'groupes', label: 'Groupes', enabled: true, visible_by_default: true },
    { key: 'phenologie', label: 'Phénologie', enabled: true, visible_by_default: true },
    { key: 'listesRouges', label: 'Listes rouges', enabled: true, visible_by_default: true },
    { key: 'kpiCards', label: 'Indicateurs clés', enabled: true, visible_by_default: true },
  ]
  /** Les clés du registre que `STATS` ne nomme pas, visibles par défaut, dans l'ordre du registre. */
  const RESTE = STATS_REGISTRY.filter(s => !STATS.some(c => c.key === s.key) && s.defaultVisible).map(s => s.key)
  const AVANT = ['sentinelle'] as any

  beforeEach(() => {
    useAppStore.setState({ adminConfigSignature: null, adminEnabledStats: null, adminLayoutTerritoire: null, statsOrder: AVANT })
  })

  it('AC1 bis, le monde reçu est gardé PAR RÉFÉRENCE, `null` sans layout', () => {
    const layout = resolu({}, STATS)
    init(STATS, layout)
    expect(useAppStore.getState().adminLayoutTerritoire).toBe(layout)
    init(STATS)
    expect(useAppStore.getState().adminLayoutTerritoire).toBeNull()
  })

  it('AC1 bis, posé aussi sur `stats_config` vide (avant le retour anticipé)', () => {
    const layout = resolu({})
    init([], layout)
    expect(useAppStore.getState().adminLayoutTerritoire).toBe(layout)
  })

  it('AC1 bis, `resetAdminFiltersConfig` ne le remet pas à `null`', () => {
    const layout = resolu({}, STATS)
    init(STATS, layout)
    useAppStore.getState().resetAdminFiltersConfig()
    expect(useAppStore.getState().adminLayoutTerritoire).toBe(layout)
  })

  it('AC2, un layout qui change SEUL réinitialise `statsOrder`', () => {
    init(STATS, resolu(regle([stat('groupes'), stat('phenologie')]), STATS))
    useAppStore.setState({ statsOrder: AVANT })
    init(STATS, resolu(regle([stat('phenologie'), stat('groupes')]), STATS))
    expect(useAppStore.getState().statsOrder.slice(0, 2)).toEqual(['phenologie', 'groupes'])
  })

  it('AC2, deux appels identiques en tout ne touchent pas `statsOrder`', () => {
    init(STATS, resolu(regle([stat('groupes')]), STATS))
    useAppStore.setState({ statsOrder: AVANT })
    init(STATS, resolu(regle([stat('groupes')]), STATS))
    expect(useAppStore.getState().statsOrder).toBe(AVANT)
  })

  it('AC2 bis, sans layout : l’ordre du TABLEAU `stats_config`, aucun `order` lu', () => {
    const avecOrder = [
      { ...STATS[0], order: 3 },
      { ...STATS[1], order: 2 },
      { ...STATS[2], order: 1 },
      { ...STATS[3], order: 0 },
    ]
    init(avecOrder)
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'phenologie', 'listesRouges', 'kpiCards', ...RESTE])
    expect(useAppStore.getState().adminLayoutTerritoire).toBeNull()
  })

  it('AC3 et AC5, deux sections et une stat de racine : l’ordre aplati ; le registre absent du layout en fin de racine', () => {
    const layout = resolu(regle([
      section('sec-aaaaaaaa', 'Chiffres', ['kpiCards', 'listesRouges']),
      stat('phenologie'),
      section('sec-bbbbbbbb', 'Taxonomie', ['groupes']),
    ]), STATS)
    expect(layout.origine).toBe('reglee')
    init(STATS, layout)
    expect(useAppStore.getState().statsOrder).toEqual(['kpiCards', 'listesRouges', 'phenologie', 'groupes', ...RESTE])
  })

  it('AC3, une stat désactivée ou masquée par défaut reste hors de `statsOrder`, à n’importe quelle place du layout', () => {
    const statsConfig = [STATS[0], { ...STATS[1], enabled: false }, { ...STATS[2], visible_by_default: false }, STATS[3]]
    init(statsConfig, resolu(regle([stat('listesRouges'), stat('phenologie'), stat('kpiCards'), stat('groupes')]), statsConfig))
    expect(useAppStore.getState().statsOrder).toEqual(['kpiCards', 'groupes', ...RESTE])
  })

  it('AC5, `stats_config` vide et layout réglé : l’ordre du layout s’applique', () => {
    init([], resolu(regle([stat('listesRouges'), stat('groupes')])))
    const visibles = STATS_REGISTRY.filter(s => s.defaultVisible).map(s => s.key)
    expect(useAppStore.getState().statsOrder).toEqual(['listesRouges', 'groupes', ...visibles.filter(k => k !== 'listesRouges' && k !== 'groupes')])
  })

  it('AC5, `stats_config` vide et layout dérivé : retour anticipé, `statsOrder` laissé tel quel', () => {
    init([], resolu({}))
    expect(useAppStore.getState().statsOrder).toBe(AVANT)
  })

  const ILLISIBLES: [string, unknown][] = [
    ['version inconnue', { version: 2, mondes: { territoire: { blocs: [stat('listesRouges'), stat('groupes')] } } }],
    ['bloc inconnu', regle([stat('listesRouges'), { type: 'carrousel' }, stat('groupes')])],
    ['clé inconnue', regle([{ type: 'stat', cle: 'listesRouges', largeur: 2 }, stat('groupes')])],
  ]

  it.each(ILLISIBLES)('AC5, illisible (%s), `stats_config` vide : retour anticipé conservé', (_nom, stored) => {
    const layout = resolu(stored)
    expect(layout.origine).toBe('illisible')
    init([], layout)
    expect(useAppStore.getState().statsOrder).toBe(AVANT)
  })

  it.each(ILLISIBLES)('AC5, illisible (%s), `stats_config` non vide : l’ordre lu au mieux par le résolveur', (_nom, stored) => {
    const layout = resolu(stored, STATS)
    expect(layout.origine).toBe('illisible')
    init(STATS, layout)
    const attendu = aplatirMonde(layout).filter(k => STATS.some(s => s.key === k) || RESTE.includes(k))
    expect(useAppStore.getState().statsOrder).toEqual(attendu)
  })

  it('AC5, illisible : la version inconnue retombe sur la dérivation, le bloc et la clé inconnus gardent l’ordre lu', () => {
    const ordreDe = (stored: unknown) => aplatirMonde(resolu(stored, STATS)).slice(0, 2)
    expect(ordreDe(ILLISIBLES[0][1])).toEqual(['groupes', 'phenologie'])
    expect(ordreDe(ILLISIBLES[1][1])).toEqual(['listesRouges', 'groupes'])
    expect(ordreDe(ILLISIBLES[2][1])).toEqual(['listesRouges', 'groupes'])
  })
})
