// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import RepresentationHost from '../RepresentationHost'
import type { HierarchySource, TaxoSpecies } from '../types'
import { REPRESENTATION_IDS, type RepresentationId } from '@/lib/representationsCatalog'

/**
 * Story 26-0 (AC-0e) — **premier test unitaire de ce host**, et c'est un GARDE-FOU, pas une
 * couverture de comportement.
 *
 * Le bug corrigé par 26-0 : le wrapper `key={repr}` portait `.fade-in-scale`, dont le keyframe
 * part de `transform: scale(0.9)`. Or ce wrapper est l'ancêtre direct des représentations à
 * pan/zoom, qui mesuraient leur viewport via `getBoundingClientRect()` — mesure POST-transform.
 * Pendant l'animation, le viewport était donc rendu 10 % trop petit et `computeFitWhole` calait
 * le dessin à `0,94 × 0,9 = 0,846` du cadre, sans jamais recalculer (un `transform` ne relayoute
 * pas ⇒ le `ResizeObserver` ne se déclenche pas).
 *
 * ⚠️ **Ce garde-fou reste nécessaire APRÈS le passage du viewport en `clientWidth`.** La mesure de
 * fit est désormais immunisée, mais les **3 `getBoundingClientRect()` conservés** du pan/zoom
 * (`frameNodeElement`, `onWheel`, `PanZoomViewport.getViewportRect`) sont, eux, des conversions
 * ÉCRAN : un ancêtre en `scale()` décalerait l'ancrage du zoom molette et la position des tooltips
 * pendant tout le keyframe. La raison de vivre de la classe n'est donc pas morte avec le fix —
 * elle a seulement changé de site. Ne pas conclure « redondant, on peut remettre `fade-in-scale` ».
 *
 * ⚠️ **Périmètre de ce fichier** : il garde la CLASSE CSS du wrapper, rien d'autre. Le correctif de
 * mesure lui-même (T2, `clientWidth`) est verrouillé ailleurs, par l'assertion de fit
 * `translate(18px, 12px) scale(0.94)` d'`IcicleRepresentation.test.tsx` — seul fichier où les stubs
 * `clientWidth = 600` / `clientHeight = 400` posés sur `HTMLElement.prototype` rendent le fit
 * exerçable en jsdom (`getBoundingClientRect()` y restant à 0).
 *
 * Trois niveaux, volontairement :
 *  1. littéral — le wrapper ne porte pas `.fade-in-scale` (la classe fautive nommée), ni un
 *     utilitaire Tailwind de `transform`, ni un `style` inline ;
 *  2. sémantique — la classe d'animation qu'il porte a une règle ET un keyframe SANS `transform`.
 *     C'est le niveau qui mord encore si quelqu'un remplace la classe par une troisième ;
 *  3. non-régression — `.fade-in-scale` et son keyframe restent intacts pour leurs 9 autres
 *     consommateurs (AC-0f).
 */

// `usePrefersReducedMotion` lit `window.matchMedia`, absent du setup jsdom du projet : le hook
// retombe alors sur `false` par DÉFAUT IMPLICITE. On le rend EXPLICITE — sans ce stub, un futur
// setup global qui fournirait un `matchMedia` renvoyant `matches: true` ferait rendre le wrapper
// SANS aucune classe d'animation, et l'assertion « ne porte pas `fade-in-scale` » passerait au vert
// pour la mauvaise raison (vacuité), le garde-fou devenant muet sans que rien ne rougisse.
const matchMediaSpy = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})

beforeAll(() => {
  vi.stubGlobal('matchMedia', matchMediaSpy)
})

afterAll(() => {
  vi.unstubAllGlobals()
})

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
  ]),
  observedCdRefs: new Set(['1', '2']),
  cdRefByNode: new Map(),
}

