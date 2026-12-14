// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story A3 (AC11 / D-A3-5, emplacement n°1) — l'attribution de la source GÉOGRAPHIQUE,
 * lisible du visiteur là où la carte est vue.
 *
 * ## Pourquoi une clé de tenant, et jamais une ligne écrite dans le composant
 *
 * Le polygone du PNR Livradois-Forez vient d'OpenStreetMap via magOSM, sous **ODbL**, dont
 * l'attribution est une exigence dure. Mais les contours d'une autre instance viennent de l'IGN par
 * GeoNature, et ceux de la prochaine instance viendront d'ailleurs encore : une mention
 * OSM écrite en dur s'afficherait sur des instances dont les contours ne doivent rien à
 * OSM — c'est la relique multi-tenant que ce produit chasse (`GENERIC_DATA_PROVIDER`,
 * `seo.data_provider`). Le champ est donc **frère de `data_provider`**, dans la même clé
 * `seo` : zéro nouvelle clé admin, zéro whitelist à toucher, zéro migration.
 *
 * ## La règle de défaut, et son sens juridique
 *
 * ⛔ **Aucun défaut, jamais.** Les autres résolveurs de ce dépôt replient sur un statu quo
 * ou sur OFF ; celui-ci rend `undefined` et la carte n'affiche alors AUCUNE mention
 * supplémentaire. Inventer un défaut serait attribuer une source qu'on ne connaît pas :
 * une attribution fausse est pire qu'une attribution absente, parce qu'elle est crue.
 */
import { describe, expect, it } from 'vitest'
import { attributionGeo } from '../attributionGeo'

describe('attributionGeo — la mention de source géographique du tenant', () => {
  it('rend la mention du tenant quand elle est posée', () => {
    expect(
      attributionGeo({
        geo_attribution: 'Contours : © les contributeurs OpenStreetMap — ODbL',
      }),
    ).toBe('Contours : © les contributeurs OpenStreetMap — ODbL')
  })

  it('⛔ rend `undefined` quand la clé est absente : aucune mention INVENTÉE', () => {
    // Une attribution par défaut serait une source affirmée sans être connue — et une
    // attribution fausse est crue, là où une attribution absente est seulement absente.
    expect(attributionGeo({})).toBeUndefined()
    expect(attributionGeo(undefined)).toBeUndefined()
  })

  it('une chaîne vide ou blanche vaut ABSENCE, pas une mention vide', () => {
    // Sans cela, MapLibre afficherait une puce de séparation suivie de rien dans le
    // panneau « i » : le tenant croirait avoir posé sa mention.
    expect(attributionGeo({ geo_attribution: '' })).toBeUndefined()
    expect(attributionGeo({ geo_attribution: '   ' })).toBeUndefined()
  })

  it('la valeur est nettoyée de ses blancs de bord', () => {
    expect(attributionGeo({ geo_attribution: '  ODbL  ' })).toBe('ODbL')
  })

  it('⛔ ne retombe JAMAIS sur `data_provider` : deux sources, deux licences', () => {
    // `data_provider` nomme le fournisseur des OBSERVATIONS (GBIF, SINP, GeoNature) ;
    // celui-ci nomme la source des CONTOURS. Sur l'instance PNR ils diffèrent, et leurs
    // licences aussi — GBIF est un agrégat CC0/CC-BY/CC-BY-NC, le contour est ODbL, dont
    // le partage à l'identique se propage aux bases dérivées. Un repli de l'un sur
    // l'autre attribuerait la carte au fournisseur des points.
    expect(attributionGeo({ data_provider: 'GBIF' })).toBeUndefined()
  })
})
