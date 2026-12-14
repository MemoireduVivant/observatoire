// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-5-liste-rouge-reglementaire` : noyau pur des filtres Liste rouge
 * (F4) et statut réglementaire (F7) de l'accueil Espèce.
 */
import { describe, expect, it } from 'vitest'
import type { EspeceCatalogue, LrParPortee, StatutReglementaireCatalogue } from '@/types/espece-catalogue'
import {
  NON_REGLEMENTE,
  categoriesConservees,
  domaineStatutsCatalogue,
  especeRetenueLr,
  especeRetenueRegl,
  libellePiluleLr,
  libellePiluleRegl,
  optionsLr,
  optionsRegl,
  porteeLrEffective,
  porteesLrActivees,
  porteesLrOffertes,
  reglRendu,
  resoudreStatutsArrivee,
} from '../filtresStatutsAccueil'

let seq = 1
function espece(
  lr: LrParPortee | null | undefined,
  // `null` = colonne absente du flux (`undefined` reprendrait la valeur par défaut).
  regl: ReadonlyArray<StatutReglementaireCatalogue> | null = [],
  extra: Partial<EspeceCatalogue> = {}
): EspeceCatalogue {
  const cd = seq++
  return {
    cd_ref: cd,
    cd_ref_sp: cd,
    nom_valide: `Taxon ${cd}`,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    regne: 'Animalia',
    phylum: null,
    classe: null,
    ordre: null,
    famille: null,
    cd_ref_regne: null,
    cd_ref_phylum: null,
    cd_ref_classe: null,
    cd_ref_ordre: null,
    cd_ref_famille: null,
    nb_obs: 1,
    nb_communes: 1,
    lr_portees: lr,
    statuts_regl: regl ?? undefined,
    ...extra,
  }
}

const lr = (p: Partial<LrParPortee>): LrParPortee => ({
  nationale: null,
  europeenne: null,
  mondiale: null,
  regionale: [],
  ...p,
})

const PN: StatutReglementaireCatalogue = { cd_type_statut: 'PN', label: 'Protection nationale' }
const DH: StatutReglementaireCatalogue = { cd_type_statut: 'DH', label: 'Directive Habitats' }
const SANS_LIBELLE: StatutReglementaireCatalogue = { cd_type_statut: 'SENSNAT', label: '' }

describe('prédicat Liste rouge', () => {
  it('retient une espèce dont la catégorie de la portée est cochée', () => {
    const e = espece(lr({ nationale: 'VU', europeenne: 'LC' }))
    expect(especeRetenueLr(e, { portee: 'nationale', region: null, categories: ['VU', 'EN'] })).toBe(true)
    expect(especeRetenueLr(e, { portee: 'europeenne', region: null, categories: ['VU', 'EN'] })).toBe(false)
  })

  it('exclut une espèce non évaluée dans la portée, et une espèce sans aucune Liste rouge', () => {
    expect(especeRetenueLr(espece(lr({ europeenne: 'VU' })), { portee: 'nationale', region: null, categories: ['VU'] })).toBe(false)
    expect(especeRetenueLr(espece(null), { portee: 'nationale', region: null, categories: ['VU'] })).toBe(false)
  })

  it('ne retient jamais sur une lecture qui ne porte pas la colonne (filtre masqué, jamais faux)', () => {
    expect(especeRetenueLr(espece(undefined), { portee: 'nationale', region: null, categories: ['VU'] })).toBe(false)
  })

  it('sans catégorie cochée, ne filtre rien', () => {
    expect(especeRetenueLr(espece(null), { portee: 'nationale', region: null, categories: [] })).toBe(true)
  })

  it('régionale : lit la région courante désignée, jamais une autre', () => {
    const e = espece(lr({ regionale: [{ cd_sig: 'INSEER22', code: 'EN' }, { cd_sig: 'INSEER32', code: 'LC' }] }))
    expect(especeRetenueLr(e, { portee: 'regionale', region: 'INSEER32', categories: ['EN'] })).toBe(false)
    expect(especeRetenueLr(e, { portee: 'regionale', region: 'INSEER22', categories: ['EN'] })).toBe(true)
    expect(especeRetenueLr(e, { portee: 'regionale', region: 'INSEER11', categories: ['EN', 'LC'] })).toBe(false)
  })

  it('régionale sans région désignée (tenant à une seule région) : la région courante de l’espèce', () => {
    const e = espece(lr({ regionale: [{ cd_sig: 'INSEER32', code: 'NT' }] }))
    expect(especeRetenueLr(e, { portee: 'regionale', region: null, categories: ['NT'] })).toBe(true)
    expect(especeRetenueLr(e, { portee: 'regionale', region: null, categories: ['VU'] })).toBe(false)
  })
})

