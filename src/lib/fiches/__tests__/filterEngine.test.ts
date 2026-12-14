// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  EMPTY_FICHE_FILTERS,
  reduceFicheFilterEvent,
  resetFicheFilters,
  isFicheFilterEmpty,
  isFicheFilterUserEmpty,
  resolveInitialFicheFilters,
} from '../filterEngine'
import { filterRows, filterRowsExcludingAxis, ficheTaxoAccessor } from '../selectors'
import type { ObservationFiltrableRow } from '../observationsFiltrablesQuery'
import type { FicheFilterState } from '../types'
import type { FicheFilterEvent } from '@/types/fiche'

/** Helper événement TOGGLE discret (temporal/geographic) — l'axe `annee` (plage) est construit inline. */
const ev = (axis: 'temporal' | 'geographic', value: string | number | null): FicheFilterEvent => ({
  axis,
  value,
  source: 'test',
})

/** Helper événement de plage année / BORNE (prep-postEpic15-6). */
const evAnnee = (min: number | null, max: number | null): FicheFilterEvent => ({
  axis: 'annee',
  value: { min, max },
  source: 'test',
})

/** Helper événement de SET d'années (toggle cumulatif, prep-postepic16-10). */
const evAnneeSelect = (year: number): FicheFilterEvent => ({
  axis: 'anneeSelect',
  value: year,
  source: 'test',
})

describe('reduceFicheFilterEvent — toggle par axe (instancie toggleMultiValue)', () => {
  it('temporal : pose un mois', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('temporal', 6))
    expect(s.temporal).toBe(6)
    expect(s.geographic).toBeNull()
  })

  it('geographic : pose un code_zone', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('geographic', '80001'))
    expect(s.geographic).toBe('80001')
    expect(s.temporal).toBeNull()
  })

  it('temporal : second mois distinct → tableau (OR intra-axe)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('temporal', 3))
    const s2 = reduceFicheFilterEvent(s1, ev('temporal', 6))
    expect(s2.temporal).toEqual([3, 6])
  })

  it('axes indépendants : temporal + geographic coexistent (AND inter-axes)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('temporal', 6))
    const s2 = reduceFicheFilterEvent(s1, ev('geographic', 'B'))
    expect(s2.temporal).toBe(6)
    expect(s2.geographic).toBe('B')
  })

  it('idempotence toggle : deux clics identiques ramènent à null', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('temporal', 6))
    const s2 = reduceFicheFilterEvent(s1, ev('temporal', 6))
    expect(s2.temporal).toBeNull()
    expect(isFicheFilterEmpty(s2)).toBe(true)
  })

  it('ne mute pas le state d\'entrée (pureté)', () => {
    const before = { temporal: 3 as number | number[] | null, geographic: null }
    const snapshot = { ...before }
    reduceFicheFilterEvent(before, ev('temporal', 6))
    expect(before).toEqual(snapshot)
  })
})

describe('reduceFicheFilterEvent — axe année (plage continue, DR6/DR9)', () => {
  it('pose une plage fermée { min, max }', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(2000, 2010))
    expect(s.annee).toEqual({ min: 2000, max: 2010 })
    expect(s.temporal).toBeNull()
    expect(s.geographic).toBeNull()
  })

  it('borne min seule (max null) → borne supérieure ouverte ; isEmpty false', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(2015, null))
    expect(s.annee).toEqual({ min: 2015, max: null })
    expect(isFicheFilterEmpty(s)).toBe(false)
  })

  it('borne max seule (min null) → borne inférieure ouverte ; isEmpty false', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(null, 2005))
    expect(s.annee).toEqual({ min: null, max: 2005 })
    expect(isFicheFilterEmpty(s)).toBe(false)
  })

  it('bornes inversées (min > max) → swap dans le réducteur (DR9, jamais de zéro-résultat inexpliqué)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(2010, 1990))
    expect(s.annee).toEqual({ min: 1990, max: 2010 })
  })

  it('les deux bornes null → annee = null (pas de filtre) ; isEmpty true', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(2000, 2010))
    const s2 = reduceFicheFilterEvent(s1, evAnnee(null, null))
    expect(s2.annee).toBeNull()
    expect(isFicheFilterEmpty(s2)).toBe(true)
  })

  it('coexiste avec temporal + geographic (AND inter-axes)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('temporal', 6))
    const s2 = reduceFicheFilterEvent(s1, ev('geographic', 'B'))
    const s3 = reduceFicheFilterEvent(s2, evAnnee(2000, 2010))
    expect(s3.temporal).toBe(6)
    expect(s3.geographic).toBe('B')
    expect(s3.annee).toEqual({ min: 2000, max: 2010 })
  })

  it('ne mute pas le state d\'entrée (pureté)', () => {
    const before: typeof EMPTY_FICHE_FILTERS = { temporal: null, geographic: null, annee: null }
    const snapshot = JSON.parse(JSON.stringify(before))
    reduceFicheFilterEvent(before, evAnnee(2000, 2010))
    expect(before).toEqual(snapshot)
  })
})

