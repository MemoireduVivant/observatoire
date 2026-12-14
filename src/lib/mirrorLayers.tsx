// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { tooltipPalette } from '../utils/colors'

type Palette = ReturnType<typeof tooltipPalette>

export interface MakeMirrorLineLayerOptions {
  /** Extrait la clé de comparaison depuis la donnée d'un point Nivo (`point.data.x` typiquement). */
  matchKey: (datumX: any) => string | number
  /** Clé miroir cible (issue du chart adjacent). */
  targetKey: string | number
  /** Valeur à afficher dans l'infobulle miroir. */
  value: number
  /** Couleur principale pour le cercle de mise en évidence (généralement la couleur de la série). */
  color: string
  /** Palette de tooltip dérivée via `tooltipPalette(color)` — passée pour éviter de la recalculer. */
  palette: Palette
  /** Libellé titre de l'infobulle (défaut = `String(targetKey)`). */
  label?: string
  /** Unité affichée après la valeur (ex. "observations", "espèces"). Défaut = "observations". */
  unit?: string
}

export interface MakeMirrorBarLayerOptions {
  /** Extrait la clé de comparaison depuis une bar Nivo (`bar.data.indexValue` typiquement). */
  matchKey: (bar: any) => string | number
  /** Clé miroir cible. */
  targetKey: string | number
  /** Valeur à afficher dans l'infobulle miroir. */
  value: number
  /** Couleur principale (couleur de la barre cible). */
  color: string
  palette: Palette
  label?: string
  unit?: string
}

const TOOLTIP_W = 180
const TOOLTIP_H = 70
const TOOLTIP_PAD_X = 16
const TOOLTIP_OFFSET = 14
const EDGE_MARGIN = 4

interface TooltipBoxProps {
  cx: number
  cy: number
  innerWidth: number
  innerHeight: number
  label: string
  value: number
  unit: string
  palette: Palette
  /** Si true, la cible est rendue par un sommet de courbe — on dessine le cercle de mise en évidence. */
  withTargetCircle?: boolean
  color?: string
}

function MirrorTooltipBox({
  cx,
  cy,
  innerWidth,
  innerHeight,
  label,
  value,
  unit,
  palette,
  withTargetCircle,
  color,
}: TooltipBoxProps) {
  let tx = cx - TOOLTIP_W / 2
  if (tx < EDGE_MARGIN) tx = EDGE_MARGIN
  if (tx + TOOLTIP_W > innerWidth - EDGE_MARGIN) tx = innerWidth - TOOLTIP_W - EDGE_MARGIN
  let ty = cy - TOOLTIP_H - TOOLTIP_OFFSET
  if (ty < EDGE_MARGIN) ty = cy + TOOLTIP_OFFSET
  // Clamp bas après bascule éventuelle : tooltip ne doit pas sortir du chart
  const maxTy = innerHeight - TOOLTIP_H - EDGE_MARGIN
  if (ty > maxTy) ty = Math.max(EDGE_MARGIN, maxTy)

  return (
    <g pointerEvents="none">
      {withTargetCircle && color && (
        <>
          <circle cx={cx} cy={cy} r={10} fill={color} opacity={0.25} />
          <circle cx={cx} cy={cy} r={5.5} fill="white" stroke={color} strokeWidth={2.5} />
        </>
      )}
      <rect
        x={tx} y={ty} width={TOOLTIP_W} height={TOOLTIP_H}
        rx={8} ry={8}
        fill="white" fillOpacity={0.96}
        stroke={palette.border} strokeWidth={1}
        style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.10))' }}
      />
      <text x={tx + TOOLTIP_PAD_X} y={ty + 26} fontSize={12} fontWeight={600} fill={palette.title}>
        {label}
      </text>
      <text x={tx + TOOLTIP_PAD_X} y={ty + 50} fontSize={12} fill={palette.value}>
        <tspan fontWeight={700} fontSize={14}>{value.toLocaleString('fr-FR')}</tspan>
        <tspan dx={5}>{unit}</tspan>
      </text>
    </g>
  )
}

/**
 * Crée une layer custom Nivo Line affichant une infobulle miroir centrée sur le point
 * dont la clé X correspond à `targetKey`. Si le point n'existe pas dans le dataset
 * local, retourne `null`.
 *
 * Centrée horizontalement, au-dessus par défaut, flip en-dessous si `cy` est trop haut,
 * clamp horizontal aux bords du chart (4px marge).
 */
export function makeMirrorLineLayer(opts: MakeMirrorLineLayerOptions) {
  const { matchKey, targetKey, value, color, palette, label, unit } = opts
  const displayLabel = label ?? String(targetKey)
  const displayUnit = unit ?? 'observations'

  return function MirrorLineLayer({
    points,
    innerWidth,
    innerHeight,
  }: { points: any[]; innerWidth: number; innerHeight: number }) {
    const target = points.find((p: any) => matchKey(p.data.x) === targetKey)
    if (!target) return null

    return (
      <MirrorTooltipBox
        cx={target.x as number}
        cy={target.y as number}
        innerWidth={innerWidth}
        innerHeight={innerHeight}
        label={displayLabel}
        value={value}
        unit={displayUnit}
        palette={palette}
        withTargetCircle
        color={color}
      />
    )
  }
}

/**
 * Crée une layer custom Nivo Bar affichant une infobulle miroir centrée sur la barre
 * dont la clé indexValue correspond à `targetKey`. Pour un bar chart empilé, prend la
 * première bar matchante (le X est partagé sur l'axe).
 */
export function makeMirrorBarLayer(opts: MakeMirrorBarLayerOptions) {
  const { matchKey, targetKey, value, palette, label, unit } = opts
  const displayLabel = label ?? String(targetKey)
  const displayUnit = unit ?? 'observations'

  return function MirrorBarLayer({
    bars,
    innerWidth,
    innerHeight,
  }: { bars: any[]; innerWidth: number; innerHeight: number }) {
    const matching = bars.filter((b: any) => matchKey(b) === targetKey)
    if (matching.length === 0) return null

    // Centre horizontal de la colonne (toutes les bars empilées ont le même x/width)
    const ref = matching[0]
    const cx = (ref.x as number) + (ref.width as number) / 2
    // Top de la pile : on utilise le bar le plus haut (y minimal)
    const topBar = matching.reduce((acc: any, b: any) => (b.y < acc.y ? b : acc), ref)
    const cy = topBar.y as number

    return (
      <MirrorTooltipBox
        cx={cx}
        cy={cy}
        innerWidth={innerWidth}
        innerHeight={innerHeight}
        label={displayLabel}
        value={value}
        unit={displayUnit}
        palette={palette}
      />
    )
  }
}
