// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests story 15-9 — hook `useFicheDerivedData` (câblage data fiche explorable).
 *
 * Couvre : alimentation store (`setRows`), shape filtrée + `available*` (AC2),
 * `donneesLimitees` + garde A.8 (CS4), état vide réservé au filtre à 0 observation,
 * fallback `{ rows: [] }` (AC4), dégradation `tooLarge` (AC4bis), et le THROW
 * hors Provider (AC2).
 */
import type { ReactNode } from 'react'
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFicheDerivedData } from '../useFicheDerivedData'
import type {
  TerritoireBreakdownRow,
  TerritoiresBreakdownPayload,
} from '@/lib/fiches/territoiresQuery'

function row(over: Partial<TerritoireBreakdownRow>): TerritoireBreakdownRow {
  return {
    type_territoire: 'com',
    code_zone: '80001',
    nom_zone: 'Zone',
    an_obs: 2020,
    mois_obs: 5,
    nb_obs: 1,
    ...over,
  }
}

// Matière : Zone A riche (100 obs), Zone B rare (3 obs) → total 103.
const ROWS: TerritoireBreakdownRow[] = [
  row({ code_zone: 'A', nom_zone: 'Alpha', an_obs: 2020, mois_obs: 3, nb_obs: 60 }),
  row({ code_zone: 'A', nom_zone: 'Alpha', an_obs: 2021, mois_obs: 7, nb_obs: 40 }),
  row({ code_zone: 'B', nom_zone: 'Bravo', an_obs: 2022, mois_obs: 5, nb_obs: 3 }),
]

const wrapper = ({ children }: { children: ReactNode }) => (
  <FicheStoreProvider>{children}</FicheStoreProvider>
)

/** Rend le hook dérivé + les filtres + les rows du store dans un seul harness. */
function renderDerived(territoires: TerritoiresBreakdownPayload | null, kpiNbObs: number) {
  return renderHook(
    () => ({
      derived: useFicheDerivedData(territoires, kpiNbObs),
      filters: useFicheFilters(),
      storeRows: useFicheStore((s) => s.rows),
    }),
    { wrapper },
  )
}

describe('useFicheDerivedData — alimentation store + shape (AC2)', () => {
  it('pousse les rows dans le store fiche (setRows)', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    expect(result.current.storeRows).toEqual(ROWS)
  })

  it('dérive availableYears/Months/Territoires depuis rows (source temporelle unique D3)', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    expect(result.current.derived.availableYears).toEqual([2020, 2021, 2022])
    expect(result.current.derived.availableMonths).toEqual([3, 5, 7])
    expect(result.current.derived.availableTerritoires.map((t) => t.code_zone)).toEqual(['A', 'B'])
    expect(result.current.derived.hasTerritoires).toBe(true)
  })

  it('expose data = toutes les rows à l’état non filtré', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    expect(result.current.derived.data).toHaveLength(3)
    expect(result.current.derived.isFiltered).toBe(false)
  })
})

describe('useFicheDerivedData — donneesLimitees garde A.8 non filtré (AC3 / CS4)', () => {
  it('non filtré ⇒ kpi.nb_obs ≥ seuil → donneesLimitees=false', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('non filtré ⇒ kpi.nb_obs < seuil → donneesLimitees=true (garde = kpi, PAS somme rows)', () => {
    // Même si la matière somme à 103, la garde non-filtrée suit kpi.nb_obs (=2).
    const { result } = renderDerived({ rows: ROWS }, 2)
    expect(result.current.derived.donneesLimitees).toBe(true)
  })
})

describe('useFicheDerivedData — filtre sans observation (backlog-fiche-filtre-sous-seuil)', () => {
  // Bug terrain 2026-10-02 : Leucorrhinia rubicunda (65358), clic sur 2015 (2 observations) ⇒
  // « Aucune observation sur ce filtre » et toutes les représentations masquées. L'état vide se
  // déclenchait sous le seuil « données limitées » (5) au lieu de 0. Décision PO : sous filtre, la
  // grille s'affiche dès 1 observation ; seul un filtre à 0 sort l'état vide.

  it('filtre vers un territoire rare (3 obs, sous le seuil) ⇒ grille, ni état vide ni repli', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    expect(result.current.derived.donneesLimitees).toBe(false)
    expect(result.current.derived.filtreSansObservation).toBe(false)

    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
    })
    expect(result.current.derived.isFiltered).toBe(true)
    expect(result.current.derived.data).toHaveLength(1)
    expect(result.current.derived.filtreSansObservation).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('année cliquée qui garde 2 observations (cas 65358 × 2015) ⇒ grille', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'anneeSelect', value: 2022, source: 'test' })
    })
    expect(result.current.derived.isFiltered).toBe(true)
    expect(result.current.derived.filtreSansObservation).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('filtre à 0 observation ⇒ état vide (filtreSansObservation), relâché ⇒ grille', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    // Zone B n'a d'observations qu'en mai : B × mars = 0.
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
      result.current.filters.applyFilterEvent({ axis: 'temporal', value: 3, source: 'test' })
    })
    expect(result.current.derived.filtreSansObservation).toBe(true)
    expect(result.current.derived.donneesLimitees).toBe(true)

    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'temporal', value: 3, source: 'test' })
    })
    expect(result.current.derived.filtreSansObservation).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('filtre vers un territoire riche (≥5 obs) ⇒ grille', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'A', source: 'test' })
    })
    expect(result.current.derived.data).toHaveLength(2)
    expect(result.current.derived.filtreSansObservation).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('espèce globalement rare (kpi < seuil) filtrée sur ses observations ⇒ repli, pas état vide', () => {
    const { result } = renderDerived({ rows: [row({ code_zone: 'B', nb_obs: 3 })] }, 3)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
    })
    expect(result.current.derived.filtreSansObservation).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(true)
  })
})

