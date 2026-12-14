// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Alerte de démarrage de la barrière de la source (story `backlog-sensibilite-5b`, C10, T7).
 * INV-012 (énoncé canonique: docs/invariants/README.md)
 *
 * États `ok`, `rompue`, `sans_objet`, `indisponible`, base injoignable, délai : jamais
 * d'exception, jamais d'attente au démarrage, un seul `console.error`, sur `rompue` seulement.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { register } from '../instrumentation'
import { alerterSiBarriereRompue, messageBarriereRompue } from '@/lib/barriereDemarrage'

const mockQuery = vi.mocked(pool.query)
const ligne = (existe: boolean, lisible: boolean) => ({ rows: [{ existe, lisible }] }) as never
let erreur: ReturnType<typeof vi.spyOn>
const env = { ...process.env }

beforeEach(() => {
  erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
  process.env.DB_NAME = 'base_essai_barriere'
  process.env.DB_USER = 'geonatadmin_exemple'
  process.env.DB_PASSWORD = 'secret-a-ne-jamais-ecrire'
})

afterEach(() => {
  mockQuery.mockReset()
  erreur.mockRestore()
  vi.useRealTimers()
  process.env = { ...env }
})

describe('alerterSiBarriereRompue : la vraie lecture (lireBarriereSource, requête du catalogue)', () => {
  it('rompue : un seul console.error, nommé (base, compte), sans mot de passe', async () => {
    mockQuery.mockResolvedValueOnce(ligne(true, true))
    await expect(alerterSiBarriereRompue()).resolves.toBe('rompue')
    expect(erreur).toHaveBeenCalledTimes(1)
    const message = String(erreur.mock.calls[0][0])
    expect(message).toContain('[barriere-source]')
    expect(message).toContain('base_essai_barriere')
    expect(message).toContain('geonatadmin_exemple')
    expect(message).not.toContain('secret-a-ne-jamais-ecrire')
  })

  it.each([
    ['ok', ligne(true, false)],
    ['sans_objet', ligne(false, false)],
    ['indisponible', { rows: [] } as never],
  ])('%s : rien dans le journal', async (attendu, reponse) => {
    mockQuery.mockResolvedValueOnce(reponse)
    await expect(alerterSiBarriereRompue()).resolves.toBe(attendu)
    expect(erreur).not.toHaveBeenCalled()
  })

  it('base injoignable : indisponible, aucune exception, rien dans le journal', async () => {
    mockQuery.mockRejectedValueOnce(new Error('connect ECONNREFUSED 127.0.0.1:5432'))
    await expect(alerterSiBarriereRompue()).resolves.toBe('indisponible')
    expect(erreur).not.toHaveBeenCalled()
  })

  it('base qui ne répond pas : indisponible au délai de 2 s, rien dans le journal', async () => {
    vi.useFakeTimers()
    mockQuery.mockReturnValueOnce(new Promise(() => {}) as never)
    const p = alerterSiBarriereRompue()
    await vi.advanceTimersByTimeAsync(2000)
    await expect(p).resolves.toBe('indisponible')
    expect(erreur).not.toHaveBeenCalled()
  })

  it('une lecture qui lève quand même : jamais d’exception propagée', async () => {
    await expect(alerterSiBarriereRompue(async () => { throw new Error('boum') })).resolves.toBe('erreur')
    expect(erreur).not.toHaveBeenCalled()
  })
})

describe('register : le démarrage n’attend jamais la base', () => {
  it('Edge : aucune lecture', () => {
    process.env.NEXT_RUNTIME = 'edge'
    register()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('Node : rend la main avant la réponse de la base, puis journalise si rompue', async () => {
    process.env.NEXT_RUNTIME = 'nodejs'
    let repondre: (v: unknown) => void = () => {}
    mockQuery.mockReturnValueOnce(new Promise((r) => { repondre = r }) as never)
    expect(register()).toBeUndefined()
    expect(erreur).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(mockQuery).toHaveBeenCalledTimes(1))
    repondre(ligne(true, true))
    await vi.waitFor(() => expect(erreur).toHaveBeenCalledTimes(1))
  })

  it('le message garde un repli lisible sans variables', () => {
    expect(messageBarriereRompue(undefined, undefined)).toContain('« ? »')
  })
})
