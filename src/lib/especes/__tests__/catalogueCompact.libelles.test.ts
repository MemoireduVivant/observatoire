// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-regionale-noms-de-lieux` (AC1, AC3) : le dictionnaire des noms de lieux voyage
 * dans le payload compact, champ optionnel `pl`, sans monter `CATALOGUE_FORME_VERSION`.
 */
import { describe, it, expect } from 'vitest'
import { CATALOGUE_FORME_VERSION, decoderCatalogue, decoderLibellesPorteesLr, encoderCatalogue } from '../catalogueCompact'

const LIBELLES = { nationale: 'France métropolitaine', regions: { INSEER32: 'Hauts-de-France' } }

describe('payload compact : noms de lieux (`pl`)', () => {
  it('aller-retour : encodé dans `pl`, relu par le décodeur dédié', () => {
    const payload = encoderCatalogue([], LIBELLES)
    expect(payload.v).toBe(CATALOGUE_FORME_VERSION)
    expect(payload.pl).toEqual(LIBELLES)
    expect(decoderLibellesPorteesLr(JSON.parse(JSON.stringify(payload)))).toEqual(LIBELLES)
    // Le catalogue lui-même ne bouge pas.
    expect(decoderCatalogue(payload)).toEqual([])
  })

  it('sans dictionnaire : aucune clé `pl`, payload d’avant la story', () => {
    expect(encoderCatalogue([])).not.toHaveProperty('pl')
    expect(encoderCatalogue([], null)).not.toHaveProperty('pl')
  })

  it('ancien payload (entrée de cache d’avant le déploiement) : null, pas une erreur (AC3)', () => {
    expect(decoderLibellesPorteesLr({ v: CATALOGUE_FORME_VERSION, sp: true, l: [], e: [] })).toBeNull()
    expect(decoderLibellesPorteesLr(null)).toBeNull()
    expect(decoderLibellesPorteesLr([])).toBeNull()
  })

  it('valeurs mal formées écartées, jamais servies à l’écran', () => {
    const out = decoderLibellesPorteesLr({ pl: { nationale: 3, europeenne: 'Europe', regions: { INSEER32: 'Hauts-de-France', X: 4 } } })
    expect(out).toEqual({ europeenne: 'Europe', regions: { INSEER32: 'Hauts-de-France' } })
    expect(decoderLibellesPorteesLr({ pl: 'x' })).toBeNull()
  })
})