describe('reduceFicheFilterEvent — SET d\'années anneeSelect (toggle cumulatif, prep-postepic16-10)', () => {
  it('pose une première année → set [année] (jamais la borne annee)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnneeSelect(2020))
    expect(s.selectedAnnees).toEqual([2020])
    expect(s.annee == null).toBe(true) // la BORNE n'est PAS touchée par un clic
    expect(isFicheFilterEmpty(s)).toBe(false)
  })

  it('empile une 2ᵉ année NON-CONTIGUË (2020 puis 2018) — impossible avec un range {min,max}', () => {
    const s1 = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS, selectedAnnees: [2020] }, evAnneeSelect(2018))
    expect(s1.selectedAnnees).toEqual([2020, 2018])
  })

  it('re-clic retire l\'année du set (toggle off) ; reste un tableau', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS, selectedAnnees: [2020, 2021] }, evAnneeSelect(2020))
    expect(s.selectedAnnees).toEqual([2021]) // tableau d'1 élément, PAS le scalaire 2021
  })

  it('retire la dernière année → set vide ([])', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS, selectedAnnees: [2020] }, evAnneeSelect(2020))
    expect(s.selectedAnnees).toEqual([])
    expect(isFicheFilterEmpty(s)).toBe(true)
  })

  it('borne et set coexistent et sont INDÉPENDANTS (AND inter-axes)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(2010, null)) // borne
    const s2 = reduceFicheFilterEvent(s1, evAnneeSelect(2012)) // set
    expect(s2.annee).toEqual({ min: 2010, max: null })
    expect(s2.selectedAnnees).toEqual([2012])
  })
})

describe('resetFicheFilters / isFicheFilterEmpty (D5)', () => {
  it('reset ramène à l\'état initial', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, ev('geographic', 'B'))
    expect(isFicheFilterEmpty(s1)).toBe(false)
    const reset = resetFicheFilters()
    expect(isFicheFilterEmpty(reset)).toBe(true)
    // Story 17-5 (T2) : reset intègre les axes grain-ligne (vides par défaut).
    // Story 18-9 (T2) : reset intègre l'axe `groupe` (vide par défaut).
    // Story 18-29 : reset porte le défaut sûr `excludeIncompleteYear: true` (le store réinjecte
    // ensuite le flag admin courant — cf. FicheStoreProvider.test).
    expect(reset).toEqual({
      temporal: null, geographic: null, annee: null, selectedAnnees: [],
      taxo: null, listeRouge: null, statutReglementaire: null, groupe: null,
      excludeIncompleteYear: true,
      perimetreEspece: 'seule', // story backlog-fiche-espece-perimetre-sous-especes
    })
  })

  it('« Tout effacer » (reset) remet aussi l\'année à null (DR8)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evAnnee(2000, 2010))
    expect(isFicheFilterEmpty(s1)).toBe(false)
    const reset = resetFicheFilters()
    expect(reset.annee).toBeNull()
    expect(isFicheFilterEmpty(reset)).toBe(true)
  })

  it('reset retourne un nouvel objet mutable (pas la constante figée)', () => {
    expect(resetFicheFilters()).not.toBe(EMPTY_FICHE_FILTERS)
  })

  it('EMPTY_FICHE_FILTERS est figé (Object.freeze)', () => {
    expect(Object.isFrozen(EMPTY_FICHE_FILTERS)).toBe(true)
  })
})

