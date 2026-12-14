// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — RE-DÉRIVATION RÉELLE des chiffres de fiche espèce (prep-postepic16-6, P3/P4).
 *
 * Vérifie qu'un filtre (mois, lieu, année) RECALCULE le KPI et l'annuel — pas seulement
 * surligner — à parité avec la fiche territoire. KPI/annuel sont MOCKÉS pour capturer leurs
 * props (le rendu Nivo est testé ailleurs). Les charts re-dérivent depuis la matière `rows`.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('../sections/EspeceKpiCards', () => ({
  default: ({ values }: { values: { nb_obs: number; nb_communes: number; an_min: number | null; an_max: number | null } }) => (
    <div
      data-testid="cap-kpi"
      data-nb-obs={values.nb_obs}
      data-nb-communes={values.nb_communes}
      data-an-min={String(values.an_min)}
      data-an-max={String(values.an_max)}
    />
  ),
}))
vi.mock('../sections/EspeceMapClientLoader', () => ({
  default: () => <div data-testid="cap-map" />,
}))
vi.mock('@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation', () => ({
  default: ({ data, activeSelection }: { data: Array<{ year: string }>; activeSelection?: { value: unknown } }) => (
    <div
      data-testid="cap-annuel"
      data-years={JSON.stringify(data.map((d) => d.year))}
      data-active={JSON.stringify(activeSelection?.value ?? null)}
    />
  ),
}))

import FicheCrossFilterBinding from '../FicheCrossFilterBinding'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

// Matière de ZONE (rattachements). ⚠️ Story comptage 3 (AC22) — la fixture porte UNE observation à
// cheval sur les deux communes (février 2021) : elle vit dans 80002 ET dans 80001. Tant que zone et
// distinct donnaient le même chiffre, ce test ne pouvait pas voir le gonflement.
//   mois 2, zone     : 12 (80001, 2019) + 3 (80002, 2021) + 1 (80001, 2021, même obs) = 16 rattachements
//   mois 2, distinct : 12 (2019) + 3 (2021)                                           = 15 observations
const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2019, mois_obs: 2, nb_obs: 12 },
  { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 8 },
  { type_territoire: 'com', code_zone: '80001', nom_zone: 'Abbeville', an_obs: 2021, mois_obs: 2, nb_obs: 1 },
  { type_territoire: 'com', code_zone: '80002', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 2, nb_obs: 3 },
]

// KPI/annuel serveur VOLONTAIREMENT distincts de la somme des rows → prouve statique vs dérivé.
// `anMois` = la matière DISTINCTE (réponse froide de `/stats`, observations distinctes, D3).
const STATS = {
  kpi: { nb_obs: 999, nb_communes: 5, an_min: 2000, an_max: 2025 },
  pheno: [{ mois_obs: 2, nb_obs: 15 }],
  annuel: [{ an_obs: 2018, nb_obs: 50 }, { an_obs: 2019, nb_obs: 60 }, { an_obs: 2020, nb_obs: 70 }],
  anMois: [
    { an_obs: 2019, mois_obs: 2, nb_obs: 12 },
    { an_obs: 2020, mois_obs: 6, nb_obs: 8 },
    { an_obs: 2021, mois_obs: 2, nb_obs: 3 },
  ],
} as unknown as EspeceStatsPayload

const ORDER = ['fiche.kpi', 'observationsAnnuelles']
const VISIBLE = Object.fromEntries(ORDER.map((k) => [k, true]))

/** Driver : émet un FicheFilterEvent (clic chart simulé) depuis le store fiche. */
function Driver() {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <>
      <button onClick={() => applyFilterEvent({ axis: 'temporal', value: 2, source: 't' })}>seed-mois</button>
      <button onClick={() => applyFilterEvent({ axis: 'geographic', value: '80001', source: 't' })}>seed-lieu</button>
      {/* prep-postepic16-10 — un clic année pose désormais le SET (anneeSelect), pas la borne. */}
      <button onClick={() => applyFilterEvent({ axis: 'anneeSelect', value: 2020, source: 't' })}>seed-annee</button>
      <button onClick={() => applyFilterEvent({ axis: 'anneeSelect', value: 2018, source: 't' })}>seed-annee-2018</button>
      <button onClick={() => applyFilterEvent({ axis: 'anneeSelect', value: 2019, source: 't' })}>seed-annee-2019</button>
    </>
  )
}

