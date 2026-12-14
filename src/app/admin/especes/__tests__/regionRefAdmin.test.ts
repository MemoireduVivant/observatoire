// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-regionale-noms-de-lieux`, lot B (AC8, AC9, AC11) : noyau pur de la carte
 * « Région de référence ».
 */
import { describe, it, expect } from 'vitest'
import {
  libelleRegionPresente,
  optionsRegionRef,
  phraseCoherenceFiltre,
  phraseProposition,
  premierePorteeOuverte,
  propositionRegion,
  regionAbsenteAvertie,
  VALEUR_PLUSIEURS_REGIONS,
  type RegionLrPresente,
} from '../regionRefAdmin'

const HDF: RegionLrPresente = { cd_sig: 'INSEER32', nom: 'Hauts-de-France', niveau: 'Région', nbTaxons: 2664 }
const PIC: RegionLrPresente = { cd_sig: 'INSEER22', nom: 'Picardie', niveau: 'Ancienne région', nbTaxons: 2648 }
const REGIONS = [HDF, PIC]

const items = (...cles: string[]) => [
  ...cles.map((key, order) => ({ key, enabled: true, order })),
  { key: 'lr_mondiale', enabled: false, order: 99 },
]

describe('libelleRegionPresente (AC9)', () => {
  it('nom et nombre de taxons', () => {
    expect(libelleRegionPresente(HDF)).toBe('Hauts-de-France, 2 664 taxons')
  })
  it('sans nom en base : le numéro, jamais le code', () => {
    expect(libelleRegionPresente({ ...HDF, nom: null, nbTaxons: 1 })).toBe('Région 32, 1 taxon')
  })
})

describe('regionAbsenteAvertie (AC8)', () => {
  it('activée et sans région de référence : avertie', () => {
    expect(regionAbsenteAvertie(items('lr_regionale'), [])).toBe(true)
  })
  it('activée avec une région, ou désactivée : rien', () => {
    expect(regionAbsenteAvertie(items('lr_regionale'), ['INSEER32'])).toBe(false)
    expect(regionAbsenteAvertie(items('lr_nationale'), [])).toBe(false)
    expect(regionAbsenteAvertie([{ key: 'lr_regionale', enabled: false, order: 0 }], [])).toBe(false)
  })
})

describe('premierePorteeOuverte', () => {
  it('la première portée activée, dans l’ordre du réglage', () => {
    expect(premierePorteeOuverte(items('classe', 'lr_regionale', 'lr_nationale'), ['INSEER32'])).toBe('regionale')
  })
  it('la régionale sans région n’est pas proposée : la suivante s’ouvre', () => {
    expect(premierePorteeOuverte(items('lr_regionale', 'lr_nationale'), [])).toBe('nationale')
  })
  it('aucune portée activée : null', () => {
    expect(premierePorteeOuverte(items('classe'), [])).toBeNull()
  })
})

describe('phraseCoherenceFiltre (AC11)', () => {
  it('le filtre s’ouvre sur la régionale, la nationale fait foi par défaut : la phrase le dit', () => {
    expect(phraseCoherenceFiltre(items('lr_regionale', 'lr_nationale'), ['INSEER32'], null, REGIONS)).toBe(
      'Le filtre Liste rouge de la page Espèces s’ouvre sur la Liste rouge Hauts-de-France, alors que les pastilles des cards et les espèces patrimoniales suivent la Liste rouge nationale.'
    )
  })
  it('même liste des deux côtés : aucune phrase', () => {
    expect(phraseCoherenceFiltre(items('lr_regionale'), ['INSEER32'], 'LRR|INSEER32', REGIONS)).toBeNull()
    expect(phraseCoherenceFiltre(items('lr_nationale', 'lr_regionale'), ['INSEER32'], null, REGIONS)).toBeNull()
    expect(phraseCoherenceFiltre(items('lr_nationale'), [], 'LRN|TERFXFR', REGIONS)).toBeNull()
  })
  it('liste privilégiée d’une autre région : nommée', () => {
    expect(phraseCoherenceFiltre(items('lr_regionale'), ['INSEER32'], 'LRR|INSEER22', REGIONS)).toBe(
      'Le filtre Liste rouge de la page Espèces s’ouvre sur la Liste rouge Hauts-de-France, alors que les pastilles des cards et les espèces patrimoniales suivent la Liste rouge Picardie.'
    )
  })
  it('aucun filtre Liste rouge proposé : aucune phrase', () => {
    expect(phraseCoherenceFiltre(items('classe'), ['INSEER32'], null, REGIONS)).toBeNull()
  })
})

