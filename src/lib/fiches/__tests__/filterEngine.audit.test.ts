// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AUDIT EXHAUSTIF du réducteur PUR `reduceFicheFilterEvent` (story 18-0).
 *
 * Complément — NON doublon — de `filterEngine.test.ts` : ce fichier balaie SYSTÉMATIQUEMENT
 * les 7 axes du moteur fiche (`temporal`, `geographic`, `annee` borne, `anneeSelect` SET,
 * `taxo` single, `listeRouge` multi, `statutReglementaire` multi) sous l'angle « invariants
 * de toggle » qu'un audit de couverture de filtrage doit garantir :
 *
 *   1. Idempotence au DOUBLE-clic (toggle off) des axes discrets multi : `mois`,
 *      `listeRouge`, `statutReglementaire` → retour à l'état non contraint.
 *   2. Cumul / retrait MULTI (OR intra-axe) de ces mêmes axes.
 *   3. Indépendance BORNE `annee` ⊥ SET `selectedAnnees` + clamp/swap des bornes inversées.
 *   4. `taxo` single : REMPLACE la branche, ne cumule JAMAIS (≠ `listeRouge`/`statutReglementaire`).
 *   5. Sémantique de RESET fidèle au store (`reset()` → `resetFicheFilters()`) : l'état revient
 *      VIERGE (borne `annee` incluse → null), et le défaut admin (`adminDefaultAnneeDebut`)
 *      n'est PAS re-posé par le reset — il ne revient qu'à la ré-init vierge
 *      (`resolveInitialFicheFilters`), divergence ASSUMÉE vs territoire (ficheStore.ts §AC4).
 *
 * Réducteur PUR → AUCUN mock DB / navigateur / store. Toute matière est en mémoire.
 *
 * @story 18-0-matrice-couverture-filtres-fiche
 */
import { describe, it, expect } from 'vitest'
import {
  EMPTY_FICHE_FILTERS,
  reduceFicheFilterEvent,
  resetFicheFilters,
  resolveInitialFicheFilters,
  isFicheFilterEmpty,
  isFicheFilterUserEmpty,
} from '../filterEngine'
import type { FicheFilterState } from '../types'
import type { FicheFilterEvent } from '@/types/fiche'

// ─── Fabriques d'événements typées (parité avec filterEngine.test.ts) ────────────

const evMois = (value: number): FicheFilterEvent => ({ axis: 'temporal', value, source: 'audit' })
const evLieu = (value: string): FicheFilterEvent => ({ axis: 'geographic', value, source: 'audit' })
const evAnnee = (min: number | null, max: number | null): FicheFilterEvent => ({
  axis: 'annee',
  value: { min, max },
  source: 'audit',
})
const evAnneeSelect = (year: number): FicheFilterEvent => ({ axis: 'anneeSelect', value: year, source: 'audit' })
const evLR = (value: string): FicheFilterEvent => ({ axis: 'listeRouge', value, source: 'audit' })
const evRegl = (value: string): FicheFilterEvent => ({ axis: 'statutReglementaire', value, source: 'audit' })
const evGroupe = (value: string): FicheFilterEvent => ({ axis: 'groupe', value, source: 'audit' })
const evTaxo = (value: string | null, domain: string[]): FicheFilterEvent => ({
  axis: 'taxo',
  value,
  domain,
  source: 'audit',
})

/** Replie une séquence d'événements sur l'état initial vide (lecture compacte). */
function applyAll(events: FicheFilterEvent[]): FicheFilterState {
  return events.reduce<FicheFilterState>(reduceFicheFilterEvent, { ...EMPTY_FICHE_FILTERS })
}

// ─── 1+2. Axes discrets MULTI : idempotence double-clic + cumul/retrait ──────────
//
// Les TROIS axes `temporal` / `listeRouge` / `statutReglementaire` partagent la même
// primitive `toggleMultiValue` (mode `multi`) → mêmes invariants. On les audite en
// table pour prouver qu'AUCUN ne dérive (un seul comportement, trois câblages).

