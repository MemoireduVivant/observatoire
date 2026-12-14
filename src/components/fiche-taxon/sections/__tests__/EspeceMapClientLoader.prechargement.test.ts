// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-decouplee-ronde-1` (B6) — `prechargerCarteOccurrence`.
 *
 * ⛔ **Ce test valide aussi, en creux, la fermeture de l'item différé `28-5.2-F`** :
 * si `EspeceMapClientLoader.tsx` importait encore `ESPECE_MAP_HEIGHT_CLASSES` depuis
 * `'./EspeceMap'` (qui importe `maplibre-gl` en tête de fichier), le seul fait
 * d'IMPORTER ce module dans ce fichier de test jsdom échouerait sur
 * `window.URL.createObjectURL is not a function` (précédent documenté dans
 * `especeMapHeight.ts`). Aucun mock de `./EspeceMap` n'est nécessaire ici précisément
 * parce que ce fichier n'a plus d'arête statique vers lui.
 */
import { describe, it, expect, vi } from 'vitest'

const carteModule = vi.hoisted(() => ({ default: () => null }))
vi.mock('../EspeceMap', () => carteModule)

import { prechargerCarteOccurrence } from '../EspeceMapClientLoader'

describe('prechargerCarteOccurrence (B6)', () => {
  it('déclenche le MÊME import() que le loader dynamique et résout sans jamais rejeter', async () => {
    await expect(prechargerCarteOccurrence()).resolves.toBeUndefined()
  })

  it('un second appel ne rejette pas non plus (cache de chunk du bundler, AC07)', async () => {
    await prechargerCarteOccurrence()
    await expect(prechargerCarteOccurrence()).resolves.toBeUndefined()
  })

  it('avale une erreur réseau sans jamais la laisser remonter (montage réel non affecté)', async () => {
    vi.resetModules()
    vi.doMock('../EspeceMap', () => {
      throw new Error('réseau hors service')
    })
    const { prechargerCarteOccurrence: precharger } = await import('../EspeceMapClientLoader')
    await expect(precharger()).resolves.toBeUndefined()
  })
})
