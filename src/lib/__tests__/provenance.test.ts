// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — le noyau pur de la ligne de provenance.
 *
 * ## Ce que ces tests verrouillent
 *
 * - D-5a-2 : **aucun défaut**. `source` absente ⇒ aucun bloc ; chaque autre champ mal formé
 *   disparaît **seul** (AC3, AC4). La valeur est écrite par `psql`, aucun Zod ne la voit passer :
 *   le résolveur est la seule défense.
 * - AC4 : `0` est une valeur légale et s'affiche, au singulier.
 * - AC5 : la date d'extraction ne se décale jamais d'un jour selon le fuseau du navigateur.
 * - AC6 : sans qualificatif, le libellé est exactement celui d'aujourd'hui.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  formatExtraction,
  formatLigneProvenance,
  libelleEspeces,
  resolveProvenance,
} from '../provenance'

const COMPLETE = {
  source: 'GBIF',
  extraction_le: '2026-09-22',
  referentiel: 'TaxRef v18',
  perimetre: 'polygone du PNR Livradois-Forez',
  qualificatif_especes: 'tous règnes',
  taxons_non_apparies: 363,
  taxons_apparies: 3500,
}

/** `toLocaleString('fr-FR')` sépare les milliers et le « % » par des espaces insécables. */
const normalise = (s: string) => s.replace(/[  ]/g, ' ')
const ligne = (stored: unknown) => {
  const r = resolveProvenance(stored)
  return r === null ? null : formatLigneProvenance(r).map(normalise)
}

describe('resolveProvenance — aucun défaut (D-5a-2)', () => {
  it('rend null quand la clé est absente, vide ou illisible', () => {
    expect(resolveProvenance(undefined)).toBeNull()
    expect(resolveProvenance(null)).toBeNull()
    expect(resolveProvenance({})).toBeNull()
    expect(resolveProvenance('GBIF')).toBeNull()
    expect(resolveProvenance(['GBIF'])).toBeNull()
    expect(resolveProvenance(42)).toBeNull()
  })

  it('AC3 — tous les champs SAUF la source ⇒ aucun bloc', () => {
    const { source: _s, ...sansSource } = COMPLETE
    expect(resolveProvenance(sansSource)).toBeNull()
    expect(resolveProvenance({ ...COMPLETE, source: '' })).toBeNull()
    expect(resolveProvenance({ ...COMPLETE, source: '   ' })).toBeNull()
    expect(resolveProvenance({ ...COMPLETE, source: 12 })).toBeNull()
  })

  it('rend les sept champs quand tout est posé, texte nettoyé de ses blancs', () => {
    expect(resolveProvenance({ ...COMPLETE, source: '  GBIF  ' })).toEqual({
      source: 'GBIF',
      extractionLe: '2026-09-22',
      referentiel: 'TaxRef v18',
      perimetre: 'polygone du PNR Livradois-Forez',
      qualificatifEspeces: 'tous règnes',
      taxonsNonApparies: 363,
      taxonsApparies: 3500,
    })
  })

  it('ne fait JAMAIS retomber la source sur `data_provider` (clé voisine avec défaut)', () => {
    expect(resolveProvenance({ data_provider: 'GeoNature' })).toBeNull()
  })

  it('une `source` trop longue (> 500) vaut absence : aucun bloc, comme si `source` manquait', () => {
    expect(resolveProvenance({ ...COMPLETE, source: 'x'.repeat(501) })).toBeNull()
  })

  it('accepte chaque champ texte pile à sa borne, la même que `provenanceSchema`', () => {
    const r = resolveProvenance({
      source: 'x'.repeat(500),
      referentiel: 'x'.repeat(200),
      perimetre: 'x'.repeat(500),
      qualificatif_especes: 'x'.repeat(100),
    })
    expect(r?.source).toHaveLength(500)
    expect(r?.referentiel).toHaveLength(200)
    expect(r?.perimetre).toHaveLength(500)
    expect(r?.qualificatifEspeces).toHaveLength(100)
  })
})

