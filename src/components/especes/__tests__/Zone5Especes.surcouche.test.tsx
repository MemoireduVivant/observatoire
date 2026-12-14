// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : **la liste de l'accueil sous filtre
 * d'observation**, rendu réel de `Zone5Especes`.
 *
 * AC5 (espèces absentes retirées, comptes de la surcouche dans les cards, jamais ceux du
 * catalogue), AC2 (mention des sommes de plusieurs lieux), AC7 (l'état précédent reste, atténué,
 * avec un indicateur ; jamais une liste vide intermédiaire), AC8 (échec : filtre signalé comme non
 * appliqué). Harnais de `Zone5Especes.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'
import { __viderSurcouche, DEBOUNCE_SURCOUCHE_MS } from '@/hooks/useSurcoucheObservations'
import { MENTION_SOMME_LIEUX } from '@/lib/especes/surcoucheObservations'

let mockCatalogue: EspeceCatalogue[] = []
vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({ catalogue: mockCatalogue, loading: false, error: null, facet: () => mockCatalogue }),
  }
})
vi.mock('@/hooks/useAnciensNoms', () => ({ useAnciensNoms: () => [] }))
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 68,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 68, key: index, size: 68 })),
    measureElement: () => {},
    scrollToIndex: () => {},
  }),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)
function reponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as unknown as Response
}

import Zone5Especes from '../Zone5Especes'

const base: Omit<EspeceCatalogue, 'cd_ref' | 'nom_vern' | 'nb_obs' | 'nb_communes'> = {
  nom_valide: null, group1_inpn: null, group2_inpn: 'Oiseaux', regne: 'Animalia', phylum: null, classe: null,
  ordre: null, famille: null, cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null,
  cd_ref_famille: null,
}
const CATALOGUE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1, nom_vern: 'Mésange bleue', nb_obs: 1000, nb_communes: 300 },
  { ...base, cd_ref: 2, cd_ref_sp: 2, nom_vern: 'Faucon pèlerin', nb_obs: 5000, nb_communes: 38 },
  { ...base, cd_ref: 3, cd_ref_sp: 3, nom_vern: 'Pinson des arbres', nb_obs: 9000, nb_communes: 500 },
]

const poserObservation = (obs: NonNullable<ReturnType<typeof useAppStore.getState>['filters']['selectedObservationEspeces']>) =>
  act(() => {
    useAppStore.getState().setFilter('selectedObservationEspeces', obs)
  })
const MAI = { anneeMin: null, anneeMax: null, mois: [5], lieu: null }
const JUIN = { anneeMin: null, anneeMax: null, mois: [6], lieu: null }
const DEUX_COMMUNES = { anneeMin: null, anneeMax: null, mois: [], lieu: { type: 'com', codes: ['80021', '80022'] } }

async function laisserCalculer() {
  await act(async () => {
    vi.advanceTimersByTime(DEBOUNCE_SURCOUCHE_MS)
    for (let i = 0; i < 8; i++) await Promise.resolve()
  })
}
const nomsListe = (c: HTMLElement) =>
  Array.from(c.querySelectorAll('[data-liste-especes] [aria-pressed]')).map((b) => b.getAttribute('aria-label'))
const region = (c: HTMLElement) => c.querySelector('[data-liste-region]') as HTMLElement

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  mockCatalogue = CATALOGUE
  mockFetch.mockReset()
  __viderSurcouche()
  act(() => {
    useAppStore.getState().setActiveNode(null)
    useAppStore.getState().clearFilters()
  })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('sans filtre d’observation (AC3)', () => {
  it('liste et comptes du catalogue, aucun bandeau, aucun POST', async () => {
    const { container } = render(<Zone5Especes />)
    await laisserCalculer()
    expect(mockFetch).not.toHaveBeenCalled()
    expect(container.querySelector('[data-surcouche]')).toBeNull()
    expect(screen.getByText(/^9.000 obs\.$/)).toBeInTheDocument()
  })
})

describe('AC5 : la liste lit la surcouche', () => {
  it('espèce absente retirée, comptes remplacés, communes absentes non affichées', async () => {
    mockFetch.mockResolvedValue(reponse({ lignes: [[1, 1, 12, null], [2, 2, 40, null]], groupes: [], somme_lieux: false }))
    poserObservation(MAI)
    const { container } = render(<Zone5Especes />)
    await laisserCalculer()
    expect(nomsListe(container)).toEqual(['Sélectionner Faucon pèlerin', 'Sélectionner Mésange bleue'])
    expect(screen.getByText('40 obs.')).toBeInTheDocument()
    expect(screen.getByText('12 obs.')).toBeInTheDocument()
    expect(screen.queryByText(/com\.$/)).toBeNull()
    expect(screen.queryByText(/^5.000 obs\.$/)).toBeNull()
  })

  it('lieu communal : communes du groupe affichées', async () => {
    mockFetch.mockResolvedValue(reponse({ lignes: [[3, 3, 7, 2]], groupes: [[3, 2]], somme_lieux: true }))
    poserObservation(DEUX_COMMUNES)
    render(<Zone5Especes />)
    await laisserCalculer()
    expect(screen.getByText('7 obs.')).toBeInTheDocument()
    expect(screen.getByText('2 com.')).toBeInTheDocument()
  })

  it('premier calcul : la liste reste, ses comptes du catalogue ne s’affichent pas', () => {
    mockFetch.mockImplementation(() => new Promise(() => {}))
    poserObservation(MAI)
    const { container } = render(<Zone5Especes />)
    expect(nomsListe(container)).toHaveLength(3)
    expect(screen.queryByText(/obs\.$/)).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Calcul des comptes')
  })
})

describe('AC2 : plusieurs lieux, la mention', () => {
  it('somme de plusieurs lieux : la mention est rendue', async () => {
    mockFetch.mockResolvedValue(reponse({ lignes: [[3, 3, 7, 2]], groupes: [[3, 2]], somme_lieux: true }))
    poserObservation(DEUX_COMMUNES)
    render(<Zone5Especes />)
    await laisserCalculer()
    expect(screen.getByText(MENTION_SOMME_LIEUX)).toBeInTheDocument()
  })

  it('un seul lieu ou aucun : pas de mention', async () => {
    mockFetch.mockResolvedValue(reponse({ lignes: [[3, 3, 7, null]], groupes: [], somme_lieux: false }))
    poserObservation(MAI)
    render(<Zone5Especes />)
    await laisserCalculer()
    expect(screen.queryByText(MENTION_SOMME_LIEUX)).toBeNull()
  })
})

describe('AC7 : calcul suivant, l’état précédent atténué', () => {
  it('la liste précédente reste, atténuée et occupée, jamais vide', async () => {
    mockFetch
      .mockResolvedValueOnce(reponse({ lignes: [[1, 1, 12, null]], groupes: [], somme_lieux: false }))
      .mockImplementationOnce(() => new Promise(() => {}))
    poserObservation(MAI)
    const { container } = render(<Zone5Especes />)
    await laisserCalculer()
    poserObservation(JUIN)
    expect(nomsListe(container)).toEqual(['Sélectionner Mésange bleue'])
    expect(screen.getByText('12 obs.')).toBeInTheDocument()
    expect(region(container)).toHaveAttribute('aria-busy', 'true')
    expect(region(container).className).toContain('opacity-50')
    expect(screen.getByRole('status')).toHaveTextContent('Calcul des comptes')
  })
})

describe('AC8 : échec, filtre signalé comme non appliqué', () => {
  it('503 indisponible : alerte explicite, liste du catalogue sous elle', async () => {
    mockFetch.mockResolvedValue(reponse({ erreur: 'indisponible' }, 503))
    poserObservation(MAI)
    const { container } = render(<Zone5Especes />)
    await laisserCalculer()
    expect(screen.getByRole('alert')).toHaveTextContent('n’a pas pu être appliqué')
    expect(screen.getByRole('alert')).toHaveTextContent('toutes les périodes et tous les lieux')
    expect(nomsListe(container)).toHaveLength(3)
    expect(region(container)).not.toHaveAttribute('aria-busy')
  })
})