interface MultiAxisCase {
  nom: string
  field: keyof FicheFilterState
  ev: (v: never) => FicheFilterEvent
  a: number | string
  b: number | string
}

const MULTI_AXES: MultiAxisCase[] = [
  { nom: 'temporal (mois)', field: 'temporal', ev: evMois as never, a: 5, b: 6 },
  { nom: 'listeRouge', field: 'listeRouge', ev: evLR as never, a: 'VU', b: 'EN' },
  { nom: 'statutReglementaire', field: 'statutReglementaire', ev: evRegl as never, a: 'protege', b: 'znieff' },
]

describe.each(MULTI_AXES)('axe multi « $nom » — toggle discret (audit 18-0)', ({ field, ev, a, b }) => {
  const mk = ev as unknown as (v: number | string) => FicheFilterEvent

  it('pose une 1ʳᵉ valeur → scalaire', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, mk(a))
    expect(s[field]).toBe(a)
  })

  it('DOUBLE-clic de la même valeur → idempotent (retour null = axe non contraint)', () => {
    const s = applyAll([mk(a), mk(a)])
    expect(s[field]).toBeNull()
    expect(isFicheFilterEmpty(s)).toBe(true)
  })

  it('cumul MULTI (OR intra-axe) : 2 valeurs distinctes → tableau [a, b]', () => {
    const s = applyAll([mk(a), mk(b)])
    expect(s[field]).toEqual([a, b])
  })

  it('retrait sélectif d\'une valeur du cumul → revient au scalaire restant', () => {
    const s = applyAll([mk(a), mk(b), mk(a)])
    expect(s[field]).toBe(b) // primitive partagée : 1 élément restant → scalaire (pas [b])
  })

  it('retrait des DEUX valeurs → axe vidé (null)', () => {
    const s = applyAll([mk(a), mk(b), mk(a), mk(b)])
    expect(s[field]).toBeNull()
    expect(isFicheFilterEmpty(s)).toBe(true)
  })

  it('ne mute pas l\'état d\'entrée (pureté)', () => {
    const before: FicheFilterState = { ...EMPTY_FICHE_FILTERS }
    const snapshot = JSON.parse(JSON.stringify(before))
    reduceFicheFilterEvent(before, mk(a))
    expect(before).toEqual(snapshot)
  })
})

// ─── 3. Axe année : BORNE {min,max} ⊥ SET selectedAnnees ─────────────────────────

describe('axe année — borne {min,max} ET set selectedAnnees (audit 18-0)', () => {
  it('pose la borne {min,max} ; le SET reste vide (axes indépendants)', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, evAnnee(2000, 2010))
    expect(s.annee).toEqual({ min: 2000, max: 2010 })
    expect(s.selectedAnnees ?? []).toEqual([])
  })

  it('bornes inversées (min > max) → SWAP dans le réducteur (DR9, jamais de zéro-résultat)', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, evAnnee(2020, 1990))
    expect(s.annee).toEqual({ min: 1990, max: 2020 })
  })

  it('les deux bornes null → annee=null (axe non contraint)', () => {
    const s = applyAll([evAnnee(2000, 2010), evAnnee(null, null)])
    expect(s.annee).toBeNull()
  })

  it('SET : empile des années NON-CONTIGUËS (impossible avec une borne {min,max})', () => {
    const s = applyAll([evAnneeSelect(2021), evAnneeSelect(2018)])
    expect(s.selectedAnnees).toEqual([2021, 2018])
  })

  it('SET : re-clic retire l\'année (toggle) ; reste un tableau', () => {
    const s = applyAll([evAnneeSelect(2020), evAnneeSelect(2021), evAnneeSelect(2020)])
    expect(s.selectedAnnees).toEqual([2021]) // tableau, JAMAIS le scalaire 2021
  })

  it('BORNE et SET coexistent SANS interférence (un clic SET ne touche pas la borne)', () => {
    const s = applyAll([evAnnee(2010, null), evAnneeSelect(2012), evAnneeSelect(2015)])
    expect(s.annee).toEqual({ min: 2010, max: null })
    expect(s.selectedAnnees).toEqual([2012, 2015])
  })

  it('un clic borne ne vide PAS un SET déjà posé (et inversement)', () => {
    const withSet = applyAll([evAnneeSelect(2012)])
    const next = reduceFicheFilterEvent(withSet, evAnnee(2000, 2005))
    expect(next.selectedAnnees).toEqual([2012])
    expect(next.annee).toEqual({ min: 2000, max: 2005 })
  })
})

