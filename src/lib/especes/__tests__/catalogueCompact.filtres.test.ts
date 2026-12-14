// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-3-catalogue-statuts-annees` : les colonnes de filtre dans la
 * forme compacte (AC1, AC2, AC3, AC6, AC7).
 *
 * Ce que ces tests tiennent :
 *  - aller-retour exact, avec et sans les nouvelles colonnes, à travers JSON ;
 *  - ⛔ absent ≠ vide : un flux qui ne porte pas une colonne la rend `undefined` au décodage
 *    (filtre masqué), jamais `null` / `[]` (filtre qui dirait « aucune espèce ») ;
 *  - un flux SANS les colonnes est octet pour octet celui d'avant la story (instances non
 *    migrées, entrée de cache posée avant le déploiement) ;
 *  - AC7 : positions, dictionnaire de statuts, aucun nom de clé répété, `null` finaux retirés.
 */
import { describe, it, expect } from 'vitest'
import {
  CATALOGUE_FORME_VERSION,
  ESP_PREMIERE_ANNEE,
  ESP_DERNIERE_ANNEE,
  ESP_REGL,
  ESP_LR_PORTEES,
  encoderCatalogue,
  decoderCatalogue,
} from '../catalogueCompact'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

function mk(p: Partial<EspeceCatalogue> & { cd_ref: number }): EspeceCatalogue {
  return {
    cd_ref_sp: p.cd_ref,
    nom_valide: `Taxon ${p.cd_ref}`,
    nom_vern: null,
    group1_inpn: 'Vertébrés',
    group2_inpn: 'Oiseaux',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: null,
    famille: null,
    cd_ref_regne: 183,
    cd_ref_phylum: 184,
    cd_ref_classe: 185,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 10,
    nb_communes: 2,
    lr_categorie: null,
    lr_portee: null,
    lr_nb_statuts: 0,
    ...p,
  }
}

const PN = { cd_type_statut: 'PN', label: 'Protection nationale' }
const DO = { cd_type_statut: 'DO', label: 'Directive Oiseaux annexe I' }

/** Catalogue au schéma de la story : toutes les colonnes présentes. */
const COMPLET: EspeceCatalogue[] = [
  mk({
    cd_ref: 1,
    lr_categorie: 'VU', lr_portee: 'Nationale', lr_nb_statuts: 2,
    lr_portees: { nationale: 'VU', europeenne: 'LC', mondiale: null, regionale: [{ cd_sig: 'INSEER32', code: 'EN' }] },
    statuts_regl: [DO, PN],
    premiere_annee: 1990, derniere_annee: 2024,
  }),
  // Aucune LR, aucun statut : années seules.
  mk({ cd_ref: 2, lr_portees: null, statuts_regl: [], premiere_annee: 2001, derniere_annee: 2001 }),
  // Même statut PN que l'espèce 1 : une seule entrée de dictionnaire.
  mk({ cd_ref: 3, cd_ref_sp: null, lr_portees: { nationale: null, europeenne: null, mondiale: 'NT', regionale: [] }, statuts_regl: [PN], premiere_annee: null, derniere_annee: null }),
]

/** Catalogue d'avant la story : aucune des colonnes. */
const ANCIEN: EspeceCatalogue[] = [mk({ cd_ref: 1, lr_categorie: 'VU', lr_portee: 'Nationale', lr_nb_statuts: 1 }), mk({ cd_ref: 2 })]

describe('aller-retour', () => {
  it('rend exactement le catalogue d’entrée, à travers JSON (trajet réel)', () => {
    const transporte = JSON.parse(JSON.stringify(encoderCatalogue(COMPLET)))
    expect(decoderCatalogue(transporte)).toEqual(COMPLET)
  })

  it('sans les colonnes : les quatre clés sont ABSENTES au décodage (pas `null`, pas `[]`)', () => {
    const [a] = decoderCatalogue(JSON.parse(JSON.stringify(encoderCatalogue(ANCIEN))))
    for (const k of ['lr_portees', 'statuts_regl', 'premiere_annee', 'derniere_annee'] as const) {
      expect(k in a, k).toBe(false)
    }
  })

  it('INV-004 : `cd_ref_sp` traverse tel quel, `null` compris, à côté des nouvelles colonnes', () => {
    const d = decoderCatalogue(encoderCatalogue(COMPLET))
    expect(d.map((e) => e.cd_ref_sp)).toEqual([1, 2, null])
  })
})

