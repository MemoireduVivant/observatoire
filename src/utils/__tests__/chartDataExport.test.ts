// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-16, AC7 (Q16-1 tranchée en (a) le 2026-10-02) : l'export CSV d'un graphique
 * écrit la SOURCE DES OBSERVATIONS (`seo.data_provider`) dans sa ligne de métadonnées, comme les
 * autres exports. Avant : un paramètre `citationAuthor` que l'unique appelant ne passait jamais,
 * donc « Source: Observatoire naturaliste » quoi que règle le tenant.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildChartCSVBlob, exportChartToCSV, texteCellule, type ChartTableData } from '../chartDataExport'

const DONNEES: ChartTableData = { headers: ['Mois', 'Observations'], rows: [['Janvier', 12]] }

/** La ligne de métadonnées, sans le BOM (`FileReader` : le `Blob` de jsdom n'a pas `.text()`). */
async function ligneMeta(blob: Blob): Promise<string> {
  const texte = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
  return texte.replace(/^\uFEFF/, '').split('\n')[0]
}

describe('buildChartCSVBlob : la source des observations (AC7)', () => {
  it('écrit « Source : <source des observations> » en tête de la ligne de métadonnées', async () => {
    const blob = buildChartCSVBlob(DONNEES, 'Phénologie', 'Amiens', 'SINP régional')
    expect(await ligneMeta(blob)).toMatch(/^Source : SINP régional,Territoire: Amiens,/)
  })

  it('sans source stockée : le défaut du produit, « GeoNature », comme les autres exports', async () => {
    for (const absente of [undefined, '']) {
      const blob = buildChartCSVBlob(DONNEES, 'Phénologie', 'Amiens', absente)
      expect(await ligneMeta(blob)).toMatch(/^Source : GeoNature,/)
    }
  })

  it('les filtres restent le dernier champ de la ligne', async () => {
    const blob = buildChartCSVBlob(DONNEES, 'Phénologie', 'Amiens', 'SINP régional', 'Mois : mai')
    expect(await ligneMeta(blob)).toMatch(/,Filtres: Mois : mai$/)
  })
})

describe('exportChartToCSV : lit la source du tenant (AC7)', () => {
  let fetch0: typeof globalThis.fetch
  let blobs: Blob[]

  beforeEach(() => {
    vi.resetModules()
    blobs = []
    fetch0 = globalThis.fetch
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ siteTitle: 'Observatoire', dataProvider: 'Source du tenant' }),
    })) as unknown as typeof globalThis.fetch
    URL.createObjectURL = vi.fn((b: Blob) => {
      blobs.push(b)
      return 'blob:x'
    }) as unknown as typeof URL.createObjectURL
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    globalThis.fetch = fetch0
  })

  it('le fichier téléchargé porte la source servie par `/api/site-info`', async () => {
    const { exportChartToCSV: exporter } = await import('../chartDataExport')
    await exporter(DONNEES, 'Phénologie', 'Amiens')
    expect(blobs).toHaveLength(1)
    expect(await ligneMeta(blobs[0])).toMatch(/^Source : Source du tenant,/)
  })

  it('`nomFichier` nomme le fichier, `nomZone` la ligne « Territoire » (backlog-noms-fr-4, AC5)', async () => {
    const liens: HTMLAnchorElement[] = []
    const creer = document.createElement.bind(document)
    const espion = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = creer(tag)
      if (tag === 'a') liens.push(el as HTMLAnchorElement)
      return el
    }) as typeof document.createElement)
    const { exportChartToCSV: exporter } = await import('../chartDataExport')
    await exporter(DONNEES, 'Phénologie', 'Oiseaux', undefined, 'Aves')
    espion.mockRestore()
    expect(await ligneMeta(blobs[0])).toContain('Territoire: Oiseaux')
    expect(liens[0].download).toMatch(/^Phenologie-Aves-\d{4}-\d{2}-\d{2}\.csv$/)
  })

  it('site-info injoignable : le défaut du produit, et le téléchargement a lieu', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error('réseau')
    }) as unknown as typeof globalThis.fetch
    const { exportChartToCSV: exporter } = await import('../chartDataExport')
    await exporter(DONNEES, 'Phénologie', 'Amiens')
    expect(await ligneMeta(blobs[0])).toMatch(/^Source : GeoNature,/)
  })
})

// Import statique gardé pour le typage de la signature publique.
void exportChartToCSV

describe('texteCellule : une année ou un numéro de mois n’a pas de séparateur (story backlog-vue-tableau-5)', () => {
  const fmt = (n: number) => n.toLocaleString('fr-FR')
  it('colonne repère : le nombre tel quel', () => {
    expect(texteCellule(2024, 'Année', fmt)).toBe('2024')
    expect(texteCellule(4, 'N° du mois', fmt)).toBe('4')
  })
  it('colonne de mesure : le format du site', () => {
    expect(texteCellule(12345, "Nb d'observations", fmt)).toBe(fmt(12345))
  })
  it('texte : inchangé', () => {
    expect(texteCellule('Avril', 'Mois', fmt)).toBe('Avril')
  })
})