describe('resolveInitialFicheFilters — API init vierge vs état explicite (story 12-3, AC2/AC3)', () => {
  it('init VIERGE sans défaut admin → état non contraint', () => {
    // Story 17-5 (T2) : init vierge dérive de resetFicheFilters → inclut les axes grain-ligne.
    // Story 18-9 (T2) : inclut l'axe `groupe` (vide par défaut).
    // Story 18-29 : `showIncompleteYear` absent → `excludeIncompleteYear: true` (défaut sûr, AC2).
    expect(resolveInitialFicheFilters({})).toEqual({
      temporal: null, geographic: null, annee: null, selectedAnnees: [],
      taxo: null, listeRouge: null, statutReglementaire: null, groupe: null,
      excludeIncompleteYear: true,
      perimetreEspece: 'seule', // story backlog-fiche-espece-perimetre-sous-especes
    })
  })

  it('init VIERGE + défaut admin YYYY → pose « depuis YYYY » (max ouvert), AC2', () => {
    const s = resolveInitialFicheFilters({ defautAnneeDebut: 2010 })
    expect(s.annee).toEqual({ min: 2010, max: null })
    expect(s.temporal).toBeNull()
    expect(s.geographic).toBeNull()
    expect(isFicheFilterEmpty(s)).toBe(false)
  })

  it('init VIERGE + défaut admin null → aucun défaut (INV-E)', () => {
    expect(resolveInitialFicheFilters({ defautAnneeDebut: null }).annee).toBeNull()
  })

  it('état EXPLICITE fourni → utilisé verbatim, le défaut admin année est IGNORÉ (AC3)', () => {
    const explicit = { temporal: 6 as number | number[] | null, geographic: null, annee: null }
    const s = resolveInitialFicheFilters({ filters: explicit, defautAnneeDebut: 2010 })
    // Story 18-29 : l'état explicite est utilisé verbatim SAUF `excludeIncompleteYear`, qui reflète
    // TOUJOURS le flag admin courant (jamais une valeur d'URL restaurée périmée) → nouvel objet.
    expect(s).toEqual({ ...explicit, excludeIncompleteYear: true })
    expect(s.temporal).toBe(6)
    expect(s.annee).toBeNull() // défaut année admin toujours ignoré (AC3)
  })

  it('état EXPLICITE avec année → l\'année explicite gagne sur le défaut (AC3)', () => {
    const explicit = { temporal: null, geographic: null, annee: { min: 1990, max: 2000 } }
    const s = resolveInitialFicheFilters({ filters: explicit, defautAnneeDebut: 2010 })
    expect(s.annee).toEqual({ min: 1990, max: 2000 })
  })
})

