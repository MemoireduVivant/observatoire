// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ChartExportCard from '../ChartExportCard'
import type { ChartExportCardMeta } from '@/lib/chart-actions/chartActionsHost'

/** Méta territoire (golden master §8.3) — nom_zone/type ; titre depuis le host (pas STATS_REGISTRY ici). */
const territoireMeta: ChartExportCardMeta = {
  title: 'Groupes taxonomiques',
  subjectLine: 'Commune : Amiens',
  subjectName: 'Amiens',
  filtersSummary: undefined,
  periodSummary: '2010–2024',
  footerLabel: 'Mon Observatoire · Commune : Amiens',
}

/** Méta fiche — la ligne de sujet écrite par le host (SEUL point de variation de contenu, AC6). */
const ficheMeta: ChartExportCardMeta = {
  title: 'Phénologie',
  subjectLine: 'Espèce : Renard roux (Vulpes vulpes)',
  subjectName: 'Renard roux',
  periodSummary: '2005–2024',
  footerLabel: 'Mémoire du Vivant · Espèce : Renard roux (Vulpes vulpes)',
}

describe('ChartExportCard (méta-driven, story 19-10)', () => {
  it('rend le titre depuis meta.title (zéro import STATS_REGISTRY)', () => {
    const { container } = render(
      <ChartExportCard meta={territoireMeta}>
        <div data-testid="chart-content">chart</div>
      </ChartExportCard>,
    )
    expect(container.textContent).toContain('Groupes taxonomiques')
  })

  it('rend les enfants dans le slot chart', () => {
    const { getByTestId } = render(
      <ChartExportCard meta={territoireMeta}>
        <div data-testid="chart-content">CHART_BODY</div>
      </ChartExportCard>,
    )
    expect(getByTestId('chart-content').textContent).toBe('CHART_BODY')
  })

  it('affiche la période depuis meta.periodSummary', () => {
    const { container } = render(<ChartExportCard meta={territoireMeta}><div /></ChartExportCard>)
    expect(container.textContent).toContain('Période : 2010–2024')
  })

  it('affiche le footer depuis meta.footerLabel + date d\'export, séparés par un point médian', () => {
    const { container } = render(<ChartExportCard meta={territoireMeta}><div /></ChartExportCard>)
    const pied = container.querySelector('footer')?.textContent ?? ''
    expect(pied).toMatch(/^Mon Observatoire · Commune : Amiens · Exporté le \d{2}-\d{2}-\d{4}$/)
  })

  // Story `backlog-export-png-2` (AC1) : la carte n'assemble plus rien, aucun tiret cadratin.
  it('la ligne de sujet est rendue telle quelle ; ni elle ni le pied ne contiennent U+2014', () => {
    for (const meta of [territoireMeta, ficheMeta]) {
      const { container } = render(<ChartExportCard meta={meta}><div /></ChartExportCard>)
      const sujet = container.querySelector('[data-export-subject]')?.textContent
      expect(sujet).toBe(meta.subjectLine)
      expect(sujet).not.toContain('\u2014')
      expect(container.querySelector('footer')?.textContent).not.toContain('\u2014')
    }
  })

  it('affiche le bandeau filtres quand meta.filtersSummary est présent', () => {
    const { container } = render(
      <ChartExportCard meta={{ ...territoireMeta, filtersSummary: 'Groupe : Oiseaux' }}><div /></ChartExportCard>,
    )
    const filtersDiv = container.querySelector('[data-export-filters]')
    expect(filtersDiv).not.toBeNull()
    expect(filtersDiv?.textContent).toContain('Filtres actifs')
    expect(filtersDiv?.textContent).toContain('Oiseaux')
  })

  it('omet le bandeau filtres quand meta.filtersSummary est absent', () => {
    const { container } = render(<ChartExportCard meta={territoireMeta}><div /></ChartExportCard>)
    expect(container.querySelector('[data-export-filters]')).toBeNull()
  })

  // AC24 — markers golden master présents (structure verifiée sur les data-export-*, pas les pixels).
  it('expose les markers data-export-* + largeur par défaut 1200px', () => {
    const { container } = render(<ChartExportCard meta={territoireMeta}><div /></ChartExportCard>)
    const card = container.querySelector('[data-export-card]') as HTMLElement
    expect(card).not.toBeNull()
    expect(card.style.width).toBe('1200px')
    expect(container.querySelector('[data-export-periode]')).not.toBeNull()
    expect(container.querySelector('[data-export-chart-slot]')).not.toBeNull()
  })

  // AC6 — subjectLine = SEUL point de variation de contenu, varie par monde.
  it('subjectLine varie par monde (territoire type : nom vs fiche espèce : vern (scientifique))', () => {
    const { container: terr } = render(<ChartExportCard meta={territoireMeta}><div /></ChartExportCard>)
    expect(terr.querySelector('[data-export-subject]')?.textContent).toBe('Commune : Amiens')

    const { container: fiche } = render(<ChartExportCard meta={ficheMeta}><div /></ChartExportCard>)
    expect(fiche.querySelector('[data-export-subject]')?.textContent).toBe('Espèce : Renard roux (Vulpes vulpes)')
  })

  // NB : le caractère méta-driven (zéro `territoireNom`/`nom_zone`/`STATS_REGISTRY` dans le CODE) est
  // garanti structurellement par l'interface (`meta: ChartExportCardMeta` seule entrée) et par les
  // tests ci-dessus (titre/sujet/footer issus de `meta`) ; pas d'assert grep-source (matcherait les commentaires).
})

describe('ChartExportCard : crédit de la carte (backlog-carte-credits-3, AC5)', () => {
  const credit = '© MapTiler | © OpenStreetMap contributors (openstreetmap.org/copyright)'

  it('le pied porte le crédit de la carte, lisible', () => {
    const { container } = render(<ChartExportCard meta={{ ...territoireMeta, creditCarte: credit }} />)
    const ligne = container.querySelector('[data-export-credit-carte]')
    expect(ligne?.textContent).toBe(credit)
    expect(container.querySelector('footer')?.contains(ligne!)).toBe(true)
  })

  it('sans crédit (un graphique), le pied est inchangé', () => {
    const { container } = render(<ChartExportCard meta={territoireMeta} />)
    expect(container.querySelector('[data-export-credit-carte]')).toBeNull()
  })
})
