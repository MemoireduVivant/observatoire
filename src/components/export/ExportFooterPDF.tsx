// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import { libelleTypeDepuisStore } from '@/lib/typesTerritoireStore'

export interface ExportFooterPDFProps {
  source: string
  territoire: string
  typeZone: string
  periodeDebut: number
  periodeFin: number
  hash: string
  shareUrl: string
  qrCodeDataUrl: string
  dateExport: string
  logoDataUrl?: string
  accentColor?: string
}

const styles = StyleSheet.create({
  footerOuter: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  footerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 16,
  },
  logo: {
    height: 40,
    objectFit: 'contain',
    marginRight: 14,
    flexShrink: 0,
  },
  textBlock: {
    flexDirection: 'column',
    gap: 1,
    flex: 1,
  },
  sourceLine: {
    fontSize: 7,
    color: '#374151',
    fontWeight: 'bold',
  },
  infoLine: {
    fontSize: 7,
    color: '#6b7280',
  },
  hashLine: {
    fontSize: 6,
    color: '#9ca3af',
    fontFamily: 'Courier',
  },
  qrCode: {
    width: 28,
    height: 28,
    flexShrink: 0,
  },
})

export default function ExportFooterPDF({
  source,
  territoire,
  typeZone,
  periodeDebut,
  periodeFin,
  hash,
  shareUrl: _shareUrl,
  qrCodeDataUrl,
  dateExport,
  logoDataUrl,
}: ExportFooterPDFProps) {
  const hashShort = hash.slice(0, 8)

  return (
    <View style={styles.footerOuter}>
      <View style={styles.footerCard}>
        {logoDataUrl ? (
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={logoDataUrl} style={styles.logo} />
        ) : null}
        <View style={styles.textBlock}>
          <Text style={styles.sourceLine}>{source}</Text>
          <Text style={styles.infoLine}>{territoire} ({libelleTypeDepuisStore(typeZone, 'singulier')})</Text>
          <Text style={styles.infoLine}>Période : {periodeDebut}–{periodeFin}</Text>
          <Text style={styles.infoLine}>Exporté le {dateExport}</Text>
          <Text style={styles.hashLine}>intégrité : {hashShort}</Text>
        </View>
        {qrCodeDataUrl ? (
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={qrCodeDataUrl} style={styles.qrCode} />
        ) : null}
      </View>
    </View>
  )
}
