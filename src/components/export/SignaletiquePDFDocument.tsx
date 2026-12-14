// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer'
import ExportFooterPDFLight from './ExportFooterPDFLight'
import { fmtNum } from './PDFDocument'
import { libelleTypeDepuisStore } from '@/lib/typesTerritoireStore'
import { PDF_THEME } from './PDFTheme'
import PhenoBarsSVG from './charts/PhenoBarsSVG'
import GroupesBarsSVG from './charts/GroupesBarsSVG'
import { sharedPdfStyles, makePageContentStyle, CreditCartePDF, MentionDiffusionPDF } from './pdfShared'

export interface SignaletiqueLRStatut {
  categorie: string
  nbEspeces: number
}

export interface SignaletiquePDFDocumentProps {
  nomZone: string
  typeZone: string
  nbObs: number
  nbEspeces: number
  anneeRecente: number
  groupeDominant: string
  topGroupes: Array<{ groupe: string; nbObs: number; nbEspeces: number }>
  phenoMensuelle: Array<{ mois: number; nbObs: number }>
  mapImageDataUrl: string
  /**
   * Crédit du fond de plan et des contours, imprimé sous l'image (story `backlog-carte-credits-3`).
   * Toujours `formaterCreditExport(...)` du fond réellement capturé ; jamais une chaîne écrite ici.
   */
  creditCarte?: string
  /** Story backlog-sensibilite-7 (AC8) : le territoire porte une observation non précise ⇒ la mention. */
  mentionDiffusion?: boolean
  logoDataUrl?: string
  periodeDebut: number
  periodeFin: number
  shareUrl: string
  hash: string
  qrCodeDataUrl: string
  dateExport: string
  accentColor?: string
  siteTitle?: string
  /** Statuts Liste rouge — bloc conditionnel, masqué si vide */
  statutsLR?: SignaletiqueLRStatut[]
}

const GROUP_COLORS: Record<string, string> = {
  'Oiseaux': '#3b82f6',
  'Mammifères': '#8b5cf6',
  'Reptiles': '#10b981',
  'Amphibiens': '#06b6d4',
  'Poissons': '#0ea5e9',
  'Insectes': '#f59e0b',
  'Plantes': '#22c55e',
  'Champignons': '#a78bfa',
  'Mollusques': '#f97316',
  'Crustacés': '#14b8a6',
}
const DEFAULT_GROUP_COLOR = '#6b7280'

const styles = StyleSheet.create({
  page: {
    backgroundColor: PDF_THEME.PAGE_BG,
    flexDirection: 'column',
  },
  pageContent: makePageContentStyle(56, { padding: 20, flex: 1 }),
  // En-tête
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: PDF_THEME.GRAY_200,
  },
  headerText: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 26,
    color: PDF_THEME.GRAY_800,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 10,
    color: PDF_THEME.GRAY_500,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  headerLogo: {
    maxHeight: 60,
    maxWidth: 120,
    marginLeft: 16,
    objectFit: 'contain',
  },
  // Corps principal : deux colonnes
  body: {
    flexDirection: 'row',
    flex: 1,
    gap: 16,
  },
  colLeft: {
    flex: 55,
    flexDirection: 'column',
  },
  colRight: {
    flex: 45,
    flexDirection: 'column',
    gap: 10,
  },
  // Carte
  mapContainer: {
    flex: 1,
    borderRadius: PDF_THEME.CARD_RADIUS,
    overflow: 'hidden',
  },
  mapImage: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  mapPlaceholder: {
    flex: 1,
    backgroundColor: PDF_THEME.GRAY_100,
    borderRadius: PDF_THEME.CARD_RADIUS,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PDF_THEME.GRAY_200,
  },
  mapPlaceholderText: {
    fontSize: 10,
    color: PDF_THEME.GRAY_400,
    textAlign: 'center',
  },
  // Section générique
  sectionTitle: {
    fontSize: 8,
    color: PDF_THEME.GRAY_400,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 6,
  },
  // Chiffres clés
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: PDF_THEME.WHITE,
    borderRadius: PDF_THEME.CARD_RADIUS,
    padding: 10,
    borderWidth: 0.5,
    borderColor: PDF_THEME.PRIMARY,
    alignItems: 'center',
  },
  kpiValue: {
    fontSize: 32,
    color: PDF_THEME.PRIMARY,
    fontWeight: 'bold',
    marginBottom: 2,
    textAlign: 'center',
  },
  kpiLabel: {
    fontSize: 7,
    color: PDF_THEME.GRAY_500,
    textAlign: 'center',
  },
  // Séparateur
  separator: {
    height: 0.5,
    backgroundColor: PDF_THEME.GRAY_200,
    marginVertical: 2,
  },
  // LR statuts
  lrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  lrBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
    backgroundColor: PDF_THEME.PRIMARY,
  },
  lrBadgeText: {
    fontSize: 7,
    color: PDF_THEME.WHITE,
    fontWeight: 'bold',
  },
  lrLabel: {
    fontSize: 7,
    color: PDF_THEME.GRAY_700,
  },
  noDataText: {
    fontSize: 8,
    color: PDF_THEME.GRAY_400,
    textAlign: 'center',
    paddingVertical: 8,
  },
  groupeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  groupePastille: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
})

