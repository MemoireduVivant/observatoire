// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC11 — ComparisonListCard forward fromHref vers SpeciesTable (Story 8-2).
 * 2 cas : mono (un seul côté) et comparaison (deux côtés, fromHref distincts).
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

vi.mock('lucide-react', () => ({
  ClipboardList: () => null,
  FileText: ({ size, ...rest }: { size?: number } & Record<string, unknown>) => (
    <span data-testid="icon-file-text" {...rest} />
  ),
  MousePointerClick: () => null,
  ArrowUpDown: () => null,
  ArrowUp: () => null,
  ArrowDown: () => null,
}))

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => (
    <div data-testid="no-data">{message}</div>
  ),
}))

vi.mock('@/components/SpeciesTableSortIcon', () => ({
  default: () => null,
}))

vi.mock('@/hooks/useChartRamp', () => ({
  useChartRamp: () => ['#e8f5e9', '#2d5016'],
}))

vi.mock('@/utils/colors', () => ({
  hexToRgb: () => ({ r: 45, g: 80, b: 22 }),
}))

vi.mock('@/utils/formatters', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/formatters')>()),
  formatNumberFull: (n: number) => String(n),
}))

vi.mock('@/utils/filterHelpers', () => ({
  isValueInFilter: vi.fn(() => false),
}))

const mockApplyFilterEvent = vi.fn()

const mockRows = [
  {
    cdRef: '60630',
    nomValide: 'Lutra lutra',
    nomComplet: 'Lutra lutra (Linnaeus, 1758)',
    nomVern: "Loutre d'Europe",
    group1Inpn: 'Vertébrés',
    group2Inpn: 'Mammifères',
    nombreObservations: 5,
  },
]

vi.mock('@/hooks/useFilteredSpecies', () => ({
  useFilteredSpecies: vi.fn(() => ({ rows: mockRows, maxObservations: 5 })),
}))

vi.mock('@/store/useAppStore', () => ({
  useAppStore: vi.fn((selector?: (s: unknown) => unknown) => {
    const state = {
      communeData: new Map([
        ['80021', { nom: 'Amiens', observations: [], phenologie: [], totalObs: 5, totalEsp: 1 }],
        ['80022', { nom: 'Abbeville', observations: [], phenologie: [], totalObs: 3, totalEsp: 1 }],
      ]),
      filters: { selectedEspece: null, selectedGroupe: null, selectedRegne: null, activeFilters: [] },
      applyFilterEvent: mockApplyFilterEvent,
      removeFilter: vi.fn(),
      visibleStats: {},
      adminStatsOverrides: {},
    }
    return selector ? selector(state) : state
  }),
}))

vi.mock('@/lib/statsRegistry', () => ({
  STATS_REGISTRY: [
    { key: 'listeEspeces', kind: 'table', title: 'Liste des espèces', component: null, width: 'full' },
    { key: 'listePatrimoniale', kind: 'table', title: 'Espèces patrimoniales', component: null, width: 'full' },
  ],
}))

vi.mock('@/lib/statIconRegistry', () => ({ STAT_ICON_REGISTRY: {} }))

vi.mock('@/lib/statDisplayResolver', () => ({
  resolveStatDisplay: (stat: { title?: string } | undefined, _overrides: unknown) => ({
    title: stat?.title ?? 'Liste',
    iconKey: undefined,
  }),
}))

