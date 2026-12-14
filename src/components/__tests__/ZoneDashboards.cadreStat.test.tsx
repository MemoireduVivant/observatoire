// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-12 — les stats du territoire sur téléphone : sans cadre, titre réduit,
 * rangée sous le titre seulement si elle a un membre.
 *
 * ⚠️ jsdom n'applique AUCUN CSS : ces cas gardent le CÂBLAGE que lit la règle de `globals.css`
 * (`data-cadre-stat`, `data-entete-stat`, `data-saut-rangee`, `data-groupe-stat`,
 * `data-menu-stat`) et la place des éléments dans l'arbre. Le rendu (8 px, rangée absente, titre
 * à 18 px) est prouvé par `e2e/mobile/stats-sans-cadre-backlog-smartphone-12.spec.ts`.
 */
import React, { useEffect } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({
  default: ({ cadreStat }: { cadreStat?: boolean }) => (
    <div data-testid="kpi-cards" data-cadre-stat-demande={cadreStat ? 'oui' : 'non'} />
  ),
}))
vi.mock('@/components/ObsMap', () => ({ default: () => <div data-testid="obs-map" /> }))
// Un graphique qui déclare un cran de drill dès son montage : la pilule « ← Insectes » paraît.
vi.mock('@/components/dashboards/GroupBubble', () => ({
  default: function BullesQuiDrillent({ onDrillChange }: { onDrillChange?: (l: string | null, b: (() => void) | null) => void }) {
    useEffect(() => { onDrillChange?.('Insectes', () => {}) }, [onDrillChange])
    return <div data-testid="bulles" />
  },
}))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import TerritoireKpiBandeau from '../TerritoireKpiBandeau'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'

const CODE = '80021'

function monter(statsOrder: string[], opts: { kpi?: boolean; carte?: boolean } = {}) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    statsOrder,
    adminFeaturesConfig: null,
    isViewLocked: false,
    filters: { ...useAppStore.getState().filters, excludeIncompleteYear: true },
    visibleStats: {
      ...useAppStore.getState().visibleStats,
      kpiCards: opts.kpi ?? false,
      cartePointages: opts.carte ?? false,
    },
  })
  return render(<ZoneDashboards sectionDe={DISPOSITIF_PROPOSE.sectionDe} codeZone={CODE} type="com" />)
}

/** Le `h3` de la carte de section `section`, et son en-tête. */
function carteDe(container: HTMLElement, section: string) {
  const racine = container.querySelector(`[data-section="${section}"]`) as HTMLElement
  const carte = racine.querySelector('.modern-card') as HTMLElement
  const h3 = carte.querySelector('h3') as HTMLElement
  const entete = h3.closest('[data-entete-stat]') as HTMLElement
  return { racine, carte, h3, entete }
}

/** Membres de la rangée : frères qui suivent le saut, enfants du groupe autres que le menu. */
function membresRangee(entete: HTMLElement): Element[] {
  const saut = entete.querySelector('[data-saut-rangee]')!
  const apresSaut: Element[] = []
  for (let n = saut.nextElementSibling; n; n = n.nextElementSibling) apresSaut.push(n)
  const groupe = entete.querySelector('[data-groupe-stat]')!
  return [...apresSaut, ...Array.from(groupe.querySelectorAll(':scope > :not([data-menu-stat])'))]
}

beforeEach(() => { useAppStore.setState({ communeData: null, speciesData: null }) })
afterEach(() => { vi.unstubAllGlobals() })

