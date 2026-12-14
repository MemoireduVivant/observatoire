// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-2` (AC2, D2-2) : côté fiche, `projeterTable` n'est appelé que pour la
 * carte dont la table est ouverte, ou au clic CSV ; jamais à chaque rendu de chaque carte.
 * La disponibilité du bouton Tableau vient du descripteur (famille projetable), pas du calcul.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/utils/chartDataExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/chartDataExport')>()
  return { ...actual, exportChartToCSV: vi.fn() }
})
vi.mock('@/lib/charts/projeterTable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/charts/projeterTable')>()
  return { ...actual, projeterTable: vi.fn(actual.projeterTable) }
})
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: () => <div data-testid="pheno" />,
}))
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', () => ({
  default: () => <div data-testid="radial" />,
}))

import FicheCrossFilterBindingBase from '../FicheCrossFilterBindingBase'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { projeterTable } from '@/lib/charts/projeterTable'
import { exportChartToCSV } from '@/utils/chartDataExport'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery', an_obs: 2023, mois_obs: 6, nb_obs: 300 },
]
const PHENO = [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }]

/** Pose un filtre mois par l'action publique du store fiche (jamais `setFilter`). */
function PoseFiltre() {
  const { applyFilterEvent } = useFicheFilters()
  return <button type="button" onClick={() => applyFilterEvent({ axis: 'temporal', value: 5, source: 'test' })}>Filtrer mai</button>
}

function monter() {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={['phenologie', 'radialBarPheno']} visibleStats={{ phenologie: true, radialBarPheno: true }}>
      <PoseFiltre />
      <FicheCrossFilterBindingBase affichage={affichageFicheDeTest('espece')}
        filterable
        statsPheno={PHENO}
        features={{ fiche: { chart_data_export: true, chart_table: true } }}
        subject={{ primaire: "Loutre d'Europe" }}
        renderRangStat={() => null}
      />
    </FicheStoreProvider>,
  )
}

function menu(card: HTMLElement, entree: string) {
  fireEvent.click(within(card).getByLabelText("Options d'export"))
  fireEvent.click(within(card).getByText(entree))
}

const filtrer = () => act(() => { fireEvent.click(screen.getByRole('button', { name: 'Filtrer mai' })) })

beforeEach(() => {
  vi.mocked(projeterTable).mockClear()
  vi.mocked(exportChartToCSV).mockClear()
})

describe('AC2 : calcul paresseux côté fiche', () => {
  it('0 appel tant qu’aucune table n’est ouverte, même au changement de filtre ; le bouton Tableau est là', () => {
    monter()
    expect(projeterTable).not.toHaveBeenCalled()
    const card = screen.getByTestId('fiche-card-phenologie')
    fireEvent.click(within(card).getByLabelText("Options d'export"))
    expect(within(card).getByText('Vue tableau')).toBeInTheDocument()
    filtrer()
    expect(projeterTable).not.toHaveBeenCalled()
  })

  it('1 appel à l’ouverture, pour la seule carte ouverte ; 1 de plus au changement de filtre', () => {
    monter()
    menu(screen.getByTestId('fiche-card-phenologie'), 'Vue tableau')
    expect(projeterTable).toHaveBeenCalledTimes(1)
    filtrer()
    expect(projeterTable).toHaveBeenCalledTimes(2)
  })

  it('le clic CSV calcule une fois', () => {
    monter()
    menu(screen.getByTestId('fiche-card-phenologie'), 'Exporter les données')
    expect(projeterTable).toHaveBeenCalledTimes(1)
    expect(exportChartToCSV).toHaveBeenCalledTimes(1)
  })
})