describe('isFicheFilterUserEmpty — neutralisation du défaut admin (story 12-3, AC5)', () => {
  it('état non contraint → vierge utilisateur (quel que soit le défaut)', () => {
    expect(isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: null }, 2010)).toBe(true)
    expect(isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: null }, null)).toBe(true)
  })

  it('UNIQUEMENT le défaut admin posé (« depuis YYYY ») → vierge utilisateur', () => {
    expect(
      isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: { min: 2010, max: null } }, 2010),
    ).toBe(true)
  })

  it('année posée ≠ défaut admin → filtré (l\'utilisateur a élargi/réduit)', () => {
    expect(
      isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: { min: 2005, max: null } }, 2010),
    ).toBe(false)
    // même borne min mais une borne max ajoutée → état utilisateur, pas le défaut nu
    expect(
      isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: { min: 2010, max: 2020 } }, 2010),
    ).toBe(false)
  })

  it('un autre axe actif (mois/territoire) → filtré même si l\'année = défaut', () => {
    expect(
      isFicheFilterUserEmpty({ temporal: 6, geographic: null, annee: { min: 2010, max: null } }, 2010),
    ).toBe(false)
    expect(
      isFicheFilterUserEmpty({ temporal: null, geographic: '80001', annee: null }, 2010),
    ).toBe(false)
  })

  it('défaut admin null → se dégrade EXACTEMENT à isFicheFilterEmpty (INV-E)', () => {
    const withYear = { temporal: null, geographic: null, annee: { min: 2010, max: null } }
    expect(isFicheFilterUserEmpty(withYear, null)).toBe(isFicheFilterEmpty(withYear))
    expect(isFicheFilterUserEmpty(withYear, null)).toBe(false)
  })

  it('SET d\'années cliqué ⇒ état NON vierge utilisateur même avec la borne = défaut admin (AC10)', () => {
    expect(
      isFicheFilterUserEmpty(
        { temporal: null, geographic: null, annee: { min: 2010, max: null }, selectedAnnees: [2018] },
        2010,
      ),
    ).toBe(false)
  })

  // Story 17-5 — axes grain-ligne contraints ⇒ état NON vierge (la garde donneesLimitees
  // ne neutralise QUE le défaut admin de borne, pas un filtre utilisateur taxo/LR/regl).
  it('axe taxo / LR / réglementaire contraint ⇒ NON vierge utilisateur', () => {
    expect(isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: null, taxo: ['Lanius collurio'] }, null)).toBe(false)
    expect(isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: null, listeRouge: 'VU' }, null)).toBe(false)
    expect(isFicheFilterUserEmpty({ temporal: null, geographic: null, annee: null, statutReglementaire: 'protege' }, null)).toBe(false)
  })
})

// ─── Story 17-5 — axe taxo `single` CÂBLÉ EN PROD (AC-9.7.1/2/3, A5) ──────────

/** PRNG déterministe (mulberry32) — séquences reproductibles sans `Math.random`. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fabrique d'une ligne grain-ligne (fiche famille Laniidae → sous-groupe = espèce `nom_valide`). */
function obsRow(p: Partial<ObservationFiltrableRow> & { nom_valide: string; nb_obs: number }): ObservationFiltrableRow {
  return {
    type_territoire: p.type_territoire ?? 'com',
    code_zone: p.code_zone ?? '80001',
    nom_zone: p.nom_zone ?? 'Abbeville',
    an_obs: p.an_obs ?? 2020,
    mois_obs: p.mois_obs ?? 6,
    cd_ref: p.cd_ref ?? '1001',
    nom_valide: p.nom_valide,
    nom_vern: p.nom_vern ?? null,
    group1_inpn: p.group1_inpn ?? null,
    group2_inpn: p.group2_inpn ?? 'Oiseaux',
    ordre: p.ordre ?? 'Passeriformes',
    famille: p.famille ?? 'Laniidae',
    classe: p.classe ?? 'Aves',
    phylum: p.phylum ?? 'Chordata',
    regne: p.regne ?? 'Animalia',
    nb_obs: p.nb_obs,
  }
}

const FAMILLE_ROWS: ObservationFiltrableRow[] = [
  obsRow({ cd_ref: '1', nom_valide: 'Lanius collurio', mois_obs: 4, nb_obs: 10 }),
  obsRow({ cd_ref: '1', nom_valide: 'Lanius collurio', mois_obs: 5, nb_obs: 7 }),
  obsRow({ cd_ref: '2', nom_valide: 'Lanius excubitor', mois_obs: 6, nb_obs: 5 }),
  obsRow({ cd_ref: '3', nom_valide: 'Lanius senator', mois_obs: 7, nb_obs: 3 }),
]
const TAXO_ACCESSOR = ficheTaxoAccessor('famille') // sous-groupe = nom_valide (espèce, Q4)
const DOMAIN = [...new Set(FAMILLE_ROWS.map((r) => r.nom_valide!))] // sous-groupes présents

const evTaxo = (value: string | null, domain = DOMAIN): FicheFilterEvent => ({
  axis: 'taxo',
  value,
  domain,
  source: 'test',
})

