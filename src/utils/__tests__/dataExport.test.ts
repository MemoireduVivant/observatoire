// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { SpeciesData } from '../dataJoiner'
import type { SyntheseInsee } from '@/types/index'

// Mock exceljs (lazy import)
const mockWriteBuffer = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]))
const mockAddRow = vi.fn()
const mockAddWorksheet = vi.fn(() => ({ addRow: mockAddRow }))
// `function`, pas une fléchée : le code fait `new ExcelJS.Workbook()`, et depuis vitest 4 une
// simulation appelée avec `new` refuse une fléchée (« is not a constructor », guide de migration
// de vitest 4). Une `function` qui rend un objet : `new` rend cet objet.
const mockWorkbook = vi.fn(function () {
  return {
    addWorksheet: mockAddWorksheet,
    xlsx: { writeBuffer: mockWriteBuffer },
  }
})

vi.mock('exceljs', () => ({
  default: { Workbook: mockWorkbook },
}))

// Mock URL.createObjectURL / revokeObjectURL
const mockObjectUrl = 'blob:mock'
const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => mockObjectUrl)
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
})

import { exportToCSV, exportToXLSX, buildCSVBlob, buildXLSXBlob, buildFilterSuffix } from '../dataExport'

function buildObs(year: number, nbObs: number, mois?: number): SyntheseInsee {
  return {
    'Insee (Synthese!Insee)': '80001',
    'An Obs': year,
    ...(mois != null ? { 'Mois Obs': mois } : {}),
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

function mockAnchorClick(): { getDownload: () => string } {
  let capturedDownload = ''
  // triggerDownload utilise appendChild/removeChild — les mocker pour éviter erreur jsdom
  vi.spyOn(document.body, 'appendChild').mockImplementation(() => document.body)
  vi.spyOn(document.body, 'removeChild').mockImplementation(() => document.createElement('a'))
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag === 'a') {
      const a = {
        href: '',
        download: '',
        style: { display: '' },
        click: vi.fn(function (this: { download: string }) {
          capturedDownload = this.download
        }),
      } as unknown as HTMLAnchorElement
      return a
    }
    // Appel à l'original via HTMLDocument.prototype pour éviter récursion infinie
    return HTMLDocument.prototype.createElement.call(document, tag)
  })
  return { getDownload: () => capturedDownload }
}

describe('exportToCSV', () => {
  beforeEach(() => vi.clearAllMocks())

  it('déclenche un téléchargement CSV', () => {
    const { getDownload } = mockAnchorClick()
    const data = new Map([['12345', buildSpecies()]])
    exportToCSV(data, 'Amiens', 'com', 2020, 2021)
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(getDownload()).toMatch(/donnees-.*\.csv$/)
  })

  it('le nom du fichier contient le nom du territoire', () => {
    const { getDownload } = mockAnchorClick()
    const data = new Map([['12345', buildSpecies()]])
    exportToCSV(data, 'Amiens', 'com', 2020, 2021)
    expect(getDownload()).toContain('Amiens')
  })
})

describe('exportToCSV — contenu CSV', () => {
  it('génère un CSV avec métadonnées en ligne 1 et en-têtes en ligne 2', () => {
    let capturedContent: string | undefined
    const origBlob = global.Blob

    vi.stubGlobal(
      'Blob',
      class MockBlob {
        constructor(parts: unknown[], options?: unknown) {
          capturedContent = (parts as string[])[0]
          return new origBlob(parts as BlobPart[], options as BlobPropertyBag)
        }
      }
    )

    vi.spyOn(document.body, 'appendChild').mockImplementation(() => document.body)
    vi.spyOn(document.body, 'removeChild').mockImplementation(() => document.createElement('a'))
    vi.spyOn(document, 'createElement').mockReturnValue({
      href: '',
      download: '',
      style: { display: '' },
      click: vi.fn(),
    } as unknown as HTMLAnchorElement)

    const data = new Map([['12345', buildSpecies()]])
    exportToCSV(data, 'Amiens', 'com', 2020, 2021)

    vi.unstubAllGlobals()
    // Restaurer URL mock supprimé par unstubAllGlobals
    URL.createObjectURL = vi.fn(() => mockObjectUrl)
    URL.revokeObjectURL = vi.fn()

    expect(capturedContent).toBeDefined()
    const lines = capturedContent!.split('\n')

    // Ligne 1 — métadonnées
    expect(lines[0]).toContain('Source: GeoNature')
    expect(lines[0]).toContain('Territoire: Amiens')
    expect(lines[0]).toContain('Période: 2020-2021')

    // Ligne 2 — en-têtes
    expect(lines[1]).toContain('cd_ref')
    expect(lines[1]).toContain('nom_valide')
    expect(lines[1]).toContain('group2_inpn')

    // Ligne 3 — données de l'espèce
    expect(lines[2]).toContain('12345')
    expect(lines[2]).toContain('Hirundo rustica')
  })
})

