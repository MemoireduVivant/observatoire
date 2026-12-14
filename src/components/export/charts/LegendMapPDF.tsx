// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { View, Text, StyleSheet } from '@react-pdf/renderer'
import { PDF_THEME } from '../PDFTheme'

export interface LegendEntry {
  label: string
  color: string
}

interface LegendMapPDFProps {
  entries: LegendEntry[]
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    width: '48%',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  label: {
    fontSize: 6.5,
    color: PDF_THEME.GRAY_700,
  },
})

export default function LegendMapPDF({ entries }: LegendMapPDFProps) {
  if (!entries.length) return null
  return (
    <View style={styles.container}>
      {entries.map(({ label, color }) => (
        <View key={label} style={styles.item}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={styles.label}>{label}</Text>
        </View>
      ))}
    </View>
  )
}
