// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sommaire-3a (AC9, AC13) : le sommaire est peint aux couleurs du thème, plus de noir.
 *
 * ⚠️ **Pourquoi c'est muet.** jsdom n'applique aucune feuille : un `bg-black/5` revenu dans une
 * entrée, un `.text-gradient` remis sur le libellé du bouton flottant ou un `color=` codé en dur sur
 * une icône ne font rougir aucun test de comportement (`SectionTOC.test.tsx` ne lit aucune classe de
 * couleur). Seule une garde qui lit les classes le voit.
 *
 * Quatre preuves, en LISTE BLANCHE (une couleur neuve est refusée tant qu'elle n'est pas justifiée) :
 *   · statique : `SectionTOC.tsx`, commentaires retirés, ne porte que des couleurs de la liste ;
 *   · rendu : le bouton flottant et le panneau ouverts, en-tête partagé `EnteteFeuille` compris
 *     (peint par sa prop `peinture="sommaire"`), ne portent que des couleurs de la liste, et chaque
 *     élément peint porte sa classe `.sommaire-*` ;
 *   · existence : chaque classe `.sommaire-*` rendue existe dans `globals.css` et lit le bon jeton ;
 *   · témoin : le détecteur voit les noirs d'avant la story.
 *
 * Fichier séparé de `SectionTOC.test.tsx`, que la story backlog-sommaire-12 réécrit : elle étendra
 * cette garde à `PilulesSection.tsx` (fait, bloc en fin de fichier).
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { stripComments } from '@/test/stripComments'
// Ouvre seulement le gate de montage (story backlog-sommaire-11a : un layout à sections) ; la
// peinture ne dépend d'aucun gabarit.
import { DISPOSITIF_PROPOSE, entreesDu, premieresClesDe } from '@/test/dispositifFixture'

/** Les sections du layout proposé que ce catalogue peut peupler : le filtre réel des hôtes. */
const sectionsAuSommaire = (catalogue: readonly string[], options?: Parameters<typeof entreesDu>[2]) =>
  entreesDu(DISPOSITIF_PROPOSE, catalogue, options)
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { deriverDispositif } from '@/lib/layoutMonde'
import SectionTOC from '../SectionTOC'

const RACINE = join(__dirname, '..', '..', '..', '..')
const SOURCE = readFileSync(join(RACINE, 'src/components/navigation/SectionTOC.tsx'), 'utf8')
const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ')

