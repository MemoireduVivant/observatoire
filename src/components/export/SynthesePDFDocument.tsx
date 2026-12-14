// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { Document, Page, View, Text, Image, StyleSheet, Svg, Path } from '@react-pdf/renderer'
import ExportFooterPDF from './ExportFooterPDF'
import { fmtNum } from './PDFDocument'
import { libelleTypeDepuisStore } from '@/lib/typesTerritoireStore'
import { PDF_THEME } from './PDFTheme'
import PhenoBarsSVG from './charts/PhenoBarsSVG'
import GroupesBarsSVG from './charts/GroupesBarsSVG'
import LegendMapPDF, { LegendEntry } from './charts/LegendMapPDF'
import { sharedPdfStyles, makePageContentStyle, PDFGlassCard, CreditCartePDF, MentionDiffusionPDF } from './pdfShared'
import { nomFrancaisOuNull } from '@/lib/nomsFr/nomAffichableTaxon'

export interface SynthesePDFDocumentProps {
  nomZone: string
  typeZone: string
  nbObs: number
  nbEspeces: number
  anneeRecente: number
  groupeDominant: string
  /** `cdRef` : clé de la surcharge éditoriale du nom français (`noms-fr.tsv`) ; absent, le nom TaxRef. */
  top5Especes: Array<{ nomValide: string; nomVern: string; groupe: string; nbObs: number; cdRef?: string | number | null }>
  mapImageDataUrl: string
  /**
   * Crédit du fond de plan et des contours, imprimé sous l'image (story `backlog-carte-credits-3`).
   * Toujours `formaterCreditExport(...)` du fond réellement capturé ; jamais une chaîne écrite ici.
   */
  creditCarte?: string
  /** Story backlog-sensibilite-7 (AC8) : le territoire porte une observation non précise ⇒ la mention. */
  mentionDiffusion?: boolean
  periodeDebut: number
  periodeFin: number
  shareUrl: string
  hash: string
  qrCodeDataUrl: string
  dateExport: string
  bgImageDataUrl?: string
  logoDataUrl?: string
  accentColor?: string
  filterSummary?: string
  /** Phénologie mensuelle (12 entrées) — optionnel */
  phenoParMois?: Array<{ mois: number; nbObs: number }>
  /** Groupes taxonomiques (top N) — optionnel */
  topGroupes?: Array<{ groupe: string; nbObs: number; nbEspeces: number }>
  /** Couleurs des groupes ObsMap (GROUPE_KEYS → hex) — pour la légende de carte */
  groupColors?: Record<string, string>
  /** Première couleur de la rampe pour les valeurs KPI */
  kpiColor?: string
  siteTitle?: string
}

