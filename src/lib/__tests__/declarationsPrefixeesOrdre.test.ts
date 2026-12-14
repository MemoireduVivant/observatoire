// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde : dans une feuille de `src/`, une déclaration préfixée (`-webkit-`, `-moz-`, `-ms-`) vient
 * avant sa forme standard, jamais après.
 *
 * Lightning CSS, qui compile les feuilles sous Next 16, ne garde que la dernière des deux quand la
 * préfixée suit la standard : Chrome et Firefox perdent la propriété (le flou de `.modern-card`
 * l'a perdu ainsi). Dans l'autre ordre, la paire sort entière.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const RACINE = join(__dirname, '..', '..', '..')

function feuilles(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((entree) => {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) return entree.name === 'node_modules' ? [] : feuilles(chemin)
    return entree.name.endsWith('.css') ? [chemin] : []
  })
}

/** Efface commentaires et contenu des chaînes, à longueur et lignes égales : `/*` dans une chaîne n'ouvre rien. */
function neutraliser(css: string): string {
  let sortie = ''
  let i = 0
  while (i < css.length) {
    const ch = css[i]
    if (ch === '"' || ch === "'") {
      let j = i + 1
      while (j < css.length && css[j] !== ch && css[j] !== '\n') j += css[j] === '\\' ? 2 : 1
      sortie += ch + css.slice(i + 1, j).replace(/[^\n]/g, ' ') + (css[j] === ch ? ch : '')
      i = css[j] === ch ? j + 1 : j
    } else if (ch === '/' && css[i + 1] === '*') {
      const j = css.indexOf('*/', i + 2)
      const finCommentaire = j < 0 ? css.length : j + 2
      sortie += css.slice(i, finCommentaire).replace(/[^\n]/g, ' ')
      i = finCommentaire
    } else {
      sortie += ch
      i += 1
    }
  }
  return sortie
}

type Bloc = { vues: Set<string>; entete: string; precedent: { entete: string; vues: Set<string> } | null }

/**
 * Les déclarations préfixées écrites après leur forme standard : « ligne propriété ». Dans le même
 * bloc, ou dans deux blocs voisins de même sélecteur, que le compilateur fusionne.
 */
function prefixeesApresStandard(css: string): string[] {
  const src = neutraliser(css)
  const racine: Bloc = { vues: new Set(), entete: '', precedent: null }
  const pile: Bloc[] = [racine]
  const fautes: string[] = []
  let debut = 0
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    const courant = pile[pile.length - 1]
    if (ch === '{') {
      const entete = src.slice(debut, i).replace(/\s+/g, ' ').trim()
      const voisin = courant.precedent && courant.precedent.entete === entete ? courant.precedent.vues : null
      pile.push({ vues: new Set(voisin ?? []), entete, precedent: null })
      debut = i + 1
    } else if (ch === ';' || ch === '}') {
      const texte = src.slice(debut, i)
      const decl = /^(\s*)(-(?:webkit|moz|ms|o)-)?([a-z][a-z-]*)\s*:/i.exec(texte)
      if (decl && pile.length > 1) {
        const [, blanc, prefixe, propriete] = decl
        const nom = propriete.toLowerCase()
        if (!prefixe) courant.vues.add(nom)
        else if (courant.vues.has(nom)) {
          const ligne = src.slice(0, debut + blanc.length).split('\n').length
          fautes.push(`${ligne} ${prefixe.toLowerCase()}${nom}`)
        }
      }
      // Une instruction entre deux blocs les sépare : ils ne sont plus voisins.
      if (texte.trim()) courant.precedent = null
      if (ch === '}' && pile.length > 1) {
        const ferme = pile.pop() as Bloc
        pile[pile.length - 1].precedent = { entete: ferme.entete, vues: ferme.vues }
      }
      debut = i + 1
    }
  }
  return fautes
}

describe('ordre des déclarations préfixées dans les feuilles de src/', () => {
  const fichiers = feuilles(join(RACINE, 'src'))

  it('trouve les feuilles du produit', () => {
    expect(fichiers.map((f) => relative(RACINE, f))).toContain(join('src', 'styles', 'globals.css'))
  })

  it.each(fichiers.map((f) => [relative(RACINE, f), f]))('%s : la forme préfixée précède la standard', (_nom, chemin) => {
    expect(prefixeesApresStandard(readFileSync(chemin, 'utf8'))).toEqual([])
  })

  it('témoin : le détecteur voit l’ordre fautif, laisse passer le bon', () => {
    expect(prefixeesApresStandard('.a {\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}')).toEqual([
      '3 -webkit-backdrop-filter',
    ])
    expect(prefixeesApresStandard('@media (x) { .a { backdrop-filter: none; -webkit-backdrop-filter: none } }')).toEqual([
      '1 -webkit-backdrop-filter',
    ])
    expect(prefixeesApresStandard('.a { -webkit-backdrop-filter: none; backdrop-filter: none; }')).toEqual([])
    expect(prefixeesApresStandard('.a { backdrop-filter: none; } .b { -webkit-backdrop-filter: none; }')).toEqual([])
    expect(prefixeesApresStandard('.a { backdrop-filter: none; /* -webkit-backdrop-filter: none; */ }')).toEqual([])
    expect(prefixeesApresStandard('.a { --x: 1; -webkit-text-fill-color: red; }')).toEqual([])
  })

  it('témoin : ni une chaîne ni un `@source` ne masquent la suite de la feuille', () => {
    const faute = '.a { backdrop-filter: none; -webkit-backdrop-filter: none; }'
    expect(prefixeesApresStandard(`@source not "../../src/**/__tests__/**";\n${faute}\n/* fin */`)).toEqual([
      '2 -webkit-backdrop-filter',
    ])
    expect(prefixeesApresStandard(`.b::before { content: "}"; }\n${faute}`)).toEqual(['2 -webkit-backdrop-filter'])
    expect(prefixeesApresStandard(`.b::before { content: '/* '; }\n${faute}`)).toEqual(['2 -webkit-backdrop-filter'])
  })

  it('témoin : préfixe `-o-`, majuscules, et deux blocs voisins de même sélecteur', () => {
    expect(prefixeesApresStandard('.a { transition: none; -o-transition: none; }')).toEqual(['1 -o-transition'])
    expect(prefixeesApresStandard('.a { Backdrop-Filter: none; -WEBKIT-backdrop-filter: none; }')).toEqual([
      '1 -webkit-backdrop-filter',
    ])
    expect(prefixeesApresStandard('.a { backdrop-filter: none; }\n.a { -webkit-backdrop-filter: none; }')).toEqual([
      '2 -webkit-backdrop-filter',
    ])
    expect(prefixeesApresStandard('.a { backdrop-filter: none; }\n@import "x";\n.a { -webkit-backdrop-filter: none; }')).toEqual([])
  })
})
