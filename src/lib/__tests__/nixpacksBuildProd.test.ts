// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Les instances construites par Nixpacks passent par `npm run build:prod`, imposé par le dépôt :
 * sans `[phases.build]`, Nixpacks lance `npm run build` quand le champ de commande de
 * l'application est vide, et saute en silence le contrôle du worker, la garde du correctif de
 * Next et `lint:style`. Ce test lit `nixpacks.toml` en texte ; il ne voit pas le champ de
 * Coolify, qui l'emporte quand il est rempli (à laisser vide).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RACINE = join(__dirname, '..', '..', '..')

/** Les clés de chaque section, commentaires et lignes vides retirés. */
function sections(toml: string): Map<string, string[]> {
  const parSection = new Map<string, string[]>()
  let courante = ''
  for (const brute of toml.split('\n')) {
    const ligne = brute.replace(/#.*$/, '').trim()
    if (!ligne) continue
    const entete = /^\[([^\]]+)\]$/.exec(ligne)
    if (entete) {
      courante = entete[1].trim()
      continue
    }
    parSection.set(courante, [...(parSection.get(courante) ?? []), ligne])
  }
  return parSection
}

describe('nixpacks.toml : la construction passe par build:prod', () => {
  const build = sections(readFileSync(join(RACINE, 'nixpacks.toml'), 'utf8')).get('phases.build') ?? []

  it('porte `[phases.build]` avec une seule commande, `npm run build:prod`', () => {
    const cmds = build.find((l) => /^cmds\s*=/.test(l))
    expect(cmds, 'nixpacks.toml : [phases.build] sans cmds, Nixpacks lancerait `npm run build`').toBeDefined()
    expect(cmds?.replace(/^cmds\s*=\s*/, '')).toBe('["npm run build:prod"]')
  })

  it('ne garde pas les commandes par défaut de Nixpacks (`...`)', () => {
    expect(build.join('\n')).not.toContain('...')
  })

  it('`build:prod` existe dans package.json et lance `next build`', () => {
    const scripts = JSON.parse(readFileSync(join(RACINE, 'package.json'), 'utf8')).scripts as Record<string, string>
    expect(scripts['build:prod']).toMatch(/\bnext build\b/)
  })
})
