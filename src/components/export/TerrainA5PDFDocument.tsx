// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import ExportFooterPDF from './ExportFooterPDF'
import { fmtNum } from './PDFDocument'
import { libelleTypeDepuisStore } from '@/lib/typesTerritoireStore'
import { PDF_THEME } from './PDFTheme'
import PhenoBarsSVG from './charts/PhenoBarsSVG'
import GroupesBarsSVG from './charts/GroupesBarsSVG'
import { sharedPdfStyles, makePageContentStyle, CreditCartePDF, MentionDiffusionPDF } from './pdfShared'
import { nomFrancaisOuNull } from '@/lib/nomsFr/nomAffichableTaxon'

export interface TerrainA5PDFDocumentProps {
  nomZone: string
  typeZone: string
  moisCourant: number                    // 1–12, new Date().getMonth() + 1
  topEspecesMois: Array<{
    groupe: string
    nomValide: string
    nomVern: string
    nbObs: number
    /** Clé de la surcharge éditoriale du nom français (`noms-fr.tsv`) ; absent, le nom TaxRef. */
    cdRef?: string | number | null
  }>
  phenoParMois: Array<{                  // 12 entrées, mois 1–12
    mois: number
    nbObs: number
  }>
  nbEspeces: number
  nbObs: number
  groupeDominant: string
  periodePic: string                     // ex: "Juin–Août" ou "—" si données insuffisantes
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
  pedagogique: boolean
  pedagogiqueFields: string[]
  accentColor?: string
  siteTitle?: string
  /** Groupes taxonomiques du mois courant — optionnel */
  topGroupesMois?: Array<{ groupe: string; nbObs: number; nbEspeces?: number }>
}

const BACKGROUND_COLOR = PDF_THEME.PAGE_BG
const PRIMARY_COLOR = PDF_THEME.PRIMARY
const PRIMARY_LIGHT = PDF_THEME.PRIMARY_LIGHT

const MOIS_NOMS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']

