// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : tout fichier de `src/` qui importe une valeur de `maplibre-gl` importe aussi
 * `@/lib/carte/workerMaplibre`, et ce module garde la forme d'appel que le compilateur reconnaît. Les
 * fichiers sont trouvés, jamais listés, et lus par l'arbre syntaxique de TypeScript, pas par motif.
 * Un import de type seul n'emporte pas le paquet dans la page. Un sous-chemin JavaScript du paquet
 * serait une seconde copie de MapLibre, sans adresse de worker : refusé. Détail : docs/data-loading.md.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { stripComments } from '@/test/stripComments'

const RACINE = process.cwd()
const CHEMIN_MODULE = 'src/lib/carte/workerMaplibre.ts'
const PAQUET = 'maplibre-gl'
const MODULE_WORKER = '@/lib/carte/workerMaplibre'

/** Les fichiers de code de `src/`, hors tests et déclarations, toutes extensions de TypeScript et JavaScript. */
function fichiersSource(dossier: string): string[] {
  const trouves: string[] = []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) {
      if (entree.name === '__tests__' || entree.name === '__mocks__' || entree.name === 'node_modules') continue
      trouves.push(...fichiersSource(chemin))
    } else if (
      /\.[cm]?[jt]sx?$/.test(entree.name) &&
      !/\.(test|spec)\.[cm]?[jt]sx?$/.test(entree.name) &&
      !/\.d\.[cm]?ts$/.test(entree.name)
    ) {
      trouves.push(chemin)
    }
  }
  return trouves
}

/** Le texte d'un nom de module écrit en littéral (`'…'`, `"…"` ou gabarit sans substitution), sinon rien. */
function texteLitteral(n: ts.Node | undefined): string | undefined {
  return n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : undefined
}

/** Ce qu'une source tire de `maplibre-gl` à l'exécution : une valeur de son entrée, et ses sous-chemins JavaScript. */
function lireMaplibre(source: string, nom = 'source.tsx'): { valeur: boolean; sousChemins: string[]; importeLeModule: boolean } {
  const sf = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, false, /\.[jt]sx$/.test(nom) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  let valeur = false
  let importeLeModule = false
  const sousChemins: string[] = []
  const noter = (nomModule: string | undefined, porteUneValeur: boolean) => {
    if (nomModule === PAQUET && porteUneValeur) valeur = true
    else if (nomModule?.startsWith(`${PAQUET}/`) && !nomModule.endsWith('.css') && porteUneValeur) sousChemins.push(nomModule)
  }
  const visiter = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) {
      const nomModule = texteLitteral(n.moduleSpecifier)
      const clause = n.importClause
      if (!clause && nomModule === MODULE_WORKER) importeLeModule = true
      const liaisons = clause?.namedBindings
      noter(
        nomModule,
        !clause ||
          (!clause.isTypeOnly &&
            (!!clause.name ||
              !liaisons ||
              ts.isNamespaceImport(liaisons) ||
              liaisons.elements.length === 0 ||
              liaisons.elements.some((e) => !e.isTypeOnly))),
      )
    } else if (ts.isExportDeclaration(n) && n.moduleSpecifier) {
      const clause = n.exportClause
      noter(
        texteLitteral(n.moduleSpecifier),
        !n.isTypeOnly && (!clause || ts.isNamespaceExport(clause) || clause.elements.some((e) => !e.isTypeOnly)),
      )
    } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference)) {
      noter(texteLitteral(n.moduleReference.expression), !n.isTypeOnly)
    } else if (
      ts.isCallExpression(n) &&
      (n.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(n.expression) && n.expression.text === 'require'))
    ) {
      noter(texteLitteral(n.arguments[0]), true)
    }
    ts.forEachChild(n, visiter)
  }
  visiter(sf)
  return { valeur, sousChemins, importeLeModule }
}

const sources = fichiersSource(join(RACINE, 'src')).map((chemin) => {
  const source = readFileSync(chemin, 'utf-8')
  return { fichier: relative(RACINE, chemin).split(sep).join('/'), ...lireMaplibre(source, chemin) }
})
const importeurs = sources.filter(({ fichier, valeur }) => fichier !== CHEMIN_MODULE && valeur)

