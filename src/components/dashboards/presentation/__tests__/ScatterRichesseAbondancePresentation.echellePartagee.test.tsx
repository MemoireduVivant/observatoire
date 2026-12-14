// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comparaison-echelle-registre-filtres` (lot A), AC9 — X et Y sont partagés
 * INDÉPENDAMMENT.
 *
 * `ScatterRichesseAbondancePresentation` est le seul graphique qui publie DEUX clés
 * (`ScatterRichesse_X` / `ScatterRichesse_Y`) depuis UNE SEULE instance : c'est le seul qui
 * peut casser d'une manière que les 8 autres ne révèlent pas. Le fichier voisin
 * `ScatterRichesseAbondancePresentation.test.tsx` mocke `useComparisonScale` à `undefined`
 * (il couvre le chemin hors-provider, qui reste valide) — il est donc structurellement
 * aveugle à la branche partagée. D'où ce fichier séparé, qui monte le vrai provider.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import ScatterRichesseAbondancePresentation from '../ScatterRichesseAbondancePresentation'
import type { ScatterRichessePoint } from '../ScatterRichesseAbondancePresentation'
import { ComparisonScaleProvider } from '@/contexts/ComparisonScaleContext'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map(() => '#111'),
}))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

vi.mock('@nivo/scatterplot', () => ({
  ResponsiveScatterPlot: ({ xScale, yScale }: { xScale: { max: unknown }; yScale: { max: unknown } }) => (
    <div data-testid="scatter" data-xmax={String(xScale.max)} data-ymax={String(yScale.max)} />
  ),
}))

/** `nbObs` reste sous `Y_BREAK` (200) : l'échelle hybride y est l'identité, les assertions
 *  portent donc sur des valeurs lisibles telles quelles. */
const colonne = (richesses: number[], abondances: number[]): ScatterRichessePoint[] =>
  richesses.map((richesse, i) => ({
    id: `F${i}`,
    richesse,
    nbObs: abondances[i],
    groupe: 'Oiseaux',
  }))

const axes = (col: string) => {
  const el = within(screen.getByTestId(col)).getByTestId('scatter')
  return { x: el.getAttribute('data-xmax'), y: el.getAttribute('data-ymax') }
}

// A domine sur Y, B domine sur X : un partage qui confondrait les deux clés rendrait la
// même valeur sur les deux axes et serait pris ici.
const A = colonne([5, 3], [150, 20])
const B = colonne([12, 4], [40, 10])

const arbre = (gauche: ScatterRichessePoint[], droite: ScatterRichessePoint[]) => (
  <ComparisonScaleProvider>
    <div data-testid="col-a">
      <ScatterRichesseAbondancePresentation points={gauche} />
    </div>
    <div data-testid="col-b">
      <ScatterRichesseAbondancePresentation points={droite} />
    </div>
  </ComparisonScaleProvider>
)

describe('ScatterRichesseAbondancePresentation — échelle partagée (AC9)', () => {
  it('les deux colonnes partagent le même X et le même Y, chacun issu de sa propre clé', () => {
    render(arbre(A, B))
    expect(axes('col-a')).toEqual({ x: '12', y: '150' })
    expect(axes('col-b')).toEqual({ x: '12', y: '150' })
  })

  it('un filtre qui réduit une colonne fait redescendre les DEUX axes', () => {
    const { rerender } = render(arbre(A, B))
    expect(axes('col-a')).toEqual({ x: '12', y: '150' })

    // Équivalent d'un filtre appliqué : la colonne B ne porte plus que de petites valeurs.
    rerender(arbre(A, colonne([2], [8])))
    expect(axes('col-a')).toEqual({ x: '5', y: '150' })
    expect(axes('col-b')).toEqual({ x: '5', y: '150' })
  })

  it('hors provider, chaque instance retombe sur SON PROPRE max, pas sur `auto`', () => {
    // ⚠️ Assertion retournée par la story `backlog-comparaison-repli-echelle-idiome-unique`
    // (lot B1, D2) : le repli d'un partage absent est désormais `localMax`, jamais `'auto'`.
    // `'auto'` laissait Nivo recalculer une échelle locale pendant un cycle, donc l'axe
    // sautait puis revenait — le signal « la donnée a changé » alors qu'elle n'a pas changé.
    // `'auto'` ne survit qu'au cas des DEUX colonnes vides, tranché dans le helper.
    render(
      <div data-testid="col-a">
        <ScatterRichesseAbondancePresentation points={A} />
      </div>,
    )
    expect(axes('col-a')).toEqual({ x: '5', y: '150' })
    // ⚠️ Le cas AC4 (`'auto'` sur les deux colonnes vides) n'est PAS testable ici : sans
    // point, ce composant part en `NoDataAnimation` avant de rendre le moindre axe. Un test
    // qui l'affirmerait serait vert pour la mauvaise raison. Il vit dans les tests unitaires
    // du helper (`src/lib/__tests__/comparisonScaleFallback.test.ts`).
  })
})
