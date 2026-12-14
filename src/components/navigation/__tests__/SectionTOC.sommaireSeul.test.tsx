// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le sommaire lit les sections de l'admin (story `backlog-sommaire-12`, AC5, AC6, AC7, AC13) :
 * titre et pastille toujours, description et pilules selon `presentation.sommaire`.
 *
 * Les entrées sont fournies toutes faites (`entreesDuSommaire`), comme le font les trois hôtes ; ce
 * fichier mesure ce que le composant en montre.
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { stripComments } from '@/test/stripComments'
import { deriverDispositif, PRESENTATION_PAR_DEFAUT, type Bloc, type ReglagesSommaire } from '@/lib/layoutMonde'
import { entreesDuSommaire, segmentsDeLaSurface, type EntreeSommaire } from '@/lib/charts/composerAffichage'
import SectionTOC from '../SectionTOC'

const BLOCS: Bloc[] = [
  { type: 'stat', cle: 'kpiCards' },
  {
    type: 'section',
    id: 'sec-vivant01',
    titre: 'Ce qui vit ici, et un titre assez long pour devoir passer à la ligne dans le panneau',
    description: 'Les groupes observés et leur répartition.',
    blocs: [
      { type: 'stat', cle: 'groupes' },
      { type: 'stat', cle: 'phenologie' },
    ],
  },
  { type: 'section', id: 'sec-temps001', titre: 'Au fil des années', blocs: [{ type: 'stat', cle: 'annuel' }] },
]
const CATALOGUE = ['kpiCards', 'groupes', 'phenologie', 'annuel']

const dispositif = (sommaire: Partial<ReglagesSommaire> = {}) =>
  deriverDispositif({
    blocs: BLOCS,
    presentation: { sommaire: { ...PRESENTATION_PAR_DEFAUT.territoire.sommaire, ...sommaire } },
  })

const entrees = (allumees: readonly string[], pilotables: readonly string[] = CATALOGUE): readonly EntreeSommaire[] =>
  entreesDuSommaire(segmentsDeLaSurface<string>(BLOCS, new Set(CATALOGUE)), {
    allumees: new Set(allumees),
    pilotables: new Set(pilotables),
    libelle: (k) => `Nom de ${k}`,
  })

let io: ReturnType<typeof mockIntersectionObserver> | null = null
beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

const ouvrir = () => fireEvent.click(screen.getByTestId('section-toc-trigger'))
const entree = (id: string) => screen.getAllByTestId('section-toc-entry').find((e) => e.getAttribute('data-section-id') === id)!

describe('AC5 : le titre de l’admin et la pastille, toujours', () => {
  it('une entrée par section, dans l’ordre du layout, titre en texte ; aucune pour la racine', () => {
    render(<SectionTOC dispositif={dispositif()} sections={entrees(['groupes'])} />)
    ouvrir()
    const ids = screen.getAllByTestId('section-toc-entry').map((e) => e.getAttribute('data-section-id'))
    expect(ids).toEqual(['sec-vivant01', 'sec-temps001'])
    expect(entree('sec-temps001')).toHaveTextContent('Au fil des années')
  })

  it('la pastille compte ce que l’hôte dit affiché, jamais les ancres du DOM', () => {
    render(<SectionTOC dispositif={dispositif()} sections={entrees(['groupes', 'phenologie'])} />)
    ouvrir()
    expect(entree('sec-vivant01').getAttribute('data-section-count')).toBe('2')
    expect(entree('sec-vivant01')).toHaveTextContent('2 statistiques affichées')
    expect(entree('sec-temps001').getAttribute('data-section-count')).toBe('0')
    expect(entree('sec-temps001')).toHaveTextContent('aucune statistique affichée')
    expect(entree('sec-temps001').getAttribute('aria-disabled')).toBe('true')
  })

  it('aucun des sept libellés génériques ne paraît (AC18, négatif)', () => {
    render(<SectionTOC dispositif={dispositif()} sections={entrees(CATALOGUE)} />)
    ouvrir()
    const texte = screen.getByTestId('section-toc-panel').textContent ?? ''
    for (const generique of ['Espèces', 'Saisons', 'Conservation', 'Dans le temps', 'Carte', 'Liste', 'Présentation']) {
      expect(texte, generique).not.toContain(generique)
    }
  })

  it('le titre passe à la ligne, jamais tronqué', () => {
    render(<SectionTOC dispositif={dispositif()} sections={entrees(CATALOGUE)} />)
    ouvrir()
    const titre = within(entree('sec-vivant01')).getByText(/Ce qui vit ici/)
    expect(titre.className).not.toMatch(/truncate|line-clamp/)
  })
})

