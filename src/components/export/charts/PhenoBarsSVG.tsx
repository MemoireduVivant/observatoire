// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { View, Text, StyleSheet, Svg, Rect, Line } from '@react-pdf/renderer'
import { PDF_THEME } from '../PDFTheme'
import { LEGENDE_NON_LOCALISE } from '@/lib/sensibilite/textesDiffusion'

export interface PhenoEntry {
  mois: number
  nbObs: number
  /**
   * Story backlog-sensibilite-7 (AC5, AC8) : toutes les observations du mois sont non localisées
   * précisément ⇒ barre hachurée, et la légende de l'écran sous le graphique.
   */
  nonLocalise?: boolean
}

/**
 * Hachures d'une barre : react-pdf n'a pas de `<pattern>`, les traits à 45° sont donc calculés et
 * bornés au rectangle. Deux traits alternés, clair et foncé, comme le motif de l'écran.
 */
function hachuresRect(x: number, y: number, w: number, h: number, pas = 2.2): Array<[number, number, number, number]> {
  const traits: Array<[number, number, number, number]> = []
  for (let k = -h; k < w; k += pas) {
    const x0 = k >= 0 ? x + k : x
    const y0 = k >= 0 ? y + h : y + h + k
    const x1 = k + h <= w ? x + k + h : x + w
    const y1 = k + h <= w ? y : y + h - (w - k)
    traits.push([x0, y0, x1, y1])
  }
  return traits
}

interface PhenoBarsSVGProps {
  data: PhenoEntry[]
  /** Mois à surligner (1–12), optionnel */
  moisActif?: number
  /** Hauteur du bloc barres en points (défaut : 48) */
  height?: number
  /** Couleur de la barre active */
  activeColor?: string
  /** Couleur des barres inactives */
  inactiveColor?: string
}

const MONTH_LABELS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
/** Largeur du viewBox SVG : 10 unités par mois × 12 mois */
const SVG_W = 120
const BAR_UNIT_W = SVG_W / 12
const BAR_PAD = 1

const styles = StyleSheet.create({
  container: {
    flexDirection: 'column',
  },
  labelsRow: {
    flexDirection: 'row',
    marginTop: 2,
  },
  labelText: {
    flex: 1,
    fontSize: 5,
    color: PDF_THEME.GRAY_500,
    textAlign: 'center',
  },
  legende: {
    fontSize: 5,
    color: PDF_THEME.GRAY_500,
    marginTop: 2,
  },
  labelActive: {
    flex: 1,
    fontSize: 5,
    color: PDF_THEME.PRIMARY,
    fontWeight: 'bold',
    textAlign: 'center',
  },
})

export default function PhenoBarsSVG({
  data,
  moisActif,
  height = 48,
  activeColor = PDF_THEME.PRIMARY,
  inactiveColor = PDF_THEME.PRIMARY_LIGHT,
}: PhenoBarsSVGProps) {
  const maxObs = data.reduce((m, d) => Math.max(m, d.nbObs), 1)
  const obsMap = new Map(data.map((d) => [d.mois, d.nbObs]))
  const nonLocalises = new Set(data.filter((d) => d.nonLocalise && d.nbObs > 0).map((d) => d.mois))

  return (
    <View style={styles.container}>
      <Svg width="100%" height={height} viewBox={`0 0 ${SVG_W} ${height}`}>
        {MONTH_LABELS.map((_, i) => {
          const mois = i + 1
          const nbObs = obsMap.get(mois) ?? 0
          const barH = Math.max(1, Math.round((nbObs / maxObs) * height))
          const x = i * BAR_UNIT_W + BAR_PAD
          const w = BAR_UNIT_W - BAR_PAD * 2
          const isActive = mois === moisActif
          return (
            <React.Fragment key={mois}>
              <Rect
                x={x}
                y={height - barH}
                width={w}
                height={barH}
                fill={isActive ? activeColor : inactiveColor}
                rx={1}
                ry={1}
              />
              {nonLocalises.has(mois) &&
                hachuresRect(x, height - barH, w, barH).map(([x0, y0, x1, y1], j) => (
                  <Line
                    key={j}
                    x1={x0}
                    y1={y0}
                    x2={x1}
                    y2={y1}
                    stroke={j % 2 === 0 ? '#ffffff' : '#374151'}
                    strokeWidth={0.6}
                    strokeOpacity={0.8}
                  />
                ))}
            </React.Fragment>
          )
        })}
      </Svg>
      <View style={styles.labelsRow}>
        {MONTH_LABELS.map((label, i) => {
          const isActive = i + 1 === moisActif
          return (
            <Text key={i} style={isActive ? styles.labelActive : styles.labelText}>
              {label}
            </Text>
          )
        })}
      </View>
      {nonLocalises.size > 0 && <Text style={styles.legende}>{LEGENDE_NON_LOCALISE}</Text>}
    </View>
  )
}
