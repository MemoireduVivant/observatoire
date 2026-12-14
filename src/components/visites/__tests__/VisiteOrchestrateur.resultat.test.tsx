// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-10-etape-resultat` (D10-2, D10-5, D10-6, AC2, AC3) : après un geste qui
 * change la page, l'étape résultat attend que le changement soit peint, et ne s'avance que sur
 * « J'ai vu ». Parcours de test `resultat` (`src/content/visites/__fixtures__/test.tsx`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { CLE_PROGRESSION, DELAI_PRET_SECOURS_MS } from '@/lib/visites/constantes'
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

function poserAncre(ancre: string) {
  const el = document.createElement('button')
  el.setAttribute('data-tour', ancre)
  el.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
  document.body.appendChild(el)
  return el
}

function lancer(etape = 0) {
  const f = renduFactice()
  const vue = render(
    <VisiteOrchestrateur
      instance="__test__"
      progression={{ parcours: 'resultat', etape, demarreeLe: '2026-11-04T09:00:00.000Z' }}
      onFin={vi.fn()}
      fabriqueRendu={() => f.rendu}
      naviguerPleinePage={vi.fn()}
    />,
  )
  return { ...f, vue }
}

const clic = (filterKey: 'selectedMois' | 'selectedGroup2', value: number | string) =>
  act(() => useAppStore.getState().applyFilterEvent({ filterKey, value, source: 'test' }))
const territoireCharge = () => act(() => useAppStore.setState({ communeDataLoading: false, speciesData: new Map() }))
const progression = () => JSON.parse(window.sessionStorage.getItem(CLE_PROGRESSION) ?? 'null')
const etapesAffichees = (f: ReturnType<typeof renduFactice>) => f.affichages.map((a) => a.bulle.etapeId)

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
  window.localStorage.clear()
  useAppStore.setState(ETAT_STORE_INITIAL, true)
  nav.push.mockClear()
  poserAncre('visite-test-1')
  poserAncre('visite-test-2')
  poserAncre('visite-test-3')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('visites · orchestrateur, étape résultat (AC3)', () => {
  it('après mai, l’étape courante est le résultat, jamais les Amphibiens, tant que « J’ai vu » n’est pas cliqué', async () => {
    territoireCharge()
    const f = lancer()
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai'))

    clic('selectedMois', 5)
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai-resultat'))
    expect(progression().etape).toBe(1)
    // D10-5 : « J'ai vu » est là, tout de suite.
    expect(f.dernier().bulle.boutonJaiVu).toBe('jaiVu')

    // Le visiteur pose aussi les Amphibiens, ou reclique mai : l'étape résultat reste.
    clic('selectedGroup2', 'Amphibiens')
    clic('selectedMois', 5)
    clic('selectedMois', 5)
    await new Promise((r) => setTimeout(r, 50))
    expect(f.dernier().bulle.etapeId).toBe('mai-resultat')
    expect(etapesAffichees(f)).not.toContain('amphibiens')

    act(() => f.dernier().rappels.jaiVu())
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('amphibiens'))
  })
})

describe('visites · orchestrateur, attente de la page (D10-2, D10-6, AC2)', () => {
  it('signal faux : l’étape résultat n’est pas affichée et la bulle du geste est retirée ; signal vrai : elle l’est', async () => {
    const f = lancer()
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai'))
    const masquagesAvant = vi.mocked(f.rendu.masquer).mock.calls.length

    clic('selectedMois', 5)
    await waitFor(() => expect(progression()?.etape).toBe(1))
    await new Promise((r) => setTimeout(r, 50))
    expect(etapesAffichees(f)).toEqual(['mai'])
    // D10-6 : jamais l'ancienne bulle figée pendant l'attente.
    expect(vi.mocked(f.rendu.masquer).mock.calls.length).toBeGreaterThan(masquagesAvant)

    territoireCharge()
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai-resultat'))
  })

  it('le signal n’arrive jamais : l’étape s’affiche au délai de secours', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const f = lancer(1)
    // La préparation commence une fois le contenu chargé.
    await waitFor(() => expect(progression()?.etape).toBe(1))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DELAI_PRET_SECOURS_MS - 500)
    })
    expect(etapesAffichees(f)).toEqual([])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai-resultat'))
  })

  it('démontage pendant l’attente : rien ne s’affiche, l’étape n’avance pas', async () => {
    const f = lancer(1)
    await waitFor(() => expect(progression()?.etape).toBe(1))
    f.vue.unmount()
    territoireCharge()
    await new Promise((r) => setTimeout(r, 80))
    expect(f.rendu.afficher).not.toHaveBeenCalled()
    expect(progression()?.etape).toBe(1)
  })

  it('« Passer » tardif de la bulle du geste, pendant l’attente : l’étape résultat n’est pas sautée', async () => {
    const f = lancer()
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai'))
    const passerDuGeste = f.dernier().rappels.passer
    clic('selectedMois', 5)
    await waitFor(() => expect(progression()?.etape).toBe(1))
    // Au-delà de l'anti-rebond (500 ms).
    const horloge = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
    act(() => passerDuGeste())
    horloge.mockRestore()
    expect(progression().etape).toBe(1)
    expect(etapesAffichees(f)).toEqual(['mai'])

    territoireCharge()
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai-resultat'))
  })
})
