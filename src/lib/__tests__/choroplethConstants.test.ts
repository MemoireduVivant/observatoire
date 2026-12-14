// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  CHOROPLETH_MAX_ZOOM,
  CHOROPLETH_FIT_MAX_ZOOM,
  isChoroplethVisibleAt,
} from '../choroplethConstants'

/**
 * Story `backlog-choropleth-f-seuil-zoom-cadrage`.
 *
 * Le bug d'origine : cinq littéraux `11` dans trois fichiers-intentions différents, dont les
 * trois `fitBounds` de `Map.tsx` — clamp de cadrage **aligné par copier-coller** sur le seuil
 * produit du layer. En MapLibre `maxzoom` est **exclusif** (le layer n'est pas rendu à
 * `zoom >= maxzoom`), donc un cadrage clampé à exactement 11 atterrit dans la zone
 * d'extinction. Invisible sur une grande instance (base régionale : `fitBounds` tombe vers 7-8),
 * systématique sur une petite (Couesnon, AuRA, un EPCI, une réserve).
 *
 * Ces tests verrouillent l'arithmétique — pas le rendu. Le choroplèthe est peint dans un
 * `<canvas>` WebGL et la suite Playwright tourne sans base de données : un E2E vert ici
 * mentirait sur sa propre couverture (cf. §Preuve de la story). La preuve du rendu est
 * manuelle (AC6).
 */
describe('choroplethConstants — seuil de zoom du choroplèthe', () => {
  // AC3 — relation CAUSALE, pas une égalité. Le cadrage DÉRIVE du seuil produit et doit
  // rester strictement en-dessous : le jour où les deux redeviennent égales, on est
  // exactement revenu à l'état d'où l'on vient.
  it('le clamp de cadrage est STRICTEMENT sous le seuil produit', () => {
    expect(CHOROPLETH_FIT_MAX_ZOOM).toBeLessThan(CHOROPLETH_MAX_ZOOM)
  })

  // AC4 — la sémantique MapLibre encodée une fois, en clair.
  it('le choroplèthe est rendu au zoom de cadrage', () => {
    expect(isChoroplethVisibleAt(CHOROPLETH_FIT_MAX_ZOOM)).toBe(true)
  })

  it('le choroplèthe est ÉTEINT au seuil lui-même (maxzoom exclusif — le cœur du bug)', () => {
    expect(isChoroplethVisibleAt(CHOROPLETH_MAX_ZOOM)).toBe(false)
  })

  it('reste éteint au-delà du seuil', () => {
    expect(isChoroplethVisibleAt(CHOROPLETH_MAX_ZOOM + 1)).toBe(false)
  })

  it('est rendu sous le seuil', () => {
    expect(isChoroplethVisibleAt(CHOROPLETH_MAX_ZOOM - 1)).toBe(true)
  })
})
