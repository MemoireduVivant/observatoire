// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Identité de FILTRE d'un statut (story `backlog-statuts-s2`) — clé à trois champs, joker de
 * portée, sentinelle « sans statut », et les gardes qui empêchent l'axe de redevenir un code nu.
 *
 * Le filet de NON-RÉGRESSION du comportement vit ailleurs
 * (`src/lib/fiches/__tests__/statutsAxePortee.noRegression.test.ts`, T1) : ici on teste ce que
 * la story AJOUTE, là-bas ce qu'elle promet de ne pas casser.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  cleStatutFiltrable,
  parseStatutFiltrable,
  categorieDeCleStatut,
  porteeDeCleStatut,
  statutFiltrableMatch,
  statutFiltrableMatchAny,
  estCleSansStatutLr,
  CLE_SANS_STATUT_LR,
  STATUT_AXES,
  cleLigneStatut,
  SEPARATEUR_CLE,
  normaliserRegionRef,
  type StatutFiltrable,
  type StatutAffichable,
} from '../statutsNomenclature'

const VU_NATIONALE: StatutFiltrable = { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', categorie: 'VU' }
const VU_REGIONALE: StatutFiltrable = { cd_type_statut: 'LRR', cd_sig: 'INSEER32', categorie: 'VU' }
const VU_TOUTES_PORTEES: StatutFiltrable = { cd_type_statut: null, cd_sig: null, categorie: 'VU' }

// ---------------------------------------------------------------------------
// AC3 — l'union des champs filtrables est FERMÉE
// ---------------------------------------------------------------------------

describe('AC3 — trois axes de statut, et pas un de plus', () => {
  it('`STATUT_AXES` énumère EXACTEMENT les champs de `StatutFiltrable`', () => {
    expect([...STATUT_AXES].sort()).toEqual(['categorie', 'cd_sig', 'cd_type_statut'])
  })

  /**
   * ⚠️ La vraie garde d'AC3 est le `satisfies ReadonlyArray<StatutAxe & keyof StatutFiltrable>`
   * du module : ajouter `'rq_statut'` à `STATUT_AXES` **ne compile pas**. Un test d'exécution ne
   * peut pas le prouver (le compilateur, si) — ce qu'il PEUT prouver, c'est que personne n'a
   * contourné la garde en élargissant l'union en douce.
   */
  it('`rq_statut` et `cd_doc` ne sont PAS des axes de filtre (ils restent de l’affichage)', () => {
    expect(STATUT_AXES as readonly string[]).not.toContain('rq_statut')
    expect(STATUT_AXES as readonly string[]).not.toContain('cd_doc')
  })

  it('la garde de compilation est bien POSÉE dans la source (pas seulement racontée)', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/statutsNomenclature.ts'), 'utf8')
    // ⚠️ Le paramètre de type est ASSERTÉ, pas seulement le mot-clé : `ReadonlyArray<string>`
    // compile, laisse ce test vert et neutralise exactement la contrainte qu'il protège.
    expect(src).toMatch(
      /STATUT_AXES\s*=\s*\[[\s\S]*?\]\s*as const satisfies ReadonlyArray<\s*StatutAxe\s*&\s*keyof StatutFiltrable\s*>/,
    )
  })
})

// ---------------------------------------------------------------------------
// AC4 — la direction de l'extension porte la règle
// ---------------------------------------------------------------------------

