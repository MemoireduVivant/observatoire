// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-1`. **Intégration page** : un seul état de
 * sélection (le filtre), une racine de vue de présentation qui en DÉRIVE (D1).
 *
 * Les représentations visuelles sont remplacées par une SONDE qui lit le canal
 * `TreeViewSignalsContext` exactement comme l'Empilement et le Rayonnement : elle affiche la racine
 * reçue et expose les deux gestes (simple clic = `onFilterNode`, double clic = `onZoomNode`). Leur
 * rendu propre est couvert par `representations/__tests__/vueDeriveeDuFiltre.test.tsx` ; ce qui est
 * prouvé ICI est ce que la page fait des gestes.
 *
 * ⚠️ Rien de tout cela n'est couvrable en E2E (serveur Playwright sans base, arbre vide).
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { useAppStore } from '@/store/useAppStore'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, ordre: 'Accipitriformes', famille: 'Accipitridae' } as EspeceCatalogue,
  { ...base, cd_ref: 3, cd_ref_sp: 3, phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae' } as EspeceCatalogue,
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/FiltresOverlay', () => ({
  default: ({ count, onClearAll }: { count: number; onClearAll?: () => void }) => (
    <div data-testid="filtres-overlay" data-count={count}>
      <button type="button" onClick={onClearAll}>
        Vider tous les filtres
      </button>
    </div>
  ),
}))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({ default: () => <div data-testid="zone5" /> }))
vi.mock('@/components/especes/PanneauDescription', () => ({ default: () => <div data-testid="panneau-description" /> }))
vi.mock('@/components/dashboards/TreeTaxonomique', () => ({ default: () => <div data-testid="tree" /> }))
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

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const CIBLES: Record<string, SupraCoord> = {
  Aves: c('classe', 'Aves'),
  Insecta: c('classe', 'Insecta'),
  Passeriformes: c('ordre', 'Passeriformes'),
  Turdidae: c('famille', 'Turdidae'),
}

/** Sonde : lit le canal comme l'Empilement et le Rayonnement, et expose leurs deux gestes. */
function sonde(nom: string) {
  return function Sonde({ onFilterNode, activeSelection }: RepresentationProps) {
    const { racineVue, onZoomNode } = useTreeViewSignals()
    return (
      <div data-testid={`sonde-${nom}`} data-racine={racineVue ? `${racineVue.rang}:${racineVue.lbNom}` : ''}>
        {Object.entries(CIBLES).map(([k, coord]) => (
          <React.Fragment key={k}>
            {/* Simple clic : TOGGLE, résolu comme dans les charts. */}
            <button
              type="button"
              onClick={() =>
                onFilterNode(
                  activeSelection?.rang === coord.rang && activeSelection.lbNom === coord.lbNom ? null : coord
                )
              }
            >
              {`clic:${nom}:${k}`}
            </button>
            <button type="button" onClick={() => onZoomNode(coord)}>{`zoom:${nom}:${k}`}</button>
          </React.Fragment>
        ))}
      </div>
    )
  }
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: sonde('icicle') }))
vi.mock('@/components/dashboards/representations/SunburstRepresentation', () => ({ default: sonde('sunburst') }))

import EspecesPageClient from '../EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }
const CONFIG = { available: ['icicle', 'sunburst', 'table'] as const, default: 'icicle' as const }

function monter(repr: 'icicle' | 'sunburst' = 'icicle') {
  const utils = render(
    <EspecesPageClient
      seoConfigEspece={SEO}
      reprInitial={repr}
      reprConfig={{ available: [...CONFIG.available], default: CONFIG.default }}
    />
  )
  return utils
}