function renderBinding() {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
      <Driver />
      <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')} stats={STATS} filterable cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
    </FicheStoreProvider>,
  )
}

describe('prep-postepic16-6 — KPI re-dérivé (AC1)', () => {
  it('état non filtré ⇒ KPI = stats.kpi serveur (verbatim)', () => {
    renderBinding()
    expect(screen.getByTestId('cap-kpi')).toHaveAttribute('data-nb-obs', '999')
  })

  it('clic Février ⇒ KPI recalculé en OBSERVATIONS (15), jamais en rattachements de communes (16)', () => {
    renderBinding()
    fireEvent.click(screen.getByText('seed-mois'))
    const kpi = screen.getByTestId('cap-kpi')
    // Story comptage 3 (AC22) — réécrit, pas affaibli : l'ancienne somme des communes donnerait 16.
    expect(kpi).toHaveAttribute('data-nb-obs', '15')
    expect(kpi).toHaveAttribute('data-nb-communes', '2')
    expect(kpi).toHaveAttribute('data-an-min', '2019')
    expect(kpi).toHaveAttribute('data-an-max', '2021')
  })

  it('clic lieu 80001 ⇒ KPI recalculé sur la zone', () => {
    renderBinding()
    fireEvent.click(screen.getByText('seed-lieu'))
    const kpi = screen.getByTestId('cap-kpi')
    expect(kpi).toHaveAttribute('data-nb-obs', '21') // 12 + 8 + 1 : somme sur UNE zone, exacte
    expect(kpi).toHaveAttribute('data-nb-communes', '1')
  })
})

describe('prep-postepic16-6 — annuel re-dérivé + exclusion d’axe (AC2)', () => {
  it('état non filtré ⇒ annuel = stats.annuel serveur (toutes les années)', () => {
    renderBinding()
    expect(screen.getByTestId('cap-annuel')).toHaveAttribute('data-years', JSON.stringify(['2018', '2019', '2020']))
  })

  it('clic année (SET) ⇒ annuel GARDE toutes les barres + surligne l’année (pas d’effondrement, prep-postepic16-10)', () => {
    renderBinding()
    fireEvent.click(screen.getByText('seed-annee'))
    const annuel = screen.getByTestId('cap-annuel')
    // Le SET est EXCLU de la re-dérivation (set seul ⇒ stats.annuel verbatim) — barres intactes …
    expect(annuel).toHaveAttribute('data-years', JSON.stringify(['2018', '2019', '2020']))
    // … et 2020 (cliquée) est surlignée via le set.
    expect(annuel).toHaveAttribute('data-active', JSON.stringify([2020]))
  })

  it('clic lieu ⇒ annuel re-dérivé sur la zone (toutes ses années)', () => {
    renderBinding()
    fireEvent.click(screen.getByText('seed-lieu'))
    // 80001 a des obs en 2019, 2020 et 2021.
    expect(screen.getByTestId('cap-annuel')).toHaveAttribute('data-years', JSON.stringify(['2019', '2020', '2021']))
  })
})

describe('prep-postepic16-10 — multi-sélection cumulative d’années (AC7)', () => {
  it('clic 2018 PUIS 2019 ⇒ set cumulatif [2018,2019] surligné ; re-clic 2018 ⇒ [2019]', () => {
    renderBinding()
    const annuel = screen.getByTestId('cap-annuel')

    fireEvent.click(screen.getByText('seed-annee-2018'))
    expect(annuel).toHaveAttribute('data-active', JSON.stringify([2018]))

    // Empilement NON destructif (impossible avec un range {min,max}) — les barres ne s'effondrent pas.
    fireEvent.click(screen.getByText('seed-annee-2019'))
    expect(annuel).toHaveAttribute('data-active', JSON.stringify([2018, 2019]))
    expect(annuel).toHaveAttribute('data-years', JSON.stringify(['2018', '2019', '2020']))

    // Re-clic 2018 → retiré du set (toggle off), 2019 reste.
    fireEvent.click(screen.getByText('seed-annee-2018'))
    expect(annuel).toHaveAttribute('data-active', JSON.stringify([2019]))
  })
})
