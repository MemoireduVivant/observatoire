// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde : chaque classe `lucide-…` que lit un test ou une spec existe sur une icône du produit.
 * Un sélecteur mort ne fait rougir personne : il trouve zéro élément, et une assertion « 0 »
 * passe à vide. C'est arrivé quand `Filter` est devenu un alias de `Funnel`. Les icônes sont
 * tirées des imports de `src/` (arbre syntaxique de TypeScript), les sélecteurs du code des
 * tests et de `e2e/` (commentaires retirés) ; chaque icône est rendue pour lire ses classes.
 */
import { describe, it, expect } from 'vitest'
import { createElement, type ComponentType } from 'react'
import { render } from '@testing-library/react'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import * as lucide from 'lucide-react'
import { stripComments } from '@/test/stripComments'

const RACINE = resolve(__dirname, '../../..')
const CE_FICHIER = relative(RACINE, __filename).split(sep).join('/')
const CODE = /\.[cm]?[jt]sx?$/
const TEST = /\.(test|spec)\.[cm]?[jt]sx?$/

function fichiers(dossier: string, garder: (chemin: string, dansTests: boolean) => boolean, dansTests = false): string[] {
  const trouves: string[] = []
  for (const e of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, e.name)
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue
      trouves.push(...fichiers(chemin, garder, dansTests || e.name === '__tests__' || e.name === '__mocks__'))
    } else if (CODE.test(e.name) && !/\.d\.[cm]?ts$/.test(e.name) && garder(chemin, dansTests)) {
      trouves.push(chemin)
    }
  }
  return trouves
}

/** Noms importés de `lucide-react` par le code du produit, imports de type exclus. */
function iconesImportees(source: string, nom = 'x.tsx'): string[] {
  const sf = ts.createSourceFile(nom, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX)
  const noms: string[] = []
  for (const instr of sf.statements) {
    if (!ts.isImportDeclaration(instr) || !ts.isStringLiteral(instr.moduleSpecifier)) continue
    if (instr.moduleSpecifier.text !== 'lucide-react' || instr.importClause?.isTypeOnly) continue
    const liaisons = instr.importClause?.namedBindings
    if (!liaisons || !ts.isNamedImports(liaisons)) continue
    for (const s of liaisons.elements) if (!s.isTypeOnly) noms.push((s.propertyName ?? s.name).text)
  }
  return noms
}

/** Classes d'icône lues par un code de test : `lucide-…` (sauf le nom du paquet) et `.lucide` seule. */
function classesLues(source: string): string[] {
  const code = stripComments(source)
  const trouvees = new Set<string>()
  for (const m of code.matchAll(/(?<![\w-])lucide-[a-z0-9]+(?:-[a-z0-9]+)*/g)) {
    if (m[0] !== 'lucide-react') trouvees.add(m[0])
  }
  if (/\.lucide(?![\w-])/.test(code)) trouvees.add('lucide')
  return [...trouvees]
}

/** Classes lues qu'aucune icône rendue ne porte. */
function classesMortes(lues: Iterable<string>, portees: ReadonlyMap<string, readonly string[]>): string[] {
  return [...new Set(lues)].filter((c) => !portees.has(c)).sort()
}

describe('icônes lucide : aucune classe lue par un test ou une spec n’est morte', () => {
  const produit = fichiers(join(RACINE, 'src'), (c, dansTests) => !dansTests && !TEST.test(c))
  const noms = [...new Set(produit.flatMap((f) => iconesImportees(readFileSync(f, 'utf8'), f)))].sort()
  const composants = lucide as unknown as Record<string, ComponentType | undefined>
  // `LucideIcon`, `LucideProps` : des types, importés sans `type` dans quelques fichiers.
  const icones = noms.filter((n) => !/^Lucide[A-Z]/.test(n))

  const portees = new Map<string, string[]>()
  for (const n of icones) {
    const composant = composants[n]
    if (!composant) continue
    const { container, unmount } = render(createElement(composant))
    for (const c of container.querySelector('svg')?.classList ?? []) portees.set(c, [...(portees.get(c) ?? []), n])
    unmount()
  }

  const lecteurs = [
    ...fichiers(join(RACINE, 'src'), (c, dansTests) => dansTests || TEST.test(c)),
    ...fichiers(join(RACINE, 'e2e'), () => true),
  ].filter((f) => relative(RACINE, f).split(sep).join('/') !== CE_FICHIER)
  const lues = new Map<string, string[]>()
  for (const f of lecteurs) {
    for (const c of classesLues(readFileSync(f, 'utf8'))) lues.set(c, [...(lues.get(c) ?? []), relative(RACINE, f)])
  }

  it('le produit importe des icônes et chacune existe dans le paquet installé', () => {
    expect(icones.length).toBeGreaterThan(50)
    expect(icones.filter((n) => !composants[n])).toEqual([])
  })

  it('les tests et specs lisent des classes d’icônes (sinon la garde ne verrait rien)', () => {
    expect(lues.size).toBeGreaterThan(0)
  })

  it('chaque classe lue est portée par au moins une icône du produit', () => {
    const mortes = classesMortes(lues.keys(), portees)
    expect(mortes.map((c) => `${c} (lue par ${lues.get(c)?.join(', ')})`)).toEqual([])
  })

  it('rougit sur une classe inventée, pas sur le nom du paquet ni dans un commentaire', () => {
    const source = "// svg.lucide-dans-un-commentaire\nimport 'lucide-react'\nq('svg.lucide-classe-inventee, svg.lucide')"
    expect(classesLues(source).sort()).toEqual(['lucide', 'lucide-classe-inventee'])
    expect(classesMortes(classesLues(source), portees)).toEqual(['lucide-classe-inventee'])
  })

  it('lit les imports nommés, renommés et sur plusieurs lignes, sans les imports de type', () => {
    const source = "import { A, B as C,\n  type T } from 'lucide-react'\nimport type { U } from 'lucide-react'\nimport { V } from 'ailleurs'"
    expect(iconesImportees(source)).toEqual(['A', 'B'])
  })
})
