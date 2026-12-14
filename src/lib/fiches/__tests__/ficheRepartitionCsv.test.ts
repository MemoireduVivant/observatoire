// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { buildFicheRepartitionCsvBlob } from '../ficheRepartitionCsv'
import type { TerritoireBreakdownRow } from '../territoiresQuery'
import type { FicheFilterState } from '../types'

/**
 * Builder CSV agrégé « répartition par territoire » (story 14-8, grain A figé).
 *
 * Vérifie : agrégation UNE ligne par `(type_territoire, code_zone)`, `nb_obs` sommé,
 * `annee_min`/`annee_max`, filtrage via `filterRows` (lieu/mois/année UNIQUEMENT — grain
 * species-agnostic), échappement, en-têtes exacts, ordre déterministe, dégradation vide.
 *
 * ⚠️ La 1ʳᵉ ligne du blob est une métadonnée porteuse de la DATE (`new Date()`, patron
 * `buildCSVBlob`) : les assertions lisent les LIGNES de données, jamais l'égalité du blob.
 */

const EMPTY: FicheFilterState = { temporal: null, geographic: null }
const IDENTITY = { cdRef: '60585', nomTaxon: 'Vulpes vulpes' }

/** Fixtures cross-type (com/epci/znieff), plusieurs années par zone. */
const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2001, mois_obs: 3, nb_obs: 5 },
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2010, mois_obs: 6, nb_obs: 7 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Amiens', an_obs: 2005, mois_obs: 5, nb_obs: 3 },
  { type_territoire: 'epci', code_zone: '200069250', nom_zone: 'CA Baie de Somme', an_obs: 2008, mois_obs: 7, nb_obs: 12 },
  { type_territoire: 'znieff', code_zone: 'Z001', nom_zone: 'Marais, "site"', an_obs: 1999, mois_obs: 4, nb_obs: 2 },
]

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

async function linesOf(blob: Blob): Promise<string[]> {
  const text = await readBlobAsText(blob)
  return text.split('\n')
}

describe('buildFicheRepartitionCsvBlob — grain A (une ligne par territoire)', () => {
  it('émet un Blob text/csv;charset=utf-8', () => {
    const blob = buildFicheRepartitionCsvBlob(ROWS, EMPTY, IDENTITY)
    expect(blob.type).toBe('text/csv;charset=utf-8;')
  })

  it('en-têtes exacts + ligne de métadonnées honnête en tête', async () => {
    const lines = await linesOf(buildFicheRepartitionCsvBlob(ROWS, EMPTY, IDENTITY, 'MonSINP'))
    expect(lines[0]).toContain('Source: MonSINP')
    expect(lines[0]).toContain('Vulpes vulpes')
    expect(lines[0]).toContain('60585')
    expect(lines[1]).toBe('nom_taxon,cd_ref,type_territoire,code_zone,nom_zone,nb_obs,annee_min,annee_max,nom_valide,nom_francais')
  })

  it('agrège une seule ligne par (type_territoire, code_zone), nb_obs sommé, annee_min/max', async () => {
    const lines = await linesOf(buildFicheRepartitionCsvBlob(ROWS, EMPTY, IDENTITY))
    const data = lines.slice(2)
    // 4 zones distinctes (Abbeville, Amiens, EPCI, ZNIEFF)
    expect(data.length).toBe(4)
    const abbeville = data.find((l) => l.includes('Abbeville'))!
    // nom_taxon,cd_ref,type,code,nom,nb_obs,annee_min,annee_max,nom_valide,nom_francais
    // (identité sans `taxon` : les deux noms finaux restent vides, jamais devinés de nom_taxon)
    expect(abbeville).toBe('Vulpes vulpes,60585,com,80004,Abbeville,12,2001,2010,,')
  })

  it('ordre déterministe : type_territoire puis nom_zone (locale fr)', async () => {
    const data = (await linesOf(buildFicheRepartitionCsvBlob(ROWS, EMPTY, IDENTITY))).slice(2)
    // com (Abbeville < Amiens) < epci < znieff — on lit l'ordre relatif des lignes.
    const rank = (needle: string) => data.findIndex((l) => l.includes(needle))
    expect(rank('80004')).toBe(0) // Abbeville (com)
    expect(rank('80021')).toBe(1) // Amiens (com)
    expect(rank('200069250')).toBe(2) // EPCI
    expect(rank('Z001')).toBe(3) // ZNIEFF
  })

  it('échappe les valeurs contenant virgule/guillemet', async () => {
    const lines = await linesOf(buildFicheRepartitionCsvBlob(ROWS, EMPTY, IDENTITY))
    const znieff = lines.slice(2).find((l) => l.includes('Z001'))!
    // « Marais, "site" » → guillemets doublés, entouré de guillemets
    expect(znieff).toContain('"Marais, ""site"""')
  })

  it('filtre par LIEU (geographic) — le CSV se réduit à la zone', async () => {
    const filters: FicheFilterState = { temporal: null, geographic: '80004' }
    const lines = await linesOf(buildFicheRepartitionCsvBlob(ROWS, filters, IDENTITY))
    const data = lines.slice(2)
    expect(data.length).toBe(1)
    expect(data[0]).toContain('Abbeville')
  })

  it('filtre par ANNÉE (borne) — remonte annee_min et réduit nb_obs', async () => {
    const filters: FicheFilterState = { temporal: null, geographic: null, annee: { min: 2005, max: null } }
    const lines = await linesOf(buildFicheRepartitionCsvBlob(ROWS, filters, IDENTITY))
    const abbeville = lines.slice(2).find((l) => l.includes('Abbeville'))!
    // seule la ligne 2010 (nb 7) survit ⇒ annee_min=2010, nb_obs=7
    expect(abbeville).toBe('Vulpes vulpes,60585,com,80004,Abbeville,7,2010,2010,,')
  })

  it('rows vide ⇒ CSV honnête à 0 ligne de données (jamais un crash)', async () => {
    const lines = await linesOf(buildFicheRepartitionCsvBlob([], EMPTY, IDENTITY))
    // métadonnées + en-tête, aucune ligne de données
    expect(lines.length).toBe(2)
    expect(lines[1]).toBe('nom_taxon,cd_ref,type_territoire,code_zone,nom_zone,nb_obs,annee_min,annee_max,nom_valide,nom_francais')
  })
})

