// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-1-etat-url` : **intégration page**. L'adresse est la source de
 * vérité des filtres de l'accueil Espèce (AC4) : poser un filtre la réécrit sans empiler d'entrée,
 * recharger avec elle restaure le filtre, `preview` la traverse (AC6), et les liens vers une fiche
 * portent l'adresse complète dans `?from=` (AC5).
 *
 * Harnais de `partageVueFiltree.page.test.tsx` : les représentations visuelles sont des SONDES qui
 * exposent le geste de filtre ; `Zone5Especes` et `PanneauDescription` sont des sondes qui publient
 * la provenance reçue.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useTreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { useAppStore } from '@/store/useAppStore'
import { DELAI_INSCRIPTION_MS } from '@/lib/especes/historiqueVueArbre'
import { parseFromHref } from '@/lib/parseFromHref'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1, nb_obs: 7 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, nb_obs: 5, ordre: 'Accipitriformes', famille: 'Accipitridae' } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, nb_obs: 100, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae',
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
  default: ({ fromHref }: { fromHref?: string }) => <div data-testid="zone5" data-from={fromHref ?? ''} />,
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
const page = (repr: 'icicle' | 'sunburst' = 'icicle') => (
  <EspecesPageClient
    seoConfigEspece={SEO}
    reprInitial={repr}
    reprConfig={{ available: [...CONFIG.available], default: CONFIG.default }}
  />
)
function arriver(adresse: string, repr: 'icicle' | 'sunburst' = 'icicle') {
  window.history.replaceState({ __NA: true }, '', adresse)
  return render(page(repr))
}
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

describe('AC4 : l’adresse est la source de vérité des filtres', () => {
  it('poser un filtre taxo réécrit l’adresse, SANS empiler d’entrée (replace, pas push)', () => {
    arriver('/especes')
    const longueur = window.history.length
    clic('Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(adresse().searchParams.getAll('classe')).toEqual(['Aves'])
    expect(window.history.length).toBe(longueur)
    clic('Insecta')
    expect(adresse().searchParams.getAll('classe')).toEqual(['Insecta'])
    expect(window.history.length).toBe(longueur)
  })

  it('recharger la page avec cette adresse restaure le filtre', () => {
    const { unmount } = arriver('/especes')
    clic('Aves')
    const href = window.location.pathname + window.location.search
    unmount()
    expect(filtres().selectedClasse).toBeNull() // isolation d'axe au démontage
    arriver(href)
    expect(filtres().selectedClasse).toBe('Aves')
    expect(useAppStore.getState().activeNode).toMatchObject({ rang: 'classe', nom: 'Aves' })
    expect(adresse().searchParams.getAll('classe')).toEqual(['Aves'])
  })

  it('retirer le filtre (corbeille) rend l’adresse nue', () => {
    arriver('/especes?classe=Aves')
    expect(filtres().selectedClasse).toBe('Aves')
    act(() => { fireEvent.click(screen.getByTestId('corbeille')) })
    expect(filtres().selectedClasse).toBeNull()
    expect(adresse().search).toBe('')
  })

  it('arrivée : valeurs hors domaine et axes sans interface écartés en silence, filtre valide gardé', () => {
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    arriver('/especes?classe=Aves&classe=Inexistant&mois=13&type_lieu=departement&lieu=80&foo=1')
    expect(filtres().selectedClasse).toBe('Aves')
    expect(adresse().searchParams.getAll('classe')).toEqual(['Aves'])
    expect(adresse().searchParams.has('mois')).toBe(false)
    expect(adresse().searchParams.has('type_lieu')).toBe(false)
    // Un paramètre étranger n'est pas un filtre : il reste (même règle que `preview`).
    expect(adresse().searchParams.get('foo')).toBe('1')
    expect(erreurs).not.toHaveBeenCalled()
    erreurs.mockRestore()
  })

  it('Précédent après un geste de navigation : l’adresse suit l’écran restauré', async () => {
    arriver('/especes')
    clic('Aves')
    await act(async () => { await vi.advanceTimersByTimeAsync(DELAI_INSCRIPTION_MS) })
    zoom('Insecta') // geste qui empile
    expect(adresse().searchParams.getAll('classe')).toEqual(['Insecta'])
    await act(async () => { window.history.back(); await vi.advanceTimersByTimeAsync(1) })
    expect(filtres().selectedClasse).toBe('Aves')
    expect(adresse().searchParams.getAll('classe')).toEqual(['Aves'])
  })
})

describe('AC6 : `preview` traverse l’écriture de l’adresse', () => {
  it('présent et UNIQUE après la pose et le retrait d’un filtre', () => {
    arriver('/especes?preview=QUJD')
    clic('Aves')
    expect(adresse().searchParams.getAll('preview')).toEqual(['QUJD'])
    expect(adresse().searchParams.get('classe')).toBe('Aves')
    act(() => { fireEvent.click(screen.getByTestId('corbeille')) })
    expect(adresse().searchParams.getAll('preview')).toEqual(['QUJD'])
    expect(adresse().searchParams.has('classe')).toBe(false)
  })
})

describe('AC5 : `?from=` porte l’adresse COMPLÈTE de l’accueil', () => {
  it('cards (deux montages de la Zone 5) et panneau « À propos » (deux montages)', () => {
    arriver('/especes?preview=QUJD')
    expect(new Set(provenances())).toEqual(new Set(['/especes']))
    clic('Aves')
    // Le second montage de la Zone 5 vit dans le menu étroit, monté à son ouverture.
    fireEvent.click(screen.getByRole('button', { name: /^Menu de la page/ }))
    expect(screen.getAllByTestId('zone5')).toHaveLength(2)
    const attendu = '/especes?classe=Aves'
    const toutes = provenances()
    expect(toutes.length).toBeGreaterThanOrEqual(3)
    expect(new Set(toutes)).toEqual(new Set([attendu]))
    // Validée par l'anti open redirect, et sans le preview de la session.
    expect(parseFromHref(attendu)).toBe(attendu)
  })

  it('porte aussi `repr` quand il n’est pas le défaut du tenant', () => {
    arriver('/especes?repr=sunburst', 'sunburst')
    clic('Aves')
    const from = provenances()[0]!
    expect(from).toBe('/especes?classe=Aves&repr=sunburst')
    expect(parseFromHref(from)).toBe(from)
  })
})
