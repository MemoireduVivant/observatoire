// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du hook `useFicheDrillBack` (story 18-64 — pilule de drill bornée au rang fiche).
 *
 * Vérifie le CONTRAT observable du hook par-dessus le ficheStore réel (`FicheStoreProvider`) :
 *  - plancher ⇒ `pilule === null` (ADR-18D-06 : aucune pilule = signal de départ) ;
 *  - un maillon de chaîne posé ⇒ pilule `{ labelParent, depth }`, `labelParent` nommant le niveau
 *    où le clic RAMÈNE (le maillon après remontée, sinon le taxon de la fiche, traduit) ;
 *  - `popOneLevel()` remonte d'un cran et RETOMBE au plancher (no-op au-delà — borné) ;
 *  - BORNE (ADR-18D-02) : un filtre AU-DESSUS du rang de la fiche (hors chaîne tronquée) est
 *    IGNORÉ ⇒ jamais de pilule proposant de franchir le taxon de la fiche.
 *
 * Le store n'importe JAMAIS `useAppStore` (isolation AD1/CS4) — testé via `FicheStoreProvider`.
 */
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useFicheDrillBack } from '@/hooks/useFicheDrillBack'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'

/** Wrapper Provider injectant un état de filtre EXPLICITE (échappatoire de test, options). */
function makeWrapper(filters: FicheFilterState) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <FicheStoreProvider filters={filters}>{children}</FicheStoreProvider>
  }
}

const empty = (): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS })

/** Taxon de la fiche : `Chordata` se traduit « Chordés » (`taxonLabelsFr`). */
const NOM_FICHE = 'Chordata'

function renderDrill(rang: TaxonRang, filters: FicheFilterState) {
  return renderHook(() => useFicheDrillBack(rang, NOM_FICHE), { wrapper: makeWrapper(filters) })
}

describe('useFicheDrillBack — pilule bornée au rang de la fiche', () => {
  it('plancher (aucun axe taxo posé) ⇒ pilule null', () => {
    const { result } = renderDrill('phylum', empty())
    expect(result.current.pilule).toBeNull()
  })

  it('group2 posé sur fiche phylum ⇒ la pilule nomme la FICHE (où le clic ramène), traduite, depth 1', () => {
    const { result } = renderDrill('phylum', { ...empty(), groupe: ['Oiseaux'] })
    expect(result.current.pilule).toEqual({ labelParent: 'Chordés', depth: 1 })
  })

  it('fiche Animalia descendue dans un embranchement ⇒ « Animaux », jamais l’embranchement quitté', () => {
    const { result } = renderHook(() => useFicheDrillBack('regne', 'Animalia'), {
      wrapper: makeWrapper({ ...empty(), taxo: ['Chordata'], taxoCol: 'phylum' }),
    })
    expect(result.current.pilule).toEqual({ labelParent: 'Animaux', depth: 1 })
  })

  it('popOneLevel() remonte d’un cran ⇒ retour au plancher (pilule null)', () => {
    const { result } = renderDrill('phylum', { ...empty(), groupe: ['Oiseaux'] })
    expect(result.current.pilule).not.toBeNull()
    act(() => result.current.popOneLevel())
    expect(result.current.pilule).toBeNull()
    // No-op sûr une fois au plancher (jamais d'exception, jamais de franchissement).
    act(() => result.current.popOneLevel())
    expect(result.current.pilule).toBeNull()
  })

  it('BORNE — un maillon AU-DESSUS du rang fiche (group2 sur fiche ordre) est IGNORÉ ⇒ pilule null', () => {
    // Chaîne tronquée sous `ordre` = [famille] ; `group2` est au-dessus ⇒ hors chaîne ⇒ inactif.
    const { result } = renderDrill('ordre', { ...empty(), groupe: ['Oiseaux'] })
    expect(result.current.pilule).toBeNull()
  })

  it('rang feuille (famille) ⇒ aucune descendance ⇒ pilule null même avec un axe posé', () => {
    const { result } = renderDrill('famille', { ...empty(), groupe: ['Oiseaux'] })
    expect(result.current.pilule).toBeNull()
  })

  // — Story 18-65 : drill PROFOND (la jauge `depth` reflète le maillon le plus profond GLOBAL) —
  it('drill PROFOND (group2 + taxo:famille sur fiche phylum) ⇒ pilule { labelParent: group2, depth: 2 }', () => {
    const { result } = renderDrill('phylum', {
      ...empty(),
      groupe: ['Oiseaux'],
      taxo: ['Corvidae'],
      taxoCol: 'famille',
    })
    // `labelParent` = où le clic ramène (le group2, la famille retirée), `depth` = 2 crans.
    expect(result.current.pilule).toEqual({ labelParent: 'Oiseaux', depth: 2 })
  })

  it('popOneLevel() depuis un drill profond remonte UN cran (famille → group2), pilule depth 1', () => {
    const { result } = renderDrill('phylum', {
      ...empty(),
      groupe: ['Oiseaux'],
      taxo: ['Corvidae'],
      taxoCol: 'famille',
    })
    expect(result.current.pilule?.depth).toBe(2)
    act(() => result.current.popOneLevel())
    expect(result.current.pilule).toEqual({ labelParent: 'Chordés', depth: 1 })
  })

  // — Story 18-65 (AC3.10) : cartes duales — popOneLevel ne touche JAMAIS l'axe orthogonal —
  it('popOneLevel() remonte la chaîne SANS retirer listeRouge ni selectedAnnees (axes orthogonaux)', () => {
    // Hook combiné : la pilule (contrat) + l'état store réel (pour observer les axes orthogonaux).
    const filters: FicheFilterState = {
      ...empty(),
      groupe: ['Oiseaux'],
      listeRouge: ['VU'],
      selectedAnnees: [2020],
    }
    const { result } = renderHook(
      () => ({ drill: useFicheDrillBack('phylum', NOM_FICHE), filters: useFicheStore((s) => s.filters) }),
      { wrapper: makeWrapper(filters) },
    )
    expect(result.current.drill.pilule).toEqual({ labelParent: 'Chordés', depth: 1 })
    act(() => result.current.drill.popOneLevel())
    // La chaîne taxo retombe au plancher : la pilule disparaît…
    expect(result.current.drill.pilule).toBeNull()
    // …mais les axes orthogonaux survivent (la pilule de drill ne les remonte jamais — chip dédié).
    expect(result.current.filters.listeRouge).toEqual(['VU'])
    expect(result.current.filters.selectedAnnees).toEqual([2020])
  })
})
