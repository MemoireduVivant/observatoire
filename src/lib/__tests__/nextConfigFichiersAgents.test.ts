// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Garde : `next dev` n'écrit aucun fichier pour agents à la racine du dépôt. Sans les deux
 * réglages, Next 16 y crée un `AGENTS.md` à chaque lancement, et le recrée s'il est supprimé : un
 * fichier non suivi qui rend invalide toute mesure de la suite E2E (l'état du code doit être le même
 * avant et après), et qui entrerait dans le dépôt publié. Réglages lus sur l'objet qu'exporte
 * `next.config.js`, pas sur la configuration que Next en déduit.
 */
import { createRequire } from 'node:module'
import { describe, it, expect } from 'vitest'

const require = createRequire(import.meta.url)
const config = require('../../../next.config.js')

describe('next.config.js : aucun fichier pour agents écrit par Next', () => {
  it('agentRules vaut false', () => {
    expect(config.agentRules).toBe(false)
  })

  it('experimental.agentUpgrade vaut false', () => {
    expect(config.experimental?.agentUpgrade).toBe(false)
  })

  it('experimental.agentFeedback n’est pas activé (il écrit dans le même fichier)', () => {
    expect(config.experimental?.agentFeedback ?? false).toBe(false)
  })
})
