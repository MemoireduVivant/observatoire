// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N2) : le titre plein écran d'un graphique de fiche nomme
 * le sujet en français (« Oiseaux », « Citron »), le latin seul sans nom. Le CSV d'un graphique garde
 * le sujet LATIN : il nomme aussi le fichier (`exportChartToCSV`), qui ne change pas (AC5).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/utils/chartDataExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/chartDataExport')>()
  return { ...actual, exportChartToCSV: vi.fn() }
})
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: () => <div data-testid="pheno" />,
}))
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', () => ({
  default: () => <div data-testid="radial" />,
}))

import FicheCrossFilterBindingBase from '../FicheCrossFilterBindingBase'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { exportChartToCSV } from '@/utils/chartDataExport'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { FicheExportIdentity, FicheChartSubject } from '@/lib/fiches/ficheChartHost'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
]
const PHENO = [{ mois_obs: 5, nb_obs: 200 }]
const BASE: Omit<FicheExportIdentity, 'nomScientifique'> = {
  nbObs: 200, periodeDebut: 2023, periodeFin: 2023, ficheUrl: 'https://exemple.test/x', orgName: 'Observatoire',
}

function monter(subject: FicheChartSubject, exportIdentity: FicheExportIdentity, contexte: 'espece' | 'taxon') {
  return render(
    <FicheStoreProvider ordreFiche={[]} context={contexte} rows={ROWS} statsOrder={['phenologie']} visibleStats={{ phenologie: true }}>
      <FicheCrossFilterBindingBase
        affichage={affichageFicheDeTest(contexte)}
        filterable
        statsPheno={PHENO}
        features={{ fiche: { chart_data_export: true } }}
        subject={subject}
        exportIdentity={exportIdentity}
        renderRangStat={() => null}
      />
    </FicheStoreProvider>,
  )
}

function ouvrir(entree: string) {
  const card = screen.getByTestId('fiche-card-phenologie')
  fireEvent.click(within(card).getByLabelText("Options d'export"))
  fireEvent.click(within(card).getByText(entree))
}

beforeEach(() => vi.mocked(exportChartToCSV).mockClear())

describe('titre plein écran : le nom français du sujet (backlog-noms-fr)', () => {
  const titre = () => screen.getByRole('dialog').getAttribute('aria-label')

  it('fiche classe Aves : « … — Oiseaux » ; la ligne « Territoire » du CSV dit Oiseaux, le fichier garde « Aves »', () => {
    monter({ primaire: 'Aves', secondaire: 'classe' }, { ...BASE, nomScientifique: 'Aves', rang: 'classe' }, 'taxon')
    ouvrir('Plein écran')
    expect(titre()).toBe(`${ficheVisuLabel('phenologie')} — Oiseaux`)
    fireEvent.keyDown(document, { key: 'Escape' })
    ouvrir('Exporter les données')
    // Ligne « Territoire » : le nom affiché ; nom du fichier (5ᵉ argument) : le latin, inchangé (AC5).
    expect(vi.mocked(exportChartToCSV).mock.calls[0][2]).toBe('Oiseaux')
    expect(vi.mocked(exportChartToCSV).mock.calls[0][4]).toBe('Aves')
  })

  it('famille absente du fichier : le latin seul', () => {
    monter({ primaire: 'Succineidae', secondaire: 'famille' }, { ...BASE, nomScientifique: 'Succineidae', rang: 'famille' }, 'taxon')
    ouvrir('Plein écran')
    expect(titre()).toBe(`${ficheVisuLabel('phenologie')} — Succineidae`)
  })

  it('espèce « Citron » (Gonepteryx rhamni) : « … — Citron » ; le fichier du CSV garde le latin', () => {
    monter(
      { primaire: 'Gonepteryx rhamni', secondaire: 'Citron' },
      { ...BASE, nomScientifique: 'Gonepteryx rhamni', nomVernaculaire: 'Citron' },
      'espece',
    )
    ouvrir('Plein écran')
    expect(titre()).toBe(`${ficheVisuLabel('phenologie')} — Citron`)
    fireEvent.keyDown(document, { key: 'Escape' })
    ouvrir('Exporter les données')
    expect(vi.mocked(exportChartToCSV).mock.calls[0][2]).toBe('Citron')
    expect(vi.mocked(exportChartToCSV).mock.calls[0][4]).toBe('Gonepteryx rhamni')
  })

  it('espèce sans nom français : le latin seul', () => {
    monter({ primaire: 'Xus yus' }, { ...BASE, nomScientifique: 'Xus yus' }, 'espece')
    ouvrir('Plein écran')
    expect(titre()).toBe(`${ficheVisuLabel('phenologie')} — Xus yus`)
  })
})
