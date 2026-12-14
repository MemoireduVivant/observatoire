// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story `backlog-bandeau-9` (AC1, AC2, AC3, D-S31) : en bandeau latéral, les demi-largeurs passent
 * côte à côte quand la colonne des graphiques est au moins aussi large que la grille du classique
 * sur le plus petit écran d'ordinateur (1024 px). Le seuil est une requête de conteneur nommée de
 * `globals.css` : `@container colonne (width < 976px)`.
 *
 * ⚠️ **Pourquoi c'est muet.** Une requête de conteneur ne lit pas une variable CSS : le seuil est un
 * LITTÉRAL. Si la marge de `<main>` change, le seuil ment sans bruit (des demi-cartes plus étroites
 * qu'en classique à 1024 px, ou une colonne unique là où deux tiendraient), et jsdom n'applique
 * aucune requête de conteneur. Ce test RECALCULE le seuil depuis la géométrie du classique et exige
 * le littéral ; il calcule aussi l'écran du seuil depuis la géométrie du bandeau latéral et exige que
 * la spec E2E mesure à cet écran et au pixel d'avant, pour qu'un bandeau latéral élargi rougisse ici
 * avant que l'E2E ne mesure à côté.
 *
 * Le calcul : la grille est le même élément dans les deux dispositions (même écart, mêmes cartes),
 * donc « demi-carte `lateral` ≥ demi-carte classique à 1024 px » équivaut à « colonne ≥ grille
 * classique à 1024 px » = `LARGE_MIN − 2 × marge de <main>`. Sans barre de défilement : c'est la
 * valeur la plus exigeante (une barre retire autant aux deux côtés).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'
import { LARGE_MIN } from '@/lib/responsive/breakpoints'

const RACINE = join(__dirname, '..', '..', '..')
const lire = (rel: string) => readFileSync(join(RACINE, rel), 'utf8')
/** CSS n'a qu'une forme de commentaire ; `stripComments` (JS) lirait `//` d'une URL comme un commentaire. */
const sansCommentairesCss = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, ' ')

const CSS = sansCommentairesCss(lire('src/styles/globals.css'))
const THEME_TAILWIND = lire('node_modules/tailwindcss/theme.css')
const MISE_EN_PAGE = lire('src/components/navigation/MiseEnPageLaterale.tsx')
const SPEC_E2E = 'e2e/preview/demi-largeurs-lateral-bandeau-9.spec.ts'
const MAINS = ['src/app/territoire/[type]/[code]/TerritoirePageClient.tsx', 'src/components/fiche-taxon/FicheShell.tsx']

const REM = 16

/** Une longueur `Nrem` ou `Npx` en pixels. */
function enPixels(valeur: string): number {
  const m = /^\s*([\d.]+)(rem|px)\s*$/.exec(valeur)
  if (!m) throw new Error(`longueur illisible : ${valeur}`)
  return m[2] === 'rem' ? Number(m[1]) * REM : Number(m[1])
}

/** `--spacing` du thème de Tailwind, que `globals.css` ne doit pas redéfinir. */
function pasDeTailwind(): number {
  const m = /^\s*--spacing:\s*([^;]+);/m.exec(THEME_TAILWIND)
  if (!m) throw new Error('`--spacing` absent du thème de Tailwind')
  return enPixels(m[1])
}

/** Le facteur d'un utilitaire d'espacement (`px-6`, `lg:w-80`) dans une liste de classes. */
function facteur(classes: string, prefixe: string): number {
  const m = new RegExp(`(?:^|\\s)${prefixe.replace(/[:]/g, '\\$&')}-(\\d+(?:\\.\\d+)?)(?=\\s|$)`).exec(classes)
  if (!m) throw new Error(`\`${prefixe}-N\` absent de « ${classes} »`)
  return Number(m[1])
}

/** La classe du premier élément qui porte `attribut` dans un source TSX. */
function classesDe(source: string, attribut: string): string {
  const m = new RegExp(`${attribut}[\\s\\S]*?className="([^"]+)"`).exec(source)
  if (!m) throw new Error(`\`${attribut}\` sans className littéral`)
  return m[1]
}

