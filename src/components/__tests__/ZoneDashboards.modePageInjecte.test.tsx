// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le rendu par groupe, prouvé sur le mode page INJECTÉ (story
 * `backlog-sommaire-11b-affichage-replie-store-brut`, AC7, R11-6).
 *
 * Une grille par groupe, et la pleine largeur de l'orphelin calculée dans le groupe, jamais sur la
 * page. Le verrou du chemin public, que ce fichier ouvrait pour lui seul, est retiré par la story
 * `backlog-sommaire-13b` : le mode page se sert tel quel.
 */
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { PRESENTATION_PAR_DEFAUT, type Bloc } from '@/lib/layoutConfig'
import type { StatsKeys } from '@/lib/statsRegistry'
import { DISPOSITIF_SANS_SECTION } from '@/test/dispositifFixture'

const CODE = '80021'
const ETAT_INITIAL = useAppStore.getState()

const section = (id: string, cles: string[]): Bloc => ({ type: 'section', id, titre: id, blocs: cles.map((cle) => ({ type: 'stat', cle })) })

function monter(blocs: Bloc[], ordre: 'admin' | 'visiteur', statsOrder: string[]) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    adminLayoutTerritoire: { blocs, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres: 'page', ordre }, origine: 'reglee' },
  })
  useAppStore.getState().setStatsFromURL(statsOrder as StatsKeys[])
  return render(<ZoneDashboards sectionDe={DISPOSITIF_SANS_SECTION.sectionDe} codeZone={CODE} type="com" />)
}

/** Les clés de chaque grille, dans l'ordre du DOM. */
function grilles(c: HTMLElement): string[][] {
  return Array.from(c.querySelectorAll('[data-groupe-affiche]')).map((g) =>
    Array.from(g.querySelectorAll('[data-chart-key]')).map((n) => n.getAttribute('data-chart-key')!),
  )
}
const pleine = (c: HTMLElement, cle: string) =>
  c.querySelector(`[data-chart-key="${cle}"]`)!.closest('.container-hover-safe')!.className.includes('lg:col-span-2')

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
})

describe('AC7, rendu par groupe sur le mode page injecté', () => {
  it('témoin A/B : section A [H1], section B [H2] ⇒ deux grilles, deux orphelins en pleine largeur, jamais côte à côte', () => {
    const { container } = monter([section('sec-aaaaaa', ['groupes']), section('sec-bbbbbb', ['topEspeces'])], 'admin', ['groupes', 'topEspeces'])
    expect(grilles(container)).toEqual([['groupes'], ['topEspeces']])
    expect(pleine(container, 'groupes')).toBe(true)
    expect(pleine(container, 'topEspeces')).toBe(true)
  })

  it('(h) : A [HA], B [F_B, H_B], clics HA, F_B, H_B, ordre visiteur ⇒ B rend F_B puis H_B', () => {
    const { container } = monter(
      [section('sec-aaaaaa', ['groupes']), section('sec-bbbbbb', ['accumulationCurve', 'topEspeces'])],
      'visiteur',
      ['groupes', 'accumulationCurve', 'topEspeces'],
    )
    expect(grilles(container)).toEqual([['groupes'], ['accumulationCurve', 'topEspeces']])
    expect(pleine(container, 'groupes')).toBe(true)
    expect(pleine(container, 'topEspeces')).toBe(true)
  })

  it('une paire de half dans un groupe reste en demi-largeur', () => {
    const { container } = monter(
      [section('sec-aaaaaa', ['groupes', 'topEspeces']), section('sec-bbbbbb', ['accumulationCurve'])],
      'admin',
      ['groupes', 'accumulationCurve', 'topEspeces'],
    )
    expect(grilles(container)).toEqual([['groupes', 'topEspeces'], ['accumulationCurve']])
    expect(pleine(container, 'groupes')).toBe(false)
    expect(pleine(container, 'topEspeces')).toBe(false)
  })
})
