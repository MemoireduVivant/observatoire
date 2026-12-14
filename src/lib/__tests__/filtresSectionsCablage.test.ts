// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-territoire-sections-avancees` — **gardes statiques de câblage**,
 * posées en revue adverse (2026-09-01).
 *
 * ⚠️ **Pourquoi statique et pas comportemental.** Les deux règles verrouillées ici sont
 * portées par des fonctions pures déjà testées ; ce qui n'était verrouillé NULLE PART, c'est
 * leur CÂBLAGE. Les deux régressions possibles sont MUETTES :
 *
 * 1. Une écriture de `filters_config` dans le brouillon qui revient à
 *    `filterItems.map((item, i) => ({ ...item, order: i }))` (réindexation GLOBALE), ou qui ne
 *    réindexe plus, ramène le bug F1 : après un drag inter-sections, les `order` des
 *    deux sections se chevauchent et l'ordre dérive au prochain chargement. Aucune erreur,
 *    aucun toast rouge, aucun test rouge « naturel » — c'est le mode de panne que les Dev
 *    Notes de la story décrivent comme « à chercher en premier ».
 * 2. Un prédicat de section réécrit en inline (`section === 'default'`, `section ?? 'default'`)
 *    plutôt que via `sectionDeFilterItem` réintroduit l'asymétrie qui faisait DISPARAÎTRE des
 *    deux sections tout item portant une `section` inconnue (valeur écrite hors API : psql,
 *    seed, dump d'une version future — le chemin de lecture n'est gardé par aucun Zod).
 *
 * ⚠️ Le découpage des commentaires est **partagé** (`src/test/stripComments`) : une copie
 * locale rouvrirait l'angle mort mesuré sur INV-003 (89 lignes de code invisibles au scan).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')

function lire(rel: string): string {
  return stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf-8'))
}

describe('câblage `reindexFilterItemsBySection` dans le save territoire (F1)', () => {
  const PANEL = 'src/app/admin/territoires/boutons-et-filtres/BoutonsEtFiltresPanel.tsx'

  /**
   * Story backlog-admin-10 : il n'y a plus de `handleSaveTerritoire`, la barre enregistre le
   * BROUILLON tel quel. La réindexation se fait donc là où `filters_config` y entre : au chargement
   * (`charger`) et à chaque geste (`modifier`). Une seule de ces portes oubliée, et le brouillon
   * part au lot sans réindexation.
   */
  it('chaque écriture de `filters_config` dans le brouillon passe par le réindexeur PAR SECTION', () => {
    const src = lire(PANEL)
    const entrees = [...src.matchAll(/\b(?:charger|modifier)\(\s*'filters_config'/g)]
    expect(entrees.length, 'le panneau ne charge ou ne modifie plus `filters_config`').toBeGreaterThanOrEqual(2)
    for (const m of entrees) {
      // L'appel entier : de `(` à la parenthèse fermante qui l'équilibre.
      let profondeur = 0
      let fin = m.index!
      for (let i = src.indexOf('(', m.index!); i < src.length; i += 1) {
        if (src[i] === '(') profondeur += 1
        else if (src[i] === ')' && --profondeur === 0) { fin = i; break }
      }
      expect(src.slice(m.index!, fin), m[0]).toContain('reindexFilterItemsBySection(')
    }
  })

  it("n'a PAS de réindexation globale sur `filterItems` (le bug F1 lui-même)", () => {
    const src = lire(PANEL)
    // Motif exact du code d'avant la story, à ne jamais voir revenir sur `filterItems`.
    expect(src).not.toMatch(/filterItems\s*\.map\(\s*\(\s*item\s*,\s*i\s*\)\s*=>\s*\(\s*\{\s*\.\.\.item\s*,\s*order:\s*i\s*\}\s*\)\s*\)/)
  })
})

describe('prédicat de section : source unique `sectionDeFilterItem`', () => {
  const RESOLVEUR = 'src/lib/filterConfig.ts'

  it('aucun prédicat de section inline dans le résolveur territoire', () => {
    const src = lire(RESOLVEUR)
    // `?? 'default'` et `=== 'default'` sur `section` sont les deux formes exactes qui
    // faisaient tomber une valeur inconnue hors des DEUX sections.
    expect(src).not.toMatch(/section\s*\?\?\s*'default'/)
    expect(src).not.toMatch(/\.section\s*===\s*'default'\s*\)/)
  })

  it('le prédicat unique est exporté et utilisé par les deux fonctions du fichier', () => {
    const src = lire(RESOLVEUR)
    expect(src).toContain('export function sectionDeFilterItem')
    // Une occurrence dans `reindexFilterItemsBySection`, une dans le résolveur (au moins 2
    // appels en plus de la définition).
    const appels = src.match(/sectionDeFilterItem\(/g) ?? []
    expect(appels.length).toBeGreaterThanOrEqual(3)
  })
})