describe('useFicheDerivedData — cible du bouton de sortie de l’état vide', () => {
  it('seul le lieu est posé ⇒ réinitialiser le lieu', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
    })
    expect(result.current.derived.sortieEtatVide).toBe('lieu')
  })

  it('une année cliquée, sans lieu ⇒ réinitialiser les filtres (le lieu seul ne sortirait de rien)', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'anneeSelect', value: 2015, source: 'test' })
    })
    expect(result.current.derived.sortieEtatVide).toBe('tout')
  })

  it('lieu + mois ⇒ réinitialiser les filtres', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
      result.current.filters.applyFilterEvent({ axis: 'temporal', value: 3, source: 'test' })
    })
    expect(result.current.derived.sortieEtatVide).toBe('tout')
  })
})

describe('useFicheDerivedData — fallback route absente { rows: [] } (AC4)', () => {
  it('rows vides ⇒ filtre indisponible, donneesLimitees=kpi (pas déclenché par matière vide)', () => {
    const { result } = renderDerived({ rows: [] }, 100)
    expect(result.current.derived.hasTerritoires).toBe(false)
    expect(result.current.derived.availableMonths).toEqual([])
    expect(result.current.derived.availableTerritoires).toEqual([])
    expect(result.current.derived.tooLarge).toBe(false)
    // kpi=100 ≥ seuil → false, même si la matière est vide (garde A.8).
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('territoires=null (pas encore chargé) ⇒ donneesLimitees suit kpi, aucun throw', () => {
    const { result } = renderDerived(null, 2)
    expect(result.current.derived.hasTerritoires).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(true)
  })
})

describe('useFicheDerivedData — dégradation tooLarge (AC4bis / D5bis)', () => {
  it('tooLarge ⇒ flag + count exposés, filtres indisponibles, PAS de bascule donneesLimitees', () => {
    const { result } = renderDerived({ rows: [], tooLarge: true, count: 277000 }, 100)
    expect(result.current.derived.tooLarge).toBe(true)
    expect(result.current.derived.count).toBe(277000)
    // Cross-filtering territorial ET temporel indisponible (available* vides).
    expect(result.current.derived.availableMonths).toEqual([])
    expect(result.current.derived.availableYears).toEqual([])
    expect(result.current.derived.availableTerritoires).toEqual([])
    // Matière vide tooLarge ne déclenche PAS le fallback (garde A.8, kpi=100).
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('tooLarge + kpi.nb_obs < seuil ⇒ donneesLimitees=true (garde kpi inchangée)', () => {
    const { result } = renderDerived({ rows: [], tooLarge: true, count: 277000 }, 3)
    expect(result.current.derived.tooLarge).toBe(true)
    expect(result.current.derived.donneesLimitees).toBe(true)
  })

  it('tooLarge + filtre actif + kpi ≥ seuil ⇒ donneesLimitees reste false (guard kpi, pas somme rows vides)', () => {
    // Sans ce test, deriveFiltreSansObservation([], filters) retournerait sum=0 → true (invariant AC4bis violé).
    const { result } = renderDerived({ rows: [], tooLarge: true, count: 277000 }, 100)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'A', source: 'test' })
    })
    expect(result.current.derived.isFiltered).toBe(true)
    expect(result.current.derived.tooLarge).toBe(true)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })
})

