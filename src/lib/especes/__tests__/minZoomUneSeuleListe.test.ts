// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC4 : une seule source pour les trois
 * valeurs de recul.** L'ensemble accepté à l'écriture (schéma), l'ensemble honoré à la lecture
 * (`resolveMinZoom`) et l'ensemble des options de l'écran sont tous égaux à `MIN_ZOOM_CHOICES`.
 *
 * ⚠️ Si l'écriture acceptait une valeur que la lecture n'honore pas, l'admin enregistrerait un
 * réglage sans effet ; dans l'autre sens, l'écran ne saurait pas peindre ce que le public applique.
 * Aucun des deux ne fait de bruit : ce test est le seul à pouvoir le voir.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'
import {
  DEFAULT_MIN_ZOOM,
  MIN_ZOOM_CHOICES,
  MIN_ZOOM_CHOICE_NOM,
  resolveMinZoom,
} from '../zoomLimits'

/** Large balayage : les choix, leurs voisins, et des valeurs aberrantes. */
const CANDIDATS = [
  -1, 0, 0.1, 0.15, 0.25, 0.4, 0.49, 0.5, 0.51, 0.6, 0.7, 0.74, 0.75, 0.76, 0.8, 0.9, 0.99, 1, 1.01,
  1.5, 2, 8,
]

const trie = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)

describe('AC4 : trois ensembles, une seule liste', () => {
  it('⭐ écriture : le schéma accepte EXACTEMENT `MIN_ZOOM_CHOICES`', () => {
    const acceptes = CANDIDATS.filter(
      (v) =>
        ADMIN_SCHEMAS.representations_config.safeParse({ available: ['tree'], min_zoom: v }).success
    )
    expect(acceptes).toEqual(trie(MIN_ZOOM_CHOICES))
  })

  it('⭐ lecture : `resolveMinZoom` honore EXACTEMENT `MIN_ZOOM_CHOICES`', () => {
    // Le défaut se rend lui-même par construction : on l'inclut, l'égalité porte sur tous les choix.
    const honores = CANDIDATS.filter((v) => resolveMinZoom(v) === v)
    expect(honores).toEqual(trie(MIN_ZOOM_CHOICES))
    expect(MIN_ZOOM_CHOICES).toContain(DEFAULT_MIN_ZOOM)
  })

  it('⭐ écran : les noms couvrent EXACTEMENT `MIN_ZOOM_CHOICES`', () => {
    expect(trie(Object.keys(MIN_ZOOM_CHOICE_NOM).map(Number))).toEqual(trie(MIN_ZOOM_CHOICES))
  })

  it('le schéma IMPORTE la constante, il ne recopie pas les valeurs', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../adminSchemas.ts'), 'utf8')
    expect(src).toMatch(/min_zoom:\s*z\.literal\(MIN_ZOOM_CHOICES\)/)
    expect(src).not.toMatch(/z\.literal\(\s*0\.75\s*\)/)
  })

  it('l’écran itère la constante, il ne recopie pas les valeurs', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../../app/admin/especes/ArbreVivantComposer.tsx'),
      'utf8'
    )
    expect(src).toMatch(/MIN_ZOOM_CHOICES\.map\(/)
  })
})
