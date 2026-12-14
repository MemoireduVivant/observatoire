// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13a (AC5) : un seul formateur pour « Modifié le », fuseau `Europe/Paris`
 * fixé. Sans fuseau, la chaîne dépend de celui du serveur : un conteneur en UTC affichait 12:05
 * pour un réglage enregistré à 14:05 à Paris.
 */
import { describe, it, expect } from 'vitest'
import { formaterModifieLe, plusRecenteModifieLe } from '../formaterModifieLe'

describe('formaterModifieLe', () => {
  it('rend l’heure de Paris en été (UTC+2)', () => {
    expect(formaterModifieLe(new Date('2026-10-02T12:05:00Z'))).toBe('02/10/2026 à 14:05')
  })

  it('rend l’heure de Paris en hiver (UTC+1)', () => {
    expect(formaterModifieLe(new Date('2026-01-15T12:05:00Z'))).toBe('15/01/2026 à 13:05')
  })

  it('le jour suit Paris, pas UTC : 23:30 UTC un 31 décembre est déjà le 1er janvier', () => {
    expect(formaterModifieLe(new Date('2026-12-31T23:30:00Z'))).toBe('01/01/2027 à 00:30')
  })

  it('accepte la chaîne ISO que rend le lot (`updated_at` d’un `saveMany`)', () => {
    expect(formaterModifieLe('2026-10-02T12:05:00.123Z')).toBe('02/10/2026 à 14:05')
  })

  it('rend null pour une date absente ou illisible, jamais « Invalid Date »', () => {
    expect(formaterModifieLe(null)).toBeNull()
    expect(formaterModifieLe(undefined)).toBeNull()
    expect(formaterModifieLe('pas une date')).toBeNull()
  })
})

/**
 * Story backlog-admin-13c : une carte qui écrit deux clés (Page Espèces, « Composition de la page
 * Espèces » : `features` et `statuts_config`) date par la plus récente des deux.
 */
describe('plusRecenteModifieLe', () => {
  it('compare l’année, puis le mois, le jour et l’heure, jamais l’ordre des chaînes', () => {
    expect(plusRecenteModifieLe('31/12/2025 à 23:59', '01/01/2026 à 00:00')).toBe('01/01/2026 à 00:00')
    expect(plusRecenteModifieLe('02/10/2026 à 14:05', '02/09/2026 à 18:00')).toBe('02/10/2026 à 14:05')
    expect(plusRecenteModifieLe('02/10/2026 à 09:05', '02/10/2026 à 14:00')).toBe('02/10/2026 à 14:00')
  })

  it('une date absente ou illisible cède à l’autre ; deux absentes rendent null', () => {
    expect(plusRecenteModifieLe(null, '02/10/2026 à 14:05')).toBe('02/10/2026 à 14:05')
    expect(plusRecenteModifieLe('02/10/2026 à 14:05', undefined)).toBe('02/10/2026 à 14:05')
    expect(plusRecenteModifieLe('illisible', '02/10/2026 à 14:05')).toBe('02/10/2026 à 14:05')
    expect(plusRecenteModifieLe(null, null)).toBeNull()
  })
})
