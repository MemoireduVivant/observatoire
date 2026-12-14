// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cliquables-4` (AC5) : tout graphique Nivo cliquable branche son curseur.
 *
 * Nivo 0.99 ne pose pas `cursor: pointer` sur ses formes : un graphique qui filtre au clic sans passer
 * par `surEntreeDatum` (`curseurGraphique.ts`) ou `cursorForNode` (forme maison) montre la flèche, et
 * rien ne rougit. La règle : tout élément JSX de `src/components/**` importé d'un paquet `@nivo/*` (ou
 * nommé `Responsive…`) qui reçoit `onClick`, `onNodeClick`, `onArcClick` ou `onRibbonClick` vit dans un
 * fichier qui appelle l'un des deux, sinon la ligne de l'élément porte la valve
 * `curseur-graphique-exempt: <raison>`.
 *
 * Lecture par AST (`ts.createSourceFile`, patron `redactionLibellesAdmin.test.ts`) : un `<Bar>` nu, rendu
 * sous `ResponsiveWrapper`, est vu comme un `<ResponsiveBar>`, ce qu'une liste de noms aurait manqué.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import ts from 'typescript'
import { stripComments } from '../../../test/stripComments'
import { ligneValvee, type Fichier } from '../../../test/valveAdminUi'

const COMPOSANTS = path.join(__dirname, '..', '..', '..', 'components')
const SRC = path.join(__dirname, '..', '..', '..')
/** Le motif est sur la ligne de la valve : `\s*` sauterait le retour à la ligne et lirait le code. */
const VALVE_CURSEUR = /curseur-graphique-exempt:[^\S\n]*[\p{L}\d]/u
const PROPS_CLIC = new Set(['onClick', 'onNodeClick', 'onArcClick', 'onRibbonClick'])
const BRANCHEMENT = /\b(surEntreeDatum|cursorForNode)\(/

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiers(p, acc)
    } else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Les graphiques cliquables d'un fichier, en `chemin:ligne Nom`. */
function graphiquesCliquables(f: Fichier): { ou: string; ligne: number }[] {
  const sf = ts.createSourceFile(f.chemin, f.contenu, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const nivo = new Set<string>()
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue
    if (!st.moduleSpecifier.text.startsWith('@nivo/')) continue
    const liaisons = st.importClause?.namedBindings
    if (liaisons && ts.isNamedImports(liaisons)) liaisons.elements.forEach((e) => nivo.add(e.name.text))
  }
  const trouves: { ou: string; ligne: number }[] = []
  const visite = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const nom = n.tagName.getText(sf)
      const estNivo = nivo.has(nom) || nom.startsWith('Responsive')
      const clic = n.attributes.properties.some(
        (a) => ts.isJsxAttribute(a) && PROPS_CLIC.has(a.name.getText(sf)),
      )
      if (estNivo && clic) {
        const ligne = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
        trouves.push({ ou: `${f.chemin}:${ligne} ${nom}`, ligne })
      }
    }
    ts.forEachChild(n, visite)
  }
  visite(sf)
  return trouves
}

interface Constat {
  cliquables: string[]
  fautes: string[]
}

function constater(liste: Fichier[]): Constat {
  const cliquables: string[] = []
  const fautes: string[] = []
  for (const f of liste) {
    const graphiques = graphiquesCliquables(f)
    if (graphiques.length === 0) continue
    const propre = stripComments(f.contenu)
    const branche = BRANCHEMENT.test(propre)
    const brutes = f.contenu.split('\n')
    const propres = propre.split('\n')
    for (const g of graphiques) {
      cliquables.push(g.ou)
      if (branche || ligneValvee(brutes, propres, g.ligne - 1, VALVE_CURSEUR)) continue
      fautes.push(g.ou)
    }
  }
  return { cliquables, fautes }
}

const reels = (): Fichier[] =>
  fichiers(COMPOSANTS).map((f) => ({ chemin: path.relative(SRC, f), contenu: fs.readFileSync(f, 'utf8') }))

describe('graphiques · la main sur chaque élément cliquable (backlog-cliquables-4)', () => {
  it('tout graphique Nivo cliquable branche `surEntreeDatum` ou `cursorForNode`', () => {
    const { fautes } = constater(reels())
    expect(
      fautes,
      'Un graphique qui filtre au clic montre la main sur ce qui se clique : passer ' +
        'surEntreeDatum / surSortieDatum (src/lib/charts/curseurGraphique.ts) à ses props de survol, ' +
        'avec le prédicat de son clic, ou poser `curseur-graphique-exempt: <raison>` sur la ligne ' +
        "de l'élément :\n" + fautes.join('\n'),
    ).toEqual([])
  })

  it('anti-vide : la garde voit au moins 25 graphiques cliquables', () => {
    const { cliquables } = constater(reels())
    expect(cliquables.length, cliquables.join('\n')).toBeGreaterThanOrEqual(25)
  })

  it('anti-tautologie : un graphique cliquable sans branchement rougit, avec valve il passe', () => {
    const sans = `import { ResponsivePie } from '@nivo/pie'\nconst A = () => <ResponsivePie data={d} onClick={f} />\n`
    expect(constater([{ chemin: 'sans.tsx', contenu: sans }]).fautes).toEqual(['sans.tsx:2 ResponsivePie'])

    // Un `<Bar>` nu importé de `@nivo/bar` est un graphique Nivo, son nom ne commence pas par Responsive.
    const nu = `import { Bar } from '@nivo/bar'\nconst A = () => (\n  <Bar\n    onClick={f}\n  />\n)\n`
    expect(constater([{ chemin: 'nu.tsx', contenu: nu }]).fautes).toEqual(['nu.tsx:3 Bar'])

    const branche = `import { ResponsivePie } from '@nivo/pie'\nconst A = () => <ResponsivePie onClick={f} onMouseEnter={(d, e) => surEntreeDatum(e, true)} />\n`
    expect(constater([{ chemin: 'ok.tsx', contenu: branche }]).fautes).toEqual([])

    const enCommentaire = `import { ResponsivePie } from '@nivo/pie'\n// surEntreeDatum(e, true)\nconst A = () => <ResponsivePie onClick={f} />\n`
    expect(constater([{ chemin: 'com.tsx', contenu: enCommentaire }]).fautes).toHaveLength(1)

    const valve = `import { ResponsivePie } from '@nivo/pie'\n// curseur-graphique-exempt: lecture seule, le clic ouvre une modale\nconst A = () => <ResponsivePie onClick={f} />\n`
    expect(constater([{ chemin: 'valve.tsx', contenu: valve }]).fautes).toEqual([])

    const valveVide = `import { ResponsivePie } from '@nivo/pie'\n// curseur-graphique-exempt:\nconst A = () => <ResponsivePie onClick={f} />\n`
    expect(constater([{ chemin: 'vide.tsx', contenu: valveVide }]).fautes).toHaveLength(1)

    // Sans clic, aucun curseur dû ; un élément hors Nivo n'est pas un graphique.
    const inerte = `import { ResponsiveRadar } from '@nivo/radar'\nconst A = () => <><ResponsiveRadar data={d} /><button onClick={f} /></>\n`
    expect(constater([{ chemin: 'inerte.tsx', contenu: inerte }]).cliquables).toEqual([])
  })
})
