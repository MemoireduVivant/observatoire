// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` : **intégration page**. Un filtre posé sur l'accueil (hors
 * lignée) arrive dans la source des représentations (AC1), le mode suit le réglage du tenant (AC2,
 * AC4), le compteur dit ce qui est masqué (AC3), et **les bornes de zoom ne bougent pas** (AC5).
 * Harnais de `surcouche.page.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { HierarchySource, RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useAppStore } from '@/store/useAppStore'
import { useMaxZoom, useMinZoom } from '@/components/dashboards/representations/ZoomBoundsContext'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: 101, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2 } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae', cd_ref_classe: 102,
  } as EspeceCatalogue,
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
/** Faux panneau : choisit une classe comme le ferait le champ de rang, puis prévient la page. */
vi.mock('@/components/especes/FiltresOverlay', () => ({
  default: ({ onRangChoisi }: { onRangChoisi?: () => void }) => (
    <button
      type="button"
      onClick={() => {
        useAppStore.getState().applyFilterEvent({ filterKey: 'selectedClasse', value: 'Aves', source: 'test' })
        onRangChoisi?.()
      }}
    >
      panneau:Aves
    </button>
  ),
}))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({ default: () => <div data-testid="zone5" /> }))
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({ default: () => <div data-testid="tree" /> }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))
vi.mock('@/hooks/useCatalogueEspeces', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useCatalogueEspeces')>('@/hooks/useCatalogueEspeces')
  return {
    ...actual,
    useCatalogueEspeces: () => ({
      catalogue: FIXTURE,
      loading: false,
      error: null,
      facet: (f: Parameters<typeof actual.facetCatalogue>[1]) => actual.facetCatalogue(FIXTURE, f),
    }),
  }
})

/** Dernière source vue par la sonde, et bornes de zoom lues SOUS le provider réel. */
const vu: { source: HierarchySource | null; bornes: [number, number][]; racineVue: SupraCoord | null } = {
  source: null,
  bornes: [],
  racineVue: null,
}
const AVES: SupraCoord = { kind: 'supra', rang: 'classe', lbNom: 'Aves' }
function Sonde({ source, onFilterNode }: RepresentationProps) {
  const max = useMaxZoom('icicle')
  const min = useMinZoom()
  vu.racineVue = useTreeViewSignals().racineVue
  vu.source = source
  vu.bornes.push([max, min])
  return (
    <button type="button" onClick={() => onFilterNode(AVES)}>
      clic:Aves
    </button>
  )
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: Sonde }))

import EspecesPageClient from '../EspecesPageClient'

const MAX_ZOOMS = Object.freeze({ icicle: 12 })
function arriver(filtrage?: string) {
  return render(
    <EspecesPageClient
      seoConfigEspece={{ title: 'Observatoire', subtitle: 'Espèces' }}
      reprInitial="icicle"
      reprConfig={{ available: ['icicle', 'table'], default: 'icicle' }}
      arbreFilterKeys={['classe', 'group2_inpn']}
      maxZooms={MAX_ZOOMS}
      minZoom={0.5}
      filtrage={filtrage}
    />
  )
}
const poserGroupe = (g: string | null) => act(() => useAppStore.getState().setFilter('selectedGroup2', g))

beforeEach(() => {
  vu.source = null
  vu.bornes = []
  vu.racineVue = null
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  window.history.replaceState({ __NA: true }, '', '/especes')
})

describe('AC1 : la sélection entre dans la source des représentations', () => {
  it('sans filtre, la source ne porte aucun filtrage (statu quo)', () => {
    arriver()
    expect(vu.source?.filtrage).toBeUndefined()
  })

  it('⭐ un filtre hors lignée (groupe) pose la sélection, le catalogue reste complet', () => {
    arriver()
    poserGroupe('Insectes')
    expect(vu.source?.filtrage?.selection).toEqual(new Set(['3']))
    expect(vu.source?.observedCdRefs.size).toBe(3)
    poserGroupe(null)
    expect(vu.source?.filtrage).toBeUndefined()
  })

  it('⭐ un clic dans l’arbre (lignée) ne filtre PAS l’arbre : il ne s’éteint pas lui-même', () => {
    arriver()
    fireEvent.click(screen.getAllByText('clic:Aves')[0])
    expect(useAppStore.getState().filters.selectedClasse).toBe('Aves')
    expect(vu.source?.filtrage).toBeUndefined()
  })
})

describe('AC2, AC4 : le mode suit le réglage du tenant', () => {
  it.each([
    [undefined, 'griser'], // auto : 5 nœuds actifs sur 9, au-dessus du seuil
    ['griser', 'griser'],
    ['retirer', 'retirer'],
    ['masquer', 'griser'], // hors liste ⇒ automatique
  ])('filtrage %s ⇒ mode %s', (reglage, attendu) => {
    arriver(reglage)
    poserGroupe('Insectes')
    expect(vu.source?.filtrage?.mode).toBe(attendu)
  })
})

describe('AC3 (amendé au gate du 2026-10-02) : la pastille dit les espèces retenues', () => {
  it('⭐ mode retirer : « Arbre réduit à 1 espèce retenue (sur 3) »', () => {
    arriver('retirer')
    expect(screen.queryByTestId('arbre-reduit')).toBeNull()
    poserGroupe('Insectes')
    expect(screen.getAllByTestId('arbre-reduit')[0]).toHaveTextContent('Arbre réduit à 1 espèce retenue (sur 3)')
    // Les deux sites (bureau et gabarits étroits) la portent.
    expect(screen.getAllByTestId('arbre-reduit')).toHaveLength(2)
  })

  it('mode griser : pas de pastille (rien n’est retiré, tout reste dessiné)', () => {
    arriver('griser')
    poserGroupe('Insectes')
    expect(screen.queryByTestId('arbre-reduit')).toBeNull()
  })
})

describe('AC5 : poser ou retirer un filtre ne change ni le plancher ni le plafond de zoom', () => {
  it.each([[undefined], ['griser'], ['retirer']])('⭐ filtrage %s : bornes identiques avant, pendant, après', (reglage) => {
    arriver(reglage)
    const avant = vu.bornes.at(-1)
    expect(avant).toEqual([12, 0.5])
    poserGroupe('Insectes')
    // Le filtre est bien arrivé jusqu'à la représentation : sans cela, l'égalité serait gratuite.
    expect(vu.source?.filtrage).toBeDefined()
    expect(vu.bornes.at(-1)).toEqual(avant)
    poserGroupe(null)
    expect(vu.source?.filtrage).toBeUndefined()
    expect(vu.bornes.at(-1)).toEqual(avant)
    // Aucun rendu intermédiaire n'a vu d'autres bornes.
    expect(new Set(vu.bornes.map((b) => b.join('|')))).toEqual(new Set(['12|0.5']))
  })
})

describe('AC6 : un clic sur un nœud éteint ne fait rien', () => {
  it('⭐ mode griser, Insectes retenus : cliquer Aves (éteint) ne pose aucun filtre', () => {
    arriver('griser')
    poserGroupe('Insectes')
    fireEvent.click(screen.getAllByText('clic:Aves')[0])
    expect(useAppStore.getState().filters.selectedClasse ?? null).toBeNull()
    expect(useAppStore.getState().activeNode).toBeNull()
  })

  it('un nœud actif reste cliquable comme aujourd’hui', () => {
    arriver('griser')
    poserGroupe('Oiseaux')
    fireEvent.click(screen.getAllByText('clic:Aves')[0])
    expect(useAppStore.getState().filters.selectedClasse).toBe('Aves')
  })
})

describe('gate du 2026-10-02 : choisir un rang dans le panneau zoome l’arbre dessus', () => {
  it('⭐ Classe = Oiseaux depuis le panneau : la vue s’ouvre sur Aves', () => {
    arriver()
    expect(vu.racineVue).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'panneau:Aves' }))
    expect(useAppStore.getState().filters.selectedClasse).toBe('Aves')
    expect(vu.racineVue).toEqual({ kind: 'supra', rang: 'classe', lbNom: 'Aves' })
  })

  it('le simple clic dans l’arbre, lui, ne bouge pas la vue (décision du 2026-09-24)', () => {
    arriver()
    fireEvent.click(screen.getAllByText('clic:Aves')[0])
    expect(useAppStore.getState().filters.selectedClasse).toBe('Aves')
    expect(vu.racineVue).toBeNull()
  })
})
