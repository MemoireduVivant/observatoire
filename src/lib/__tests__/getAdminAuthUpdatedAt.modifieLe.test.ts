// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c (AC5) : la page Sécurité date ses deux cartes par le formateur unique
 * `formaterModifieLe` (fuseau `Europe/Paris` fixé, « JJ/MM/AAAA à HH:MM »). L'ancien formateur
 * suivait le fuseau du processus et taisait le « à » : « 02/10/2026 12:05 » dans un conteneur en
 * UTC, pour un mot de passe changé à 14:05 à Paris.
 */
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest'

// ⚠️ Posé AVANT les imports (`vi.hoisted`), patron de `admin-config-get-modifie-le.test.ts` : le
// formateur construit ses `Intl.DateTimeFormat` au chargement du module.
const tzAvant = vi.hoisted(() => {
  const avant = process.env.TZ
  process.env.TZ = 'UTC'
  return avant
})
afterAll(() => {
  if (tzAvant === undefined) delete process.env.TZ
  else process.env.TZ = tzAvant
})

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { getAdminAuthUpdatedAt, getSiteAccessUpdatedAt } from '../adminConfig'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

describe('Sécurité : « Modifié le » au formateur unique', () => {
  it('getAdminAuthUpdatedAt rend l’heure de Paris, avec « à »', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date('2026-10-02T12:05:00Z') }] } as never)
    expect(await getAdminAuthUpdatedAt()).toBe('02/10/2026 à 14:05')
    expect(mockQuery.mock.calls[0][1]).toEqual(['admin_auth'])
  })

  it('getSiteAccessUpdatedAt lit la date de `site_access`, jamais sa valeur', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date('2026-01-15T12:05:00Z') }] } as never)
    expect(await getSiteAccessUpdatedAt()).toBe('15/01/2026 à 13:05')
    expect(mockQuery.mock.calls[0][1]).toEqual(['site_access'])
    expect(String(mockQuery.mock.calls[0][0])).not.toMatch(/\bvalue\b/)
  })

  it('aucune ligne, ou une base qui ne répond pas : null, jamais une erreur', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] } as never)
    expect(await getAdminAuthUpdatedAt()).toBeNull()
    mockQuery.mockRejectedValueOnce(new Error('ECONNREFUSED'))
    expect(await getSiteAccessUpdatedAt()).toBeNull()
  })
})
