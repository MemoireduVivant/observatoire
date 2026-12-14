// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-6-tri-liste` : les comparateurs de la liste de l'accueil Espèce.
 * Un test par tri (AC1), les valeurs absentes en dernier, le départage par `cd_ref` (AC3) et les
 * comptes de la surcouche (AC4).
 */
import { describe, expect, it, vi } from 'vitest'

// Une surcharge éditoriale pour le tri alphabétique (série `backlog-noms-fr`, suite « tris »).
vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return { ...reel, SURCHARGES_ESPECES_FR: { 10502: 'Lucane cerf-volant' } }
})

import { comparateurTri, triEffectif, trisOfferts } from '../triListeEspeces'
import { appliquerSurcouche, type ReponseSurcouche } from '../surcoucheObservations'
import { TRIS_ACCUEIL } from '../filtresAccueilUrl'
import type { EspeceCatalogue, LrParPortee } from '@/types/espece-catalogue'

const lr = (p: Partial<LrParPortee>): LrParPortee => ({ nationale: null, europeenne: null, mondiale: null, regionale: [], ...p })

function espece(cd: number, p: Partial<EspeceCatalogue> = {}): EspeceCatalogue {
  return {
    cd_ref: cd, cd_ref_sp: cd, nom_valide: `Taxon ${cd}`, nom_vern: null, group1_inpn: null, group2_inpn: null,
    regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    nb_obs: 1, nb_communes: 1,
    ...p,
  }
}

const ids = (l: EspeceCatalogue[]) => l.map((e) => e.cd_ref)
const trier = (l: EspeceCatalogue[], cmp: ReturnType<typeof comparateurTri>) => ids([...l].sort(cmp))

describe('observations (défaut) : décroissant', () => {
  it('le plus observé d’abord, départage par cd_ref', () => {
    const l = [espece(3, { nb_obs: 5 }), espece(1, { nb_obs: 10 }), espece(2, { nb_obs: 5 })]
    expect(trier(l, comparateurTri('observations'))).toEqual([1, 2, 3])
  })
})

describe('communes : croissant, les plus localisées d’abord', () => {
  it('trie par nb_communes croissant, départage par cd_ref', () => {
    const l = [espece(4, { nb_communes: 30 }), espece(2, { nb_communes: 2 }), espece(1, { nb_communes: 2 }), espece(3, { nb_communes: 7 })]
    expect(trier(l, comparateurTri('communes'))).toEqual([1, 2, 3, 4])
  })

  it('zéro commune rattachée va en dernier : ce n’est pas « la plus localisée »', () => {
    const l = [espece(1, { nb_communes: 0 }), espece(2, { nb_communes: 5 }), espece(3, { nb_communes: 1 })]
    expect(trier(l, comparateurTri('communes'))).toEqual([3, 2, 1])
  })
})

describe('dernière observation : la plus ancienne d’abord', () => {
  it('année croissante, année absente en dernier (null comme colonne absente)', () => {
    const l = [
      espece(1, { derniere_annee: 2024 }),
      espece(2, { derniere_annee: null }),
      espece(3, { derniere_annee: 1998 }),
      espece(4),
      espece(5, { derniere_annee: 1998 }),
    ]
    expect(trier(l, comparateurTri('derniere_observation'))).toEqual([3, 5, 1, 2, 4])
  })
})