function renderHost(repr: RepresentationId) {
  const { container } = render(
    <RepresentationHost
      repr={repr}
      source={source}
      activeSelection={null}
      onFilterNode={vi.fn()}
      onNavigateSpecies={vi.fn()}
      onHover={vi.fn()}
    >
      <div data-testid="legacy-tree-slot" />
    </RepresentationHost>
  )
  // Le host rend `<div.h-full>` avec 2 enfants directs : [0] la TABLE (backbone a11y, `.sr-only`
  // hors mode table), [1] le wrapper `key={repr}` de la repr visible (absent en mode table).
  const root = container.firstElementChild as HTMLElement
  return { root, wrapper: root.children[1] as HTMLElement | undefined }
}

/** Les 3 classes d'animation globales de `globals.css` dont le keyframe touche `transform`. */
const TRANSFORM_ANIMATION_CLASSES = ['fade-in-scale', 'fade-in-up', 'slide-in-right']

/**
 * Utilitaires Tailwind qui posent un `transform` (ou l'animent) SANS passer par `globals.css` —
 * donc invisibles au garde-fou sémantique, qui ne sait lire que les classes maison. C'est la voie
 * de régression la plus idiomatique dans ce repo : on la ferme littéralement.
 */
const TRANSFORM_UTILITY_PATTERNS = [
  /^animate-/, // `animate-bounce`, `animate-ping`, `animate-[zoomIn_.3s]`…
  /^(motion-safe:|motion-reduce:)?(scale|rotate|translate|skew)-/,
  /^transition-transform$/,
  /^transform$/,
]

/**
 * Représentations non-table, DÉRIVÉES du catalogue (jamais une liste figée). Le host n'a
 * aujourd'hui aucune branche par repr sur ce wrapper, mais 26-11 en ajoute une 7ᵉ : une liste
 * en dur paraîtrait exhaustive tout en laissant les reprs neuves hors du filet.
 */
const NON_TABLE_REPRS: RepresentationId[] = REPRESENTATION_IDS.filter((id) => id !== 'table')

/** Échappe une classe avant interpolation dans une `RegExp` (`w-1/2`, `h-[calc(…)]`, `md:flex`…). */
function reEscape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
}

describe('RepresentationHost — le wrapper de représentation n’anime jamais `transform` (26-0, AC-0e)', () => {
  it.each(NON_TABLE_REPRS)('repr=%s : le wrapper ne porte aucune classe animant `transform`', (repr) => {
    const { wrapper } = renderHost(repr)
    expect(wrapper).toBeTruthy()
    expect(wrapper!.getAttribute('aria-hidden')).toBe('true') // c'est bien le wrapper de repr
    for (const cls of TRANSFORM_ANIMATION_CLASSES) {
      expect(wrapper!.classList.contains(cls)).toBe(false)
    }
    // Voie Tailwind — hors `globals.css`, donc hors de portée du garde-fou sémantique.
    for (const cls of Array.from(wrapper!.classList)) {
      expect(TRANSFORM_UTILITY_PATTERNS.some((re) => re.test(cls))).toBe(false)
    }
    // Voie `style` inline — ni classe, ni keyframe : le grep CSS est aveugle ici.
    expect(wrapper!.style.transform).toBe('')
  })

  it('repr=icicle : le wrapper porte le crossfade sans transform (`fade-in-opacity`)', () => {
    const { wrapper } = renderHost('icicle')
    expect(wrapper!.classList.contains('fade-in-opacity')).toBe(true)
  })

  it('repr=table : aucun wrapper de repr visible n’est monté (la table EST la page)', () => {
    const { root, wrapper } = renderHost('table')
    expect(wrapper).toBeUndefined()
    expect(root.children).toHaveLength(1)
  })

  it('le keyframe de la classe portée par le wrapper ne contient PAS `transform` (garde-fou sémantique)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/globals.css'), 'utf8')
    const { wrapper } = renderHost('icicle')
    // Classes du wrapper qui déclarent une `animation:` dans globals.css → leurs keyframes.
    const animated = Array.from(wrapper!.classList).filter((c) =>
      new RegExp(`\\.${reEscape(c)}\\s*\\{[^}]*animation:`).test(css)
    )
    // ⚠️ Non-vacuité VOLONTAIRE : sans elle, retirer toute animation du wrapper rendrait la boucle
    // ci-dessous vide et ce test vert pour rien. Elle verrouille donc l'option (ii) de D4 (classe
    // dédiée) contre l'option (i) (retrait pur) — arbitrage assumé : le crossfade §P6 est voulu.
    // Une story qui choisirait (i) doit AMENDER ce test, pas le contourner.
    expect(animated.length).toBeGreaterThan(0)
    for (const cls of animated) {
      const decl = css.match(new RegExp(`\\.${reEscape(cls)}\\s*\\{([^}]*)\\}`))![1]
      // Le `transform` peut être posé dans la règle de classe elle-même, pas seulement dans le
      // keyframe (`.x { animation: …; transform: scale(.98) }`) — les deux voies sont fermées.
      expect(decl).not.toContain('transform')
      const keyframeName = decl.match(/animation:\s*([A-Za-z0-9_-]+)/)![1]
      const keyframe = css.match(new RegExp(`@keyframes\\s+${keyframeName}\\s*\\{([\\s\\S]*?)\\n\\}`))![1]
      expect(keyframe).not.toContain('transform')
    }
  })

  it('`.fade-in-scale` et son keyframe restent INTACTS pour leurs autres consommateurs (AC-0f)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/globals.css'), 'utf8')
    expect(css).toContain('animation: fadeInScale 0.5s cubic-bezier(0.4, 0, 0.2, 1);')
    expect(css).toMatch(/@keyframes fadeInScale\s*\{[\s\S]*?transform: scale\(0\.9\)/)
  })
})

