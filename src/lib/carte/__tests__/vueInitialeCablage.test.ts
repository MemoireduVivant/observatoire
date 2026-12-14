// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cartes-vue-initiale-neutre` : aucune carte ne s'ouvre sur le territoire d'une
 * instance écrit en dur.
 *
 * Trouvé en répétition de la visite guidée du PNR Livradois-Forez (2026-10-17) : la carte
 * d'occurrence de la fiche espèce s'ouvrait sur la Picardie (`[2.5, 49.8]`, zoom 7) et la carte des
 * observations du territoire sur Lille (`[3.0, 50.5]`, zoom 11), reliques d'une première instance.
 * Le recadrage sur les données venait ensuite ; sans donnée, la carte restait sur la Picardie. Rien
 * ne rougissait : la page s'affiche, simplement sur le mauvais territoire.
 *
 * La règle : une carte s'ouvre sur `VUE_INITIALE_NEUTRE` (`src/lib/carte/vueInitiale.ts`), puis se
 * recadre sur ses données. Aucun centre numérique écrit ailleurs dans `src/`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '../../../test/stripComments'
import { VUE_INITIALE_NEUTRE } from '../vueInitiale'

const SRC = path.join(__dirname, '..', '..', '..')
const SOURCE = path.join('lib', 'carte', 'vueInitiale.ts')
/** Un centre écrit en chiffres : `center: [2.5, 49.8]`, `?? [3.0, 50.5]` derrière un `center:`. */
const MOTIF_CENTRE = /\bcenter\s*:[^\n,]*?\[\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\]/

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiers(p, acc)
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

describe('cartes · vue initiale neutre (backlog-cartes-vue-initiale-neutre)', () => {
  it('aucun centre de carte écrit en chiffres hors de `vueInitiale.ts`', () => {
    const fautes: string[] = []
    for (const f of fichiers(SRC)) {
      if (f.endsWith(SOURCE)) continue
      stripComments(fs.readFileSync(f, 'utf8'))
        .split('\n')
        .forEach((ligne, i) => {
          if (MOTIF_CENTRE.test(ligne)) fautes.push(`${path.relative(SRC, f)}:${i + 1} → ${ligne.trim()}`)
        })
    }
    expect(
      fautes,
      'Une carte s’ouvre sur VUE_INITIALE_NEUTRE puis se recadre sur ses données ; un centre écrit en ' +
        'dur est le territoire d’une instance imposé à toutes les autres :\n' + fautes.join('\n'),
    ).toEqual([])
  })

  it('anti-tautologie : la garde voit les deux formes des reliques', () => {
    expect(MOTIF_CENTRE.test('      center: [2.5, 49.8],')).toBe(true)
    expect(MOTIF_CENTRE.test('      center: mapViewRef.current?.center ?? [3.0, 50.5],')).toBe(true)
    expect(MOTIF_CENTRE.test('      center: VUE_INITIALE_NEUTRE.center,')).toBe(false)
  })

  it('la vue neutre est la France métropolitaine entière, à un zoom de pays', () => {
    const [lon, lat] = VUE_INITIALE_NEUTRE.center
    expect(lon).toBeGreaterThan(1)
    expect(lon).toBeLessThan(4)
    expect(lat).toBeGreaterThan(45.5)
    expect(lat).toBeLessThan(47.5)
    expect(VUE_INITIALE_NEUTRE.zoom).toBeLessThanOrEqual(5)
  })
})