describe('prédicat réglementaire', () => {
  it('OU entre les types cochés', () => {
    const e = espece(lr({}), [PN])
    expect(especeRetenueRegl(e, ['Directive Habitats', 'Protection nationale'])).toBe(true)
    expect(especeRetenueRegl(e, ['Directive Habitats'])).toBe(false)
  })

  it('« Non réglementé » retient les espèces sans aucun statut à libellé, comme le territoire', () => {
    expect(especeRetenueRegl(espece(lr({}), []), [NON_REGLEMENTE])).toBe(true)
    // Un statut sans libellé n'est pas une valeur du filtre territoire : l'espèce reste non réglementée.
    expect(especeRetenueRegl(espece(lr({}), [SANS_LIBELLE]), [NON_REGLEMENTE])).toBe(true)
    expect(especeRetenueRegl(espece(lr({}), [PN]), [NON_REGLEMENTE])).toBe(false)
    expect(especeRetenueRegl(espece(lr({}), [PN]), [NON_REGLEMENTE, 'Protection nationale'])).toBe(true)
  })

  it('aucune valeur cochée : ne filtre rien ; colonne absente : ne retient rien', () => {
    expect(especeRetenueRegl(espece(lr({}), [PN]), [])).toBe(true)
    expect(especeRetenueRegl(espece(lr({}), null), [NON_REGLEMENTE])).toBe(false)
  })
})

describe('domaine des statuts sur le catalogue entier', () => {
  const catalogue = [
    espece(lr({ nationale: 'VU', regionale: [{ cd_sig: 'INSEER32', code: 'EN' }] }), [PN]),
    espece(lr({ nationale: 'LC', mondiale: 'NA' }), [DH, PN]),
    espece(lr({ nationale: 'XX' }), []),
    espece(null, [SANS_LIBELLE]),
  ]
  const d = domaineStatutsCatalogue(catalogue)

  it('catégories par portée, rangées par gravité, codes hors domaine écartés', () => {
    expect(d.lr.parPortee.nationale).toEqual(['VU', 'LC'])
    expect(d.lr.parPortee.mondiale).toEqual(['NA'])
    expect(d.lr.parPortee.europeenne).toEqual([])
    expect(d.lr.regions).toEqual(['INSEER32'])
    expect(d.lr.parRegion.get('INSEER32')).toEqual(['EN'])
  })

  it('réglementaire : libellés présents plus « Non réglementé » en dernier', () => {
    expect(d.regl).toEqual(['Directive Habitats', 'Protection nationale', NON_REGLEMENTE])
  })

  it('disponibilité : lue du flux (colonnes absentes ⇒ indisponible)', () => {
    expect(d.disponibles).toEqual({ lr: true, regl: true })
    expect(domaineStatutsCatalogue([espece(undefined, null)]).disponibles).toEqual({ lr: false, regl: false })
    expect(domaineStatutsCatalogue([]).disponibles).toEqual({ lr: false, regl: false })
  })
})