describe('ChartCard territoire — sans cadre sous 640 (backlog-smartphone-12)', () => {
  it('le nœud `.modern-card` de la stat porte `data-cadre-stat`, et reste le nœud du menu et de la zone', async () => {
    const { container } = monter(['listesRouges'])
    const { carte, racine } = carteDe(container, 'conservation')
    expect(carte.hasAttribute('data-cadre-stat')).toBe(true)
    // Même nœud qu'avant : la zone graphe et l'ancre de section en dépendent (C-1).
    expect(carte.querySelector('[data-chart-key="listesRouges"]')).not.toBeNull()
    expect(racine.getAttribute('data-section')).toBe('conservation')
    await waitFor(() => expect(carte.querySelector('[data-menu-stat] button')).not.toBeNull())
  })

  it('titre en `text-lg sm:text-xl`, icône gardée, menu marqué `data-menu-stat` dans le groupe (D3, AC7)', () => {
    const { container } = monter(['listesRouges'])
    const { h3, entete } = carteDe(container, 'conservation')
    expect(h3.className).toMatch(/(^|\s)text-lg(\s|$)/)
    expect(h3.className).toMatch(/(^|\s)sm:text-xl(\s|$)/)
    expect(h3.className).not.toMatch(/(^|\s)text-xl(\s|$)/)
    expect(h3.querySelector('svg'), "l'icône reste (story 0 : 0 titre passé à la ligne à cause d'elle à 18 px)").not.toBeNull()
    const menu = entete.querySelector('[data-menu-stat]')!
    expect(menu.parentElement!.hasAttribute('data-groupe-stat')).toBe(true)
  })

  it('sans drill, sans filtre, sans pastille : aucun membre de rangée (AC8)', () => {
    const { container } = monter(['listesRouges'])
    expect(membresRangee(carteDe(container, 'conservation').entete)).toHaveLength(0)
  })

  it('pastille « année partielle » : la rangée a un membre (F3)', () => {
    const { container } = monter(['observationsAnnuelles'])
    useAppStore.setState({ filters: { ...useAppStore.getState().filters, excludeIncompleteYear: false } })
    const section = container.querySelector('[data-section]')!.getAttribute('data-section')!
    return waitFor(() => {
      const membres = membresRangee(carteDe(container, section).entete)
      expect(membres.map((m) => m.textContent).join(' ')).toMatch(/année partielle/)
    })
  })

  it('après un drill, « ← Insectes » est HORS du `h3`, après le saut de rangée (D4)', async () => {
    const { container } = monter(['groupes'])
    const { h3, entete } = carteDe(container, 'taxonomie')
    const retour = await screen.findByRole('button', { name: '← Insectes' })
    expect(h3.contains(retour)).toBe(false)
    expect(membresRangee(entete)).toContain(retour)
    // Il reste dans la ligne de titre : au-delà de 640, juste après le titre comme avant.
    expect(h3.parentElement!.contains(retour)).toBe(true)
  })

  it('vue verrouillée : pas de retour de drill, donc pas de membre', async () => {
    const { container } = monter(['groupes'])
    useAppStore.setState({ isViewLocked: true })
    await screen.findByTestId('bulles')
    expect(screen.queryByRole('button', { name: '← Insectes' })).toBeNull()
    expect(membresRangee(carteDe(container, 'taxonomie').entete)).toHaveLength(0)
  })
})

describe('Carte des observations et KPI — mêmes règles (D6)', () => {
  it('la carte de la carte porte `data-cadre-stat`, et sa pilule « Cliquez… » est un membre de la rangée', () => {
    const { container } = monter([], { carte: true })
    const racine = container.querySelector('[data-section="cartographie"]') as HTMLElement
    const carte = racine.querySelector('.modern-card') as HTMLElement
    expect(carte.hasAttribute('data-cadre-stat')).toBe(true)
    const entete = carte.querySelector('[data-entete-stat]') as HTMLElement
    expect(membresRangee(entete).map((m) => m.textContent).join(' ')).toMatch(/Cliquez sur un point/)
    expect(carte.querySelector('h3')!.className).toMatch(/(^|\s)text-lg(\s|$)/)
  })

  it('le bandeau KPI en flux demande le mode sans cadre ; épinglé (appel sans prop), il le garde', async () => {
    const { container } = monter([], { kpi: true })
    const enFlux = await waitFor(() => {
      const k = container.querySelector('[data-testid="kpi-cards"]')
      expect(k).not.toBeNull()
      return k!
    })
    expect(enFlux.getAttribute('data-cadre-stat-demande')).toBe('oui')

    const epingle = render(<TerritoireKpiBandeau codeZone={CODE} />)
    const k = await waitFor(() => {
      const el = epingle.container.querySelector('[data-testid="kpi-cards"]')
      expect(el).not.toBeNull()
      return el!
    })
    expect(k.getAttribute('data-cadre-stat-demande')).toBe('non')
  })
})
