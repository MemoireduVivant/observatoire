// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le territoire en mode page, cas limites (story `backlog-sommaire-13b-titres-dans-la-page-cas-limites`) :
 * les trois cas vides (AC2 à AC5), `?lock=1` (AC6), la carte et les tables dans leur groupe (AC7), le
 * bandeau de chiffres selon `kpi_placement` (AC9).
 *
 * ⚠️ jsdom n'applique pas `:has()` : ici, l'ÉLIGIBILITÉ du cas 2 (`data-groupe-masquable`) ; le
 * masquage réel est prouvé au navigateur (`e2e/preview/titres-dans-la-page-13b.spec.ts`).
 */
import React, { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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
import { PRESENTATION_PAR_DEFAUT, deriverDispositif, type Bloc } from '@/lib/layoutConfig'
import { STATS_REGISTRY, type StatsKeys } from '@/lib/statsRegistry'

const CODE = '80021'
const ETAT_INITIAL = useAppStore.getState()

const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const section = (id: string, titre: string, cles: string[]): Bloc => ({ type: 'section', id, titre, blocs: cles.map((cle) => ({ type: 'stat', cle })) })

const TOUT: ReadonlySet<string> = new Set(STATS_REGISTRY.map((s) => s.key))

/** Racine [kpiCards, groupes], Flore [phenologie, topEspeces], Carte [cartePointages, listeEspeces], Statuts [listesRouges, listePatrimoniale]. */
const BLOCS: Bloc[] = [
  stat('kpiCards'),
  stat('groupes'),
  section('sec-flore', 'Flore', ['phenologie', 'topEspeces']),
  section('sec-carte', 'Carte', ['cartePointages', 'listeEspeces']),
  section('sec-statuts', 'Statuts', ['listesRouges', 'listePatrimoniale']),
]
const ALLUMEES = ['kpiCards', 'groupes', 'phenologie', 'topEspeces', 'cartePointages', 'listeEspeces', 'listesRouges', 'listePatrimoniale']

const TABLES = {
  listeEspeces: <div data-stat-key="listeEspeces" data-testid="table-especes" />,
  listePatrimoniale: <div data-stat-key="listePatrimoniale" data-testid="table-patrimoniale" />,
}

interface Options {
  statsOrder?: string[]
  blocs?: Bloc[]
  catalogue?: ReadonlySet<string>
  verrou?: boolean
  kpiEpingle?: boolean
}

function arbre(opts: Options) {
  const blocs = opts.blocs ?? BLOCS
  const catalogue = opts.catalogue ?? TOUT
  return (
    <PreviewProvider valeur="brouillon">
      <ZoneDashboards
        sectionDe={deriverDispositif({ blocs: blocs as never }).sectionDe}
        codeZone={CODE}
        type="com"
        kpiEpingle={opts.kpiEpingle}
        catalogue={catalogue}
        verrou={opts.verrou}
        pilotables={opts.verrou ? new Set() : catalogue}
        blocsHorsGrille={TABLES}
      />
    </PreviewProvider>
  )
}

function monter(opts: Options = {}) {
  const blocs = opts.blocs ?? BLOCS
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    adminLayoutTerritoire: { blocs: blocs as never, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres: 'page', ordre: 'admin' }, origine: 'reglee' },
  })
  useAppStore.getState().setStatsFromURL((opts.statsOrder ?? ALLUMEES) as StatsKeys[])
  return render(arbre(opts))
}

const groupe = (c: HTMLElement, id: string) => c.querySelector(`[data-groupe-page="${CSS.escape(id)}"]`) as HTMLElement | null
const pilulesDe = (el: HTMLElement) => Array.from(el.querySelectorAll('[data-testid="sommaire-pilule"]')).map((p) => p.getAttribute('data-stat-key'))

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
  montages.carte = 0
})

