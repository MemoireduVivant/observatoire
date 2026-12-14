// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Module serveur du lien « Code source » : la variable est lue à chaque appel, la version vient
 * de `package.json`, et une variable refusée n'écrit qu'une ligne au journal, sans sa valeur.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import paquet from '../../../package.json'

const DEFAUT = `https://github.com/memoireduvivant/observatoire/tree/v${paquet.version}`

async function charger() {
  vi.resetModules()
  return (await import('../lienCodeSource')).getLienCodeSource
}

describe('getLienCodeSource', () => {
  beforeEach(() => {
    vi.stubEnv('APP_SOURCE_CODE_URL', '')
    vi.stubEnv('APP_COMMIT_SHA', '')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('sans variable, le dépôt public à l’étiquette de la version de `package.json`', async () => {
    const getLienCodeSource = await charger()
    expect(getLienCodeSource()).toBe(DEFAUT)
  })

  it('la variable est relue à chaque appel', async () => {
    const getLienCodeSource = await charger()
    expect(getLienCodeSource()).toBe(DEFAUT)
    vi.stubEnv('APP_SOURCE_CODE_URL', 'https://forge.example/org/depot/src/tag/v{version}')
    expect(getLienCodeSource()).toBe(`https://forge.example/org/depot/src/tag/v${paquet.version}`)
  })

  it('un SHA connu ne change pas le lien', async () => {
    vi.stubEnv('APP_COMMIT_SHA', 'abcdef1234567890')
    const getLienCodeSource = await charger()
    expect(getLienCodeSource()).toBe(DEFAUT)
    expect(getLienCodeSource()).not.toContain('abcdef1')
  })

  it('une variable refusée sert le défaut et n’écrit qu’une ligne, sans la valeur', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('APP_SOURCE_CODE_URL', 'javascript:alert(1)')
    const getLienCodeSource = await charger()
    expect(getLienCodeSource()).toBe(DEFAUT)
    expect(getLienCodeSource()).toBe(DEFAUT)
    expect(erreur).toHaveBeenCalledTimes(1)
    expect(String(erreur.mock.calls[0][0])).toContain('APP_SOURCE_CODE_URL')
    expect(String(erreur.mock.calls[0][0])).not.toContain('javascript')
  })

  it('une variable valide n’écrit rien au journal', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('APP_SOURCE_CODE_URL', 'https://forge.example/org/depot')
    const getLienCodeSource = await charger()
    expect(getLienCodeSource()).toBe('https://forge.example/org/depot')
    expect(erreur).not.toHaveBeenCalled()
  })
})
