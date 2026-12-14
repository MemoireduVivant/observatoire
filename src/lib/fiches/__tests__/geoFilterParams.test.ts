// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  serializeGeoFilters,
  serializeStatsFilters,
  parseGeoFilterParams,
  isGeoFilterEmpty,
  lieuEtag,
  type GeoFilterParams,
} from '../geoFilterParams'
import { MAX_CODES_LIEU } from '@/lib/especes/filtresAccueilUrl'
import type { FicheFilterState } from '../types'

/** Base vide réutilisable pour les littéraux `GeoFilterParams` (story 17-7 ajoute le lieu ; pluriel `{ type, codes }`, story backlog-filtres-especes-8). */
const EMPTY: GeoFilterParams = {
  mois: [],
  anneeMin: null,
  anneeMax: null,
  annees: [],
  lieu: null,
  listeRouge: [],
  statutRegl: [],
  taxo: null,
  taxoCol: null,
  groupe: [],
  sousEspeces: false,
}

// ─── serializeGeoFilters ─────────────────────────────────────────────────────

describe('serializeGeoFilters', () => {
  it('filtre vide → URLSearchParams vide (non-régression URL nue)', () => {
    const filters: FicheFilterState = {
      temporal: null,
      geographic: null,
    }
    const params = serializeGeoFilters(filters)
    expect(params.toString()).toBe('')
  })

  it('mois scalaire → ?mois=5', () => {
    const params = serializeGeoFilters({ temporal: 5, geographic: null })
    expect(params.get('mois')).toBe('5')
  })

  it('mois tableau → CSV', () => {
    const params = serializeGeoFilters({ temporal: [3, 5, 6], geographic: null })
    expect(params.get('mois')).toBe('3,5,6')
  })

  it('borne année → annee_min/annee_max', () => {
    const filters: FicheFilterState = {
      temporal: null,
      geographic: null,
      annee: { min: 2010, max: 2022 },
    }
    const params = serializeGeoFilters(filters)
    expect(params.get('annee_min')).toBe('2010')
    expect(params.get('annee_max')).toBe('2022')
  })

  it('borne partielle (min only)', () => {
    const params = serializeGeoFilters({
      temporal: null,
      geographic: null,
      annee: { min: 2015, max: null },
    })
    expect(params.get('annee_min')).toBe('2015')
    expect(params.has('annee_max')).toBe(false)
  })

  it('set années → CSV', () => {
    const params = serializeGeoFilters({
      temporal: null,
      geographic: null,
      selectedAnnees: [2018, 2019, 2021],
    })
    expect(params.get('annees')).toBe('2018,2019,2021')
  })

  it('combinaison complète → round-trip parseGeoFilterParams', () => {
    const filters: FicheFilterState = {
      temporal: [5, 6],
      geographic: null,
      annee: { min: 2018, max: 2022 },
      selectedAnnees: [2019, 2021],
    }
    const params = serializeGeoFilters(filters)
    const url = new URL(`https://x.test/api?${params.toString()}`)
    const parsed = parseGeoFilterParams(url)
    expect(parsed.mois).toEqual([5, 6])
    expect(parsed.anneeMin).toBe(2018)
    expect(parsed.anneeMax).toBe(2022)
    expect(parsed.annees).toEqual([2019, 2021])
  })

  it('JAMAIS de lieu dans serializeGeoFilters (carte lieu-free) même avec geographic posé', () => {
    const params = serializeGeoFilters({ temporal: null, geographic: '80021' })
    expect(params.has('lieu')).toBe(false)
    expect(params.has('type_lieu')).toBe(false)
  })

  it('story filtres-especes-8, AC6 : plusieurs lieux typés → la carte reste hors du lieu (D-CARTE.1)', () => {
    const params = serializeGeoFilters({ temporal: null, geographic: ['80021', '80100'], typeLieu: 'com' })
    expect(params.toString()).toBe('')
  })
})

