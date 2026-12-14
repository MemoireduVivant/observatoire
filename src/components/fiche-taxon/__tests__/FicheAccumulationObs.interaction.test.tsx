// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test d'INTERACTION de la courbe d'accumulation d'observations (story prep-postepic16-9, AC6/AC7).
 *
 * Anti-piège #1 (« filtre inerte ») : un `height>0` ne prouve RIEN (un chart débranché a aussi
 * une hauteur). On prouve ici qu'un clic sur la COURBE D'ACCUMULATION (rep A, geste `{dim:'annee'}`)
 * traverse le VRAI câblage (`promotedSelect` → `chartSelectionToFicheFilterEvent` → `applyFilterEvent`
 * du store fiche factory) et re-dérive le DOM d'une AUTRE représentation (rep B = observations
 * annuelles, qui surligne l'année cliquée). Mirror du test d'interaction de prep-postepic16-8 —
 * pour la fiche ESPÈCE **et** la fiche TAXON.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'

// story 18-56 — le binding appelle `useRouter()` (navigation du clic barre topEspeces) ; hors
// contexte App Router next/navigation jette ⇒ stub minimal (push no-op) pour le rendu en test.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
import type { ChartSelection, ChartActiveSelection } from '@/components/dashboards/presentation/types'

// rep A : la courbe d'accumulation émet `{dim:'annee', value:2023}` au clic du bouton.
vi.mock('@/components/dashboards/presentation/AccumulationCurvePresentation', () => ({
  default: ({ onSelect }: { onSelect?: (sel: ChartSelection) => void }) => (
    <button
      data-testid="accumulation"
      data-wired={onSelect ? 'on' : 'off'}
      onClick={() => onSelect?.({ dim: 'annee', value: 2023 })}
    />
  ),
}))
// rep B : les observations annuelles exposent l'année surlignée re-dérivée du filtre fiche.
vi.mock('@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation', () => ({
  default: ({ activeSelection }: { activeSelection?: ChartActiveSelection }) => (
    <div data-testid="obs-annuelles" data-active={JSON.stringify(activeSelection?.value ?? null)} />
  ),
}))
// La carte tire maplibre-gl → indisponible en jsdom : on neutralise l'import.
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => null }))

import FicheCrossFilterBinding from '../FicheCrossFilterBinding'
import FicheTaxonCrossFilterBinding from '../FicheTaxonCrossFilterBinding'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload } from '@/types/fiche-taxon'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery', an_obs: 2023, mois_obs: 6, nb_obs: 300 },
]
const ANNUEL = [{ an_obs: 2023, nb_obs: 500, nb_especes: 12 }]
const ORDER = ['fiche.accumulationObs', 'observationsAnnuelles']
const VISIBLE = Object.fromEntries(ORDER.map((k) => [k, true]))

const ESPECE_STATS: EspeceStatsPayload = {
  kpi: { nb_obs: 500, nb_communes: 2, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }],
  annuel: ANNUEL,
  anMois: [],
  donneesVolumineuses: false,
}
const TAXON_STATS: TaxonStatsPayload = {
  kpi: { nb_obs: 500, nb_especes: 12, an_min: 2010, an_max: 2025, nb_zones: 2 },
  pheno: [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }],
  annuel: ANNUEL,
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}

describe('prep-postepic16-9 — clic accumulation (rep A) → DOM observations annuelles (rep B)', () => {
  it('ESPÈCE : clic année sur la courbe → les observations annuelles surlignent l\'année cliquée', () => {
    render(
      <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
        <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')} stats={ESPECE_STATS} filterable cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
      </FicheStoreProvider>,
    )
    expect(screen.getByTestId('accumulation')).toHaveAttribute('data-wired', 'on')
    expect(screen.getByTestId('obs-annuelles')).toHaveAttribute('data-active', 'null')

    fireEvent.click(screen.getByTestId('accumulation'))

    // Le clic a traversé le câblage réel → filters.annee = {min:2023,max:2023} → rep B re-dérive.
    expect(screen.getByTestId('obs-annuelles')).toHaveAttribute('data-active', JSON.stringify([2023]))
  })

  it('TAXON : la courbe d\'accumulation est rendue et CÂBLÉE (case présent dans le binding taxon)', () => {
    // Taxon : la courbe est STATIQUE (stats.annuel verbatim, comme observationsAnnuelles taxon —
    // pas d'activeSelection re-dérivée puisque le surlignage année n'est pas exposé sur le binding
    // taxon). On prouve donc que le case existe ET reçoit onSelect du moteur partagé (affordance on) ;
    // la re-dérivation cross-filter complète est prouvée sur ESPÈCE ci-dessus (taxon « par construction »,
    // même présentation partagée — cf. prep-postepic16-3 T5).
    render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={TAXON_STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
    expect(screen.getByTestId('accumulation')).toHaveAttribute('data-wired', 'on')
    // Le geste traverse promotedSelect → applyFilterEvent sans lever (câblage taxon valide).
    fireEvent.click(screen.getByTestId('accumulation'))
    expect(screen.getByTestId('accumulation')).toBeInTheDocument()
  })

  it('non filtrable (matière absente) : la courbe N\'est PAS câblée (affordance off)', () => {
    render(
      <FicheStoreProvider ordreFiche={[]} context="espece" rows={[]} statsOrder={ORDER} visibleStats={VISIBLE}>
        <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')} stats={ESPECE_STATS} filterable={false} cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
      </FicheStoreProvider>,
    )
    expect(screen.getByTestId('accumulation')).toHaveAttribute('data-wired', 'off')
  })
})
