// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D9, AC3, AC4, AC16) : câblage de
 * `FicheEspeceContent` : l'identité DÉCIDE si le choix existe, le store ignore un `sse=1` d'URL là
 * où il n'existe pas, et une fiche sans sous-espèce n'émet AUCUNE requête de plus.
 */
import React from 'react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

vi.mock('@/hooks/useFicheEspeceData', () => ({ useFicheEspeceData: vi.fn() }))

const recu: { perimetre?: { disponible: boolean; nbSousEspeces: number; perimetreAffiche: string } } = {}
vi.mock('../FicheEspeceExplorable', async () => {
  const { useFicheFilters } = await import('@/hooks/useFicheFilters')
  function ExplorableSonde(props: { perimetre?: { disponible: boolean; nbSousEspeces: number; perimetreAffiche: string } }) {
    const { filters } = useFicheFilters()
    recu.perimetre = props.perimetre
    return <div data-testid="explorable" data-perimetre-store={filters.perimetreEspece ?? 'absent'} />
  }
  return { default: ExplorableSonde }
})
vi.mock('../sections/EspeceIdentite', () => ({ EspeceTitreCard: () => <div data-testid="titre" /> }))
vi.mock('../FicheActionsBar', () => ({ FicheActionsBarConnected: () => <div data-testid="actions" /> }))
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => null, prechargerCarteOccurrence: () => {} }))

import { useFicheEspeceData } from '@/hooks/useFicheEspeceData'
import { FicheEspeceContent } from '../FicheEspeceContent'
import { layoutEspeceSansLigne } from '@/test/ordreHistoriqueFiche'

const mockUse = vi.mocked(useFicheEspeceData)
const fetchMock = vi.fn()

const IDENTITE = {
  cd_ref: '3741', lb_nom: 'Motacilla flava', nom_complet: 'Motacilla flava', nom_vern: 'Bergeronnette printanière',
  lb_auteur: null, group1_inpn: null, group2_inpn: 'Oiseaux', regne: 'Animalia', phylum: 'Chordata', classe: 'Aves',
  ordre: 'Passeriformes', famille: 'Motacillidae', genre: 'Motacilla',
  cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null },
}

function donnees(perimetre_espece: unknown) {
  return {
    loading: false,
    error: null,
    data: {
      identite: { identite: IDENTITE, statuts: [], ...(perimetre_espece === undefined ? {} : { perimetre_espece }) },
      stats: { kpi: { nb_obs: 13442, nb_communes: 2400, an_min: 1970, an_max: 2025 }, pheno: [], annuel: [], anMois: [] },
      observations: null,
    },
    donneesLimitees: false,
    territoires: { rows: [] },
    journalier: null,
  } as unknown as ReturnType<typeof useFicheEspeceData>
}

const urlsObsDistinctes = () => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('obs-distinctes'))

beforeEach(() => {
  mockUse.mockReset()
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ taxons: {}, lignes: [] }) })
  vi.stubGlobal('fetch', fetchMock)
  delete recu.perimetre
})
afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

describe('FicheEspeceContent : périmètre espèce', () => {
  it('espèce à sous-espèces : choix disponible, flux des pastilles demandé en `sse=1`', async () => {
    mockUse.mockReturnValue(donnees({ est_sous_espece: false, cd_ref_sp: 3741, nb_sous_especes: 5 }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="3741" />)
    expect(recu.perimetre?.disponible).toBe(true)
    expect(recu.perimetre?.nbSousEspeces).toBe(5)
    await waitFor(() => expect(urlsObsDistinctes()).toHaveLength(1))
    expect(urlsObsDistinctes()[0]).toContain('/api/especes/3741/obs-distinctes/?sse=1')
  })

  it('AC3 : espèce sans sous-espèce : ni choix ni requête de plus', async () => {
    mockUse.mockReturnValue(donnees({ est_sous_espece: false, cd_ref_sp: 60630, nb_sous_especes: 0 }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(recu.perimetre?.disponible).toBe(false)
    await new Promise((r) => setTimeout(r, 20))
    expect(urlsObsDistinctes()).toHaveLength(0)
  })

  it('identité d’avant la story (champ absent) : ni choix ni requête (dégradation, jamais un faux)', async () => {
    mockUse.mockReturnValue(donnees(undefined))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="3741" />)
    expect(recu.perimetre?.disponible).toBe(false)
    await new Promise((r) => setTimeout(r, 20))
    expect(urlsObsDistinctes()).toHaveLength(0)
  })

  it('AC4 : fiche d’une sous-espèce, `sse=1` dans l’URL ignoré par le store', () => {
    window.history.replaceState(null, '', '/espece/3745/?sse=1')
    mockUse.mockReturnValue(donnees({ est_sous_espece: true, cd_ref_sp: 3741, nb_sous_especes: 0 }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="3745" />)
    expect(screen.getByTestId('explorable').dataset.perimetreStore).toBe('seule')
    expect(recu.perimetre?.disponible).toBe(false)
  })

  it('AC16 : lien « Vue filtrée » `sse=1` sur une espèce à sous-espèces : ouverte en mode groupe', () => {
    window.history.replaceState(null, '', '/espece/3741/?sse=1&annee_min=2000')
    mockUse.mockReturnValue(donnees({ est_sous_espece: false, cd_ref_sp: 3741, nb_sous_especes: 5 }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="3741" />)
    expect(screen.getByTestId('explorable').dataset.perimetreStore).toBe('avec_sous_especes')
  })
})
