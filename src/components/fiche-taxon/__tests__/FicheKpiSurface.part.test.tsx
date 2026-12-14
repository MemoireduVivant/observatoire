// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC4) : sous des filtres hérités (ou posés), le
 * bandeau dit la part, « 38 Observations · sur 412 ». Sans filtre utilisateur : rendu historique.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { EspeceKpiSurface, TaxonKpiSurface } from '../FicheKpiSurface'

vi.mock('@/hooks/useMarquePerf', () => ({ useMarquePerf: () => undefined }))
vi.mock('@/components/fiche-taxon/FicheChipBadge', () => ({ default: () => null }))

const ESPECE = { nb_obs: 38, nb_communes: 3, an_min: 2015, an_max: 2025 }
const TAXON = { nb_obs: 38, nb_especes: 4, an_min: 2015, an_max: 2025, nb_zones: 3 }

function monter(search: string, ui: React.ReactElement) {
  window.history.replaceState(null, '', `/espece/1${search}`)
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" restoreFromUrl>
      {ui}
    </FicheStoreProvider>,
  )
}

afterEach(() => window.history.replaceState(null, '', '/'))

describe('KPI « Observations » sous filtre (AC4)', () => {
  it('espèce : filtres hérités ⇒ « Observations » et « sur 412 »', () => {
    monter('?annee_min=2015&mois=5', <EspeceKpiSurface values={ESPECE} filterable totalObs={412} />)
    expect(screen.getByText('38')).toBeInTheDocument()
    expect(screen.getByText('Observations')).toBeInTheDocument()
    expect(screen.getByText('sur 412')).toBeInTheDocument()
  })

  it('taxon : même règle', () => {
    monter('?mois=5', <TaxonKpiSurface kpi={TAXON} redrivable etatPilule={null} totalObs={412} />)
    expect(screen.getByText('sur 412')).toBeInTheDocument()
  })

  it('aucun filtre : libellé historique, aucune part', () => {
    monter('', <EspeceKpiSurface values={{ ...ESPECE, nb_obs: 412 }} filterable totalObs={412} />)
    expect(screen.getByText('Observations totales')).toBeInTheDocument()
    expect(screen.queryByText(/^sur /)).not.toBeInTheDocument()
  })
})
