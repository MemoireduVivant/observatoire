// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-8, AC1) : `VISITES_INSTANCE`, la seule porte d'une visite.
 *
 * ⚠️ Chaque test recharge le module (`vi.resetModules`) : l'alerte d'une valeur inconnue est émise
 * UNE fois par process, et le registre de contenu lit `NODE_ENV` à son évaluation.
 */
import { describe, it, expect, vi, afterEach } from 'vitest'

async function charger() {
  vi.resetModules()
  return import('../instance')
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('visites · VISITES_INSTANCE (D1-8)', () => {
  it('absente : aucune visite, et aucun bruit', async () => {
    vi.stubEnv('VISITES_INSTANCE', '')
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { lireVisitesInstance } = await charger()
    expect(lireVisitesInstance()).toBeNull()
    expect(erreur).not.toHaveBeenCalled()
  })

  it('posée mais inconnue : aucune visite, et UN SEUL console.error qui nomme la valeur reçue', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'parc-imaginaire')
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    const avertissement = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { lireVisitesInstance } = await charger()
    expect(lireVisitesInstance()).toBeNull()
    expect(lireVisitesInstance()).toBeNull()
    expect(lireVisitesInstance()).toBeNull()
    expect(erreur).toHaveBeenCalledTimes(1)
    expect(String(erreur.mock.calls[0].join(' '))).toContain('parc-imaginaire')
    // ⛔ `build:prod` retire les console.warn de src/ : l'alerte disparaîtrait en production.
    expect(avertissement).not.toHaveBeenCalled()
  })

  it('connue : le slug est rendu tel quel', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { lireVisitesInstance } = await charger()
    expect(lireVisitesInstance()).toBe('__test__')
    expect(erreur).not.toHaveBeenCalled()
  })

  it('espaces autour de la valeur : tolérés', async () => {
    vi.stubEnv('VISITES_INSTANCE', '  __test__ ')
    const { lireVisitesInstance } = await charger()
    expect(lireVisitesInstance()).toBe('__test__')
  })

  it('⛔ le parcours de test n’existe pas en production, même posé', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { lireVisitesInstance } = await charger()
    expect(lireVisitesInstance()).toBeNull()
    expect(erreur).toHaveBeenCalledTimes(1)
  })
})