// ─── Story 26-12 (T3 / AC-12a, AC-12b, AC-12k) — le split cadre 1 / cadre 2 ──────────
//
// ⚠️ Le piège que ce bloc garde n'est PAS « le cadre 2 s'affiche-t-il ». C'est le REMONTAGE
// silencieux de la table : un split écrit en ternaire sur deux arbres JSX distincts la ferait
// remonter à chaque bascule de représentation ⇒ perte des nœuds dépliés et du `tabIndex`
// courant. Rien ne rougirait — ni le typage, ni un test de présence, ni un E2E de bascule.
// Seule une assertion d'IDENTITÉ DOM (`toBe`) à travers plusieurs re-renders l'attrape.

function renderHostWithPanel(repr: RepresentationId, detailPanel?: React.ReactNode) {
  const utils = render(
    <RepresentationHost
      repr={repr}
      source={source}
      activeSelection={null}
      onFilterNode={vi.fn()}
      onNavigateSpecies={vi.fn()}
      detailPanel={detailPanel}
    >
      <div data-testid="legacy-tree-slot" />
    </RepresentationHost>
  )
  const root = utils.container.firstElementChild as HTMLElement
  return { ...utils, root, tableWrapper: root.children[0] as HTMLElement }
}

describe('RepresentationHost — cadre 2 : périmètre de rendu (26-12, AC-12a)', () => {
  it('`detailPanel` fourni + repr=table ⇒ le cadre 2 est rendu, une seule fois', () => {
    const { container } = renderHostWithPanel('table', <div data-testid="fiche-inline" />)
    expect(container.querySelectorAll('[data-testid="cadre-taxon-inline"]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-testid="fiche-inline"]')).toHaveLength(1)
  })

  it.each(NON_TABLE_REPRS)(
    '`detailPanel` fourni mais repr=%s ⇒ AUCUN cadre 2 (le vide n’existe qu’en mode Tableau)',
    (repr) => {
      const { container } = renderHostWithPanel(repr, <div data-testid="fiche-inline" />)
      expect(container.querySelectorAll('[data-testid="cadre-taxon-inline"]')).toHaveLength(0)
      // …et le contenu passé n'est pas rendu ailleurs par accident (donc aucun fetch déclenché).
      expect(container.querySelectorAll('[data-testid="fiche-inline"]')).toHaveLength(0)
    }
  )

  it('repr=table SANS `detailPanel` ⇒ aucun cadre 2 (host mobile : la prop n’est pas passée)', () => {
    const { container } = renderHostWithPanel('table')
    expect(container.querySelectorAll('[data-testid="cadre-taxon-inline"]')).toHaveLength(0)
  })

  // ⭐ Correctif de revue — `false` est un `React.ReactNode` PARFAITEMENT valide, et c'est ce que
  // produit l'idiome `detailPanel={cond && <Cadre/>}` (celui-là même qu'`EspecesPageClient`
  // écrit pour la sidebar). Avec la garde `!= null` d'origine, il ouvrait la grille : table
  // rabotée à 340 px et colonne droite VIDE sur ~60 % de la largeur — sans que TypeScript ni
  // aucun test ne bronche, la doc de la prop promettant l'inverse.
  it.each([[false], [null], [undefined], ['']] as const)(
    'repr=table + `detailPanel`=%o ⇒ aucun cadre 2 ET les classes historiques du wrapper',
    (panel) => {
      const { container, tableWrapper } = renderHostWithPanel('table', panel)
      expect(container.querySelectorAll('[data-testid="cadre-taxon-inline"]')).toHaveLength(0)
      expect(tableWrapper.className).toBe('flex-1 min-h-0 flex flex-col')
    }
  )
})