describe('gravité Liste rouge : CR d’abord', () => {
  it('sans filtre LR : la catégorie de la pilule de la card, espèce non évaluée en dernier', () => {
    const l = [
      espece(1, { lr_categorie: 'LC' }),
      espece(2, { lr_categorie: null }),
      espece(3, { lr_categorie: 'CR' }),
      espece(4, { lr_categorie: 'VU' }),
      espece(5),
      espece(6, { lr_categorie: 'NE' }),
      espece(7, { lr_categorie: 'CR' }),
    ]
    expect(trier(l, comparateurTri('liste_rouge'))).toEqual([3, 7, 4, 1, 6, 2, 5])
  })

  it('sous filtre LR : la catégorie de la PORTÉE active, pas celle de la pilule', () => {
    const l = [
      espece(1, { lr_categorie: 'CR', lr_portees: lr({ nationale: 'LC', europeenne: 'CR' }) }),
      espece(2, { lr_categorie: 'LC', lr_portees: lr({ nationale: 'EN' }) }),
      espece(3, { lr_categorie: 'EN', lr_portees: null }),
    ]
    const cmp = comparateurTri('liste_rouge', { lr: { portee: 'nationale', region: null } })
    expect(trier(l, cmp)).toEqual([2, 1, 3])
  })

  it('portée régionale sans région désignée : la plus grave de ses régions courantes', () => {
    const l = [
      espece(1, { lr_portees: lr({ regionale: [{ cd_sig: 'INSEER22', code: 'NT' }, { cd_sig: 'INSEER32', code: 'EN' }] }) }),
      espece(2, { lr_portees: lr({ regionale: [{ cd_sig: 'INSEER32', code: 'VU' }] }) }),
    ]
    expect(trier(l, comparateurTri('liste_rouge', { lr: { portee: 'regionale', region: null } }))).toEqual([1, 2])
    expect(trier(l, comparateurTri('liste_rouge', { lr: { portee: 'regionale', region: 'INSEER22' } }))).toEqual([1, 2])
    // Région désignée où l'espèce 2 n'est pas évaluée : elle passe en dernier.
    expect(trier([l[1], l[0]], comparateurTri('liste_rouge', { lr: { portee: 'regionale', region: 'INSEER22' } }))).toEqual([1, 2])
  })
})

describe('alphabétique : nom vernaculaire, repli sur le nom valide', () => {
  it('compare à la française (accents, casse), repli sur le nom valide', () => {
    const l = [
      espece(1, { nom_vern: 'Mésange bleue' }),
      espece(2, { nom_vern: null, nom_valide: 'Abax parallelepipedus' }),
      espece(3, { nom_vern: 'merle noir' }),
      espece(4, { nom_vern: '  ', nom_valide: 'Zygaena' }),
      espece(5, { nom_vern: 'Écureuil roux' }),
    ]
    expect(trier(l, comparateurTri('alphabetique'))).toEqual([2, 5, 3, 1, 4])
  })

  it('noms égaux : départage par cd_ref ; sans aucun nom : en dernier', () => {
    const l = [espece(9, { nom_vern: 'Pie' }), espece(3, { nom_vern: 'Pie' }), espece(1, { nom_vern: null, nom_valide: null })]
    expect(trier(l, comparateurTri('alphabetique'))).toEqual([3, 9, 1])
  })
})

describe('alphabétique : le nom que la card montre (série backlog-noms-fr, suite « tris »)', () => {
  it('trie sur le nom principal, pas sur la liste brute : le latin départage deux titres identiques', () => {
    // Brut : « Pie » < « Pie, Agasse » ; les deux cards titrent « Pie », le latin les départage.
    const l = [espece(1, { nom_vern: 'Pie', nom_valide: 'Zus zus' }), espece(2, { nom_vern: 'Pie, Agasse', nom_valide: 'Aus aus' })]
    expect(trier(l, comparateurTri('alphabetique'))).toEqual([2, 1])
  })

  it('la surcharge éditoriale est le titre de la card : elle range l’espèce', () => {
    const l = [espece(10502, { nom_vern: 'Abeille factice', nom_valide: 'Lucanus cervus' }), espece(7, { nom_vern: 'Bourdon terrestre' })]
    expect(trier(l, comparateurTri('alphabetique'))).toEqual([7, 10502])
  })

  it('l’article postposé ne range pas l’espèce sous la parenthèse', () => {
    const l = [espece(1, { nom_vern: 'Merle noir' }), espece(2, { nom_vern: '(La), Zygène' })]
    expect(trier(l, comparateurTri('alphabetique'))).toEqual([1, 2])
  })
})

