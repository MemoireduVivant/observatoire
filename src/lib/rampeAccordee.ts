// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Rampe des graphiques accordée aux couleurs de l'observatoire** (story
 * `backlog-arbre-couleurs-5`). NOYAU **PUR** (aucun `pool`, aucun React) : il sert l'assistant
 * « Accorder aux couleurs de l'observatoire » de `RampPicker` et l'avertissement qui mesure la rampe
 * affichée, deux usages d'un Client Component.
 *
 * ⚠️ **Un assistant, pas un réglage** (S2-D1, `docs/admin-config/theme.md` § Story 17) : la sortie
 * est 7 hex écrits dans le brouillon de `chart_ramp`, que l'admin voit, retouche et enregistre. Rien
 * ne retient qu'une rampe a été accordée, et on ne le devine jamais en comparant des couleurs.
 *
 * ⚠️ **ADR-26-22 ne s'applique pas ici** : il interdit de synthétiser la couleur d'une BRANCHE de
 * l'arbre. Ce module fabrique une RAMPE, que l'arbre échantillonne ensuite normalement
 * (`sampleRamp`), comme n'importe quelle rampe choisie à la main.
 *
 * ⚠️ **Mesurer, jamais bloquer** (D5-3, même règle que la lisibilité de la story 21) : `mesurerRampe`
 * dit ce qui échoue, l'écran l'écrit en clair ; aucune mesure ne refuse un enregistrement.
 */

import { hexToHsl, hexToRgb } from '@/utils/colors'
import { clampChromaToGamut, deltaEOk, oklchToHex, rgbToOklch, type Oklch } from '@/utils/oklch'
import { hueArc } from '@/lib/especes/partitionLayout'

/** Nombre de couleurs de `chart_ramp` (schéma en `length(7)`). */
const NB_COULEURS = 7

/**
 * Arc de teinte parcouru par les 7 couleurs, en degrés. L'AC demande « au moins 180° » ; un arc de
 * 180° pile donne une couverture de 180° NOMINALE, que l'arrondi des hex sur 8 bits fait tomber à
 * 179,x une fois sur deux. 200° laisse la marge, sans tirer la rampe vers l'arc-en-ciel.
 */
export const ARC_TEINTE = 200

/**
 * Clartés OkLCH alternées, dans la bande moyenne 0,50 à 0,68 (D5-2) : deux voisines diffèrent par la
 * teinte ET par la clarté. La première est la plus profonde, comme la couleur principale d'une charte.
 */
const CLARTES: readonly [number, number] = [0.52, 0.66]

/**
 * Plancher de chroma. D5-2 écrivait 0,10 ; mesuré sur les 20 palettes du labo (2026-10-27), 0,10
 * laissait 10 rampes sur 21 sous la saturation HSL de 0,30 (des bleus et des violets clairs) : l'admin
 * aurait vu l'avertissement sur la proposition même de l'assistant. À 0,12, une rampe échoue encore ;
 * à 0,13, aucune, et l'échantillonnage sur 12 classes reste au-dessus de 0,25 (garde ANTI-BOUE).
 */
const CHROMA_PLANCHER = 0.13

/**
 * Sous cette chroma, une couleur d'entrée est tenue pour grise : sa teinte n'a pas de sens
 * (`oklch.ts`, « ne jamais lire `h` sans regarder `c` »). Sert aussi à écarter les gris du calcul de
 * couverture, où leur teinte de bruit gonflerait l'arc.
 */
export const SEUIL_GRIS = 0.03

/** ΔE OkLab sous lequel deux voisines se lisent comme une seule couleur (repère de `deltaEOk`). */
export const SEUIL_VOISINES = 0.035
/** Saturation HSL minimale d'une couleur de graphique (garde ANTI-BOUE de `useChartRamp.test.ts`). */
export const SEUIL_SATURATION = 0.3
/** Couverture de teinte minimale, en degrés (même garde). */
export const SEUIL_COUVERTURE = 180

/** Lecture tolérante (`#abc`, `rgb(...)`) par `hexToRgb`, comme `partitionLayout.ts`. */
function versOklch(couleur: string): Oklch {
  const { r, g, b } = hexToRgb(couleur)
  return rgbToOklch(r, g, b)
}

/** Écart signé le plus court de `de` vers `vers`, en degrés, dans `[-180, 180)`. */
function ecartTeinte(de: number, vers: number): number {
  return ((((vers - de + 180) % 360) + 360) % 360) - 180
}

