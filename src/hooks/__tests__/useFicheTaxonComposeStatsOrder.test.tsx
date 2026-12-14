// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou du fix « calendrier des observations » en fiche TAXON (bug terrain 2026-06-24).
 *
 * Régression : activer `calendarObs` (hors-défaut taxon) déclenchait le fetch lazy `/journalier/`
 * → `cubeLoading` repassait true→false → l'effet de composition se ré-armait et recomposait →
 * `composeStats` réécrivait `visibleStats` de zéro (ordre composé SANS `calendarObs`) → le calendrier
 * et les autres stats activées par l'utilisateur disparaissaient. Le journalier n'étant PAS une
 * entrée de `ficheComposeStatsOrder`, son (re)chargement ne doit JAMAIS recomposer.
 *
 * Le hook ne dépend que de fonctions pures + le `composeStats` injecté → testable sans store ni DB.
 */
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import {
  useFicheTaxonComposeStatsOrder,
  ficheTaxonCompositionSignature,
} from '@/hooks/useFicheTaxonComposeStatsOrder'
import type { TaxonStatutsCubePayload, TaxonStructureCubePayload } from '@/types/fiche-taxon'

// Cubes statuts/structure « chargés » (présents, contenu déterministe pour un taxon donné).
const STATUTS = { especes: [] } as unknown as TaxonStatutsCubePayload
const STRUCTURE = { especes: [], saisonnaliteGroupe: [] } as unknown as TaxonStructureCubePayload

interface HarnessProps {
  cubeLoading: boolean
  cubeStatuts: TaxonStatutsCubePayload | null
  cubeStructure: TaxonStructureCubePayload | null
  composeStats: (order: string[]) => void
}

function Harness({ cubeLoading, cubeStatuts, cubeStructure, composeStats }: HarnessProps) {
  useFicheTaxonComposeStatsOrder({
    rang: 'famille',
    cdRef: 186076,
    cubeLoading,
    cubeStatuts,
    cubeStructure,
    visuConfig: undefined,
    ordreFiche: [],
    restoredStatsOrder: [],
    composeStats,
  })
  return null
}

describe('useFicheTaxonComposeStatsOrder — composition indexée sur statuts/structure (pas le journalier)', () => {
  it('cube en vol → aucune composition', () => {
    const composeStats = vi.fn()
    render(<Harness cubeLoading cubeStatuts={null} cubeStructure={null} composeStats={composeStats} />)
    expect(composeStats).not.toHaveBeenCalled()
  })

  it('CŒUR DU FIX : un chargement journalier (cubeLoading true→false, statuts/structure inchangés) NE recompose PAS', () => {
    const composeStats = vi.fn()
    // 1) Cubes statuts/structure en vol au montage.
    const { rerender } = render(
      <Harness cubeLoading cubeStatuts={null} cubeStructure={null} composeStats={composeStats} />,
    )
    expect(composeStats).toHaveBeenCalledTimes(0)

    // 2) Cubes arrivés → composition UNIQUE (baseline).
    rerender(<Harness cubeLoading={false} cubeStatuts={STATUTS} cubeStructure={STRUCTURE} composeStats={composeStats} />)
    expect(composeStats).toHaveBeenCalledTimes(1)

    // 3) L'utilisateur active `calendarObs` → fetch `/journalier/` → cubeLoading repasse à true
    //    (statuts/structure restent chargés, identiques).
    rerender(<Harness cubeLoading cubeStatuts={STATUTS} cubeStructure={STRUCTURE} composeStats={composeStats} />)
    // 4) Journalier arrivé → cubeLoading retombe. AUCUNE recomposition (signature inchangée).
    rerender(<Harness cubeLoading={false} cubeStatuts={STATUTS} cubeStructure={STRUCTURE} composeStats={composeStats} />)

    expect(composeStats).toHaveBeenCalledTimes(1) // ⚠️ l'ancien code en appelait 2 → écrasait les toggles
  })

  it('non-régression : l’ARRIVÉE des cubes statuts/structure (null→présents) recompose bien', () => {
    const composeStats = vi.fn()
    const { rerender } = render(
      <Harness cubeLoading={false} cubeStatuts={null} cubeStructure={null} composeStats={composeStats} />,
    )
    // Montage sans cube : composition immédiate (base curée, gates vides).
    expect(composeStats).toHaveBeenCalledTimes(1)

    rerender(<Harness cubeLoading cubeStatuts={null} cubeStructure={null} composeStats={composeStats} />)
    rerender(<Harness cubeLoading={false} cubeStatuts={STATUTS} cubeStructure={STRUCTURE} composeStats={composeStats} />)
    // La signature change (null → présents) → recomposition avec les gates réels.
    expect(composeStats).toHaveBeenCalledTimes(2)
  })
})

describe('ficheTaxonCompositionSignature — pure', () => {
  it('le journalier n’est pas un paramètre : statuts/structure identiques ⇒ signature identique', () => {
    const a = ficheTaxonCompositionSignature('famille', 186076, STATUTS, STRUCTURE)
    const b = ficheTaxonCompositionSignature('famille', 186076, STATUTS, STRUCTURE)
    expect(a).toBe(b)
  })

  it('null vs présent (longueur -1 vs 0) ⇒ signature distincte (déclenche la recomposition d’arrivée)', () => {
    const absent = ficheTaxonCompositionSignature('famille', 186076, null, null)
    const present = ficheTaxonCompositionSignature('famille', 186076, STATUTS, STRUCTURE)
    expect(absent).not.toBe(present)
  })

  it('identité du taxon distincte ⇒ signature distincte', () => {
    const f = ficheTaxonCompositionSignature('famille', 186076, STATUTS, STRUCTURE)
    const o = ficheTaxonCompositionSignature('ordre', 999, STATUTS, STRUCTURE)
    expect(f).not.toBe(o)
  })
})