describe('RepresentationHost — cadre 2 : le wrapper de la table (26-12, AC-12k)', () => {
  it('sans `detailPanel`, les classes du wrapper sont IDENTIQUES à l’existant (diff de classe)', () => {
    expect(renderHostWithPanel('table').tableWrapper.className).toBe('flex-1 min-h-0 flex flex-col')
    expect(renderHostWithPanel('icicle').tableWrapper.className).toBe('sr-only')
  })

  it('avec `detailPanel` + repr=table, le wrapper devient une grille à 2 colonnes et 1 rangée', () => {
    const { tableWrapper } = renderHostWithPanel('table', <div />)
    expect(tableWrapper.className).toContain('grid')
    // 340 px (et non les 440 du croquis) : arbitrage de la revue navigateur T7 — mesuré à
    // 1280 px, alors la borne basse du desktop (c'est 1024 px depuis 28-1.4, donc le cas est
    // encore plus serré) : 440 px de table étranglaient le texte du cadre 2 à ~130 px.
    expect(tableWrapper.className).toContain('grid-cols-[minmax(220px,340px)_minmax(0,1fr)]')
    // Rangée EXPLICITE : sans elle, la hauteur du cadre 2 reposerait sur un défaut d'`align-content`.
    expect(tableWrapper.className).toContain('grid-rows-[minmax(0,1fr)]')
  })

  it('avec `detailPanel` mais hors mode Tableau, le wrapper reste `.sr-only` (backbone intact)', () => {
    expect(renderHostWithPanel('sunburst', <div />).tableWrapper.className).toBe('sr-only')
  })

  // ⭐ Correctif de revue — AC-12l exige littéralement que le cadre 2 « expose une région
  // nommée ». Sans rôle, il n'apparaît dans aucun rotor de landmarks : c'est du CONTENU RÉEL
  // (à l'inverse des reprs SVG sous `aria-hidden`), et il n'avait aucun point d'entrée pour une
  // AT. Le `tabIndex` va avec : ce div EST le scroller du cadre 2, et une région défilante doit
  // être atteignable au clavier (WCAG 2.1.1) — sinon ce qui déborde est hors de portée sans souris.
  it('AC-12l — le cadre 2 est une région NOMMÉE, focusable, jamais sous aria-hidden', () => {
    const { container } = renderHostWithPanel('table', <div />)
    const cadre2 = container.querySelector('[data-testid="cadre-taxon-inline"]') as HTMLElement
    expect(cadre2.getAttribute('role')).toBe('region')
    expect(cadre2.getAttribute('aria-label')).toBeTruthy()
    expect(cadre2.getAttribute('tabindex')).toBe('0')
    expect(cadre2.closest('[aria-hidden="true"]')).toBeNull()
  })

  it('le cadre 2 porte le SEUL ascenseur ajouté par le split (le cadre 1 a déjà le sien)', () => {
    const { container, tableWrapper } = renderHostWithPanel('table', <div />)
    const cadre2 = container.querySelector('[data-testid="cadre-taxon-inline"]') as HTMLElement
    expect(cadre2.className).toContain('overflow-y-auto')
    // Le niveau du cadre 1 ne scrolle pas : `TaxoTreeTable` porte son propre `overflowY:auto`.
    const cadre1 = tableWrapper.children[0] as HTMLElement
    expect(cadre1.className).not.toContain('overflow-y-auto')
    // …et il résout bien une hauteur (`TaxoTreeTable` est en `height:100%` inline).
    expect(cadre1.className).toContain('h-full')
    expect(cadre1.className).toContain('flex-1')
  })
})

