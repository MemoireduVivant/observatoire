// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SpeciesData } from '../dataJoiner'
import type { SyntheseInsee } from '@/types/index'

// Mock JSZip
const mockFile = vi.fn()
const mockFolder = vi.fn()
const mockGenerateAsync = vi.fn().mockResolvedValue(new Blob(['fake-zip-content'], { type: 'application/zip' }))
const mockLoadAsync = vi.fn()

const mockJSZipInstance = {
  file: mockFile,
  folder: vi.fn().mockReturnValue({ file: mockFile }),
  generateAsync: mockGenerateAsync,
}

// `function`, pas une fléchée : le code fait `new JSZip()`, et depuis vitest 4 une simulation
// appelée avec `new` refuse une fléchée (« is not a constructor », guide de migration de vitest 4).
// Une `function` qui rend un objet : `new` rend cet objet.
vi.mock('jszip', () => ({
  default: vi.fn(function () { return mockJSZipInstance }),
}))

// Mock generatePDFBlob
vi.mock('@/components/export/PDFDocument', () => ({
  generatePDFBlob: vi.fn().mockResolvedValue(new Blob(['fake-pdf'], { type: 'application/pdf' })),
}))

// Mock buildCSVBlob and buildXLSXBlob
vi.mock('../dataExport', () => ({
  buildCSVBlob: vi.fn().mockReturnValue(new Blob(['csv-content'], { type: 'text/csv;charset=utf-8;' })),
  buildXLSXBlob: vi.fn().mockResolvedValue(
    new Blob(['xlsx-content'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  ),
}))

// Mock generateTerritoireShareLink
vi.mock('../urlUtils', () => ({
  generateTerritoireShareLink: vi.fn(() => 'https://observatoire.example/territoire/com/80021'),
}))

// Story 14-1b — mock UNIQUEMENT loadTerritoireGpkg (I/O serveur) ; on garde
// describeGpkgError RÉEL pour prouver que le message d'erreur du .txt est honnête.
vi.mock('@/lib/data/share', async (importActual) => {
  const actual = await importActual<typeof import('@/lib/data/share')>()
  return { ...actual, loadTerritoireGpkg: vi.fn() }
})

import { generateZipBlob } from '../zipExport'
import { loadTerritoireGpkg } from '@/lib/data/share'

const mockLoadGpkg = loadTerritoireGpkg as unknown as ReturnType<typeof vi.fn>

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

function buildObs(year: number, nbObs: number): SyntheseInsee {
  return {
    'Insee (Synthese!Insee)': '80001',
    'An Obs': year,
    'Cd Ref': '12345',
    'Nb Obs': nbObs,
  }
}

function buildSpecies(overrides: Partial<SpeciesData> = {}): SpeciesData {
  return {
    cdRef: '12345',
    nomValide: 'Hirundo rustica',
    nomComplet: 'Hirundo rustica Linnaeus, 1758',
    nomVern: 'Hirondelle rustique',
    groupe: 'Oiseaux',
    group2: 'Oiseaux',
    regne: 'Animalia',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Hirundinidae',
    statuts: [],
    observations: [buildObs(2020, 5), buildObs(2021, 3)],
    ...overrides,
  }
}

function buildPayload(chartImages: Record<string, string> = {}) {
  return {
    nomZone: 'Amiens',
    typeZone: 'com',
    type: 'com',
    code: '80021',
    statsOrder: [] as [],
    filters: {
      selectedGroupe: null, selectedGroup2: null, selectedMois: null,
      selectedRegne: null, selectedOrdre: null,
      selectedFamille: null, selectedAnnee: null, selectedRedListCategory: null,
      selectedStatutReglementaire: null, anneeDebut: null, anneeFin: null,
      activeFilters: [],
    },
    speciesData: new Map([['12345', buildSpecies()]]),
    pdfDoc: React.createElement('div'),
    ficheDoc: React.createElement('div'),
    periodeDebut: 2020,
    periodeFin: 2021,
    chartImages,
  }
}

describe('generateZipBlob', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Reset folder mock to return an object with file()
    mockJSZipInstance.folder = vi.fn().mockReturnValue({ file: mockFile })
    // Défaut nominal : GPKG serveur OK (chaque test qui vise un échec l'override)
    mockLoadGpkg.mockResolvedValue(new Response('gpkg-bytes', { status: 200 }))
  })

  it('retourne un Blob de type application/zip', async () => {
    const blob = await generateZipBlob(buildPayload())
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('application/zip')
  })

  it('le ZIP contient csv, xlsx, pdf-rapport, fiche-synthese et README.txt', async () => {
    await generateZipBlob(buildPayload())

    const filenames = mockFile.mock.calls.map((call: unknown[]) => call[0] as string)
    expect(filenames.some((f) => f.startsWith('pdf-rapport-'))).toBe(true)
    expect(filenames.some((f) => f.startsWith('fiche-synthese-'))).toBe(true)
    expect(filenames.some((f) => f.startsWith('donnees-') && f.endsWith('.csv'))).toBe(true)
    expect(filenames.some((f) => f.startsWith('donnees-') && f.endsWith('.xlsx'))).toBe(true)
    expect(filenames.some((f) => f === 'README.txt')).toBe(true)
  })

  it('le ZIP contient le dossier graphiques/ si chartImages est non vide', async () => {
    const chartImages = { richesse: 'data:image/png;base64,abc123', pheno: 'data:image/png;base64,def456' }
    await generateZipBlob(buildPayload(chartImages))

    expect(mockJSZipInstance.folder).toHaveBeenCalledWith('graphiques')
    // 2 fichiers PNG ajoutés au dossier
    const folderFilesMock = mockJSZipInstance.folder.mock.results[0].value
    const folderFilenames = folderFilesMock.file.mock.calls.map((call: unknown[]) => call[0] as string)
    expect(folderFilenames).toContain('richesse.png')
    expect(folderFilenames).toContain('pheno.png')
  })

  it('le ZIP ne contient pas de dossier graphiques/ si chartImages est vide', async () => {
    await generateZipBlob(buildPayload({}))
    expect(mockJSZipInstance.folder).not.toHaveBeenCalledWith('graphiques')
  })

  it('README.txt contient le nom du territoire', async () => {
    await generateZipBlob(buildPayload())

    const readmeCall = mockFile.mock.calls.find((call: unknown[]) => call[0] === 'README.txt')
    expect(readmeCall).toBeDefined()
    const readmeBlob = readmeCall![1] as Blob
    const text = await readBlobAsText(readmeBlob)
    expect(text).toContain('Amiens')
  })

  it('appelle generateAsync avec type blob', async () => {
    await generateZipBlob(buildPayload())
    expect(mockGenerateAsync).toHaveBeenCalledWith({ type: 'blob' })
  })

  // ─── Story 14-1b — inclusion GPKG best-effort dans le .zip ──────────────────

  const zipFilenames = (): string[] =>
    mockFile.mock.calls.map((call: unknown[]) => call[0] as string)

  const CLIENT_ARTEFACTS = [
    (f: string) => f.startsWith('donnees-') && f.endsWith('.csv'),
    (f: string) => f.startsWith('donnees-') && f.endsWith('.xlsx'),
    (f: string) => f.startsWith('pdf-rapport-') && f.endsWith('.pdf'),
    (f: string) => f.startsWith('fiche-synthese-') && f.endsWith('.pdf'),
    (f: string) => f === 'README.txt',
  ]

  function expectClientArtefactsPresent() {
    const names = zipFilenames()
    for (const matches of CLIENT_ARTEFACTS) {
      expect(names.some(matches)).toBe(true)
    }
  }

  async function erreurTxtBody(): Promise<string> {
    const call = mockFile.mock.calls.find((c: unknown[]) => (c[0] as string).endsWith('.gpkg.ERREUR.txt'))
    expect(call).toBeDefined()
    return readBlobAsText(call![1] as Blob)
  }

  it('cas succès (res.ok) — le ZIP contient une entrée .gpkg, aucune .ERREUR.txt (AC2)', async () => {
    mockLoadGpkg.mockResolvedValueOnce(new Response('gpkg-bytes', { status: 200 }))
    const blob = await generateZipBlob(buildPayload())
    expect(blob).toBeInstanceOf(Blob)

    const names = zipFilenames()
    expect(names.some((f) => f.startsWith('gpkg-') && f.endsWith('.gpkg'))).toBe(true)
    expect(names.some((f) => f.endsWith('.ERREUR.txt'))).toBe(false)
    expectClientArtefactsPresent()
  })

  it('cas succès — README liste le .gpkg comme Couche SIG (AC6)', async () => {
    mockLoadGpkg.mockResolvedValueOnce(new Response('gpkg-bytes', { status: 200 }))
    await generateZipBlob(buildPayload())
    const readmeCall = mockFile.mock.calls.find((c: unknown[]) => c[0] === 'README.txt')
    const text = await readBlobAsText(readmeCall![1] as Blob)
    expect(text).toMatch(/gpkg-.*\.gpkg : Couche SIG/)
    expect(text).not.toMatch(/ERREUR\.txt/)
  })

  it('cas échec réseau (X-Synthetic:1) — .gpkg.ERREUR.txt message réseau, pas de .gpkg binaire (AC3)', async () => {
    mockLoadGpkg.mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'X-Synthetic': '1' } }))
    await generateZipBlob(buildPayload())

    const names = zipFilenames()
    expect(names.some((f) => f.endsWith('.gpkg.ERREUR.txt'))).toBe(true)
    // aucune entrée binaire .gpkg (hors le .txt)
    expect(names.some((f) => f.endsWith('.gpkg'))).toBe(false)
    const body = await erreurTxtBody()
    expect(body).toMatch(/Impossible de joindre le serveur/)
    expect(body).toMatch(/L'export cartographique GPKG n'a pas pu être généré/)
    expectClientArtefactsPresent()
  })

  it('cas échec serveur (!res.ok, {error}) — .gpkg.ERREUR.txt message serveur (500), pas de .gpkg (AC4)', async () => {
    mockLoadGpkg.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Erreur serveur' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      }),
    )
    await generateZipBlob(buildPayload())

    const names = zipFilenames()
    expect(names.some((f) => f.endsWith('.gpkg.ERREUR.txt'))).toBe(true)
    expect(names.some((f) => f.endsWith('.gpkg'))).toBe(false)
    const body = await erreurTxtBody()
    expect(body).toMatch(/Export GPKG indisponible \(500\)/)
    expect(body).toMatch(/Erreur serveur/)
    expectClientArtefactsPresent()
  })

  it('cas throw (preuve AC7) — loadTerritoireGpkg rejette : generateZipBlob résout quand même', async () => {
    mockLoadGpkg.mockRejectedValueOnce(new Error('boom'))
    const blob = await generateZipBlob(buildPayload())
    expect(blob).toBeInstanceOf(Blob)

    const names = zipFilenames()
    expect(names.some((f) => f.endsWith('.gpkg.ERREUR.txt'))).toBe(true)
    expect(names.some((f) => f.endsWith('.gpkg'))).toBe(false)
    const body = await erreurTxtBody()
    expect(body).toMatch(/erreur inattendue/)
    expectClientArtefactsPresent()
  })

  it('cas échec — README liste le .ERREUR.txt, pas la couche SIG (AC6)', async () => {
    mockLoadGpkg.mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'X-Synthetic': '1' } }))
    await generateZipBlob(buildPayload())
    const readmeCall = mockFile.mock.calls.find((c: unknown[]) => c[0] === 'README.txt')
    const text = await readBlobAsText(readmeCall![1] as Blob)
    expect(text).toMatch(/gpkg-.*\.gpkg\.ERREUR\.txt : export cartographique indisponible/)
    expect(text).not.toMatch(/gpkg-.*\.gpkg : Couche SIG/)
  })

  it('non-régression — graphiques/ présent seulement si chartImages non vide, indépendamment du GPKG (AC5)', async () => {
    mockLoadGpkg.mockResolvedValueOnce(new Response(null, { status: 503, headers: { 'X-Synthetic': '1' } }))
    await generateZipBlob(buildPayload({ richesse: 'data:image/png;base64,abc123' }))
    expect(mockJSZipInstance.folder).toHaveBeenCalledWith('graphiques')
    expectClientArtefactsPresent()
  })
})
