// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE HALO DE L'ÉLÉMENT ÉTIQUETÉ (story backlog-smartphone-11, D8 de la story 10).
 *
 * Au doigt, l'élément touché porte un halo tant que son étiquette est ouverte : un trait blanc
 * puis un trait sombre, AUTOUR de la marque. Une seule écriture pour tout le lot, trois formes :
 * cadre (barre, cellule, rectangle), cercle (point, bulle), tracé (arc, ruban, aire).
 *
 * ⛔ AN2 : il ne recolore ni ne grise rien, et se tient À DISTANCE du liseré « filtré » des
 * graphiques (collé à la marque) ; ⛔ il ne prend aucun toucher (`pointer-events: none`) ;
 * ⛔ il ne se dessine qu'au tableau de bord (le graphique le décide, jamais dans une capture).
 */
import type React from 'react'

const BLANC = 'white'
const SOMBRE = '#1f2937'

function Groupe({ children }: { children: React.ReactNode }) {
  return <g pointerEvents="none" data-halo-etiquette="">{children}</g>
}

/** Cadre arrondi à 4 et 5 px de la boîte de la marque. */
export function HaloCadre({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const cadre = (ecart: number) => ({
    x: x - ecart,
    y: y - ecart,
    width: Math.max(0, width) + 2 * ecart,
    height: Math.max(0, height) + 2 * ecart,
    rx: 3,
    fill: 'none',
  })
  return (
    <Groupe>
      <rect {...cadre(4)} stroke={BLANC} strokeWidth={5} />
      <rect {...cadre(5)} stroke={SOMBRE} strokeWidth={2.5} />
    </Groupe>
  )
}

/**
 * Anneau autour d'un point ou d'une bulle de rayon `r`. Plancher à 8 : sur un point de 3 px, un
 * anneau collé serait invisible (AN3), et il ne doit pas se confondre avec un point « filtré ».
 */
export function HaloCercle({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const rayon = Math.max(8, r)
  return (
    <Groupe>
      <circle cx={cx} cy={cy} r={rayon + 4} fill="none" stroke={BLANC} strokeWidth={5} />
      <circle cx={cx} cy={cy} r={rayon + 5} fill="none" stroke={SOMBRE} strokeWidth={2.5} />
    </Groupe>
  )
}

/**
 * Contour d'une forme quelconque (arc, ruban, aire) : le même tracé, épaissi, sous un trait
 * sombre. Le blanc large d'abord, puis le sombre fin : la forme reste lisible dedans.
 */
export function HaloTrace({ d, transform }: { d: string; transform?: string }) {
  return (
    <Groupe>
      <path d={d} transform={transform} fill="none" stroke={BLANC} strokeWidth={7} strokeLinejoin="round" />
      <path d={d} transform={transform} fill="none" stroke={SOMBRE} strokeWidth={2.5} strokeLinejoin="round" />
    </Groupe>
  )
}

interface BarreNivo {
  x: number
  y: number
  width: number
  height: number
  data: { indexValue: string | number; id?: string | number }
}

/**
 * Couche `@nivo/bar` : cadre autour de la COLONNE de la valeur étiquetée, union de ses segments
 * (une barre empilée se lit d'un tenant). `cle` choisit ce qui identifie la colonne (défaut :
 * `indexValue`, l'axe des catégories).
 */
export function coucheHaloBarres(
  valeur: string | number,
  cle: (b: BarreNivo) => string | number = (b) => b.data.indexValue,
) {
  return function HaloEtiquette({ bars }: { bars: readonly BarreNivo[] }) {
    const cibles = bars.filter((b) => String(cle(b)) === String(valeur) && b.width > 0)
    if (cibles.length === 0) return null
    const x = Math.min(...cibles.map((b) => b.x))
    const y = Math.min(...cibles.map((b) => b.y))
    const droite = Math.max(...cibles.map((b) => b.x + b.width))
    const bas = Math.max(...cibles.map((b) => b.y + b.height))
    return <HaloCadre x={x} y={y} width={droite - x} height={bas - y} />
  }
}