/** Première surface (desktop) ; la mobile porte la même valeur, vérifié par `racines()`. */
const racine = (repr = 'icicle') => screen.getAllByTestId(`sonde-${repr}`)[0].getAttribute('data-racine')
const racines = (repr = 'icicle') => screen.getAllByTestId(`sonde-${repr}`).map((el) => el.getAttribute('data-racine'))
const clic = (k: string, repr = 'icicle') => act(() => { fireEvent.click(screen.getAllByText(`clic:${repr}:${k}`)[0]) })
const zoom = (k: string, repr = 'icicle') => act(() => { fireEvent.click(screen.getAllByText(`zoom:${repr}:${k}`)[0]) })
const filtres = () => useAppStore.getState().filters

/** AC14 : jamais un dessin zoomé sous un badge Filtres à 0 (vérifié après CHAQUE geste). */
function invariantVisible() {
  const zoome = racines().some((r) => r !== '')
  const count = Number(screen.getAllByTestId('filtres-overlay')[0].getAttribute('data-count'))
  if (zoome) expect(count).toBeGreaterThanOrEqual(1)
}

beforeEach(() => {
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/especes')
})

describe('AC1 / AC2 : le double clic sélectionne ET explore', () => {
  it('double clic direct : filtre posé, badge à 1, fil principal jusqu’au taxon, vue rootée', () => {
    monter()
    zoom('Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(useAppStore.getState().activeNode).toMatchObject({ rang: 'classe', nom: 'Aves' })
    expect(racines()).toEqual(['classe:Aves', 'classe:Aves']) // desktop ET mobile
    expect(screen.getAllByTestId('filtres-overlay')[0].getAttribute('data-count')).toBe('1')
    // Fil principal : « Vivant › … › Aves » (segment courant inerte).
    expect(screen.getAllByRole('button', { name: /Chordata/ }).length).toBeGreaterThan(0)
    invariantVisible()
  })

  it('séquence réelle (clic 1 pose, clic 2 ignoré par le chart, dblclick) : UNE seule écriture du filtre', () => {
    const setLineage = vi.spyOn(useAppStore.getState(), 'setLineageFocus')
    const clearLineage = vi.spyOn(useAppStore.getState(), 'clearTaxoLineage')
    monter()
    clic('Aves') // click detail 1
    zoom('Aves') // dblclick
    expect(setLineage.mock.calls).toEqual([['selectedClasse', 'Aves']])
    expect(clearLineage).not.toHaveBeenCalled()
    expect(racine()).toBe('classe:Aves')
  })

  it('AC3 : déjà filtré, le clic 1 retire, le double clic repose ; filtré ET zoomé', () => {
    monter()
    clic('Aves')
    clic('Aves') // clic 1 du double clic, sur l'actif : toggle-off
    zoom('Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(racine()).toBe('classe:Aves')
    invariantVisible()
  })
})

describe('AC4 / AC5 : le simple clic ne bouge pas la vue', () => {
  it('après un zoom sur Aves, un clic sur Passériformes change le filtre, pas la racine', () => {
    monter()
    zoom('Aves')
    clic('Passeriformes')
    expect(filtres().selectedOrdre).toBe('Passeriformes')
    expect(racine()).toBe('classe:Aves')
    invariantVisible()
  })

  it('re-cliquer l’actif retire le filtre : vue globale, et la racine oubliée ne ressurgit pas', () => {
    monter()
    zoom('Aves')
    clic('Passeriformes')
    clic('Passeriformes') // toggle-off
    expect(filtres().selectedOrdre).toBeNull()
    expect(racine()).toBe('')
    // Normalisation §6.4 : un filtre revenu dans l'ancien sous-arbre ne fait PAS ressauter la vue.
    clic('Passeriformes')
    expect(racine()).toBe('')
    invariantVisible()
  })
})

describe('AC6 : fil d’Ariane principal (M2)', () => {
  it('zoomé : un ancêtre remonte le filtre ET re-roote la vue sur lui', () => {
    monter()
    zoom('Aves')
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /Chordata/ })[0]) })
    expect(filtres().selectedPhylum).toBe('Chordata')
    expect(racine()).toBe('phylum:Chordata')
    invariantVisible()
  })

  it('sans zoom : le même clic remonte le filtre et ne zoome pas', () => {
    monter()
    clic('Aves')
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /Chordata/ })[0]) })
    expect(filtres().selectedPhylum).toBe('Chordata')
    expect(racine()).toBe('')
  })
})