describe('portées offertes', () => {
  const d = domaineStatutsCatalogue([
    espece(lr({ nationale: 'VU', regionale: [{ cd_sig: 'INSEER32', code: 'EN' }] })),
  ])

  it('activées par l’admin ET présentes dans les données, dans l’ordre du réglage', () => {
    const activees = porteesLrActivees(['statuts_regl', 'lr_mondiale', 'lr_nationale', 'lr_regionale'])
    expect(activees).toEqual(['mondiale', 'nationale', 'regionale'])
    // Mondiale activée mais aucune espèce évaluée : pas proposée.
    expect(porteesLrOffertes(d, activees)).toEqual(['nationale', 'regionale'])
  })

  it('aucune portée sans réglage admin', () => {
    expect(porteesLrActivees(undefined)).toEqual([])
  })

  it('portée effective : la choisie si offerte, sinon la première', () => {
    expect(porteeLrEffective('regionale', ['nationale', 'regionale'])).toBe('regionale')
    expect(porteeLrEffective('mondiale', ['nationale', 'regionale'])).toBe('nationale')
    expect(porteeLrEffective(null, ['nationale'])).toBe('nationale')
    expect(porteeLrEffective('nationale', [])).toBeNull()
  })
})

describe('changer de portée (AC3)', () => {
  const d = domaineStatutsCatalogue([
    espece(lr({ nationale: 'VU', europeenne: 'EN' })),
    espece(lr({ nationale: 'EN', europeenne: 'LC' })),
  ])
  it('conserve les catégories cochées qui existent dans la nouvelle portée', () => {
    expect(categoriesConservees(['VU', 'EN'], { portee: 'europeenne', region: null }, d)).toEqual(['EN'])
    expect(categoriesConservees(['VU'], { portee: 'europeenne', region: null }, d)).toEqual([])
  })
})

describe('options avec nombre d’espèces (AC2, AC6)', () => {
  const sp = 900
  const catalogue = [
    espece(lr({ nationale: 'VU' }), [PN]),
    espece(lr({ nationale: 'VU' }), [PN, DH]),
    espece(lr({ nationale: 'EN' }), []),
    // Une sous-espèce compte pour son espèce (INV-004).
    espece(lr({ nationale: 'VU' }), [PN], { cd_ref_sp: sp }),
    espece(lr({ nationale: 'VU' }), [PN], { cd_ref_sp: sp }),
    // Un genre ne compte pas.
    espece(lr({ nationale: 'VU' }), [PN], { cd_ref_sp: null }),
  ]
  const d = domaineStatutsCatalogue(catalogue)

  it('Liste rouge : chaque catégorie du domaine de la portée, avec ses espèces', () => {
    expect(optionsLr(catalogue, { portee: 'nationale', region: null }, d)).toEqual([
      { value: 'EN', label: 'EN', titre: 'En danger', nbEspeces: 1 },
      { value: 'VU', label: 'VU', titre: 'Vulnérable', nbEspeces: 3 },
    ])
  })

  it('réglementaire : chaque valeur du domaine, avec ses espèces', () => {
    expect(optionsRegl(catalogue, d)).toEqual([
      { value: 'Directive Habitats', label: 'Directive Habitats', nbEspeces: 1 },
      { value: 'Protection nationale', label: 'Protection nationale', nbEspeces: 3 },
      { value: NON_REGLEMENTE, label: NON_REGLEMENTE, nbEspeces: 1 },
    ])
  })
})

describe('pilules actives (AC5)', () => {
  it('lisibles seules', () => {
    expect(libellePiluleLr({ portee: 'nationale', region: null, categories: ['EN', 'VU'] })).toBe('LR nationale : EN, VU')
    // Story `backlog-lr-regionale-noms-de-lieux` (AC3) : sans nom servi, le numéro, jamais le code.
    expect(libellePiluleLr({ portee: 'regionale', region: 'INSEER32', categories: ['VU'] })).toBe('LR régionale (Région 32) : VU')
    expect(libellePiluleLr({ portee: 'regionale', region: null, categories: ['VU'] })).toBe('LR régionale : VU')
  })

  it('AC2 : le lieu servi par la base nomme la pilule, région implicite comprise', () => {
    const libelles = { nationale: 'France métropolitaine', regions: { INSEER32: 'Hauts-de-France' } }
    expect(libellePiluleLr({ portee: 'nationale', region: null, categories: ['VU', 'EN'] }, libelles)).toBe(
      'Liste rouge France métropolitaine : EN, VU'
    )
    expect(libellePiluleLr({ portee: 'regionale', region: null, categories: ['VU'] }, libelles, ['INSEER32'])).toBe(
      'Liste rouge Hauts-de-France : VU'
    )
    expect(libellePiluleLr({ portee: 'regionale', region: 'INSEER32', categories: ['VU'] }, libelles)).toBe('Liste rouge Hauts-de-France : VU')
    // Pas de nom pour la mondiale : générique.
    expect(libellePiluleLr({ portee: 'mondiale', region: null, categories: ['LC'] }, libelles)).toBe('LR mondiale : LC')
    expect(libellePiluleRegl(['Protection nationale', NON_REGLEMENTE])).toBe(
      'Réglementaire : Protection nationale ou Non réglementé'
    )
  })

  it('catégories dites dans l’ordre de gravité, quel que soit l’ordre de pose', () => {
    expect(libellePiluleLr({ portee: 'mondiale', region: null, categories: ['LC', 'CR', 'VU'] })).toBe('LR mondiale : CR, VU, LC')
  })
})