describe('AC6 : la description, si l’admin la montre', () => {
  it('vraie : sous le titre, hors du bouton, reliée par `aria-describedby`', () => {
    render(<SectionTOC dispositif={dispositif({ description: true })} sections={entrees(CATALOGUE)} />)
    ouvrir()
    const description = screen.getByTestId('section-toc-description')
    expect(description).toHaveTextContent('Les groupes observés et leur répartition.')
    expect(description.classList.contains('sommaire-description')).toBe(true)
    expect(entree('sec-vivant01').contains(description)).toBe(false)
    expect(entree('sec-vivant01').getAttribute('aria-describedby')).toBe(description.id)
    expect(description.className).not.toMatch(/line-clamp|truncate/)
  })

  it('une section sans description : aucun nœud vide, aucun `aria-describedby`', () => {
    render(<SectionTOC dispositif={dispositif({ description: true })} sections={entrees(CATALOGUE)} />)
    ouvrir()
    expect(screen.getAllByTestId('section-toc-description')).toHaveLength(1)
    expect(entree('sec-temps001').hasAttribute('aria-describedby')).toBe(false)
  })

  it('fausse : aucune description', () => {
    render(<SectionTOC dispositif={dispositif({ description: false })} sections={entrees(CATALOGUE)} />)
    ouvrir()
    expect(screen.queryByTestId('section-toc-description')).toBeNull()
    expect(entree('sec-vivant01').hasAttribute('aria-describedby')).toBe(false)
  })
})

describe('AC7 : les pilules, si l’admin les permet', () => {
  const pilules = () => screen.queryAllByTestId('sommaire-pilule')

  it('faux (défaut) : aucune pilule, même avec une bascule fournie', () => {
    render(<SectionTOC dispositif={dispositif()} sections={entrees(CATALOGUE)} onBasculer={vi.fn()} />)
    ouvrir()
    expect(pilules()).toHaveLength(0)
  })

  it('vrai sans bascule de l’hôte : aucune pilule', () => {
    render(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(CATALOGUE)} />)
    ouvrir()
    expect(pilules()).toHaveLength(0)
  })

  it('vrai : la rangée de chaque section, nommée, dans l’ordre du layout, état par `aria-pressed`', () => {
    render(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(['phenologie'])} onBasculer={vi.fn()} />)
    ouvrir()
    const groupe = screen.getByRole('group', {
      name: 'Statistiques de la section Ce qui vit ici, et un titre assez long pour devoir passer à la ligne dans le panneau',
    })
    const boutons = within(groupe).getAllByRole('button')
    expect(boutons.map((b) => b.getAttribute('data-stat-key'))).toEqual(['groupes', 'phenologie'])
    expect(boutons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    expect(screen.getByRole('group', { name: 'Statistiques de la section Au fil des années' })).toBeTruthy()
  })

  it('pastille et pilules de même source : enfoncée ⇔ comptée', () => {
    render(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(['groupes'])} onBasculer={vi.fn()} />)
    ouvrir()
    const enfoncees = pilules().filter((p) => p.getAttribute('aria-pressed') === 'true')
    expect(enfoncees.map((p) => p.getAttribute('data-stat-key'))).toEqual(['groupes'])
    expect(entree('sec-vivant01').getAttribute('data-section-count')).toBe('1')
  })

  it('le clic appelle la bascule une fois, le panneau reste ouvert, le focus reste sur la pilule', () => {
    const onBasculer = vi.fn()
    const { rerender } = render(
      <SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees([])} onBasculer={onBasculer} />,
    )
    ouvrir()
    const pilule = screen.getByRole('button', { name: 'Nom de annuel' })
    pilule.focus()
    fireEvent.click(pilule)
    expect(onBasculer).toHaveBeenCalledTimes(1)
    expect(onBasculer).toHaveBeenCalledWith('annuel')
    // L'hôte recompose ses entrées : la statistique est maintenant affichée.
    rerender(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(['annuel'])} onBasculer={onBasculer} />)
    expect(screen.getByTestId('section-toc-panel')).toBeTruthy()
    const apres = screen.getByRole('button', { name: 'Nom de annuel' })
    expect(apres, 'le même élément, jamais remplacé').toBe(pilule)
    expect(document.activeElement).toBe(pilule)
    expect(apres.getAttribute('aria-pressed')).toBe('true')
  })

  it('le nom de la pilule est stable : seul `aria-pressed` porte l’état', () => {
    const { rerender } = render(
      <SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees([])} onBasculer={vi.fn()} />,
    )
    ouvrir()
    expect(screen.getByRole('button', { name: 'Nom de groupes' }).getAttribute('aria-pressed')).toBe('false')
    rerender(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(['groupes'])} onBasculer={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Nom de groupes' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('sous une entrée grisée à 0, les pilules restent actionnables et sans opacité héritée', () => {
    const onBasculer = vi.fn()
    render(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees([])} onBasculer={onBasculer} />)
    ouvrir()
    expect(entree('sec-temps001').getAttribute('aria-disabled')).toBe('true')
    const pilule = screen.getByRole('button', { name: 'Nom de annuel' })
    expect(pilule.hasAttribute('disabled')).toBe(false)
    for (let el: HTMLElement | null = pilule; el && el !== document.body; el = el.parentElement) {
      expect(el.className, el.tagName).not.toMatch(/opacity-/)
    }
    fireEvent.click(pilule)
    expect(onBasculer).toHaveBeenCalledWith('annuel')
  })

  it('aucun pilotable (verrou de l’hôte) : aucune pilule', () => {
    render(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(CATALOGUE, [])} onBasculer={vi.fn()} />)
    ouvrir()
    expect(pilules()).toHaveLength(0)
  })

  // Story `backlog-sommaire-17` (D-S32) : la coche et le plus de `lucide-react` partent ; le repère
  // sans couleur est le « + » `aria-hidden`, présent si et seulement si la pilule est relevée.
  it('repère de forme : un « + » sur la relevée, aucun sur l’enfoncée, jamais la couleur seule', () => {
    render(<SectionTOC dispositif={dispositif({ pilules: true })} sections={entrees(['groupes'])} onBasculer={vi.fn()} />)
    ouvrir()
    const [enfoncee, relevee] = pilules()
    const plus = (p: HTMLElement) => [...p.querySelectorAll('[aria-hidden="true"]')].filter((e) => e.textContent === '+')
    expect(plus(enfoncee)).toHaveLength(0)
    expect(plus(relevee)).toHaveLength(1)
    expect(enfoncee.querySelector('svg')).toBeNull()
  })
})