/** La marge horizontale de `<main>`, en pixels. */
function margeDuMain(rel: string): number {
  const m = /<main className=\{?[`"]([^`"]+)[`"]/.exec(lire(rel))
  if (!m) throw new Error(`<main> sans className lisible dans ${rel}`)
  return facteur(m[1], 'px') * pasDeTailwind()
}

/** `--spacing-espace-cadre` à partir de 1024 px, lu dans `globals.css`. */
function espaceCadreLarge(): number {
  const debut = CSS.indexOf(`@media (min-width: ${LARGE_MIN}px)`)
  if (debut < 0) throw new Error(`aucun @media (min-width: ${LARGE_MIN}px) dans globals.css`)
  const m = /--spacing-espace-cadre:\s*([^;]+);/.exec(CSS.slice(debut, CSS.indexOf('}', debut)))
  if (!m) throw new Error('`--spacing-espace-cadre` absent du premier bloc de 1024 px')
  return enPixels(m[1])
}

/** Les règles `@container colonne (width < Npx)` de la feuille, avec leur position. */
function requetesColonne(): { n: number; index: number }[] {
  return [...CSS.matchAll(/@container\s+colonne\s*\(\s*width\s*<\s*(\d+(?:\.\d+)?)px\s*\)\s*\{/g)].map((m) => ({ n: Number(m[1]), index: m.index! }))
}

/** Le contenu du bloc `{…}` qui s'ouvre à `ouverture` (accolades équilibrées). */
function bloc(css: string, ouverture: number): string {
  let profondeur = 0
  for (let i = ouverture; i < css.length; i++) {
    if (css[i] === '{') profondeur++
    else if (css[i] === '}' && --profondeur === 0) return css.slice(ouverture + 1, i)
  }
  throw new Error('bloc non fermé')
}

/** La règle `@container colonne` entière, de son en-tête à son accolade fermante. */
function regleColonne(index: number): { texte: string; corps: string; fin: number } {
  const ouverture = CSS.indexOf('{', index)
  const corps = bloc(CSS, ouverture)
  const fin = ouverture + corps.length + 2
  return { texte: CSS.slice(index, fin), corps, fin }
}

/** Les en-têtes des blocs ouverts à la position `index` (vide : hors de tout bloc). */
function blocsEnglobants(css: string, index: number): string[] {
  const pile: string[] = []
  let debutEnTete = 0
  for (let i = 0; i < index; i++) {
    if (css[i] === '{') {
      pile.push(css.slice(debutEnTete, i).trim())
      debutEnTete = i + 1
    } else if (css[i] === '}') {
      pile.pop()
      debutEnTete = i + 1
    } else if (css[i] === ';') debutEnTete = i + 1
  }
  return pile
}

describe('Le seuil de la colonne des graphiques en bandeau latéral (backlog-bandeau-9, AC3)', () => {
  const requetes = requetesColonne()
  const margeMain = margeDuMain(MAINS[0])
  const seuilAttendu = LARGE_MIN - 2 * margeMain

  it('une seule règle `@container colonne (width < Npx)` dans globals.css', () => {
    expect(requetes).toHaveLength(1)
  })

  it('les deux `<main>` ont la même marge, convertie par le `--spacing` du thème de Tailwind', () => {
    expect(MAINS.map(margeDuMain)).toEqual([margeMain, margeMain])
    expect(CSS).not.toMatch(/(?:^|[\s;{])--spacing\s*:/)
    expect(margeMain).toBe(24)
  })

  it('N = LARGE_MIN − 2 × marge de <main> (la grille du classique à 1024 px)', () => {
    expect(seuilAttendu).toBe(976)
    expect(requetes[0]?.n).toBe(seuilAttendu)
  })

  it('l’écran du seuil, depuis la géométrie du bandeau latéral, est mesuré par la spec E2E, et le pixel d’avant', () => {
    const bandeau = facteur(classesDe(MISE_EN_PAGE, 'ATTR_BANDEAU_LATERAL\\]'), 'lg:w') * pasDeTailwind()
    const rangee = classesDe(MISE_EN_PAGE, 'data-mise-en-page-laterale')
    expect(rangee.split(' ')).toContain('lg:gap-espace-cadre')
    const ecran = seuilAttendu + 2 * margeMain + bandeau + espaceCadreLarge()
    expect(ecran).toBe(1368)

    const largeurs = /const LARGEURS_LATERAL = \[([^\]]+)\]/.exec(lire(SPEC_E2E))
    expect(largeurs, `\`const LARGEURS_LATERAL = [...]\` absent de ${SPEC_E2E}`).not.toBeNull()
    const mesurees = largeurs![1].split(',').map((s) => Number(s.trim()))
    expect(mesurees).toContain(ecran)
    expect(mesurees).toContain(ecran - 1)
  })
})

describe('La règle sous le seuil (AC2)', () => {
  const [requete] = requetesColonne()

  it('hors de toute `@layer` (elle doit battre `lg:grid-cols-2` et `lg:col-span-2`)', () => {
    expect(blocsEnglobants(CSS, requete.index)).toEqual([])
  })

  it('porte les deux déclarations, pour la grille des groupes et le duo des fiches', () => {
    const regles = [...regleColonne(requete.index).corps.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), decl: m[2].trim() }))
    expect(regles).toEqual([
      { sel: '[data-une-colonne] :is([data-groupe-affiche], [data-paire-demi])', decl: 'grid-template-columns: minmax(0, 1fr);' },
      { sel: '[data-une-colonne] :is([data-groupe-affiche], [data-paire-demi]) > *', decl: 'grid-column: 1 / -1;' },
    ])
  })

  it('ces déclarations sous `[data-une-colonne]` n’existent nulle part ailleurs', () => {
    const [avant, apres] = [CSS.slice(0, requete.index), CSS.slice(regleColonne(requete.index).fin)]
    for (const reste of [avant, apres]) {
      const regles = [...reste.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('[data-une-colonne]'))
      expect(regles.map((m) => m[0].trim())).toEqual([])
    }
  })
})

