// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-3-catalogue-statuts-annees` (AC1) : la Liste rouge d'une espèce
 * **par portée**, pour le filtre de l'accueil Espèce (story 5).
 *
 * Ce que ces tests tiennent :
 *  - chaque portée porte UNE catégorie, choisie par `classifyStatuts` (INV-007) : jamais un second
 *    lieu de sélection, donc jamais un filtre « LR nationale : LC » qui retiendrait une espèce dont
 *    la pilule et la fiche disent `VU` ;
 *  - la portée de la pilule et la même portée du filtre disent le MÊME code ;
 *  - la portée régionale ne porte que les régions COURANTES du tenant, chacune avec son `cd_sig`
 *    (cas franco-belge : plusieurs régions) ; « autre région » n'est jamais proposée ;
 *  - `null` = aucune Liste rouge exploitable, distinct de l'absence de colonne (`undefined`, route).
 */
import { describe, it, expect } from 'vitest'
import { lrParPorteeFromBdcRows, piluleLrFromBdcRows } from '@/lib/especeStatuts'
import type { LigneLrCandidate } from '@/lib/especeStatuts'
import { cleListeLr } from '@/lib/statutsNomenclature'

const l = (cd_type_statut: string, code_statut: string, cd_sig: string | null = null, extra: Partial<LigneLrCandidate> = {}): LigneLrCandidate => ({
  cd_type_statut,
  code_statut,
  cd_sig,
  regroupement_type: 'Liste rouge',
  ...extra,
})

describe('AC1 : une catégorie par portée', () => {
  it('nationale, européenne et mondiale sont lues séparément', () => {
    const r = lrParPorteeFromBdcRows([l('LRN', 'VU', 'TERFXFR'), l('LRE', 'NT', 'EUROPE'), l('LRM', 'LC', 'WORLD')])
    expect(r).toEqual({ nationale: 'VU', europeenne: 'NT', mondiale: 'LC', regionale: [] })
  })

  it('deux lignes de même portée : la GRAVITÉ tranche, comme pour la pilule (jamais l’ordre alphabétique)', () => {
    // Fuligule milouin, le cas d'INV-007 : LC et VU en Liste rouge nationale.
    const lignes = [l('LRN', 'LC', 'TERFXFR', { rq_statut: 'hivernant' }), l('LRN', 'VU', 'TERFXFR', { rq_statut: 'nicheur' })]
    expect(lrParPorteeFromBdcRows(lignes)?.nationale).toBe('VU')
    expect(lrParPorteeFromBdcRows([...lignes].reverse())?.nationale).toBe('VU')
  })

  it('la portée retenue par la pilule porte le MÊME code dans le filtre', () => {
    const lignes = [l('LRN', 'NT', 'TERFXFR'), l('LRN', 'EN', 'TERFXFR'), l('LRE', 'CR', 'EUROPE')]
    const pilule = piluleLrFromBdcRows(lignes, [], null)
    expect(pilule.portee).toBe('Nationale')
    expect(lrParPorteeFromBdcRows(lignes, [], null)?.nationale).toBe(pilule.categorie)
  })

  it('la Liste rouge PRÉFÉRÉE du tenant déplace le verdict de sa portée, comme celui de la pilule', () => {
    // Deux listes de portée européenne : sans préférence la gravité retient VU ; si le tenant
    // privilégie la seconde, la pilule dit LC, et le filtre européen doit dire LC aussi.
    const lignes = [l('LRE', 'VU', 'EUROPE'), l('LRE', 'LC', 'UE27')]
    expect(lrParPorteeFromBdcRows(lignes, [], null)?.europeenne).toBe('VU')
    const pref = cleListeLr({ cd_type_statut: 'LRE', cd_sig: 'UE27' })
    const pilule = piluleLrFromBdcRows(lignes, [], pref)
    expect(pilule.categorie).toBe('LC')
    expect(lrParPorteeFromBdcRows(lignes, [], pref)?.europeenne).toBe('LC')
  })

  it('une ligne à code VIDE n’est pas une catégorie (même règle que la pilule)', () => {
    expect(lrParPorteeFromBdcRows([l('LRN', '  ')])).toBeNull()
    expect(lrParPorteeFromBdcRows([l('LRN', ''), l('LRE', 'EN', 'EUROPE')])).toEqual({
      nationale: null, europeenne: 'EN', mondiale: null, regionale: [],
    })
  })

  it('normalise le code (espaces de `bpchar`, casse) : un filtre ne doit pas voir « VU » et « VU »', () => {
    expect(lrParPorteeFromBdcRows([l('LRN', ' vu ', 'TERFXFR')])?.nationale).toBe('VU')
  })

  it('une ligne qui n’est pas une Liste rouge est ignorée', () => {
    expect(lrParPorteeFromBdcRows([{ cd_type_statut: 'PN', code_statut: 'NAR3', regroupement_type: 'Protection' }])).toBeNull()
  })

  it('aucune ligne ⇒ `null`', () => {
    expect(lrParPorteeFromBdcRows(null)).toBeNull()
    expect(lrParPorteeFromBdcRows(undefined)).toBeNull()
    expect(lrParPorteeFromBdcRows([])).toBeNull()
  })
})

describe('AC1 : portée régionale : région courante du tenant, avec son code', () => {
  it('sans région de référence, aucune LRR n’est régionale-courante : la portée reste vide', () => {
    // Une base réelle aujourd'hui (`region_ref` non posé, story 0) : un filtre régional y rendrait zéro
    // espèce, il ne doit donc pas avoir de quoi se proposer.
    expect(lrParPorteeFromBdcRows([l('LRR', 'EN', 'INSEER32')])).toBeNull()
  })

  it('la LRR de la région courante porte son `cd_sig`', () => {
    expect(lrParPorteeFromBdcRows([l('LRR', 'EN', 'INSEER32')], ['INSEER32'])?.regionale).toEqual([
      { cd_sig: 'INSEER32', code: 'EN' },
    ])
  })

  it('une LRR d’une AUTRE région n’est jamais proposée', () => {
    const r = lrParPorteeFromBdcRows([l('LRR', 'EN', 'INSEER22'), l('LRN', 'LC', 'TERFXFR')], ['INSEER32'])
    expect(r?.regionale).toEqual([])
    expect(r?.nationale).toBe('LC')
  })

  it('cas franco-belge : deux régions courantes, une catégorie chacune, ordre stable', () => {
    const r = lrParPorteeFromBdcRows(
      [l('LRR', 'VU', 'BE-WAL'), l('LRR', 'NT', 'INSEER32'), l('LRR', 'CR', 'BE-WAL')],
      ['INSEER32', 'BE-WAL']
    )
    expect(r?.regionale).toEqual([
      { cd_sig: 'BE-WAL', code: 'CR' },
      { cd_sig: 'INSEER32', code: 'NT' },
    ])
  })

  it('le `cd_sig` est normalisé (espaces, casse) avant de regrouper', () => {
    const r = lrParPorteeFromBdcRows([l('LRR', 'VU', 'inseer32 '), l('LRR', 'EN', 'INSEER32')], ['INSEER32'])
    expect(r?.regionale).toEqual([{ cd_sig: 'INSEER32', code: 'EN' }])
  })
})