describe('exportToXLSX', () => {
  beforeEach(() => vi.clearAllMocks())

  it('crée un workbook exceljs avec les bonnes données', async () => {
    mockAnchorClick()
    const data = new Map([['12345', buildSpecies()]])
    await exportToXLSX(data, 'Amiens', 'com', 2020, 2021)

    expect(mockWorkbook).toHaveBeenCalled()
    expect(mockAddWorksheet).toHaveBeenCalledWith('Données')

    // Ligne 1 = métadonnées
    const firstCall = mockAddRow.mock.calls[0][0]
    expect(firstCall[0]).toContain('Source: GeoNature')

    // Ligne 2 = en-têtes
    const secondCall = mockAddRow.mock.calls[1][0]
    expect(secondCall).toContain('cd_ref')
    expect(secondCall).toContain('nom_valide')

    // writeBuffer appelé
    expect(mockWriteBuffer).toHaveBeenCalled()
  })

  it('déclenche un téléchargement XLSX', async () => {
    const { getDownload } = mockAnchorClick()
    const data = new Map([['12345', buildSpecies()]])
    await exportToXLSX(data, 'Amiens', 'com', 2020, 2021)
    expect(getDownload()).toMatch(/donnees-.*\.xlsx$/)
  })
})


function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

describe('buildCSVBlob', () => {
  beforeEach(() => vi.clearAllMocks())

  it('retourne un Blob de type text/csv', () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe('text/csv;charset=utf-8;')
  })

  it('le Blob contient la ligne de métadonnées en première ligne', async () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const lines = text.split('\n')
    expect(lines[0]).toContain('Source: GeoNature')
    expect(lines[0]).toContain('Territoire: Amiens')
    expect(lines[0]).toContain('Période: 2020-2021')
  })

  it('utilise le dataProvider fourni dans la ligne de métadonnées (story prep-postepic10-6)', async () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021, 'SINP AuRA')
    const text = await readBlobAsText(blob)
    const lines = text.split('\n')
    expect(lines[0]).toContain('Source: SINP AuRA')
    // Ligne entière : aucune marque écrite en dur ne peut s'ajouter, ni dans la source ni ailleurs.
    expect(lines[0]).toMatch(
      /^Source: SINP AuRA \| Territoire: Amiens \(com\) \| Période: 2020-2021 \| Exporté le \d{2}-\d{2}-\d{4}$/,
    )
  })

  it('le Blob contient les en-têtes en deuxième ligne', async () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const lines = text.split('\n')
    expect(lines[1]).toContain('cd_ref')
    expect(lines[1]).toContain('nom_valide')
    expect(lines[1]).toContain('group2_inpn')
  })
})

describe('buildXLSXBlob', () => {
  beforeEach(() => vi.clearAllMocks())

  it('retourne un Blob de type XLSX', async () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = await buildXLSXBlob(data, 'Amiens', 'com', 2020, 2021)
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
  })

  it('appelle writeBuffer et crée un workbook', async () => {
    const data = new Map([['12345', buildSpecies()]])
    await buildXLSXBlob(data, 'Amiens', 'com', 2020, 2021)
    expect(mockWorkbook).toHaveBeenCalled()
    expect(mockWriteBuffer).toHaveBeenCalled()
  })
})

// ─── Story 5.14 — buildFilterSuffix ─────────────────────────────────────────

