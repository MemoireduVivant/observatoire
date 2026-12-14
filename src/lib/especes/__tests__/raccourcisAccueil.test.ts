// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` : les raccourcis de l'accueil Espèce, module
 * pur. Une table par raccourci (traduction raccourci → filtre), disponibilité (AC4), gestes (AC2),
 * arrivée par l'adresse (AC5).
 */
import { describe, it, expect } from 'vitest'
import type { EspeceCatalogue, StatutReglementaireCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import {
  RACCOURCIS_FILTRE,
  basculerRaccourciFiltre,
  especeRetenueRaccourci,
  especeRetenueRaccourcis,
  estStatutEee,
  libellePiluleRaccourci,
  maintenantDepuis,
  moisAdmisParRaccourci,
  nbEspecesRaccourci,
  raccourciActif,
  raccourcisActives,
  raccourcisProposes,
  resoudreRaccourcisArrivee,
  retirerRaccourciFiltre,
  seuilsRaccourcis,
  titrePastilleRaccourci,
  type FiltreRaccourcis,
  type RaccourciFiltre,
} from '../raccourcisAccueil'
import { PARAMETRES_RACCOURCIS_DEFAUT } from '../raccourcisParametres'
import { DEFINITION_PATRIMONIALE_DEFAUT } from '@/lib/patrimoniale'

const regl = (cd_type_statut: string, label = `Libellé ${cd_type_statut}`): StatutReglementaireCatalogue => ({ cd_type_statut, label })

const ligne = (p: Partial<EspeceCatalogue>): EspeceCatalogue =>
  ({
    cd_ref: 1, cd_ref_sp: 1, nom_valide: 'x', nom_vern: null, group1_inpn: null, nb_obs: 10, nb_communes: 1,
    regne: 'Animalia', phylum: null, classe: null, ordre: null, famille: null, group2_inpn: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    lr_categorie: null, lr_portees: null, statuts_regl: [], premiere_annee: 1990, derniere_annee: 2020,
    ...p,
  }) as EspeceCatalogue

// 2026, N = 10 et 2 : non revues = dernière avant 2016, nouvelles = première depuis 2024.
const MAINTENANT = { annee: 2026, mois: 10 }
const SEUILS = seuilsRaccourcis(MAINTENANT, PARAMETRES_RACCOURCIS_DEFAUT)

describe('seuils (AC3)', () => {
  it('année courante moins N, défauts 10 et 2', () => {
    expect(SEUILS).toEqual({ derniereAvant: 2016, premiereDepuis: 2024, patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT })
    const def = { categoriesLr: new Set(['CR']), protection: false }
    // La définition patrimoniale voyage avec les seuils, telle que la page l'a résolue.
    expect(seuilsRaccourcis(MAINTENANT, { nNonRevues: 25, nNouvelles: 5, patrimoniale: def })).toEqual({
      derniereAvant: 2001,
      premiereDepuis: 2021,
      patrimoniale: def,
    })
  })

  it("l'instant vient de l'horloge passée, mois 1 à 12", () => {
    expect(maintenantDepuis(new Date(2026, 0, 15))).toEqual({ annee: 2026, mois: 1 })
    expect(maintenantDepuis(new Date(2026, 11, 31))).toEqual({ annee: 2026, mois: 12 })
  })
})

describe('traduction raccourci → filtre, une table par raccourci (AC3)', () => {
  const retenue = (id: RaccourciFiltre, p: Partial<EspeceCatalogue>) => especeRetenueRaccourci(ligne(p), id, SEUILS)

  it.each([
    ['VU, non protégée', { lr_categorie: 'VU' }, true],
    ['CR', { lr_categorie: 'CR' }, true],
    ['EN', { lr_categorie: 'EN' }, true],
    ['NT', { lr_categorie: 'NT' }, true],
    // D-LR3 : DD hors du défaut, les disparues dedans.
    ['DD, non protégée', { lr_categorie: 'DD' }, false],
    ['RE, non protégée', { lr_categorie: 'RE' }, true],
    ['CR*, non protégée', { lr_categorie: 'CR*' }, true],
    ['LC, protégée nationale', { lr_categorie: 'LC', statuts_regl: [regl('PN')] }, true],
    ['sans LR, protégée régionale', { lr_categorie: null, statuts_regl: [regl('PR')] }, true],
    ['LC, non protégée', { lr_categorie: 'LC' }, false],
    ['NA, ZNIEFF seule', { lr_categorie: 'NA', statuts_regl: [regl('ZDET')] }, false],
    ['LC, réglementation sans objet', { lr_categorie: 'LC', statuts_regl: [regl('REGLSO')] }, false],
    ['VU, mais flux sans réglementaire', { lr_categorie: 'VU', statuts_regl: undefined }, false],
  ] as const)('patrimoniales : %s ⇒ %s', (_l, p, attendu) => {
    expect(retenue('patrimoniales', p as Partial<EspeceCatalogue>)).toBe(attendu)
  })

  it.each([
    ['REGLLUTTE', [regl('REGLLUTTE', "Règlement d'exécution (UE) 2016/1141 : Article 1")], true],
    [
      'REGLII exotiques envahissantes',
      [regl('REGLII', "Liste des espèces animales exotiques envahissantes dont l'introduction est interdite : Annexe 2")],
      true,
    ],
    [
      'REGLII suspension (commerce)',
      [regl('REGLII', "Suspension de l'introduction dans l'Union européenne de spécimens : Article premier")],
      false,
    ],
    ['REGL (chasse)', [regl('REGL', 'Liste des espèces de gibier dont la chasse est autorisée')], false],
    ['aucun statut', [], false],
  ] as const)('eee : %s ⇒ %s', (_l, statuts, attendu) => {
    expect(retenue('eee', { statuts_regl: [...statuts] })).toBe(attendu)
  })

  it.each([
    [2015, true],
    [2016, false],
    [2024, false],
    [null, false],
    [undefined, false],
  ] as const)('non_revues : dernière année %s ⇒ %s (avant 2016)', (derniere_annee, attendu) => {
    expect(retenue('non_revues', { derniere_annee })).toBe(attendu)
  })

  it.each([
    [2024, true],
    [2026, true],
    [2023, false],
    [null, false],
    [undefined, false],
  ] as const)('nouvelles : première année %s ⇒ %s (depuis 2024)', (premiere_annee, attendu) => {
    expect(retenue('nouvelles', { premiere_annee })).toBe(attendu)
  })

  it('plusieurs raccourcis posés se combinent en ET', () => {
    const filtre: FiltreRaccourcis = { ids: ['patrimoniales', 'non_revues'], ...SEUILS }
    expect(especeRetenueRaccourcis(ligne({ lr_categorie: 'VU', derniere_annee: 2010 }), filtre)).toBe(true)
    expect(especeRetenueRaccourcis(ligne({ lr_categorie: 'VU', derniere_annee: 2020 }), filtre)).toBe(false)
    expect(especeRetenueRaccourcis(ligne({ lr_categorie: 'LC', derniere_annee: 2010 }), filtre)).toBe(false)
  })

  it('aucun raccourci posé : tout passe', () => {
    expect(especeRetenueRaccourcis(ligne({}), null)).toBe(true)
    expect(especeRetenueRaccourcis(ligne({}), { ids: [], ...SEUILS })).toBe(true)
  })
})

describe('estStatutEee', () => {
  it('lit le code et, pour REGLII, le libellé (singulier comme pluriel, casse ignorée)', () => {
    expect(estStatutEee({ cd_type_statut: 'REGLII', label: 'Espèce Exotique Envahissante préoccupante' })).toBe(true)
    expect(estStatutEee({ cd_type_statut: 'REGLII', label: '' })).toBe(false)
    expect(estStatutEee({ cd_type_statut: 'REGLLUTTE', label: '' })).toBe(true)
    expect(estStatutEee({ cd_type_statut: 'PN', label: 'exotiques envahissantes' })).toBe(false)
  })
})

describe('raccourcis proposés (AC1, AC4)', () => {
  const CATALOGUE = [
    ligne({ cd_ref: 1, cd_ref_sp: 1, lr_categorie: 'VU', derniere_annee: 2010 }),
    ligne({ cd_ref: 2, cd_ref_sp: 2, statuts_regl: [regl('PN')], premiere_annee: 2025 }),
    ligne({ cd_ref: 3, cd_ref_sp: 3 }),
  ]
  const TOUS: ArbreFilterKey[] = [
    'raccourci_en_ce_moment', 'raccourci_patrimoniales', 'raccourci_eee', 'raccourci_non_revues', 'raccourci_nouvelles',
  ]

  it("activés par l'admin, dans l'ordre de son réglage", () => {
    expect(raccourcisActives(['classe', 'raccourci_nouvelles', 'raccourci_patrimoniales'])).toEqual(['nouvelles', 'patrimoniales'])
    expect(raccourcisActives(undefined)).toEqual([])
  })

  it('aucun raccourci activé : rien (la rangée n’existe pas)', () => {
    expect(raccourcisProposes(CATALOGUE, raccourcisActives(['classe']), SEUILS)).toEqual([])
  })

  it('un raccourci sans donnée dans le tenant n’est pas proposé (aucune EEE ici)', () => {
    expect(raccourcisProposes(CATALOGUE, raccourcisActives(TOUS), SEUILS)).toEqual([
      'en_ce_moment', 'patrimoniales', 'non_revues', 'nouvelles',
    ])
  })

  it('matière absente du flux (VM pas rebâtie) : non proposé, même avec données ailleurs', () => {
    const sansColonnes = CATALOGUE.map((e) => ({ ...e, statuts_regl: undefined, premiere_annee: undefined, derniere_annee: undefined }))
    expect(raccourcisProposes(sansColonnes, raccourcisActives(TOUS), SEUILS)).toEqual(['en_ce_moment'])
  })

  it('catalogue vide : rien, pas même « En ce moment »', () => {
    expect(raccourcisProposes([], raccourcisActives(TOUS), SEUILS)).toEqual([])
  })

  it("nombre d'espèces par raccourci (INV-004 : un genre ne compte pas)", () => {
    const avecGenre = [...CATALOGUE, ligne({ cd_ref: 9, cd_ref_sp: null, lr_categorie: 'EN' })]
    expect(nbEspecesRaccourci(avecGenre, 'patrimoniales', SEUILS)).toBe(2)
  })
})

describe('gestes (AC2)', () => {
  it('poser puis retirer : les autres raccourcis restent, plus rien ⇒ null', () => {
    const a = basculerRaccourciFiltre(null, 'patrimoniales', SEUILS)
    expect(a).toEqual({ ids: ['patrimoniales'], ...SEUILS })
    const b = basculerRaccourciFiltre(a, 'nouvelles', SEUILS)
    expect(b?.ids).toEqual(['patrimoniales', 'nouvelles'])
    expect(basculerRaccourciFiltre(b, 'patrimoniales', SEUILS)?.ids).toEqual(['nouvelles'])
    expect(basculerRaccourciFiltre(a, 'patrimoniales', SEUILS)).toBeNull()
  })

  it('× d’une pilule : ne retire que son raccourci', () => {
    const f: FiltreRaccourcis = { ids: ['eee', 'non_revues'], ...SEUILS }
    expect(retirerRaccourciFiltre(f, 'eee')).toEqual({ ids: ['non_revues'], ...SEUILS })
    expect(retirerRaccourciFiltre({ ids: ['eee'], ...SEUILS }, 'eee')).toBeNull()
    expect(retirerRaccourciFiltre(null, 'eee')).toBeNull()
  })

  it('« En ce moment » est actif tant que le mois courant est posé', () => {
    expect(raccourciActif('en_ce_moment', null, [4, 10], MAINTENANT)).toBe(true)
    expect(raccourciActif('en_ce_moment', null, [4], MAINTENANT)).toBe(false)
    expect(raccourciActif('patrimoniales', { ids: ['patrimoniales'], ...SEUILS }, [], MAINTENANT)).toBe(true)
    expect(raccourciActif('eee', { ids: ['patrimoniales'], ...SEUILS }, [], MAINTENANT)).toBe(false)
  })
})

describe('libellés : un filtre nommé, pas un filtre opaque (AC2)', () => {
  it('chaque pilule énonce sa définition', () => {
    expect(libellePiluleRaccourci('patrimoniales', SEUILS)).toBe('Patrimoniales : Liste rouge CR, EN, VU, NT ou disparue (EX, EW, RE, CR*), ou protégée')
    // Générée depuis la définition de l'instance (AC7), jamais figée.
    expect(
      libellePiluleRaccourci('patrimoniales', { ...SEUILS, patrimoniale: { categoriesLr: new Set(['CR', 'EN']), protection: false } })
    ).toBe('Patrimoniales : Liste rouge CR ou EN')
    expect(libellePiluleRaccourci('non_revues', SEUILS)).toBe('Non revues : dernière observation avant 2016')
    expect(libellePiluleRaccourci('nouvelles', SEUILS)).toBe('Nouvelles : première observation en 2024 ou après')
    expect(libellePiluleRaccourci('eee', SEUILS)).toMatch(/^Exotiques envahissantes : /)
    for (const id of RACCOURCIS_FILTRE) expect(libellePiluleRaccourci(id, SEUILS)).toContain(' : ')
  })

  it('l’infobulle d’« En ce moment » nomme le mois', () => {
    expect(titrePastilleRaccourci('en_ce_moment', SEUILS, MAINTENANT)).toBe('Observations du mois de octobre')
  })
})

describe('arrivée par l’adresse (AC5)', () => {
  it('ne retient que les raccourcis proposés, seuils du jour ; « En ce moment » donne le mois courant', () => {
    const r = resoudreRaccourcisArrivee(['patrimoniales', 'eee', 'en_ce_moment'], ['patrimoniales', 'en_ce_moment'], SEUILS, MAINTENANT)
    expect(r).toEqual({ filtre: { ids: ['patrimoniales'], ...SEUILS }, mois: 10 })
  })

  it('rien de proposé : rien de posé', () => {
    expect(resoudreRaccourcisArrivee(['patrimoniales', 'en_ce_moment'], [], SEUILS, MAINTENANT)).toEqual({ filtre: null, mois: null })
  })

  it('mois admis : tous si l’entrée `mois` est active, le seul mois courant si seul le raccourci ouvre l’axe', () => {
    expect(moisAdmisParRaccourci([4, 10], ['mois'], MAINTENANT)).toEqual([4, 10])
    expect(moisAdmisParRaccourci([4, 10], ['raccourci_en_ce_moment'], MAINTENANT)).toEqual([10])
    expect(moisAdmisParRaccourci([4, 10], ['classe'], MAINTENANT)).toEqual([])
    expect(moisAdmisParRaccourci([4, 10], undefined, MAINTENANT)).toEqual([])
  })
})

// Story `backlog-patrimoniale-definition-instance` (AC4) — le raccourci suit la définition de l'instance.
describe('patrimoniales : la définition de l’instance, portée par les seuils', () => {
  it('categoriesLr = {CR} sans protection : une EN et une LC protégée sortent', () => {
    const seuils = { ...SEUILS, patrimoniale: { categoriesLr: new Set(['CR']), protection: false } }
    expect(especeRetenueRaccourci(ligne({ lr_categorie: 'CR' }), 'patrimoniales', seuils)).toBe(true)
    expect(especeRetenueRaccourci(ligne({ lr_categorie: 'EN' }), 'patrimoniales', seuils)).toBe(false)
    expect(
      especeRetenueRaccourci(ligne({ lr_categorie: 'LC', statuts_regl: [regl('PN')] }), 'patrimoniales', seuils)
    ).toBe(false)
  })
})
