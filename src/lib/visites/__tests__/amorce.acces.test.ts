// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Retours du 2026-11-02 (`spec-backlog-visites-14-retours-2026-11-02`) : aucune visite sur la
 * page du mot de passe.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { cheminSansVisite } from '../amorce'

describe('visites · cheminSansVisite', () => {
  it.each([['/acces'], ['/acces/'], ['/acces/autre']])('%s : pas de visite', (chemin) => {
    expect(cheminSansVisite(chemin)).toBe(true)
  })

  it.each([['/'], ['/territoires/'], ['/accessibilite'], ['/espece/1/acces'], [null]])('%s : visite permise', (chemin) => {
    expect(cheminSansVisite(chemin)).toBe(false)
  })
})

describe('visites · la page du mot de passe existe bien là où l’amorce l’attend', () => {
  it('`src/app/acces/page.tsx` : une route renommée rendrait la garde aveugle', () => {
    expect(fs.existsSync(path.join(__dirname, '..', '..', '..', 'app', 'acces', 'page.tsx'))).toBe(true)
  })
})