describe('Le conteneur `colonne`, compilé par Tailwind (AC1)', () => {
  it('`lg:@container/colonne` émet `container-type: inline-size` et `container-name: colonne` à partir de 1024 px, et la règle reste hors couche', async () => {
    const [requete] = requetesColonne()
    const entree = ['@layer theme, base, components, utilities;', '@import "tailwindcss/theme.css" layer(theme);', regleColonne(requete.index).texte, '@layer utilities { @tailwind utilities; }'].join('\n')
    const compilateur = await compile(entree, {
      base: RACINE,
      loadStylesheet: async (id, base) => ({ path: id, base, content: THEME_TAILWIND }),
    })
    const sortie = sansCommentairesCss(compilateur.build(['lg:@container/colonne']))
    // Tailwind 4.2 imbriquait la `@media` dans la règle, 4.3 met la règle dans la `@media` : même CSS
    // appliqué (`backlog-publication-1-securite`), les deux formes sont lues.
    const m =
      /\.lg\\:\\@container\\\/colonne\s*\{\s*@media \(width >= 64rem\)\s*\{([^}]*)\}/.exec(sortie) ??
      /@media \(width >= 64rem\)\s*\{\s*\.lg\\:\\@container\\\/colonne\s*\{([^}]*)\}/.exec(sortie)
    expect(m, sortie.slice(-600)).not.toBeNull()
    expect(m![1]).toContain('container-type: inline-size;')
    expect(m![1]).toContain('container-name: colonne;')
    expect(enPixels('64rem')).toBe(LARGE_MIN)
    const index = sortie.indexOf('@container colonne (width < 976px)')
    expect(index).toBeGreaterThan(-1)
    expect(blocsEnglobants(sortie, index)).toEqual([])
  })
})
