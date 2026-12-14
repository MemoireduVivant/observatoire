// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-5` (AC10) : **intégration page**. La Liste rouge et le
 * réglementaire vivent dans l'adresse (`lr`, `regl`), sont confrontés au catalogue et au réglage
 * admin à l'arrivée, et les KPI les suivent. Harnais de `filtresAccueilUrl.page.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { useAppStore } from '@/store/useAppStore'
import { DELAI_INSCRIPTION_MS } from '@/lib/especes/historiqueVueArbre'
import type { ArbreFilterKey } from '@/lib/filterConfig'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const lr = (nationale: string | null) => ({ nationale, europeenne: null, mondiale: null, regionale: [] })
const PN = { cd_type_statut: 'PN', label: 'Protection nationale' }
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1, nb_obs: 7, lr_portees: lr('VU'), statuts_regl: [] } as EspeceCatalogue,
  {
    ...base, cd_ref: 2, cd_ref_sp: 2, nb_obs: 5, ordre: 'Accipitriformes', famille: 'Accipitridae',
    lr_portees: null, statuts_regl: [PN],
  } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, nb_obs: 100, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae',
    lr_portees: lr('LC'), statuts_regl: [],
  } as EspeceCatalogue,
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/FiltresOverlay', () => ({
  default: ({ onClearAll }: { onClearAll?: () => void }) => (
    <button type="button" data-testid="corbeille" onClick={onClearAll}>Vider</button>
  ),
}))
vi.mock('@/components/especes/FiltresPanel', () => ({ default: () => <div data-testid="filtres-panel" /> }))
vi.mock('@/components/especes/Zone5Especes', () => ({
  default: ({ fromHref, arbreFilterKeys }: { fromHref?: string; arbreFilterKeys?: readonly string[] }) => (
    <div data-testid="zone5" data-from={fromHref ?? ''} data-cles={(arbreFilterKeys ?? []).join(',')} />
  ),
}))
vi.mock('@/components/especes/PanneauDescription', () => ({
  default: ({ fromHref }: { fromHref?: string }) => <div data-testid="panneau-description" data-from={fromHref ?? ''} />,
}))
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

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const CIBLES: Record<string, SupraCoord> = { Aves: c('classe', 'Aves'), Insecta: c('classe', 'Insecta') }

function Sonde({ onFilterNode }: RepresentationProps) {
  const { onZoomNode } = useTreeViewSignals()
  return (
    <div data-testid="sonde">
      {Object.entries(CIBLES).map(([k, coord]) => (
        <React.Fragment key={k}>
          <button type="button" onClick={() => onFilterNode(coord)}>{`clic:${k}`}</button>
          <button type="button" onClick={() => onZoomNode(coord)}>{`zoom:${k}`}</button>
        </React.Fragment>
      ))}
    </div>
  )
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: Sonde }))
vi.mock('@/components/dashboards/representations/SunburstRepresentation', () => ({ default: Sonde }))

import EspecesPageClient from '../EspecesPageClient'

const SEO = { title: 'Observatoire', subtitle: 'Espèces' }
const CONFIG = { available: ['icicle', 'sunburst', 'table'] as const, default: 'icicle' as const }
const TOUT: ArbreFilterKey[] = ['classe', 'lr_nationale', 'statuts_regl']
const page = (cles: ArbreFilterKey[] | undefined) => (
  <EspecesPageClient
    seoConfigEspece={SEO}
    reprInitial="icicle"
    reprConfig={{ available: [...CONFIG.available], default: CONFIG.default }}
    arbreFilterKeys={cles}
  />
)
function arriver(adresse: string, cles: ArbreFilterKey[] | undefined = TOUT) {
  window.history.replaceState({ __NA: true }, '', adresse)
  return render(page(cles))
}
/** Le KPI Observations de la zone 2 (somme du périmètre filtré). */
const kpiObs = () => screen.getAllByText('Observations')[0].previousElementSibling?.textContent
const adresse = () => new URL(window.location.href)
const filtres = () => useAppStore.getState().filters
const clic = (k: string) => act(() => { fireEvent.click(screen.getAllByText(`clic:${k}`)[0]) })
const zoom = (k: string) => act(() => { fireEvent.click(screen.getAllByText(`zoom:${k}`)[0]) })
const provenances = () => [
  ...screen.getAllByTestId('zone5').map((el) => el.getAttribute('data-from')),
  ...screen.getAllByTestId('panneau-description').map((el) => el.getAttribute('data-from')),
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  window.history.pushState({ __NA: true }, '', '/especes')
})
afterEach(() => {
  vi.useRealTimers()
})

