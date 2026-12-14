// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « Cette zone porte des données publiques » (story `backlog-sensibilite-4`) : le filtre se fait à
 * la lecture sur la VM zonale du type, qui lit la couche de diffusion, jamais sur la source. Lu par
 * la tuile de contours et sa table ; les contours simplifiés des routes GeoJSON, qui le portaient
 * aussi, sont retirés (story `backlog-contours-7-retrait`).
 */
import { describe, it, expect } from 'vitest'
import { sqlZonePorteDesDonnees } from '../contoursZones'
import { TERRITOIRE_CONFIG } from '../territoireConfig'

describe('sqlZonePorteDesDonnees', () => {
  it('filtre sur la VM zonale du type, par son code de zone', () => {
    const { clause, params } = sqlZonePorteDesDonnees(TERRITOIRE_CONFIG.znieff!, 'c.area_code', 5)
    expect(clause).toBe('EXISTS (SELECT 1 FROM web.observatoire_znieff z WHERE z.code_zone = c.area_code)')
    expect(params).toEqual([])
  })

  it('PNR et RNN : le discriminant passe en paramètre positionnel, jamais interpolé', () => {
    const { clause, params } = sqlZonePorteDesDonnees(TERRITOIRE_CONFIG.rnn!, 'c.area_code', 5)
    expect(clause).toMatch(/z\.type_zone = \$5/)
    expect(clause).not.toMatch(/'RNN'/)
    expect(params).toEqual(['RNN'])
  })

  it('communes : la colonne de code de la VM est `insee`', () => {
    const { clause } = sqlZonePorteDesDonnees(TERRITOIRE_CONFIG.com!, 'c.area_code', 5)
    expect(clause).toMatch(/z\.insee = c\.area_code/)
  })

  it('ne lit jamais la source', () => {
    for (const config of Object.values(TERRITOIRE_CONFIG)) {
      const { clause } = sqlZonePorteDesDonnees(config!, 'c.area_code', 5)
      expect(clause).not.toMatch(/gn_synthese|cor_area_synthese/)
    }
  })
})
