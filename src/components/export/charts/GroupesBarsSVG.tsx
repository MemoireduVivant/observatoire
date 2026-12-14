// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { View, Text, StyleSheet, Svg, Rect } from '@react-pdf/renderer'
import { PDF_THEME } from '../PDFTheme'
import { fmtNum } from '../PDFDocument'

export interface GroupeEntry {
  groupe: string
  nbObs: number
  nbEspeces?: number
}

interface GroupesBarsSVGProps {
  data: GroupeEntry[]
  /** Nombre max de groupes affichés (défaut : 6) */
  maxItems?: number
  /** Hauteur de chaque barre en points (défaut : 6) */
  barHeight?: number
  /** Afficher le nombre d'espèces au lieu des observations (défaut : false) */
  showEspeces?: boolean
}

/** Largeur du viewBox SVG — coordonnées en % (0–100) */
const SVG_W = 100

const styles = StyleSheet.create({
  container: {
    flexDirection: 'column',
    gap: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  label: {
    width: 52,
    fontSize: 6,
    color: PDF_THEME.GRAY_700,
  },
  svgWrapper: {
    flex: 1,
  },
  value: {
    width: 30,
    fontSize: 6,
    color: PDF_THEME.GRAY_500,
    textAlign: 'right',
  },
})

export default function GroupesBarsSVG({
  data,
  maxItems = 6,
  barHeight = 6,
  showEspeces = false,
}: GroupesBarsSVGProps) {
  const visible = data.slice(0, maxItems)
  const maxObs = visible.reduce((m, d) => Math.max(m, d.nbObs), 1)

  return (
    <View style={styles.container}>
      {visible.map((entry, i) => {
        const fillW = Math.max(2, Math.round((entry.nbObs / maxObs) * SVG_W))
        const barFill = i === 0 ? PDF_THEME.PRIMARY : PDF_THEME.PRIMARY_LIGHT
        const displayValue =
          showEspeces && entry.nbEspeces != null
            ? `${entry.nbEspeces} esp.`
            : fmtNum(entry.nbObs)
        return (
          <View key={`${entry.groupe}-${i}`} style={styles.row}>
            <Text style={styles.label}>{entry.groupe}</Text>
            <View style={styles.svgWrapper}>
              <Svg width="100%" height={barHeight} viewBox={`0 0 ${SVG_W} ${barHeight}`}>
                <Rect x={0} y={0} width={SVG_W} height={barHeight} fill={PDF_THEME.GRAY_200} rx={2} ry={2} />
                <Rect x={0} y={0} width={fillW} height={barHeight} fill={barFill} rx={2} ry={2} />
              </Svg>
            </View>
            <Text style={styles.value}>{displayValue}</Text>
          </View>
        )
      })}
    </View>
  )
}
