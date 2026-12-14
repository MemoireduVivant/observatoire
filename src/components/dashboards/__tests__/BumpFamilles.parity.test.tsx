// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde-fou de PARITÉ DE CLASSEMENT (story 18-45, AC3) — preuve byte-proche que le sélecteur PUR
 * fiche `famillesRankFromRows` produit EXACTEMENT le même classement que la pipeline TERRITOIRE
 * (le wrapper `BumpFamilles` store-couplé) sur une FIXTURE PARTAGÉE.
 *
 * Méthode : on exprime UN MÊME jeu de données dans les DEUX formes (territoire `observations` +
 * `speciesData` ; grain-ligne `{an_obs, nb_obs, famille, cd_ref}`), on rend `<BumpFamilles>` en
 * capturant le prop `series` qu'il passe à `<BumpFamillesPresentation>` (mockée), et on le compare
 * en profondeur à `famillesRankFromRows(grainRows)`. S'ils divergent, la parité a cassé.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import BumpFamilles from '../BumpFamilles'
import { famillesRankFromRows } from '@/lib/fiches/crossFilterDerive'

// ─── FIXTURE PARTAGÉE ────────────────────────────────────────────────────────
// (cdRef, famille, année, nb_obs). Anatidae porte DEUX cd_ref (preuve d'agrégation par famille) ;
// inversion de classement 2020↔2021 ; Paridae à 2 points (absente 2022 → null) ; Solo à 1 point
// (filtrée par le seuil ≥ 2). Années 4 chiffres ⇒ tri lexicographique territoire ≡ tri numérique.
const FIXTURE: { cdRef: string; famille: string; year: number; nb: number }[] = [
  { cdRef: '11', famille: 'Anatidae', year: 2020, nb: 60 },
  { cdRef: '12', famille: 'Anatidae', year: 2020, nb: 40 },
  { cdRef: '11', famille: 'Anatidae', year: 2021, nb: 50 },
  { cdRef: '11', famille: 'Anatidae', year: 2022, nb: 10 },
  { cdRef: '20', famille: 'Carabidae', year: 2020, nb: 10 },
  { cdRef: '20', famille: 'Carabidae', year: 2021, nb: 80 },
  { cdRef: '20', famille: 'Carabidae', year: 2022, nb: 90 },
  { cdRef: '30', famille: 'Paridae', year: 2020, nb: 5 },
  { cdRef: '30', famille: 'Paridae', year: 2021, nb: 5 },
  { cdRef: '40', famille: 'Solo', year: 2020, nb: 1 },
]

const grainRows = FIXTURE.map((f) => ({ an_obs: f.year, nb_obs: f.nb, famille: f.famille, cd_ref: f.cdRef }))

const observations = FIXTURE.map((f) => ({ 'Cd Ref': f.cdRef, 'An Obs': f.year, 'Mois Obs': 3, 'Nb Obs': f.nb }))
const speciesData = new Map(
  [...new Set(FIXTURE.map((f) => f.cdRef))].map((cd) => {
    const famille = FIXTURE.find((f) => f.cdRef === cd)!.famille
    return [cd, { cdRef: cd, famille }]
  }),
)

const filters = {
  selectedMois: null, anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null, selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null, selectedFamille: null,
  selectedRedListCategory: null, selectedStatutReglementaire: null, selectedDate: null, selectedAnnee: null,
}

// ⚠️ État STABLE par référence (Map/objets figés au module) — un objet neuf par appel rendrait les
// deps du useEffect instables → boucle de rendu infinie (crash worker). Miroir du test comparison.
const communeData = new Map([['80021', { nom: 'Abbeville', observations, phenologie: [] }]])
const storeState = { communeData, speciesData, filters, applyFilterEvent: vi.fn() }

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => storeState),
}))

// filterObservations identité → le classement porte sur TOUTES les obs (isole la pipeline de rang).
vi.mock('../../../utils/filterUtils', () => ({ filterObservations: (obs: unknown[]) => obs }))

// Présentation mockée : capture le prop `series` que le wrapper territoire lui passe.
let capturedSeries: unknown = null
vi.mock('../presentation/BumpFamillesPresentation', () => ({
  default: ({ series }: { series: unknown }) => {
    capturedSeries = series
    return <div data-testid="bump-presentation" />
  },
}))

describe('BumpFamilles — parité de classement territoire ↔ fiche (story 18-45, AC3)', () => {
  it('le `series` du wrapper territoire === famillesRankFromRows(grain équivalent) (deep-equal)', async () => {
    capturedSeries = null
    render(<BumpFamilles codeZone="80021" />)
    await waitFor(() => expect(capturedSeries).not.toBeNull())
    expect(capturedSeries).toEqual(famillesRankFromRows(grainRows))
  })

  it('le classement attendu est non trivial (inversion temporelle + filtre ≥ 2 points)', () => {
    const series = famillesRankFromRows(grainRows)
    // Solo (1 point) éliminée ; ordre par total décroissant : Carabidae(180) > Anatidae(160) > Paridae(10).
    expect(series.map((s) => s.id)).toEqual(['Carabidae', 'Anatidae', 'Paridae'])
  })
})