const styles = StyleSheet.create({
  page: {
    backgroundColor: BACKGROUND_COLOR,
  },
  pageContent: makePageContentStyle(56, { padding: 16 }),
  // En-tête
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: PRIMARY_COLOR,
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 14,
    color: PRIMARY_COLOR,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  headerSubtitle: {
    fontSize: 7,
    color: '#555555',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  headerBadge: {
    fontSize: 7,
    color: PDF_THEME.WHITE,
    backgroundColor: PRIMARY_COLOR,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: PDF_THEME.CARD_RADIUS,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  // Mini-carte
  mapImage: {
    width: 100,
    height: 65,
    borderRadius: 4,
    marginLeft: 8,
    borderWidth: 0.5,
    borderColor: PDF_THEME.GRAY_200,
  },
  mapPlaceholder: {
    width: 100,
    height: 65,
    backgroundColor: PDF_THEME.GRAY_100,
    borderRadius: 4,
    marginLeft: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: PDF_THEME.GRAY_200,
  },
  mapPlaceholderText: {
    fontSize: 7,
    color: PDF_THEME.GRAY_400,
    textAlign: 'center',
  },
  // Section titre
  sectionTitle: {
    fontSize: 7,
    color: PRIMARY_COLOR,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: 'bold',
    marginBottom: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: PDF_THEME.GRAY_200,
    paddingBottom: 2,
  },
  // Tableau espèces du mois
  tableSection: {
    marginBottom: 8,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: PRIMARY_COLOR,
    borderRadius: 2,
    paddingVertical: 3,
    paddingHorizontal: 5,
    marginBottom: 1,
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 3,
    paddingHorizontal: 5,
    borderBottomWidth: 0.3,
    borderBottomColor: PDF_THEME.GRAY_200,
  },
  tableRowAlt: {
    flexDirection: 'row',
    paddingVertical: 3,
    paddingHorizontal: 5,
    borderBottomWidth: 0.3,
    borderBottomColor: PDF_THEME.GRAY_200,
    backgroundColor: '#f9fafb',
  },
  colNum: { width: 14, fontSize: 7 },
  colEspece: { flex: 3, fontSize: 7 },
  colVern: { flex: 2, fontSize: 7 },
  // Le nom latin d'une espèce s'écrit en italique (D-N10, série `backlog-noms-fr`).
  latinEspece: { fontStyle: 'italic' },
  colGroupe: { flex: 2, fontSize: 7 },
  colObs: { flex: 1, fontSize: 7, textAlign: 'right' },
  tableHeaderText: { color: PDF_THEME.WHITE, fontSize: 6, textTransform: 'uppercase' },
  tableCellText: { color: PDF_THEME.GRAY_700, fontSize: 7 },
  noDataText: {
    color: PDF_THEME.GRAY_400,
    fontSize: 8,
    textAlign: 'center',
    paddingVertical: 8,
    fontStyle: 'italic',
  },
  // KPI chiffres clés
  kpiRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  kpiCard: {
    flex: 1,
    borderRadius: PDF_THEME.CARD_RADIUS,
    padding: 6,
    borderWidth: 0.5,
    borderColor: PRIMARY_LIGHT,
    backgroundColor: '#f0f5ec',
    alignItems: 'center',
  },
  kpiValue: {
    fontSize: 14,
    color: PRIMARY_COLOR,
    fontWeight: 'bold',
    marginBottom: 1,
    textAlign: 'center',
  },
  kpiLabel: {
    fontSize: 6,
    color: '#555555',
    textAlign: 'center',
  },
  kpiMasked: {
    fontSize: 14,
    color: PDF_THEME.GRAY_400,
    fontWeight: 'bold',
    marginBottom: 1,
    textAlign: 'center',
    letterSpacing: 2,
  },
  // QR code instruction (verso)
  qrInstruction: {
    marginTop: 6,
    padding: 6,
    backgroundColor: '#f0f5ec',
    borderRadius: PDF_THEME.CARD_RADIUS,
    borderWidth: 0.5,
    borderColor: PRIMARY_LIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qrInstructionText: {
    fontSize: 7,
    color: PDF_THEME.GRAY_700,
    flex: 1,
  },
  qrImage: {
    width: 36,
    height: 36,
  },
  // Bloc visualisation
  vizSection: {
    marginBottom: 8,
  },
  vizTitle: {
    fontSize: 7,
    color: PRIMARY_COLOR,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: 'bold',
    marginBottom: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: PDF_THEME.GRAY_200,
    paddingBottom: 2,
  },
})

function masquer(
  valeur: string | number,
  champ: string,
  pedagogique: boolean,
  pedagogiqueFields: string[]
): string {
  if (pedagogique && pedagogiqueFields.includes(champ)) return '______'
  return String(valeur)
}

export default function TerrainA5PDFDocument({
  nomZone,
  typeZone,
  moisCourant,
  topEspecesMois,
  phenoParMois,
  nbEspeces,
  nbObs,
  groupeDominant,
  periodePic,
  mapImageDataUrl,
  creditCarte,
  mentionDiffusion,
  periodeDebut,
  periodeFin,
  shareUrl,
  hash,
  qrCodeDataUrl,
  dateExport,
  pedagogique,
  pedagogiqueFields,
  accentColor,
  siteTitle,
  topGroupesMois,
}: TerrainA5PDFDocumentProps) {
  const moisNom = MOIS_NOMS[moisCourant - 1] ?? String(moisCourant)

  const hasPheno = phenoParMois.length > 0 && phenoParMois.some((p) => p.nbObs > 0)
  const hasGroupesMois = topGroupesMois && topGroupesMois.length > 0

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
    accentColor,
  }

  return (
    <Document>
      {/* ─── Page Recto (1) : En-tête + mini-carte + top espèces du mois + phénologie ─── */}
      <Page size="A5" style={[sharedPdfStyles.pageBase, styles.page]}>
        <View style={styles.pageContent}>
        {/* En-tête */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{nomZone}</Text>
            <Text style={styles.headerSubtitle}>{libelleTypeDepuisStore(typeZone, 'singulier')} — Fiche terrain biodiversité</Text>
            <Text style={styles.headerBadge}>Mois de {moisNom}</Text>
          </View>
          {mapImageDataUrl ? (
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image src={mapImageDataUrl} style={styles.mapImage} />
          ) : (
            <View style={styles.mapPlaceholder}>
              <Text style={styles.mapPlaceholderText}>[Carte indisponible]</Text>
            </View>
          )}
        </View>
        {/* Crédit de la carte de l'en-tête : pleine largeur, aligné sous l'image (à droite), pour
            tenir lisible à 6 pt là où la vignette ne fait que 100 pt de large. */}
        {mapImageDataUrl ? <CreditCartePDF texte={creditCarte} align="right" /> : null}
        <MentionDiffusionPDF visible={mentionDiffusion} align="right" />

        {/* Top espèces du mois */}
        <View style={styles.tableSection}>
          <Text style={styles.sectionTitle}>Top espèces observées — {moisNom}</Text>
          {topEspecesMois.length === 0 ? (
            <Text style={styles.noDataText}>Aucune donnée disponible pour ce mois</Text>
          ) : (
            <>
              <View style={styles.tableHeader}>
                <Text style={[styles.colNum, styles.tableHeaderText]}>#</Text>
                {/* Le nom français d'abord, le latin en second (D-N1, série `backlog-noms-fr`, story 4). */}
                <Text style={[styles.colEspece, styles.tableHeaderText]}>Nom français</Text>
                <Text style={[styles.colVern, styles.tableHeaderText]}>Nom scientifique</Text>
                <Text style={[styles.colGroupe, styles.tableHeaderText]}>Groupe</Text>
                <Text style={[styles.colObs, styles.tableHeaderText]}>Obs.</Text>
              </View>
              {topEspecesMois.map((sp, i) => (
                <View key={`${sp.nomValide}-${i}`} style={i % 2 === 0 ? styles.tableRow : styles.tableRowAlt}>
                  <Text style={[styles.colNum, styles.tableCellText]}>{i + 1}</Text>
                  <Text style={[styles.colEspece, styles.tableCellText]}>{nomFrancaisOuNull({ latin: sp.nomValide, nomVern: sp.nomVern, cdRef: sp.cdRef }) ?? '—'}</Text>
                  <Text style={[styles.colVern, styles.tableCellText, styles.latinEspece]}>{sp.nomValide}</Text>
                  <Text style={[styles.colGroupe, styles.tableCellText]}>{sp.groupe || '—'}</Text>
                  <Text style={[styles.colObs, styles.tableCellText]}>{fmtNum(sp.nbObs)}</Text>
                </View>
              ))}
            </>
          )}
        </View>

        {/* Phénologie annuelle (mois courant surligné) */}
        {hasPheno && (
          <View style={styles.vizSection}>
            <Text style={styles.vizTitle}>Phénologie annuelle (mois courant surligné)</Text>
            <PhenoBarsSVG data={phenoParMois} moisActif={moisCourant} height={38} />
          </View>
        )}
        </View>

        {/* Footer fixe */}
        <View style={sharedPdfStyles.footerFixed} fixed>
          <ExportFooterPDF {...footerProps} />
        </View>
      </Page>

      {/* ─── Page Verso (2) : Chiffres clés + groupes mois + QR ─── */}
      <Page size="A5" style={[sharedPdfStyles.pageBase, styles.page]}>
        <View style={styles.pageContent}>

        {/* Chiffres clés globaux */}
        <Text style={styles.sectionTitle}>Chiffres clés — territoire</Text>
        <View style={styles.kpiRow}>
          <View style={styles.kpiCard}>
            <Text style={pedagogique && pedagogiqueFields.includes('nb_especes') ? styles.kpiMasked : styles.kpiValue}>
              {masquer(fmtNum(nbEspeces), 'nb_especes', pedagogique, pedagogiqueFields)}
            </Text>
            <Text style={styles.kpiLabel}>Espèces</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={pedagogique && pedagogiqueFields.includes('groupe_dominant') ? styles.kpiMasked : styles.kpiValue}>
              {masquer(groupeDominant, 'groupe_dominant', pedagogique, pedagogiqueFields)}
            </Text>
            <Text style={styles.kpiLabel}>Groupe dominant</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={pedagogique && pedagogiqueFields.includes('periode_pic') ? styles.kpiMasked : styles.kpiValue}>
              {masquer(periodePic, 'periode_pic', pedagogique, pedagogiqueFields)}
            </Text>
            <Text style={styles.kpiLabel}>Période de pic</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={pedagogique && pedagogiqueFields.includes('nb_obs') ? styles.kpiMasked : styles.kpiValue}>
              {masquer(fmtNum(nbObs), 'nb_obs', pedagogique, pedagogiqueFields)}
            </Text>
            <Text style={styles.kpiLabel}>Observations</Text>
          </View>
        </View>

        {/* Groupes taxonomiques du mois courant */}
        {hasGroupesMois && topGroupesMois && (
          <View style={styles.vizSection}>
            <Text style={styles.vizTitle}>Groupes du mois de {moisNom}</Text>
            <GroupesBarsSVG data={topGroupesMois} maxItems={6} barHeight={6} />
          </View>
        )}

        {/* QR code retour */}
        {qrCodeDataUrl && (
          <View style={styles.qrInstruction}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={qrCodeDataUrl} style={styles.qrImage} />
            <Text style={styles.qrInstructionText}>
              {"Scanne ce QR code pour accéder à l'observatoire en ligne et vérifier tes réponses !"}
            </Text>
          </View>
        )}
        </View>

        {/* Footer fixe */}
        <View style={sharedPdfStyles.footerFixed} fixed>
          <ExportFooterPDF {...footerProps} />
        </View>
      </Page>
    </Document>
  )
}
