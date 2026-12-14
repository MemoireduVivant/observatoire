// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-cliquables-5 (AC1, AC2, AC3, AC4, AC6) : le survol des actions de la tête de fiche,
 * de la ligne de territoire et du bloc filtres vient d'UNE classe, `.survol-voile`, réglée sur
 * l'accent du tenant.
 *
 * ⚠️ **Pourquoi c'est muet.** jsdom ne lit pas la feuille : si la règle disparaît, glisse hors de
 * `@layer components` ou de `@media (hover: hover)`, ou perd son `@supports` écrit à la main, aucun
 * test de rendu ne le voit. Sans le `@supports`, lightningcss compile le mélange en accent PLEIN
 * (mesuré, commentaire de `.voile-accent`) : le survol peindrait un pavé opaque, sans un rouge.
 * Hors de la requête `hover`, un tap laisse le voile collé au doigt.
 *
 * Garde de VOCABULAIRE (D5-5) : un survol se juge à l'œil, au gate. Ici, la règle existe, à sa
 * place, et chaque action du périmètre (D5-3) porte la classe. La règle est EXTRAITE de
 * `globals.css` (patron `curseurSocleCompilation.test.ts`), jamais recopiée.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { compile } from 'tailwindcss'
import { optimize } from '@tailwindcss/node'

const RACINE = join(__dirname, '..', '..', '..')
const lire = (chemin: string) => readFileSync(join(RACINE, chemin), 'utf8')
const CSS = lire('src/styles/globals.css').replace(/\/\*[\s\S]*?\*\//g, ' ')

const CLASSE = 'survol-voile'
const MELANGE = 'background-color: color-mix(in srgb, var(--color-accent) 12%, transparent);'
const SUPPORTS = '@supports (color: color-mix(in srgb, red 50%, transparent))'
const ACTIF = '.survol-voile:not(:disabled, [aria-disabled="true"])'

/** Les blocs (`@layer`, `@media`, `@supports`) qui enferment la position `index`. */
function blocsAutour(css: string, index: number): string[] {
  const pile: string[] = []
  let debutPrelude = 0
  for (let i = 0; i < index; i++) {
    if (css[i] === '{') {
      pile.push(css.slice(debutPrelude, i).trim().replace(/\s+/g, ' '))
      debutPrelude = i + 1
    } else if (css[i] === '}') {
      pile.pop()
      debutPrelude = i + 1
    } else if (css[i] === ';') {
      debutPrelude = i + 1
    }
  }
  return pile
}

interface Regle {
  selecteur: string
  blocs: string[]
  corps: string
}

/** Les règles les plus internes qui nomment la classe, avec les blocs qui les enferment. */
function reglesSurvol(css: string): Regle[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => new RegExp(`\\.${CLASSE}\\b`).test(m[1]))
    .map((m) => ({
      selecteur: m[1].trim().replace(/\s+/g, ' '),
      blocs: blocsAutour(css, m.index! + m[1].length),
      corps: m[2].trim().replace(/\s+/g, ' '),
    }))
}

/** Les trois règles attendues ; échoue bruyamment si l'une manque ou n'est pas à sa place. */
function survol(css: string) {
  const regles = reglesSurvol(css)
  const trouve = (selecteur: string, blocs: string[]) =>
    regles.find((r) => r.selecteur === selecteur && r.blocs.join(' > ') === blocs.join(' > '))
  const survolee = trouve(`${ACTIF}:hover`, ['@layer components', SUPPORTS, '@media (hover: hover)'])
  const focus = trouve(`${ACTIF}:focus-visible`, ['@layer components', SUPPORTS])
  const anneau = trouve('.survol-voile:focus-visible', ['@layer components'])
  if (!survolee || !focus || !anneau) {
    throw new Error('règle `.survol-voile` absente ou déplacée dans globals.css')
  }
  return { regles, survolee, focus, anneau }
}