// ─── 4. Axe taxo single : REMPLACE, ne cumule JAMAIS ─────────────────────────────

const TAXO_DOMAIN = ['Vulpes vulpes', 'Canis lupus', 'Lanius collurio']

describe('axe taxo single — remplacement de branche (audit 18-0)', () => {
  it('pose un sous-groupe → string[] à 1 élément (jamais scalaire nu)', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, evTaxo('Vulpes vulpes', TAXO_DOMAIN))
    expect(s.taxo).toEqual(['Vulpes vulpes'])
  })

  it('clic d\'un AUTRE sous-groupe → REMPLACE (jamais cumul, contraste avec listeRouge)', () => {
    const s = applyAll([evTaxo('Vulpes vulpes', TAXO_DOMAIN), evTaxo('Canis lupus', TAXO_DOMAIN)])
    expect(s.taxo).toEqual(['Canis lupus']) // PAS ['Vulpes vulpes','Canis lupus']
  })

  it('re-clic de la valeur active → retour au défaut « tout le périmètre » (null)', () => {
    const s = applyAll([evTaxo('Vulpes vulpes', TAXO_DOMAIN), evTaxo('Vulpes vulpes', TAXO_DOMAIN)])
    expect(s.taxo).toBeNull()
  })

  it('valeur HORS-domaine (deep-link malformé) → défaut null (anti-zéro DANS le réducteur)', () => {
    const s = reduceFicheFilterEvent({ ...EMPTY_FICHE_FILTERS }, evTaxo('Genre bidon', TAXO_DOMAIN))
    expect(s.taxo).toBeNull()
  })

  it('contraste de mode : 2 clics LR distincts CUMULENT là où taxo REMPLACE', () => {
    const lr = applyAll([evLR('VU'), evLR('EN')])
    const taxo = applyAll([evTaxo('Vulpes vulpes', TAXO_DOMAIN), evTaxo('Canis lupus', TAXO_DOMAIN)])
    expect(lr.listeRouge).toEqual(['VU', 'EN']) // multi
    expect(taxo.taxo).toEqual(['Canis lupus']) // single
  })
})

// ─── 5. Reset : sémantique fidèle au store (resetFicheFilters) + défaut admin ────
//
// Le store fiche (`ficheStore.ts`) câble `reset()` sur `resetFicheFilters()` et CONSERVE
// `adminDefaultAnneeDebut` en état SANS le re-poser dans les filtres (divergence assumée
// vs territoire). On audite la VÉRITÉ du code, pas un comportement supposé : le reset rend
// l'état VIERGE (borne incluse) ; le défaut admin ne réapparaît qu'à la ré-init vierge.

