// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30) : l'étape qui porte
 * `precharger` demande les données de la page suivante quand elle s'affiche, une fois.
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
const precharges = vi.hoisted(() => ({ appels: [] as unknown[] }))
vi.mock('@/lib/visites/prechargement', () => ({ prechargerDonnees: async (p: unknown) => void precharges.appels.push(p) }))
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
          {
            id: 'accueil',
            forme: 'bulle',
            ancre: 'visite-test-1',
            action: 'Lisez.',
            attente: { type: 'jaiVu' },
            precharger: { type: 'territoire', typeZone: 'pnr', code: 'PNR_X' },
          },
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

describe('visites · orchestrateur · précharger (backlog-visites-13)', () => {
  it('la bulle affichée demande les données de la page suivante', async () => {
    precharges.appels = []
    poserAncre('visite-test-1')
    poserAncre('visite-test-2')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.bulle.etapeId).toBe('accueil'))
    expect(precharges.appels).toEqual([{ type: 'territoire', typeZone: 'pnr', code: 'PNR_X' }])
  })
})