// ─── serializeStatsFilters (story 17-7 — lieu-aware) ────────────────────────

describe('serializeStatsFilters', () => {
  it('lieu null → identique à serializeGeoFilters (pas de param lieu)', () => {
    const filters: FicheFilterState = { temporal: [5], geographic: '80021' }
    expect(serializeStatsFilters(filters, null).toString()).toBe(
      serializeGeoFilters(filters).toString(),
    )
  })

  it('lieu résolu → ?lieu=&type_lieu= ajoutés', () => {
    const params = serializeStatsFilters(
      { temporal: null, geographic: '200000172' },
      { type: 'epci', codes: ['200000172'] },
    )
    expect(params.get('lieu')).toBe('200000172')
    expect(params.get('type_lieu')).toBe('epci')
  })

  it('lieu + temporel → round-trip parseGeoFilterParams (lieu { type, codes })', () => {
    const params = serializeStatsFilters(
      { temporal: [6], geographic: '80021', annee: { min: 2010, max: null } },
      { type: 'com', codes: ['80021'] },
    )
    const parsed = parseGeoFilterParams(new URL(`https://x.test/api?${params.toString()}`))
    expect(parsed.mois).toEqual([6])
    expect(parsed.anneeMin).toBe(2010)
    expect(parsed.lieu).toEqual({ type: 'com', codes: ['80021'] })
  })

  it('lieu incomplet (aucun code ou type vide) → ignoré', () => {
    expect(serializeStatsFilters({ temporal: null, geographic: null }, { type: 'epci', codes: [] }).has('lieu')).toBe(false)
    expect(serializeStatsFilters({ temporal: null, geographic: null }, { type: 'epci', codes: [''] }).has('lieu')).toBe(false)
    expect(serializeStatsFilters({ temporal: null, geographic: null }, { type: '', codes: ['80021'] }).has('type_lieu')).toBe(false)
  })

  // — story backlog-filtres-especes-8 : plusieurs lieux d'un même type (AC1) —
  it('plusieurs lieux → CSV de codes + un seul type, round-trip exact', () => {
    const params = serializeStatsFilters(
      { temporal: null, geographic: ['80021', '80100', '80001'] },
      { type: 'com', codes: ['80021', '80100', '80001'] },
    )
    expect(params.get('lieu')).toBe('80021,80100,80001')
    expect(params.get('type_lieu')).toBe('com')
    const parsed = parseGeoFilterParams(new URL(`https://x.test/api?${params.toString()}`))
    expect(parsed.lieu).toEqual({ type: 'com', codes: ['80021', '80100', '80001'] })
  })

  it('un seul lieu → mêmes paramètres qu’avant la story (non-régression)', () => {
    const params = serializeStatsFilters({ temporal: null, geographic: '80021' }, { type: 'com', codes: ['80021'] })
    expect(params.toString()).toBe('lieu=80021&type_lieu=com')
  })
})

// ─── parseGeoFilterParams ────────────────────────────────────────────────────