describe('worker de MapLibre : l’adresse est posée avant toute carte', () => {
  it('le détecteur reconnaît chaque forme d’import de valeur, et aucune forme de type seul', () => {
    // Sans ce contrôle, un détecteur qui ne reconnaîtrait rien rendrait la garde verte partout.
    const p = `'${PAQUET}'`
    const valeurs = [
      `import maplibregl from ${p}`,
      `import * as maplibregl from ${p}`,
      `import { Map } from ${p}`,
      `import {\n  Map,\n  type LngLatLike,\n} from ${p}`,
      `import maplibregl, { type Map } from ${p}`,
      `import ${p}`,
      `const m = await import(${p})`,
      `const m = await import(\`${PAQUET}\`)`,
      `const m = require(${p})`,
      `export { Map } from ${p}`,
      `export * from ${p}`,
      `import x from './x'\nimport { Map } from "${PAQUET}"`,
      `export type Zoom = number\nimport * as maplibregl from ${p}`,
    ]
    const typesSeuls = [
      `import type maplibregl from ${p}`,
      `import type * as maplibregl from ${p}`,
      `import type { Map as CarteMapLibre } from ${p}`,
      `import { type IControl, type Map } from ${p}`,
      `export type { Map } from ${p}`,
      `type Carte = typeof import(${p})`,
      `// import maplibregl from ${p}`,
      `/* import * as maplibregl from ${p} */`,
      `const texte = "import maplibregl from ${p}"`,
      `import '${PAQUET}/dist/maplibre-gl.css'`,
      `export const N = 5\nimport type { Map } from ${p}`,
    ]
    expect(valeurs.filter((s) => !lireMaplibre(s).valeur)).toEqual([])
    expect(typesSeuls.filter((s) => lireMaplibre(s).valeur || lireMaplibre(s).sousChemins.length > 0)).toEqual([])
    expect(lireMaplibre(`import * as m from '${PAQUET}/dist/maplibre-gl-dev.mjs'`).sousChemins).toEqual([`${PAQUET}/dist/maplibre-gl-dev.mjs`])
    expect(lireMaplibre(`import '${MODULE_WORKER}'`).importeLeModule).toBe(true)
    expect(lireMaplibre(`import { x } from '${MODULE_WORKER}'`).importeLeModule).toBe(false)
  })

  it('trouve les fichiers qui construisent une carte', () => {
    // La porte creerCarte, seule construction, et quatre cartes qui posent contrôles et marqueurs :
    // Map, ObsMap, EspeceMap, ApercuFondCarte. Le compte peut grandir ; sous cinq, c'est le
    // détecteur qui a cessé de voir.
    expect(importeurs.map(({ fichier }) => fichier)).toContain('src/lib/carte/creerCarte.ts')
    expect(importeurs.length).toBeGreaterThanOrEqual(5)
  })

  it('tout fichier de src/ qui importe une valeur de maplibre-gl importe aussi workerMaplibre', () => {
    const sansModule = importeurs.filter(({ importeLeModule }) => !importeLeModule).map(({ fichier }) => fichier)
    expect(sansModule, `importer '${MODULE_WORKER}' juste après '${PAQUET}' dans ces fichiers`).toEqual([])
  })

  it('aucun fichier de src/ n’importe un sous-chemin JavaScript de maplibre-gl', () => {
    const fautifs = sources.filter(({ sousChemins }) => sousChemins.length > 0).map(({ fichier, sousChemins }) => `${fichier} : ${sousChemins.join(', ')}`)
    expect(fautifs, `importer '${PAQUET}' par son entrée : un sous-chemin charge une autre copie, sans adresse de worker`).toEqual([])
  })

  it('le module pose l’adresse du worker sous la forme que le compilateur reconnaît', () => {
    const code = stripComments(readFileSync(join(RACINE, CHEMIN_MODULE), 'utf-8'))
    expect(code).toMatch(/import\s*\{\s*setWorkerUrl\s*\}\s*from\s*'maplibre-gl'/)
    expect(code).toMatch(
      /setWorkerUrl\(\s*new URL\(\s*'maplibre-gl\/dist\/maplibre-gl-worker\.mjs',\s*import\.meta\.url\s*\)\.toString\(\)\s*\)/,
    )
  })
})
