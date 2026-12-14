// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le territoire en mode page (story `backlog-sommaire-13a-titres-dans-la-page-rendu`) : un groupe par
 * section et par suite de racine, son en-tête, UNE grille par groupe (AC9), « Tout effacer » sur
 * `masquerStats` (AC7), noms distincts (AC12), aucun remontage gratuit (AC18). Le verrou en deux
 * temps (AC19) est retiré par la story 13b : le mode page se sert en public comme en aperçu.
 */
import React, { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
const montages = vi.hoisted(() => ({ GroupBubble: 0 }))
vi.mock('@/components/dashboards/GroupBubble', () => ({
  default: function GroupBubbleSimule() {
    useEffect(() => { montages.GroupBubble++ }, [])
    return <div data-testid="group-bubble" />
  },
}))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { PreviewProvider } from '../PreviewProvider'
import { track } from '@/lib/analytics/track'
import { PRESENTATION_PAR_DEFAUT, deriverDispositif, type Bloc } from '@/lib/layoutConfig'
import type { StatsKeys } from '@/lib/statsRegistry'

const CODE = '80021'
const ETAT_INITIAL = useAppStore.getState()

const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const section = (id: string, titre: string, cles: string[]): Bloc => ({ type: 'section', id, titre, blocs: cles.map((cle) => ({ type: 'stat', cle })) })

/** Racine [groupes], section Flore [phenologie, topEspeces], section Statuts [listesRouges], racine [accumulationCurve]. */
const BLOCS: Bloc[] = [
  stat('groupes'),
  section('sec-aaaaaa', 'Flore', ['phenologie', 'topEspeces']),
  section('sec-bbbbbb', 'Statuts', ['listesRouges']),
  stat('accumulationCurve'),
]
const PILOTABLES: ReadonlySet<string> = new Set(['groupes', 'phenologie', 'topEspeces', 'listesRouges', 'accumulationCurve'])

function monter(opts: { apercu?: boolean; statsOrder?: string[]; blocs?: Bloc[] } = {}) {
  const blocs = opts.blocs ?? BLOCS
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    adminLayoutTerritoire: { blocs: blocs as never, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres: 'page', ordre: 'admin' }, origine: 'reglee' },
  })
  useAppStore.getState().setStatsFromURL((opts.statsOrder ?? ['groupes', 'phenologie', 'topEspeces', 'listesRouges', 'accumulationCurve']) as StatsKeys[])
  const arbre = <ZoneDashboards sectionDe={deriverDispositif({ blocs: blocs as never }).sectionDe} codeZone={CODE} type="com" pilotables={PILOTABLES} />
  return render(opts.apercu === false ? arbre : <PreviewProvider valeur="brouillon">{arbre}</PreviewProvider>)
}

const clesDe = (el: Element) => Array.from(el.querySelectorAll('[data-chart-key]')).map((n) => n.getAttribute('data-chart-key'))

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
  montages.GroupBubble = 0
  vi.mocked(track).mockClear()
})

describe('AC19, puis story 13b (AC1) : le verrou est retiré', () => {
  it('public : une valeur « page » en base rend le mode page, comme en aperçu', () => {
    const { container } = monter({ apercu: false })
    expect(container.querySelectorAll('[data-section-entete]').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('[data-groupe-affiche]')).toHaveLength(4)
  })

  it('aperçu : la même valeur rend le mode page', () => {
    const { container } = monter()
    expect(container.querySelectorAll('[data-section-entete]').length).toBeGreaterThan(0)
  })
})