describe('parseGeoFilterParams', () => {
  function parse(qs: string): GeoFilterParams {
    return parseGeoFilterParams(new URL(`https://x.test/api?${qs}`))
  }

  it('URL nue → tout vide', () => {
    const r = parse('')
    expect(r.mois).toEqual([])
    expect(r.anneeMin).toBeNull()
    expect(r.anneeMax).toBeNull()
    expect(r.annees).toEqual([])
    expect(r.lieu).toBeNull()
  })

  it('mois CSV valide', () => {
    expect(parse('mois=5,6').mois).toEqual([5, 6])
  })

  it('mois avec valeur malformée → ignorée (mois=abc,5 → [5])', () => {
    expect(parse('mois=abc,5').mois).toEqual([5])
  })

  it('mois hors plage → ignoré (mois=0,13 → [])', () => {
    expect(parse('mois=0,13').mois).toEqual([])
  })

  it('annee_min/max parsés', () => {
    const r = parse('annee_min=2010&annee_max=2022')
    expect(r.anneeMin).toBe(2010)
    expect(r.anneeMax).toBe(2022)
  })

  it('annee hors plage → null (annee_min=1500 → null)', () => {
    expect(parse('annee_min=1500').anneeMin).toBeNull()
  })

  it('annee non entier → null', () => {
    expect(parse('annee_min=abc').anneeMin).toBeNull()
  })

  it('annees CSV valide', () => {
    expect(parse('annees=2018,2019,2021').annees).toEqual([2018, 2019, 2021])
  })

  it('annees malformées → filtrées', () => {
    expect(parse('annees=2018,oops,2021').annees).toEqual([2018, 2021])
  })

  // — lieu / type_lieu (story 17-7 ; pluriel, story backlog-filtres-especes-8) —

  it('lieu + type_lieu parsés', () => {
    expect(parse('lieu=200000172&type_lieu=epci').lieu).toEqual({ type: 'epci', codes: ['200000172'] })
  })

  it('lieu sans type_lieu → lieu ignoré (inexploitable sans VM)', () => {
    expect(parse('lieu=80021').lieu).toBeNull()
  })

  it('type_lieu sans lieu → null', () => {
    expect(parse('type_lieu=epci').lieu).toBeNull()
  })

  it('lieu vide → null', () => {
    expect(parse('lieu=&type_lieu=epci').lieu).toBeNull()
    expect(parse('lieu=,,&type_lieu=epci').lieu).toBeNull()
  })

  it('lieu démesuré (>64 car.) → ignoré (anti-payload absurde)', () => {
    expect(parse(`lieu=${'x'.repeat(80)}&type_lieu=com`).lieu).toBeNull()
  })

  it('lieu CSV → tous les codes, dans l’ordre reçu (AC1)', () => {
    expect(parse('lieu=80021,80100&type_lieu=com').lieu).toEqual({ type: 'com', codes: ['80021', '80100'] })
  })

  it('codes dédoublonnés, vides et démesurés écartés', () => {
    const r = parse(`lieu=80021, 80100 ,,80021,${'x'.repeat(80)}&type_lieu=com`)
    expect(r.lieu).toEqual({ type: 'com', codes: ['80021', '80100'] })
  })

  it('type_lieu CSV → 1ᵉʳ jeton seulement (un seul type par sélection, AC1)', () => {
    expect(parse('lieu=80021&type_lieu=com,epci').lieu).toEqual({ type: 'com', codes: ['80021'] })
  })

  it('au-delà de MAX_CODES_LIEU codes, les suivants sont écartés (AC7)', () => {
    const codes = Array.from({ length: MAX_CODES_LIEU + 5 }, (_, i) => `C${i}`)
    const r = parse(`lieu=${codes.join(',')}&type_lieu=com`)
    expect(r.lieu?.codes).toEqual(codes.slice(0, MAX_CODES_LIEU))
  })
})

// ─── isGeoFilterEmpty ────────────────────────────────────────────────────────

describe('isGeoFilterEmpty', () => {
  it('tout vide → true', () => {
    expect(isGeoFilterEmpty(EMPTY)).toBe(true)
  })

  it('mois non vide → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, mois: [5] })).toBe(false)
  })

  it('anneeMin posée → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, anneeMin: 2010 })).toBe(false)
  })

  it('annees non vides → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, annees: [2018] })).toBe(false)
  })

  it('lieu posé → false (story 17-7)', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, lieu: { type: 'com', codes: ['80021'] } })).toBe(false)
  })

  // — axes grain-ligne (story opt-in #1) —
  it('listeRouge posée → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, listeRouge: ['VU'] })).toBe(false)
  })
  it('statutRegl posé → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, statutRegl: ['protege'] })).toBe(false)
  })
  it('taxo posé → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, taxo: 'Paridae' })).toBe(false)
  })
  it('groupe posé → false', () => {
    expect(isGeoFilterEmpty({ ...EMPTY, groupe: ['Oiseaux'] })).toBe(false)
  })
})

