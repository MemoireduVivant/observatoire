// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Échelle de la sparkline « Six derniers mois » (spec-admin-lisibilite-frequentation).
 *
 * ⚠️ **Ce test est la SEULE preuve de l'échelle.** `ResponsiveLine` est mocké dans
 * `AnalyticsPageClient.test.tsx` (`() => <div data-testid="sparkline" />`) : un test de rendu
 * ne voit ni les graduations, ni les libellés, ni le plafond de l'axe. D'où le noyau pur.
 */

import { describe, it, expect } from 'vitest'
import { echelleSparkline } from '../sparklineEchelle'
import type { SeriePoint } from '../rollup'

/** Six mois consécutifs à partir d'un `YYYY-MM`, avec les visites fournies. */
function serieDepuis(premierMois: string, visites: number[]): SeriePoint[] {
  const [a0, m0] = premierMois.split('-').map(Number)
  return visites.map((v, i) => {
    const total = (m0 - 1) + i
    const annee = a0 + Math.floor(total / 12)
    const mois = (total % 12) + 1
    return { mois: `${annee}-${String(mois).padStart(2, '0')}`, visites: v }
  })
}

describe('echelleSparkline — graduations de l’axe Y', () => {
  it('rend 0, le milieu et le maximum RÉEL sur une série nominale', () => {
    const { ticksY, maxY, points } = echelleSparkline(
      serieDepuis('2026-03', [0, 0, 0, 0, 13, 9]),
    )
    // ⚠️ Le sommet est le chiffre réel du mois, jamais arrondi vers le haut à une valeur
    // « ronde » : un axe qui plafonne à 15 quand le mois a fait 13 fait mentir la carte.
    expect(maxY).toBe(13)
    expect(ticksY).toEqual([0, 7, 13])
    expect(points).toHaveLength(6)
  })

  it('ne dégénère pas quand toute la série est à zéro', () => {
    // Sans plancher, `maxY = 0` donne un domaine [0,0] : division par zéro côté échelle Nivo,
    // et une ligne collée à l'axe qui ne veut plus rien dire.
    const { ticksY, maxY } = echelleSparkline(serieDepuis('2026-03', [0, 0, 0, 0, 0, 0]))
    expect(maxY).toBe(1)
    expect(ticksY).toEqual([0, 1])
  })

  it('ne répète jamais une graduation quand le maximum vaut 1', () => {
    // Math.round(1/2) === 1 ⇒ le milieu collerait au maximum. Nivo afficherait « 1 » deux fois.
    const { ticksY } = echelleSparkline(serieDepuis('2026-03', [0, 0, 0, 0, 1, 1]))
    expect(ticksY).toEqual([0, 1])
    expect(new Set(ticksY).size).toBe(ticksY.length)
  })

  it('ne throw pas sur une série vide', () => {
    const { points, ticksY, maxY } = echelleSparkline([])
    expect(points).toEqual([])
    expect(ticksY).toEqual([0, 1])
    expect(maxY).toBe(1)
  })
})

describe('echelleSparkline — libellés de l’axe X', () => {
  it('n’affiche l’année que sur le premier point (année non franchie)', () => {
    const { points } = echelleSparkline(serieDepuis('2026-03', [1, 2, 3, 4, 5, 6]))
    expect(points.map((p) => p.x)).toEqual([
      'mars 26',
      'avr.',
      'mai',
      'juin',
      'juil.',
      'août',
    ])
  })

  it('réaffiche l’année sur janvier quand la série franchit une année', () => {
    // Sans cette règle, « déc. » puis « janv. » ne dit pas qu'on a changé d'année — c'est
    // précisément l'information la plus utile de l'axe sur une série à cheval.
    const { points } = echelleSparkline(serieDepuis('2026-11', [1, 2, 3, 4, 5, 6]))
    expect(points.map((p) => p.x)).toEqual([
      'nov. 26',
      'déc.',
      'janv. 27',
      'févr.',
      'mars',
      'avr.',
    ])
  })

  it('produit des libellés uniques (Nivo point scale l’exige)', () => {
    const { points } = echelleSparkline(serieDepuis('2026-11', [1, 2, 3, 4, 5, 6]))
    const xs = points.map((p) => p.x)
    expect(new Set(xs).size).toBe(xs.length)
  })

  it('reporte fidèlement les visites en y', () => {
    const { points } = echelleSparkline(serieDepuis('2026-03', [0, 0, 0, 0, 13, 9]))
    expect(points.map((p) => p.y)).toEqual([0, 0, 0, 0, 13, 9])
  })

  it('laisse passer un `mois` illisible sans throw', () => {
    // Défense de bord : la série vient du rollup et est toujours bien formée, mais un noyau
    // pur qui explose sur une chaîne inattendue casserait tout l'écran via l'ErrorBoundary.
    const { points } = echelleSparkline([{ mois: 'pas-une-date', visites: 4 }])
    expect(points).toHaveLength(1)
    expect(points[0].y).toBe(4)
    expect(typeof points[0].x).toBe('string')
  })
})
