// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests : l'URL WMTS de la Géoplateforme IGN (story `backlog-fonds-libres-9-estompage-ign`).
 *
 * `wmtsIgn` sert les fonds IGN raster et l'estompage. Les URL des fonds existants sont figées octet
 * pour octet : l'extraction ne doit rien changer à ce que le navigateur demande (AC11).
 */
import { describe, it, expect } from 'vitest'
import { wmtsIgn } from '../wmtsIgn'
import { PREDEFINED_BASEMAPS } from '../../basemapConfig'

const tuilesDu = (cle: string) => {
  const fond = PREDEFINED_BASEMAPS.find((f) => f.key === cle)
  if (!fond || fond.source.kind !== 'raster') throw new Error(`fond raster ${cle} absent`)
  return fond.source.tiles
}

describe('wmtsIgn', () => {
  it('AC11 : les fonds IGN raster gardent leur URL, octet pour octet', () => {
    expect(tuilesDu('ign')).toBe(
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    )
    expect(tuilesDu('ign-ortho')).toBe(
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    )
  })

  it('style et matrice de tuiles en paramètres, `normal` et `PM` par défaut', () => {
    expect(wmtsIgn('X', 'image/png')).toContain('&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&')
    expect(wmtsIgn('X', 'image/png', 'estompage_grayscale', 'PM_0_15')).toContain(
      '&STYLE=estompage_grayscale&FORMAT=image/png&TILEMATRIXSET=PM_0_15&',
    )
  })
})