describe('reduceFicheFilterEvent — axe taxo single (AC-9.7.1/2)', () => {
  it('AC-9.7.1 : état [Lanius collurio] + clic Lanius excubitor → [Lanius excubitor] (remplacement, jamais cumul)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo('Lanius collurio'))
    expect(s1.taxo).toEqual(['Lanius collurio'])
    const s2 = reduceFicheFilterEvent(s1, evTaxo('Lanius excubitor'))
    expect(s2.taxo).toEqual(['Lanius excubitor']) // PAS ['Lanius collurio','Lanius excubitor']
  })

  it('AC-9.7.2 : re-clic de la valeur active → défaut « toute la famille » (null)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo('Lanius collurio'))
    const s2 = reduceFicheFilterEvent(s1, evTaxo('Lanius collurio'))
    expect(s2.taxo).toBeNull()
  })

  it('forme `string[]` 1-élément (jamais scalaire nu — mode-agnostique AC-9.4)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo('Lanius senator'))
    expect(Array.isArray(s.taxo)).toBe(true)
    expect(s.taxo).toHaveLength(1)
  })

  it('valeur hors-domaine (deep-link `?taxo=Inexistant`) → défaut null (invariant anti-zéro DANS le réducteur)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo('Genre bidon'))
    expect(s.taxo).toBeNull()
  })

  it('value=null → défaut null', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo('Lanius collurio'))
    const s2 = reduceFicheFilterEvent(s1, evTaxo(null))
    expect(s2.taxo).toBeNull()
  })

  it('LR / réglementaire restent multi (toggle cumulatif)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, { axis: 'listeRouge', value: 'VU', source: 't' })
    const s2 = reduceFicheFilterEvent(s1, { axis: 'listeRouge', value: 'EN', source: 't' })
    expect(s2.listeRouge).toEqual(['VU', 'EN'])
    const r1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, { axis: 'statutReglementaire', value: 'protege', source: 't' })
    const r2 = reduceFicheFilterEvent(r1, { axis: 'statutReglementaire', value: 'znieff', source: 't' })
    expect(r2.statutReglementaire).toEqual(['protege', 'znieff'])
  })
})

describe('AC-9.7.3 — property-test anti-zéro (toute séquence de clics taxo)', () => {
  // Mêle valeurs ∈ domaine ET valeurs ∉ domaine (deep-link malformé), sur ≥100 séquences.
  const BOGUS = ['Inexistant', 'Genre bidon', 'Lanius XXX', '', 'Sylvietta']

  it('filterRowsExcludingAxis(rows, state, autreAxe).length > 0 tant que rows non vide', () => {
    const rand = mulberry32(20260616)
    const pool = [...DOMAIN, ...BOGUS]
    let sequences = 0
    for (let seq = 0; seq < 120; seq++) {
      let state: FicheFilterState = { ...EMPTY_FICHE_FILTERS }
      const nClicks = 1 + Math.floor(rand() * 6)
      for (let c = 0; c < nClicks; c++) {
        const value = pool[Math.floor(rand() * pool.length)]
        state = reduceFicheFilterEvent(state, evTaxo(value))
        // INVARIANT : la matière filtrée en EXCLUANT un autre axe (mois) reste non vide.
        const survivors = filterRowsExcludingAxis(FAMILLE_ROWS, state, 'mois', { taxoAccessor: TAXO_ACCESSOR })
        expect(survivors.length).toBeGreaterThan(0)
        // L'état taxo est TOUJOURS soit null (défaut) soit un singleton DANS le domaine.
        if (state.taxo != null) {
          expect(state.taxo).toHaveLength(1)
          expect(DOMAIN).toContain(state.taxo[0])
        }
      }
      sequences++
    }
    expect(sequences).toBe(120)
  })

  it('filtre taxo seul (sans exclusion) reste non vide pour tout sous-groupe du domaine', () => {
    for (const sub of DOMAIN) {
      const state = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo(sub))
      const rows = filterRows(FAMILLE_ROWS, state, { taxoAccessor: TAXO_ACCESSOR })
      expect(rows.length).toBeGreaterThan(0)
      expect(rows.every((r) => r.nom_valide === sub)).toBe(true)
    }
  })
})

