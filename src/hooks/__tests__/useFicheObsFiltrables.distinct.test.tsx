// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `useFicheObsFiltrables` — story `backlog-comptage-obs-distinctes-3-fiches-filtrees` (T4, D3).
 *
 * ⛔ Les deux flux (zone et distinct) partent ENSEMBLE et arrivent dans le store au MÊME instant :
 * une matière de zone posée seule peindrait d'abord le chiffre gonflé, puis le juste (le « saut »).
 * Un échec du flux distinct rend `null` (repli sur les communes), jamais une matière vide.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

vi.mock('@/utils/csvLoader', () => ({
  loadTaxonObservationsFiltrables: vi.fn(),
  loadTaxonObsDistinctes: vi.fn(),
}))

import { loadTaxonObservationsFiltrables, loadTaxonObsDistinctes } from '@/utils/csvLoader'
import { useFicheObsFiltrables } from '../useFicheObsFiltrables'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'

const zone = [{ type_territoire: 'com', code_zone: 'A', cd_ref: '1', an_obs: 2020, mois_obs: 5, nb_obs: 1 }] as unknown as ObservationFiltrableRow[]
const distinct = [{ type_territoire: '', code_zone: '', cd_ref: '1', an_obs: 2020, mois_obs: 5, nb_obs: 1 }] as unknown as ObservationFiltrableRow[]

const mockZone = vi.mocked(loadTaxonObservationsFiltrables)
const mockDistinct = vi.mocked(loadTaxonObsDistinctes)

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <FicheStoreProvider ordreFiche={[]} context="taxon">{children}</FicheStoreProvider>
)

function useProbe(enabled = true) {
  const data = useFicheObsFiltrables('famille', 186220, enabled)
  const obsFiltrables = useFicheStore((s) => s.obsFiltrables)
  const obsDistinctes = useFicheStore((s) => s.obsDistinctes)
  return { data, store: { obsFiltrables, obsDistinctes } }
}

beforeEach(() => {
  mockZone.mockReset()
  mockDistinct.mockReset()
})

describe('useFicheObsFiltrables — les deux matières arrivent ensemble', () => {
  it('pose zone ET distinct dans le store au même rendu', async () => {
    mockZone.mockResolvedValue({ rows: zone, statutsParEspece: {} })
    mockDistinct.mockResolvedValue(distinct)
    const { result } = renderHook(() => useProbe(), { wrapper })
    await waitFor(() => expect(result.current.store.obsFiltrables).toBe(zone))
    // Au premier rendu où la matière de zone est visible, la distincte l'est aussi.
    expect(result.current.store.obsDistinctes).toBe(distinct)
    expect(result.current.data.distinct).toBe(distinct)
    expect(mockDistinct).toHaveBeenCalledWith('famille', 186220, expect.any(AbortSignal))
  })

  it('flux distinct en échec ⇒ null (repli), la matière de zone reste servie', async () => {
    mockZone.mockResolvedValue({ rows: zone, statutsParEspece: {} })
    mockDistinct.mockRejectedValue(new Error('réseau'))
    const { result } = renderHook(() => useProbe(), { wrapper })
    await waitFor(() => expect(result.current.store.obsFiltrables).toBe(zone))
    expect(result.current.store.obsDistinctes).toBeNull()
  })

  it('matière de zone vide (dégradé) ⇒ distinct non gardé', async () => {
    mockZone.mockResolvedValue({ rows: [], statutsParEspece: {} })
    mockDistinct.mockResolvedValue(distinct)
    const { result } = renderHook(() => useProbe(), { wrapper })
    await waitFor(() => expect(mockDistinct).toHaveBeenCalled())
    await waitFor(() => expect(result.current.data.rows).toEqual([]))
    expect(result.current.store.obsDistinctes).toBeNull()
  })

  it('désactivé (volume) ⇒ aucun des deux flux n’est demandé', () => {
    const { result } = renderHook(() => useProbe(false), { wrapper })
    expect(mockZone).not.toHaveBeenCalled()
    expect(mockDistinct).not.toHaveBeenCalled()
    expect(result.current.store.obsDistinctes).toBeNull()
  })
})