const styles = StyleSheet.create({
  pageContent: makePageContentStyle(52),
  // Header simplifié (sans carte)
  header: {
    marginBottom: 10,
    paddingBottom: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: 'rgba(0, 0, 0, 0.08)',
  },
  headerTitle: {
    fontSize: 20,
    color: PDF_THEME.GRAY_800,
    fontWeight: 'bold',
    marginBottom: 3,
  },
  headerSubtitle: {
    fontSize: 10,
    color: PDF_THEME.GRAY_500,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  // Chiffres clés
  kpiSection: {
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 7,
  },
  sectionTitleText: {
    fontSize: 9,
    color: PDF_THEME.PRIMARY,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: PDF_THEME.CARD_RADIUS,
    padding: 10,
    borderWidth: 0.5,
    borderColor: PDF_THEME.PRIMARY,
  },
  kpiValue: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 3,
  },
  kpiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  kpiLabel: {
    fontSize: 7,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  // Carte pleine largeur
  mapFullWidth: {
    width: '100%',
    height: 185,
    borderRadius: PDF_THEME.CARD_RADIUS,
    marginBottom: 4,
    objectFit: 'cover',
  },
  mapPlaceholder: {
    width: '100%',
    height: 185,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: PDF_THEME.CARD_RADIUS,
    marginBottom: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapLegendWrapper: {
    marginBottom: 12,
  },
  mapPlaceholderText: {
    fontSize: 8,
    color: PDF_THEME.GRAY_400,
    textAlign: 'center',
  },
  // Bloc visualisations (phéno + groupes côte à côte)
  vizRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  vizBlock: {
    flex: 1,
  },
  vizTitle: {
    fontSize: 7,
    color: PDF_THEME.GRAY_500,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  // Top 5 espèces
  tableSection: {
    marginBottom: 12,
    marginTop: 4,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: PDF_THEME.PRIMARY,
    borderRadius: PDF_THEME.CARD_RADIUS,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginBottom: 2,
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderBottomWidth: 0.3,
    borderBottomColor: PDF_THEME.GRAY_200,
  },
  tableRowAlt: {
    flexDirection: 'row',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderBottomWidth: 0.3,
    borderBottomColor: PDF_THEME.GRAY_200,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  colEspece: { flex: 3, fontSize: 8 },
  colVern:   { flex: 2, fontSize: 8 },
  // Le nom latin d'une espèce s'écrit en italique (D-N10, série `backlog-noms-fr`).
  latinEspece: { fontStyle: 'italic' },
  colGroupe: { flex: 2, fontSize: 8 },
  colObs:    { flex: 1, fontSize: 8, textAlign: 'right' },
  tableHeaderText: { color: PDF_THEME.WHITE, fontSize: 7, textTransform: 'uppercase' },
  tableCellText:   { color: PDF_THEME.GRAY_700, fontSize: 8 },
  noDataText: {
    color: PDF_THEME.GRAY_400,
    fontSize: 9,
    textAlign: 'center',
    paddingVertical: 12,
  },
  // Période + filtres
  periodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 4,
  },
  periodeLabel: { fontSize: 9, color: PDF_THEME.GRAY_500 },
  periodeValue: { fontSize: 9, color: PDF_THEME.GRAY_700 },
  filterBadge: {
    backgroundColor: 'rgba(45, 80, 22, 0.07)',
    borderRadius: PDF_THEME.CARD_RADIUS,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 8,
  },
  filterBadgeText: { fontSize: 7.5, color: PDF_THEME.PRIMARY },
})

// Lucide icon paths pour les titres de section et les KPI
const ICON_PATHS = {
  trendingUp: 'M22 7 L13.5 15.5 L8.5 10.5 L2 17 M16 7 L22 7 L22 13',
  calendar: 'M8 2L8 6M16 2L16 6M3 10L21 10M19 4L5 4C3.9 4 3 4.9 3 6L3 20C3 21.1 3.9 22 5 22L19 22C20.1 22 21 21.1 21 20L21 6C21 4.9 20.1 4 19 4Z',
  barChart: 'M12 20L12 10M18 20L18 4M6 20L6 16',
  eye: 'M2 12C6 5 18 5 22 12C18 19 6 19 2 12ZM12 9C13.66 9 15 10.34 15 12C15 13.66 13.66 15 12 15C10.34 15 9 13.66 9 12C9 10.34 10.34 9 12 9Z',
  layers: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  bug: 'M12 8C13.66 8 15 9.34 15 11C15 12.66 13.66 14 12 14C10.34 14 9 12.66 9 11C9 9.34 10.34 8 12 8ZM9 9L5 7M9 11H5M9 13L5 16M15 9L19 7M15 11H19M15 13L19 16M11 8L10 5M13 8L14 5',
}

function SectionTitlePDF({
  label,
  icon,
}: {
  label: string
  icon: keyof typeof ICON_PATHS
}) {
  return (
    <View style={styles.sectionTitleRow}>
      <Svg width={10} height={10} viewBox="0 0 24 24">
        <Path
          d={ICON_PATHS[icon]}
          stroke={PDF_THEME.PRIMARY}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
      <Text style={styles.sectionTitleText}>{label}</Text>
    </View>
  )
}

function KpiCard({
  value, label, icon, color,
}: {
  value: string
  label: string
  icon: keyof typeof ICON_PATHS
  color: string
}) {
  return (
    <View style={styles.kpiCard}>
      <Text style={[styles.kpiValue, { color }]}>{value}</Text>
      <View style={styles.kpiLabelRow}>
        <Svg width={7} height={7} viewBox="0 0 24 24">
          <Path d={ICON_PATHS[icon]} stroke={color} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <Text style={[styles.kpiLabel, { color }]}>{label}</Text>
      </View>
    </View>
  )
}

function PageBackground({ bgImageDataUrl }: { bgImageDataUrl?: string }) {
  if (bgImageDataUrl) {
    // eslint-disable-next-line jsx-a11y/alt-text
    return <Image src={bgImageDataUrl} style={sharedPdfStyles.bgImage} fixed />
  }
  return <View style={[sharedPdfStyles.bgImage, { backgroundColor: PDF_THEME.PAGE_BG }]} fixed />
}

export default function SynthesePDFDocument({
  nomZone,
  typeZone,
  nbObs,
  nbEspeces,
  anneeRecente,
  groupeDominant,
  top5Especes,
  mapImageDataUrl,
  creditCarte,
  mentionDiffusion,
  periodeDebut,
  periodeFin,
  shareUrl,
  hash,
  qrCodeDataUrl,
  dateExport,
  bgImageDataUrl,
  logoDataUrl,
  accentColor,
  filterSummary,
  phenoParMois,
  topGroupes,
  groupColors,
  kpiColor,
  siteTitle,
}: SynthesePDFDocumentProps) {
  const typeLabel = libelleTypeDepuisStore(typeZone, 'singulier')
  const kpiColor_ = kpiColor ?? accentColor ?? PDF_THEME.PRIMARY

  const hasPheno = phenoParMois && phenoParMois.length > 0 && phenoParMois.some((p) => p.nbObs > 0)
  const hasGroupes = topGroupes && topGroupes.length > 0

  const legendEntries: LegendEntry[] = groupColors
    ? Object.entries(groupColors).map(([label, color]) => ({ label, color }))
    : []

  return (
    <Document>
      <Page size="A4" style={sharedPdfStyles.pageBase}>
        <PageBackground bgImageDataUrl={bgImageDataUrl} />
        <View style={styles.pageContent}>
        <PDFGlassCard>

          {/* En-tête simplifié (sans carte) */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{nomZone}</Text>
            <Text style={styles.headerSubtitle}>{typeLabel} — Fiche synthèse biodiversité</Text>
          </View>

          {/* Période */}
          <View style={styles.periodeRow}>
            <Text style={styles.periodeLabel}>Période couverte :</Text>
            <Text style={styles.periodeValue}>
              {periodeDebut === periodeFin ? String(periodeDebut) : `${periodeDebut} – ${periodeFin}`}
            </Text>
          </View>

          {/* Filtres actifs */}
          {filterSummary ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>Filtres actifs : {filterSummary}</Text>
            </View>
          ) : null}

          {/* Chiffres clés */}
          <View style={styles.kpiSection}>
            <SectionTitlePDF label="Chiffres clés" icon="trendingUp" />
            <View style={styles.kpiRow}>
              <KpiCard value={fmtNum(nbObs)} label="Observations" icon="eye" color={kpiColor_} />
              <KpiCard value={fmtNum(nbEspeces)} label="Espèces" icon="bug" color={kpiColor_} />
              <KpiCard value={String(anneeRecente)} label="Année récente" icon="calendar" color={kpiColor_} />
              <KpiCard value={groupeDominant || '—'} label="Groupe dominant" icon="layers" color={kpiColor_} />
            </View>
          </View>

          {/* Carte pleine largeur + légende groupes */}
          {mapImageDataUrl ? (
            <>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={mapImageDataUrl} style={styles.mapFullWidth} />
              <CreditCartePDF texte={creditCarte} />
              <MentionDiffusionPDF visible={mentionDiffusion} />
            </>
          ) : (
            <View style={styles.mapPlaceholder}>
              <Text style={styles.mapPlaceholderText}>Carte non disponible</Text>
            </View>
          )}
          {legendEntries.length > 0 && (
            <View style={styles.mapLegendWrapper}>
              <LegendMapPDF entries={legendEntries} />
            </View>
          )}

          {/* Visualisations phéno + groupes (si données présentes) */}
          {(hasPheno || hasGroupes) && (
            <View style={styles.vizRow}>
              {hasPheno && phenoParMois && (
                <View style={styles.vizBlock}>
                  <SectionTitlePDF label="Phénologie mensuelle" icon="calendar" />
                  <PhenoBarsSVG data={phenoParMois} height={50} />
                </View>
              )}
              {hasGroupes && (
                <View style={styles.vizBlock}>
                  <SectionTitlePDF label="Groupes taxonomiques" icon="barChart" />
                  <GroupesBarsSVG data={topGroupes!} maxItems={6} barHeight={9} showEspeces />
                </View>
              )}
            </View>
          )}

          {/* Top 5 espèces */}
          <View style={styles.tableSection}>
            <SectionTitlePDF label="Top 5 espèces les plus observées" icon="layers" />
            <View style={styles.tableHeader}>
              {/* Le nom français d'abord, le latin en second (D-N1, série `backlog-noms-fr`, story 4). */}
              <Text style={[styles.colEspece, styles.tableHeaderText]}>Nom français</Text>
              <Text style={[styles.colVern, styles.tableHeaderText]}>Nom scientifique</Text>
              <Text style={[styles.colGroupe, styles.tableHeaderText]}>Groupe</Text>
              <Text style={[styles.colObs, styles.tableHeaderText]}>Obs.</Text>
            </View>
            {top5Especes.length === 0 ? (
              <Text style={styles.noDataText}>Aucune donnée disponible</Text>
            ) : (
              top5Especes.map((sp, i) => (
                <View key={`${sp.nomValide}-${i}`} style={i % 2 === 0 ? styles.tableRow : styles.tableRowAlt}>
                  <Text style={[styles.colEspece, styles.tableCellText]}>{nomFrancaisOuNull({ latin: sp.nomValide, nomVern: sp.nomVern, cdRef: sp.cdRef }) ?? '—'}</Text>
                  <Text style={[styles.colVern, styles.tableCellText, styles.latinEspece]}>{sp.nomValide}</Text>
                  <Text style={[styles.colGroupe, styles.tableCellText]}>{sp.groupe || '—'}</Text>
                  <Text style={[styles.colObs, styles.tableCellText]}>{fmtNum(sp.nbObs)}</Text>
                </View>
              ))
            )}
          </View>

        </PDFGlassCard>
        </View>

        {/* Footer fixe */}
        <View style={sharedPdfStyles.footerFixed} fixed>
          <ExportFooterPDF
            source={siteTitle || 'Mon Observatoire'}
            territoire={nomZone}
            typeZone={typeZone}
            periodeDebut={periodeDebut}
            periodeFin={periodeFin}
            hash={hash}
            shareUrl={shareUrl}
            qrCodeDataUrl={qrCodeDataUrl}
            dateExport={dateExport}
            logoDataUrl={logoDataUrl}
            accentColor={accentColor}
          />
        </View>
      </Page>
    </Document>
  )
}