// ─── Story 18-9 — axe `groupe` multi (AC1) ───────────────────────────────────

const evGroupe = (value: string | null): FicheFilterEvent => ({ axis: 'groupe', value, source: 'test' })

describe('reduceFicheFilterEvent — axe groupe multi (AC1, miroir selectedGroup2)', () => {
  it('pose un groupe (clic) → scalaire', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evGroupe('Oiseaux'))
    expect(s.groupe).toBe('Oiseaux')
  })

  it('clic d\'un 2ᵉ groupe distinct → tableau (toggle cumulatif, OR intra-axe)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evGroupe('Oiseaux'))
    const s2 = reduceFicheFilterEvent(s1, evGroupe('Insectes'))
    expect(s2.groupe).toEqual(['Oiseaux', 'Insectes'])
  })

  it('re-clic d\'un groupe le retire (toggle off)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evGroupe('Oiseaux'))
    const s2 = reduceFicheFilterEvent(s1, evGroupe('Insectes'))
    const s3 = reduceFicheFilterEvent(s2, evGroupe('Oiseaux'))
    expect(s3.groupe).toBe('Insectes') // retombe au scalaire restant
  })

  it('re-clic de l\'unique groupe → null (axe non contraint)', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evGroupe('Oiseaux'))
    const s2 = reduceFicheFilterEvent(s1, evGroupe('Oiseaux'))
    expect(s2.groupe).toBeNull()
  })

  it('value=null → reset de l\'axe', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evGroupe('Oiseaux'))
    const s2 = reduceFicheFilterEvent(s1, evGroupe(null))
    expect(s2.groupe).toBeNull()
  })

  it('ne mute pas le state d\'entrée (pureté)', () => {
    const before: FicheFilterState = { ...EMPTY_FICHE_FILTERS }
    reduceFicheFilterEvent(before, evGroupe('Oiseaux'))
    expect(before.groupe).toBeNull()
  })

  it('byte-identique au toggle territoire (toggleMultiValue) : empile/retire', () => {
    let s: FicheFilterState = { ...EMPTY_FICHE_FILTERS }
    s = reduceFicheFilterEvent(s, evGroupe('A'))
    s = reduceFicheFilterEvent(s, evGroupe('B'))
    s = reduceFicheFilterEvent(s, evGroupe('C'))
    expect(s.groupe).toEqual(['A', 'B', 'C'])
    s = reduceFicheFilterEvent(s, evGroupe('B'))
    expect(s.groupe).toEqual(['A', 'C'])
  })

  it('axe groupe contraint ⇒ état NON vide / NON user-vide (AC5)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evGroupe('Oiseaux'))
    expect(isFicheFilterEmpty(s)).toBe(false)
    expect(isFicheFilterUserEmpty(s, 2000)).toBe(false)
  })

  it('groupe vide ⇒ dégénère au comportement non filtré (non-régression A.8)', () => {
    expect(isFicheFilterEmpty({ ...EMPTY_FICHE_FILTERS, groupe: null })).toBe(true)
    expect(isFicheFilterEmpty({ ...EMPTY_FICHE_FILTERS, groupe: [] })).toBe(true)
  })
})

// ─── Story 18-9 — axe taxo drill-down (Option B : colonne ciblée, AC2) ────────

/** Lignes multi-rang : un ordre couvre 2 familles, pour distinguer les colonnes de drill. */
const DRILL_ROWS: ObservationFiltrableRow[] = [
  obsRow({ cd_ref: '1', nom_valide: 'Lanius collurio', ordre: 'Passeriformes', famille: 'Laniidae', nb_obs: 10 }),
  obsRow({ cd_ref: '2', nom_valide: 'Parus major', ordre: 'Passeriformes', famille: 'Paridae', nb_obs: 8 }),
  obsRow({ cd_ref: '3', nom_valide: 'Anas platyrhynchos', ordre: 'Anseriformes', famille: 'Anatidae', nb_obs: 5 }),
]
// Fiche au rang `classe` (Aves) → sous-niveau immédiat = `ordre` (dropdown 17-5).
const DRILL_ACCESSOR = ficheTaxoAccessor('classe')
const ORDRE_DOMAIN = [...new Set(DRILL_ROWS.map((r) => r.ordre!))]
const FAMILLE_DOMAIN = [...new Set(DRILL_ROWS.map((r) => r.famille!))]