describe('AC1 : la classe, en couche components, sous `hover` et un `@supports` écrit à la main', () => {
  it('le survol : le mélange d’accent à 12 %, hors désactivé, seulement sur un appareil qui survole', () => {
    expect(survol(CSS).survolee.corps).toBe(MELANGE)
  })

  it('le focus clavier (D5-2) : le même voile, hors de la requête `hover`, et l’anneau d’accent', () => {
    const { focus, anneau } = survol(CSS)
    expect(focus.corps).toBe(MELANGE)
    expect(anneau.corps).toBe('outline: 2px solid var(--color-accent); outline-offset: 2px;')
  })

  it('aucun mélange hors `@supports` (jamais l’accent opaque), aucune couleur en dur, aucun `!important`', () => {
    const { regles } = survol(CSS)
    for (const r of regles) {
      if (/background/.test(r.corps)) expect(r.blocs, r.selecteur).toContain(SUPPORTS)
      expect(r.corps, r.selecteur).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|!important/i)
      expect(r.blocs[0], r.selecteur).toBe('@layer components')
    }
  })

  it('anti-tautologie : l’extraction échoue si la règle disparaît, sort de `hover` ou perd son `@supports`', () => {
    const { survolee } = survol(CSS)
    expect(() => survol(CSS.replace(`${ACTIF}:hover`, '.autre:hover'))).toThrow(/absente/)
    const regle = `${survolee.selecteur} { ${survolee.corps} }`
    const reste = CSS.replace(`${ACTIF}:hover`, '.autre:hover')
    expect(() => survol(`${reste}\n@layer components { ${SUPPORTS} { ${regle} } }`)).toThrow(/absente/)
    expect(() => survol(`${reste}\n@layer components { @media (hover: hover) { ${regle} } }`)).toThrow(/absente/)
    expect(() => survol(`${reste}\n${SUPPORTS} { @media (hover: hover) { ${regle} } }`)).toThrow(/absente/)
    expect(() => survol(`${reste}\n@layer components { ${SUPPORTS} { @media (hover: hover) { ${regle} } } }`)).not.toThrow()
  })
})

describe('AC1 : la feuille compilée garde le mélange sous son `@supports`', () => {
  it('lightningcss ne le réécrit pas en accent plein, et la requête `hover` survit', async () => {
    const { survolee, focus, anneau } = survol(CSS)
    const entree = [
      '@layer theme, base, components, utilities;',
      `@layer components { ${anneau.selecteur} { ${anneau.corps} }`,
      `${SUPPORTS} { @media (hover: hover) { ${survolee.selecteur} { ${survolee.corps} } }`,
      `${focus.selecteur} { ${focus.corps} } } }`,
    ].join('\n')
    const compilateur = await compile(entree, { base: RACINE })
    // `optimize` : la passe Lightning CSS de `@tailwindcss/postcss`, celle de la feuille servie.
    const sortie = optimize(compilateur.build([])).code.replace(/\s+/g, ' ')
    expect(sortie).toContain('color-mix(in srgb, var(--color-accent) 12%, transparent)')
    expect(sortie).toMatch(/@supports \(color: color-mix\(in srgb, red 50%, transparent\)\)/)
    expect(sortie).toMatch(/@media \(hover: hover\)/)
    expect(sortie).not.toMatch(/background-color: var\(--color-accent\)/)
  })
})

/**
 * Les classes du premier `className` qui suit la dernière balise `<button` (ou `<LienInterne`)
 * ouverte avant `marqueur`, un attribut de la même balise. Les attributs précèdent les enfants :
 * ce `className` est celui du bouton.
 */
function classesDuBouton(source: string, marqueur: string): string {
  const position = source.indexOf(marqueur)
  if (position < 0) throw new Error(`marqueur introuvable : ${marqueur}`)
  const debut = Math.max(source.lastIndexOf('<button', position), source.lastIndexOf('<LienInterne', position))
  const m = debut < 0 ? null : /className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([A-Z_]+)\})/.exec(source.slice(debut))
  if (!m) throw new Error(`className introuvable pour : ${marqueur}`)
  return m[1] ?? m[2] ?? constante(source, m[3])
}

/** La valeur littérale d'une constante de classes (`const NOM = '…'` ou gabarit). */
function constante(source: string, nom: string): string {
  const m = new RegExp(`const ${nom}\\s*=\\s*(['\`])([\\s\\S]*?)\\1`).exec(source)
  if (!m) throw new Error(`constante introuvable : ${nom}`)
  return m[2]
}

