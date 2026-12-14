// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import type { DocumentProps } from '@react-pdf/renderer'
import { generatePDFBlob } from '@/components/export/PDFDocument'
import { buildCSVBlob, buildXLSXBlob } from './dataExport'
import { generateTerritoireShareLink } from './urlUtils'
import { formatDateDDMMYYYY, normalizeFilename } from './formatters'
import type { StatsKeys } from '@/lib/statsRegistry'
import type { SpeciesData } from './dataJoiner'
import type { FilterState } from '@/types'
import { GENERIC_DATA_PROVIDER, GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { loadTerritoireGpkg, describeGpkgError } from '@/lib/data/share'

export interface ZipExportPayload {
  nomZone: string
  typeZone: string
  type: string
  code: string
  statsOrder: StatsKeys[]
  filters: FilterState
  speciesData: Map<string, SpeciesData>
  pdfDoc: React.ReactElement<DocumentProps>
  ficheDoc: React.ReactElement<DocumentProps>
  periodeDebut: number
  periodeFin: number
  chartImages: Record<string, string>
  /** Nom de produit du tenant (en-tête README) — fallback neutre `GENERIC_PRODUCT_NAME` (story prep-postepic10-6). */
  productName?: string
  /** Fournisseur de données du tenant (README + métadonnées CSV/XLSX) — fallback neutre `GENERIC_DATA_PROVIDER`. */
  dataProvider?: string
}

function buildZipFilename(prefix: string, nomZone: string, ext: string, dateStr: string): string {
  const safe = normalizeFilename(nomZone)
  return `${prefix}-${safe}-${dateStr}.${ext}`
}

/** Issue de l'acquisition GPKG best-effort (story 14-1b) — pilote la ligne README. */
type GpkgIssue = 'ok' | 'error'

function buildReadmeContent(payload: ZipExportPayload, nomZoneSafe: string, gpkgIssue: GpkgIssue): string {
  const dateStr = formatDateDDMMYYYY(new Date())
  const shareUrl = generateTerritoireShareLink(payload.type, payload.code, payload.filters, payload.statsOrder)
  const hasCharts = Object.keys(payload.chartImages).length > 0
  const productName = payload.productName || GENERIC_PRODUCT_NAME
  const dataProvider = payload.dataProvider || GENERIC_DATA_PROVIDER
  const titre = `Dossier d'export ${productName}`
  const gpkgLine = gpkgIssue === 'ok'
    ? `- gpkg-${nomZoneSafe}.gpkg : Couche SIG (GeoPackage — QGIS, territoire entier)\n`
    : `- gpkg-${nomZoneSafe}.gpkg.ERREUR.txt : export cartographique indisponible (voir le fichier)\n`
  return `${titre}
${'='.repeat(titre.length)}

Territoire : ${payload.nomZone} (${payload.typeZone})
Période couverte : ${payload.periodeDebut} — ${payload.periodeFin}
Date d'export : ${dateStr}
Source : ${dataProvider}
URL : ${shareUrl}

Contenu du dossier :
- pdf-rapport-${nomZoneSafe}.pdf   : Rapport complet avec graphiques
- fiche-synthese-${nomZoneSafe}.pdf : Fiche synthèse A4 institutionnelle
- donnees-${nomZoneSafe}.csv       : Données filtrées (tableur, SIG)
- donnees-${nomZoneSafe}.xlsx      : Données filtrées (Excel)
${gpkgLine}${hasCharts ? '- graphiques/                 : Captures PNG des graphiques visibles\n' : ''}`
}

export async function generateZipBlob(payload: ZipExportPayload): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()

  const safe = normalizeFilename(payload.nomZone)
  const dateStr = new Date().toISOString().slice(0, 10)

  // 1. CSV (synchrone — le plus rapide)
  const csvBlob = buildCSVBlob(
    payload.speciesData,
    payload.nomZone,
    payload.typeZone,
    payload.periodeDebut,
    payload.periodeFin,
    payload.dataProvider
  )
  zip.file(`donnees-${safe}-${dateStr}.csv`, csvBlob)

  // 2. XLSX
  const xlsxBlob = await buildXLSXBlob(
    payload.speciesData,
    payload.nomZone,
    payload.typeZone,
    payload.periodeDebut,
    payload.periodeFin,
    payload.dataProvider
  )
  zip.file(`donnees-${safe}-${dateStr}.xlsx`, xlsxBlob)

  // 3. Charts PNG (si disponibles)
  const chartEntries = Object.entries(payload.chartImages)
  if (chartEntries.length > 0) {
    const graphiquesFolder = zip.folder('graphiques')
    if (graphiquesFolder) {
      for (const [key, dataUrl] of chartEntries) {
        if (!dataUrl.startsWith('data:') || !dataUrl.includes(',')) continue
        const base64 = dataUrl.split(',')[1]
        if (base64) {
          graphiquesFolder.file(`${key}.png`, base64, { base64: true })
        }
      }
    }
  }

  // 4. PDF rapport
  const pdfBlob = await generatePDFBlob(payload.pdfDoc)
  zip.file(buildZipFilename('pdf-rapport', payload.nomZone, 'pdf', dateStr), pdfBlob)

  // 5. Fiche synthèse PDF
  const ficheBlob = await generatePDFBlob(payload.ficheDoc)
  zip.file(buildZipFilename('fiche-synthese', payload.nomZone, 'pdf', dateStr), ficheBlob)

  // 6. GPKG (best-effort). Le GPKG est le SEUL artefact serveur : ne JAMAIS faire échouer
  // le dossier complet si l'export cartographique est indisponible (story 14-1b). En cas
  // d'échec (réseau X-Synthetic OU statut serveur non-2xx OU exception locale), on glisse un
  // fichier texte d'erreur honnête à la place et on continue. Aucune exception ne remonte.
  const gpkgName = buildZipFilename('gpkg', payload.nomZone, 'gpkg', dateStr)
  let gpkgIssue: GpkgIssue = 'error'
  try {
    const res = await loadTerritoireGpkg(payload.type, payload.code)
    if (res.ok) {
      zip.file(gpkgName, await res.arrayBuffer())
      gpkgIssue = 'ok'
    } else {
      const msg = await describeGpkgError(res)
      zip.file(
        `${gpkgName}.ERREUR.txt`,
        new Blob([`L'export cartographique GPKG n'a pas pu être généré.\n\n${msg}\n`], {
          type: 'text/plain;charset=utf-8',
        }),
      )
    }
  } catch {
    // loadTerritoireGpkg transforme déjà les rejets réseau non-Abort en Response 503 X-Synthetic ;
    // ce catch couvre les exceptions résiduelles (arrayBuffer, Blob) — best-effort strict.
    zip.file(
      `${gpkgName}.ERREUR.txt`,
      new Blob([`L'export cartographique GPKG n'a pas pu être généré (erreur inattendue).\n`], {
        type: 'text/plain;charset=utf-8',
      }),
    )
  }

  // 7. README.txt (écrit en dernier pour refléter l'issue GPKG résolue)
  const readmeContent = buildReadmeContent(payload, `${safe}-${dateStr}`, gpkgIssue)
  zip.file('README.txt', new Blob([readmeContent], { type: 'text/plain;charset=utf-8' }))

  return zip.generateAsync({ type: 'blob' })
}