describe('buildFilterSuffix (Story 5.14)', () => {
  it('retourne "" si filters est null ou undefined', () => {
    expect(buildFilterSuffix(null)).toBe('')
    expect(buildFilterSuffix(undefined)).toBe('')
  })

  it('retourne "" si aucun filtre actif', () => {
    expect(buildFilterSuffix({})).toBe('')
  })

  it('inclut le règne normalisé', () => {
    expect(buildFilterSuffix({ selectedRegne: 'Animalia' })).toBe('regne:animalia')
  })

  it('inclut une seule année si anneeDebut === anneeFin', () => {
    expect(buildFilterSuffix({ anneeDebut: 2022, anneeFin: 2022 })).toBe('annee:2022')
  })

  it('inclut une plage d\'années si anneeDebut !== anneeFin', () => {
    expect(buildFilterSuffix({ anneeDebut: 2020, anneeFin: 2024 })).toBe('annees:2020-2024')
  })

  it('inclut "apartirde" si seul anneeDebut est défini', () => {
    expect(buildFilterSuffix({ anneeDebut: 2020 })).toBe('apartirde:2020')
  })

  it('inclut "jusqua" si seul anneeFin est défini', () => {
    expect(buildFilterSuffix({ anneeFin: 2023 })).toBe('jusqua:2023')
  })

  it('inclut le groupe taxonomique', () => {
    const result = buildFilterSuffix({ selectedGroupe: 'Oiseaux' })
    expect(result).toBe('groupe_oiseaux')
  })

  it('inclut ordre et famille dans le groupe taxonomique', () => {
    const result = buildFilterSuffix({ selectedOrdre: 'Passeriformes', selectedFamille: 'Hirundinidae' })
    expect(result).toBe('groupe_passeriformes_hirundinidae')
  })

  it('inclut le mois en français (numéro → nom)', () => {
    expect(buildFilterSuffix({ selectedMois: 4 })).toBe('mois:avril')
  })

  it('inclut plusieurs mois joints par tiret', () => {
    expect(buildFilterSuffix({ selectedMois: [1, 3, 6] })).toBe('mois:janvier-mars-juin')
  })

  it('inclut la liste rouge', () => {
    expect(buildFilterSuffix({ selectedRedListCategory: 'EN' })).toBe('liste-rouge:en')
  })

  it('inclut plusieurs statuts liste rouge joints par tiret', () => {
    expect(buildFilterSuffix({ selectedRedListCategory: ['EN', 'VU'] })).toBe('liste-rouge:en-vu')
  })

  it('inclut le statut réglementaire', () => {
    expect(buildFilterSuffix({ selectedStatutReglementaire: 'CITES' })).toBe('statut-reglementaire:cites')
  })

  it('joint plusieurs filtres par underscore dans l\'ordre', () => {
    const result = buildFilterSuffix({
      selectedRegne: 'Animalia',
      anneeDebut: 2020,
      anneeFin: 2024,
      selectedGroupe: 'Oiseaux',
    })
    expect(result).toBe('regne:animalia_annees:2020-2024_groupe_oiseaux')
  })

  it('normalise les accents et caractères spéciaux', () => {
    expect(buildFilterSuffix({ selectedRegne: 'Végétaux' })).toBe('regne:vegetaux')
  })
})

// ─── Story 5.14 — colonne total dans CSV et XLSX ─────────────────────────────

describe('buildCSVBlob — colonne total (Story 5.14)', () => {
  it('inclut la colonne "total" dans les en-têtes', async () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const headers = text.split('\n')[1]
    expect(headers).toContain('total')
    // total est entre ordre et les années (test de présence)
    const cols = headers.split(',')
    const ordreIdx = cols.findIndex((c) => c === 'ordre')
    const totalIdx = cols.findIndex((c) => c === 'total')
    expect(totalIdx).toBeGreaterThan(ordreIdx)
  })

  it('le total est la somme des observations de l\'espèce', async () => {
    // buildSpecies() a observations: [buildObs(2020, 5), buildObs(2021, 3)] → total = 8
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const dataLine = text.split('\n')[2]
    expect(dataLine).toContain(',8,') // total = 5 + 3
  })
})

describe('buildXLSXBlob — colonne total (Story 5.14)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('inclut "total" dans la ligne d\'en-têtes XLSX', async () => {
    const data = new Map([['12345', buildSpecies()]])
    await buildXLSXBlob(data, 'Amiens', 'com', 2020, 2021)
    // mockAddRow.mock.calls[1] = ligne d'en-têtes
    const headerRow = mockAddRow.mock.calls[1][0] as string[]
    expect(headerRow).toContain('total')
    const ordreIdx = headerRow.indexOf('ordre')
    const totalIdx = headerRow.indexOf('total')
    expect(totalIdx).toBeGreaterThan(ordreIdx)
  })

  it('le total est bien calculé pour chaque espèce dans XLSX', async () => {
    const data = new Map([['12345', buildSpecies()]])
    await buildXLSXBlob(data, 'Amiens', 'com', 2020, 2021)
    // mockAddRow.mock.calls[2] = première ligne de données
    const dataRow = mockAddRow.mock.calls[2][0] as unknown[]
    // total doit être 8 (5 + 3)
    expect(dataRow).toContain(8)
  })
})