const evDrill = (value: string | null, col: 'ordre' | 'famille' | undefined, domain: readonly string[]): FicheFilterEvent => ({
  axis: 'taxo', value, col, domain, source: 'test',
})

describe('reduceFicheFilterEvent — axe taxo drill-down Option B (AC2)', () => {
  it('drill sur dim:ordre → pose taxo + taxoCol:ordre', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Passeriformes', 'ordre', ORDRE_DOMAIN))
    expect(s.taxo).toEqual(['Passeriformes'])
    expect(s.taxoCol).toBe('ordre')
  })

  it('drill sur dim:famille → pose taxo + taxoCol:famille (niveau plus profond que le sous-niveau immédiat)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Laniidae', 'famille', FAMILLE_DOMAIN))
    expect(s.taxo).toEqual(['Laniidae'])
    expect(s.taxoCol).toBe('famille')
  })

  it('drill vers une AUTRE colonne REMPLACE (ordre→famille), pas de toggle-off cross-colonne', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Passeriformes', 'ordre', ORDRE_DOMAIN))
    const s2 = reduceFicheFilterEvent(s1, evDrill('Laniidae', 'famille', FAMILLE_DOMAIN))
    expect(s2.taxo).toEqual(['Laniidae'])
    expect(s2.taxoCol).toBe('famille')
  })

  it('re-clic même (col,value) → toggle-off (null), taxoCol réinitialisé', () => {
    const s1 = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Passeriformes', 'ordre', ORDRE_DOMAIN))
    const s2 = reduceFicheFilterEvent(s1, evDrill('Passeriformes', 'ordre', ORDRE_DOMAIN))
    expect(s2.taxo).toBeNull()
    expect(s2.taxoCol).toBeNull()
  })

  it('anti-zéro `domain` préservé : value ∉ domain → défaut null (jamais singleton hors-domaine)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Inexistant', 'ordre', ORDRE_DOMAIN))
    expect(s.taxo).toBeNull()
    expect(s.taxoCol).toBeNull()
  })

  it('filterRows route sur la BONNE colonne : taxoCol:ordre garde tout l\'ordre (2 familles)', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Passeriformes', 'ordre', ORDRE_DOMAIN))
    const out = filterRows(DRILL_ROWS, s, { taxoAccessor: DRILL_ACCESSOR })
    expect(out.map((r) => r.cd_ref).sort()).toEqual(['1', '2']) // Laniidae + Paridae sous Passeriformes
  })

  it('filterRows route sur la BONNE colonne : taxoCol:famille restreint à une seule famille', () => {
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evDrill('Laniidae', 'famille', FAMILLE_DOMAIN))
    const out = filterRows(DRILL_ROWS, s, { taxoAccessor: DRILL_ACCESSOR })
    expect(out.map((r) => r.cd_ref)).toEqual(['1'])
  })

  it('NON-RÉGRESSION dropdown 17-5 : chemin sans col → sous-niveau immédiat (taxoCol reste null)', () => {
    // Fiche famille Laniidae → sous-niveau = nom_valide (espèce). evTaxo (helper 17-5) ne passe PAS de col.
    const s = reduceFicheFilterEvent(EMPTY_FICHE_FILTERS, evTaxo('Lanius collurio'))
    expect(s.taxo).toEqual(['Lanius collurio'])
    expect(s.taxoCol ?? null).toBeNull() // chemin dropdown : colonne par défaut, jamais surchargée
    const out = filterRows(FAMILLE_ROWS, s, { taxoAccessor: TAXO_ACCESSOR })
    expect(out.every((r) => r.nom_valide === 'Lanius collurio')).toBe(true)
  })
})
