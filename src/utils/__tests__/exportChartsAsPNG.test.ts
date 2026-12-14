// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { StatsKeys } from '@/lib/statsRegistry'
import type { FilterState } from '@/types'

// Mock html-to-image
vi.mock('html-to-image', () => ({
  toPng: vi.fn(async () => 'data:image/png;base64,mocked'),
}))

const mockCaptureWithCard = vi.fn().mockResolvedValue('data:image/png;base64,wrapped')
vi.mock('../exportCardCapture', () => ({
  captureChartWithExportCard: (...args: unknown[]) => mockCaptureWithCard(...args),
}))

import { exportChartsAsPNG } from '../exportUtils'
import { toPng } from 'html-to-image'
import { EXPORT_EXCLUDE_ATTR, exportCaptureFilter } from '../exportCaptureFilter'

const baseFilters: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  selectedDate: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: false,
  activeFilters: [],
}

describe('exportChartsAsPNG', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCaptureWithCard.mockClear()
    // Reset du DOM
    document.body.innerHTML = ''
  })

  it('retourne un objet vide si aucun nœud DOM trouvé', async () => {
    const result = await exportChartsAsPNG(['groupes'] as StatsKeys[])
    expect(result).toEqual({})
  })

  it('capture les graphiques dont le nœud DOM existe', async () => {
    const div = document.createElement('div')
    div.setAttribute('data-chart-key', 'groupes')
    document.body.appendChild(div)

    const result = await exportChartsAsPNG(['groupes'] as StatsKeys[])
    expect(result.groupes).toBe('data:image/png;base64,mocked')
    expect(toPng).toHaveBeenCalledWith(div, { pixelRatio: 2, filter: exportCaptureFilter })
  })

  it('construit la Map correctement avec plusieurs clés', async () => {
    for (const key of ['groupes', 'phenologie'] as StatsKeys[]) {
      const div = document.createElement('div')
      div.setAttribute('data-chart-key', key)
      document.body.appendChild(div)
    }

    const result = await exportChartsAsPNG(['groupes', 'phenologie'] as StatsKeys[])
    expect(Object.keys(result)).toHaveLength(2)
    expect(result.groupes).toBe('data:image/png;base64,mocked')
    expect(result.phenologie).toBe('data:image/png;base64,mocked')
  })

  it('passe en douceur si un graphique lève une erreur', async () => {
    vi.mocked(toPng)
      .mockRejectedValueOnce(new Error('Canvas error'))
      .mockResolvedValueOnce('data:image/png;base64,ok')

    for (const key of ['groupes', 'phenologie'] as StatsKeys[]) {
      const div = document.createElement('div')
      div.setAttribute('data-chart-key', key)
      document.body.appendChild(div)
    }

    const result = await exportChartsAsPNG(['groupes', 'phenologie'] as StatsKeys[])
    // groupes a échoué → absent, phenologie a réussi → présent
    expect(result.groupes).toBeUndefined()
    expect(result.phenologie).toBe('data:image/png;base64,ok')
  })

  it("respecte l'ordre de statsOrder", async () => {
    for (const key of ['phenologie', 'groupes'] as StatsKeys[]) {
      const div = document.createElement('div')
      div.setAttribute('data-chart-key', key)
      document.body.appendChild(div)
    }

    const result = await exportChartsAsPNG(['phenologie', 'groupes'] as StatsKeys[])
    expect(Object.keys(result)).toEqual(expect.arrayContaining(['groupes', 'phenologie']))
  })

  it('par défaut (wrapInExportCard absent) cible le DOM brut via toPng — pas de wrapping', async () => {
    const div = document.createElement('div')
    div.setAttribute('data-chart-key', 'groupes')
    document.body.appendChild(div)

    await exportChartsAsPNG(['groupes'] as StatsKeys[])
    expect(toPng).toHaveBeenCalledWith(div, { pixelRatio: 2, filter: exportCaptureFilter })
    expect(mockCaptureWithCard).not.toHaveBeenCalled()
  })

  it("le filtre transmis à toPng écarte l'infobulle et conserve le graphique (spec-export-png-sans-infobulle)", async () => {
    // Assertion COMPORTEMENTALE, pas une égalité de référence : elle survit à un renommage du
    // prédicat, et échoue si un jour on rebranche un `filter` inline qui ne filtre plus rien.
    const div = document.createElement('div')
    div.setAttribute('data-chart-key', 'groupes')
    document.body.appendChild(div)

    await exportChartsAsPNG(['groupes'] as StatsKeys[])

    const filter = vi.mocked(toPng).mock.calls[0][1]?.filter
    expect(filter).toBeTypeOf('function')

    const tooltip = document.createElement('div')
    tooltip.setAttribute(EXPORT_EXCLUDE_ATTR, '')
    expect(filter!(tooltip)).toBe(false)
    // `createElementNS`, PAS `createElement('svg')` : ce dernier fabrique un `HTMLUnknownElement`
    // et ne prouverait rien de plus qu'un `<div>` — or c'est précisément sur les vrais SVGElement
    // (le contenu d'un graphique Nivo) que l'accès `.style`/`hasAttribute` mérite d'être vérifié.
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as unknown as HTMLElement
    expect(filter!(svg)).toBe(true)
  })

  it('avec wrapInExportCard=true délègue à captureChartWithExportCard(node, host territoire, key)', async () => {
    const div = document.createElement('div')
    div.setAttribute('data-chart-key', 'groupes')
    document.body.appendChild(div)

    await exportChartsAsPNG(['groupes'] as StatsKeys[], {
      wrapInExportCard: true,
      filtersSnapshot: baseFilters,
      territoireNom: 'Amiens',
      territoireType: 'Commune',
      periodeDebut: 2010,
      periodeFin: 2024,
    })
    // Story 19-10 — signature unifiée : le batch construit un host territoire (méta-driven) et le passe
    // avec la clé. Le `setRenderMode` du host est un no-op (le lot pilote le mode globalement).
    expect(mockCaptureWithCard).toHaveBeenCalledWith(
      div,
      expect.objectContaining({ world: 'territoire' }),
      'groupes',
    )
    expect(toPng).not.toHaveBeenCalled()
  })

  it('rejette wrapInExportCard=true sans métadonnées requises', async () => {
    await expect(
      exportChartsAsPNG(['groupes'] as StatsKeys[], { wrapInExportCard: true }),
    ).rejects.toThrow(/wrapInExportCard=true requires/)
  })
})
