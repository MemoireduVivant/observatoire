// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests : le champ `relief` de `layers_config` (story `backlog-fonds-libres-8-relief-sans-cle`,
 * AC2, AC9).
 *
 * `relief` ABSENT n'est ni `'aucune'` ni `'maptiler'` : c'est le défaut d'usine, qui dépend de la
 * clé MapTiler d'environnement. Le résolveur ne le matérialise donc pas (il ne connaît pas la clé),
 * et l'assainisseur préserve son absence ; seule `sourceReliefResolue` décide.
 */
import { describe, it, expect } from 'vitest'
import { resolveLayersConfig, sanitizeStoredLayers } from '../layersConfig'
import { ADMIN_SCHEMAS } from '../adminSchemas'

const schema = ADMIN_SCHEMAS.layers_config

describe('résolution : l\'absence reste une absence', () => {
  it('rien de stocké, ou une valeur illisible : `null`, jamais un choix inventé', () => {
    for (const v of [undefined, {}, { relief: 'aws-terrain' }, { relief: 42 }, { relief: null }]) {
      expect(resolveLayersConfig(v).relief, JSON.stringify(v)).toBeNull()
    }
  })

  it('les quatre choix sont rendus tels quels', () => {
    for (const relief of ['aucune', 'maptiler', 'mapterhorn', 'ign-estompage']) {
      expect(resolveLayersConfig({ relief }).relief).toBe(relief)
    }
  })
})

describe('AC9 : l\'aller-retour d\'un enregistrement', () => {
  it('l\'assainisseur garde un choix valide, écarte le reste, préserve l\'absence', () => {
    expect(sanitizeStoredLayers({ relief: 'mapterhorn' })).toEqual({ relief: 'mapterhorn' })
    expect(sanitizeStoredLayers({ relief: 'aucune', enabled: false })).toEqual({ relief: 'aucune', enabled: false })
    expect(sanitizeStoredLayers({ relief: 'ign-estompage' })).toEqual({ relief: 'ign-estompage' })
    expect(sanitizeStoredLayers({ relief: 'aws-terrain' })).toEqual({})
    expect(sanitizeStoredLayers({})).toEqual({})
  })

  it('le schéma `.strict()` accepte `relief` : l\'oublier ferait rejeter en 400 tout enregistrement de /admin/carte', () => {
    for (const relief of ['aucune', 'maptiler', 'mapterhorn', 'ign-estompage']) {
      expect(schema.safeParse({ relief }).success, relief).toBe(true)
    }
    expect(schema.safeParse({ relief: 'aws-terrain' }).success).toBe(false)
    expect(schema.safeParse({ relief: null }).success).toBe(false)
  })

  it('un enregistrement de « Carte d\'accueil » (`...stocke` reposté) ne perd pas `relief`', () => {
    // Même construction que `CarteAccueilPanel.tsx` : la page part de la valeur assainie et n'écrase
    // que ses rampes.
    const stocke = sanitizeStoredLayers({ relief: 'mapterhorn', ramps: { allowed: ['viridis'] } })
    const poste = { ...stocke, ramps: { allowed: ['greens'] } }
    expect(poste.relief).toBe('mapterhorn')
    expect(schema.safeParse(poste).success).toBe(true)
  })
})
