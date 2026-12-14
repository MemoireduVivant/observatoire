// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'
import { formatDateDDMMYYYY, normalizeFilename } from './formatters'
import { resolveDataProvider } from './orgName'

export interface ChartTableData {
  headers: string[]
  rows: (string | number)[][]
  /**
   * Ce que la table dit d'elle-même en plus des filtres (story `backlog-vue-tableau-7`, C7) : un
   * regroupement du graphique qu'elle reproduit, comme le top 10 du Chord. Écrite dans la ligne de
   * contexte de la Vue tableau et dans les métadonnées du CSV.
   */
  note?: string
}

/**
 * Colonnes dont le nombre est un REPÈRE, pas une quantité (story `backlog-vue-tableau-5`) : une
 * année ou un numéro de mois s'affiche tel quel (« 2024 », jamais « 2 024 »). Le nombre reste un
 * nombre dans la table, pour le tri.
 */
const COLONNES_REPERES = new Set(['Année', 'N° du mois'])

/** Texte d'une cellule à l'écran ou au PDF : un nombre passe par `formatNombre`, sauf dans une colonne repère. */
export function texteCellule(cellule: string | number, entete: string | undefined, formatNombre: (n: number) => string): string {
  if (typeof cellule !== 'number') return cellule == null ? '' : String(cellule)
  return entete !== undefined && COLONNES_REPERES.has(entete) ? String(cellule) : formatNombre(cellule)
}

function escapeCsvValue(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value)
  // Guard CSV formula injection (=, +, -, @, \t, \r)
  const needsQuote = str.includes(',') || str.includes('"') || str.includes('\n') || /^[=+\-@\t\r]/.test(str)
  if (needsQuote) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Convertit des donnees tabulaires (headers + rows) en Blob CSV avec metadonnees.
 *
 * Story backlog-admin-16 (AC7, Q16-1 (a)) : la ligne de métadonnées nomme la SOURCE DES
 * OBSERVATIONS (`seo.data_provider`), comme les autres exports, et replie sur le même défaut.
 */
export function buildChartCSVBlob(
  data: ChartTableData,
  chartTitle: string,
  nomZone: string,
  dataProvider?: string,
  filterDesc?: string
): Blob {
  const source = dataProvider?.trim() || GENERIC_DATA_PROVIDER
  const metaParts = [
    escapeCsvValue(`Source : ${source}`),
    escapeCsvValue(`Territoire: ${nomZone}`),
    escapeCsvValue(`Statistique: ${chartTitle}`),
    escapeCsvValue(`Exporté le ${formatDateDDMMYYYY(new Date())}`),
  ]
  if (filterDesc) metaParts.push(escapeCsvValue(`Filtres: ${filterDesc}`))
  if (data.note) metaParts.push(escapeCsvValue(`Note: ${data.note}`))
  const metaLine = metaParts.join(',')
  const headerLine = data.headers.map(escapeCsvValue).join(',')
  const dataLines = data.rows.map(row => row.map(escapeCsvValue).join(','))
  const csvContent = [metaLine, headerLine, ...dataLines].join('\n')
  // BOM UTF-8 pour Excel Windows
  return new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
}

/**
 * Exporte les donnees d'un graphique au format CSV et declenche le telechargement.
 *
 * La source des observations est lue au clic (`/api/site-info`, cache partagé avec le nom de
 * l'observatoire) : les appelants n'ont rien à passer, et ne peuvent donc pas l'oublier.
 *
 * `nomFichier` (série `backlog-noms-fr`, story 4) : le jeton du nom de fichier quand il diffère du
 * nom affiché sur la ligne « Territoire » (une fiche taxon : « Oiseaux » sur la ligne, « Aves » dans
 * le nom du fichier, qui ne change pas, AC5). Absent : `nomZone`, comme avant.
 */
// noms-fr-exempt: écrit la table et le nom que l'appelant lui passe, déjà nommés (projeterTable, nomSujetAffiche).
export async function exportChartToCSV(
  data: ChartTableData,
  chartTitle: string,
  nomZone: string,
  filterDesc?: string,
  nomFichier?: string
): Promise<void> {
  const dataProvider = await resolveDataProvider()
  const blob = buildChartCSVBlob(data, chartTitle, nomZone, dataProvider, filterDesc)
  const safeName = normalizeFilename(chartTitle)
  const safeZone = normalizeFilename(nomFichier ?? nomZone)
  const dateStr = new Date().toISOString().slice(0, 10)
  const filename = `${safeName}-${safeZone}-${dateStr}.csv`

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