vi.mock('@/components/ErrorBoundary', () => ({
  DashboardErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// Story 8-3 AC4/AC11 — le mock expose fromHref via data-* pour qu'on puisse vérifier
// le forward depuis ComparisonListCard. La signature accepte aussi `actionsSlot?` mais
// la grille comparaison ne le passe pas (cf. ComparisonStatsGrid.renderStatCardInner).
vi.mock('@/components/ListePatrimoniale', () => ({
  default: ({ codeZone, fromHref }: { codeZone: string; fromHref?: string | null }) => (
    <div
      data-testid="liste-patrimoniale"
      data-code-zone={codeZone}
      data-from-href={fromHref ?? ''}
    />
  ),
}))

// ─── Import après mocks ───────────────────────────────────────────────────────

import { ComparisonListCard } from '../ComparisonStatsGrid'

const listEspecesStat = { key: 'listeEspeces', kind: 'table' as const, title: 'Liste des espèces', component: null, width: 'full' as const }

beforeEach(() => { vi.clearAllMocks() })

describe('ComparisonListCard — forward fromHref (AC11 Story 8-2)', () => {
  // Test 1 — mono : SpeciesTable reçoit fromHref correct
  it('mono : les liens href contiennent le fromHref du territoire A', () => {
    render(
      <ComparisonListCard
        code="80021"
        nom=""
        stat={listEspecesStat}
        fromHref="/territoire/com/80021"
      />
    )
    const links = screen.getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    links.forEach(link => {
      expect(link.getAttribute('href')).toContain('%2Fterritoire%2Fcom%2F80021')
    })
  })

  // Test 2 — comparaison : deux instances avec fromHref distincts
  it('comparaison : deux ComparisonListCard ont des fromHref distincts', () => {
    const { rerender } = render(
      <ComparisonListCard
        code="80021"
        nom=""
        stat={listEspecesStat}
        fromHref="/territoire/com/80021"
      />
    )
    const linksA = screen.getAllByRole('link').map(l => l.getAttribute('href'))
    expect(linksA.every(h => h?.includes('%2Fterritoire%2Fcom%2F80021'))).toBe(true)

    rerender(
      <ComparisonListCard
        code="80022"
        nom=""
        stat={listEspecesStat}
        fromHref="/territoire/com/80022"
      />
    )
    const linksB = screen.getAllByRole('link').map(l => l.getAttribute('href'))
    expect(linksB.every(h => h?.includes('%2Fterritoire%2Fcom%2F80022'))).toBe(true)
    // Les deux sont distincts
    expect(linksA[0]).not.toBe(linksB[0])
  })
})

// ─── Story 8-3 AC4/AC11 — forward fromHref vers ListePatrimoniale ────────────

const listePatrimonialeStat = {
  key: 'listePatrimoniale',
  kind: 'table' as const,
  title: 'Espèces patrimoniales',
  component: null,
  width: 'full' as const,
}

describe('ComparisonListCard — forward fromHref vers ListePatrimoniale (AC11 Story 8-3)', () => {
  // `dynamic({ ssr: false })` charge le module ListePatrimoniale en async — premier render
  // synchrone renvoie `null`. Utiliser `findByTestId` (retry) au lieu de `getByTestId`.

  // AC11.1 — mono : ListePatrimoniale reçoit fromHref
  it('mono : ListePatrimoniale reçoit le fromHref du territoire courant', async () => {
    render(
      <ComparisonListCard
        code="80021"
        nom=""
        stat={listePatrimonialeStat}
        fromHref="/territoire/com/80021"
      />
    )
    const lp = await screen.findByTestId('liste-patrimoniale')
    expect(lp.getAttribute('data-from-href')).toBe('/territoire/com/80021')
    expect(lp.getAttribute('data-code-zone')).toBe('80021')
  })

  // AC11.2 — comparaison : 2 instances reçoivent leur fromHref respectif
  it('comparaison : 2 instances ListePatrimoniale ont des fromHref distincts (A et B)', async () => {
    const { rerender } = render(
      <ComparisonListCard
        code="80021"
        nom="Amiens"
        stat={listePatrimonialeStat}
        fromHref="/territoire/com/80021"
      />
    )
    const lpA = await screen.findByTestId('liste-patrimoniale')
    expect(lpA.getAttribute('data-from-href')).toBe('/territoire/com/80021')
    const fromHrefA = lpA.getAttribute('data-from-href')

    rerender(
      <ComparisonListCard
        code="80022"
        nom="Abbeville"
        stat={listePatrimonialeStat}
        fromHref="/territoire/com/80022"
      />
    )
    const lpB = await screen.findByTestId('liste-patrimoniale')
    expect(lpB.getAttribute('data-from-href')).toBe('/territoire/com/80022')
    // Les 2 sont distincts
    expect(fromHrefA).not.toBe(lpB.getAttribute('data-from-href'))
  })

  // AC11.3 — fromHref absent → data-from-href vide (cohérent ?from= omis)
  it('si fromHref absent, ListePatrimoniale reçoit fromHref=undefined', async () => {
    render(
      <ComparisonListCard
        code="80021"
        nom=""
        stat={listePatrimonialeStat}
      />
    )
    const lp = await screen.findByTestId('liste-patrimoniale')
    expect(lp.getAttribute('data-from-href')).toBe('')
  })
})
