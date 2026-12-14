// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : le module pur de la surcouche.
 * Corps normalisé et clé de cache (AC3, AC4), validation serveur (AC1), jointure avec le
 * catalogue (AC5) : espèces absentes retirées, comptes remplacés, groupe replié.
 */
import { describe, expect, it } from 'vitest'
import {
  FILTRES_OBSERVATION_VIDES,
  analyserCorpsSurcouche,
  appliquerSurcouche,
  cleSurcouche,
  corpsSurcouche,
  filtreObservationActif,
  lireReponseSurcouche,
  type FiltresObservation,
  type ReponseSurcouche,
} from '../surcoucheObservations'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

function espece(cd: number, p: Partial<EspeceCatalogue> = {}): EspeceCatalogue {
  return {
    cd_ref: cd, cd_ref_sp: cd, nom_valide: `Taxon ${cd}`, nom_vern: null, group1_inpn: null, group2_inpn: null,
    regne: 'Animalia', phylum: null, classe: 'Aves', ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    nb_obs: 1000, nb_communes: 300,
    ...p,
  }
}

const filtres = (p: Partial<FiltresObservation>): FiltresObservation => ({ ...FILTRES_OBSERVATION_VIDES, ...p })
const reponse = (p: Partial<ReponseSurcouche>): ReponseSurcouche => ({ lignes: [], groupes: [], somme_lieux: false, ...p })

describe('corps et clé (AC3, AC4)', () => {
  it('sans axe d’observation : aucun corps, aucune clé, aucun filtre actif', () => {
    expect(corpsSurcouche(FILTRES_OBSERVATION_VIDES)).toBeNull()
    expect(cleSurcouche(null)).toBeNull()
    expect(filtreObservationActif(FILTRES_OBSERVATION_VIDES)).toBe(false)
  })

  it('un axe vide ne compte pas (lieu sans code)', () => {
    expect(corpsSurcouche(filtres({ lieu: { type: 'com', codes: [] } }))).toBeNull()
  })

  it('l’ordre des mois et des lieux est indifférent : même corps, même clé', () => {
    const a = corpsSurcouche(filtres({ mois: [5, 4, 4], lieu: { type: 'com', codes: ['80021', '02001'] } }))
    const b = corpsSurcouche(filtres({ mois: [4, 5], lieu: { type: 'com', codes: ['02001', '80021', '02001'] } }))
    expect(a).toEqual({ mois: [4, 5], type_lieu: 'com', lieux: ['02001', '80021'] })
    expect(cleSurcouche(a)).toBe(cleSurcouche(b))
  })

  it('deux états différents ont deux clés', () => {
    const a = cleSurcouche(corpsSurcouche(filtres({ anneeMin: 2020 })))
    const b = cleSurcouche(corpsSurcouche(filtres({ anneeMax: 2020 })))
    expect(a).not.toBe(b)
  })

  it('bornes croisées écartées, valeurs hors domaine ignorées', () => {
    expect(corpsSurcouche(filtres({ anneeMin: 2021, anneeMax: 2020 }))).toBeNull()
    expect(corpsSurcouche(filtres({ mois: [0, 13] }))).toBeNull()
    expect(corpsSurcouche(filtres({ anneeMin: 2015, mois: [13, 6] }))).toEqual({ annee_min: 2015, mois: [6] })
  })
})

describe('validation du corps (AC1)', () => {
  it('accepte un corps complet', () => {
    const r = analyserCorpsSurcouche({ annee_min: 2010, annee_max: 2020, mois: [5], type_lieu: 'znieff', lieux: ['220013', '220014'] })
    expect(r).toEqual({
      ok: true,
      requete: { anneeMin: 2010, anneeMax: 2020, mois: [5], lieu: { type: 'znieff', codes: ['220013', '220014'] } },
    })
  })

  it.each([
    ['un corps vide (AC3)', {}],
    ['un tableau', []],
    ['null', null],
    ['une clé inconnue', { mois: [5], type: 'com' }],
    ['un type_lieu hors liste', { type_lieu: 'region', lieux: ['32'] }],
    ['un type_lieu injecté', { type_lieu: "com'; DROP TABLE x; --", lieux: ['1'] }],
    ['des lieux sans type', { lieux: ['80021'] }],
    ['un type sans lieux', { type_lieu: 'com' }],
    ['un code de lieu hors alphabet', { type_lieu: 'com', lieux: ['80021', "1' OR '1'='1"] }],
    ['un mois 13', { mois: [5, 13] }],
    ['un mois non entier', { mois: ['5'] }],
    ['une année non entière', { annee_min: 2020.5 }],
    ['une année implausible', { annee_max: 99999 }],
    ['des bornes croisées', { annee_min: 2021, annee_max: 2020 }],
  ])('refuse %s', (_cas, corps) => {
    expect(analyserCorpsSurcouche(corps).ok).toBe(false)
  })

  it('refuse plus de 50 lieux', () => {
    const lieux = Array.from({ length: 51 }, (_, i) => String(10000 + i))
    expect(analyserCorpsSurcouche({ type_lieu: 'com', lieux }).ok).toBe(false)
  })

  it('ce que le client envoie, la route l’accepte (aller-retour du corps normalisé)', () => {
    const corps = corpsSurcouche(filtres({ anneeMin: 2015, mois: [6, 5], lieu: { type: 'pnr', codes: ['FR8000001'] } }))
    expect(analyserCorpsSurcouche(JSON.parse(JSON.stringify(corps))).ok).toBe(true)
  })
})