describe('AC4 — un champ mal formé disparaît SEUL', () => {
  it.each([
    ['date non ISO', { extraction_le: '22/09/2026' }, 'extractionLe'],
    ['date impossible', { extraction_le: '2026-02-30' }, 'extractionLe'],
    ['mois 13', { extraction_le: '2026-13-01' }, 'extractionLe'],
    ['29 février non bissextile', { extraction_le: '2025-02-29' }, 'extractionLe'],
    ['date avec heure', { extraction_le: '2026-09-22T00:00:00Z' }, 'extractionLe'],
    ['date nombre', { extraction_le: 20260922 }, 'extractionLe'],
    ['référentiel blanc', { referentiel: '  ' }, 'referentiel'],
    ['périmètre nombre', { perimetre: 3 }, 'perimetre'],
    ['qualificatif blanc', { qualificatif_especes: '' }, 'qualificatifEspeces'],
    ['non appariés négatif', { taxons_non_apparies: -1 }, 'taxonsNonApparies'],
    ['non appariés non entier', { taxons_non_apparies: 3.5 }, 'taxonsNonApparies'],
    ['non appariés chaîne', { taxons_non_apparies: '363' }, 'taxonsNonApparies'],
    ['non appariés NaN', { taxons_non_apparies: Number.NaN }, 'taxonsNonApparies'],
    ['non appariés infini', { taxons_non_apparies: Number.POSITIVE_INFINITY }, 'taxonsNonApparies'],
    ['appariés négatif', { taxons_apparies: -4 }, 'taxonsApparies'],
    ['appariés null', { taxons_apparies: null }, 'taxonsApparies'],
    ['référentiel trop long (> 200)', { referentiel: 'x'.repeat(201) }, 'referentiel'],
    ['périmètre trop long (> 500)', { perimetre: 'x'.repeat(501) }, 'perimetre'],
    ['qualificatif trop long (> 100)', { qualificatif_especes: 'x'.repeat(101) }, 'qualificatifEspeces'],
  ])('%s', (_nom, surcharge, champ) => {
    const r = resolveProvenance({ ...COMPLETE, ...surcharge })
    expect(r).not.toBeNull()
    expect(r).not.toHaveProperty(champ)
    // Les autres champs sont intacts.
    expect(r!.source).toBe('GBIF')
    const attendus = [
      'extractionLe',
      'referentiel',
      'perimetre',
      'qualificatifEspeces',
      'taxonsNonApparies',
      'taxonsApparies',
    ].filter((c) => c !== champ)
    for (const c of attendus) expect(r).toHaveProperty(c)
  })

  it('accepte le 29 février d’une année bissextile', () => {
    expect(resolveProvenance({ source: 'GBIF', extraction_le: '2024-02-29' })?.extractionLe).toBe(
      '2024-02-29',
    )
  })

  it('⛔ `0` est une valeur légale, conservée (jamais un test de vérité)', () => {
    const r = resolveProvenance({ source: 'GBIF', taxons_non_apparies: 0, taxons_apparies: 0 })
    expect(r?.taxonsNonApparies).toBe(0)
    expect(r?.taxonsApparies).toBe(0)
  })
})

describe('formatExtraction — AC5, sans décalage de fuseau', () => {
  const tzOrigine = process.env.TZ
  afterEach(() => {
    process.env.TZ = tzOrigine
  })

  it('rend la date en français long', () => {
    expect(formatExtraction('2026-09-22')).toBe('22 septembre 2026')
    expect(formatExtraction('2026-01-01')).toBe('1er janvier 2026')
    expect(formatExtraction('2026-08-05')).toBe('5 août 2026')
    expect(formatExtraction('2026-12-31')).toBe('31 décembre 2026')
  })

  it.each(['America/New_York', 'Pacific/Honolulu', 'Pacific/Kiritimati', 'Europe/Paris', 'UTC'])(
    'ne se décale jamais d’un jour, fuseau %s',
    (tz) => {
      process.env.TZ = tz
      expect(formatExtraction('2026-09-22')).toBe('22 septembre 2026')
      expect(formatExtraction('2026-01-01')).toBe('1er janvier 2026')
    },
  )

  it('rend null sur une date invalide', () => {
    expect(formatExtraction('2026-02-30')).toBeNull()
    expect(formatExtraction('pas une date')).toBeNull()
  })
})

