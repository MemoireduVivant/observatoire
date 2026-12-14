// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La grille territoire lit les groupes de l'affichage, jamais `statsOrder` (story
 * `backlog-sommaire-11b-affichage-replie-store-brut`, AC3, AC4, AC6).
 *
 * Le store garde l'ordre de clic brut ; la grille replie. Scène du retrait (AC3, Q11-1) : clics H1,
 * H2, F, H3, puis retrait de H2. Le store tient H1, F, H3 ; la grille rend H1, H3, F : le DOM, donc
 * la tabulation, suit l'ordre visuel que `lg:grid-flow-dense` donnait déjà sur ordinateur.
 */
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { PRESENTATION_PAR_DEFAUT, type Bloc, type LayoutMondePublic } from '@/lib/layoutConfig'
import type { StatsKeys } from '@/lib/statsRegistry'
import { DISPOSITIF_SANS_SECTION } from '@/test/dispositifFixture'

const CODE = '80021'
const ETAT_INITIAL = useAppStore.getState()

function monter() {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
  })
  return render(<ZoneDashboards sectionDe={DISPOSITIF_SANS_SECTION.sectionDe} codeZone={CODE} type="com" />)
}

const clesRendues = (c: HTMLElement) => Array.from(c.querySelectorAll('[data-chart-key]')).map((n) => n.getAttribute('data-chart-key'))
const largeurDe = (c: HTMLElement, cle: string) =>
  c.querySelector(`[data-chart-key="${cle}"]`)!.closest('.container-hover-safe')!.className.includes('lg:col-span-2') ? 'pleine' : 'demi'
const grilles = (c: HTMLElement) => c.querySelectorAll('[data-groupe-affiche]')

function cliquer(cles: string[]) {
  for (const cle of cles) useAppStore.getState().toggleStatVisibility(cle as StatsKeys)
}

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
  useAppStore.getState().clearAllStats()
})

describe('AC3, scène du retrait : le store brut, la grille repliée', () => {
  it('clics H1, H2, F, H3, retrait de H2 : le store tient H1, F, H3, la grille rend H1, H3, F', () => {
    cliquer(['groupes', 'phenologie', 'accumulationCurve', 'topEspeces', 'phenologie'])
    expect(useAppStore.getState().statsOrder).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])

    const { container } = monter()
    expect(clesRendues(container)).toEqual(['groupes', 'topEspeces', 'accumulationCurve'])
    expect(largeurDe(container, 'groupes')).toBe('demi')
    expect(largeurDe(container, 'topEspeces')).toBe('demi')
    expect(largeurDe(container, 'accumulationCurve')).toBe('pleine')
  })

  it('un half seul reste en pleine largeur, à sa place', () => {
    cliquer(['groupes', 'accumulationCurve'])
    const { container } = monter()
    expect(clesRendues(container)).toEqual(['groupes', 'accumulationCurve'])
    expect(largeurDe(container, 'groupes')).toBe('pleine')
  })
})

describe('AC6, mode page (verrou retiré par la story 13b)', () => {
  const section = (id: string, cles: string[]): Bloc => ({ type: 'section', id, titre: id, blocs: cles.map((cle) => ({ type: 'stat', cle })) })
  const monde = (titres: 'page' | 'sommaire'): LayoutMondePublic<'territoire'> => ({
    blocs: [section('sec-aaaaaa', ['groupes']), section('sec-bbbbbb', ['accumulationCurve', 'topEspeces'])],
    presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres },
    origine: 'reglee',
  })

  it('un layout `titres: page` rend une grille par section, sur le chemin public, repliée dans chaque section', () => {
    useAppStore.setState({ adminLayoutTerritoire: monde('page') })
    cliquer(['groupes', 'accumulationCurve', 'topEspeces'])
    const { container } = monter()
    expect(grilles(container)).toHaveLength(2)
    // Plus de repli global : `topEspeces` reste dans sa section, il ne rejoint jamais `groupes`.
    expect(clesRendues(container)).toEqual(['groupes', 'accumulationCurve', 'topEspeces'])
  })
})