// ─── Axes grain-ligne (story opt-in #1) — STATS channel + parse ──────────────

describe('serializeStatsFilters — axes grain-ligne (story opt-in #1)', () => {
  it('listeRouge / statutReglementaire / taxo (+ taxoCol) / groupe émis', () => {
    const params = serializeStatsFilters(
      {
        temporal: null,
        geographic: null,
        listeRouge: ['VU', 'EN'],
        statutReglementaire: ['protege'],
        taxo: ['Paridae'],
        taxoCol: 'famille',
        groupe: ['Oiseaux', 'Mammifères'],
      },
      null,
    )
    expect(params.get('liste_rouge')).toBe('VU,EN')
    expect(params.get('statut_regl')).toBe('protege')
    expect(params.get('taxo')).toBe('Paridae')
    expect(params.get('taxo_col')).toBe('famille')
    expect(params.get('groupe')).toBe('Oiseaux,Mammifères')
  })

  it('taxo sans taxoCol → taxo émis, pas de taxo_col', () => {
    const params = serializeStatsFilters({ temporal: null, geographic: null, taxo: ['Paridae'] }, null)
    expect(params.get('taxo')).toBe('Paridae')
    expect(params.has('taxo_col')).toBe(false)
  })

  it('axes vides → AUCUN param (URL nue préservée)', () => {
    const params = serializeStatsFilters(
      { temporal: null, geographic: null, listeRouge: [], statutReglementaire: null, taxo: null, groupe: [] },
      null,
    )
    expect(params.toString()).toBe('')
  })

  it('serializeGeoFilters n\'émet JAMAIS les axes grain-ligne (carte + share intacts)', () => {
    // Garde-fou architectural : la base partagée reste lieu/temporel only (story opt-in #1).
    const params = serializeGeoFilters({
      temporal: null,
      geographic: null,
      listeRouge: ['VU'],
      statutReglementaire: ['protege'],
      taxo: ['Paridae'],
      taxoCol: 'famille',
      groupe: ['Oiseaux'],
    })
    expect(params.has('liste_rouge')).toBe(false)
    expect(params.has('statut_regl')).toBe(false)
    expect(params.has('taxo')).toBe(false)
    expect(params.has('groupe')).toBe(false)
  })

  it('round-trip serializeStatsFilters → parseGeoFilterParams (tous axes)', () => {
    const params = serializeStatsFilters(
      {
        temporal: [5],
        geographic: null,
        listeRouge: ['VU', 'NT'],
        statutReglementaire: ['protege', 'znieff'],
        taxo: ['Paridae'],
        taxoCol: 'famille',
        groupe: ['Oiseaux'],
      },
      null,
    )
    const parsed = parseGeoFilterParams(new URL(`https://x.test/api?${params.toString()}`))
    expect(parsed.mois).toEqual([5])
    expect(parsed.listeRouge).toEqual(['VU', 'NT'])
    expect(parsed.statutRegl).toEqual(['protege', 'znieff'])
    expect(parsed.taxo).toBe('Paridae')
    expect(parsed.taxoCol).toBe('famille')
    expect(parsed.groupe).toEqual(['Oiseaux'])
  })
})