describe('RepresentationHost — une seule instance d’arbre, jamais remontée (26-12, AC-12b)', () => {
  it.each(REPRESENTATION_IDS)('repr=%s : un SEUL `role="tree"` (backbone INV-C)', (repr) => {
    const { container } = renderHostWithPanel(repr, <div />)
    expect(container.querySelectorAll('[role="tree"]')).toHaveLength(1)
  })

  it('l’élément DOM du `role="tree"` SURVIT aux bascules de représentation (identité, pas présence)', () => {
    const { container, rerender } = render(
      <RepresentationHost
        repr={'tree' as RepresentationId}
        source={source}
        activeSelection={null}
        onFilterNode={vi.fn()}
        onNavigateSpecies={vi.fn()}
        detailPanel={<div data-testid="fiche-inline" />}
      >
        <div data-testid="legacy-tree-slot" />
      </RepresentationHost>
    )
    const treeAvant = container.querySelector('[role="tree"]')
    expect(treeAvant).toBeTruthy()

    const rerenderWith = (repr: RepresentationId) =>
      rerender(
        <RepresentationHost
          repr={repr}
          source={source}
          activeSelection={null}
          onFilterNode={vi.fn()}
          onNavigateSpecies={vi.fn()}
          detailPanel={<div data-testid="fiche-inline" />}
        >
          <div data-testid="legacy-tree-slot" />
        </RepresentationHost>
      )

    // La bascule qui compte : `tree` → `table` OUVRE le split (le wrapper passe de flex à grid),
    // `table` → `sunburst` le REFERME. Si l'instance devait remonter, c'est là.
    rerenderWith('table')
    expect(container.querySelector('[role="tree"]')).toBe(treeAvant)
    rerenderWith('sunburst')
    expect(container.querySelector('[role="tree"]')).toBe(treeAvant)
    rerenderWith('table')
    expect(container.querySelector('[role="tree"]')).toBe(treeAvant)
  })
})

describe('RepresentationHost — le cadre 2 est du contenu RÉEL (26-12, AC-12l)', () => {
  it('n’est jamais sous `aria-hidden` (contrairement au wrapper des reprs SVG visibles)', () => {
    const { container } = renderHostWithPanel(
      'table',
      <button type="button">Voir la fiche complète</button>
    )
    const cadre = container.querySelector('[data-testid="cadre-taxon-inline"]') as HTMLElement
    // Remontée jusqu'à la racine : un `aria-hidden` sur un ANCÊTRE sortirait tout le cadre de
    // l'arbre a11y — et avec lui un focusable, ce qui est la violation WCAG 4.1.2 que le host
    // évite déjà pour la table `.sr-only`.
    for (let el: HTMLElement | null = cadre; el; el = el.parentElement) {
      expect(el.getAttribute('aria-hidden')).toBeNull()
    }
    // Témoin : le cadre porte bien un focusable (sinon l'assertion ci-dessus serait sans enjeu).
    expect(cadre.querySelector('button')).not.toBeNull()
  })
})