describe('AC3 : ordre déterministe sur tous les tris', () => {
  it.each(TRIS_ACCUEIL)('%s : deux espèces identiques sauf le cd_ref sortent par cd_ref, quel que soit l’ordre d’entrée', (tri) => {
    const a = espece(2)
    const b = espece(1)
    expect(trier([a, b], comparateurTri(tri))).toEqual([1, 2])
    expect(trier([b, a], comparateurTri(tri))).toEqual([1, 2])
  })
})

describe('AC4 : sous filtre d’observation, les comptes de la surcouche (story 7)', () => {
  // La liste reçoit le catalogue SOUS OBSERVATION : lignes présentes, comptes de la surcouche.
  const l = [espece(1, { nb_obs: 1000, nb_communes: 1 }), espece(2, { nb_obs: 1, nb_communes: 50 }), espece(3, { nb_obs: 500, nb_communes: 3 })]
  // Catalogue replié : les communes d'une espèce viennent de la ligne de son GROUPE (lieu communal).
  const reponse = (lignes: ReponseSurcouche['lignes'], groupes: ReponseSurcouche['groupes'] = []): ReponseSurcouche => ({
    lignes,
    groupes,
    somme_lieux: false,
  })

  it('observations : les comptes de la surcouche, jamais ceux du catalogue ; espèce absente retirée', () => {
    const obs = appliquerSurcouche(l, reponse([[1, 1, 2, 9], [2, 2, 40, 1]]))
    expect(trier(obs, comparateurTri('observations'))).toEqual([2, 1])
  })

  it('communes : idem, un compte de communes absent (lieu non communal) en dernier', () => {
    const avecCommunes = appliquerSurcouche(l, reponse([[1, 1, 2, 9], [2, 2, 40, 1]], [[1, 9], [2, 1]]))
    expect(trier(avecCommunes, comparateurTri('communes'))).toEqual([2, 1])
    const sansCommunes = appliquerSurcouche(l, reponse([[1, 1, 2, 9], [2, 2, 40, null], [3, 3, 7, 4]], [[1, 9], [3, 4]]))
    expect(trier(sansCommunes, comparateurTri('communes'))).toEqual([3, 1, 2])
  })
})

describe('triEffectif (AC2)', () => {
  it('rend le tri du store quand l’admin l’active, le défaut sinon', () => {
    expect(triEffectif('communes', ['tri'])).toBe('communes')
    expect(triEffectif('communes', ['regne'])).toBe('observations')
    expect(triEffectif('communes', undefined)).toBe('observations')
  })

  it('une valeur hors domaine rend le défaut', () => {
    expect(triEffectif('nimporte', ['tri'])).toBe('observations')
    expect(triEffectif(null, ['tri'])).toBe('observations')
  })

  it('un tri que le catalogue ne permet pas rend le défaut', () => {
    expect(triEffectif('derniere_observation', ['tri'], ['observations', 'communes'])).toBe('observations')
    expect(triEffectif('communes', ['tri'], ['observations', 'communes'])).toBe('communes')
  })
})

describe('trisOfferts : ce que le catalogue permet de trier', () => {
  it('les cinq tris quand le flux porte les années', () => {
    expect(trisOfferts([espece(1, { premiere_annee: 2001, derniere_annee: 2020 })])).toEqual(TRIS_ACCUEIL)
  })

  it('sans la colonne des années (VM pas rebâtie) : pas de tri par dernière observation', () => {
    // Il rangerait tout par cd_ref en silence, sous un libellé qui promet « non revues ».
    expect(trisOfferts([espece(1)])).toEqual(['observations', 'communes', 'liste_rouge', 'alphabetique'])
  })

  it('colonne présente mais vide (null) : le tri reste offert, les années absentes vont en dernier', () => {
    expect(trisOfferts([espece(1, { premiere_annee: null, derniere_annee: null })])).toContain('derniere_observation')
  })
})
