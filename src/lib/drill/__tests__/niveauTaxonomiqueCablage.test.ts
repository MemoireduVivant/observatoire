// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE de la hiérarchie taxonomique du territoire (story `backlog-vue-tableau-3`, AC3).
 *
 * ⚠️ **Ce que cette garde protège.** Avant cette story, la hiérarchie `groupe → group2 → ordre →
 * famille` et sa lecture « valeur ou Inconnu » étaient recopiées dans cinq conteneurs, avec deux
 * libellés pour `group2`. Une copie de plus, et le graphique regroupe à un niveau pendant que sa
 * table, son CSV ou son PDF regroupent à un autre, sans erreur. Règle : **aucune définition de ces
 * noms hors de `src/lib/drill/niveauTaxonomique.ts`** (0 violation, sans cliquet).
 *
 * Découpage des commentaires par le module PARTAGÉ `@/test/stripComments` (patron de
 * `moisLibellesCablage.test.ts`).
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..', '..')
const SOURCE = 'src/lib/drill/niveauTaxonomique.ts'

/** Les copies d'avant la story, plus les noms du module : aucun ne se redéfinit ailleurs. */
const NOMS_INTERDITS = ['TAXONOMY_HIERARCHY', 'TAXO_HIERARCHY', 'getFieldValue', 'getTaxoValue', 'HIERARCHIE_TERRITOIRE', 'valeurTaxo']

const DEFINITION = new RegExp(`\\b(?:const|let|var|function)\\s+(${NOMS_INTERDITS.join('|')})\\b`, 'g')

function fichiersSource(dossier: string): string[] {
  const out: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === '__tests__' || nom === 'node_modules') continue
      out.push(...fichiersSource(chemin))
    } else if (/\.tsx?$/.test(nom) && !nom.includes('.test.') && !nom.endsWith('.d.ts')) {
      out.push(chemin)
    }
  }
  return out
}

/** Les noms interdits que la source DÉFINIT (commentaires exclus). Fonction PURE. */
function definitions(source: string): string[] {
  return Array.from(stripComments(source).matchAll(DEFINITION), (m) => m[1])
}

describe('hiérarchie taxonomique du territoire : une source (backlog-vue-tableau-3, AC3)', () => {
  it('témoin : une copie est vue, un commentaire ou un usage ne compte pas', () => {
    expect(definitions(`const TAXONOMY_HIERARCHY = [{ field: 'groupe' }]`)).toEqual(['TAXONOMY_HIERARCHY'])
    expect(definitions(`function getTaxoValue(s: any, f: string) { return s[f] }`)).toEqual(['getTaxoValue'])
    expect(definitions(`// const TAXO_HIERARCHY = []\nconst x = valeurTaxo(sp, 'groupe')`)).toEqual([])
  })

  it('la source définit bien la hiérarchie et la lecture (le scan n\'est pas aveugle)', () => {
    expect(definitions(readFileSync(join(RACINE, SOURCE), 'utf8')).sort()).toEqual(['HIERARCHIE_TERRITOIRE', 'valeurTaxo'])
  })

  it(`aucune définition hors de ${SOURCE}`, () => {
    const violations: string[] = []
    for (const f of fichiersSource(join(RACINE, 'src'))) {
      const chemin = relative(RACINE, f)
      if (chemin === SOURCE) continue
      for (const nom of definitions(readFileSync(f, 'utf8'))) violations.push(`${chemin} : ${nom}`)
    }
    expect(violations).toEqual([])
  })
})
