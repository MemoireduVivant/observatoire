// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comptage-obs-distinctes-3-fiches-filtrees` — T5 (AC8, AC9, AC11, AC12).
 *
 * Rendu RÉEL du binding taxon, présentations mockées : sous « depuis 2000 », sans lieu, chaque
 * surface qui compte des observations lit la matière DISTINCTE (`obsDistinctes`), jamais la somme
 * des communes. La fixture porte une observation de l'espèce 1 à cheval sur deux communes.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('../sections/EspeceKpiCards', () => ({
  TaxonKpiCards: ({ values }: { values: { nb_obs: number; nb_especes: number; nb_zones: number } }) => (
    <div data-testid="cap-kpi" data-nb-obs={values.nb_obs} data-nb-especes={values.nb_especes} data-nb-zones={values.nb_zones} />
  ),
}))
vi.mock('@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation', () => ({
  default: (props: { data: unknown }) => <div data-testid="cap-annuel" data-data={JSON.stringify(props.data)} />,
}))
vi.mock('@/components/dashboards/presentation/TopEspecesBarPresentation', () => ({
  default: (props: { bars: unknown[] }) => <div data-testid="cap-topespeces" data-bars={JSON.stringify(props.bars)} />,
}))
vi.mock('@/components/dashboards/presentation/GroupBubblePresentation', () => ({
  default: (props: { bubbles?: unknown }) => <div data-testid="cap-groupes" data-bubbles={JSON.stringify(props.bubbles ?? null)} />,
}))

import FicheTaxonCrossFilterBinding from '../FicheTaxonCrossFilterBinding'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { TaxonStatsPayload, TaxonStructureCubePayload } from '@/types/fiche-taxon'
import type { FicheFilterState } from '@/lib/fiches/types'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const obs = (type: string, code: string, cd: string, an: number, nb: number, groupe = 'Oiseaux'): ObservationFiltrableRow => ({
  type_territoire: type, code_zone: code, nom_zone: code, an_obs: an, mois_obs: 5, cd_ref: cd, cd_ref_sp: cd,
  nom_valide: `Sp ${cd}`, nom_vern: `Esp ${cd}`, group1_inpn: 'Chordés', group2_inpn: groupe, ordre: 'O', famille: 'Paridae',
  classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: nb,
})

// Espèce 1, 2020 : 5 observations, dont 2 touchent A ET B ⇒ 7 rattachements de communes.
const ZONE: ObservationFiltrableRow[] = [
  obs('com', 'A', '1', 2020, 5),
  obs('com', 'B', '1', 2020, 2),
  obs('com', 'A', '2', 2021, 3, 'Mammifères'),
  obs('com', 'A', '1', 1990, 4), // hors « depuis 2000 »
]
const DISTINCT: ObservationFiltrableRow[] = [
  obs('', '', '1', 2020, 5),
  obs('', '', '2', 2021, 3, 'Mammifères'),
  obs('', '', '1', 1990, 4),
]
const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: 'A', nom_zone: 'A', an_obs: 2020, mois_obs: 5, nb_obs: 5 },
  { type_territoire: 'com', code_zone: 'B', nom_zone: 'B', an_obs: 2020, mois_obs: 5, nb_obs: 2 },
  { type_territoire: 'com', code_zone: 'A', nom_zone: 'A', an_obs: 2021, mois_obs: 5, nb_obs: 3 },
  { type_territoire: 'com', code_zone: 'A', nom_zone: 'A', an_obs: 1990, mois_obs: 5, nb_obs: 4 },
]
const STATS: TaxonStatsPayload = {
  kpi: { nb_obs: 12, nb_especes: 2, an_min: 1990, an_max: 2021, nb_zones: 2 },
  pheno: [{ mois_obs: 5, nb_obs: 12 }],
  annuel: [{ an_obs: 1990, nb_obs: 4 }, { an_obs: 2020, nb_obs: 5 }, { an_obs: 2021, nb_obs: 3 }],
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}
const ORDER = ['fiche.kpi', 'observationsAnnuelles', 'topEspeces', 'groupes']
// Cube `/structure` froid (repli verbatim) : présent pour franchir le gate de rendu du top espèces.
const CUBE_STRUCTURE = {
  especes: ['1', '2'].map((cd) => ({
    cd_ref: cd, nom_valide: `Sp ${cd}`, nom_vern: `Esp ${cd}`, group2_inpn: cd === '1' ? 'Oiseaux' : 'Mammifères',
    famille: 'Paridae', ordre: 'O', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
    annees: [{ an_obs: 2020, nb_obs: 99 }],
  })),
  // Saisonnalité à 2 groupes : franchit le gate de cardinalité des graphes de groupes.
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 99 },
    { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 99 },
  ],
} as unknown as TaxonStructureCubePayload

