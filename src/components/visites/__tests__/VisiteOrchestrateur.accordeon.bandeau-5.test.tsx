// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` (D5-12, AC14) : pendant une visite guidée, sur une
 * page en accordéon, toutes les sections sont montées (la cible d'une étape peut être une carte
 * d'une section fermée) ; la fin et l'abandon les relâchent. Même harnais que
 * `VisiteOrchestrateur.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { CLE_FAITES, CLE_PROGRESSION, DELAI_ANCRE_MS, MESSAGE_CALQUE_A_FERMER } from '@/lib/visites/constantes'
import type { BulleVisite, RappelsRendu, RenduEtiquette } from '@/lib/visites/rendu'

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: '/territoires/' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../renduDriver', () => ({ creerRenduDriver: () => { throw new Error('rendu réel interdit ici') } }))

import VisiteOrchestrateur from '../VisiteOrchestrateur'

const ETAT_STORE_INITIAL = useAppStore.getState()

function renduFactice() {
  const affichages: { bulle: BulleVisite; cible: Element | null; rappels: RappelsRendu }[] = []
  const rendu: RenduEtiquette = {
    afficher: vi.fn((bulle, cible, rappels) => {
      affichages.push({ bulle, cible, rappels })
    }),
    masquer: vi.fn(),
    detruire: vi.fn(),
  }
  return { rendu, affichages, dernier: () => affichages[affichages.length - 1] }
}

function poserAncre(ancre: string, tag = 'button') {
  const el = document.createElement(tag)
  el.setAttribute('data-tour', ancre)
  el.textContent = ancre
  el.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
  document.body.appendChild(el)
  return el
}

function lancer(etape = 0, parcours = 'moteur', retour?: string) {
  const f = renduFactice()
  const onFin = vi.fn()
  const naviguer = vi.fn<(href: string) => void>()
  const vue = render(
    <VisiteOrchestrateur
      instance="__test__"
      progression={{ parcours, etape, demarreeLe: '2026-11-04T09:00:00.000Z', ...(retour ? { retour } : {}) }}
      onFin={onFin}
      fabriqueRendu={() => f.rendu}
      naviguerPleinePage={naviguer}
    />,
  )
  return { ...f, onFin, naviguer, vue }
}

import { useAccordeonStore } from '@/store/accordeonStore'

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
  window.localStorage.clear()
  useAppStore.setState(ETAT_STORE_INITIAL, true)
  useAccordeonStore.setState({ actif: false, toutMonter: false, exports: 0 })
  nav.push.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('visites · accordéon des sections (backlog-bandeau-5)', () => {
  it('accordéon actif : la visite monte toutes les sections, le démontage les relâche', async () => {
    useAccordeonStore.setState({ actif: true })
    poserAncre('visite-test-1')
    const { dernier, vue } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(useAccordeonStore.getState().toutMonter).toBe(true)
    expect(useAccordeonStore.getState().exports).toBe(1)
    vue.unmount()
    expect(useAccordeonStore.getState().toutMonter).toBe(false)
    expect(useAccordeonStore.getState().exports).toBe(0)
  })

  it('quitter la visite relâche les sections', async () => {
    useAccordeonStore.setState({ actif: true })
    poserAncre('visite-test-1')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    act(() => dernier().rappels.quitter())
    await waitFor(() => expect(useAccordeonStore.getState().toutMonter).toBe(false))
  })

  it('hors accordéon : aucun appel', async () => {
    poserAncre('visite-test-1')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('un'))
    expect(useAccordeonStore.getState().exports).toBe(0)
  })
})