describe('AC13 : le chemin du sommaire ne lit jamais `presentation.titres`', () => {
  const RACINE = join(__dirname, '..', '..', '..', '..')
  const lire = (f: string) => stripComments(readFileSync(join(RACINE, f), 'utf8'))

  it.each([
    'src/components/navigation/SectionTOC.tsx',
    'src/components/navigation/PilulesSection.tsx',
  ])('%s ne nomme pas `titres`', (f) => {
    expect(lire(f)).not.toMatch(/\btitres\b/)
  })

  it('les fonctions du sommaire du noyau ne lisent pas `titres`', () => {
    const noyau = lire('src/lib/charts/composerAffichage.ts')
    const debut = noyau.indexOf('export function segmentsDeLaSurface')
    expect(debut, 'anti-vide').toBeGreaterThan(0)
    expect(noyau.slice(debut)).not.toMatch(/\btitres\b/)
  })

  it('le dispositif ne porte du monde que `presentation.sommaire`', () => {
    const d = dispositif()
    expect(Object.keys(d).sort()).toEqual(['blocs', 'sectionDe', 'sections', 'sommaire'])
    expect(Object.keys(d.sommaire).sort()).toEqual(['description', 'pilules', 'position_bouton'])
  })
})

describe('AC9 : la position du bouton Sommaire', () => {
  const bouton = () => screen.getByTestId('section-toc-trigger')

  it.each(['gauche', 'centre', 'droite'] as const)('`%s` : `data-position` la porte', (position) => {
    render(<SectionTOC dispositif={dispositif({ position_bouton: position })} sections={entrees(CATALOGUE)} />)
    expect(bouton().getAttribute('data-position')).toBe(position)
  })

  it('valeur inconnue (layout plus récent que ce code) : `centre`', () => {
    const d = dispositif({ position_bouton: 'haut' as unknown as ReglagesSommaire['position_bouton'] })
    render(<SectionTOC dispositif={d} sections={entrees(CATALOGUE)} />)
    expect(bouton().getAttribute('data-position')).toBe('centre')
  })

  it('sous 1024 px, le bouton et sa réserve n’existent pas : le menu de la page les remplace (backlog-bandeau-3)', () => {
    render(<SectionTOC dispositif={dispositif({ position_bouton: 'gauche' })} sections={entrees(CATALOGUE)} />)
    expect(bouton().className.split(/\s+/)).toContain('max-lg:hidden')
    expect(document.querySelector('[data-sommaire-reserve]')!.className.split(/\s+/)).toContain('max-lg:hidden')
    // La position réglée ne vit qu'à partir de `lg:` : plus aucune classe `sm:` de placement.
    for (const c of bouton().className.split(/\s+/)) {
      expect(c, `${c} : la position est lue à partir de 1024 px`).not.toMatch(/^sm:(?:left|right|translate|-translate)/)
    }
    expect(bouton().className).toContain('lg:left-[calc(1rem_+_env(safe-area-inset-left))]')
  })

  it('la base reste centrée, la position réglée ne vit que sous `lg:`', () => {
    for (const position of ['gauche', 'droite'] as const) {
      cleanup()
      render(<SectionTOC dispositif={dispositif({ position_bouton: position })} sections={entrees(CATALOGUE)} />)
      const classes = bouton().className.split(/\s+/)
      expect(classes).toContain('left-1/2')
      expect(classes).toContain('-translate-x-1/2')
      for (const c of classes.filter((x) => /^(?:left|right|translate)-/.test(x) || /^-translate/.test(x))) {
        expect(['left-1/2', '-translate-x-1/2'], `${position} : ${c} hors de \`lg:\``).toContain(c)
      }
    }
  })

  it('le panneau reste plein écran quelle que soit la position (AC11)', () => {
    render(<SectionTOC dispositif={dispositif({ position_bouton: 'droite' })} sections={entrees(CATALOGUE)} />)
    ouvrir()
    expect(screen.getByTestId('section-toc-panel').className).toMatch(/\bfixed inset-0\b/)
  })
})

