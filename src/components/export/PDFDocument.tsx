// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { Document, Page, View, Text, Image, StyleSheet, pdf, type DocumentProps } from '@react-pdf/renderer'
import type { FilterState } from '@/types/index'
import type { StatsKeys } from '@/lib/statsRegistry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { texteCellule, type ChartTableData } from '@/utils/chartDataExport'
import { isExcludableFilterKey } from '@/utils/filterHelpers'
import { libellesValeursFiltre } from '@/lib/filterConfig'
import ExportFooterPDF from './ExportFooterPDF'
import LucideIconPDF from './LucideIconPDF'
import { sharedPdfStyles, makePageContentStyle, PDFGlassCard, MentionDiffusionPDF } from './pdfShared'

export interface PDFDocumentProps {
  nomZone: string
  typeZone: string
  statsOrder: StatsKeys[]
  chartImages: Record<string, string>
  chartTableData?: Record<string, ChartTableData>
  comments: Record<string, string>
  statLabels: Record<string, string>
  coverConfig?: {
    imageDataUrl?: string
    title: string
    description: string
  }
  filters: FilterState
  periodeDebut: number
  periodeFin: number
  shareUrl: string
  hash: string
  qrCodeDataUrl: string
  dateExport: string
  bgImageDataUrl?: string
  logoDataUrl?: string
  accentColor?: string
  siteTitle?: string
  siteSubtitle?: string
  nbObs?: number
  nbEspeces?: number
  /** Story backlog-sensibilite-7 (AC8) : le territoire porte une observation non précise ⇒ la mention. */
  mentionDiffusion?: boolean
}

export function fmtNum(n: number): string {
  return n.toLocaleString('fr-FR').replace(/\u202F/g, ' ')
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const styles = StyleSheet.create({
  pageContent: makePageContentStyle(80),
  // Cover page — en-tête site
  coverHeaderCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  coverLogo: {
    height: 48,
    objectFit: 'contain',
    flexShrink: 0,
  },
  coverSiteTitle: {
    fontSize: 18,
    color: '#1f2937',
    fontWeight: 'bold',
  },
  coverSiteSubtitle: {
    fontSize: 10,
    color: '#6b7280',
    marginTop: 2,
  },
  // Cover page — zone info
  coverZoneCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 18,
    padding: 20,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  coverZoneTypeLabel: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
  },
  coverZoneName: {
    fontSize: 24,
    color: '#1f2937',
    fontWeight: 'bold',
  },
  coverKpiBlock: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    gap: 20,
    alignItems: 'center',
  },
  coverKpiItem: {
    alignItems: 'center',
  },
  coverKpiValue: {
    fontSize: 22,
    fontWeight: 'bold',
  },
  coverKpiLabel: {
    fontSize: 8,
    color: '#6b7280',
    marginTop: 2,
  },
  // Cover page — filter pills
  coverFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 16,
  },
  coverFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  coverFilterPillLabel: {
    fontSize: 8,
    color: '#ffffff',
    fontWeight: 'bold',
  },
  coverFilterPillValue: {
    fontSize: 8,
    color: '#ffffff',
    opacity: 0.9,
  },
  // Cover page — description (optionnelle)
  coverDescription: {
    fontSize: 12,
    color: '#4b5563',
    lineHeight: 1.6,
  },
  // Chart page styles
  chartTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  chartTitle: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  chartImage: {
    width: '100%',
  },
  commentBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderWidth: 0.5,
    borderColor: 'rgba(180, 180, 180, 0.2)',
  },
  commentText: {
    fontSize: 9,
    color: '#374151',
    lineHeight: 1.6,
  },
  posterNote: {
    fontSize: 9,
    color: '#6b7280',
    fontStyle: 'italic',
    marginTop: 12,
    lineHeight: 1.5,
  },
  tableContainer: {
    marginTop: 10,
  },
  tableHeaderRow: {
    flexDirection: 'row',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 5,
  },
  tableCellHeader: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#374151',
  },
  tableCellData: {
    fontSize: 8,
    color: '#4b5563',
  },
})