describe('buildFicheRepartitionCsvBlob : nom_valide et nom_francais en fin de ligne (backlog-noms-fr-4, D-N12)', () => {
  const UNE_ZONE: TerritoireBreakdownRow[] = [ROWS[0]]

  it('les colonnes d’avant gardent nom, place et contenu ; les deux noms viennent après annee_max', async () => {
    const lines = await linesOf(buildFicheRepartitionCsvBlob(UNE_ZONE, EMPTY, IDENTITY))
    expect(lines[1].split(',').slice(0, 8)).toEqual(['nom_taxon', 'cd_ref', 'type_territoire', 'code_zone', 'nom_zone', 'nb_obs', 'annee_min', 'annee_max'])
    expect(lines[1].split(',').slice(8)).toEqual(['nom_valide', 'nom_francais'])
  })

  it('espèce « Citron » : nom_taxon inchangé, le latin revient en nom_valide, « Citron » en dernier', async () => {
    const identite = {
      cdRef: '54383',
      nomTaxon: 'Citron',
      taxon: { rang: 'espece' as const, latin: 'Gonepteryx rhamni', nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', cdRef: 54383 },
    }
    const [ligne] = (await linesOf(buildFicheRepartitionCsvBlob(UNE_ZONE, EMPTY, identite))).slice(2)
    expect(ligne).toBe('Citron,54383,com,80004,Abbeville,5,2001,2001,Gonepteryx rhamni,Citron')
  })

  it('taxon supra « Aves » : nom_taxon inchangé, « Oiseaux » en dernier', async () => {
    const identite = { cdRef: '185961', nomTaxon: 'Aves', taxon: { rang: 'classe' as const, latin: 'Aves' } }
    const [ligne] = (await linesOf(buildFicheRepartitionCsvBlob(UNE_ZONE, EMPTY, identite))).slice(2)
    expect(ligne).toBe('Aves,185961,com,80004,Abbeville,5,2001,2001,Aves,Oiseaux')
  })

  it('espèce sans nom : nom_francais vide, jamais le latin une seconde fois', async () => {
    const identite = { cdRef: '999999', nomTaxon: 'Xus yus', taxon: { rang: 'espece' as const, latin: 'Xus yus', nomVern: null, cdRef: 999999 } }
    const [ligne] = (await linesOf(buildFicheRepartitionCsvBlob(UNE_ZONE, EMPTY, identite))).slice(2)
    expect(ligne).toBe('Xus yus,999999,com,80004,Abbeville,5,2001,2001,Xus yus,')
  })
})
