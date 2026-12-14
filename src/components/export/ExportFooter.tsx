// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { formatDateDDMMYYYY } from '@/utils/formatters'
import { GENERIC_PRODUCT_URL } from '@/lib/productIdentity'

export interface ExportFooterProps {
  source: string
  territoire: string
  typeZone: string
  periodeDebut: number
  periodeFin: number
  hash: string
  shareUrl: string
}

export default function ExportFooter({ source, territoire, typeZone, periodeDebut, periodeFin, hash, shareUrl }: ExportFooterProps) {
  const dateExport = formatDateDDMMYYYY(new Date())
  const hashShort = hash.slice(0, 8)

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '8px 12px',
        borderTop: '1px solid #e5e7eb',
        backgroundColor: '#f9fafb',
        fontSize: '10px',
        color: '#6b7280',
        fontFamily: 'Arial, sans-serif',
        gap: '12px',
      }}
    >
      {/* Infos textuelles */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
        <div style={{ fontWeight: 'bold', color: '#374151' }}>{source}</div>
        <div>{territoire} ({typeZone})</div>
        <div>Période : {periodeDebut}–{periodeFin}</div>
        <div>Exporté le {dateExport}</div>
        <div style={{ fontFamily: 'monospace', fontSize: '9px', color: '#9ca3af' }}>
          intégrité : {hashShort}
        </div>
      </div>

      {/* QR code retour */}
      <div style={{ flexShrink: 0 }}>
        <QRCodeSVG
          value={shareUrl || process.env.NEXT_PUBLIC_BASE_URL || GENERIC_PRODUCT_URL}
          size={64}
          level="M"
          includeMargin={false}
        />
      </div>
    </div>
  )
}
