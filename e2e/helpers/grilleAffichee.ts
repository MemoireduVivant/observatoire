// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Mesures de la grille affichée d'une page territoire (story `backlog-sommaire-11b`, AC8) : où sont
 * les cartes, dans quel groupe, et dans quel ordre le clavier les parcourt. Partagé par la spec de
 * la suite principale (sans layout) et celle de `e2e/preview/` (layout à sections).
 */
import type { Page } from '@playwright/test'

export interface CarteMesuree {
  readonly cle: string
  /** L'`id` du groupe de l'affichage (`data-groupe-affiche` de sa grille). */
  readonly groupe: string
  readonly top: number
  readonly left: number
  readonly bottom: number
  readonly width: number
}

/** Les cartes de graphique, dans l'ordre du DOM, avec leur boîte (la carte entière, pas la zone graphe). */
export function mesurerCartes(page: Page): Promise<CarteMesuree[]> {
  return page.locator('[data-chart-key]').evaluateAll((zones) =>
    zones.map((zone) => {
      const carte = zone.closest('.container-hover-safe') ?? zone
      const grille = zone.closest('[data-groupe-affiche]')
      const r = carte.getBoundingClientRect()
      return {
        cle: zone.getAttribute('data-chart-key')!,
        groupe: grille?.getAttribute('data-groupe-affiche') ?? '',
        top: r.top + window.scrollY,
        left: r.left,
        bottom: r.bottom + window.scrollY,
        width: r.width,
      }
    }),
  )
}

/** L'ordre visuel : tri par (`top`, `left`), à 1 px près sur `top`. */
export function ordreVisuel(cartes: readonly CarteMesuree[]): string[] {
  return [...cartes].sort((a, b) => (Math.abs(a.top - b.top) <= 1 ? a.left - b.left : a.top - b.top)).map((c) => c.cle)
}

/**
 * L'ordre de tabulation des cartes : Tab successifs depuis le haut de la page, chaque focus rapporté
 * à la carte qui le contient, première visite gardée. `max` borne le nombre de Tab.
 */
export async function ordreDeTabulation(page: Page, cles: readonly string[], max = 400): Promise<string[]> {
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    ;(document.activeElement as HTMLElement | null)?.blur()
  })
  await page.locator('body').focus()
  const vues: string[] = []
  for (let i = 0; i < max && vues.length < cles.length; i++) {
    await page.keyboard.press('Tab')
    const cle = await page.evaluate(() => {
      const carte = document.activeElement?.closest('.container-hover-safe')
      return carte?.querySelector('[data-chart-key]')?.getAttribute('data-chart-key') ?? null
    })
    if (cle && cles.includes(cle) && !vues.includes(cle)) vues.push(cle)
  }
  return vues
}

/**
 * La largeur d'une carte en pleine largeur, déduite d'une paire de `half` côte à côte : du bord
 * gauche de la première au bord droit de la seconde. Ne dépend ni du rembourrage ni des marges de
 * la grille (mesurer la grille elle-même compterait sa zone de survol).
 */
export function etenduePaire(a: CarteMesuree, b: CarteMesuree): number {
  return Math.max(a.left + a.width, b.left + b.width) - Math.min(a.left, b.left)
}
