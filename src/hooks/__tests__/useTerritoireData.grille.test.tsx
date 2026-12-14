// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-territoires-7-grilles` (D7-3, AC4) : la page d'une grille ne charge pas la liste
 * des zones de son type. Pour `m5`, cette liste compte 21 915 mailles sur herpéto, lues seulement
 * pour y chercher un nom (qu'une maille n'a pas : le code suffit). Hook RÉEL, store RÉEL ; seuls les
 * chargeurs réseau et la jointure sont simulés.
 *
 * ⚠️ La famille arrive par un argument, pas par le store : la page client appelle le hook avant
 * l'effet qui pose la liste des types dans le store (`TerritoirePageClient.tsx`).
 */
import React from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const csv = vi.hoisted(() => ({
  loadTerritoireSynthese: vi.fn(async () => []),
  loadTerritoirePheno: vi.fn(async () => []),
  loadTerritoireTaxonomie: vi.fn(async () => []),
  loadTerritoireStatuts: vi.fn(async () => ({ listesRouges: [], statuts: [] })),
  loadTerritoireStats: vi.fn(async () => [{ code: 'Z1', nom: 'Zone une', nb_obs: 1, nb_esp: 1 }]),
}))
vi.mock('@/utils/csvLoader', () => csv)
vi.mock('@/utils/dataJoiner', async (orig) => ({
  ...(await orig<typeof import('@/utils/dataJoiner')>()),
  joinCommuneData: () => new Map(),
  joinSpeciesData: () => new Map(),
}))

import { useTerritoireData } from '../useTerritoireData'
import { useAppStore } from '@/store/useAppStore'
import { resolveStatutsConfig } from '@/lib/statutsConfig'

const STATUTS = resolveStatutsConfig(undefined)

function Harnais({ type, grille }: { type: string; grille?: boolean }) {
  const { nomZone } = useTerritoireData(type, 'Z1', STATUTS, [], true, grille)
  return <span data-testid="nom">{nomZone ?? ''}</span>
}

async function ouvrir(type: string, grille?: boolean) {
  const r = render(<Harnais type={type} grille={grille} />)
  await waitFor(() => expect(csv.loadTerritoireSynthese).toHaveBeenCalled())
  await act(async () => {})
  return r
}

beforeEach(() => {
  vi.clearAllMocks()
  act(() => { useAppStore.setState({ communeData: null, speciesData: null, communeDataLoading: true, typesTerritoire: null }) })
})

describe('AC4 : une grille ne charge pas la liste des zones de son type', () => {
  it('m5 annoncé grille par la page : aucun appel à la liste, les cinq autres chargements faits', async () => {
    await ouvrir('m5', true)
    expect(csv.loadTerritoireStats).not.toHaveBeenCalled()
    expect(csv.loadTerritoireSynthese).toHaveBeenCalledTimes(1)
  })

  it('mailles sans argument (intégration, liste absente) : aucun appel, comme avant la story', async () => {
    await ouvrir('mailles')
    expect(csv.loadTerritoireStats).not.toHaveBeenCalled()
  })

  it('com : la liste est chargée et le nom de la zone en vient', async () => {
    const r = await ouvrir('com', false)
    expect(csv.loadTerritoireStats).toHaveBeenCalledWith('com', expect.anything())
    await waitFor(() => expect(r.getByTestId('nom').textContent).toBe('Zone une'))
  })

  it('la liste des types posée dans le store après coup ne relance pas les chargements', async () => {
    await ouvrir('m5', true)
    act(() => { useAppStore.setState({ typesTerritoire: [] }) })
    await act(async () => {})
    expect(csv.loadTerritoireSynthese).toHaveBeenCalledTimes(1)
  })
})
