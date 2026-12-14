// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Échelle de la sparkline « Six derniers mois » de `/admin/analytics`.
 *
 * Noyau **PUR** — aucun import React ni Nivo. Ce n'est pas une coquetterie d'architecture :
 * `ResponsiveLine` est mocké dans les tests de l'écran (`() => <div data-testid="sparkline" />`),
 * donc rien de ce qui est calculé *dans* le composant n'est prouvable. Tout ce qui décide de
 * ce que l'axe raconte vit ici, et est couvert par `__tests__/sparklineEchelle.test.ts`.
 *
 * ⚠️ Le maximum de l'axe Y est le **chiffre réel du mois**, jamais arrondi vers le haut à une
 * valeur « ronde » : cet écran est une vitrine montrée à un élu, un axe qui plafonne à 15 quand
 * le mois a fait 13 fait mentir la carte au premier coup d'œil.
 */

import type { SeriePoint } from './rollup'

/** Abréviations d'axe — 3 à 5 signes. `formatMoisFr` rend « mars 2026 » : six de ces
 *  libellés côte à côte se chevauchent sur la largeur d'une card admin. */
const MOIS_COURT_FR = [
  'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
  'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.',
]

export interface PointSparkline {
  /** Libellé d'axe X — **unique** dans la série (Nivo point scale l'exige). */
  x: string
  y: number
}

export interface EchelleSparkline {
  points: PointSparkline[]
  /** Graduations de l'axe Y, croissantes, sans doublon, `0` en tête. */
  ticksY: number[]
  /** Plafond du domaine Y. Toujours ≥ 1 — voir le plancher ci-dessous. */
  maxY: number
}

/**
 * Libellé court d'un `YYYY-MM`.
 *
 * L'année n'est portée que par le **premier** point et par **janvier**. La règle n'est pas
 * cosmétique : sur une série à cheval, « déc. » suivi de « janv. » ne dit pas qu'on a changé
 * d'année, ce qui est justement l'information la plus utile de l'axe à cet endroit.
 */
function libelleMois(moisISO: string, premier: boolean): string {
  const m = /^(\d{4})-(\d{2})$/.exec(moisISO)
  // Série toujours bien formée en pratique (elle vient de `rollup.ts`), mais un noyau pur qui
  // throw sur une chaîne inattendue ferait tomber toute la card via l'ErrorBoundary.
  if (!m) return moisISO
  const index = Number(m[2]) - 1
  if (index < 0 || index > 11) return moisISO
  const nom = MOIS_COURT_FR[index]
  const avecAnnee = premier || index === 0
  return avecAnnee ? `${nom} ${m[1].slice(2)}` : nom
}

export function echelleSparkline(serie: SeriePoint[]): EchelleSparkline {
  const points = serie.map((p, i) => ({ x: libelleMois(p.mois, i === 0), y: p.visites }))

  // Plancher à 1 : un domaine [0,0] divise par zéro côté échelle et colle la courbe à l'axe.
  // Atteignable pour de vrai — six mois à 0 est l'état d'un tenant qui vient d'allumer la mesure.
  const brut = points.reduce((max, p) => (p.y > max ? p.y : max), 0)
  const maxY = brut > 0 ? brut : 1

  // Trois graduations suffisent sur 160 px de haut. Le milieu est **dédupliqué** : à maxY = 1,
  // `Math.round(0.5)` vaut 1 et Nivo afficherait « 1 » deux fois.
  const milieu = Math.round(maxY / 2)
  const ticksY = [...new Set([0, milieu, maxY])].sort((a, b) => a - b)

  return { points, ticksY, maxY }
}