describe('AC7 : vider le filtre ramène à la vue globale (M4)', () => {
  it('corbeille', () => {
    monter()
    zoom('Aves')
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: 'Vider tous les filtres' })[0]) })
    expect(racine()).toBe('')
    expect(filtres().selectedClasse).toBeNull()
  })

  it('segment « Vivant »', () => {
    monter()
    zoom('Aves')
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: 'Vivant' })[0]) })
    expect(racine()).toBe('')
  })

  it('« Tout effacer » / « Réinitialiser » : `clearFilters` DIRECT du store, sans handler de page', () => {
    monter()
    zoom('Aves')
    act(() => useAppStore.getState().clearFilters())
    expect(racine()).toBe('')
    invariantVisible()
  })
})

describe('AC8 : un filtre posé AILLEURS', () => {
  it('zoomé sur Aves, Insecta choisi hors de l’arbre (dropdowns) : vue globale', () => {
    monter()
    zoom('Aves')
    act(() => useAppStore.getState().setLineageFocus('selectedClasse', 'Insecta'))
    expect(racine()).toBe('')
    invariantVisible()
  })

  it('zoomé sur Aves, une card espèce d’Aves : la vue reste sur Aves', () => {
    monter()
    zoom('Aves')
    act(() =>
      useAppStore.getState().setActiveNode({
        rang: 'espece', cdRef: 1, nom: 'Merle', nbObs: 10, nbEspeces: 1, espece: FIXTURE[0],
      } as never)
    )
    expect(racine()).toBe('classe:Aves')
  })
})

describe('revue du 2026-09-29', () => {
  it('listes déroulantes MULTI : zoomé sur Aves, Insecta ajouté ⇒ vue globale', () => {
    monter()
    zoom('Aves')
    act(() => useAppStore.getState().applyFilterEvent({ filterKey: 'selectedClasse', value: 'Insecta', source: 'CatalogueFiltres' }))
    expect(filtres().selectedClasse).toEqual(['Aves', 'Insecta'])
    expect(racine()).toBe('')
    invariantVisible()
  })

  it('fil principal : zoomé, espèce active, clic sur sa FAMILLE ⇒ la vue reste sur Aves (D2)', () => {
    monter()
    zoom('Aves')
    act(() =>
      useAppStore.getState().setActiveNode({
        rang: 'espece', cdRef: 1, nom: 'Merle', nbObs: 10, nbEspeces: 1, espece: FIXTURE[0],
      } as never)
    )
    act(() => { fireEvent.click(screen.getAllByRole('button', { name: /Turdidae/ })[0]) })
    expect(filtres().selectedFamille).toBe('Turdidae')
    expect(racine()).toBe('classe:Aves')
    invariantVisible()
  })
})

describe('AC9 : le zoom survit au changement de représentation (M5)', () => {
  it('Empilement → Rayonnement → Empilement : toujours Aves', () => {
    const { rerender } = monter('icicle')
    zoom('Aves')
    rerender(<EspecesPageClient seoConfigEspece={SEO} reprInitial="sunburst" reprConfig={{ available: [...CONFIG.available], default: CONFIG.default }} />)
    expect(racine('sunburst')).toBe('classe:Aves')
    rerender(<EspecesPageClient seoConfigEspece={SEO} reprInitial="icicle" reprConfig={{ available: [...CONFIG.available], default: CONFIG.default }} />)
    expect(racine('icicle')).toBe('classe:Aves')
  })
})

describe('AC13 : un seul fil d’Ariane par surface', () => {
  it('zoomé : exactement le fil principal, une fois en bureau et une fois en mobile', () => {
    const { container } = monter()
    zoom('Aves')
    expect(screen.getAllByRole('navigation', { name: "Fil d'Ariane taxonomique" })).toHaveLength(2)
    expect(container.querySelectorAll('.repr-breadcrumb')).toHaveLength(0)
  })
})