describe('parseGeoFilterParams — axes grain-ligne (story opt-in #1)', () => {
  function parse(qs: string): GeoFilterParams {
    return parseGeoFilterParams(new URL(`https://x.test/api?${qs}`))
  }

  it('liste_rouge / statut_regl / groupe en CSV', () => {
    const r = parse('liste_rouge=VU,EN&statut_regl=protege&groupe=Oiseaux,Insectes')
    expect(r.listeRouge).toEqual(['VU', 'EN'])
    expect(r.statutRegl).toEqual(['protege'])
    expect(r.groupe).toEqual(['Oiseaux', 'Insectes'])
  })

  it('taxo_col HORS whitelist → null (anti-injection, défaut sous-niveau côté route)', () => {
    expect(parse('taxo=x&taxo_col=famille').taxoCol).toBe('famille')
    expect(parse('taxo=x&taxo_col=cd_ref%3B%20DROP').taxoCol).toBeNull()
    expect(parse('taxo=x&taxo_col=genre').taxoCol).toBeNull() // genre absent des VMs (D1)
  })

  it('nom_valide est une colonne taxo valide (cas terminal famille→espèce)', () => {
    expect(parse('taxo=Parus%20major&taxo_col=nom_valide').taxoCol).toBe('nom_valide')
  })

  it('token démesuré (>64 car.) filtré du CSV', () => {
    const r = parse(`groupe=${'x'.repeat(80)},Oiseaux`)
    expect(r.groupe).toEqual(['Oiseaux'])
  })

  it('URL nue → axes grain-ligne vides', () => {
    const r = parse('')
    expect(r.listeRouge).toEqual([])
    expect(r.statutRegl).toEqual([])
    expect(r.taxo).toBeNull()
    expect(r.taxoCol).toBeNull()
    expect(r.groupe).toEqual([])
  })
})

// ─── Story comptage 3 (D5 / AC17) — l'exclusion de l'année en cours voyage jusqu'au serveur ───
describe('serializeStatsFilters — exclusion de l’année en cours en borne annee_max (D5)', () => {
  const base: FicheFilterState = { temporal: null, geographic: null, annee: { min: 2000, max: null } }

  it('drapeau actif, aucune borne max ⇒ annee_max = année courante − 1', () => {
    const p = serializeStatsFilters({ ...base, excludeIncompleteYear: true }, null, 2026)
    expect(p.get('annee_min')).toBe('2000')
    expect(p.get('annee_max')).toBe('2025')
  })

  it('drapeau actif, borne max antérieure ⇒ la borne utilisateur l’emporte (min des deux)', () => {
    const p = serializeStatsFilters({ ...base, annee: { min: 2000, max: 2010 }, excludeIncompleteYear: true }, null, 2026)
    expect(p.get('annee_max')).toBe('2010')
  })

  it('drapeau actif, borne max au-delà ⇒ ramenée à année courante − 1', () => {
    const p = serializeStatsFilters({ ...base, annee: { min: 2000, max: 2030 }, excludeIncompleteYear: true }, null, 2026)
    expect(p.get('annee_max')).toBe('2025')
  })

  it('drapeau coupé ⇒ aucune borne ajoutée (année en cours incluse, comme le client)', () => {
    expect(serializeStatsFilters({ ...base, excludeIncompleteYear: false }, null, 2026).get('annee_max')).toBeNull()
  })

  it('aucun paramètre NOUVEAU : seules les clés historiques sortent', () => {
    const p = serializeStatsFilters({ ...base, excludeIncompleteYear: true }, null, 2026)
    expect([...p.keys()].sort()).toEqual(['annee_max', 'annee_min'])
  })
})

// ─── lieuEtag (story backlog-filtres-especes-8) ─────────────────────────────

describe('lieuEtag', () => {
  it('sans lieu → [null, null] (valeurs d’avant la story)', () => {
    expect(lieuEtag(EMPTY)).toEqual([null, null])
  })
  it('un lieu → [code, type] (valeurs d’avant la story : ETag inchangé)', () => {
    expect(lieuEtag({ lieu: { type: 'com', codes: ['80021'] } })).toEqual(['80021', 'com'])
  })
  it('plusieurs lieux → CSV des codes : deux sélections distinctes, deux ETag', () => {
    expect(lieuEtag({ lieu: { type: 'com', codes: ['80021', '80100'] } })).toEqual(['80021,80100', 'com'])
  })
})