const porte = (classes: string) => classes.split(/\s+/).includes(CLASSE)

describe('AC2, AC4 : les actions du périmètre (D5-3) portent la classe, à la place de leurs survols de fond', () => {
  const SHELL = lire('src/components/fiche-taxon/FicheShell.tsx')
  const ZONE_ROW = lire('src/components/sidebar/ZoneRow.tsx')
  const RESUME = lire('src/components/filters/ResumeFiltresMenu.tsx')
  const PUCES = lire('src/components/filters/ActiveFilterChips.tsx')

  const CAS: [string, string, string][] = [
    ['« Ouvrir la fiche territoire » (ZoneRow)', ZONE_ROW, 'title="Ouvrir la fiche territoire"'],
    ['« Retour » de la tête, habillage lien', SHELL, 'data-testid="fiche-back-link" className'],
    ['« Retour » de la tête, habillage bouton', SHELL, 'onClick={props.onClick}'],
    ['« Modifier les filtres »', RESUME, 'data-testid="menu-filtres-modifier"'],
    ['PiedRetourFiltres', RESUME, 'onClick={onRetour}'],
    ['dépliage de puce', PUCES, 'onClick={chip.deplier.onToggle}'],
    ['× de puce', PUCES, 'onClick={chip.onRemove}'],
  ]

  it.each(CAS)('%s', (_nom, source, marqueur) => {
    const classes = classesDuBouton(source, marqueur)
    expect(porte(classes), classes).toBe(true)
    // Le voile blanc de la ligne SÉLECTIONNÉE de ZoneRow (`hover:bg-white/30`, sur le dégradé) reste.
    expect(classes).not.toMatch(/gray|hover:bg-white\/10|hover:bg-white(?![\w/])|bg-white\/80/)
  })

  it('anti-tautologie : l’extraction lit le bouton du marqueur, pas un voisin, et échoue sans lui', () => {
    const fictif = [
      '<button className="a survol-voile" onClick={x}>1</button>',
      '<button onClick={y} className={`b c`}>2</button>',
      'const K = \'d survol-voile\'',
      '<LienInterne href="/" className={K} data-z>3</LienInterne>',
    ].join('\n')
    expect(classesDuBouton(fictif, 'onClick={x}')).toBe('a survol-voile')
    expect(classesDuBouton(fictif, 'onClick={y}')).toBe('b c')
    expect(classesDuBouton(fictif, 'data-z')).toBe('d survol-voile')
    expect(() => classesDuBouton(fictif, 'onClick={w}')).toThrow(/introuvable/)
    expect(porte('b c')).toBe(false)
  })
})

describe('AC3 : une seule classe pour la rangée d’actions, territoire et fiches', () => {
  const SHELL = lire('src/components/fiche-taxon/FicheShell.tsx')
  const BARRE = lire('src/components/fiche-taxon/FicheActionsBar.tsx')
  const TERRITOIRE = lire('src/app/territoire/[type]/[code]/TerritoirePageClient.tsx')
  const usages = (source: string) => source.match(/className=\{CLASSE_ACTION_TETE\}/g)?.length ?? 0

  it('`CLASSE_ACTION_TETE` est exportée de la tête de fiche et porte la classe, sans survol de fond', () => {
    expect(SHELL).toMatch(/export const CLASSE_ACTION_TETE\b/)
    const classes = constante(SHELL, 'CLASSE_ACTION_TETE')
    expect(porte(classes), classes).toBe(true)
    expect(classes).not.toMatch(/hover:bg-/)
  })

  it('les quatre actions du territoire et les trois des fiches la lisent ; plus aucune copie', () => {
    expect(usages(TERRITOIRE)).toBe(4)
    expect(usages(BARRE)).toBe(3)
    // La copie recopiée quatre fois, et la constante locale de la barre des fiches, ont disparu.
    expect(TERRITOIRE).not.toContain('min-w-[70px] sm:min-w-[80px] lg:min-w-[100px]')
    expect(BARRE).not.toMatch(/ACTION_BUTTON_CLASS/)
  })
})
