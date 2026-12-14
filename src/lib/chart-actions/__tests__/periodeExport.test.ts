// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-export-png-1-filtres-et-periode` (AC4, D3/D4) : la ligne « Période » d'un PNG dit
 * les années que le graphique peut montrer, pas l'étendue des données complètes.
 *
 * Captures du 2026-10-12 : « 1817 — 2026 » sous un graphique filtré 2000 à 2020.
 */
import { describe, it, expect } from 'vitest'
import {
  periodeExport,
  formatPeriode,
  periodeExportTerritoire,
  periodeExportFiche,
} from '../periodeExport'

const base = {
  donneesMin: 1817,
  donneesMax: 2026,
  borneMin: null,
  borneMax: null,
  anneesChoisies: [] as number[],
  exclureAnneeEnCours: false,
  anneeCourante: 2026,
}

const texte = (e: Partial<typeof base>) => {
  const { debut, fin } = periodeExport({ ...base, ...e })
  return formatPeriode(debut, fin)
}

describe('periodeExport (D3)', () => {
  it('aucun filtre : l’étendue des données', () => {
    expect(texte({})).toBe('1817–2026')
  })

  it('données 1817–2026 et filtre 2000–2020 → 2000–2020', () => {
    expect(texte({ borneMin: 2000, borneMax: 2020 })).toBe('2000–2020')
  })

  it('borne min seule : de la borne à la fin des données', () => {
    expect(texte({ borneMin: 2000 })).toBe('2000–2026')
  })

  it('borne max seule : du début des données à la borne', () => {
    expect(texte({ borneMax: 1900 })).toBe('1817–1900')
  })

  it('une borne plus large que les données ne l’étend pas', () => {
    expect(texte({ borneMin: 1700, borneMax: 2100 })).toBe('1817–2026')
  })

  it('set {2012, 2015} : du plus petit au plus grand', () => {
    expect(texte({ anneesChoisies: [2015, 2012] })).toBe('2012–2015')
  })

  it('set et bornes se combinent (filtres orthogonaux) : seules les années du set dans la plage', () => {
    expect(texte({ borneMin: 2014, borneMax: 2020, anneesChoisies: [2012, 2015, 2018] })).toBe('2015–2018')
  })

  it('année courante exclue : la fin recule d’un an', () => {
    expect(texte({ exclureAnneeEnCours: true })).toBe('1817–2025')
  })

  it('année courante exclue sans effet quand la fin est déjà antérieure', () => {
    expect(texte({ exclureAnneeEnCours: true, borneMax: 2020 })).toBe('1817–2020')
  })

  it('filtre 2030–2040 hors données → 2030–2040 (ce qui a été demandé)', () => {
    expect(texte({ borneMin: 2030, borneMax: 2040 })).toBe('2030–2040')
  })

  it('borne min seule hors données → la seule borne demandée', () => {
    expect(texte({ borneMin: 2030 })).toBe('2030')
  })

  it('set entièrement hors de la plage → le set demandé', () => {
    expect(texte({ borneMin: 2014, borneMax: 2016, anneesChoisies: [2001, 2002] })).toBe('2014–2016')
  })

  it('début = fin → une seule année', () => {
    expect(texte({ borneMin: 2020, borneMax: 2020 })).toBe('2020')
  })
})

describe('formatPeriode (D4)', () => {
  it('tiret demi-cadratin sans espace, jamais le cadratin espacé', () => {
    expect(formatPeriode(2000, 2020)).toBe('2000–2020')
    expect(formatPeriode(2000, 2020)).not.toContain(' — ')
  })

  it('une seule année si début = fin', () => {
    expect(formatPeriode(2020, 2020)).toBe('2020')
  })
})

describe('adaptateurs', () => {
  it('territoire : anneeDebut, anneeFin, selectedAnnee, excludeIncompleteYear', () => {
    expect(
      periodeExportTerritoire(
        { periodeDebut: 1817, periodeFin: 2026 },
        { anneeDebut: 2000, anneeFin: 2020, selectedAnnee: null, excludeIncompleteYear: true },
        2026,
      ),
    ).toEqual({ periodeDebut: 2000, periodeFin: 2020 })
    expect(
      periodeExportTerritoire(
        { periodeDebut: 1817, periodeFin: 2026 },
        { anneeDebut: null, anneeFin: null, selectedAnnee: 2015, excludeIncompleteYear: false },
        2026,
      ),
    ).toEqual({ periodeDebut: 2015, periodeFin: 2015 })
    expect(
      periodeExportTerritoire(
        { periodeDebut: 1817, periodeFin: 2026 },
        { anneeDebut: null, anneeFin: null, selectedAnnee: [2012, 2015], excludeIncompleteYear: true },
        2026,
      ),
    ).toEqual({ periodeDebut: 2012, periodeFin: 2015 })
    expect(
      periodeExportTerritoire(
        { periodeDebut: 1817, periodeFin: 2026 },
        { anneeDebut: null, anneeFin: null, selectedAnnee: null, excludeIncompleteYear: true },
        2026,
      ),
    ).toEqual({ periodeDebut: 1817, periodeFin: 2025 })
  })

  it('territoire : selectedDate (jour ISO) restreint la période à son année', () => {
    expect(
      periodeExportTerritoire(
        { periodeDebut: 1990, periodeFin: 2026 },
        { anneeDebut: null, anneeFin: null, selectedAnnee: null, selectedDate: '2019-06-12', excludeIncompleteYear: false },
        2026,
      ),
    ).toEqual({ periodeDebut: 2019, periodeFin: 2019 })
    expect(
      periodeExportTerritoire(
        { periodeDebut: 1990, periodeFin: 2026 },
        { anneeDebut: null, anneeFin: null, selectedAnnee: [2015, 2019], selectedDate: ['2019-06-12', '2021-01-01'], excludeIncompleteYear: false },
        2026,
      ),
    ).toEqual({ periodeDebut: 2019, periodeFin: 2019 })
  })

  it('fiche : annee.min, annee.max, selectedAnnees, excludeIncompleteYear', () => {
    expect(
      periodeExportFiche(
        { periodeDebut: 1869, periodeFin: 2026 },
        { temporal: null, geographic: null, annee: { min: 2000, max: 2020 }, excludeIncompleteYear: true },
        2026,
      ),
    ).toEqual({ periodeDebut: 2000, periodeFin: 2020 })
    expect(
      periodeExportFiche(
        { periodeDebut: 1869, periodeFin: 2026 },
        { temporal: null, geographic: null, annee: { min: null, max: null }, selectedAnnees: [2012, 2015] },
        2026,
      ),
    ).toEqual({ periodeDebut: 2012, periodeFin: 2015 })
    expect(
      periodeExportFiche(
        { periodeDebut: 1869, periodeFin: 2026 },
        { temporal: null, geographic: null },
        2026,
      ),
    ).toEqual({ periodeDebut: 1869, periodeFin: 2026 })
  })
})
