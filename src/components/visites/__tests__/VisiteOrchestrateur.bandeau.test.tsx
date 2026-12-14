// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-11-telephone-bandeau` (D11-4, AC5) : au doigt, l'étape « Cliquez sur mai »
 * se remplit par le bouton du bandeau de l'étiquette tactile, qui rejoue le MÊME `onSelect` que le
 * clic souris. Le cycle entier : toucher le point, le bandeau s'ouvre sans filtrer, l'étape attend ;
 * « Filtrer sur Mai » pose le filtre par la traduction du conteneur, l'attente `store` est remplie.
 *
 * Le point de mai rejoue la chaîne de `PhenoLine` (conteneur) et `PhenoLinePresentation`
 * (`surSelection`), sans Nivo : `useEtiquetteTactile`, `chartSelectionToInteraction`,
 * `useChartInteractions().handleChartClick`. Parcours de test `resultat`
 * (`src/content/visites/__fixtures__/test.tsx`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useAppStore } from '@/store/useAppStore'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { useChartInteractions } from '@/hooks/useChartInteractions'
import { chartSelectionToInteraction } from '@/components/dashboards/presentation/translators'
import type { ChartSelection } from '@/components/dashboards/presentation/types'
import { isValueInFilter } from '@/utils/filterHelpers'
import { CLE_PROGRESSION } from '@/lib/visites/constantes'
import type { BulleVisite, RappelsRendu, RenduEtiquette } from '@/lib/visites/rendu'

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: '/territoires/' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../renduDriver', () => ({ creerRenduDriver: () => { throw new Error('rendu réel interdit ici') } }))

import VisiteOrchestrateur from '../VisiteOrchestrateur'
import BandeauEtiquette from '@/components/ui/BandeauEtiquette'

const ETAT_STORE_INITIAL = useAppStore.getState()

/** Le point de mai d'une phénologie territoire : la chaîne réelle, sans le dessin de Nivo. */
function PointDeMai({ surClic }: { surClic: () => void }) {
  const selectedMois = useAppStore((s) => s.filters.selectedMois)
  const etiquette = useEtiquetteTactile(selectedMois)
  const { handleChartClick } = useChartInteractions()
  const onSelect = (sel: ChartSelection) => {
    const interaction = chartSelectionToInteraction(sel)
    if (interaction) handleChartClick(interaction)
  }
  return (
    <div data-tour="visite-test-1" {...etiquette.racineProps}>
      <button
        type="button"
        data-testid="mai"
        onClick={() => {
          surClic()
          etiquette.surSelection({
            sel: { dim: 'mois', value: 5 },
            libelle: 'Mai',
            contenu: { color: '#8B4513', label: 'Mai', value: 12, unit: 'observation(s)' },
            onSelect,
          })
        }}
      />
    </div>
  )
}

function renduFactice() {
  const affichages: { bulle: BulleVisite; cible: Element | null; rappels: RappelsRendu }[] = []
  const rendu: RenduEtiquette = {
    afficher: vi.fn((bulle, cible, rappels) => {
      affichages.push({ bulle, cible, rappels })
    }),
    masquer: vi.fn(),
    detruire: vi.fn(),
  }
  return { rendu, dernier: () => affichages[affichages.length - 1] }
}

const maiPose = () => isValueInFilter(useAppStore.getState().filters.selectedMois, 5)

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
  window.localStorage.clear()
  useAppStore.setState(ETAT_STORE_INITIAL, true)
  useEtiquetteTactileStore.setState({ ouverte: null })
  nav.push.mockClear()
})

describe('visites · au doigt, l’attente de l’étape se remplit par le bouton du bandeau (AC5)', () => {
  it('toucher mai ouvre le bandeau sans filtrer ; « Filtrer sur Mai » rejoue le geste et l’étape avance', async () => {
    const clicsSurLePoint = vi.fn()
    const f = renduFactice()
    render(
      <>
        <PointDeMai surClic={clicsSurLePoint} />
        <BandeauEtiquette />
        <VisiteOrchestrateur
          instance="__test__"
          progression={{ parcours: 'resultat', etape: 0, demarreeLe: '2026-11-04T09:00:00.000Z' }}
          onFin={vi.fn()}
          fabriqueRendu={() => f.rendu}
          naviguerPleinePage={vi.fn()}
        />
      </>,
    )
    // Le point est visible pour la recherche de la cible (jsdom n'a pas de mise en page).
    screen.getByTestId('mai').parentElement!.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai'))
    // D11-3 : une attente `store` peut passer par le bandeau.
    expect(f.dernier().bulle.gesteParEtiquette).toBe(true)

    // Le doigt touche mai : le bandeau s'ouvre, rien n'est filtré, l'étape attend.
    const point = screen.getByTestId('mai')
    fireEvent.pointerDown(point, { pointerType: 'touch', clientX: 5, clientY: 5 })
    fireEvent.click(point)
    const bouton = await screen.findByRole('button', { name: 'Filtrer sur Mai' })
    expect(maiPose()).toBe(false)
    expect(f.dernier().bulle.etapeId).toBe('mai')

    // Le bouton du bandeau : le même `onSelect`, jamais un clic rejoué sur le point.
    act(() => { fireEvent.click(bouton) })
    expect(maiPose()).toBe(true)
    expect(clicsSurLePoint).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: /^Étiquette : / })).toBeNull()
    // L'attente `mois-mai-pose` est remplie : la visite quitte l'étape du geste.
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem(CLE_PROGRESSION) ?? 'null')?.etape).toBe(1))
  })

  it('bandeau fermé sans filtrer : l’étape n’avance pas', async () => {
    const f = renduFactice()
    render(
      <>
        <PointDeMai surClic={() => {}} />
        <BandeauEtiquette />
        <VisiteOrchestrateur
          instance="__test__"
          progression={{ parcours: 'resultat', etape: 0, demarreeLe: '2026-11-04T09:00:00.000Z' }}
          onFin={vi.fn()}
          fabriqueRendu={() => f.rendu}
          naviguerPleinePage={vi.fn()}
        />
      </>,
    )
    screen.getByTestId('mai').parentElement!.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList
    await waitFor(() => expect(f.dernier()?.bulle.etapeId).toBe('mai'))
    const point = screen.getByTestId('mai')
    fireEvent.pointerDown(point, { pointerType: 'touch', clientX: 5, clientY: 5 })
    fireEvent.click(point)
    fireEvent.click(await screen.findByRole('button', { name: /^Fermer l.étiquette Mai$/ }))
    await new Promise((r) => setTimeout(r, 50))
    expect(maiPose()).toBe(false)
    expect(f.dernier().bulle.etapeId).toBe('mai')
  })
})
