// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import {
  basculerLieu,
  basculerMois,
  bornesAnneesCatalogue,
  compterFiltresObservation,
  observationSuivante,
  pilulesObservation,
  poserAnnees,
  retirerLieux,
  SEUIL_CONDENSATION_LIEUX,
  typesLieuProposes,
  type ObservationAccueil,
} from '../filtresObservationAccueil'
import { MAX_CODES_LIEU } from '../filtresAccueilUrl'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

const VIDE: ObservationAccueil = { anneeMin: null, anneeMax: null, mois: [], lieu: null }

describe('typesLieuProposes (AC3 : types activés pour l’instance)', () => {
  it('config vide : tous les types qui ont un annuaire de zones, dans l’ordre canonique', () => {
    expect(typesLieuProposes([])).toEqual(['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci'])
    expect(typesLieuProposes(undefined)).toEqual(['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci'])
  })

  it('un type désactivé n’est pas proposé, l’ordre admin est suivi', () => {
    const config = [
      { key: 'com', label: 'Communes', enabled: true, order: 2 },
      { key: 'epci', label: 'EPCI', enabled: true, order: 1 },
      { key: 'znieff', label: 'ZNIEFF', enabled: false, order: 0 },
    ]
    expect(typesLieuProposes(config)).toEqual(['epci', 'com'])
  })

  it('les mailles n’ont pas d’annuaire de zones : jamais proposées', () => {
    expect(typesLieuProposes([{ key: 'mailles', label: 'Mailles', enabled: true, order: 0 }])).toEqual([])
  })

  it('une clé hors liste est écartée', () => {
    expect(typesLieuProposes([{ key: 'departement', label: 'Dép.', enabled: true, order: 0 }])).toEqual([])
  })
})

describe('bornesAnneesCatalogue (AC1)', () => {
  const esp = (premiere: number | null | undefined, derniere: number | null | undefined) =>
    ({ premiere_annee: premiere, derniere_annee: derniere }) as EspeceCatalogue

  it('première et dernière année du catalogue', () => {
    expect(bornesAnneesCatalogue([esp(1990, 2020), esp(1975, 2024), esp(null, null)])).toEqual({ min: 1975, max: 2024 })
  })

  it('flux sans les colonnes, ou catalogue vide : aucune borne', () => {
    expect(bornesAnneesCatalogue([esp(undefined, undefined)])).toBeNull()
    expect(bornesAnneesCatalogue([])).toBeNull()
  })
})

describe('observationSuivante', () => {
  it('rend null quand plus aucun axe ne filtre', () => {
    expect(observationSuivante(VIDE, {})).toBeNull()
    expect(observationSuivante({ ...VIDE, mois: [5] }, { mois: [] })).toBeNull()
  })

  it('normalise les mois (croissants, sans doublon)', () => {
    expect(observationSuivante(VIDE, { mois: [6, 4, 6] })).toEqual({ ...VIDE, mois: [4, 6] })
  })
})

describe('poserAnnees (AC1)', () => {
  it('une seule borne posée est valide', () => {
    expect(poserAnnees(null, 2015, null)).toEqual({ ...VIDE, anneeMin: 2015 })
    expect(poserAnnees(null, null, 2020)).toEqual({ ...VIDE, anneeMax: 2020 })
  })

  it('bornes croisées : échangées, jamais une paire qui viderait la liste', () => {
    expect(poserAnnees(null, 2020, 2010)).toEqual({ ...VIDE, anneeMin: 2010, anneeMax: 2020 })
  })

  it('une année hors du plausible est écartée', () => {
    expect(poserAnnees(null, 15, null)).toBeNull()
  })

  it('AC1 : une saisie hors des bornes du catalogue est ramenée à la borne', () => {
    const bornes = { min: 1975, max: 2024 }
    expect(poserAnnees(null, 1900, 2030, bornes)).toEqual({ ...VIDE, anneeMin: 1975, anneeMax: 2024 })
    expect(poserAnnees(null, 2000, null, bornes)).toEqual({ ...VIDE, anneeMin: 2000 })
  })

  it('garde les autres axes', () => {
    expect(poserAnnees({ ...VIDE, mois: [5] }, 2015, null)).toEqual({ ...VIDE, anneeMin: 2015, mois: [5] })
  })
})

describe('basculerMois (AC2)', () => {
  it('pose puis retire un mois', () => {
    const avec = basculerMois(null, 5)
    expect(avec).toEqual({ ...VIDE, mois: [5] })
    expect(basculerMois(avec, 5)).toBeNull()
  })

  it('multi-sélection', () => {
    expect(basculerMois({ ...VIDE, mois: [5] }, 4)).toEqual({ ...VIDE, mois: [4, 5] })
  })
})

