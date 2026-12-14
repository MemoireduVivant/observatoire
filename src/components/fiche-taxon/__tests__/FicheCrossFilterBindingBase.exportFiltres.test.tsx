// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-export-png-1-filtres-et-periode` (AC2, AC4) : le PNG d'une fiche filtrée dit ses
 * filtres et sa période filtrée.
 *
 * Capture du 2026-10-12, fiche classe Mammifères : mêmes filtres que le PNR Baie de
 * Somme (2000 à 2020, Préoccupation mineure, ZNIEFF déterminante), mais AUCUNE ligne « Filtres
 * actifs » et « Période : 1869 — 2026 ». On rend le VRAI binding sous un store filtré et on lit la
 * méta que le host monté donne à la carte d'export.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import type { ChartActionsHost } from '@/lib/chart-actions/chartActionsHost'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: () => <div data-testid="pheno" />,
}))

// Capture du host réellement monté par le binding (la valeur de son Provider).
const hosts = vi.hoisted(() => [] as ChartActionsHost[])
vi.mock('@/lib/chart-actions/ChartActionsHostContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chart-actions/ChartActionsHostContext')>()
  const Provider = actual.ChartActionsHostProvider
  return {
    ...actual,
    ChartActionsHostProvider: (props: React.ComponentProps<typeof Provider>) => {
      if (props.value) hosts.push(props.value)
      return <Provider {...props} />
    },
  }
})

import FicheCrossFilterBindingBase from '../FicheCrossFilterBindingBase'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { FicheExportIdentity } from '@/lib/fiches/ficheChartHost'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2010, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery', an_obs: 2015, mois_obs: 6, nb_obs: 300 },
]
const IDENTITE: FicheExportIdentity = {
  nomVernaculaire: 'Mammifères',
  nomScientifique: 'Mammalia',
  nbObs: 500,
  periodeDebut: 1869,
  periodeFin: 2026,
  ficheUrl: 'https://exemple.org/taxon/classe/186233',
  orgName: 'Observatoire',
}

function metaSous(filters: FicheFilterState) {
  render(
    <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={['phenologie']} visibleStats={{ phenologie: true }} filters={filters}>
      <FicheCrossFilterBindingBase affichage={affichageFicheDeTest('espece')}
        filterable
        statsPheno={[{ mois_obs: 5, nb_obs: 200 }]}
        subject={{ primaire: 'Mammalia', secondaire: 'classe' }}
        exportIdentity={IDENTITE}
        renderRangStat={() => null}
      />
    </FicheStoreProvider>,
  )
  return hosts[hosts.length - 1].getExportCardMeta('phenologie')
}

beforeEach(() => {
  hosts.length = 0
})

describe('backlog-export-png-1 : le PNG de la fiche porte ses filtres (AC2)', () => {
  it('fiche filtrée comme la capture : ligne « Filtres actifs » au format D2, période filtrée', () => {
    const meta = metaSous({
      temporal: null,
      geographic: null,
      annee: { min: 2000, max: 2020 },
      listeRouge: ['LC'],
      statutReglementaire: ['znieff'],
      excludeIncompleteYear: true,
    })
    expect(meta.filtersSummary).toBe(
      "Depuis l'année : 2000 | Jusque l'année : 2020 | Liste rouge : Préoccupation mineure · toutes portées | Réglementaire : ZNIEFF dét.",
    )
    expect(meta.periodSummary).toBe('2000–2020')
  })

  it('aucun filtre : pas de ligne, la période des données (année en cours exclue par le cadrage)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-03-01T12:00:00Z'))
    try {
      const meta = metaSous({ temporal: null, geographic: null, excludeIncompleteYear: true })
      expect(meta.filtersSummary).toBeUndefined()
      expect(meta.periodSummary).toBe('1869–2026')
    } finally {
      vi.useRealTimers()
    }
  })

  it('lieu filtré : nommé depuis la matière ; taxo gardé sur le PNG même si sa pastille vit ailleurs', () => {
    const meta = metaSous({ temporal: null, geographic: '80021', taxo: ['Chiroptera'] })
    // Série `backlog-noms-fr` (story 4) : la ligne affichée nomme le sous-groupe en français ; le jeton
    // du nom de fichier, lui, reste latin (`jetonsFiltresFiche`).
    expect(meta.filtersSummary).toBe('Territoire : Saint-Valery | Taxon : Chiroptères')
    expect(meta.filenameTokens).toEqual(['Saint-Valery', 'Chiroptera'])
  })
})
