// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.0 — ancres de section A1 (carte de graphique) et A2 (carte des observations),
 * plus la moitié territoire d'AC6 (le bandeau KPI n'est pas une destination).
 *
 * ⚠️ **L'ancre est la CARTE ENTIÈRE, jamais la zone graphe.** `data-chart-key` vit trois lignes
 * plus bas, sous le `<h3>` qui est son FRÈRE, et son nom est plus engageant que
 * `container-hover-safe`. Y poser l'ancre compile, passe toute la garde d'exhaustivité, et se
 * paye en 28-3.2 par un saut qui atterrit **sous le titre** de la carte — sur toutes les
 * sections, sur toutes les pages territoire. L'assertion est donc écrite **en négatif** : le
 * nœud `data-chart-key` ne doit PAS porter l'attribut.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

// ⚠️ Un SEUL `vi.mock` : les deux spécificateurs (`@/components/dashboards/KpiCards` et
// `../dashboards/KpiCards`) résolvent le même fichier, donc le second écrasait simplement le
// premier. Deux vérités à maintenir pour un seul effet.
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'

const CODE = '80021'

function monter(opts: { statsOrder?: string[]; carte?: boolean; kpiVisible?: boolean; kpiEpingle?: boolean } = {}) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    statsOrder: opts.statsOrder ?? [],
    visibleStats: {
      ...useAppStore.getState().visibleStats,
      kpiCards: opts.kpiVisible ?? true,
      cartePointages: opts.carte ?? false,
    },
  })
  return render(
    <ZoneDashboards sectionDe={DISPOSITIF_PROPOSE.sectionDe}
      codeZone={CODE}
      type="com"
      {...(opts.kpiEpingle === undefined ? {} : { kpiEpingle: opts.kpiEpingle })}
    />,
  )
}

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('AC5 — A1, l’ancre est la CARTE de graphique, pas la zone graphe', () => {
  it('la carte porte `data-section`, dérivé de la `category` de la stat', () => {
    // `groupes` est `category:'taxonomie'`, `listesRouges` est `category:'conservation'` :
    // deux sections DIFFÉRENTES issues du même site de rendu — sans quoi le test resterait vert
    // sur un attribut constant codé en dur.
    const { container } = monter({ statsOrder: ['groupes', 'listesRouges'] })
    const cartes = Array.from(container.querySelectorAll('.container-hover-safe'))
    expect(cartes).toHaveLength(2)
    expect(cartes.map((n) => n.getAttribute('data-section'))).toEqual(['taxonomie', 'conservation'])
  })

  it('⛔ le nœud `data-chart-key` NE porte PAS l’attribut (D6/F4)', () => {
    const { container } = monter({ statsOrder: ['groupes'] })
    const zonesGraphe = Array.from(container.querySelectorAll('[data-chart-key]'))
    // Témoin : la zone graphe existe bel et bien (sinon l'assertion d'absence ne prouve rien).
    expect(zonesGraphe).toHaveLength(1)
    expect(zonesGraphe[0].hasAttribute('data-section')).toBe(false)
    // Et la carte qui l'englobe, elle, la porte.
    expect(zonesGraphe[0].closest('[data-section]')?.getAttribute('data-section')).toBe('taxonomie')
  })
})

describe('AC5 — A2, la carte des observations est rendue HORS de la grille', () => {
  it('`cartePointages` visible ⇒ exactement une ancre `cartographie`', () => {
    const { container } = monter({ carte: true })
    expect(container.querySelectorAll('[data-section="cartographie"]')).toHaveLength(1)
  })

  it('témoin — `cartePointages` masquée ⇒ aucune ancre `cartographie`', () => {
    const { container } = monter({ carte: false })
    expect(container.querySelectorAll('[data-section="cartographie"]')).toHaveLength(0)
  })
})

describe('AC6 — le bandeau KPI n’est pas une destination', () => {
  it('mode `flux` : le bandeau est rendu ET ne porte aucune ancre', () => {
    const { container } = monter({ kpiEpingle: false, kpiVisible: true })
    const bandeau = container.querySelector('[data-testid="territoire-kpi-bandeau"]')
    // Témoin obligatoire (rétro Epic 25, B2) : l'assertion d'absence ne vaut que si l'organe
    // est réellement monté.
    expect(bandeau).not.toBeNull()
    expect(bandeau!.hasAttribute('data-section')).toBe(false)
    expect(bandeau!.closest('[data-section]')).toBeNull()
  })

  it('mode `entete` : le dashboard ne le rend pas, et n’a donc aucune ancre KPI', () => {
    const { container } = monter({ kpiEpingle: true, kpiVisible: true })
    expect(container.querySelector('[data-testid="territoire-kpi-bandeau"]')).toBeNull()
  })
})

describe('AC5 — aucun `data-section=""` (le `?? undefined` de D7)', () => {
  it('toutes les ancres rendues portent une valeur non vide', () => {
    const { container } = monter({ statsOrder: ['groupes', 'listesRouges'], carte: true })
    const ancres = Array.from(container.querySelectorAll('[data-section]'))
    expect(ancres.length).toBeGreaterThan(0)
    for (const n of ancres) {
      expect(n.getAttribute('data-section')).not.toBe('')
    }
  })
})
