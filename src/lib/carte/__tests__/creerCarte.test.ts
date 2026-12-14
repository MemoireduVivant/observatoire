// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La porte de création d'une carte : un constructeur qui lève rend `null` et une ligne d'erreur,
 * jamais une exception ; un constructeur qui réussit rend la carte, avec les options reçues.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

const construction = vi.hoisted(() => ({ leve: null as Error | null, options: [] as unknown[] }))

vi.mock('maplibre-gl', () => ({
  setWorkerUrl: vi.fn(),
  Map: class {
    options: unknown
    constructor(options: unknown) {
      construction.options.push(options)
      if (construction.leve) throw construction.leve
      this.options = options
    }
  },
}))

import { creerCarte } from '../creerCarte'

/** L'erreur que lève MapLibre 6 sans WebGL2 : même nom, même message. */
function erreurGpu(): Error {
  const e = new Error('WebGL2 is required to display this map.')
  e.name = 'GPUInitializationError'
  return e
}

afterEach(() => {
  construction.leve = null
  construction.options.length = 0
  vi.restoreAllMocks()
})

describe('creerCarte', () => {
  it('un constructeur qui lève : null, une ligne d’erreur avec l’erreur jointe, aucune levée', () => {
    const erreur = erreurGpu()
    construction.leve = erreur
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})

    let carte: unknown = 'non appelée'
    expect(() => { carte = creerCarte({ container: document.createElement('div') }) }).not.toThrow()

    expect(carte).toBeNull()
    expect(journal).toHaveBeenCalledTimes(1)
    expect(journal.mock.calls[0]).toContain(erreur)
  })

  it('toute erreur du constructeur, pas seulement celle du dessin', () => {
    construction.leve = new TypeError('autre chose')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(creerCarte({ container: document.createElement('div') })).toBeNull()
  })

  it('un constructeur qui réussit : la carte, construite une fois avec les options reçues', () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    const options = { container: document.createElement('div'), zoom: 5 }

    const carte = creerCarte(options) as unknown as { options: unknown }

    expect(carte).not.toBeNull()
    expect(carte.options).toBe(options)
    expect(construction.options).toEqual([options])
    expect(journal).not.toHaveBeenCalled()
  })
})