describe('reset — état vierge + sort du défaut admin (audit 18-0)', () => {
  const PLEINEMENT_FILTRE: FicheFilterState = {
    temporal: [5, 6],
    geographic: '80004',
    annee: { min: 2000, max: 2010 },
    selectedAnnees: [2018, 2021],
    taxo: ['Vulpes vulpes'],
    listeRouge: ['VU'],
    statutReglementaire: ['protege'],
  }

  it('depuis un état PLEINEMENT filtré (7 axes) → tout revient vierge', () => {
    // garde-fou : l'état de départ est bien non vide sur les 7 axes
    expect(isFicheFilterEmpty(PLEINEMENT_FILTRE)).toBe(false)
    const reset = resetFicheFilters()
    expect(reset).toEqual({
      temporal: null,
      geographic: null,
      annee: null,
      selectedAnnees: [],
      taxo: null,
      listeRouge: null,
      statutReglementaire: null,
      groupe: null, // story 18-9
      excludeIncompleteYear: true, // story 18-29 (défaut sûr ; le store réinjecte le flag admin)
      perimetreEspece: 'seule', // story backlog-fiche-espece-perimetre-sous-especes
    })
    expect(isFicheFilterEmpty(reset)).toBe(true)
  })

  it('reset NE re-pose PAS le défaut admin dans la borne (divergence assumée vs territoire)', () => {
    // Même si une fiche a un défaut admin « depuis 2010 », le reset rend annee=null :
    // le store conserve adminDefaultAnneeDebut À PART, hors du payload de reset.
    const reset = resetFicheFilters()
    expect(reset.annee).toBeNull()
  })

  it('le défaut admin ne réapparaît qu\'à la RÉ-INIT vierge (resolveInitialFicheFilters)', () => {
    const reInit = resolveInitialFicheFilters({ defautAnneeDebut: 2010 })
    expect(reInit.annee).toEqual({ min: 2010, max: null })
  })

  it('après reset, la garde donneesLimitees neutralise toujours le défaut admin retenu (AC5)', () => {
    // L'état reset est lu comme « vierge du point de vue utilisateur » quel que soit le défaut
    // admin encore retenu côté store → la fiche ne bascule pas en <DonneesLimitees> à tort.
    const reset = resetFicheFilters()
    expect(isFicheFilterUserEmpty(reset, 2010)).toBe(true)
    expect(isFicheFilterUserEmpty(reset, null)).toBe(true)
  })

  it('reset retourne un NOUVEL objet mutable (jamais la constante figée EMPTY_FICHE_FILTERS)', () => {
    expect(resetFicheFilters()).not.toBe(EMPTY_FICHE_FILTERS)
    expect(Object.isFrozen(resetFicheFilters())).toBe(false)
  })
})

// ─── 6. AND inter-axes : les 7 axes coexistent (intersection complète) ───────────

describe('8 axes simultanés — AND inter-axes (audit 18-0, +groupe 18-9)', () => {
  it('empiler un événement par axe construit un état complet sans écrasement croisé', () => {
    const s = applyAll([
      evMois(5),
      evLieu('80004'),
      evAnnee(2000, 2010),
      evAnneeSelect(2018),
      evTaxo('Vulpes vulpes', TAXO_DOMAIN),
      evLR('VU'),
      evRegl('protege'),
      evGroupe('Mammifères'),
    ])
    expect(s).toEqual({
      temporal: 5,
      geographic: '80004',
      annee: { min: 2000, max: 2010 },
      selectedAnnees: [2018],
      taxo: ['Vulpes vulpes'],
      taxoCol: null, // story 18-9 : chemin dropdown (pas de col) → colonne par défaut
      listeRouge: 'VU',
      statutReglementaire: 'protege',
      groupe: 'Mammifères', // story 18-9
      excludeIncompleteYear: true, // story 18-29 : préservé à travers les réducteurs (spread `...state`)
      perimetreEspece: 'seule', // story backlog-fiche-espece-perimetre-sous-especes (défaut préservé)
    })
    expect(isFicheFilterEmpty(s)).toBe(false)
  })

  it('un axe inconnu (non routé) renvoie l\'état INCHANGÉ (garde par défaut du switch)', () => {
    const base = applyAll([evMois(5)])
    // Axe hors union (deep-link/événement malformé) — cast volontaire pour prouver la
    // branche `return state` finale du switch (garde par défaut). Pas de @ts-expect-error
    // (esbuild ne l'enforce pas au runtime ; le cast est explicite et sûr).
    const evInconnu = { axis: 'inexistant', value: 1, source: 'audit' } as unknown as FicheFilterEvent
    const s = reduceFicheFilterEvent(base, evInconnu)
    expect(s).toBe(base) // même référence : aucune dérivation
  })
})
