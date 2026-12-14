// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtre-taxo-unifie-territoire : G2 : GARDE STATIQUE du constructeur de défauts.
 *
 * `taxon_unifie` est le premier filtre du registre à naître ÉTEINT sur une instance vierge
 * (`defaultEnabled: false`). Toute la protection tient dans UNE fonction, `getDefaultFilterItemsFor`
 * (`filterConfig.ts`). Un second constructeur de liste par défaut qui ne lirait pas le champ
 * (le réflexe `{ key: f.key, label: f.label, enabled: true }`) rallumerait le champ chez tous les
 * tenants non réglés, sans aucun bruit : ni erreur, ni test de rendu rouge (le serveur E2E tourne
 * sans DB, donc TOUJOURS sur la branche défaut).
 *
 * La preuve de COMPORTEMENT vit dans `filterConfig.taxonUnifie.test.ts` (G1, G3). Ce fichier ferme
 * la porte du doublon.
 *
 * Valve : `filtres-defaut-exempt: <raison>` sur la ligne fautive.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')
const VALVE = /filtres-defaut-exempt:\s*\S/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const FICHIERS = fichiersSource(RACINE)

/**
 * Un item de filtre construit depuis une définition, allumé EN DUR. Multi-ligne : la forme
 * éclatée (`key: f.key,\n label: f.label,\n enabled: true`) est la plus probable dans un `.map`.
 */
const ITEM_ALLUME_EN_DUR = /\bkey\s*:\s*\w+\.key\s*,\s*label\s*:\s*\w+\.label\s*,\s*enabled\s*:\s*true\b/g
/** L'idiome inversé, qui éteindrait toute la barre d'une instance vierge. */
const IDIOME_INVERSE = /\bdefaultEnabled\s*===\s*true\b|\btrue\s*===\s*\w+\.defaultEnabled\b/g

/** Occurrences sur le CODE (commentaires blanchis), valve lue sur la ligne brute de la fin du match. */
function violations(motif: RegExp): string[] {
  const out: string[] = []
  for (const f of FICHIERS) {
    const brut = fs.readFileSync(f, 'utf8')
    const brutes = brut.split('\n')
    const code = stripComments(brut)
    for (const m of code.matchAll(motif)) {
      const ligne = code.slice(0, m.index! + m[0].length).split('\n').length
      if (!VALVE.test(brutes[ligne - 1])) out.push(`${path.relative(RACINE, f)}:${ligne}  ${brutes[ligne - 1].trim()}`)
    }
  }
  return out
}

const mord = (motif: RegExp, echantillon: string) => [...stripComments(echantillon).matchAll(motif)].length > 0

describe('G2 : un seul constructeur de liste de filtres par défaut', () => {
  it('le motif mord (auto-test)', () => {
    expect(mord(ITEM_ALLUME_EN_DUR, 'registry.map((f, i) => ({ key: f.key, label: f.label, enabled: true, order: i }))')).toBe(true)
    expect(mord(ITEM_ALLUME_EN_DUR, 'x.map((d) => ({\n  key: d.key,\n  label: d.label,\n  enabled: true,\n}))')).toBe(true)
    expect(mord(ITEM_ALLUME_EN_DUR, '// { key: f.key, label: f.label, enabled: true }')).toBe(false)
    // Recopier l'état d'un item persisté n'est pas construire un défaut (StatistiquesPanel).
    expect(mord(ITEM_ALLUME_EN_DUR, '{ key: item.key, label: item.label, enabled: item.enabled }')).toBe(false)
    expect(mord(ITEM_ALLUME_EN_DUR, '{ key: f.key, label: f.label, enabled: f.defaultEnabled !== false }')).toBe(false)
  })

  it('aucun item allumé en dur depuis une définition dans `src/**`', () => {
    expect(violations(ITEM_ALLUME_EN_DUR)).toEqual([])
  })

  it('l’idiome `=== true` sur `defaultEnabled` est interdit (auto-test puis dépôt)', () => {
    expect(mord(IDIOME_INVERSE, 'enabled: f.defaultEnabled === true')).toBe(true)
    expect(mord(IDIOME_INVERSE, 'enabled: f.defaultEnabled !== false')).toBe(false)
    expect(violations(IDIOME_INVERSE)).toEqual([])
  })

  it('le constructeur unique lit `defaultEnabled !== false`', () => {
    const src = stripComments(fs.readFileSync(path.join(RACINE, 'lib', 'filterConfig.ts'), 'utf8'))
    const corps = src.slice(src.indexOf('function getDefaultFilterItemsFor'))
    const fin = corps.indexOf('\n}')
    expect(corps.slice(0, fin)).toMatch(/enabled\s*:\s*\w+\.defaultEnabled\s*!==\s*false/)
  })
})
