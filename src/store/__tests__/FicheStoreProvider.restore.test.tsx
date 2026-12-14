// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests T2 (Epic 17, story 17-7) — restauration de l'état au montage du provider
 * depuis `window.location.search` (AC-7.2). Injection d'état INITIAL (pas de dispatch
 * post-montage) : le store NAÎT déjà restauré.
 */
import { render } from '@testing-library/react'
import { describe, it, expect, afterEach } from 'vitest'
import { FicheStoreProvider, useFicheStore } from '../FicheStoreProvider'
import type { FicheFilterState } from '@/lib/fiches/types'

/** Sonde : expose l'état initial du store au test via un callback. */
function Probe({ onState }: { onState: (s: { filters: FicheFilterState; statsOrder: string[]; visibleStats: Record<string, boolean> }) => void }) {
  const filters = useFicheStore((s) => s.filters)
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const visibleStats = useFicheStore((s) => s.visibleStats)
  onState({ filters, statsOrder, visibleStats })
  return null
}

function mountWithSearch(search: string, extraProps: Record<string, unknown> = {}) {
  window.history.replaceState({}, '', `/espece/60585${search}`)
  let captured: { filters: FicheFilterState; statsOrder: string[]; visibleStats: Record<string, boolean> } | null = null
  render(
    <FicheStoreProvider restoreFromUrl {...extraProps}>
      <Probe onState={(s) => { captured = s }} />
    </FicheStoreProvider>,
  )
  return captured!
}

afterEach(() => window.history.replaceState({}, '', '/'))

describe('FicheStoreProvider — restauration depuis l’URL (AC-7.2)', () => {
  it('URL nue ⇒ état non contraint (non-régression)', () => {
    const s = mountWithSearch('')
    expect(s.filters.temporal).toBeNull()
    expect(s.filters.geographic).toBeNull()
    expect(s.filters.taxo).toBeNull()
  })

  it('restaure les filtres (mois + taxo + lieu) depuis l’URL', () => {
    const s = mountWithSearch('?mois=5&taxo=Vulpes&lieu=80021')
    expect(s.filters.temporal).toBe(5)
    expect(s.filters.taxo).toEqual(['Vulpes'])
    expect(s.filters.geographic).toBe('80021')
  })

  it('restaure l’ordre + la visibilité des stats depuis ?stats=', () => {
    const s = mountWithSearch('?stats=phenologie,fiche.kpi')
    expect(s.statsOrder).toEqual(['phenologie', 'fiche.kpi'])
    expect(s.visibleStats).toEqual({ phenologie: true, 'fiche.kpi': true })
  })

  it('restoreFromUrl absent ⇒ aucune lecture URL (état vide même avec ?mois=)', () => {
    window.history.replaceState({}, '', '/espece/60585?mois=5')
    let captured: { filters: FicheFilterState } | null = null
    render(
      <FicheStoreProvider>
        <Probe onState={(s) => { captured = s }} />
      </FicheStoreProvider>,
    )
    expect(captured!.filters.temporal).toBeNull()
  })

  it('option explicite PRIME sur la restauration (échappatoire tests)', () => {
    const explicit: FicheFilterState = {
      temporal: 9, geographic: null, annee: null, selectedAnnees: [],
      taxo: null, listeRouge: null, statutReglementaire: null,
    }
    const s = mountWithSearch('?mois=5', { filters: explicit })
    expect(s.filters.temporal).toBe(9)
  })
})