describe('formatLigneProvenance — les segments, dans l’ordre', () => {
  it('AC2 — bloc complet : source, date, référentiel, périmètre, non rattachés et taux', () => {
    expect(ligne(COMPLETE)).toEqual([
      'Source : GBIF',
      'extraction du 22 septembre 2026',
      'TaxRef v18',
      'périmètre : polygone du PNR Livradois-Forez',
      '363 taxons non rattachés à TaxRef (90,6 % rattachés)',
    ])
  })

  it('source seule ⇒ un seul segment, jamais un séparateur orphelin (AC13)', () => {
    expect(ligne({ source: 'GBIF' })).toEqual(['Source : GBIF'])
  })

  it('le premier champ optionnel absent ne laisse aucun trou', () => {
    expect(ligne({ source: 'GBIF', referentiel: 'TaxRef v18' })).toEqual([
      'Source : GBIF',
      'TaxRef v18',
    ])
  })

  it('AC4 — `0` s’affiche, au singulier', () => {
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 0 })).toEqual([
      'Source : GBIF',
      '0 taxon non rattaché à TaxRef',
    ])
  })

  it('singulier à 1, pluriel au-delà, milliers à la française', () => {
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 1 })?.[1]).toBe(
      '1 taxon non rattaché à TaxRef',
    )
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 2 })?.[1]).toBe(
      '2 taxons non rattachés à TaxRef',
    )
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 12345 })?.[1]).toBe(
      '12 345 taxons non rattachés à TaxRef',
    )
  })

  it('taux absent quand `taxons_apparies` manque', () => {
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 363 })?.[1]).toBe(
      '363 taxons non rattachés à TaxRef',
    )
  })

  it('taux absent quand la somme est nulle (jamais une division par zéro)', () => {
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 0, taxons_apparies: 0 })?.[1]).toBe(
      '0 taxon non rattaché à TaxRef',
    )
  })

  it('taux à 100,0 % quand rien n’est perdu, arrondi à une décimale', () => {
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 0, taxons_apparies: 10 })?.[1]).toBe(
      '0 taxon non rattaché à TaxRef (100,0 % rattachés)',
    )
    // 2/3 = 66,666… ⇒ 66,7
    expect(ligne({ source: 'GBIF', taxons_non_apparies: 1, taxons_apparies: 2 })?.[1]).toBe(
      '1 taxon non rattaché à TaxRef (66,7 % rattachés)',
    )
  })

  it('⛔ ne dit jamais « 100,0 % rattachés » quand au moins un taxon n’est PAS rattaché', () => {
    // 99 999 / 100 000 = 0,99999 ⇒ arrondi naïf à une décimale : 100,0 %. Auto-contradictoire
    // avec « 1 taxon non rattaché » affiché dans le même segment (D8).
    expect(
      ligne({ source: 'GBIF', taxons_non_apparies: 1, taxons_apparies: 99999 })?.[1],
    ).toBe('1 taxon non rattaché à TaxRef (99,9 % rattachés)')
  })

  it('`taxons_apparies` seul n’affiche rien : on ne publie pas un taux sans son dénominateur', () => {
    expect(ligne({ source: 'GBIF', taxons_apparies: 10 })).toEqual(['Source : GBIF'])
  })

  it('le qualificatif ne figure PAS dans la ligne (il vit à côté des compteurs)', () => {
    expect(ligne({ source: 'GBIF', qualificatif_especes: 'tous règnes' })).toEqual([
      'Source : GBIF',
    ])
  })
})

describe('formatLigneProvenance — option `avecQualificatif` (surfaces à hauteur fixe)', () => {
  it('place le qualificatif EN TÊTE quand il est demandé et posé', () => {
    const r = resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })!
    expect(formatLigneProvenance(r, { avecQualificatif: true })).toEqual([
      'Espèces comptées : tous règnes',
      'Source : GBIF',
    ])
  })

  it('n’invente rien quand le qualificatif est absent', () => {
    const r = resolveProvenance({ source: 'GBIF' })!
    expect(formatLigneProvenance(r, { avecQualificatif: true })).toEqual(['Source : GBIF'])
  })
})

describe('libelleEspeces — AC6, le libellé ne change jamais', () => {
  it('sans provenance : libellé identique, aucun qualificatif (AC1)', () => {
    expect(libelleEspeces('Espèces', null)).toEqual({ libelle: 'Espèces', qualificatif: null })
    expect(libelleEspeces('Espèces présentes', null)).toEqual({
      libelle: 'Espèces présentes',
      qualificatif: null,
    })
  })

  it('provenance sans qualificatif : aucun qualificatif', () => {
    expect(libelleEspeces('Espèces', resolveProvenance({ source: 'GBIF' }))).toEqual({
      libelle: 'Espèces',
      qualificatif: null,
    })
  })

  it('avec qualificatif : libellé inchangé, qualificatif rendu à part', () => {
    expect(libelleEspeces('Espèces', resolveProvenance(COMPLETE))).toEqual({
      libelle: 'Espèces',
      qualificatif: 'tous règnes',
    })
  })
})
