// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Légende des séries d'un graphique Nivo (story `backlog-mobile-3-legende-et-mois`).
 *
 * ## La règle
 * **Une légende qui ne distingue rien et ne fait rien ne se dessine pas, et sa marge part avec
 * elle.** Elle s'affiche si et seulement s'il y a au moins deux séries, OU si elle porte un geste
 * (un `onClick` de légende : descente taxonomique, filtre de groupe). Sur la fiche espèce, la
 * légende « ■ Observations » prenait la moitié droite du graphique pour une seule couleur.
 *
 * ## Pourquoi au rendu, jamais au registre
 * Le même composant rend de 1 à 272 séries selon les filtres (fiche espèce : toujours une ;
 * territoire : une par groupe). Le compte se fait donc sur l'entrée de la présentation (`keys`,
 * `series`), et on compte les clés REÇUES, pas les clés non nulles : sinon la marge sauterait au
 * gré des données dans un même filtre.
 *
 * ## Pourquoi la marge sort d'ici
 * Retirer la légende sans rendre sa réserve ne libère aucun pixel de tracé : c'est la marge qui
 * compte (fiche espèce à 550 px : 290 px de tracé avec la réserve de 180, 450 sans). Les deux
 * sorties sont donc liées, et la marge se passe en 3ᵉ argument de `resolveMargin` : les tables
 * `{NOM}_MARGINS` restent la source (`docs/nivo-patterns.md` §5).
 *
 * ⚠️ Toute prop `legends=` de `src/**` lit la sortie de ce helper : garde
 * `__tests__/legendeSeriesCablage.test.ts`.
 */
import type { NivoMargin } from '@/lib/chartMargins'

/** Marge du côté qu'occupe la légende : `avec` la réserve quand elle est dessinée, `sans` sinon. */
export interface ReserveLegende {
  cote: 'right' | 'bottom'
  avec: number
  sans: number
}

export interface LegendeSeriesEntree<L> {
  /** Nombre de séries reçues par la présentation (`keys.length`, `series.length`). */
  nbSeries: number
  /** La légende porte un `onClick` (descente, filtre) : elle reste même mono-série. */
  geste: boolean
  /** Config de légende Nivo, passée telle quelle quand elle est dessinée. */
  legende: L
  /**
   * Réserve de marge de la légende. Absente quand la marge porte autre chose (libellés d'axes du
   * radar) : la rétrécir trancherait ce qu'elle porte.
   */
  reserve?: ReserveLegende
}

export interface LegendeSeriesSortie<L> {
  /** À passer tel quel à la prop `legends` : `[]` quand la légende est retirée. */
  legends: L[]
  /** Override à passer en 3ᵉ argument de `resolveMargin` (`{}` sans réserve). */
  marge: Partial<Pick<NivoMargin, 'right' | 'bottom'>>
}

/** `true` ssi la légende distingue au moins deux séries, ou porte un geste sur une série. */
export function legendeAffichee(nbSeries: number, geste: boolean): boolean {
  return nbSeries >= 2 || (nbSeries === 1 && geste)
}

export function legendeSeries<L>({
  nbSeries,
  geste,
  legende,
  reserve,
}: LegendeSeriesEntree<L>): LegendeSeriesSortie<L> {
  const affichee = legendeAffichee(nbSeries, geste)
  return {
    legends: affichee ? [legende] : [],
    marge: reserve ? { [reserve.cote]: affichee ? reserve.avec : reserve.sans } : {},
  }
}