describe('lecture de la réponse', () => {
  it('écarte les lignes mal formées, jamais de NaN', () => {
    const r = lireReponseSurcouche({
      lignes: [[1, 1, 10, null], [2, null, 'x', null], ['3', 3, 4, 2], [4, 4, 5]],
      groupes: [[1, 7], [null, 3]],
      somme_lieux: true,
    })
    expect(r).toEqual({ lignes: [[1, 1, 10, null]], groupes: [[1, 7]], somme_lieux: true })
  })

  it('rend null sur une forme inattendue', () => {
    expect(lireReponseSurcouche({ lignes: 'x' })).toBeNull()
    expect(lireReponseSurcouche(null)).toBeNull()
  })
})

describe('jointure avec le catalogue (AC5)', () => {
  it('retire les espèces absentes et remplace les comptes, ordre conservé', () => {
    const catalogue = [espece(3), espece(1), espece(2)]
    const out = appliquerSurcouche(catalogue, reponse({ lignes: [[2, 2, 7, null], [3, 3, 4, null]] }))
    expect(out.map((e) => [e.cd_ref, e.nb_obs, e.nb_communes])).toEqual([[3, 4, null], [2, 7, null]])
  })

  it('jamais les comptes du catalogue : nb_communes absent reste null', () => {
    const out = appliquerSurcouche([espece(1)], reponse({ lignes: [[1, 1, 7, null]] }))
    expect(out[0].nb_communes).toBeNull()
    expect(out[0].nb_obs).toBe(7)
  })

  it('n’altère pas le catalogue reçu', () => {
    const catalogue = [espece(1)]
    appliquerSurcouche(catalogue, reponse({ lignes: [[1, 1, 7, 2]] }))
    expect(catalogue[0].nb_obs).toBe(1000)
  })

  it('catalogue replié : la ligne d’espèce porte le GROUPE (espèce + sous-espèces)', () => {
    // Représentant 10 (l'espèce) ; la sous-espèce 11 n'est pas une ligne du catalogue servi.
    const catalogue = [espece(10, { cd_ref_sp: 10 }), espece(20, { cd_ref_sp: null })]
    const out = appliquerSurcouche(
      catalogue,
      reponse({ lignes: [[10, 10, 5, 3], [11, 10, 2, 2], [20, null, 9, 4]], groupes: [[10, 4]] })
    )
    expect(out.map((e) => [e.cd_ref, e.nb_obs, e.nb_communes])).toEqual([[10, 7, 4], [20, 9, 4]])
  })

  it('représentant orphelin (sous-espèce sans espèce observée) : trouvé par son groupe', () => {
    const out = appliquerSurcouche([espece(11, { cd_ref_sp: 10 })], reponse({ lignes: [[11, 10, 2, null]] }))
    expect(out.map((e) => [e.cd_ref, e.nb_obs])).toEqual([[11, 2]])
  })

  it('communes du groupe : le compte distinct du serveur, jamais la somme des membres', () => {
    const out = appliquerSurcouche(
      [espece(10)],
      reponse({ lignes: [[10, 10, 5, 3], [11, 10, 2, 3]], groupes: [[10, 4]] })
    )
    expect(out[0].nb_communes).toBe(4)
  })

  it('catalogue non replié (deux lignes d’un même groupe) : jointure ligne à ligne', () => {
    const catalogue = [espece(10, { cd_ref_sp: 10 }), espece(11, { cd_ref_sp: 10 })]
    const out = appliquerSurcouche(catalogue, reponse({ lignes: [[10, 10, 5, 3], [11, 10, 2, 1]], groupes: [[10, 4]] }))
    expect(out.map((e) => [e.cd_ref, e.nb_obs, e.nb_communes])).toEqual([[10, 5, 3], [11, 2, 1]])
  })

  it('catalogue d’ancien schéma (cd_ref_sp absent) : jointure ligne à ligne', () => {
    const sansSp = { ...espece(10) }
    delete sansSp.cd_ref_sp
    const out = appliquerSurcouche([sansSp], reponse({ lignes: [[10, 10, 5, null], [11, 10, 2, null]] }))
    expect(out.map((e) => [e.cd_ref, e.nb_obs])).toEqual([[10, 5]])
  })

  it('surcouche vide : liste vide (aucune espèce sous ce filtre)', () => {
    expect(appliquerSurcouche([espece(1), espece(2)], reponse({}))).toEqual([])
  })
})
