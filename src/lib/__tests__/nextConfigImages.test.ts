// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Garde : l'optimiseur d'images de Next reste fermé. Le produit n'emploie pas `next/image` ;
 * ouvert, `/_next/image` accepte toute adresse du site, la recalcule et en écrit une copie sur
 * disque par variante de requête, sans que le proxy la voie.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const require = createRequire(import.meta.url)
const config = require('../../../next.config.js')

describe('next.config.js : optimiseur d’images fermé', () => {
  it('images.unoptimized vaut true : /_next/image répond 404', () => {
    expect(config.images?.unoptimized).toBe(true)
  })

  it('aucun fichier de src n’importe next/image (sinon ses images ne seraient plus optimisées)', () => {
    const SRC = path.resolve(__dirname, '../..')
    const importateurs: string[] = []
    const parcourir = (dir: string): void => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__' && e.name !== 'node_modules') parcourir(p)
        } else if (/\.tsx?$/.test(e.name) && /from\s+['"]next\/image['"]/.test(fs.readFileSync(p, 'utf8'))) {
          importateurs.push(path.relative(SRC, p))
        }
      }
    }
    parcourir(SRC)
    expect(importateurs).toEqual([])
  })
})
