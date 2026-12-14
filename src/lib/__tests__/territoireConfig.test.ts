// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  getTerritoireConfig,
  TERRITOIRE_CONFIG,
  TERRITOIRE_LABELS,
  TERRITOIRE_LABELS_SINGULAR,
  TERRITOIRE_ORDER,
} from '../territoireConfig'

describe('territoireConfig', () => {
  describe('getTerritoireConfig', () => {
    it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])(
      'le nom hérité %o n’est pas un type : null, jamais une propriété d’Object',
      (nom) => {
        expect(getTerritoireConfig(nom)).toBeNull()
      },
    )

    it('retourne la config pour "com"', () => {
      const config = getTerritoireConfig('com')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_commune')
      expect(config!.codeCol).toBe('insee')
      expect(config!.nomCol).toBe('nom_commune')
      expect(config!.maxZonesForSearch).toBe(200)
    })

    it('retourne la config pour "znieff" (Story 2.1)', () => {
      const config = getTerritoireConfig('znieff')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_znieff')
      expect(config!.codeCol).toBe('code_zone')
      expect(config!.nomCol).toBe('nom_zone')
      expect(config!.maxZonesForSearch).toBe(200)
    })

    it('retourne la config pour "ens" (Story 2.2)', () => {
      const config = getTerritoireConfig('ens')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_ens')
      expect(config!.codeCol).toBe('code_zone')
      expect(config!.nomCol).toBe('nom_zone')
      expect(config!.areaTypeCode).toBe('ENS')
      expect(config!.maxZonesForSearch).toBe(200)
      expect(config!.listIconName).toBe('TreePine')
    })

    it('retourne la config pour "pnr" (Story 2.3)', () => {
      const config = getTerritoireConfig('pnr')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_protection')
      expect(config!.codeCol).toBe('code_zone')
      expect(config!.nomCol).toBe('nom_zone')
      expect(config!.areaTypeCode).toBe('PNR')
      expect(config!.typeCol).toBe('type_zone')
      expect(config!.typeVal).toBe('PNR')
      expect(config!.maxZonesForSearch).toBe(200)
      expect(config!.listIconName).toBe('Trees')
    })

    it('retourne la config pour "rnn" (Story 2.3)', () => {
      const config = getTerritoireConfig('rnn')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_protection')
      expect(config!.codeCol).toBe('code_zone')
      expect(config!.nomCol).toBe('nom_zone')
      expect(config!.areaTypeCode).toBe('RNN')
      expect(config!.typeCol).toBe('type_zone')
      expect(config!.typeVal).toBe('RNN')
      expect(config!.maxZonesForSearch).toBe(200)
      expect(config!.listIconName).toBe('Shield')
    })

    it('retourne la config pour "epci" (Story 2.4)', () => {
      const config = getTerritoireConfig('epci')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_epci')
      expect(config!.codeCol).toBe('code_zone')
      expect(config!.nomCol).toBe('nom_zone')
      expect(config!.areaTypeCode).toBe('EPCI')
      expect(config!.maxZonesForSearch).toBe(200)
      expect(config!.listIconName).toBe('Building2')
      // Pas de typeCol/typeVal — VM dédiée (pas de colonne discriminante)
      expect(config!.typeCol).toBeUndefined()
      expect(config!.typeVal).toBeUndefined()
    })

    it('retourne la config pour "mailles" (Story 2.5)', () => {
      const config = getTerritoireConfig('mailles')
      expect(config).not.toBeNull()
      expect(config!.vm).toBe('web.observatoire_mailles')
      expect(config!.codeCol).toBe('code_zone')
      expect(config!.nomCol).toBe('nom_zone')
      expect(config!.areaTypeCode).toBe('M10')
      expect(config!.maxZonesForSearch).toBe(0)
      expect(config!.listIconName).toBe('LayoutGrid')
      // VM dédiée — pas de typeCol/typeVal
      expect(config!.typeCol).toBeUndefined()
      expect(config!.typeVal).toBeUndefined()
    })

    it('retourne null pour un type inconnu', () => {
      expect(getTerritoireConfig('unknown')).toBeNull()
      expect(getTerritoireConfig('')).toBeNull()
    })
  })

  describe('TERRITOIRE_LABELS', () => {
    it('contient tous les 7 types (pluriel)', () => {
      expect(Object.keys(TERRITOIRE_LABELS)).toHaveLength(7)
      expect(TERRITOIRE_LABELS['com']).toBe('Communes')
      expect(TERRITOIRE_LABELS['znieff']).toBe('ZNIEFF Type I')
      expect(TERRITOIRE_LABELS['ens']).toBe('Espaces naturels sensibles')
      expect(TERRITOIRE_LABELS['pnr']).toBe('Parcs naturels régionaux')
      expect(TERRITOIRE_LABELS['rnn']).toBe('Réserves naturelles nationales')
      expect(TERRITOIRE_LABELS['epci']).toBe('Intercommunalités')
      expect(TERRITOIRE_LABELS['mailles']).toBe('Mailles 10×10 km')
    })
  })

  describe('TERRITOIRE_LABELS_SINGULAR', () => {
    it('contient tous les 7 types (singulier)', () => {
      expect(Object.keys(TERRITOIRE_LABELS_SINGULAR)).toHaveLength(7)
      expect(TERRITOIRE_LABELS_SINGULAR['com']).toBe('Commune')
      expect(TERRITOIRE_LABELS_SINGULAR['znieff']).toBe('ZNIEFF Type I')
      expect(TERRITOIRE_LABELS_SINGULAR['ens']).toBe('Espace naturel sensible')
      expect(TERRITOIRE_LABELS_SINGULAR['pnr']).toBe('Parc naturel régional')
      expect(TERRITOIRE_LABELS_SINGULAR['rnn']).toBe('Réserve naturelle nationale')
      expect(TERRITOIRE_LABELS_SINGULAR['epci']).toBe('Intercommunalité')
      expect(TERRITOIRE_LABELS_SINGULAR['mailles']).toBe('Maille 10×10 km')
    })
  })

  describe('TERRITOIRE_ORDER', () => {
    it('commence par "com" et contient tous les types', () => {
      expect(TERRITOIRE_ORDER[0]).toBe('com')
      expect(TERRITOIRE_ORDER).toHaveLength(7)
    })
  })

  describe('TERRITOIRE_CONFIG', () => {
    it('"com", "znieff", "ens", "pnr", "rnn", "epci" et "mailles" ont une VM définie (Stories 2.0–2.5)', () => {
      const withVM = Object.entries(TERRITOIRE_CONFIG).filter(([, v]) => v !== null)
      expect(withVM).toHaveLength(7)
      expect(withVM.map(([k]) => k)).toContain('com')
      expect(withVM.map(([k]) => k)).toContain('znieff')
      expect(withVM.map(([k]) => k)).toContain('ens')
      expect(withVM.map(([k]) => k)).toContain('pnr')
      expect(withVM.map(([k]) => k)).toContain('rnn')
      expect(withVM.map(([k]) => k)).toContain('epci')
      expect(withVM.map(([k]) => k)).toContain('mailles')
    })

    it('les configs actives ont un listIconName (Stories 2.1.5, 2.2, 2.3, 2.4, 2.5)', () => {
      expect(TERRITOIRE_CONFIG['com']!.listIconName).toBe('Home')
      expect(TERRITOIRE_CONFIG['znieff']!.listIconName).toBe('LandPlot')
      expect(TERRITOIRE_CONFIG['ens']!.listIconName).toBe('TreePine')
      expect(TERRITOIRE_CONFIG['pnr']!.listIconName).toBe('Trees')
      expect(TERRITOIRE_CONFIG['rnn']!.listIconName).toBe('Shield')
      expect(TERRITOIRE_CONFIG['epci']!.listIconName).toBe('Building2')
      expect(TERRITOIRE_CONFIG['mailles']!.listIconName).toBe('LayoutGrid')
    })

    it('pnr et rnn partagent la même VM avec typeCol/typeVal discriminants (Story 2.3)', () => {
      const pnr = TERRITOIRE_CONFIG['pnr']!
      const rnn = TERRITOIRE_CONFIG['rnn']!
      expect(pnr.vm).toBe(rnn.vm)
      expect(pnr.typeCol).toBe('type_zone')
      expect(rnn.typeCol).toBe('type_zone')
      expect(pnr.typeVal).not.toBe(rnn.typeVal)
    })
  })
  // `nbTypesTerritoireProposes` vit dans le noyau de la liste des types (story backlog-territoires-5) :
  // `src/lib/__tests__/typesTerritoire.test.ts`.
})