describe('AC2, cas 1 : une section sans stat au catalogue n’est pas rendue', () => {
  it('ni titre, ni pilules, ni ancre ; ses graphiques ne passent pas dans un autre groupe', () => {
    const catalogue = new Set([...TOUT].filter((k) => k !== 'phenologie' && k !== 'topEspeces'))
    const { container } = monter({ catalogue })
    expect(groupe(container, 'sec-flore')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Flore' })).toBeNull()
    expect(container.querySelector('[data-section-entete="sec-flore"]')).toBeNull()
  })
})

describe('AC3, cas 2 : l’éligibilité au masquage', () => {
  it('tout allumé : la section porte la marque que lit la règle CSS', () => {
    const { container } = monter()
    expect(groupe(container, 'sec-flore')!.hasAttribute('data-groupe-masquable')).toBe(true)
  })

  it('un membre éteint : jamais la marque (sinon sa pilule disparaîtrait avec la section)', () => {
    const { container } = monter({ statsOrder: ALLUMEES.filter((k) => k !== 'topEspeces') })
    expect(groupe(container, 'sec-flore')!.hasAttribute('data-groupe-masquable')).toBe(false)
  })
})

describe('AC4, cas 3 : tout éteint', () => {
  it('titre, pilules et la ligne « Aucune statistique affichée », sans consigne ni tiret cadratin', () => {
    const { container } = monter({ statsOrder: ALLUMEES.filter((k) => k !== 'phenologie' && k !== 'topEspeces') })
    const flore = groupe(container, 'sec-flore')!
    expect(within(flore).getByRole('heading', { level: 2, name: 'Flore' })).toBeTruthy()
    expect(pilulesDe(flore)).toEqual(['phenologie', 'topEspeces'])
    const ligne = flore.querySelector('[data-ligne-aucune-statistique]')!
    expect(ligne.textContent).toBe('Aucune statistique affichée')
    expect(flore.hasAttribute('data-groupe-masquable')).toBe(false)
  })

  it('aucune ligne sous une section allumée', () => {
    const { container } = monter()
    expect(container.querySelectorAll('[data-ligne-aucune-statistique]')).toHaveLength(0)
  })

  it('rallumer une pilule retire la ligne', () => {
    const { container } = monter({ statsOrder: ALLUMEES.filter((k) => k !== 'phenologie' && k !== 'topEspeces') })
    const flore = groupe(container, 'sec-flore')!
    fireEvent.click(within(flore).getAllByTestId('sommaire-pilule')[0])
    expect(groupe(container, 'sec-flore')!.querySelector('[data-ligne-aucune-statistique]')).toBeNull()
  })
})

describe('AC5 : groupe de racine', () => {
  it('« Tout effacer » d’un groupe sans titre : il reste, avec ses pilules, sans ligne', () => {
    const { container } = monter()
    fireEvent.click(screen.getByRole('button', { name: /^Tout effacer les autres statistiques, avant la section Flore$/ }))
    const racine = groupe(container, 'racine:kpiCards')!
    expect(racine).not.toBeNull()
    expect(pilulesDe(racine)).toEqual(['kpiCards', 'groupes'])
    expect(racine.querySelector('[data-ligne-aucune-statistique]')).toBeNull()
  })
})

describe('AC6, `?lock=1`', () => {
  it('ni pilules ni « Tout effacer » ; titre et description restent', () => {
    const { container } = monter({ verrou: true })
    expect(container.querySelectorAll('[data-testid="sommaire-pilule"]')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: /^Tout effacer/ })).toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'Flore' })).toBeTruthy()
  })

  it('une section sans membre allumé n’est pas rendue (cas 3 invisible)', () => {
    const { container } = monter({ verrou: true, statsOrder: ALLUMEES.filter((k) => k !== 'phenologie' && k !== 'topEspeces') })
    expect(groupe(container, 'sec-flore')).toBeNull()
    expect(container.querySelectorAll('[data-ligne-aucune-statistique]')).toHaveLength(0)
  })
})

describe('AC7, carte et tables dans leur section', () => {
  it('rendues dans le groupe qui les contient, à leur rang, en pleine largeur, une seule fois', () => {
    const { container } = monter()
    const carte = groupe(container, 'sec-carte')!
    const grille = carte.querySelector('[data-groupe-affiche]')!
    const enfants = Array.from(grille.children)
    expect(enfants).toHaveLength(2)
    expect(within(enfants[0] as HTMLElement).getByTestId('obs-map')).toBeTruthy()
    expect(within(enfants[1] as HTMLElement).getByTestId('table-especes')).toBeTruthy()
    for (const e of enfants) expect(e.className).toContain('lg:col-span-2')
    expect(screen.getAllByTestId('obs-map')).toHaveLength(1)
    expect(within(groupe(container, 'sec-statuts')!).getByTestId('table-patrimoniale')).toBeTruthy()
    // Hors de toute grille : plus de carte après la dernière grille.
    expect(container.querySelector('[data-pile-cadres] > [data-section="sec-carte"]')).toBeNull()
  })

  it('l’ancre de section de la carte reste, lue dans la table du layout', () => {
    const { container } = monter()
    expect(groupe(container, 'sec-carte')!.querySelector('[data-section="sec-carte"]')).not.toBeNull()
  })

  it('un geste dans un autre groupe ne remonte pas la carte', async () => {
    monter()
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(montages.carte).toBe(1)
    act(() => useAppStore.getState().toggleStatVisibility('listesRouges'))
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Flore' })) })
    act(() => useAppStore.getState().toggleStatVisibility('phenologie'))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(montages.carte).toBe(1)
  })
})

describe('AC9, le bandeau de chiffres selon `kpi_placement`', () => {
  it('`flux` : rendu à sa place dans son groupe, en pleine largeur, avec sa pilule', () => {
    const { container } = monter()
    const racine = groupe(container, 'racine:kpiCards')!
    expect(within(racine).getByTestId('kpi-cards')).toBeTruthy()
    expect(screen.getAllByTestId('kpi-cards')).toHaveLength(1)
    expect(pilulesDe(racine)).toContain('kpiCards')
  })

  it('`entete` : jamais dans un groupe (il est épinglé par la page), et sans pilule nulle part', () => {
    const catalogue = new Set([...TOUT].filter((k) => k !== 'kpiCards'))
    const { container } = monter({ kpiEpingle: true, catalogue })
    expect(screen.queryByTestId('kpi-cards')).toBeNull()
    const cles = Array.from(container.querySelectorAll('[data-testid="sommaire-pilule"]')).map((p) => p.getAttribute('data-stat-key'))
    expect(cles).not.toContain('kpiCards')
  })

  it('couverture : chaque clé pilotable a exactement une pilule, le KPI épinglé exclu', () => {
    const catalogue = new Set([...TOUT].filter((k) => k !== 'kpiCards'))
    const { container } = monter({ kpiEpingle: true, catalogue })
    const cles = Array.from(container.querySelectorAll('[data-testid="sommaire-pilule"]')).map((p) => p.getAttribute('data-stat-key')!)
    const membres = BLOCS.flatMap((b) => (b.type === 'stat' ? [b.cle] : b.type === 'section' ? b.blocs.map((x) => (x as { cle: string }).cle) : []))
    expect(new Set(cles).size).toBe(cles.length)
    expect(new Set(cles)).toEqual(new Set(membres.filter((k) => catalogue.has(k))))
  })
})