describe('AC4 — `StatutAffichable` ÉTEND `StatutFiltrable`', () => {
  it('un affichable est assignable à un filtrable (le filtre est un SOUS-ENSEMBLE)', () => {
    const affichable: StatutAffichable = {
      cd_type_statut: 'LRN',
      cd_sig: 'TERFXFR',
      categorie: 'VU',
      rq_statut: 'D1 - Nicheur',
      cd_doc: '165208',
      millesime: '2016',
    }
    const filtrable: StatutFiltrable = affichable
    expect(cleStatutFiltrable(filtrable)).toBe('LRN|TERFXFR|VU')
  })

  it('la clé d’AFFICHAGE (4 champs) et la clé de FILTRE (3 champs) sont DEUX clés distinctes', () => {
    // Anas crecca : deux lignes nationales, même portée, même catégorie… mais deux populations.
    const nicheur = { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'D1 - Nicheur', cd_doc: 165208 }
    const hivernant = { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'Hivernant', cd_doc: 165208 }
    // L'affichage les distingue…
    expect(cleLigneStatut(nicheur)).not.toBe(cleLigneStatut(hivernant))
    // …le filtre, non : c'est le sens de « au moins une ligne LRN / France / VU ».
    const commun = { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', categorie: 'VU' }
    expect(cleStatutFiltrable(commun)).toBe('LRN|TERFXFR|VU')
  })
})

// ---------------------------------------------------------------------------
// Différé S1 — `cleLigneStatut` cessait de distinguer `null` de `''`
// ---------------------------------------------------------------------------

describe('différé S1 — l’identité d’affichage distingue « absent » de « vide »', () => {
  it('`rq_statut: null` et `rq_statut: ""` ne partagent PLUS la même identité', () => {
    const absent = cleLigneStatut({ cd_type_statut: 'LRM', cd_sig: 'WORLD', rq_statut: null, cd_doc: 434630 })
    const vide = cleLigneStatut({ cd_type_statut: 'LRM', cd_sig: 'WORLD', rq_statut: '', cd_doc: 434630 })
    expect(absent).not.toBe(vide)
  })

  it('le champ ABSENT reste un segment vide — jamais « null » ni « undefined »', () => {
    const cle = cleLigneStatut({ cd_type_statut: 'LRM', cd_sig: 'WORLD' })
    expect(cle).not.toMatch(/null|undefined/)
    expect(cle.split(SEPARATEUR_CLE)).toHaveLength(4)
  })

  it('le quadruplet reste injectif sur le cas canonique (Anas crecca, 3 lignes)', () => {
    const lignes = [
      { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'D1 - Nicheur', cd_doc: 165208 },
      { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'Hivernant', cd_doc: 31343 },
      { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'd - Visiteur', cd_doc: 31343 },
    ]
    expect(new Set(lignes.map(cleLigneStatut)).size).toBe(3)
  })
})

// ---------------------------------------------------------------------------
// AC1 — la clé de filtre : forme, aller-retour, robustesse
// ---------------------------------------------------------------------------

describe('AC1 — `cleStatutFiltrable` : forme canonique', () => {
  it('aucune portée contrainte ⇒ forme COURTE, byte-identique au code nu d’avant S2', () => {
    expect(cleStatutFiltrable(VU_TOUTES_PORTEES)).toBe('VU')
  })

  it('portée contrainte ⇒ forme LONGUE, lisible dans un lien partagé', () => {
    expect(cleStatutFiltrable(VU_NATIONALE)).toBe('LRN|TERFXFR|VU')
    expect(cleStatutFiltrable(VU_REGIONALE)).toBe('LRR|INSEER32|VU')
  })

  it('un seul des deux champs de portée ⇒ forme longue à segment vide', () => {
    expect(cleStatutFiltrable({ cd_type_statut: 'LRR', cd_sig: null, categorie: 'VU' })).toBe('LRR||VU')
    expect(cleStatutFiltrable({ cd_type_statut: null, cd_sig: 'EUROPE', categorie: 'VU' })).toBe('|EUROPE|VU')
  })

  it('trim + capitales : les `bpchar` padés de GeoNature ne fabriquent pas deux clés', () => {
    expect(cleStatutFiltrable({ cd_type_statut: 'LRN ', cd_sig: ' terfxfr', categorie: ' vu ' })).toBe(
      'LRN|TERFXFR|VU',
    )
  })

  it('catégorie absente ⇒ `null` : il n’y a rien à filtrer (jamais une clé vide qui a l’air posée)', () => {
    expect(cleStatutFiltrable({ cd_type_statut: 'LRN', cd_sig: 'TERFXFR', categorie: '' })).toBeNull()
    expect(cleStatutFiltrable({ cd_type_statut: null, cd_sig: null, categorie: '   ' })).toBeNull()
  })

  it('`CR*` traverse inchangé (il est déjà URL-safe) — pas d’échappement cosmétique', () => {
    expect(cleStatutFiltrable({ cd_type_statut: null, cd_sig: null, categorie: 'CR*' })).toBe('CR*')
  })

  it('le séparateur présent DANS une valeur est échappé (encodage injectif)', () => {
    const cle = cleStatutFiltrable({ cd_type_statut: 'A|B', cd_sig: 'C', categorie: 'VU' })
    expect(cle).toBe('A%7CB|C|VU')
    expect(parseStatutFiltrable(cle)).toEqual({ cd_type_statut: 'A|B', cd_sig: 'C', categorie: 'VU' })
  })
})

describe('AC1 — `parseStatutFiltrable` : aller-retour et refus honnêtes', () => {
  it.each([VU_NATIONALE, VU_REGIONALE, VU_TOUTES_PORTEES])('aller-retour fidèle (%o)', (s) => {
    expect(parseStatutFiltrable(cleStatutFiltrable(s))).toEqual(s)
  })

  it('la sentinelle « sans statut » n’est PAS un triplet', () => {
    expect(parseStatutFiltrable(CLE_SANS_STATUT_LR)).toBeNull()
    expect(estCleSansStatutLr(CLE_SANS_STATUT_LR)).toBe(true)
  })

  it.each(['', '   ', 'a|b', 'a|b|c|d', '||', 'LRN||'])('forme invalide ⇒ `null` (%s)', (cle) => {
    expect(parseStatutFiltrable(cle)).toBeNull()
  })

  it('une séquence `%` invalide (lien tronqué) ne fait pas exploser un réducteur pur', () => {
    expect(() => parseStatutFiltrable('LRN|%E0%A4%A|VU')).not.toThrow()
    expect(parseStatutFiltrable('LRN|%E0%A4%A|VU')?.categorie).toBe('VU')
  })
})

// ---------------------------------------------------------------------------
// AC6 — la sentinelle, et pourquoi elle ne peut pas collisionner
// ---------------------------------------------------------------------------

describe('AC6 — sentinelle « sans statut Liste Rouge »', () => {
  /**
   * ⚠️ Le cœur de la garde : la sentinelle est en MINUSCULES et la clé capitalise sa catégorie.
   * La collision n'est pas « improbable », elle est **impossible**. Ce test le prouve sur une
   * catégorie qui vaut littéralement la sentinelle.
   */
  it('aucune clé légitime ne peut valoir la sentinelle, même en la saisissant mot pour mot', () => {
    const cle = cleStatutFiltrable({ cd_type_statut: null, cd_sig: null, categorie: CLE_SANS_STATUT_LR })
    expect(cle).toBe('AUCUN')
    expect(cle).not.toBe(CLE_SANS_STATUT_LR)
    expect(estCleSansStatutLr(cle)).toBe(false)
  })

  it('la sentinelle est DISTINCTE du code UICN `NE` (qui est une évaluation réelle)', () => {
    const ne = cleStatutFiltrable({ cd_type_statut: 'LRN', cd_sig: 'TERFXFR', categorie: 'NE' })
    expect(ne).toBe('LRN|TERFXFR|NE')
    expect(statutFiltrableMatch(CLE_SANS_STATUT_LR, ne!)).toBe(false)
    expect(statutFiltrableMatch('NE', ne!)).toBe(true)
  })

  it('elle ne matche qu’elle-même', () => {
    expect(statutFiltrableMatch(CLE_SANS_STATUT_LR, CLE_SANS_STATUT_LR)).toBe(true)
    expect(statutFiltrableMatch(CLE_SANS_STATUT_LR, 'LRN|TERFXFR|VU')).toBe(false)
    expect(statutFiltrableMatch('VU', CLE_SANS_STATUT_LR)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// AC1 — le joker de portée : ce qui rend S2 no-op
// ---------------------------------------------------------------------------

describe('AC1 — `statutFiltrableMatch` : un champ `null` du FILTRE est non contraint', () => {
  const nationale = cleStatutFiltrable(VU_NATIONALE)!
  const regionale = cleStatutFiltrable(VU_REGIONALE)!

  it('un filtre « toutes portées » retient les DEUX portées (comportement d’avant S2)', () => {
    expect(statutFiltrableMatch('VU', nationale)).toBe(true)
    expect(statutFiltrableMatch('VU', regionale)).toBe(true)
  })

  it('un filtre qui NOMME sa portée ne retient qu’elle', () => {
    expect(statutFiltrableMatch(nationale, nationale)).toBe(true)
    expect(statutFiltrableMatch(nationale, regionale)).toBe(false)
  })

  it('la catégorie, elle, est TOUJOURS contrainte', () => {
    expect(statutFiltrableMatch('EN', nationale)).toBe(false)
    expect(statutFiltrableMatch('LRN||EN', nationale)).toBe(false)
  })

  it('contraindre le seul TYPE laisse les `cd_sig` libres (deux LRR d’un même tenant)', () => {
    const picardie = cleStatutFiltrable({ cd_type_statut: 'LRR', cd_sig: 'INSEER22', categorie: 'VU' })!
    expect(statutFiltrableMatch('LRR||VU', regionale)).toBe(true)
    expect(statutFiltrableMatch('LRR||VU', picardie)).toBe(true)
    expect(statutFiltrableMatch('LRR||VU', nationale)).toBe(false)
  })

  /**
   * ⚠️ L'asymétrie qui compte. Si la LIGNE jouait aussi le joker, un référentiel qui ne remplit
   * pas `cd_type_statut` ferait apparaître ses espèces sous **toutes** les portées — sans
   * erreur, sans test rouge, avec des badges plausibles. C'est exactement la silhouette de la
   * faute que C2 a mesurée (111 espèces), un cran plus bas.
   */
  it('un champ `null` de la LIGNE, lui, ne joue AUCUN joker', () => {
    const sansPortee = cleStatutFiltrable(VU_TOUTES_PORTEES)!
    expect(statutFiltrableMatch(nationale, sansPortee)).toBe(false)
    expect(statutFiltrableMatch('VU', sansPortee)).toBe(true)
  })

  it('OR intra-axe : `statutFiltrableMatchAny` suffit qu’UN filtre retienne', () => {
    expect(statutFiltrableMatchAny(['EN', 'VU'], nationale)).toBe(true)
    expect(statutFiltrableMatchAny(['EN', 'CR'], nationale)).toBe(false)
    expect(statutFiltrableMatchAny([], nationale)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// AC5 — de quoi le chip a besoin pour dire sa portée
// ---------------------------------------------------------------------------

describe('AC5 — projections lues par les surfaces', () => {
  it('`categorieDeCleStatut` rend la catégorie, quelle que soit la forme de la clé', () => {
    expect(categorieDeCleStatut('VU')).toBe('VU')
    expect(categorieDeCleStatut('LRN|TERFXFR|VU')).toBe('VU')
    expect(categorieDeCleStatut(CLE_SANS_STATUT_LR)).toBeNull()
    expect(categorieDeCleStatut(null)).toBeNull()
  })

  it('`porteeDeCleStatut` nomme la portée, et rend `null` quand le filtre n’en contraint aucune', () => {
    const region = normaliserRegionRef(['INSEER32'])
    expect(porteeDeCleStatut('LRN|TERFXFR|VU', region)).toBe('nationale')
    expect(porteeDeCleStatut('LRR|INSEER32|VU', region)).toBe('regionale-courante')
    expect(porteeDeCleStatut('LRR|INSEER22|VU', region)).toBe('regionale-autre')
    expect(porteeDeCleStatut('LRE|EUROPE|VU', region)).toBe('europeenne')
  })

  /**
   * ⚠️ « Le filtre ne contraint pas la portée » (`null`) et « la portée n'a pas été
   * identifiée » (`'inconnue'`) sont deux choses opposées. Les confondre ferait afficher
   * « Portée non identifiée » sur un filtre qui les accepte toutes.
   */
  it('« toutes portées » (`null`) ≠ portée `inconnue` (valeur nommée)', () => {
    expect(porteeDeCleStatut('VU')).toBeNull()
    expect(porteeDeCleStatut('LRW|WALLONIE|VU')).toBe('inconnue')
  })
})
