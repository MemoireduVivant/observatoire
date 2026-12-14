// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` (AC1, AC5, AC16) : le territoire en disposition
 * `lateral` rend par sections même avec `titres: 'sommaire'`, et l'accordéon actif ne monte que les
 * sections déjà ouvertes, n'en montre qu'une, et laisse les groupes de racine à leur rang.
 */
import React, { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
const montages = vi.hoisted(() => ({ carte: 0 }))
vi.mock('@/components/ObsMap', () => ({
  default: function CarteSimulee() {
    useEffect(() => { montages.carte++ }, [])
    return <div data-testid="obs-map" />
  },
}))
vi.mock('@/components/dashboards/GroupBubble', () => ({ default: () => <div data-testid="group-bubble" /> }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { PreviewProvider } from '../PreviewProvider'
import { PRESENTATION_PAR_DEFAUT, deriverDispositif, type Bloc, type Disposition } from '@/lib/layoutConfig'
import { STATS_REGISTRY, type StatsKeys } from '@/lib/statsRegistry'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'

const CODE = '80021'
const ETAT_INITIAL = useAppStore.getState()
const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const section = (id: string, titre: string, cles: string[]): Bloc => ({ type: 'section', id, titre, blocs: cles.map((cle) => ({ type: 'stat', cle })) })
const TOUT: ReadonlySet<string> = new Set(STATS_REGISTRY.map((s) => s.key))

const BLOCS: Bloc[] = [
  stat('groupes'),
  section('sec-flore01', 'Flore', ['phenologie', 'topEspeces']),
  section('sec-carte01', 'Carte', ['cartePointages']),
  section('sec-statuts', 'Statuts', ['listesRouges']),
]
const ALLUMEES = ['groupes', 'phenologie', 'topEspeces', 'cartePointages', 'listesRouges']

function accordeon(montees: readonly string[], ouverte: string): AccordeonPage {
  return {
    actif: true,
    interrupteur: true,
    uneALaFois: true,
    ouverte,
    ligneChangement: null,
    ligneImpression: 'Section imprimée : Flore. Autres sections : Carte, Statuts.',
    doitMonter: (id) => montees.includes(id) || id === ouverte,
    estVisible: (id) => id === ouverte,
    voisines: () => ({ precedente: null, suivante: null }),
    ouvrirParGeste: vi.fn(),
    basculerInterrupteur: vi.fn(),
    envelopperBascule: (b) => b,
  }
}

function monter(disposition: Disposition, acc?: AccordeonPage) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    adminLayoutTerritoire: { blocs: BLOCS as never, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, disposition, titres: 'sommaire' }, origine: 'reglee' },
  })
  useAppStore.getState().setStatsFromURL(ALLUMEES as StatsKeys[])
  return render(
    <PreviewProvider valeur="brouillon">
      <ZoneDashboards sectionDe={deriverDispositif({ blocs: BLOCS as never }).sectionDe} codeZone={CODE} type="com" catalogue={TOUT} pilotables={TOUT} accordeon={acc} />
    </PreviewProvider>,
  )
}

const groupe = (c: HTMLElement, id: string) =>
  Array.from(c.querySelectorAll<HTMLElement>('[data-groupe-page]')).find((n) => n.getAttribute('data-groupe-page') === id) ?? null

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
  montages.carte = 0
})

describe('ZoneDashboards en disposition lateral', () => {
  it('AC1 : lateral rend par sections même avec titres « sommaire »', () => {
    const { container } = monter('lateral')
    expect(groupe(container, 'sec-flore01')).not.toBeNull()
    expect(container.querySelectorAll('[data-section-entete]').length).toBeGreaterThan(0)
  })

  it('AC16 : classique avec titres « sommaire » reste en flux', () => {
    const { container } = monter('classique')
    expect(container.querySelector('[data-groupe-page]')).toBeNull()
  })

  it('AC5 : seule la section ouverte est visible ; jamais ouverte, pas montée ; racine à son rang', () => {
    const { container } = monter('lateral', accordeon(['sec-carte01'], 'sec-flore01'))
    const flore = groupe(container, 'sec-flore01')!
    const carte = groupe(container, 'sec-carte01')!
    expect(flore.hidden).toBe(false)
    expect(carte.hidden).toBe(true)
    expect(groupe(container, 'sec-statuts')).toBeNull()
    // La racine reste montée et visible, en tête (son rang du layout).
    const premiers = Array.from(container.querySelectorAll('[data-groupe-page]')).map((n) => n.getAttribute('data-groupe-page'))
    expect(premiers[0]).toMatch(/^racine:/)
    expect(premiers).toEqual([premiers[0], 'sec-flore01', 'sec-carte01'])
  })

  it('une section jamais ouverte ne monte pas sa carte (MapLibre) ; ouverte une fois, elle reste montée', () => {
    monter('lateral', accordeon([], 'sec-flore01'))
    expect(montages.carte).toBe(0)
    const { container } = monter('lateral', accordeon(['sec-carte01'], 'sec-flore01'))
    expect(montages.carte).toBe(1)
    expect(groupe(container, 'sec-carte01')!.hidden).toBe(true)
  })

  it('la ligne d’impression est en tête de la zone', () => {
    const { container } = monter('lateral', accordeon([], 'sec-flore01'))
    expect(container.querySelector('[data-ligne-impression]')!.textContent).toBe('Section imprimée : Flore. Autres sections : Carte, Statuts.')
  })
})
