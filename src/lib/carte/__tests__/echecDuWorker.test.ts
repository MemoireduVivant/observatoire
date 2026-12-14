// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'échec d'un worker de MapLibre n'a pas de classe d'erreur à lui : son libellé est le seul signe.
 * Le test le relit dans le fichier que le site sert, pour qu'une montée de MapLibre qui le reformule
 * fasse rougir ce test au lieu de rendre le filtre muet.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LIBELLE_ECHEC_DU_WORKER, estEchecDuWorker } from '../echecDuWorker'

const SERVI = join(process.cwd(), 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl.mjs')

/** Les messages des erreurs que MapLibre construit avec un texte écrit en dur ; le fichier servi est minifié, sans `new`. */
function messagesDErreur(code: string): string[] {
  return [...code.matchAll(/\bError\((['"`])((?:(?!\1).)*)\1\)/g)].map((m) => m[2])
}

describe('estEchecDuWorker', () => {
  it('le fichier servi par le site construit l’erreur du worker avec le libellé reconnu', () => {
    const lus = messagesDErreur(readFileSync(SERVI, 'utf-8')).filter((m) => /^Worker\b/.test(m))
    expect(lus.length, 'aucune erreur de worker trouvée dans maplibre-gl.mjs : le détecteur a cessé de voir').toBeGreaterThan(0)
    expect(lus.filter((m) => !m.startsWith(LIBELLE_ECHEC_DU_WORKER)), 'MapLibre a reformulé l’erreur du worker : mettre à jour LIBELLE_ECHEC_DU_WORKER').toEqual([])
  })

  it('le détecteur des messages lit les trois formes de chaîne, avec ou sans `new`, et pas les autres classes', () => {
    expect(messagesDErreur(`a(new Error('Worker x'));b(Error("Worker y"));c(/* @__PURE__ */ Error(\`Worker z\`))`)).toEqual(['Worker x', 'Worker y', 'Worker z'])
    expect(messagesDErreur(`new TypeError('Worker x');new ErrorEvent('Worker y')`)).toEqual([])
  })

  it('reconnaît l’événement de carte de l’échec du worker', () => {
    const e = { type: 'error', error: new Error('Worker failed to load. Check that the worker URL is correct.') }
    expect(estEchecDuWorker(e)).toBe(true)
  })

  it('ne reconnaît ni une erreur de tuile, ni un style illisible, ni un événement vide', () => {
    expect(estEchecDuWorker({ type: 'error', error: new Error('404'), sourceId: 'openmaptiles' })).toBe(false)
    expect(estEchecDuWorker({ type: 'error', error: new Error('Failed to fetch') })).toBe(false)
    expect(estEchecDuWorker({ type: 'error', error: { message: 42 } })).toBe(false)
    expect(estEchecDuWorker({ type: 'error' })).toBe(false)
    expect(estEchecDuWorker(null)).toBe(false)
    expect(estEchecDuWorker(undefined)).toBe(false)
  })
})