describe('arrivée par un lien (AC10) : tout ce qui ne se résout pas disparaît', () => {
  const catalogue = [
    espece(lr({ nationale: 'VU', regionale: [{ cd_sig: 'R1', code: 'EN' }, { cd_sig: 'R2', code: 'VU' }] }), [PN]),
    espece(lr({ nationale: 'LC' }), []),
  ]
  const d = domaineStatutsCatalogue(catalogue)
  const TOUT = ['lr_regionale', 'lr_nationale', 'statuts_regl'] as const

  it('garde une Liste rouge proposée, écarte les catégories absentes', () => {
    expect(
      resoudreStatutsArrivee({ lr: { portee: 'nationale', categories: ['VU', 'CR'] }, regl: [] }, d, [...TOUT]).lr
    ).toEqual({ portee: 'nationale', region: null, categories: ['VU'] })
  })

  it('écarte une portée non activée par l’admin, ou absente des données', () => {
    expect(resoudreStatutsArrivee({ lr: { portee: 'nationale', categories: ['VU'] }, regl: [] }, d, ['lr_regionale']).lr).toBeNull()
    expect(resoudreStatutsArrivee({ lr: { portee: 'mondiale', categories: ['VU'] }, regl: [] }, d, ['lr_mondiale']).lr).toBeNull()
  })

  it('tenant à plusieurs régions : une région inconnue est remplacée par la région active', () => {
    expect(
      resoudreStatutsArrivee({ lr: { portee: 'regionale', region: 'R2', categories: ['VU'] }, regl: [] }, d, [...TOUT]).lr
    ).toEqual({ portee: 'regionale', region: 'R2', categories: ['VU'] })
    expect(
      resoudreStatutsArrivee({ lr: { portee: 'regionale', region: 'R9', categories: ['EN'] }, regl: [] }, d, [...TOUT]).lr
    ).toEqual({ portee: 'regionale', region: 'R1', categories: ['EN'] })
  })

  it('réglementaire : valeurs du domaine seulement, et rien si le contrôle n’est pas rendu', () => {
    expect(resoudreStatutsArrivee({ lr: null, regl: ['Protection nationale', 'Inconnu'] }, d, [...TOUT]).regl).toEqual([
      'Protection nationale',
    ])
    expect(resoudreStatutsArrivee({ lr: null, regl: ['Protection nationale'] }, d, ['lr_nationale']).regl).toEqual([])
  })
})

describe('règle de valeur unique (AC9)', () => {
  it('un réglementaire à une seule valeur sur le catalogue entier n’est pas rendu', () => {
    const uneValeur = domaineStatutsCatalogue([espece(lr({}), [PN]), espece(lr({}), [PN])])
    expect(uneValeur.regl).toEqual(['Protection nationale'])
    expect(reglRendu(uneValeur, ['statuts_regl'])).toBe(false)
    const deux = domaineStatutsCatalogue([espece(lr({}), [PN]), espece(lr({}), [])])
    expect(reglRendu(deux, ['statuts_regl'])).toBe(true)
    expect(reglRendu(deux, [])).toBe(false)
  })

  it('colonnes absentes (AC8) : non rendu', () => {
    expect(reglRendu(domaineStatutsCatalogue([espece(undefined, null), espece(undefined, null)]), ['statuts_regl'])).toBe(false)
  })
})
