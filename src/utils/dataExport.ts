// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { SpeciesData } from './dataJoiner'
import type { FilterState } from '../types'
import { formatDateDDMMYYYY, normalizeFilename } from './formatters'
import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'
import { COLONNE_GRAIN_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'
import { grainDiffusionExport } from '@/lib/sensibilite/dilution'
import { nomFrancaisOuNull } from '@/lib/nomsFr/nomAffichableTaxon'

export type ExportFilters = Partial<FilterState>

const MOIS_NOMS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

function sanitizeString(str: string): string {
  return str
    .toLowerCase()
    .replace(/[éèêë]/g, 'e')
    .replace(/[àâä]/g, 'a')
    .replace(/[îï]/g, 'i')
    .replace(/[ôö]/g, 'o')
    .replace(/[ùûü]/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '')
}

function sanitizeOne(value: string | number): string {
  return sanitizeString(String(value))
}

/**
 * Construit un suffixe de nom de fichier à partir des filtres actifs.
 * Port de la logique de l'ancien csvExport.ts#filterParts — déterministe,
 * sans dépendance au store, testable par snapshot.
 */
export function buildFilterSuffix(filters: ExportFilters | null | undefined): string {
  if (!filters) return ''
  const parts: string[] = []

  if (filters.selectedRegne) {
    parts.push(`regne:${sanitizeOne(filters.selectedRegne)}`)
  }

  if (filters.anneeDebut || filters.anneeFin) {
    if (filters.anneeDebut && filters.anneeFin) {
      if (filters.anneeDebut === filters.anneeFin) {
        parts.push(`annee:${filters.anneeDebut}`)
      } else {
        parts.push(`annees:${filters.anneeDebut}-${filters.anneeFin}`)
      }
    } else if (filters.anneeDebut) {
      parts.push(`apartirde:${filters.anneeDebut}`)
    } else if (filters.anneeFin) {
      parts.push(`jusqua:${filters.anneeFin}`)
    }
  }

  const taxonomic: string[] = []
  const pushTaxo = (v: string | string[] | null | undefined) => {
    if (v == null) return
    if (Array.isArray(v)) v.forEach((x) => taxonomic.push(sanitizeOne(x)))
    else taxonomic.push(sanitizeOne(v))
  }
  pushTaxo(filters.selectedGroupe as string | null | undefined)
  pushTaxo(filters.selectedGroup2 as string | null | undefined)
  pushTaxo(filters.selectedOrdre as string | null | undefined)
  pushTaxo(filters.selectedFamille as string | null | undefined)
  if (taxonomic.length > 0) {
    parts.push(`groupe_${taxonomic.join('_')}`)
  }

  if (filters.selectedMois != null) {
    const toMoisName = (m: number | string) => {
      const idx = typeof m === 'number' ? m - 1 : 0
      return MOIS_NOMS[idx] ?? MOIS_NOMS[0]
    }
    if (Array.isArray(filters.selectedMois)) {
      parts.push(`mois:${filters.selectedMois.map(toMoisName).join('-')}`)
    } else {
      parts.push(`mois:${toMoisName(filters.selectedMois)}`)
    }
  }

  if (filters.selectedRedListCategory != null) {
    const v = filters.selectedRedListCategory
    const joined = Array.isArray(v) ? v.map(sanitizeOne).join('-') : sanitizeOne(v)
    parts.push(`liste-rouge:${joined}`)
  }

  if (filters.selectedStatutReglementaire != null) {
    const v = filters.selectedStatutReglementaire
    const joined = Array.isArray(v) ? v.map(sanitizeOne).join('-') : sanitizeOne(v)
    parts.push(`statut-reglementaire:${joined}`)
  }

  return parts.join('_')
}

function buildMetadataLine(
  nomZone: string,
  typeZone: string,
  periodeDebut: number,
  periodeFin: number,
  dataProvider: string = GENERIC_DATA_PROVIDER
): string {
  const dateStr = formatDateDDMMYYYY(new Date())
  return `Source: ${dataProvider} | Territoire: ${nomZone} (${typeZone}) | Période: ${periodeDebut}-${periodeFin} | Exporté le ${dateStr}`
}

function buildSafeFilename(nomZone: string, ext: string, filterSuffix?: string): string {
  const safeName = normalizeFilename(nomZone) || 'territoire'
  const dateStr = formatDateDDMMYYYY(new Date())
  const middle = filterSuffix ? `_${filterSuffix}` : ''
  return `donnees-${safeName}${middle}-${dateStr}.${ext}`
}

function triggerDownload(blob: Blob, filename: string): void {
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

const CSV_HEADERS = [
  'cd_ref',
  'nom_valide',
  'nom_complet',
  'nom_vern',
  'group2_inpn',
  'famille',
  'classe',
  'ordre',
  // Story backlog-sensibilite-7 (AC8) : `precis`, le grain cité par l'étiquette, ou `mixte` ;
  // jamais vide (critère négatif 2). Calculé sur les lignes de l'espèce (`grainDiffusionExport`).
  COLONNE_GRAIN_DIFFUSION,
]

/**
 * Le nom français de l'espèce, en DERNIÈRE colonne, après les mois (série `backlog-noms-fr`, D-N12,
 * story 4, D4-2) : `nomFrancaisOuNull` (la surcharge éditoriale de `noms-fr.tsv`, sinon le premier
 * nom TaxRef), vide sans nom. Il s'AJOUTE : `nom_valide`, `nom_vern` (la liste TaxRef, brute) et les
 * rangs latins restent à leur place, sous leur nom, avec leur contenu (AC5). Les années et les mois
 * varient d'un export à l'autre : la dernière place est la seule qui ne décale aucune colonne.
 */
const COLONNE_NOM_FRANCAIS = 'nom_francais'

/** Le nom français d'une ligne d'espèce, `''` sans nom (jamais le latin recopié, D-N1). */
function nomFrancaisLigne(sp: SpeciesData): string {
  return nomFrancaisOuNull({ latin: sp.nomValide, nomVern: sp.nomVern, cdRef: sp.cdRef }) ?? ''
}

/**
 * Échappement CSV RFC-4180 minimal — exporté (story 14-8) pour que le builder fiche
 * `ficheRepartitionCsv.ts` réutilise la primitive au lieu de la dupliquer. `buildCSVBlob`/
 * `exportToCSV`/`buildXLSXBlob` (pivot territoire) restent inchangés et non partagés.
 */
export function escapeCsvValue(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Construit un Blob CSV sans déclencher de téléchargement.
 */
export function buildCSVBlob(
  speciesData: Map<string, SpeciesData>,
  nomZone: string,
  typeZone: string,
  periodeDebut: number,
  periodeFin: number,
  dataProvider: string = GENERIC_DATA_PROVIDER
): Blob {
  const species = Array.from(speciesData.values())

  const yearSet = new Set<number>()
  species.forEach((sp) => sp.observations.forEach((obs) => yearSet.add(obs['An Obs'])))
  const years = Array.from(yearSet).sort((a, b) => a - b)

  const headers = [...CSV_HEADERS, 'total', ...years.map(String), ...MOIS_NOMS, COLONNE_NOM_FRANCAIS]

  const rows: string[] = [
    escapeCsvValue(buildMetadataLine(nomZone, typeZone, periodeDebut, periodeFin, dataProvider)),
    headers.join(','),
  ]

  species.forEach((sp) => {
    const obsByYear = new Map<number, number>()
    const obsByMonth = new Map<number, number>()
    sp.observations.forEach((obs) => {
      obsByYear.set(obs['An Obs'], (obsByYear.get(obs['An Obs']) ?? 0) + obs['Nb Obs'])
      if (obs['Mois Obs'] != null) {
        obsByMonth.set(obs['Mois Obs'], (obsByMonth.get(obs['Mois Obs']) ?? 0) + obs['Nb Obs'])
      }
    })
    const total = years.reduce((sum, y) => sum + (obsByYear.get(y) ?? 0), 0)

    const baseValues = [
      escapeCsvValue(sp.cdRef),
      escapeCsvValue(sp.nomValide),
      escapeCsvValue(sp.nomComplet),
      escapeCsvValue(sp.nomVern),
      escapeCsvValue(sp.group2),
      escapeCsvValue(sp.famille),
      escapeCsvValue(sp.classe),
      escapeCsvValue(sp.ordre),
      escapeCsvValue(grainDiffusionExport(sp.observations)),
    ]
    const yearValues = years.map((y) => escapeCsvValue(obsByYear.get(y) ?? 0))
    const monthValues = Array.from({ length: 12 }, (_, i) => escapeCsvValue(obsByMonth.get(i + 1) ?? 0))
    rows.push([...baseValues, escapeCsvValue(total), ...yearValues, ...monthValues, escapeCsvValue(nomFrancaisLigne(sp))].join(','))
  })

  const csvContent = rows.join('\n')
  return new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
}

/**
 * Exporte les données espèces au format CSV et déclenche le téléchargement.
 */
export function exportToCSV(
  speciesData: Map<string, SpeciesData>,
  nomZone: string,
  typeZone: string,
  periodeDebut: number,
  periodeFin: number,
  filters?: ExportFilters,
  dataProvider: string = GENERIC_DATA_PROVIDER
): void {
  const blob = buildCSVBlob(speciesData, nomZone, typeZone, periodeDebut, periodeFin, dataProvider)
  triggerDownload(blob, buildSafeFilename(nomZone, 'csv', buildFilterSuffix(filters)))
}

/**
 * Construit un Blob XLSX sans déclencher de téléchargement.
 * Utilise exceljs (lazy import pour ne pas gonfler le bundle initial).
 */
export async function buildXLSXBlob(
  speciesData: Map<string, SpeciesData>,
  nomZone: string,
  typeZone: string,
  periodeDebut: number,
  periodeFin: number,
  dataProvider: string = GENERIC_DATA_PROVIDER
): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs')

  const species = Array.from(speciesData.values())

  const yearSet = new Set<number>()
  species.forEach((sp) => sp.observations.forEach((obs) => yearSet.add(obs['An Obs'])))
  const years = Array.from(yearSet).sort((a, b) => a - b)

  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Données')

  sheet.addRow([buildMetadataLine(nomZone, typeZone, periodeDebut, periodeFin, dataProvider)])

  const headers = [...CSV_HEADERS, 'total', ...years.map(String), ...MOIS_NOMS, COLONNE_NOM_FRANCAIS]
  sheet.addRow(headers)

  species.forEach((sp) => {
    const obsByYear = new Map<number, number>()
    const obsByMonth = new Map<number, number>()
    sp.observations.forEach((obs) => {
      obsByYear.set(obs['An Obs'], (obsByYear.get(obs['An Obs']) ?? 0) + obs['Nb Obs'])
      if (obs['Mois Obs'] != null) {
        obsByMonth.set(obs['Mois Obs'], (obsByMonth.get(obs['Mois Obs']) ?? 0) + obs['Nb Obs'])
      }
    })
    const total = years.reduce((sum, y) => sum + (obsByYear.get(y) ?? 0), 0)

    sheet.addRow([
      sp.cdRef,
      sp.nomValide,
      sp.nomComplet,
      sp.nomVern,
      sp.group2,
      sp.famille,
      sp.classe,
      sp.ordre,
      grainDiffusionExport(sp.observations),
      total,
      ...years.map((y) => obsByYear.get(y) ?? 0),
      ...Array.from({ length: 12 }, (_, i) => obsByMonth.get(i + 1) ?? 0),
      nomFrancaisLigne(sp),
    ])
  })

  const buffer = await workbook.xlsx.writeBuffer()
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

/**
 * Exporte les données espèces au format XLSX et déclenche le téléchargement.
 * Utilise exceljs (lazy import pour ne pas gonfler le bundle initial).
 */
export async function exportToXLSX(
  speciesData: Map<string, SpeciesData>,
  nomZone: string,
  typeZone: string,
  periodeDebut: number,
  periodeFin: number,
  filters?: ExportFilters,
  dataProvider: string = GENERIC_DATA_PROVIDER
): Promise<void> {
  const blob = await buildXLSXBlob(speciesData, nomZone, typeZone, periodeDebut, periodeFin, dataProvider)
  triggerDownload(blob, buildSafeFilename(nomZone, 'xlsx', buildFilterSuffix(filters)))
}