/**
 * Les 7 couleurs accordées, en OkLCH, chroma déjà ramenée au gamut sRGB (teinte et clarté
 * préservées). Exportée pour que les tests vérifient le gamut AVANT l'arrondi en hex.
 *
 * - **Départ** : la teinte de la couleur principale. Si elle est grise, celle de l'accent. Si les
 *   deux sont grises, 0° par convention (aucune teinte à respecter : l'arc reste de `ARC_TEINTE`).
 * - **Sens** : vers l'accent par le plus court chemin, qui est donc sur l'arc (l'écart vaut au plus
 *   180°, l'arc en fait `ARC_TEINTE`). Accent gris ou égal au départ : sens croissant.
 * - **Chroma** : médiane des deux entrées (leur moyenne, à deux), plancher `CHROMA_PLANCHER`.
 */
export function stopsAccordes(primaire: string, accent: string): Oklch[] {
  const p = versOklch(primaire)
  const a = versOklch(accent)
  const pGris = p.c < SEUIL_GRIS
  const aGris = a.c < SEUIL_GRIS

  const depart = !pGris ? p.h : !aGris ? a.h : 0
  const sens = !pGris && !aGris && ecartTeinte(p.h, a.h) < 0 ? -1 : 1
  const chroma = Math.max(CHROMA_PLANCHER, (p.c + a.c) / 2)

  return Array.from({ length: NB_COULEURS }, (_, i) => {
    const h = (((depart + (sens * ARC_TEINTE * i) / (NB_COULEURS - 1)) % 360) + 360) % 360
    const l = CLARTES[i % 2]
    return { l, c: clampChromaToGamut(l, chroma, h), h }
  })
}

/**
 * **`rampeAccordee(primaire, accent)`** : 7 hex `#rrggbb`, déterministes. `primaire` est le milieu
 * de `primary_ramp` (`milieuDeRampe`), `accent` est `accent_color`.
 */
export function rampeAccordee(primaire: string, accent: string): string[] {
  return stopsAccordes(primaire, accent).map(({ l, c, h }) => oklchToHex(l, c, h))
}

/** La couleur du milieu d'une rampe (`primary_ramp` compte 1 à 12 couleurs) : celle qui la résume. */
export function milieuDeRampe(rampe: readonly string[]): string {
  return rampe[Math.floor((rampe.length - 1) / 2)]
}

export interface MesureRampe {
  /** Paires de voisines `[i, i + 1]` (index 0) dont le ΔE OkLab est sous `SEUIL_VOISINES`. */
  voisinesProches: Array<[number, number]>
  /** Index (0) des couleurs dont la saturation HSL est sous `SEUIL_SATURATION`. */
  saturationFaible: number[]
  /** Couverture de teinte des couleurs non grises, en degrés (enveloppe circulaire, `hueArc`). */
  couverture: number
}

/** Les trois mesures de D5-3 sur une rampe. Aucune ne bloque : l'écran les écrit. */
export function mesurerRampe(rampe: readonly string[]): MesureRampe {
  const oklch = rampe.map(versOklch)
  const voisinesProches: Array<[number, number]> = []
  for (let i = 0; i + 1 < oklch.length; i++) {
    if (deltaEOk(oklch[i], oklch[i + 1]) < SEUIL_VOISINES) voisinesProches.push([i, i + 1])
  }
  const saturationFaible = rampe.flatMap((c, i) => (hexToHsl(c).s < SEUIL_SATURATION ? [i] : []))
  const couverture = hueArc(rampe.filter((_, i) => oklch[i].c >= SEUIL_GRIS)).span
  return { voisinesProches, saturationFaible, couverture }
}

/** `[1, 2, 5]` → « 1, 2 et 5 ». */
function enumerer(nombres: number[]): string {
  if (nombres.length === 1) return String(nombres[0])
  return `${nombres.slice(0, -1).join(', ')} et ${nombres[nombres.length - 1]}`
}

/**
 * Les phrases de l'avertissement, une par mesure qui échoue ; `[]` si la rampe passe tout. Numéros
 * de couleur comptés depuis 1, comme les pastilles (« Couleur 3 sur 7 »).
 */
export function avertissementsRampe(m: MesureRampe): string[] {
  const phrases: string[] = []
  if (m.voisinesProches.length > 0) {
    const paires = m.voisinesProches.map(([i, j]) => `la ${i + 1} et la ${j + 1}`)
    phrases.push(
      paires.length === 1
        ? `Deux couleurs voisines se ressemblent beaucoup : ${paires[0]}.`
        : `Des couleurs voisines se ressemblent beaucoup : ${paires.join(', ')}.`,
    )
  }
  if (m.saturationFaible.length > 0) {
    const n = m.saturationFaible.map((i) => i + 1)
    phrases.push(
      n.length === 1
        ? `La couleur ${n[0]} est terne : elle se distingue mal dans les graphiques.`
        : `Les couleurs ${enumerer(n)} sont ternes : elles se distinguent mal dans les graphiques.`,
    )
  }
  if (m.couverture < SEUIL_COUVERTURE) {
    phrases.push('Les couleurs restent proches en teinte : les groupes de l’arbre du vivant se distingueront mal.')
  }
  return phrases
}
