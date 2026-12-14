// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-1` : l'Empilement et le Rayonnement ne portent plus
 * d'état de vue LOCAL : la racine arrive de la page (`TreeViewSignalsContext`), et le double clic
 * la demande (`onZoomNode`) au lieu de la poser lui-même.
 *
 * Story `backlog-especes-vue-derivee-du-filtre-2` : la Couronne rejoint le paramétrage. Seule
 * différence assumée (C3) : sa racine de vue est DESSINÉE au centre (point et liens, sans label),
 * là où les deux partitions l'omettent.
 *
 * Paramétré sur les trois représentations : la parité entre elles est un contrat, pas une
 * coïncidence.
 *
 * ⚠️ `@testing-library/user-event` n'est pas installé : `fireEvent.click` émet `detail: 0`. La
 * séquence RÉELLE d'un double clic est donc écrite à la main (`detail` 1 puis 2, puis `dblclick`).
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import IcicleRepresentation from '../IcicleRepresentation'
import SunburstRepresentation from '../SunburstRepresentation'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import { GESTE_DRILL_TOOLTIP } from '../gestureAffordance'
import { AUCUN_SIGNAL_VUE, TreeViewSignalsProvider } from '../TreeViewSignalsContext'
import type { HierarchySource, SupraCoord, TaxoSpecies } from '../types'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', cdRefSp: 3 })],
    ['4', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Fabales', famille: 'Fabaceae', cdRefSp: 4 })],
    // Story `backlog-couronne-labels-1` : sans ces trois espèces, Aves (un seul ordre) et Animalia
    // (un seul phylum) étaient des chaînes d'enfants uniques, que la Couronne replie désormais : les
    // nœuds que ce fichier vise n'y étaient plus dessinés. Le repli lui-même est prouvé par
    // `radialChaines.test.ts` et `RadialTreeChart.repliChaines.test.tsx`.
    ['5', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Accipitriformes', famille: 'Accipitridae', cdRefSp: 5 })],
    ['6', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Accipitriformes', famille: 'Pandionidae', cdRefSp: 6 })],
    ['7', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 7 })],
  ]),
  observedCdRefs: new Set(['1', '2', '3', '4', '5', '6', '7']),
  cdRefByNode: new Map(),
}

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const AVES = c('classe', 'Aves')
const PASSERI = c('ordre', 'Passeriformes')
/** Descendants d'Aves dans la fixture : tout ce que la vue rootée sur Aves a le droit de dessiner. */
const DESCENDANTS_AVES = [
  'ordre:Passeriformes',
  'famille:Turdidae',
  'famille:Corvidae',
  'ordre:Accipitriformes',
  'famille:Accipitridae',
  'famille:Pandionidae',
]

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 })
})
afterAll(() => {
  vi.unstubAllGlobals()
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})
beforeEach(() => vi.clearAllMocks())

const REPRS = [
  { nom: 'Empilement', Composant: IcicleRepresentation, racineDessinee: false },
  { nom: 'Rayonnement', Composant: SunburstRepresentation, racineDessinee: false },
  { nom: 'Couronne', Composant: RadialTreeRepresentation, racineDessinee: true },
] as const

type Composant = (typeof REPRS)[number]['Composant']

function monter(
  Composant: Composant,
  { racineVue = null, activeSelection = null }: { racineVue?: SupraCoord | null; activeSelection?: SupraCoord | null } = {}
) {
  const onFilterNode = vi.fn()
  const onZoomNode = vi.fn()
  const utils = render(
    <TreeViewSignalsProvider signals={{ ...AUCUN_SIGNAL_VUE, racineVue, onZoomNode }}>
      <Composant
        source={source}
        activeSelection={activeSelection}
        onFilterNode={onFilterNode}
        onNavigateSpecies={() => {}}
      />
    </TreeViewSignalsProvider>
  )
  const noeud = (cle: string) => utils.container.querySelector(`[data-node-key="${cle}"]`)!
  return { ...utils, onFilterNode, onZoomNode, noeud }
}

