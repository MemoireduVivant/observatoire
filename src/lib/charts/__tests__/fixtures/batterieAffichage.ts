// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La batterie à graine fixe de `ordonnerPourAffichage` (story `backlog-sommaire-6`), partagée avec le
 * noyau de composition (story `backlog-sommaire-11a`, AC6) qui la rejoue sur les clés réelles des
 * deux stores.
 *
 * Clés synthétiques : `H…` est `half`, `F…` est `full`, `U…` n'a pas de largeur connue.
 */
import type { Bloc, BlocContenu, BlocSection } from '@/lib/layoutConfig'
import type { ModeAffichage } from '../../ordonnerPourAffichage'

export type Largeur = 'half' | 'full' | undefined
export const largeur = (k: string): Largeur => (k.startsWith('H') ? 'half' : k.startsWith('F') ? 'full' : undefined)

export const stat = (cle: string): BlocContenu => ({ type: 'stat', cle })
export const section = (id: string, cles: readonly string[]): BlocSection => ({
  type: 'section',
  id,
  titre: `Titre ${id}`,
  blocs: cles.map(stat),
})

export const SOMMAIRE: ModeAffichage = { titres: 'sommaire', ordre: 'visiteur' }
export const PAGE_ADMIN: ModeAffichage = { titres: 'page', ordre: 'admin' }
export const PAGE_VISITEUR: ModeAffichage = { titres: 'page', ordre: 'visiteur' }
export const MODES: readonly ModeAffichage[] = [
  SOMMAIRE,
  { titres: 'sommaire', ordre: 'admin' },
  PAGE_ADMIN,
  PAGE_VISITEUR,
]

/** mulberry32 : suffisant pour des tests reproductibles. */
export function aleatoire(graine: number) {
  let a = graine >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const UNIVERS: readonly string[] = [
  ...Array.from({ length: 9 }, (_, i) => `H${i}`),
  ...Array.from({ length: 8 }, (_, i) => `F${i}`),
  'U0', 'U1',
]

export interface Cas {
  readonly blocs: readonly Bloc[]
  readonly statsOrder: readonly string[]
  readonly mode: ModeAffichage
}

export function tirerCas(rnd: () => number, n: number, univers: readonly string[] = UNIVERS): Cas {
  const entier = (max: number) => Math.floor(rnd() * max)
  const cle = () => univers[entier(univers.length)]
  const melanger = <T,>(xs: T[]) => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = entier(i + 1)
      ;[xs[i], xs[j]] = [xs[j], xs[i]]
    }
    return xs
  }
  const blocs: Bloc[] = []
  const nbBlocs = entier(9)
  for (let b = 0; b < nbBlocs; b++) {
    const tirage = rnd()
    if (tirage < 0.45) blocs.push(stat(cle()))
    else if (tirage < 0.92) blocs.push(section(`sec-${n}x${b}abcd`, Array.from({ length: entier(6) }, cle)))
    // Un bloc d'un type que ce code ne connaît pas : ignoré.
    else blocs.push({ type: 'texte', contenu: 'x' } as unknown as Bloc)
  }
  const statsOrder = melanger(univers.filter(() => rnd() < 0.5))
  const mode = MODES[entier(MODES.length)]
  return { blocs, statsOrder, mode }
}

/** La batterie de la story 6, sur un univers donné (défaut : les clés synthétiques). */
export function batterie(univers: readonly string[] = UNIVERS, graine = 20261006, taille = 600): readonly Cas[] {
  const rnd = aleatoire(graine)
  return Array.from({ length: taille }, (_, n) => tirerCas(rnd, n, univers))
}

export const BATTERIE: readonly Cas[] = batterie()