const FILTER_LABELS: Partial<Record<keyof FilterState, string>> = {
  selectedGroupe: 'Groupe',
  selectedGroup2: 'Sous-groupe',
  selectedMois: 'Mois',
  selectedRegne: 'Règne',
  selectedPhylum: 'Phylum',
  selectedClasse: 'Classe',
  selectedOrdre: 'Ordre',
  selectedFamille: 'Famille',
  selectedAnnee: 'Année',
  selectedRedListCategory: 'Liste rouge',
  selectedStatutReglementaire: 'Statut réglementaire',
  selectedEspece: 'Espèce',
  anneeDebut: "Depuis l'année",
  anneeFin: "Jusque l'année",
}

function isActiveFilterValue(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (Array.isArray(value)) return value.length > 0
  return true
}

function formatFilterValue(key: string, value: unknown): string {
  // Rangs taxonomiques : libellés français (registre, `valeursLatines`) ; les autres axes passent tels quels.
  value = libellesValeursFiltre(key, value)
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object' && value !== null) return JSON.stringify(value)
  return String(value)
}

/**
 * Tableau tabulaire pour les layouts viz+table.
 */
function ChartTable({ tableData, accentColor }: { tableData: ChartTableData; accentColor: string }) {
  const accent = accentColor || '#a76528'
  const headerBg = hexToRgba(accent, 0.12)
  const stripeBg = 'rgba(45, 80, 22, 0.06)'

  return (
    <View style={[styles.tableContainer, { borderWidth: 1, borderColor: accent, borderRadius: 6, overflow: 'hidden', width: '100%' }]}>
      <View style={[styles.tableHeaderRow, { backgroundColor: headerBg, borderBottomColor: accent, borderBottomWidth: 1.5, paddingHorizontal: 6, paddingVertical: 6 }]} wrap={false}>
        {tableData.headers.map((header, i) => (
          <Text key={i} style={[styles.tableCellHeader, { flex: i === 0 ? 2 : 1, textAlign: i === 0 ? 'left' : 'right' as const, color: accent }]}>
            {header}
          </Text>
        ))}
      </View>
      {tableData.rows.map((row, ri) => (
        <View key={ri} style={[styles.tableRow, { backgroundColor: ri % 2 === 0 ? stripeBg : 'transparent', paddingHorizontal: 6 }]} wrap={false}>
          {row.map((cell, ci) => (
            <Text key={ci} style={[styles.tableCellData, { flex: ci === 0 ? 2 : 1, textAlign: ci === 0 ? 'left' : 'right' as const }]}>
              {texteCellule(cell, tableData.headers[ci], fmtNum)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  )
}

/**
 * Composant interne : fond de page (image ou fallback gris).
 */
function PageBackground({ bgImageDataUrl }: { bgImageDataUrl?: string }) {
  if (bgImageDataUrl) {
    // eslint-disable-next-line jsx-a11y/alt-text
    return <Image src={bgImageDataUrl} style={sharedPdfStyles.bgImage} fixed />
  }
  return (
    <View
      style={[sharedPdfStyles.bgImage, { backgroundColor: '#f3f4f6' }]}
      fixed
    />
  )
}

export default function PDFDocument({
  nomZone,
  typeZone,
  statsOrder,
  chartImages,
  chartTableData,
  comments,
  statLabels,
  coverConfig,
  filters,
  periodeDebut,
  periodeFin,
  shareUrl,
  hash,
  qrCodeDataUrl,
  dateExport,
  bgImageDataUrl,
  logoDataUrl,
  accentColor,
  siteTitle,
  siteSubtitle,
  nbObs,
  nbEspeces,
  mentionDiffusion,
}: PDFDocumentProps) {
  const footerProps = {
    source: siteTitle || 'Mon Observatoire',
    territoire: nomZone,
    typeZone,
    periodeDebut,
    periodeFin,
    hash,
    shareUrl,
    qrCodeDataUrl,
    dateExport,
    logoDataUrl,
    accentColor,
  }

  const activeFilterEntries = Object.entries(filters).filter(([key, value]) => {
    if (isExcludableFilterKey(key)) return false
    return isActiveFilterValue(value)
  })

  return (
    <Document>
      {/* Cover page — optionnelle */}
      {coverConfig && (
        <Page size="A4" style={sharedPdfStyles.pageBase}>
          <PageBackground bgImageDataUrl={bgImageDataUrl} />
          <View style={styles.pageContent}>
            {/* En-tête site : logo + titre */}
            <View style={styles.coverHeaderCard}>
              {logoDataUrl ? (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={logoDataUrl} style={styles.coverLogo} />
              ) : null}
              <View>
                <Text style={[styles.coverSiteTitle, { color: accentColor || '#a76528' }]}>
                  {siteTitle || coverConfig.title || nomZone}
                </Text>
                {siteSubtitle ? (
                  <Text style={styles.coverSiteSubtitle}>{siteSubtitle}</Text>
                ) : null}
              </View>
            </View>

            {/* Info zone : type + nom + KPI */}
            <View style={styles.coverZoneCard}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.coverZoneTypeLabel, { color: accentColor || '#a76528' }]}>
                  {typeZone}
                </Text>
                <Text style={styles.coverZoneName}>{nomZone}</Text>
              </View>
              {(nbObs != null || nbEspeces != null) && (
                <View style={styles.coverKpiBlock}>
                  {nbObs != null && (
                    <View style={styles.coverKpiItem}>
                      <Text style={[styles.coverKpiValue, { color: accentColor || '#a76528' }]}>
                        {fmtNum(nbObs)}
                      </Text>
                      <Text style={styles.coverKpiLabel}>Observations</Text>
                    </View>
                  )}
                  {nbEspeces != null && (
                    <View style={styles.coverKpiItem}>
                      <Text style={[styles.coverKpiValue, { color: accentColor || '#a76528' }]}>
                        {fmtNum(nbEspeces)}
                      </Text>
                      <Text style={styles.coverKpiLabel}>Espèces</Text>
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Filtres actifs sous forme de pastilles */}
            {activeFilterEntries.length > 0 && (
              <View style={styles.coverFilterRow}>
                {activeFilterEntries.map(([key, value], index) => {
                  const ratio = activeFilterEntries.length === 1 ? 0.5 : index / (activeFilterEntries.length - 1)
                  const r1 = 45, g1 = 80, b1 = 22   // --color-primary #2d5016
                  const accent = accentColor || '#a76528'
                  const ar = parseInt(accent.slice(1, 3), 16)
                  const ag = parseInt(accent.slice(3, 5), 16)
                  const ab = parseInt(accent.slice(5, 7), 16)
                  const r = Math.round(r1 * (1 - ratio) + ar * ratio)
                  const g = Math.round(g1 * (1 - ratio) + ag * ratio)
                  const b = Math.round(b1 * (1 - ratio) + ab * ratio)
                  const pillColor = `rgb(${r}, ${g}, ${b})`
                  return (
                    <View key={key} style={[styles.coverFilterPill, { backgroundColor: pillColor }]}>
                      <Text style={styles.coverFilterPillLabel}>
                        {FILTER_LABELS[key as keyof FilterState] ?? key}:
                      </Text>
                      <Text style={styles.coverFilterPillValue}>{formatFilterValue(key, value)}</Text>
                    </View>
                  )
                })}
              </View>
            )}

            {/* Description optionnelle */}
            {coverConfig.description ? (
              <PDFGlassCard>
                <Text style={styles.coverDescription}>{coverConfig.description}</Text>
              </PDFGlassCard>
            ) : null}
            <MentionDiffusionPDF visible={mentionDiffusion} />
          </View>
          <View style={sharedPdfStyles.footerFixed} fixed>
            <ExportFooterPDF {...footerProps} />
          </View>
        </Page>
      )}

      {/* Pages graphiques — une par stat dans statsOrder */}
      {statsOrder.map((key) => {
        const imageDataUrl = chartImages[key]
        const statDef = STATS_REGISTRY.find((s) => s.key === key)
        const exportProfile = statDef?.exportProfile

        // Graphiques non exportables en PDF → ignorés
        if (exportProfile?.pdfEnabled === false) return null
        if (!imageDataUrl) return null

        const label = statLabels[key] || statDef?.title || key
        const iconName = statDef?.icon
        const titleColor = accentColor || '#a76528'
        const comment = comments[key]
        const pdfLayout = exportProfile?.pdfLayout ?? 'viz-only'
        const pdfNote = exportProfile?.pdfNote
        const pdfSize = exportProfile?.pdfSize ?? 'full'
        const tableTop = exportProfile?.tableTop
        const tableData = chartTableData?.[key]
        // viz-only : pas de contrainte de hauteur → remplit la largeur au ratio natif (pas de letterboxing)
        // viz+table : hauteur contrainte pour que tableau tienne sur la même page
        //   'page'+viz+table : 290pt image + cards/paddings/20 lignes ≈ 722pt < 738pt dispo
        //   'half'+viz+table : 220pt, 'third' : 120pt, 'full' : 380pt
        // pdfSize 'page'+viz-only : 664pt (seul cas viz-only avec hauteur forcée)
        const imageHeight: number | undefined =
          pdfLayout === 'viz+table'
            ? (pdfSize === 'page' ? 290 : pdfSize === 'half' ? 220 : pdfSize === 'third' ? 120 : 380)
            : pdfSize === 'page' ? 664
            : undefined

        const trimmedTableData = tableData
          ? { headers: tableData.headers, rows: tableTop ? tableData.rows.slice(0, tableTop) : tableData.rows }
          : null

        return (
          <Page key={key} size="A4" style={sharedPdfStyles.pageBase}>
            <PageBackground bgImageDataUrl={bgImageDataUrl} />
            <View style={styles.pageContent}>
              {/* Carte viz — ne se coupe jamais */}
              <PDFGlassCard wrap={false}>
                <View style={styles.chartTitleRow}>
                  {iconName && <LucideIconPDF name={iconName} size={16} color={titleColor} />}
                  <Text style={[styles.chartTitle, { color: titleColor }]}>{label}</Text>
                </View>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image
                  src={imageDataUrl}
                  style={imageHeight
                    ? [styles.chartImage, { height: imageHeight, objectFit: 'contain' }]
                    : styles.chartImage}
                />
                {pdfLayout === 'poster' && pdfNote ? (
                  <Text style={styles.posterNote}>{pdfNote}</Text>
                ) : null}
              </PDFGlassCard>
              {/* Carte tableau — wrap={false} : la card entière se déplace sur la page suivante si elle ne tient pas */}
              {pdfLayout === 'viz+table' && trimmedTableData ? (
                <PDFGlassCard wrap={false}>
                  <ChartTable tableData={trimmedTableData} accentColor={accentColor || '#a76528'} />
                  {/* Story backlog-vue-tableau-7 (C7, C9) : ce que la table dit d'elle-même, comme le top 10 du Chord. */}
                  {tableData?.note ? <Text style={styles.posterNote}>{tableData.note}</Text> : null}
                </PDFGlassCard>
              ) : null}
              {comment ? (
                <View style={styles.commentBox} wrap={false}>
                  <Text style={styles.commentText}>{comment}</Text>
                </View>
              ) : null}
              <MentionDiffusionPDF visible={mentionDiffusion} />
            </View>
            <View style={sharedPdfStyles.footerFixed} fixed>
              <ExportFooterPDF {...footerProps} />
            </View>
          </Page>
        )
      })}
    </Document>
  )
}

/**
 * Génère un Blob PDF depuis un element React react-pdf.
 * Exporté pour réutilisation en Story 5.7 (ZIP).
 */
export async function generatePDFBlob(document: React.ReactElement<DocumentProps>): Promise<Blob> {
  return pdf(document).toBlob()
}
