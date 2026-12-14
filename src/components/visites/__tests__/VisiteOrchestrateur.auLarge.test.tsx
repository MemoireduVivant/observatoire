// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-13-retours-2026-10-29` (D13-6) : une étape `auLargeSeulement` vise un
 * élément que le gabarit étroit ne rend pas (le cadre du taxon de `/especes`, mode Tableau). Sous
 * 1024 px, l'orchestrateur la passe sans l'afficher ; au large, elle se joue.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import type { Gabarit } from '@/hooks/useGabarit'
import type { VisitesInstance } from '@/lib/visites/types'
import type { BulleVisite, RenduEtiquette } from '@/lib/visites/rendu'

const etat = vi.hoisted(() => ({ gabarit: 'large' as Gabarit | null }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/especes/',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => etat.gabarit }))
vi.mock('../renduDriver', () => ({ creerRenduDriver: () => { throw new Error('rendu réel interdit ici') } }))
vi.mock('@/content/visites', () => ({
  chargerVisites: async (): Promise<VisitesInstance> => ({
    slug: 'essai',
    liaisons: {},
    parcours: [
      {
        id: 'p',
        titre: 'Essai',
        dureeMin: 1,
        depart: '/especes/',
        etapes: [
          { id: 'cadre', forme: 'bulle', ancre: 'visite-test-1', action: 'Lisez.', attente: { type: 'jaiVu' }, auLargeSeulement: true },
          { id: 'fin', forme: 'bulle', ancre: 'visite-test-2', action: 'Regardez.', attente: { type: 'jaiVu' } },
        ],
      },
    ],
  }),
}))

import VisiteOrchestrateur from '../VisiteOrchestrateur'

function poserAncre(ancre: string) {
  const el = document.createElement('button')
  el.setAttribute('data-tour', ancre)
  el.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
  document.body.appendChild(el)
  return el
}

function lancer() {
  const affichages: { bulle: BulleVisite; cible: Element | null }[] = []
  const rendu: RenduEtiquette = {
    afficher: vi.fn((bulle, cible) => void affichages.push({ bulle, cible })),
    masquer: vi.fn(),
    detruire: vi.fn(),
  }
  render(
    <VisiteOrchestrateur
      instance="essai"
      progression={{ parcours: 'p', etape: 0, demarreeLe: '2026-11-04T09:00:00.000Z' }}
      onFin={vi.fn()}
      fabriqueRendu={() => rendu}
    />,
  )
  return { affichages, dernier: () => affichages[affichages.length - 1] }
}

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
})

describe('visites · orchestrateur · auLargeSeulement (backlog-visites-13, D13-6)', () => {
  it('au large, l’étape se joue', async () => {
    etat.gabarit = 'large'
    poserAncre('visite-test-1')
    poserAncre('visite-test-2')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('cadre'))
  })

  it('sous 1024 px, elle est passée sans être affichée, ni aveu « introuvable »', async () => {
    etat.gabarit = 'petit'
    poserAncre('visite-test-2')
    const { affichages, dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('fin'))
    expect(affichages.some((a) => a.bulle.etapeId === 'cadre')).toBe(false)
  })
})