// ─── Colonnes mois (toutes années confondues) ────────────────────────────────

describe('buildCSVBlob — colonnes mois', () => {
  it('inclut les 12 noms de mois dans les en-têtes après les années', async () => {
    const data = new Map([['12345', buildSpecies()]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const headers = text.split('\n')[1]
    expect(headers).toContain('janvier')
    expect(headers).toContain('décembre')
    // Les mois arrivent après les années
    const cols = headers.split(',')
    const anneesIdx = cols.findIndex((c) => c === '2020')
    const janvierIdx = cols.findIndex((c) => c === 'janvier')
    expect(janvierIdx).toBeGreaterThan(anneesIdx)
  })

  it('agrège les observations par mois toutes années confondues', async () => {
    // nomComplet sans virgule pour éviter le décalage lors du split CSV naïf
    const speciesWithMonths = buildSpecies({
      nomComplet: 'Hirundo rustica L 1758',
      observations: [
        buildObs(2020, 3, 4),  // avril 2020 : 3 obs
        buildObs(2021, 5, 4),  // avril 2021 : 5 obs → total avril = 8
        buildObs(2020, 2, 6),  // juin 2020 : 2 obs
      ],
    })
    const data = new Map([['12345', speciesWithMonths]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const headers = text.split('\n')[1].split(',')
    const dataLine = text.split('\n')[2].split(',')
    const avrilIdx = headers.indexOf('avril')
    const juinIdx = headers.indexOf('juin')
    expect(dataLine[avrilIdx]).toBe('8')
    expect(dataLine[juinIdx]).toBe('2')
  })

  it('affiche 0 pour les mois sans observation', async () => {
    const speciesWithMonths = buildSpecies({
      nomComplet: 'Hirundo rustica L 1758',
      observations: [buildObs(2020, 5, 3)],  // seulement mars
    })
    const data = new Map([['12345', speciesWithMonths]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const headers = text.split('\n')[1].split(',')
    const dataLine = text.split('\n')[2].split(',')
    const janvierIdx = headers.indexOf('janvier')
    expect(dataLine[janvierIdx]).toBe('0')
  })

  it('tolère les observations sans champ Mois Obs (affiche 0 partout)', async () => {
    const speciesNoMois = buildSpecies({ nomComplet: 'Hirundo rustica L 1758' })
    const data = new Map([['12345', speciesNoMois]])
    const blob = buildCSVBlob(data, 'Amiens', 'com', 2020, 2021)
    const text = await readBlobAsText(blob)
    const headers = text.split('\n')[1].split(',')
    const dataLine = text.split('\n')[2].split(',')
    const janvierIdx = headers.indexOf('janvier')
    const decembreIdx = headers.indexOf('décembre')
    expect(dataLine[janvierIdx]).toBe('0')
    expect(dataLine[decembreIdx]).toBe('0')
  })
})

describe('buildXLSXBlob — colonnes mois', () => {
  beforeEach(() => vi.clearAllMocks())

  it('inclut les 12 noms de mois dans la ligne d\'en-têtes XLSX', async () => {
    const data = new Map([['12345', buildSpecies()]])
    await buildXLSXBlob(data, 'Amiens', 'com', 2020, 2021)
    const headerRow = mockAddRow.mock.calls[1][0] as string[]
    expect(headerRow).toContain('janvier')
    expect(headerRow).toContain('décembre')
    // Les mois arrivent après les années
    const anneesIdx = headerRow.indexOf('2020')
    const janvierIdx = headerRow.indexOf('janvier')
    expect(janvierIdx).toBeGreaterThan(anneesIdx)
  })

  it('agrège les observations par mois dans la ligne de données XLSX', async () => {
    const speciesWithMonths = buildSpecies({
      observations: [
        buildObs(2020, 3, 4),  // avril 2020 : 3 obs
        buildObs(2021, 5, 4),  // avril 2021 : 5 obs → total avril = 8
      ],
    })
    const data = new Map([['12345', speciesWithMonths]])
    await buildXLSXBlob(data, 'Amiens', 'com', 2020, 2021)
    const headerRow = mockAddRow.mock.calls[1][0] as string[]
    const dataRow = mockAddRow.mock.calls[2][0] as unknown[]
    const avrilIdx = headerRow.indexOf('avril')
    expect(dataRow[avrilIdx]).toBe(8)
  })
})

// ─── Série backlog-noms-fr, story 4 (D-N12, D4-2, AC2, AC5) : nom_francais en dernière colonne ───

/** Les colonnes d'avant la story, dans leur ordre : aucune ne change de nom ni de place (AC5). */
const COLONNES_AVANT = [
  'cd_ref', 'nom_valide', 'nom_complet', 'nom_vern', 'group2_inpn', 'famille', 'classe', 'ordre',
  'grain_diffusion', 'total', '2020', '2021',
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

/** Citron : la liste TaxRef brute, dont le premier nom est « Citron ». */
const CITRON = buildSpecies({
  cdRef: '54383',
  nomValide: 'Gonepteryx rhamni',
  nomComplet: 'Gonepteryx rhamni (Linnaeus 1758)',
  nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
  groupe: 'Insectes', group2: 'Insectes', classe: 'Insecta', ordre: 'Lepidoptera', famille: 'Pieridae',
  observations: [buildObs(2020, 5), buildObs(2021, 3)],
})

/** Une espèce sans nom vernaculaire. */
const SANS_NOM = buildSpecies({
  cdRef: '999999', nomValide: 'Xus yus', nomComplet: 'Xus yus Auteur 1900', nomVern: '',
  observations: [buildObs(2020, 2)],
})

describe('buildCSVBlob : nom_francais en dernière colonne (backlog-noms-fr-4, AC2)', () => {
  it('les colonnes d’avant restent identiques en nom et en ordre, nom_francais vient après décembre', async () => {
    const text = await readBlobAsText(buildCSVBlob(new Map([['54383', CITRON]]), 'Amiens', 'com', 2020, 2021))
    expect(text.split('\n')[1].split(',')).toEqual([...COLONNES_AVANT, 'nom_francais'])
  })

  it('Citron : nom_francais = « Citron », nom_vern reste la liste brute, nom_valide reste le latin', async () => {
    const text = await readBlobAsText(buildCSVBlob(new Map([['54383', CITRON]]), 'Amiens', 'com', 2020, 2021))
    const ligne = text.split('\n')[2]
    expect(ligne.startsWith('54383,Gonepteryx rhamni,Gonepteryx rhamni (Linnaeus 1758),"Citron (Le), Limon (Le), Piéride du Nerprun (La)",Insectes,Pieridae,Insecta,Lepidoptera,')).toBe(true)
    expect(ligne.endsWith(',Citron')).toBe(true)
  })

  it('espèce sans nom : nom_francais vide, jamais le latin recopié', async () => {
    const text = await readBlobAsText(buildCSVBlob(new Map([['999999', SANS_NOM]]), 'Amiens', 'com', 2020, 2020))
    const [entete, ligne] = text.split('\n').slice(1)
    const cellules = ligne.split(',')
    expect(cellules).toHaveLength(entete.split(',').length)
    expect(cellules[cellules.length - 1]).toBe('')
    expect(cellules.filter((c) => c === 'Xus yus')).toEqual(['Xus yus'])
  })
})

describe('buildXLSXBlob : nom_francais en dernière colonne (backlog-noms-fr-4, AC2)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('en-têtes : celles d’avant, puis nom_francais ; la ligne finit par le nom français', async () => {
    await buildXLSXBlob(new Map([['54383', CITRON], ['999999', SANS_NOM]]), 'Amiens', 'com', 2020, 2021)
    const entete = mockAddRow.mock.calls[1][0] as string[]
    expect(entete).toEqual([...COLONNES_AVANT, 'nom_francais'])
    const citron = mockAddRow.mock.calls[2][0] as unknown[]
    const sansNom = mockAddRow.mock.calls[3][0] as unknown[]
    expect(citron.slice(0, 4)).toEqual(['54383', 'Gonepteryx rhamni', 'Gonepteryx rhamni (Linnaeus 1758)', 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'])
    expect(citron[citron.length - 1]).toBe('Citron')
    expect(sansNom[sansNom.length - 1]).toBe('')
    expect(citron).toHaveLength(entete.length)
  })
})