/** Les classes que `globals.css` définit : une classe « maison » peut porter une couleur (`.text-gradient`). */
const CLASSES_CSS = new Set(
  [...CSS.matchAll(/([^{}]+)\{/g)].flatMap((m) => [...m[1].matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((c) => c[1])),
)

/**
 * La liste blanche. Toute autre couleur est refusée.
 *   · `sommaire-*` : les classes de la story, qui lisent `--color-toc-*` ;
 *   · `sidebar-overlay-solid` : la surface du panneau et du bouton flottant, inchangée ;
 *   · `border-field-border/50` : la bordure du bouton flottant, déjà réglable (« Bordure des champs ») ;
 *   · `shadow-xl` : l'ombre du bouton flottant, inchangée, pas une couleur de texte ni de fond ;
 *   · `text-sm`, `text-xs`, `text-lg`, `text-left` : des tailles et un alignement, pas des couleurs ;
 *   · `outline-2`, `outline-offset-1`, `outline-offset-2`, `outline-none` : épaisseur, décalage et
 *     retrait de l'anneau, sa couleur est posée par les classes `.sommaire-*` (AC10) ;
 *   · `border-b` : l'épaisseur du filet d'en-tête, sa couleur est `.sommaire-separateur`.
 */
const LISTE_BLANCHE = new Set([
  'sidebar-overlay-solid',
  'border-field-border/50',
  'shadow-xl',
  'text-sm',
  'text-xs',
  'text-lg',
  'text-left',
  'outline-2',
  'outline-offset-1',
  'outline-offset-2',
  'outline-none',
  'border-b',
])
const autorisee = (classe: string) => classe.startsWith('sommaire-') || LISTE_BLANCHE.has(classe)

const FAMILLE_COULEUR =
  /^(?:bg|text|border(?:-[trblxy])?|outline|ring|fill|stroke|from|via|to|shadow|decoration)-/

/** Les couleurs refusées d'une liste de classes (variantes `hover:`, `focus-visible:`… retirées). */
function classesRefusees(classes: string[]): string[] {
  return classes.filter((brute) => {
    const classe = brute.split(':').pop()!
    if (autorisee(classe)) return false
    return FAMILLE_COULEUR.test(classe) || CLASSES_CSS.has(classe)
  })
}

/** Couleurs refusées d'un source TSX, commentaires retirés : classes, attributs, styles, hex, variables. */
function couleursRefuseesSource(source: string): string[] {
  const code = stripComments(source)
  const litteraux = code.match(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g) ?? []
  const classes = litteraux.flatMap((l) => l.slice(1, -1).split(/[\s${}]+/)).filter(Boolean)
  return [
    ...classesRefusees(classes),
    ...[...code.matchAll(/\b(?:color|stroke|fill)=\{?["'][^"']*["']/g)].map((m) => m[0]),
    // Aucun style en ligne : le composant n'en porte aucun, et une couleur écrite en propriété
    // raccourcie (`background: 'black'`, `outline: '2px solid black'`) passerait sous `color`.
    ...[...code.matchAll(/style=\{\{/g)].map((m) => m[0]),
    // Une valeur arbitraire Tailwind (`[background:black]`) échappe aux familles de classes.
    ...classes.filter((c) => /\[[\w-]+:[^\]]*\]/.test(c)),
    ...[...code.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g)].map((m) => m[0]),
    ...[...code.matchAll(/var\(--color-[\w-]+\)/g)].map((m) => m[0]),
  ]
}

/** Couleurs refusées d'un sous-arbre rendu : classes, attributs de couleur, style en ligne. */
function couleursRefuseesDom(racine: Element): string[] {
  const sortie: string[] = []
  for (const el of [racine, ...racine.querySelectorAll('*')]) {
    const classes = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
    sortie.push(...classesRefusees(classes).map((c) => `${el.tagName.toLowerCase()}.${c}`))
    for (const attr of ['color', 'fill', 'stroke']) {
      const v = el.getAttribute(attr)
      if (v !== null && v !== 'currentColor' && v !== 'none') sortie.push(`${el.tagName.toLowerCase()}[${attr}=${v}]`)
    }
    if (/color|background|outline|border|shadow|fill|stroke/.test(el.getAttribute('style') ?? '')) {
      sortie.push(`${el.tagName.toLowerCase()}[style]`)
    }
  }
  return sortie
}

let io: ReturnType<typeof mockIntersectionObserver> | null = null

function ancres(sections: string[]) {
  return sections.map((section) => {
    const el = document.createElement('div')
    el.setAttribute('data-section', section)
    el.scrollIntoView = vi.fn()
    el.getBoundingClientRect = () =>
      ({ height: 10, width: 0, top: 0, left: 0, right: 0, bottom: 10, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    document.body.appendChild(el)
    return el
  })
}

/** Panneau ouvert, « Taxonomie » courante, « Dans le temps » active, les autres à zéro. */
function rendreOuvert() {
  const [taxo] = ancres(['taxonomie', 'temporel'])
  render(
    <SectionTOC
      dispositif={DISPOSITIF_PROPOSE}
      sections={sectionsAuSommaire(STATS_REGISTRY.map((s) => s.key), { allumees: premieresClesDe('taxonomie', 'temporel') })}
    />,
  )
  act(() => io!.emettre([{ cible: taxo, visible: true }]))
  fireEvent.click(screen.getByTestId('section-toc-trigger'))
  const entrees = screen.getAllByTestId('section-toc-entry')
  const entree = (id: string) => entrees.find((e) => e.getAttribute('data-section-id') === id)!
  return {
    declencheur: screen.getByTestId('section-toc-trigger'),
    panneau: screen.getByTestId('section-toc-panel'),
    entrees,
    courante: entree('taxonomie'),
    active: entree('temporel'),
    vide: entree('liste'),
  }
}

const classesDe = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/)

beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

describe('AC13 : plus de noir, en liste blanche', () => {
  it('statique : `SectionTOC.tsx` ne porte que des couleurs de la liste blanche', () => {
    expect(couleursRefuseesSource(SOURCE)).toEqual([])
  })

  it('TÉMOIN anti-tautologie : le détecteur voit les noirs, le dégradé, l’encre codée et un hex d’avant la story', () => {
    const temoin = `
      <span className="rounded-full bg-black/5 px-2" />
      <div className="flex border-b border-black/10" />
      <span className="truncate text-sm font-bold text-gradient">x</span>
      <List size={18} color="var(--color-accent-ink-site)" />
      const VERT = '#2d5016'
      <span style={{ background: 'black' }} />
      <span className="[background:black]" />
    `
    const vus = couleursRefuseesSource(temoin)
    for (const attendu of ['bg-black/5', 'border-black/10', 'text-gradient', 'color="var(--color-accent-ink-site)"', '#2d5016', 'style={{', '[background:black]']) {
      expect(vus.some((v) => v.includes(attendu)), attendu).toBe(true)
    }
    // Et un commentaire qui les cite ne compte pas.
    expect(couleursRefuseesSource('/* bg-black/5 text-gradient #2d5016 */ const x = 1')).toEqual([])
  })

  it('rendu : bouton flottant et panneau (en-tête partagé compris) ne portent que des couleurs de la liste blanche', () => {
    const { declencheur, panneau } = rendreOuvert()
    expect(couleursRefuseesDom(declencheur)).toEqual([])
    expect(couleursRefuseesDom(panneau)).toEqual([])
  })

  it('TÉMOIN anti-tautologie du rendu : un en-tête peint comme avant serait relevé', () => {
    const hote = document.createElement('div')
    hote.innerHTML =
      '<div class="flex border-b border-black/10"><h2><svg color="var(--color-accent-ink-site)"></svg><span class="truncate text-gradient">Sommaire</span></h2><button class="rounded-full bg-black/5 hover:bg-black/10"></button><i style="background: black"></i><b style="outline: 2px solid black"></b></div>'
    expect(couleursRefuseesDom(hote)).toEqual([
      'div.border-black/10',
      'svg[color=var(--color-accent-ink-site)]',
      'span.text-gradient',
      'button.bg-black/5',
      'button.hover:bg-black/10',
      'i[style]',
      'b[style]',
    ])
  })

  it('positive : chaque élément peint porte sa classe `.sommaire-*`', () => {
    const { declencheur, panneau, entrees } = rendreOuvert()
    expect(classesDe(declencheur)).toContain('sommaire-declencheur')
    expect(classesDe(declencheur.querySelector('svg')!)).toContain('sommaire-icone')
    expect(classesDe(panneau)).toContain('sommaire-panneau')

    const titre = within(panneau).getByRole('heading', { name: 'Sommaire' })
    expect(classesDe(titre.querySelector('svg')!)).toContain('sommaire-icone')
    expect(classesDe(within(titre).getByText('Sommaire'))).toContain('sommaire-titre')

    const enTete = panneau.querySelector('.sommaire-separateur')!
    expect(enTete, 'filet d’en-tête sans `.sommaire-separateur`').not.toBeNull()
    expect(enTete.contains(titre)).toBe(true)
    const fermer = screen.getByTestId('section-toc-close')
    expect(enTete.contains(fermer)).toBe(true)
    expect(classesDe(fermer)).toContain('sommaire-fermer')
    expect(classesDe(fermer.querySelector('svg')!)).toContain('sommaire-icone')

    expect(entrees.length).toBeGreaterThanOrEqual(2)
    for (const e of entrees) {
      expect(classesDe(e)).toContain('sommaire-entree')
      const pastille = e.querySelector('[aria-hidden="true"]')!
      expect(classesDe(pastille)).toContain('sommaire-pastille')
    }
  })

  it('existence : chaque classe `.sommaire-*` rendue existe dans `globals.css` et lit le bon jeton', () => {
    const { declencheur, panneau } = rendreOuvert()
    const rendues = new Set(
      [declencheur, panneau, ...declencheur.querySelectorAll('*'), ...panneau.querySelectorAll('*')].flatMap((el) =>
        classesDe(el).filter((c) => c.startsWith('sommaire-')),
      ),
    )
    const JETON: Record<string, string[]> = {
      'sommaire-declencheur': ['--color-toc-text', '--color-toc-accent'],
      'sommaire-panneau': ['--color-toc-text'],
      'sommaire-titre': ['--color-toc-text'],
      'sommaire-icone': ['--color-toc-accent'],
      'sommaire-separateur': ['--color-toc-accent'],
      'sommaire-fermer': ['--color-toc-accent'],
      'sommaire-entree': ['--color-toc-text', '--color-toc-accent'],
      'sommaire-pastille': ['--color-toc-text', '--color-toc-accent'],
    }
    expect([...rendues].sort()).toEqual(Object.keys(JETON).sort())
    for (const classe of rendues) {
      const corps = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => m[1].trim() === `.${classe}`)
        .map((m) => m[2])
        .join('\n')
      expect(corps, `.${classe} absente de globals.css`).not.toBe('')
      for (const jeton of JETON[classe]) expect(corps, `.${classe} ne lit pas ${jeton}`).toContain(`var(${jeton})`)
    }
  })
})

describe('AC9 : la section en cours se distingue aussi sans couleur', () => {
  it('la courante porte `aria-current` et le gras ; une active non courante, le semi-gras sans le gras', () => {
    const { courante, active, vide } = rendreOuvert()
    expect(courante.getAttribute('aria-current')).toBe('true')
    expect(classesDe(courante)).toContain('aria-[current=true]:font-bold')

    expect(active.getAttribute('aria-current')).toBeNull()
    expect(classesDe(active)).toContain('font-semibold')
    expect(classesDe(active)).not.toContain('font-bold')

    // L'entrée à zéro garde son grisé et n'est pas en semi-gras (AC12).
    expect(vide.getAttribute('aria-disabled')).toBe('true')
    expect(classesDe(vide)).toContain('opacity-45')
    expect(classesDe(vide)).not.toContain('font-semibold')
    // Atteignable au clavier (`aria-disabled`, pas `disabled`) : au focus, l'opacité redevient
    // pleine, sinon l'anneau d'accent est peint à 45 % et tombe sous 3:1 (AC10).
    expect(classesDe(vide)).toContain('focus-visible:opacity-100')
  })
})

/**
 * Story backlog-sommaire-12 (AC6, AC7, relais R3-17) : la garde s'étend à `PilulesSection.tsx`, et la
 * description et les pilules portent leur classe `.sommaire-*`, qui lit les deux jetons.
 */
describe('backlog-sommaire-12 : description et pilules, en liste blanche', () => {
  const SOURCE_PILULES = readFileSync(join(RACINE, 'src/components/navigation/PilulesSection.tsx'), 'utf8')
  const AVEC_TOUT = deriverDispositif({
    blocs: [
      {
        type: 'section',
        id: 'sec-couleur1',
        titre: 'Ce qui vit ici',
        description: 'Les groupes observés.',
        blocs: [{ type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'phenologie' }],
      },
    ],
    presentation: { sommaire: { description: true, pilules: true, position_bouton: 'centre' } },
  })

  function rendrePilules() {
    render(
      <SectionTOC
        dispositif={AVEC_TOUT}
        sections={entreesDu(AVEC_TOUT, ['groupes', 'phenologie'], { allumees: ['groupes'] })}
        onBasculer={() => {}}
      />,
    )
    fireEvent.click(screen.getByTestId('section-toc-trigger'))
    return screen.getByTestId('section-toc-panel')
  }

  /**
   * Story `backlog-sommaire-17` (D-S32, D17-3, D17-4) : la pilule sort de `.sommaire-pilule` et
   * reprend l'ancien dessin des cases du chipset ; elle ne lit plus les jetons du sommaire, sauf pour
   * son anneau. Elle a donc SA liste blanche, fermée et égale (une couleur neuve fait rougir) : le
   * contour et le texte de la case, le texte sur le dégradé, l'ombre du survol de la case masquée,
   * l'anneau sur `--pilule-accent` ou le jeton du sommaire, et le fond en ligne (dégradé par
   * `fondDuRang`, ou gris des statistiques non affichées). Le reste du panneau garde la liste du
   * sommaire.
   */
  const COULEURS_DE_LA_PILULE = [
    'border-white/30',
    'text-(--color-on-degrade)',
    'text-white',
    'hover:shadow-md',
    'style={{',
    'focus-visible:outline-[color:var(--pilule-accent,var(--color-toc-accent))]',
    'var(--color-toc-accent)',
    'var(--color-stat-inactive)',
  ]

  it('statique : `PilulesSection.tsx` ne porte que les couleurs de la pilule (liste fermée)', () => {
    expect(couleursRefuseesSource(SOURCE_PILULES)).toEqual(COULEURS_DE_LA_PILULE)
  })

  it('rendu : le panneau, pilules retirées, ne porte que la liste du sommaire ; chaque pilule, que la sienne', () => {
    const panneau = rendrePilules()
    const sansPilules = panneau.cloneNode(true) as HTMLElement
    for (const p of sansPilules.querySelectorAll('[data-testid="sommaire-pilule"]')) p.remove()
    expect(couleursRefuseesDom(sansPilules)).toEqual([])
    const classesPilule = new Set(['border-white/30', 'text-(--color-on-degrade)', 'text-white', 'hover:shadow-md'])
    for (const p of screen.getAllByTestId('sommaire-pilule')) {
      for (const refus of couleursRefuseesDom(p)) {
        if (refus === 'button[style]') {
          expect(p.getAttribute('style'), 'le seul style en ligne est le fond').toMatch(/^background: (?:color-mix\(in srgb, var\(--color-primary\) \d+%, var\(--color-accent\)\)|var\(--color-stat-inactive\));?$/)
        } else expect(classesPilule.has(refus.replace(/^button\./, '')), refus).toBe(true)
      }
    }
  })

  it('positive et existence : `.sommaire-description` lit son jeton ; la pilule n’est plus `.sommaire-pilule`, son anneau lit `--pilule-accent` puis le jeton du sommaire', () => {
    const panneau = rendrePilules()
    expect(classesDe(screen.getByTestId('section-toc-description'))).toContain('sommaire-description')
    const pilules = screen.getAllByTestId('sommaire-pilule')
    expect(pilules).toHaveLength(2)
    for (const p of pilules) {
      expect(classesDe(p)).not.toContain('sommaire-pilule')
      expect(classesDe(p)).toContain('focus-visible:outline-[color:var(--pilule-accent,var(--color-toc-accent))]')
    }
    expect(panneau.querySelector('.sommaire-description')).not.toBeNull()
    const corps = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].trim() === '.sommaire-description')
      .map((m) => m[2])
      .join('\n')
    expect(corps, '.sommaire-description ne lit pas --color-toc-text').toContain('var(--color-toc-text)')
  })
})
