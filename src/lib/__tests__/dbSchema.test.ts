// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { DB_SCHEMA, USE_GEOM_SIMPLIFIED, vm } from '../dbSchema'

describe('dbSchema — multi-tenant DB schema resolution', () => {
  describe('DB_SCHEMA default', () => {
    it('vaut "web" par défaut en environnement de test', () => {
      // src/test/setup.ts force DB_SCHEMA ??= 'web' avant le chargement des modules
      expect(DB_SCHEMA).toBe('web')
    })
  })

  describe('USE_GEOM_SIMPLIFIED default', () => {
    it('vaut true par défaut en environnement de test', () => {
      // src/test/setup.ts force USE_GEOM_SIMPLIFIED ??= 'true'
      expect(USE_GEOM_SIMPLIFIED).toBe(true)
    })
  })

  describe('vm() — qualification du nom de table', () => {
    it('préfixe le nom avec DB_SCHEMA pour les VMs observatoire_*', () => {
      expect(vm('observatoire_commune')).toBe('web.observatoire_commune')
      expect(vm('observatoire_znieff')).toBe('web.observatoire_znieff')
      expect(vm('observatoire_protection')).toBe('web.observatoire_protection')
      expect(vm('observatoire_epci')).toBe('web.observatoire_epci')
      expect(vm('observatoire_mailles')).toBe('web.observatoire_mailles')
    })

    it('préfixe le nom avec DB_SCHEMA pour geom_simplified', () => {
      expect(vm('geom_simplified')).toBe('web.geom_simplified')
    })

    it('préfixe le nom avec DB_SCHEMA pour les tables admin', () => {
      expect(vm('admin_config')).toBe('web.admin_config')
      expect(vm('stat_info_overrides')).toBe('web.stat_info_overrides')
      expect(vm('choropleth_config')).toBe('web.choropleth_config')
    })
  })

  // Note : pour tester le cas DB_SCHEMA='mdv', il faut isoler le test dans un
  // fichier séparé qui set process.env.DB_SCHEMA AVANT l'import du module
  // dbSchema (les consts sont captées au module load). Ne pas reproduire ici
  // pour éviter les fuites entre fichiers de test.
})

describe('diffusion() : objets de la couche de diffusion (story backlog-sensibilite-3)', () => {
  it('qualifie un objet connu par le schéma fixe, quel que soit DB_SCHEMA', async () => {
    const { diffusion } = await import('../dbSchema')
    expect(diffusion('obs_diffusion')).toBe('diffusion.obs_diffusion')
    expect(diffusion('obs_zone_publique')).toBe('diffusion.obs_zone_publique')
  })

  it('refuse un nom hors de la liste fermée (sensi, injection)', async () => {
    const { diffusion } = await import('../dbSchema')
    expect(() => diffusion('obs_sensibilite' as never)).toThrow(/objet inconnu/)
    expect(() => diffusion('obs_diffusion; DROP TABLE x' as never)).toThrow(/objet inconnu/)
  })
})
