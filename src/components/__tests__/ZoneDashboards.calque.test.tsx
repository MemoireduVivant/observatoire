// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-8 : le calque de stat côté TERRITOIRE (`ChartCard`, AC2, AC4, AC10).
 *
 * Sous 1024 (`petit`, `moyen`), « Infos » et ⋯ ouvrent le calque DANS la zone graphe, un seul à
 * la fois ; au-delà, la liste déroulante d'ordinateur est intacte (chevron « Options d'export »).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'

const CODE = '80021'

/** `matchMedia` d'une largeur donnée : seules les deux requêtes de `breakpoints.ts` comptent. */
function largeur(px: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query)
    const min = /min-width:\s*(\d+)px/.exec(query)
    const matches = max ? px <= Number(max[1]) : min ? px >= Number(min[1]) : false
    return { matches, media: query, addEventListener: () => {}, removeEventListener: () => {} }
  })
}

function monter() {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    statsOrder: ['groupes', 'listesRouges'],
    adminFeaturesConfig: null,
    visibleStats: { ...useAppStore.getState().visibleStats, kpiCards: false, cartePointages: false },
  })
  return render(<ZoneDashboards sectionDe={DISPOSITIF_PROPOSE.sectionDe} codeZone={CODE} type="com" />)
}

beforeEach(() => { useAppStore.setState({ communeData: null, speciesData: null }) })
afterEach(() => { vi.unstubAllGlobals() })

describe('ChartCard sous 1024 : le calque de stat', () => {
  for (const px of [390, 768]) {
    it(`${px} px : ⋯ ouvre le calque Actions DANS la zone graphe, lignes de 44 px`, async () => {
      largeur(px)
      const { container } = monter()
      const carte = container.querySelector('[data-section="taxonomie"]') as HTMLElement
      const plus = await waitFor(() => {
        const b = carte.querySelector('button[aria-label="Plus d\'actions"]') as HTMLElement
        expect(b).not.toBeNull()
        return b
      })
      // Plus de chevron d'ordinateur, plus de ⋯ « Actions » propre au territoire, plus de voile.
      expect(carte.querySelector('button[aria-label="Options d\'export"]')).toBeNull()
      expect(carte.querySelector('button[title="Actions"]')).toBeNull()

      fireEvent.click(plus)
      const dlg = screen.getByRole('dialog', { name: /^Actions : / })
      expect(dlg.parentElement?.hasAttribute('data-chart-key')).toBe(true)
      expect(dlg.parentElement?.hasAttribute('data-overlay-open')).toBe(true)
      expect(plus.getAttribute('aria-expanded')).toBe('true')
      expect(container.querySelector('.fixed.inset-0')).toBeNull()
      const tableau = screen.getByRole('button', { name: 'Vue tableau' })
      expect(tableau.className).toContain('min-h-11')
    })
  }

  it('un seul calque par stat : Infos puis ⋯, puis « Vue tableau » remplace le contenu', async () => {
    largeur(390)
    const { container } = monter()
    const carte = container.querySelector('[data-section="taxonomie"]') as HTMLElement
    const infos = await waitFor(() => {
      const b = carte.querySelector('button[title="Informations sur ce graphique"]') as HTMLElement
      expect(carte.querySelector('button[aria-label="Plus d\'actions"]')).not.toBeNull()
      return b
    })
    fireEvent.click(infos)
    expect(carte.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: /^Infos : / })).toBeInTheDocument()
    // Le panneau Infos du calque n'a plus son propre en-tête (aucune double croix, AC11).
    expect(carte.querySelectorAll('button[aria-label^="Fermer"]')).toHaveLength(1)

    fireEvent.click(carte.querySelector('button[aria-label="Plus d\'actions"]')!)
    expect(carte.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: /^Actions : / })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Vue tableau' }))
    expect(carte.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: /^Vue tableau : / })).toBeInTheDocument()

    // L'autre stat n'a rien d'ouvert.
    const autre = container.querySelector('[data-section="conservation"]') as HTMLElement
    expect(autre.querySelectorAll('[role="dialog"]')).toHaveLength(0)
  })

  it('le titre de la carte reste HORS de la zone du calque (jamais recouvert)', async () => {
    largeur(390)
    const { container } = monter()
    const carte = container.querySelector('[data-section="taxonomie"]') as HTMLElement
    await waitFor(() => expect(carte.querySelector('button[aria-label="Plus d\'actions"]')).not.toBeNull())
    fireEvent.click(carte.querySelector('button[aria-label="Plus d\'actions"]')!)
    const zone = screen.getByRole('dialog').parentElement!
    expect(zone.contains(carte.querySelector('h3'))).toBe(false)
  })
})

describe('ChartCard à 1280 : l\'ordinateur inchangé (P7-2, AC10)', () => {
  it('chevron « Options d\'export », liste déroulante, aucun calque', async () => {
    largeur(1280)
    const { container } = monter()
    const carte = container.querySelector('[data-section="taxonomie"]') as HTMLElement
    await waitFor(() => expect(carte.querySelector('button[aria-label="Options d\'export"]')).not.toBeNull())
    expect(carte.querySelector('button[aria-label="Plus d\'actions"]')).toBeNull()
    fireEvent.click(carte.querySelector('button[aria-label="Options d\'export"]')!)
    const tableau = screen.getByRole('button', { name: 'Vue tableau' })
    expect(tableau.parentElement?.className).toContain('w-44')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Infos ouvre la boîte d\'ordinateur (titre + croix, clic interne qui ferme)', async () => {
    largeur(1280)
    const { container } = monter()
    const carte = container.querySelector('[data-section="taxonomie"]') as HTMLElement
    const infos = await waitFor(() => {
      expect(carte.querySelector('button[aria-label="Options d\'export"]')).not.toBeNull()
      return carte.querySelector('button[title="Informations sur ce graphique"]') as HTMLElement
    })
    fireEvent.click(infos)
    expect(screen.queryByRole('dialog')).toBeNull()
    const croix = carte.querySelector('button[aria-label="Fermer"]') as HTMLElement
    expect(croix).not.toBeNull()
    fireEvent.click(croix.closest('.absolute')!)
    expect(carte.querySelector('button[aria-label="Fermer"]')).toBeNull()
  })
})