function Seed({ distinct }: { distinct: ObservationFiltrableRow[] | null }) {
  const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
  React.useEffect(() => { setObsFiltrables(ZONE, {}, distinct) }, [setObsFiltrables, distinct])
  return null
}

function renderFiche(filters: Partial<FicheFilterState>, distinct: ObservationFiltrableRow[] | null = DISTINCT) {
  return render(
    <FicheStoreProvider ordreFiche={[]}
      context="taxon"
      rows={ROWS}
      statsOrder={ORDER}
      visibleStats={Object.fromEntries(ORDER.map((k) => [k, true]))}
      filters={{ ...EMPTY_FICHE_FILTERS, ...filters }}
    >
      <Seed distinct={distinct} />
      <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
        donneesVolumineuses={false}
        stats={STATS}
        filterable
        rang="famille"
        cdRefNum={10000}
        lbNom="Paridae"
        maillesEndpoint="/api/taxons/famille/10000/mailles"
        mapAriaLabel="Carte"
        cubeStructure={CUBE_STRUCTURE}
      />
    </FicheStoreProvider>,
  )
}

const DEPUIS_2000 = { annee: { min: 2000, max: null } }

describe('fiche taxon « depuis 2000 », sans lieu : les observations viennent de la matière distincte', () => {
  it('AC8 — KPI : 8 observations (5 + 3), pas 10 ; espèces et zones inchangées', () => {
    renderFiche(DEPUIS_2000)
    const kpi = screen.getByTestId('cap-kpi')
    expect(kpi).toHaveAttribute('data-nb-obs', '8')
    expect(kpi).toHaveAttribute('data-nb-especes', '2')
    expect(kpi).toHaveAttribute('data-nb-zones', '2')
  })

  it('AC8 — série annuelle au point : 2020 = 5 (et non 7)', () => {
    renderFiche(DEPUIS_2000)
    const data = JSON.parse(screen.getByTestId('cap-annuel').getAttribute('data-data')!) as Array<Record<string, unknown>>
    const y2020 = data.find((d) => String(d.year ?? d.an_obs) === '2020')
    expect(JSON.stringify(y2020)).toContain('5')
    expect(JSON.stringify(y2020)).not.toContain('7')
  })

  it('AC11 — top espèces et groupes : l’espèce 1 pèse 5 observations', () => {
    renderFiche(DEPUIS_2000)
    const bars = JSON.parse(screen.getByTestId('cap-topespeces').getAttribute('data-bars')!) as Array<{ cdRef?: string; nbObs?: number; value?: number }>
    expect(JSON.stringify(bars)).toMatch(/"nbObs":5/)
    expect(JSON.stringify(bars)).not.toMatch(/"nbObs":7/)
    const bubbles = JSON.parse(screen.getByTestId('cap-groupes').getAttribute('data-bubbles')!) as Array<{ id: string; value: number }>
    expect(bubbles.find((b) => b.id === 'Oiseaux')?.value).toBe(5)
  })

  it('AC9 — un groupe sélectionné : KPI = somme distincte du groupe', () => {
    renderFiche({ ...DEPUIS_2000, groupe: ['Oiseaux'] })
    expect(screen.getByTestId('cap-kpi')).toHaveAttribute('data-nb-obs', '5')
  })

  it('AC12 — un lieu posé : somme sur UNE zone, inchangée (A : 5 + 3)', () => {
    renderFiche({ ...DEPUIS_2000, geographic: 'A' })
    expect(screen.getByTestId('cap-kpi')).toHaveAttribute('data-nb-obs', '8')
    renderFiche({ ...DEPUIS_2000, geographic: 'B' })
    expect(screen.getAllByTestId('cap-kpi')[1]).toHaveAttribute('data-nb-obs', '2')
  })

  it('témoin : sans matière distincte (instance sans la VM), le repli rend l’ancien calcul', () => {
    renderFiche(DEPUIS_2000, null)
    expect(screen.getByTestId('cap-kpi')).toHaveAttribute('data-nb-obs', '10')
  })
})