/**
 * Story `backlog-arbre-couleurs-1` (AC9) : l'estompage n'est plus une `fill-opacity` mais une couleur
 * pré-mélangée. Un nœud est estompé quand sa couleur peinte diffère de celle du même montage sans
 * sélection (tout y est peint à opacité 1, donc à la teinte du taxon).
 */
function nombreEstompes(Composant: Composant, racineVue: SupraCoord, activeSelection: SupraCoord): number {
  const peintes = (sel: SupraCoord | null) =>
    new Map(
      [...monter(Composant, { racineVue, activeSelection: sel }).container.querySelectorAll('[data-node-key]')].map(
        (g) => [g.getAttribute('data-node-key')!, g.querySelector('rect, path, circle')?.getAttribute('fill')],
      ),
    )
  const base = peintes(null)
  const sous = peintes(activeSelection)
  expect(sous.size, 'les deux montages dessinent les mêmes nœuds').toBe(base.size)
  expect(sous.size).toBeGreaterThan(0)
  return [...sous].filter(([cle, fill]) => fill !== base.get(cle)).length
}

/** La séquence qu'émet réellement un navigateur sur un double clic. */
function doubleClicReel(el: Element) {
  fireEvent.click(el, { detail: 1 })
  fireEvent.click(el, { detail: 2 })
  fireEvent.doubleClick(el, { detail: 2 })
}

describe.each(REPRS)('$nom : le double clic sélectionne ET explore', ({ Composant }) => {
  it('AC2 : séquence réelle, UNE pose du filtre, jamais de retrait, puis un zoom', () => {
    const { noeud, onFilterNode, onZoomNode } = monter(Composant)
    doubleClicReel(noeud('classe:Aves'))
    expect(onFilterNode.mock.calls).toEqual([[AVES]])
    expect(onZoomNode.mock.calls).toEqual([[AVES]])
  })

  it('AC3 : déjà filtré, le premier clic retire, le double clic repose par le zoom', () => {
    // Le toggle du clic 1 est inchangé (parité table) ; c'est `onZoomNode` qui repose le filtre,
    // côté page (`handleZoomNode`), donc le visiteur finit filtré ET zoomé.
    const { noeud, onFilterNode, onZoomNode } = monter(Composant, { activeSelection: AVES })
    doubleClicReel(noeud('classe:Aves'))
    expect(onFilterNode.mock.calls).toEqual([[null]])
    expect(onZoomNode.mock.calls).toEqual([[AVES]])
  })

  it('revue du 2026-09-29 : zoomé, re-cliquer l’actif REMONTE le filtre sur la racine (dessin immobile)', () => {
    // Vider le filtre ramenait la vue globale entre les deux clics d'un double clic sur l'actif :
    // le `dblclick` tombait alors sur un autre taxon. Le retrait remonte donc à la racine de vue.
    const { noeud, onFilterNode, onZoomNode } = monter(Composant, { racineVue: AVES, activeSelection: PASSERI })
    doubleClicReel(noeud('ordre:Passeriformes'))
    expect(onFilterNode.mock.calls).toEqual([[AVES]])
    expect(onZoomNode.mock.calls).toEqual([[PASSERI]])
  })

  it('AC16 : un clic synthétique (`detail: 0`, clavier ou `fireEvent`) reste un toggle', () => {
    const { noeud, onFilterNode } = monter(Composant)
    fireEvent.click(noeud('classe:Aves'))
    expect(onFilterNode).toHaveBeenCalledWith(AVES)
  })

  it('AC11 / D2 : double clic sur une FAMILLE, le filtre est posé, aucun zoom', () => {
    const { noeud, onFilterNode, onZoomNode } = monter(Composant)
    doubleClicReel(noeud('famille:Turdidae'))
    expect(onFilterNode.mock.calls).toEqual([[c('famille', 'Turdidae')]])
    expect(onZoomNode).not.toHaveBeenCalled()
  })

  it('hors provider, le double clic ne plante pas et ne re-roote rien localement', () => {
    const { container } = render(
      <Composant source={source} activeSelection={null} onFilterNode={() => {}} onNavigateSpecies={() => {}} />
    )
    fireEvent.doubleClick(container.querySelector('[data-node-key="classe:Aves"]')!)
    // Vue globale inchangée : Aves est toujours dessiné (un re-root local l'aurait omis).
    expect(container.querySelector('[data-node-key="classe:Aves"]')).not.toBeNull()
  })
})