describe('AC6 : absent ≠ vide, colonne par colonne', () => {
  it('un flux MIXTE (une ligne sans la colonne) replie sur « absent », jamais sur « vide »', () => {
    const mixte = [COMPLET[0], { ...COMPLET[1], statuts_regl: undefined }]
    const d = decoderCatalogue(encoderCatalogue(mixte))
    expect(d.every((e) => !('statuts_regl' in e))).toBe(true)
    // Les deux autres colonnes, entières, restent servies.
    expect(d[1].premiere_annee).toBe(2001)
    expect(d[0].lr_portees?.nationale).toBe('VU')
  })

  it('une entrée de cache d’AVANT le déploiement (forme v2 sans drapeaux) se lit, colonnes absentes', () => {
    const avant = JSON.parse(JSON.stringify(encoderCatalogue(ANCIEN)))
    delete avant.lp
    delete avant.an
    delete avant.rd
    const [a] = decoderCatalogue(avant)
    expect(a.cd_ref).toBe(1)
    expect('premiere_annee' in a).toBe(false)
  })

  it('les drapeaux du flux disent ce qu’il porte', () => {
    const p = encoderCatalogue(COMPLET)
    expect(p.lp).toBe(true)
    expect(p.an).toBe(true)
    expect(p.rd).toEqual([['DO', 'Directive Oiseaux annexe I'], ['PN', 'Protection nationale']])
    // Absents : les clés ne sont pas émises du tout (voir le test « octet pour octet »).
    const q = encoderCatalogue(ANCIEN)
    expect('lp' in q).toBe(false)
    expect('an' in q).toBe(false)
    expect('rd' in q).toBe(false)
  })
})

describe('AC7 : forme compacte : positions, dictionnaire, aucun poids mort', () => {
  it('la version de forme ne change pas : l’ajout est rétrocompatible (positions de queue)', () => {
    expect(encoderCatalogue(COMPLET).v).toBe(CATALOGUE_FORME_VERSION)
    expect(CATALOGUE_FORME_VERSION).toBe(2)
  })

  it('un flux sans les colonnes est OCTET POUR OCTET celui d’avant la story', () => {
    const p = encoderCatalogue(ANCIEN)
    expect(p.e.every((row) => row.length === 10)).toBe(true)
    expect(JSON.stringify(p)).toBe(JSON.stringify({ v: 2, sp: true, l: p.l, e: p.e }))
  })

  it('positions : années, statuts indexés dans le dictionnaire, LR par portée', () => {
    const p = encoderCatalogue(COMPLET)
    const [r1] = p.e
    expect(r1[ESP_PREMIERE_ANNEE]).toBe(1990)
    expect(r1[ESP_DERNIERE_ANNEE]).toBe(2024)
    expect(r1[ESP_REGL]).toEqual([0, 1])
    expect(r1[ESP_LR_PORTEES]).toEqual(['VU', 'LC', null, [['INSEER32', 'EN']]])
  })

  it('les `null` finaux sont retirés : une espèce sans statut ne paie que ses années', () => {
    const p = encoderCatalogue(COMPLET)
    expect(p.e[1]).toHaveLength(ESP_DERNIERE_ANNEE + 1)
    // LR mondiale seule : le tuple de portées s'arrête à elle.
    expect(p.e[2][ESP_LR_PORTEES]).toEqual([null, null, 'NT'])
  })

  it('aucun nom de clé des nouvelles colonnes dans le flux', () => {
    const t = JSON.stringify(encoderCatalogue(COMPLET))
    for (const k of ['lr_portees', 'statuts_regl', 'premiere_annee', 'derniere_annee', 'nationale', 'cd_sig', 'label']) {
      expect(t.includes(`"${k}"`), k).toBe(false)
    }
  })

  it('le dictionnaire de statuts dédoublonne : PN porté par deux espèces, une entrée', () => {
    expect(encoderCatalogue(COMPLET).rd).toHaveLength(2)
  })

  it('témoin : au décodage, deux espèces partagent le MÊME objet statut (dictionnaire)', () => {
    const d = decoderCatalogue(JSON.parse(JSON.stringify(encoderCatalogue(COMPLET))))
    const pn1 = d[0].statuts_regl?.find((s) => s.cd_type_statut === 'PN')
    const pn3 = d[2].statuts_regl?.[0]
    expect(pn1).toBe(pn3)
  })
})

describe('échec BRUYANT', () => {
  it('un index de statut hors dictionnaire lève (jamais une espèce « non réglementée » en silence)', () => {
    const p = JSON.parse(JSON.stringify(encoderCatalogue(COMPLET)))
    p.e[0][ESP_REGL] = [0, 9]
    expect(() => decoderCatalogue(p)).toThrow(/statut/)
  })
})