describe('basculerLieu (AC3, AC5)', () => {
  it('ajoute plusieurs lieux d’un même type', () => {
    const un = basculerLieu(null, 'com', '80001')
    expect(un).toEqual({ obs: { ...VIDE, lieu: { type: 'com', codes: ['80001'] } }, refus: null })
    expect(basculerLieu(un.obs, 'com', '80002').obs?.lieu).toEqual({ type: 'com', codes: ['80001', '80002'] })
  })

  it('retire un lieu déjà posé ; le dernier retiré vide l’axe', () => {
    const obs = { ...VIDE, lieu: { type: 'com', codes: ['80001'] } }
    expect(basculerLieu(obs, 'com', '80001')).toEqual({ obs: null, refus: null })
  })

  it('un autre type remplace la sélection (un seul type par sélection)', () => {
    const obs = { ...VIDE, lieu: { type: 'com', codes: ['80001'] } }
    expect(basculerLieu(obs, 'epci', '200071')).toEqual({
      obs: { ...VIDE, lieu: { type: 'epci', codes: ['200071'] } },
      refus: null,
    })
  })

  it('AC5 : au plafond, l’ajout est refusé et la sélection ne bouge pas', () => {
    const codes = Array.from({ length: MAX_CODES_LIEU }, (_, i) => `C${i}`)
    const obs = { ...VIDE, lieu: { type: 'com', codes } }
    expect(basculerLieu(obs, 'com', 'NOUVEAU')).toEqual({ obs, refus: 'plafond' })
    // Retirer reste possible au plafond.
    expect(basculerLieu(obs, 'com', 'C0').obs?.lieu?.codes).toHaveLength(MAX_CODES_LIEU - 1)
  })

  it('un code illisible est écarté', () => {
    expect(basculerLieu(null, 'com', 'a b')).toEqual({ obs: null, refus: null })
  })
})

describe('retirerLieux', () => {
  it('vide l’axe lieu et garde les autres', () => {
    expect(retirerLieux({ ...VIDE, mois: [3], lieu: { type: 'com', codes: ['1'] } })).toEqual({ ...VIDE, mois: [3] })
    expect(retirerLieux({ ...VIDE, lieu: { type: 'com', codes: ['1'] } })).toBeNull()
  })
})

describe('compterFiltresObservation (pastille du déclencheur)', () => {
  it('un par axe posé', () => {
    expect(compterFiltresObservation(null)).toBe(0)
    expect(compterFiltresObservation({ anneeMin: 2015, anneeMax: 2020, mois: [4, 5], lieu: { type: 'com', codes: ['1', '2'] } })).toBe(3)
    expect(compterFiltresObservation({ ...VIDE, anneeMax: 2020 })).toBe(1)
  })
})

describe('pilulesObservation (AC4)', () => {
  const nom = (code: string) => ({ '80001': 'Abbeville', '80002': 'Amiens', '80003': 'Albert', '80004': 'Ault' })[code] ?? code

  it('une pilule par valeur posée, chacune retirable seule', () => {
    const obs: ObservationAccueil = { anneeMin: 2015, anneeMax: 2020, mois: [4, 5], lieu: { type: 'com', codes: ['80001', '80002'] } }
    const p = pilulesObservation(obs, nom, false)
    expect(p.map((x) => `${x.label}:${x.value}`)).toEqual([
      "Depuis l'année:2015",
      "Jusque l'année:2020",
      'Mois:Avril',
      'Mois:Mai',
      'Lieu:Abbeville',
      'Lieu:Amiens',
    ])
    expect(p[0].suivant).toEqual({ ...obs, anneeMin: null })
    expect(p[2].suivant).toEqual({ ...obs, mois: [5] })
    expect(p[4].suivant).toEqual({ ...obs, lieu: { type: 'com', codes: ['80002'] } })
    expect(p.every((x) => x.ariaLabel.startsWith('Retirer'))).toBe(true)
  })

  it(`au plus ${SEUIL_CONDENSATION_LIEUX} lieux : pas de condensation`, () => {
    const obs = { ...VIDE, lieu: { type: 'com', codes: ['80001', '80002', '80003'] } }
    expect(pilulesObservation(obs, nom, false)).toHaveLength(3)
  })

  it('au-delà de trois lieux : une pilule condensée « Abbeville + 3 lieux », dépliable', () => {
    const obs = { ...VIDE, lieu: { type: 'com', codes: ['80001', '80002', '80003', '80004'] } }
    const [condensee, ...reste] = pilulesObservation(obs, nom, false)
    expect(reste).toEqual([])
    expect(condensee.value).toBe('Abbeville + 3 lieux')
    expect(condensee.suivant).toBeNull()
    expect(condensee.ariaLabel).toBe('Retirer les 4 lieux')
    expect(condensee.deplier).toEqual({ ouvert: false, libelle: 'Afficher les 4 lieux' })

    const depliees = pilulesObservation(obs, nom, true)
    expect(depliees.map((x) => x.value)).toEqual(['Abbeville', 'Amiens', 'Albert', 'Ault'])
    expect(depliees[3].deplier).toEqual({ ouvert: true, libelle: 'Replier les 4 lieux' })
    expect(depliees.slice(0, 3).every((x) => x.deplier === undefined)).toBe(true)
  })

  it('aucun filtre : aucune pilule', () => {
    expect(pilulesObservation(null, nom, false)).toEqual([])
  })
})

describe('pilulesObservation : mois hors bornes', () => {
  it('écarte un mois illisible au lieu de planter', () => {
    const obs = { anneeMin: null, anneeMax: null, mois: [3, 13], lieu: null }
    const pilules = pilulesObservation(obs, (c) => c, false)
    expect(pilules.map((p) => p.key)).toEqual(['obs:mois:3'])
  })
})