describe('AC3, AC9, AC10 : un groupe, un en-tête, une grille', () => {
  it('quatre groupes dans l’ordre du layout, une grille chacun, les sections en <section>', () => {
    const { container } = monter()
    const groupes = Array.from(container.querySelectorAll('[data-groupe-page]'))
    expect(groupes.map((g) => g.getAttribute('data-groupe-page'))).toEqual(['racine:groupes', 'sec-aaaaaa', 'sec-bbbbbb', 'racine:accumulationCurve'])
    expect(groupes.map((g) => g.tagName)).toEqual(['DIV', 'SECTION', 'SECTION', 'DIV'])
    for (const g of groupes) expect(g.querySelectorAll('.grid')).toHaveLength(1)
    expect(groupes.map(clesDe)).toEqual([['groupes'], ['phenologie', 'topEspeces'], ['listesRouges'], ['accumulationCurve']])
    expect(screen.getByRole('region', { name: 'Flore' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Statuts' })).toBeTruthy()
  })

  it('le half orphelin d’un groupe prend la pleine largeur dans son groupe, jamais à côté d’un autre groupe', () => {
    const { container } = monter()
    const pleine = (cle: string) => container.querySelector(`[data-chart-key="${cle}"]`)!.closest('.container-hover-safe')!.className.includes('lg:col-span-2')
    expect(pleine('groupes')).toBe(true)
    expect(pleine('listesRouges')).toBe(true)
    expect(pleine('phenologie')).toBe(false)
    expect(pleine('topEspeces')).toBe(false)
  })

  it('le groupe sans titre qui suit une section porte un h2 masqué « Autres statistiques »', () => {
    const { container } = monter()
    const fin = container.querySelector('[data-groupe-page="racine:accumulationCurve"]')!
    expect(within(fin as HTMLElement).getByRole('heading', { level: 2, name: 'Autres statistiques' }).className).toContain('sr-only')
    const tete = container.querySelector('[data-groupe-page="racine:groupes"]')!
    expect(within(tete as HTMLElement).queryByRole('heading', { level: 2 })).toBeNull()
  })

  it('une section dont tout est éteint garde son en-tête et ses pilules', () => {
    const { container } = monter({ statsOrder: ['groupes'] })
    const flore = container.querySelector('[data-groupe-page="sec-aaaaaa"]') as HTMLElement
    expect(within(flore).getByRole('heading', { level: 2, name: 'Flore' })).toBeTruthy()
    expect(within(flore).getAllByTestId('sommaire-pilule')).toHaveLength(2)
  })
})

describe('AC11, AC12 : couverture et noms distincts', () => {
  it('chaque clé pilotable a exactement une pilule dans la page', () => {
    const { container } = monter()
    const cles = Array.from(container.querySelectorAll('[data-testid="sommaire-pilule"]')).map((p) => p.getAttribute('data-stat-key'))
    expect(new Set(cles).size).toBe(cles.length)
    expect(new Set(cles)).toEqual(PILOTABLES)
  })

  it('aucun doublon parmi les noms des rangées et des boutons « Tout effacer »', () => {
    monter()
    const noms = [
      ...screen.getAllByRole('group').map((g) => g.getAttribute('aria-label')).filter((n) => n?.includes('tatistiques')),
      ...screen.getAllByRole('button', { name: /^Tout effacer/ }).map((b) => b.getAttribute('aria-label')),
    ]
    expect(noms.length).toBeGreaterThan(4)
    expect(new Set(noms).size).toBe(noms.length)
    expect(noms.some((n) => /graphique/i.test(n ?? ''))).toBe(false)
  })
})

describe('AC7, « Tout effacer » consomme masquerStats', () => {
  it('un appel avec les clés du groupe, aucun track(), les autres groupes intacts, focus sur la première pilule', () => {
    const reel = useAppStore.getState().masquerStats
    const espion = vi.fn(reel)
    useAppStore.setState({ masquerStats: espion })
    const { container } = monter()
    vi.mocked(track).mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Flore' }))
    expect(espion).toHaveBeenCalledTimes(1)
    expect(espion).toHaveBeenCalledWith(['phenologie', 'topEspeces'])
    expect(track).not.toHaveBeenCalled()
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'listesRouges', 'accumulationCurve'])
    const flore = container.querySelector('[data-groupe-page="sec-aaaaaa"]') as HTMLElement
    expect(document.activeElement).toBe(within(flore).getAllByTestId('sommaire-pilule')[0])
  })
})

describe('AC18, pas de remontage gratuit', () => {
  it('masquer un graphique d’un autre groupe, ou « Tout effacer » ailleurs, ne remonte pas celui de la racine', async () => {
    monter()
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(montages.GroupBubble).toBe(1)
    act(() => useAppStore.getState().toggleStatVisibility('listesRouges'))
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Flore' })) })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(montages.GroupBubble).toBe(1)
  })
})