describe('propositionRegion (story backlog-admin-30, AC4)', () => {
  it('LRR privilégiée, aucune région de référence : proposer cette région', () => {
    const p = propositionRegion('LRR|INSEER32', [], REGIONS)
    expect(p).toEqual({ cdSig: 'INSEER32', nom: 'Hauts-de-France', cas: 'vide' })
    expect(phraseProposition(p!)).toBe(
      'Hauts-de-France n’est pas la région de référence de l’observatoire : le filtre Liste rouge de la page Espèces ne propose pas sa liste.'
    )
  })

  it('une autre région de référence : la nommer', () => {
    const p = propositionRegion('LRR|INSEER32', ['INSEER22'], REGIONS)
    expect(p).toEqual({ cdSig: 'INSEER32', nom: 'Hauts-de-France', cas: 'autre', autreNom: 'Picardie' })
    expect(phraseProposition(p!)).toBe(
      'La région de référence de l’observatoire est Picardie : sur tout le site, sa Liste rouge passe devant celle de Hauts-de-France.'
    )
  })

  it('plusieurs régions ou région orpheline : la première phrase, sans nommer les autres', () => {
    expect(propositionRegion('LRR|INSEER32', ['INSEER22', 'INSEER32'], REGIONS)?.cas).toBe('vide')
    expect(propositionRegion('LRR|INSEER32', ['INSEER99'], REGIONS)?.cas).toBe('vide')
  })

  it('déjà la région de référence : rien', () => {
    expect(propositionRegion('LRR|INSEER32', ['INSEER32'], REGIONS)).toBeNull()
    expect(propositionRegion('lrr| inseer32 ', ['INSEER32'], REGIONS)).toBeNull()
  })

  it('jamais une région que la base ne porte pas : liste orpheline, inventaire null ou vide', () => {
    expect(propositionRegion('LRR|INSEER99', [], REGIONS)).toBeNull()
    expect(propositionRegion('LRR|INSEER32', [], null)).toBeNull()
    expect(propositionRegion('LRR|INSEER32', [], [])).toBeNull()
  })

  it('aucune liste, ou une liste non régionale : rien', () => {
    expect(propositionRegion(null, [], REGIONS)).toBeNull()
    expect(propositionRegion('LRN|TERFXFR', [], REGIONS)).toBeNull()
    expect(propositionRegion('LRM|WORLD', [], REGIONS)).toBeNull()
  })

  it('sans nom en base : « Région 32 », jamais le code', () => {
    const p = propositionRegion('LRR|INSEER32', [], [{ ...HDF, nom: null }])
    expect(p?.nom).toBe('Région 32')
    expect(phraseProposition(p!)).not.toMatch(/INSEE/)
  })
})

