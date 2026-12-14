// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-3-ancres` (D3-3) : sous 1024 px, l'orchestrateur joue l'`ancrePetit` de
 * l'étape (l'élément du bureau vit dans un tiroir) ; au large, l'ancre du bureau.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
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
          {
            id: 'filtres',
            forme: 'bulle',
            ancre: 'visite-test-1',
            action: 'Ouvrez les filtres.',
            attente: { type: 'clic', ancre: 'visite-test-1' },
            ancrePetit: { ancre: 'visite-test-2', action: 'Ouvrez la liste et les filtres.' },
          },
          { id: 'fin', forme: 'bulle', ancre: 'visite-test-3', action: 'Regardez.', attente: { type: 'jaiVu' } },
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
  return { dernier: () => affichages[affichages.length - 1] }
}

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
})

describe('visites · orchestrateur · ancrePetit', () => {
  it('au large, la bulle vise l’ancre du bureau et sa consigne', async () => {
    etat.gabarit = 'large'
    const bureau = poserAncre('visite-test-1')
    poserAncre('visite-test-2')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.cible).toBe(bureau))
    expect(dernier().bulle.titre).toBe('Ouvrez les filtres.')
  })

  it.each(['petit', 'moyen'] as const)('en %s, la bulle vise l’ancre étroite, et le clic y fait avancer', async (g) => {
    etat.gabarit = g
    const bureau = poserAncre('visite-test-1')
    const tiroir = poserAncre('visite-test-2')
    poserAncre('visite-test-3')
    const { dernier } = lancer()
    await waitFor(() => expect(dernier()?.cible).toBe(tiroir))
    expect(dernier().bulle.titre).toBe('Ouvrez la liste et les filtres.')

    // Le clic sur l'élément du bureau (caché en vrai) ne fait pas avancer ; celui du tiroir, si.
    act(() => bureau.click())
    expect(dernier().bulle.titre).toBe('Ouvrez la liste et les filtres.')
    act(() => tiroir.click())
    await waitFor(() => expect(dernier().bulle.titre).toBe('Regardez.'))
  })
})