describe('useFicheDerivedData — défaut année admin neutralisé (story 12-3, AC5)', () => {
  /** Harness avec un défaut année admin injecté à l'init vierge du store. */
  function renderWithDefault(
    territoires: TerritoiresBreakdownPayload | null,
    kpiNbObs: number,
    defautAnneeDebut: number,
  ) {
    const wrapperDefault = ({ children }: { children: ReactNode }) => (
      <FicheStoreProvider defautAnneeDebut={defautAnneeDebut}>{children}</FicheStoreProvider>
    )
    return renderHook(
      () => ({
        derived: useFicheDerivedData(territoires, kpiNbObs),
        filters: useFicheFilters(),
      }),
      { wrapper: wrapperDefault },
    )
  }

  it('défaut seul posé (depuis 2021) + kpi ≥ seuil ⇒ donneesLimitees=false ET isFiltered=false', () => {
    // Sans neutralisation, l'année non-vide ferait basculer la garde en mode dynamique.
    const { result } = renderWithDefault({ rows: ROWS }, 103, 2021)
    expect(result.current.derived.isFiltered).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
    // La matière est tout de même filtrée côté charts (2021 + 2022 → 2 lignes).
    expect(result.current.derived.data).toHaveLength(2)
  })

  it('défaut seul qui réduit la matière sous le seuil ⇒ ne bascule PAS (garde = kpi, AC5)', () => {
    // depuis 2022 → seule Zone B 2022 (3 obs) passe. En mode dynamique pur : 3 < 5 → true.
    // La neutralisation du défaut garde la sémantique kpi (=103 ≥ 5) → false.
    const { result } = renderWithDefault({ rows: ROWS }, 103, 2022)
    expect(result.current.derived.isFiltered).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('un filtre UTILISATEUR par-dessus le défaut ⇒ vue filtrée, grille dès 1 observation (AC5)', () => {
    const { result } = renderWithDefault({ rows: ROWS }, 103, 2021)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
    })
    // Défaut (depuis 2021) ET zone B → Zone B 2022 = 3 obs : sous le seuil, mais pas vide.
    expect(result.current.derived.isFiltered).toBe(true)
    expect(result.current.derived.filtreSansObservation).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('le défaut admin seul ne compte jamais comme filtre utilisateur pour la sortie', () => {
    const { result } = renderWithDefault({ rows: ROWS }, 103, 2021)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'geographic', value: 'B', source: 'test' })
    })
    expect(result.current.derived.sortieEtatVide).toBe('lieu')
  })

  it('défaut posé mais espèce globalement rare (kpi < seuil) ⇒ donneesLimitees=true via kpi', () => {
    const { result } = renderWithDefault({ rows: ROWS }, 2, 2021)
    expect(result.current.derived.isFiltered).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(true)
  })
})

describe('useFicheDerivedData — garde Provider (AC2)', () => {
  it('THROW explicite hors <FicheStoreProvider>', () => {
    expect(() => renderHook(() => useFicheDerivedData({ rows: ROWS }, 103))).toThrow(
      /FicheStoreProvider/,
    )
  })
})

describe('useFicheDerivedData : périmètre espèce (story backlog-fiche-espece-perimetre-sous-especes, AC12/AC15)', () => {
  it('le choix « avec ses sous-espèces » SEUL : pas de vue filtrée, garde lue sur le KPI du périmètre', () => {
    // Matière du GROUPE déjà servie (9 obs) : le KPI du périmètre actif sort du repli.
    const { result } = renderDerived({ rows: [row({ nb_obs: 9 })] }, 9)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 'test' })
    })
    expect(result.current.derived.isFiltered).toBe(false)
    expect(result.current.derived.donneesLimitees).toBe(false)
  })

  it('le choix + un autre axe : vue filtrée (le bandeau s’affiche)', () => {
    const { result } = renderDerived({ rows: ROWS }, 103)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 'test' })
      result.current.filters.applyFilterEvent({ axis: 'temporal', value: 3, source: 'test' })
    })
    expect(result.current.derived.isFiltered).toBe(true)
  })

  it('sous le seuil dans son périmètre : le choix seul ne masque pas le repli « données limitées »', () => {
    const { result } = renderDerived({ rows: [row({ nb_obs: 2 })] }, 2)
    act(() => {
      result.current.filters.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 'test' })
    })
    expect(result.current.derived.donneesLimitees).toBe(true)
    expect(result.current.derived.isFiltered).toBe(false)
  })
})