export default function SignaletiquePDFDocument({
  nomZone,
  typeZone,
  nbObs,
  nbEspeces,
  anneeRecente,
  groupeDominant,
  topGroupes,
  phenoMensuelle,
  mapImageDataUrl,
  creditCarte,
  mentionDiffusion,
  logoDataUrl,
  periodeDebut,
  periodeFin,
  shareUrl,
  hash,
  qrCodeDataUrl,
  dateExport,
  accentColor,
  siteTitle,
  statutsLR,
}: SignaletiquePDFDocumentProps) {
  const typeLabel = libelleTypeDepuisStore(typeZone, 'singulier')

  const phenoEmpty = phenoMensuelle.length === 0 || phenoMensuelle.every((p) => p.nbObs === 0)
  const hasLR = statutsLR && statutsLR.length > 0

  return (
    <Document>
      <Page size="A3" orientation="landscape" style={[sharedPdfStyles.pageBase, styles.page]}>
        <View style={styles.pageContent}>

        {/* En-tête pleine largeur */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>{nomZone}</Text>
            <Text style={styles.headerSubtitle}>{typeLabel} — Signalétique biodiversité</Text>
          </View>
          {logoDataUrl ? (
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image src={logoDataUrl} style={styles.headerLogo} />
          ) : null}
        </View>

        {/* Corps : deux colonnes */}
        <View style={styles.body}>

          {/* Colonne gauche — Carte */}
          <View style={styles.colLeft}>
            {mapImageDataUrl ? (
              <>
                <View style={styles.mapContainer}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={mapImageDataUrl} style={styles.mapImage} />
                </View>
                <CreditCartePDF texte={creditCarte} />
                <MentionDiffusionPDF visible={mentionDiffusion} />
              </>
            ) : (
              <View style={styles.mapPlaceholder}>
                <Text style={styles.mapPlaceholderText}>Carte non disponible</Text>
              </View>
            )}
          </View>

          {/* Colonne droite — Données */}
          <View style={styles.colRight}>

            {/* Chiffres clés */}
            <View>
              <Text style={styles.sectionTitle}>Chiffres clés</Text>
              <View style={styles.kpiRow}>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{fmtNum(nbEspeces)}</Text>
                  <Text style={styles.kpiLabel}>Espèces</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{fmtNum(nbObs)}</Text>
                  <Text style={styles.kpiLabel}>Observations</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiValue}>{String(anneeRecente)}</Text>
                  <Text style={styles.kpiLabel}>Année récente</Text>
                </View>
              </View>
              {groupeDominant ? (
                <View style={[styles.kpiCard, { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                  <View style={[styles.groupePastille, { backgroundColor: GROUP_COLORS[groupeDominant] ?? DEFAULT_GROUP_COLOR }]} />
                  <Text style={[styles.kpiLabel, { color: PDF_THEME.GRAY_800, fontSize: 9 }]}>Groupe dominant : {groupeDominant}</Text>
                </View>
              ) : null}
              <Text style={[styles.kpiLabel, { marginTop: 4, textAlign: 'right' }]}>
                Période : {periodeDebut === periodeFin ? String(periodeDebut) : `${periodeDebut}–${periodeFin}`}
              </Text>
            </View>

            <View style={styles.separator} />

            {/* Phénologie annuelle (AC6 — avant groupes) */}
            <View>
              <Text style={styles.sectionTitle}>Phénologie mensuelle</Text>
              {phenoEmpty ? (
                <Text style={styles.noDataText}>Données phénologiques non disponibles</Text>
              ) : (
                <PhenoBarsSVG data={phenoMensuelle} height={40} />
              )}
            </View>

            <View style={styles.separator} />

            {/* Groupes taxonomiques */}
            <View>
              <Text style={styles.sectionTitle}>
                Groupes taxonomiques{topGroupes.length > 0 ? ` (top ${Math.min(topGroupes.length, 6)})` : ''}
              </Text>
              {topGroupes.length === 0 ? (
                <Text style={styles.noDataText}>Aucune donnée disponible</Text>
              ) : (
                <GroupesBarsSVG data={topGroupes} maxItems={6} barHeight={7} showEspeces />
              )}
            </View>

            {/* Statuts Liste rouge (conditionnel — AC6) */}
            {hasLR && statutsLR && (
              <>
                <View style={styles.separator} />
                <View>
                  <Text style={styles.sectionTitle}>Espèces sur liste rouge</Text>
                  {statutsLR.filter((lr) => lr.nbEspeces > 0).slice(0, 6).map((lr) => (
                    <View key={lr.categorie} style={styles.lrRow}>
                      <View style={styles.lrBadge}>
                        <Text style={styles.lrBadgeText}>{lr.categorie}</Text>
                      </View>
                      <Text style={styles.lrLabel}>
                        {lr.nbEspeces} espèce{lr.nbEspeces > 1 ? 's' : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              </>
            )}

          </View>
        </View>
        </View>

        {/* Footer fixe */}
        <View style={sharedPdfStyles.footerFixed} fixed>
          <ExportFooterPDFLight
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
