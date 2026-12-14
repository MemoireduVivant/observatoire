// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-8, AC7 : chaque site de l'entonnoir a un HÔTE de calque.
 *
 * Un test par famille de site : la carte de stat de fiche, les KPI de fiche (espèce, taxon),
 * la carte d'occurrence (zone = la carte, jamais le titre), la répartition LR, la table des
 * espèces et le bandeau KPI territoire. Le geste est un toucher : le calque Filtres doit s'ouvrir
 * DANS la stat. (La carte de stat territoire est couverte par `ZoneDashboards.calque.test.tsx`.)
 */
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { FilterCountBadgeView, type FilterDetail } from '@/components/FilterCountBadge'

vi.mock('@/components/fiche-taxon/sections/EspeceMapClientLoader', () => ({
  default: () => <div data-testid="espece-map" />,
}))

import FichePromotedChartCard from '@/components/fiche-taxon/sections/FichePromotedChartCard'
import EspeceKpiCards, { TaxonKpiCards } from '@/components/fiche-taxon/sections/EspeceKpiCards'
import EspeceCarteOccurrenceSection from '@/components/fiche-taxon/sections/EspeceCarteOccurrenceSection'
import BlocRepartitionLr from '@/components/fiche-taxon/sections/BlocRepartitionLr'
import { TaxonEspecesTable } from '@/components/fiche-taxon/sections/TaxonEspecesTable'
import { construireRepartitionLr } from '@/lib/statutsRepartition'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { useAppStore } from '@/store/useAppStore'
import TerritoireKpiBandeau from '@/components/TerritoireKpiBandeau'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

const DETAILS: FilterDetail[] = [{ filterKey: 'annee', label: 'Période', display: 'Depuis 2000' }]
const chip = <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />

function toucherPastille() {
  const p = document.querySelector('button[aria-label^="Filtres actifs"]') as HTMLElement
  expect(p).not.toBeNull()
  act(() => {
    fireEvent.pointerDown(p, { pointerType: 'touch' })
    fireEvent.click(p)
  })
  return screen.getByRole('dialog', { name: 'Filtres' })
}

afterEach(() => { useAppStore.setState({ filters: { ...useAppStore.getState().filters, anneeDebut: null } }) })

describe('AC7 : un hôte par famille de site', () => {
  it('carte de stat de fiche : calque dans la zone graphe, le titre reste dehors', () => {
    render(
      <FicheStoreProvider filters={{ temporal: null, geographic: null, annee: null }} rows={[]}>
        <FichePromotedChartCard statKey="phenologie" title="Phénologie" actions={chip}>
          <div>chart</div>
        </FichePromotedChartCard>
      </FicheStoreProvider>,
    )
    const dlg = toucherPastille()
    const zone = screen.getByTestId('fiche-chart-phenologie')
    expect(dlg.parentElement).toBe(zone)
    expect(zone.hasAttribute('data-overlay-open')).toBe(true)
    expect(zone.contains(screen.getByText('Phénologie'))).toBe(false)
  })

  it('KPI de fiche espèce : calque dans la carte KPI', () => {
    const { container } = render(
      <EspeceKpiCards values={{ nb_obs: 1247, nb_communes: 127, an_min: 1998, an_max: 2025 }} chip={chip} />,
    )
    const dlg = toucherPastille()
    expect(dlg.parentElement).toBe(container.firstElementChild)
  })

  it('KPI de fiche taxon : calque dans la carte KPI', () => {
    const { container } = render(
      <TaxonKpiCards values={{ nb_obs: 14800, nb_especes: 604, an_min: 1998, an_max: 2025, nb_zones: 87 }} chip={chip} />,
    )
    const dlg = toucherPastille()
    expect(dlg.parentElement).toBe(container.firstElementChild)
  })

  it('carte d\'occurrence : calque sur la carte, jamais sur le titre', () => {
    const io = mockIntersectionObserver()
    try {
      render(
        <EspeceCarteOccurrenceSection
          cdRef={791564} nomVern="Renard roux" lbNom="Vulpes vulpes" nbObs={1200} nbCommunes={12}
          filters={{ temporal: null, geographic: null }} headerBadge={chip}
        />,
      )
      const dlg = toucherPastille()
      const section = screen.getByRole('region', { name: "Section Carte d'occurrence" })
      expect(section.contains(dlg)).toBe(true)
      expect(dlg.parentElement).not.toBe(section)
      expect(dlg.parentElement!.contains(screen.getByText("Carte d'occurrence"))).toBe(false)
    } finally {
      io.restaurer?.()
    }
  })

  it('répartition LR : calque dans la section', () => {
    const esp = (cd_ref: string, lrCode: string | null) =>
      ({ cd_ref, cd_ref_sp: cd_ref, group2_inpn: null, lrCode, protege: false, znieff: false, annees: [] })
    const { container } = render(
      <BlocRepartitionLr repartition={construireRepartitionLr([esp('a', 'EN'), esp('b', null)])} chip={chip} />,
    )
    const dlg = toucherPastille()
    expect(container.querySelector('section')!.contains(dlg)).toBe(true)
  })

  it('table des espèces : calque dans la section', () => {
    const { container } = render(
      <TaxonEspecesTable
        especes={[{ cd_ref: 1, lb_nom: 'Vulpes vulpes', nom_vern: 'Renard roux', nb_obs: 3 } as never]}
        total={1}
        fromHref="/taxon/famille/10000"
        chip={chip}
      />,
    )
    const dlg = toucherPastille()
    expect(container.querySelector('section')!.contains(dlg)).toBe(true)
  })

  it('bandeau KPI territoire : calque dans le bandeau', () => {
    useAppStore.setState({ filters: { ...useAppStore.getState().filters, anneeDebut: 2000 } })
    render(<TerritoireKpiBandeau codeZone="80021" />)
    const dlg = toucherPastille()
    expect(dlg.parentElement).toBe(screen.getByTestId('territoire-kpi-bandeau'))
  })
})

describe('AC7 / F4 : les deux listes du territoire', () => {
  // `TerritoirePageClient` ne se monte pas à bas coût en jsdom (cinq endpoints, carte, store
  // complet) : la garde lit la source. Le comportement est prouvé par l'E2E de la story.
  const source = fs.readFileSync(
    // Story `backlog-sommaire-13b` (AC7) : les deux cartes de table, extraites de la page.
    path.join(process.cwd(), 'src/components/territoire/CartesTablesTerritoire.tsx'),
    'utf8',
  )

  it('chaque liste est hôte de son calque, et son menu n\'est plus caché au doigt', () => {
    expect(source.match(/<StatCalqueHote>/g)).toHaveLength(2)
    expect(source).not.toMatch(/className="hidden group-hover:block"/)
    expect(source.match(/contenuInfos=\{(stat\.info|infoCalque)/g)).toHaveLength(2)
  })
})
