// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ResponsiveWrapper` de `@nivo/core` factice, pour les tests des présentations qui calculent
 * leurs graduations depuis la taille mesurée (story `backlog-mobile-6-axes-lisibles`, D5).
 *
 * En jsdom, le vrai `ResponsiveWrapper` mesure 0 × 0 et ne rend rien : la présentation ne dessine
 * pas et le test ne voit aucune prop. Celui-ci rend ses enfants à la taille de `tailleNivo`, que le
 * test règle avant le rendu.
 *
 * Usage :
 *   vi.mock('@nivo/core', async (orig) => ({
 *     ...(await orig<typeof import('@nivo/core')>()),
 *     ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
 *   }))
 */
import type { ReactElement } from 'react'

export const TAILLE_NIVO_DEFAUT = { width: 600, height: 360 }

/** Taille rendue par le factice ; `reglerTailleNivo()` sans argument revient au défaut. */
export const tailleNivo = { ...TAILLE_NIVO_DEFAUT }

export function reglerTailleNivo(taille: { width: number; height: number } = TAILLE_NIVO_DEFAUT): void {
  tailleNivo.width = taille.width
  tailleNivo.height = taille.height
}

export function ResponsiveWrapperFactice({
  children,
}: {
  children: (dimensions: { width: number; height: number }) => ReactElement
}): ReactElement {
  return children({ ...tailleNivo })
}
