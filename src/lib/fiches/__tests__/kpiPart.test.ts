// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC4) : sous un filtre posé par l'utilisateur (ou
 * hérité de l'accueil), le KPI « Observations » dit la part, « 38 sur 412 ».
 */
import { describe, it, expect } from 'vitest'
import { totalSiPart } from '../kpiPart'

describe('totalSiPart', () => {
  it('filtre actif et valeur réduite : le total à afficher', () => {
    expect(totalSiPart(38, 412, true)).toBe(412)
  })
  it('aucun filtre utilisateur (défaut admin seul) : rien', () => {
    expect(totalSiPart(300, 412, false)).toBeNull()
  })
  it('« 412 sur 412 » n’apprend rien : rien', () => {
    expect(totalSiPart(412, 412, true)).toBeNull()
  })
  it('somme de zones au-delà du total distinct (plusieurs lieux) : rien, jamais « 520 sur 412 »', () => {
    expect(totalSiPart(520, 412, true)).toBeNull()
  })
  it('total inconnu : rien', () => {
    expect(totalSiPart(38, null, true)).toBeNull()
    expect(totalSiPart(38, undefined, true)).toBeNull()
  })
})