describe('AC10 : les collisions', () => {
  const RACINE = join(__dirname, '..', '..', '..', '..')
  const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ')

  it('la pile de toasts remonte dès que le sommaire est monté, par une règle hors couche sur la réserve, à partir de 1024 px', () => {
    const m = /body:has\(>\s*\[data-sommaire-flottant\]\)\s*\[data-toaster\]\s*\{([^}]*)\}/.exec(CSS)
    expect(m, 'règle de remontée absente').not.toBeNull()
    expect(m![1]).toContain('var(--sommaire-flottant-reserve)')
    // Hors couche : la règle n'est dans aucun bloc `@layer`. Story backlog-bandeau-3 : elle vit dans
    // UN bloc `@media (min-width: 1024px)` (sous 1024 px, le bouton est masqué, le menu de la page le
    // remplace), et dans rien d'autre.
    const avant = CSS.slice(0, m!.index)
    const ouvertures = (avant.match(/@layer\s+[\w-]+\s*\{/g) ?? []).length
    expect(ouvertures, 'compte d’anti-vide : des blocs @layer existent').toBeGreaterThan(0)
    const pile: string[] = []
    let debut = 0
    for (let i = 0; i < avant.length; i++) {
      if (avant[i] === '{') {
        pile.push(avant.slice(debut, i).trim())
        debut = i + 1
      } else if (avant[i] === '}') {
        pile.pop()
        debut = i + 1
      } else if (avant[i] === ';') {
        debut = i + 1
      }
    }
    expect(pile, 'la règle est dans le seul bloc média de 1024 px').toHaveLength(1)
    expect(pile[0]).toMatch(/^@media\s*\(min-width:\s*1024px\)$/)
  })

  it('une seule valeur de réserve, déclarée à côté du bas du bouton', () => {
    expect(CSS).toMatch(/--sommaire-flottant-reserve:\s*calc\(var\(--sommaire-flottant-bas\)\s*\+\s*2\.75rem\s*\+\s*0\.5rem\)/)
  })

  it('`Toaster` porte la prise `data-toaster`, sans changer son `z-index`', () => {
    const src = readFileSync(join(RACINE, 'src/components/ui/Toaster.tsx'), 'utf8')
    expect(src).toMatch(/<div data-toaster className="fixed [^"]*z-9999/)
  })

  it('l’indicateur de développement de Next quitte le bas de l’écran', () => {
    const conf = readFileSync(join(RACINE, 'next.config.js'), 'utf8')
    expect(conf).toMatch(/devIndicators:\s*\{\s*position:\s*'top-(?:left|right)'\s*\}/)
  })
})