describe('AC10 : Liste rouge et réglementaire dans l’adresse', () => {
  it('arrivée : les filtres résolus sont posés, l’adresse les garde, les KPI les suivent', () => {
    arriver('/especes?lr=nationale:VU,EN&regl=Protection+nationale&regl=Inconnu')
    expect(filtres().selectedLrPortee).toBe('nationale')
    expect(filtres().selectedRedListCategory).toBe('VU')
    expect(filtres().selectedStatutReglementaire).toBe('Protection nationale')
    expect(adresse().searchParams.get('lr')).toBe('nationale:VU')
    expect(adresse().searchParams.getAll('regl')).toEqual(['Protection nationale'])
    // VU (7 obs) ET Protection nationale (aucune espèce VU ne l’est) : zéro.
    expect(kpiObs()).toBe('0')
  })

  it('arrivée sans réglage admin : rien n’est posé, l’adresse est nettoyée', () => {
    arriver('/especes?lr=nationale:VU&regl=Protection+nationale', ['classe'])
    expect(filtres().selectedRedListCategory).toBeNull()
    expect(filtres().selectedStatutReglementaire).toBeNull()
    expect(adresse().search).toBe('')
    expect(kpiObs()).toBe('112')
  })

  it('poser une Liste rouge réécrit l’adresse et recalcule les KPI', () => {
    arriver('/especes')
    act(() => {
      useAppStore.getState().setFilter('selectedLrPortee', 'nationale')
      useAppStore.getState().applyFilterEvent({ filterKey: 'selectedRedListCategory', value: 'VU' })
    })
    expect(adresse().searchParams.get('lr')).toBe('nationale:VU')
    expect(kpiObs()).toBe('7')
    act(() => { useAppStore.getState().applyFilterEvent({ filterKey: 'selectedStatutReglementaire', value: 'Non réglementé' }) })
    expect(adresse().searchParams.getAll('regl')).toEqual(['Non réglementé'])
    expect(kpiObs()).toBe('7')
  })

  it('la corbeille emporte la Liste rouge et le réglementaire', () => {
    arriver('/especes?lr=nationale:VU&regl=Protection+nationale')
    act(() => { fireEvent.click(screen.getByTestId('corbeille')) })
    expect(filtres().selectedRedListCategory).toBeNull()
    expect(filtres().selectedStatutReglementaire).toBeNull()
    expect(adresse().search).toBe('')
  })

  it('`?from=` des cards porte la Liste rouge', () => {
    arriver('/especes?lr=nationale:VU')
    expect(new Set(screen.getAllByTestId('zone5').map((el) => el.getAttribute('data-from')))).toEqual(
      new Set(['/especes?lr=nationale%3AVU'])
    )
  })
})

// ─── Story `backlog-filtres-especes-6-tri-liste` : le tri dans l'adresse (AC5) ──────────────────

describe('story 6 : le tri de la liste dans l’adresse', () => {
  const AVEC_TRI: ArbreFilterKey[] = [...TOUT, 'tri']

  it('arrivée `?tri=` seul : le tri est posé, l’adresse le garde, les cards le transportent', () => {
    arriver('/especes?tri=communes', AVEC_TRI)
    expect(filtres().selectedTriEspeces).toBe('communes')
    expect(adresse().searchParams.get('tri')).toBe('communes')
    expect(new Set(provenances())).toEqual(new Set(['/especes?tri=communes']))
  })

  it('les deux montages de la liste reçoivent le réglage admin (AC2)', () => {
    arriver('/especes', AVEC_TRI)
    const cles = screen.getAllByTestId('zone5').map((el) => el.getAttribute('data-cles'))
    expect(cles.length).toBeGreaterThanOrEqual(1)
    for (const c of cles) expect(c?.split(',')).toContain('tri')
  })

  it('arrivée sans réglage admin `tri` : rien n’est posé, l’adresse est nettoyée', () => {
    arriver('/especes?tri=communes')
    expect(filtres().selectedTriEspeces).toBeNull()
    expect(adresse().search).toBe('')
  })

  it('un tri que le catalogue ne permet pas (années absentes du flux) est écarté', () => {
    arriver('/especes?tri=derniere_observation', AVEC_TRI)
    expect(filtres().selectedTriEspeces).toBeNull()
    expect(adresse().search).toBe('')
  })

  it('changer de tri réécrit l’adresse, le défaut ne s’écrit pas', () => {
    arriver('/especes', AVEC_TRI)
    act(() => { useAppStore.getState().setFilter('selectedTriEspeces', 'liste_rouge') })
    expect(adresse().searchParams.get('tri')).toBe('liste_rouge')
    act(() => { useAppStore.getState().setFilter('selectedTriEspeces', null) })
    expect(adresse().search).toBe('')
  })
})