describe('optionsRegionRef (story backlog-lr-region-ref-liste-complete)', () => {
  const BRE: RegionLrPresente = { cd_sig: 'INSEER53', nom: 'Bretagne', niveau: 'Région', nbTaxons: 1802 }
  const IDF: RegionLrPresente = { cd_sig: 'INSEER11', nom: 'Île-de-France', niveau: 'Région', nbTaxons: 1903 }
  const ALS: RegionLrPresente = { cd_sig: 'INSEER42', nom: 'Alsace', niveau: 'Ancienne région', nbTaxons: 7502 }
  const NON_ACTIVEES = [BRE, IDF, ALS]
  const libelles = (o: ReturnType<typeof optionsRegionRef>) =>
    o.groupes.map((g) => [g.libelle, g.options.map((x) => x.libelle)])

  it('AC2 : Régions puis Anciennes régions, activées et non activées mêlées, tri fr (Î avec I)', () => {
    const o = optionsRegionRef(REGIONS, NON_ACTIVEES, [])
    expect(libelles(o)).toEqual([
      [
        'Régions',
        [
          'Bretagne, 1 802 taxons, non activée dans votre base',
          'Hauts-de-France, 2 664 taxons',
          'Île-de-France, 1 903 taxons, non activée dans votre base',
        ],
      ],
      ['Anciennes régions', ['Alsace, 7 502 taxons, non activée dans votre base', 'Picardie, 2 648 taxons']],
    ])
    expect(o.valeur).toBe('')
    expect(o.tete).toBeNull()
  })

  it('AC3 : une activée est choisissable, une non activée est désactivée ; jamais le code', () => {
    const o = optionsRegionRef(REGIONS, NON_ACTIVEES, [])
    const toutes = o.groupes.flatMap((g) => g.options)
    expect(toutes.find((x) => x.valeur === 'INSEER32')?.desactivee).toBe(false)
    expect(toutes.find((x) => x.valeur === 'INSEER53')?.desactivee).toBe(true)
    expect(o.auMoinsUneGrisee).toBe(true)
    const sansNom = optionsRegionRef([], [{ ...BRE, nom: null }], [])
    expect(sansNom.groupes[0].options[0].libelle).toBe('Région 53, 1 802 taxons, non activée dans votre base')
  })

  it('AC2 : groupe vide omis, niveau inconnu ou absent rangé dans « Autres », en dernier', () => {
    const o = optionsRegionRef([PIC], [{ ...BRE, niveau: null }, { ...IDF, niveau: 'Collectivité' }], [])
    expect(o.groupes.map((g) => g.libelle)).toEqual(['Anciennes régions', 'Autres'])
    expect(o.groupes[1].options.map((x) => x.valeur)).toEqual(['INSEER53', 'INSEER11'])
  })

  it('toutes activées, ou non activées illisibles (null) : aucune grisée', () => {
    expect(optionsRegionRef(REGIONS, [], []).auMoinsUneGrisee).toBe(false)
    const o = optionsRegionRef(REGIONS, null, ['INSEER32'])
    expect(o.auMoinsUneGrisee).toBe(false)
    expect(o.groupes.flatMap((g) => g.options).map((x) => x.valeur)).toEqual(['INSEER32', 'INSEER22'])
    expect(o.valeur).toBe('INSEER32')
  })

  it('une région non activée ne devient jamais choisissable, même listée deux fois', () => {
    const o = optionsRegionRef(REGIONS, [HDF, BRE], [])
    const hdf = o.groupes.flatMap((g) => g.options).filter((x) => x.valeur === 'INSEER32')
    expect(hdf).toEqual([{ valeur: 'INSEER32', libelle: 'Hauts-de-France, 2 664 taxons', desactivee: false }])
  })

  it('AC6 : orphelin connu des non activées, en tête, choisissable, sorti de son groupe', () => {
    const o = optionsRegionRef(REGIONS, NON_ACTIVEES, ['inseer53'])
    expect(o.tete).toEqual({ valeur: 'INSEER53', libelle: 'Bretagne, non activée dans votre base', desactivee: false })
    expect(o.valeur).toBe('INSEER53')
    expect(o.groupes.flatMap((g) => g.options).some((x) => x.valeur === 'INSEER53')).toBe(false)
  })

  it('AC6 : orphelin inconnu de TaxRef : « Région 99, absente de la base »', () => {
    const o = optionsRegionRef(REGIONS, NON_ACTIVEES, ['INSEER99'])
    expect(o.tete).toEqual({ valeur: 'INSEER99', libelle: 'Région 99, absente de la base', desactivee: false })
    expect(o.valeur).toBe('INSEER99')
  })

  it('AC7 : plusieurs régions réglées : option sentinelle désactivée, sélectionnée', () => {
    const o = optionsRegionRef(REGIONS, NON_ACTIVEES, ['INSEER32', 'INSEER22'])
    expect(o.tete).toEqual({ valeur: VALEUR_PLUSIEURS_REGIONS, libelle: 'Plusieurs régions réglées', desactivee: true })
    expect(o.valeur).toBe(VALEUR_PLUSIEURS_REGIONS)
    expect(VALEUR_PLUSIEURS_REGIONS).not.toMatch(/^INSEE/)
  })
})
