// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-11 (D11-9, AC14) : encart coupé, plus de filtre « Afficher ». Hook
 * RÉEL (`useTerritoireData`), store RÉEL, lecture d'URL RÉELLE ; seuls les chargeurs réseau et la
 * jointure sont simulés. Ce qui est prouvé : un lien `?selectedDiffusion=ici` ouvre la page sur
 * « Toutes », chiffres non filtrés, et le lien de partage qui en sort ne porte plus le paramètre.
 */
import React from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyntheseInsee } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'

const ZONE = '80001'
const ligne = (cdRef: string, mois: number, nb: number, dil: number, grain: string | null): SyntheseInsee => ({
  'Insee (Synthese!Insee)': ZONE, 'An Obs': 2024, 'Mois Obs': mois, 'Cd Ref': cdRef, 'Cd Ref Sp': cdRef,
  'Nb Obs': nb, 'Nb Obs Diluees': dil, 'Nb Obs Signalees': dil, 'Grain Dilue': grain,
})
// Taxon 1 : tout signalé (disparaît sous « ici »). Taxon 4 : précis. Total 8, sous « ici » 4.
const FEED = [ligne('1', 1, 4, 4, 'maille10'), ligne('4', 4, 4, 0, null)]

vi.mock('@/utils/csvLoader', () => ({
  loadTerritoireSynthese: vi.fn(async () => FEED),
  loadTerritoirePheno: vi.fn(async () => []),
  loadTerritoireTaxonomie: vi.fn(async () => []),
  loadTerritoireStatuts: vi.fn(async () => ({ listesRouges: [], statuts: [] })),
  loadTerritoireStats: vi.fn(async () => []),
}))
vi.mock('@/utils/dataJoiner', async (orig) => ({
  ...(await orig<typeof import('@/utils/dataJoiner')>()),
  joinCommuneData: () => new Map([[ZONE, { nom: 'Z', observations: FEED, phenologie: [], totalObs: 0, totalEsp: 0 }]]),
  joinSpeciesData: () => new Map(['1', '4'].map((c) => [c, {
    cdRef: c, nomValide: c, nomComplet: c, nomVern: '', groupe: 'G', group2: 'G', regne: 'Animalia', phylum: '', classe: '',
    ordre: '', famille: '', lrParListe: {}, statuts: [], patrimoniale: false, observations: [],
  } as unknown as SpeciesData])),
}))

import { useTerritoireData } from '../useTerritoireData'
import { useAppStore } from '@/store/useAppStore'
import { DiffusionAffichageProvider } from '@/contexts/DiffusionAffichageContext'
import { DEFAULT_DIFFUSION_AFFICHAGE } from '@/lib/diffusionAffichageCore'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { buildKpiData } from '@/components/dashboards/KpiCards'
import { generateTerritoireShareLink } from '@/utils/urlUtils'

const STATUTS = resolveStatutsConfig(undefined)
function Harnais() {
  useTerritoireData('com', ZONE, STATUTS, [])
  return null
}

async function ouvrir(recherche: string, encart: boolean) {
  history.pushState({}, '', `/territoire/com/${ZONE}${recherche}`)
  render(
    <DiffusionAffichageProvider value={{ ...DEFAULT_DIFFUSION_AFFICHAGE, encart }}>
      <Harnais />
    </DiffusionAffichageProvider>,
  )
  await waitFor(() => expect(useAppStore.getState().speciesData?.size).toBe(2))
  await act(async () => {})
  const { communeData, speciesData, filters } = useAppStore.getState()
  return { filters, kpi: buildKpiData(communeData!.get(ZONE)!.observations, speciesData!, filters).totalObs }
}

beforeEach(() => {
  act(() => {
    useAppStore.setState({
      communeData: null, speciesData: null, communeDataLoading: true,
      filters: { ...useAppStore.getState().filters, selectedDiffusion: null, anneeDebut: null, anneeFin: null, excludeIncompleteYear: false },
    })
  })
})
afterEach(() => history.pushState({}, '', '/'))

describe('AC14 : encart coupé, le lien « observées ici seulement » ouvre sur « Toutes »', () => {
  it('encart présent : le lien pose le filtre (le comportement de la story 7)', async () => {
    const { filters, kpi } = await ouvrir('?selectedDiffusion=ici', true)
    expect(filters.selectedDiffusion).toBe('ici')
    expect(kpi).toBe(4)
  })

  it('encart coupé : filtre ignoré, KPI égal au KPI sans le paramètre, lien de partage sans le paramètre', async () => {
    const avec = await ouvrir('?selectedDiffusion=ici', false)
    expect(avec.filters.selectedDiffusion).toBeNull()
    const sans = await ouvrir('', false)
    expect(avec.kpi).toBe(sans.kpi)
    expect(avec.kpi).toBe(8)
    const lien = generateTerritoireShareLink('com', ZONE, avec.filters)
    expect(new URL(lien).searchParams.has('selectedDiffusion')).toBe(false)
  })

  it('encart coupé : un filtre posé dans le store après le chargement (par un autre chemin) est retiré', async () => {
    await ouvrir('', false)
    await act(async () => {
      useAppStore.getState().setFilter('selectedDiffusion', 'ici')
    })
    await waitFor(() => expect(useAppStore.getState().filters.selectedDiffusion).toBeNull())
  })
})
