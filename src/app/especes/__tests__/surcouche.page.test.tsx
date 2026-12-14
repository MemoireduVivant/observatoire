// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : **intégration page**. Les filtres
 * d'observation arrivent par l'adresse (`mois`, `annee_min`, `type_lieu` + `lieu`), sont retenus si
 * l'admin active leur entrée, déclenchent UNE requête de surcouche, et les KPI de l'en-tête lisent
 * ses comptes (AC5), avec la part (AC6). Harnais de `filtresStatuts.page.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { RepresentationProps, SupraCoord } from '@/components/dashboards/representations/types'
import { useAppStore } from '@/store/useAppStore'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { __viderSurcouche, DEBOUNCE_SURCOUCHE_MS } from '@/hooks/useSurcoucheObservations'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: 101, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const FIXTURE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1, nb_obs: 700 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, nb_obs: 500 } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, nb_obs: 10_000, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae', cd_ref_classe: 102,
  } as EspeceCatalogue,
]

vi.mock('@/components/layout/AxeSwitch', () => ({ default: () => <div data-testid="axe-switch" /> }))
vi.mock('@/components/especes/FiltresOverlay', () => ({ default: () => <div data-testid="overlay" /> }))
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

const AVES: SupraCoord = { kind: 'supra', rang: 'classe', lbNom: 'Aves' }
function Sonde({ onFilterNode }: RepresentationProps) {
  return (
    <button type="button" onClick={() => onFilterNode(AVES)}>
      clic:Aves
    </button>
  )
}
vi.mock('@/components/dashboards/representations/IcicleRepresentation', () => ({ default: Sonde }))
vi.mock('@/components/dashboards/representations/SunburstRepresentation', () => ({ default: Sonde }))

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)
function reponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as unknown as Response
}
/** Sous « mai » : l'espèce 1 (12 obs) et l'insecte 3 (30 obs). L'espèce 2 n'est pas observée. */
const SURCOUCHE_MAI = { lignes: [[1, 1, 12, null], [3, 3, 30, null]], groupes: [], somme_lieux: false }

import EspecesPageClient from '../EspecesPageClient'

const AVEC_OBS: ArbreFilterKey[] = ['classe', 'annees', 'mois', 'lieu']
function arriver(adresse: string, cles: ArbreFilterKey[] = AVEC_OBS) {
  window.history.replaceState({ __NA: true }, '', adresse)
  return render(
    <EspecesPageClient
      seoConfigEspece={{ title: 'Observatoire', subtitle: 'Espèces' }}
      reprInitial="icicle"
      reprConfig={{ available: ['icicle', 'sunburst', 'table'], default: 'icicle' }}
      arbreFilterKeys={cles}
    />
  )
}
const valeurKpi = (libelle: string) => screen.getAllByText(libelle)[0].previousElementSibling?.textContent
const adresse = () => new URL(window.location.href)
const filtres = () => useAppStore.getState().filters
async function laisserCalculer() {
  await act(async () => {
    vi.advanceTimersByTime(DEBOUNCE_SURCOUCHE_MS)
    for (let i = 0; i < 8; i++) await Promise.resolve()
  })
}
const corpsEnvoye = (i = 0) => JSON.parse((mockFetch.mock.calls[i][1] as RequestInit).body as string)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  mockFetch.mockReset()
  __viderSurcouche()
  act(() => {
    useAppStore.getState().clearFilters()
    useAppStore.getState().setActiveNode(null)
  })
  window.history.pushState({ __NA: true }, '', '/especes')
})
afterEach(() => {
  vi.useRealTimers()
})

describe('AC3 : sans filtre d’observation, l’accueil est inchangé', () => {
  it('aucun POST, KPI du catalogue, pas de part', async () => {
    arriver('/especes')
    await laisserCalculer()
    expect(mockFetch).not.toHaveBeenCalled()
    expect(valeurKpi('Observations')).toBe('11\u202f200')
    expect(document.querySelector('[data-kpi-sur]')).toBeNull()
  })
})

describe('arrivée par l’adresse (story 1, AC4)', () => {
  it('mois retenu : posé au store, gardé dans l’adresse, une requête au corps normalisé', async () => {
    mockFetch.mockResolvedValue(reponse(SURCOUCHE_MAI))
    arriver('/especes?mois=5')
    expect(filtres().selectedObservationEspeces).toEqual({ anneeMin: null, anneeMax: null, mois: [5], lieu: null })
    expect(adresse().searchParams.get('mois')).toBe('5')
    await laisserCalculer()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][0]).toBe('/api/especes/surcouche/')
    expect(corpsEnvoye()).toEqual({ mois: [5] })
  })

  it('lieux : type et codes transmis, triés dans le corps (l’adresse garde l’ordre de pose)', async () => {
    mockFetch.mockResolvedValue(reponse({ lignes: [], groupes: [], somme_lieux: true }))
    arriver('/especes?type_lieu=com&lieu=80021,02001&annee_min=2015')
    await laisserCalculer()
    expect(corpsEnvoye()).toEqual({ annee_min: 2015, type_lieu: 'com', lieux: ['02001', '80021'] })
    expect(adresse().searchParams.get('lieu')).toBe('80021,02001')
  })

  it('entrées admin éteintes : rien n’est posé, aucun POST, l’adresse est nettoyée', async () => {
    arriver('/especes?mois=5&annee_min=2015', ['classe'])
    await laisserCalculer()
    expect(filtres().selectedObservationEspeces).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
    expect(adresse().searchParams.has('mois')).toBe(false)
  })

  it('seul l’axe activé est retenu (années oui, mois non)', async () => {
    mockFetch.mockResolvedValue(reponse(SURCOUCHE_MAI))
    arriver('/especes?mois=5&annee_min=2015', ['classe', 'annees'])
    await laisserCalculer()
    expect(corpsEnvoye()).toEqual({ annee_min: 2015 })
    expect(adresse().searchParams.has('mois')).toBe(false)
  })
})

describe('AC5, AC6 : les KPI de l’en-tête lisent la surcouche', () => {
  it('jamais le total du catalogue sous filtre : « — » pendant le premier calcul', () => {
    mockFetch.mockImplementation(() => new Promise(() => {}))
    arriver('/especes?mois=5')
    expect(valeurKpi('Observations')).toBe('—')
  })

  it('comptes de la surcouche, espèces présentes seulement, et la part', async () => {
    mockFetch.mockResolvedValue(reponse(SURCOUCHE_MAI))
    arriver('/especes?mois=5')
    await laisserCalculer()
    expect(valeurKpi('Observations')).toBe('42')
    expect(screen.getAllByText((_, el) => el?.getAttribute('data-kpi-sur') !== null && el?.textContent === 'sur 3').length).toBeGreaterThan(0)
  })

  it('la part suit le périmètre taxonomique : « 1 sur 2 » sous Aves', async () => {
    mockFetch.mockResolvedValue(reponse(SURCOUCHE_MAI))
    arriver('/especes?mois=5&classe=Aves')
    await laisserCalculer()
    expect(valeurKpi('Observations')).toBe('12')
    expect(document.querySelector('[data-kpi-sur]')?.textContent).toBe('sur 2')
  })

  it('KPI d’un nœud de l’arbre : calculé sur la surcouche, et recalculé quand elle change', async () => {
    mockFetch.mockImplementationOnce(() => new Promise(() => {}))
    arriver('/especes?mois=5')
    await laisserCalculer()
    act(() => {
      fireEvent.click(screen.getAllByText('clic:Aves')[0])
    })
    // Clic pendant le premier calcul : comptes du catalogue (aucun compte filtré n'existe encore).
    expect(useAppStore.getState().activeNode).toMatchObject({ rang: 'classe', nom: 'Aves', nbObs: 1200, nbEspeces: 2 })
    mockFetch.mockResolvedValue(reponse(SURCOUCHE_MAI))
    act(() => {
      useAppStore.getState().setFilter('selectedObservationEspeces', { anneeMin: null, anneeMax: null, mois: [6], lieu: null })
    })
    await laisserCalculer()
    expect(useAppStore.getState().activeNode).toMatchObject({ rang: 'classe', nom: 'Aves', nbObs: 12, nbEspeces: 1 })
  })
})

describe('AC8 : échec', () => {
  it('503 : KPI « — », jamais les comptes du catalogue présentés comme filtrés', async () => {
    mockFetch.mockResolvedValue(reponse({ erreur: 'indisponible' }, 503))
    arriver('/especes?mois=5')
    await laisserCalculer()
    expect(valeurKpi('Observations')).toBe('—')
    expect(document.querySelector('[data-kpi-sur]')).toBeNull()
  })
})

// Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : le compte d'espèces affiché est mémorisé
// sous l'adresse des liens vers une fiche, une fois FINAL ; jamais pendant un premier calcul (« — »).
describe('compte mémorisé pour le retour des fiches (story 11, AC5)', () => {
  const lire = () => JSON.parse(window.sessionStorage.getItem('obs-mdv:compte-accueil-especes') ?? 'null')

  it('sous « mai » : rien pendant le calcul, puis 2 espèces sous l’adresse de l’accueil', async () => {
    window.sessionStorage.clear()
    mockFetch.mockResolvedValue(reponse(SURCOUCHE_MAI))
    arriver('/especes?mois=5')
    expect(lire()).toBeNull()
    await laisserCalculer()
    expect(lire()).toEqual({ href: '/especes?mois=5', n: 2 })
  })

  it('sans filtre : aucune entrée', async () => {
    window.sessionStorage.setItem('obs-mdv:compte-accueil-especes', JSON.stringify({ href: '/especes?mois=5', n: 2 }))
    arriver('/especes')
    await laisserCalculer()
    expect(lire()).toBeNull()
  })
})