describe.each(REPRS)('$nom : la vue lit la racine de la page', ({ Composant, racineDessinee }) => {
  it('racineVue = Aves : ne dessine QUE sa descendance, et aucun fil secondaire (M7)', () => {
    const { container } = monter(Composant, { racineVue: AVES, activeSelection: AVES })
    const cles = [...container.querySelectorAll('[data-node-key]')].map((el) => el.getAttribute('data-node-key'))
    const permis = racineDessinee ? ['classe:Aves', ...DESCENDANTS_AVES] : DESCENDANTS_AVES
    expect(cles.length).toBeGreaterThan(0)
    expect(cles.every((k) => permis.includes(k!))).toBe(true)
    expect(cles).toEqual(expect.arrayContaining(DESCENDANTS_AVES))
    expect(container.querySelector('.repr-breadcrumb')).toBeNull()
  })

  it('racineVue = null : vue globale', () => {
    const { noeud } = monter(Composant)
    expect(noeud('regne:Animalia')).not.toBeNull()
  })

  it('AC12 / D3 : filtre = racine de vue, AUCUN nœud visible estompé', () => {
    expect(nombreEstompes(Composant, AVES, AVES)).toBe(0)
  })

  it('AC4 : filtre sur un DESCENDANT de la racine, la racine ne bouge pas, le reste s’estompe', () => {
    const { noeud } = monter(Composant, { racineVue: AVES, activeSelection: PASSERI })
    // La vue n'a pas bougé : racine toujours omise (partitions), toujours au centre (Couronne).
    if (racineDessinee) expect(noeud('classe:Aves').getAttribute('data-active')).toBeNull()
    else expect(noeud('classe:Aves')).toBeNull()
    expect(noeud('ordre:Passeriformes').getAttribute('data-active')).toBe('true')
    expect(nombreEstompes(Composant, AVES, PASSERI)).toBeGreaterThan(0) // l'estompage normal reste en place hors racine
  })
})

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` : ce qui est propre à la Couronne (C3, AC10,
 * AC12, AC13). Le reste de son comportement est prouvé par le paramétrage ci-dessus.
 */
describe('Couronne : racine au centre et affordance du tooltip', () => {
  const texteDesLabels = (container: HTMLElement) => [...container.querySelectorAll('text')].map((t) => t.textContent)

  it('AC12 / C3 : zoomée, la racine est un point RELIÉ à ses enfants, jamais un libellé RADIAL', () => {
    const { container, noeud } = monter(RadialTreeRepresentation, { racineVue: AVES, activeSelection: AVES })
    expect(noeud('classe:Aves')).not.toBeNull()
    expect(noeud('classe:Aves').querySelector('circle')).not.toBeNull()
    // ⚠️ Retourné par `backlog-couronne-labels-1` (D1-3) : la racine n'est toujours pas un libellé
    // radial (elle n'a pas d'angle), mais elle porte désormais un titre HORIZONTAL, hors du flux des
    // libellés. La raison technique de C3 (pas de placement au rayon 0) tombe avec l'horizontale.
    const radiaux = [...container.querySelectorAll('[data-passe="texte"] > text')].map((t) => t.textContent)
    expect(radiaux.some((t) => /Oiseaux|Aves/.test(t ?? ''))).toBe(false)
    const titre = container.querySelector('[data-passe="texte"] [data-titre-centre]')
    expect([...titre!.querySelectorAll('text')].map((t) => t.textContent)).toEqual(['Oiseaux'])
    expect(texteDesLabels(container).filter((t) => t === 'Oiseaux')).toHaveLength(2) // halo + texte
    // Un lien par enfant monté (2 ordres + 4 familles) : la racine est une extrémité VISIBLE.
    expect(container.querySelectorAll('path[d]').length).toBe(6)
  })

  it('AC10 / D3 : le point central n’est pas marqué actif quand le filtre est la racine', () => {
    const { noeud } = monter(RadialTreeRepresentation, { racineVue: AVES, activeSelection: AVES })
    expect(noeud('classe:Aves').getAttribute('data-active')).toBeNull()
  })

  it('AC9 / D2 : le point central n’est pas forable (son double clic ne demande aucun zoom)', () => {
    const { noeud, onZoomNode } = monter(RadialTreeRepresentation, { racineVue: AVES, activeSelection: AVES })
    fireEvent.doubleClick(noeud('classe:Aves'))
    expect(onZoomNode).not.toHaveBeenCalled()
  })

  it('AC13 : ligne de geste sur un nœud forable, aucune sur une famille', () => {
    const { container, noeud } = monter(RadialTreeRepresentation)
    fireEvent.mouseEnter(noeud('classe:Aves'), { clientX: 10, clientY: 10 })
    expect(container.textContent).toContain(GESTE_DRILL_TOOLTIP)
    fireEvent.mouseLeave(noeud('classe:Aves'))
    fireEvent.mouseEnter(noeud('famille:Turdidae'), { clientX: 10, clientY: 10 })
    expect(container.textContent).not.toContain(GESTE_DRILL_TOOLTIP)
  })
})

/**
 * Gardes statiques : ce que la story DÉPLACE ne doit pas revenir en douce. Un `useState` local
 * rendrait au dessin sa propre vérité, et un import du store dans une représentation détruirait
 * INV-A, qui n'avait jusque-là aucun garde automatisé.
 */
describe('Gardes statiques', () => {
  const DOSSIER = join(process.cwd(), 'src/components/dashboards/representations')
  const lire = (f: string) => readFileSync(join(DOSSIER, f), 'utf8')
  const code = (src: string) =>
    src
      .split('\n')
      .filter((l) => !/^\s*(\/?\*|\/\/|\{\/\*)/.test(l))
      .join('\n')

  it.each(['IcicleRepresentation.tsx', 'SunburstRepresentation.tsx', 'RadialTreeRepresentation.tsx'])(
    '%s : plus de `focusId` local ni de fil d’Ariane secondaire',
    (f) => {
      const src = code(lire(f))
      expect(src).not.toMatch(/\bfocusId\b/)
      expect(src).not.toMatch(/RepresentationBreadcrumb/)
      expect(src).toMatch(/useTreeViewSignals\(\)/)
    }
  )

  it('INV-A : aucune représentation n’importe `useAppStore`', () => {
    const fichiers = readdirSync(DOSSIER).filter((f) => /\.(ts|tsx)$/.test(f))
    expect(fichiers.length).toBeGreaterThan(10) // la garde mesure quelque chose
    const fautifs = fichiers.filter((f) => /useAppStore/.test(code(lire(f))))
    expect(fautifs).toEqual([])
  })

  /**
   * Retourné par `backlog-especes-vue-derivee-du-filtre-2` (T7, AC23) : la story 1 exigeait ici que
   * la Couronne GARDE son fil secondaire jusqu'à cette story. Le fil et l'état de vue dans l'URL
   * disparaissent avec elle, et ne doivent revenir nulle part.
   */
  it('plus aucun `RepresentationBreadcrumb` ni `useOpenPathUrl` dans `src/**` (M7, AC23)', () => {
    const racine = join(process.cwd(), 'src')
    const fautifs: string[] = []
    const parcourir = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const chemin = join(dir, e.name)
        if (e.isDirectory()) parcourir(chemin)
        else if (/\.(ts|tsx)$/.test(e.name) && !chemin.includes('__tests__')) {
          if (/RepresentationBreadcrumb|useOpenPathUrl/.test(code(readFileSync(chemin, 'utf8')))) fautifs.push(chemin)
        }
      }
    }
    parcourir(racine)
    expect(fautifs).toEqual([])
  })
})
