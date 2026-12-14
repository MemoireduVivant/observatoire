// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-7, **entièrement réécrit par la story 26-9** — `TreemapRepresentation` (wrapper
 * CONTRACT-NATIVE, enregistré id `treemap`, `engine:'d3'` depuis le portage).
 *
 * ⭐ **Ce fichier a changé de NATURE, pas seulement de contenu.** Avant 26-9, il mockait
 * `@nivo/treemap` pour capturer les props passées au moteur et prouver le contrat « aux termes de
 * Nivo », parce que la Mosaïque était la seule repr à géométrie opaque. Le moteur a disparu ⇒ le
 * mock aussi. Mais surtout : **ce que ce fichier prouvait est passé ailleurs, PLUS FORT.**
 *
 *  · clic / toggle / hover / `onNavigateSpecies`-jamais / SVG `aria-hidden` / `data-active` unique
 *    → prouvés par la liste PARAMÉTRIQUE de `representationContract.test.tsx`, où la Mosaïque est
 *    désormais la 4ᵉ inscrite. **Ne PAS les re-tester ici** : deux copies de la même garde
 *    divergent, et celle qui reste verte est celle qu'on ne regarde plus.
 *  · parité de teinte avec la Galaxie → `couleurPariteGalaxieMosaique.test.tsx`, lue au `fill` du
 *    DOM et non sur une prop de moteur.
 *
 * ⇒ **Ne restent ici que les faits PROPRES à la Mosaïque** : l'imbrication (un enfant est
 * géométriquement DANS son parent), le bandeau de tête (sans lui le premier écran est muet), la
 * racine `Vivant` non rendue, le bucket `Inconnu` non cliquable, le catalogue vide, le tooltip, le
 * LOD hors viewport, et la métrique déterministe de non-débordement des labels.
 *
 * jsdom ne fournit ni `clientWidth` ni `ResizeObserver` → stub (comme `IcicleRepresentation.test.tsx`).
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { HierarchySource, TaxoSpecies, SupraCoord } from '../types'
import { CHAR_RATIO, LABEL_PAD } from '@/lib/especes/labelFit'
import { buildTreemap, TREEMAP_HEADER_PX } from '@/lib/especes/treemapLayout'
import { buildTaxoTree } from '@/lib/especes/buildTaxoTree'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

import TreemapRepresentation from '../TreemapRepresentation'
import TreemapChart from '../TreemapChart'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}
const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 3 })],
    ['4', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 4 })],
    // ⚠️ Story `backlog-rangs-taxo-compaction-trou-mobile` : la lignée S'ARRÊTE au règne,
    // elle ne fabrique plus quatre buckets. `Animalia` porte donc 1 espèce en propre.
    ['9', sp({ regne: 'Animalia', cdRefSp: 9 })],
  ]),
  observedCdRefs: new Set(['1', '2', '3', '4', '9']),
  cdRefByNode: new Map(),
}

const ANIMALIA: SupraCoord = { kind: 'supra', rang: 'regne', lbNom: 'Animalia' }

function renderRepr(overrides: Partial<React.ComponentProps<typeof TreemapRepresentation>> = {}) {
  const onFilterNode = vi.fn()
  const onNavigateSpecies = vi.fn()
  const onHover = vi.fn()
  const utils = render(
    <TreemapRepresentation
      source={source}
      activeSelection={null}
      onFilterNode={onFilterNode}
      onNavigateSpecies={onNavigateSpecies}
      onHover={onHover}
      {...overrides}
    />,
  )
  return { ...utils, onFilterNode, onNavigateSpecies, onHover }
}

/**
 * Monte la couche de RENDU seule, **hors `PanZoomViewport`** — le seul moyen d'observer le défaut
 * sûr du LOD (`z === null` ⇒ aucun masquage). Sous le viewport, jsdom mesure (les `clientWidth`
 * stubés) et le zoom relatif vaut 1, donc le LOD est actif : c'est ce qu'exerce le test voisin.
 */
function renderChartSeul() {
  const root = buildTaxoTree(source.speciesData, source.observedCdRefs, source.cdRefByNode)
  const nodes = buildTreemap(root, { width: 900, height: 600, headerPx: TREEMAP_HEADER_PX })
  return render(
    <TreemapChart
      nodes={nodes}
      width={900}
      height={600}
      activeSelection={null}
      onFilterNode={() => {}}
      reducedMotion
      ramp={['#2d5016', '#4a7c59', '#cd853f']}
    />,
  )
}

/** Boîte d'un carreau, lue au DOM par sa clé de contrat (`${rang}:${lbNom}`). */
function boite(container: HTMLElement, key: string) {
  const rect = container.querySelector(`[data-node-key="${key}"] rect`)!
  return {
    x: Number(rect.getAttribute('x')),
    y: Number(rect.getAttribute('y')),
    w: Number(rect.getAttribute('width')),
    h: Number(rect.getAttribute('height')),
  }
}

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
})
afterAll(() => {
  vi.unstubAllGlobals()
  // ⚠️ La branche `else delete` n'est PAS décorative (correctif de revue) : jsdom définit
  // `clientWidth`/`clientHeight` sur `Element.prototype`, pas sur `HTMLElement.prototype` — le
  // `getOwnPropertyDescriptor` ci-dessus rend donc `undefined`, et sans ce `delete` le stub 900×600
  // resterait posé sur le prototype pour TOUS les fichiers suivants du même worker Vitest. C'est le
  // geste qu'`IcicleRepresentation.test.tsx` / `SunburstRepresentation.test.tsx` font déjà.
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})
beforeEach(() => vi.clearAllMocks())

describe('TreemapRepresentation — pavage IMBRIQUÉ (le fait qui la distingue des trois autres)', () => {
  it('chaque enfant est géométriquement CONTENU dans son parent', () => {
    const { container } = renderRepr()
    const animalia = boite(container, 'regne:Animalia')
    const chordata = boite(container, 'phylum:Chordata')
    const aves = boite(container, 'classe:Aves')

    for (const [enfant, parent, nom] of [
      [chordata, animalia, 'Chordata ⊂ Animalia'],
      [aves, chordata, 'Aves ⊂ Chordata'],
    ] as const) {
      expect(enfant.x, nom).toBeGreaterThanOrEqual(parent.x - 0.001)
      expect(enfant.x + enfant.w, nom).toBeLessThanOrEqual(parent.x + parent.w + 0.001)
      expect(enfant.y + enfant.h, nom).toBeLessThanOrEqual(parent.y + parent.h + 0.001)
    }
  })

  it('le BANDEAU de tête est réservé : l’enfant démarre sous le haut du parent', () => {
    // ⭐ **Mutation de contrôle d'AC-9j** : retirer le `paddingTop` de `buildTreemap` fait rougir
    // CETTE assertion (et son homologue pur dans `treemapLayout.test.ts`). Sans bandeau, le label
    // d'un parent serait écrit SOUS ses enfants — et le LOD de 26-8, qui n'autorise au fit que les
    // nœuds de `depth ≤ 3` (les parents), rendrait le premier écran totalement muet.
    const { container } = renderRepr()
    const animalia = boite(container, 'regne:Animalia')
    const chordata = boite(container, 'phylum:Chordata')
    expect(chordata.y).toBeGreaterThanOrEqual(animalia.y + TREEMAP_HEADER_PX - 1)
  })

  it('le label d’un PARENT est écrit dans son bandeau, pas au centre de son carreau', () => {
    const { container } = renderRepr()
    const animalia = boite(container, 'regne:Animalia')
    const text = container.querySelector('[data-node-key="regne:Animalia"] text')
    expect(text, 'le règne doit être nommé au premier écran').not.toBeNull()
    const cy = Number(text!.getAttribute('y'))
    // Dans la bande de tête…
    expect(cy).toBeLessThanOrEqual(animalia.y + TREEMAP_HEADER_PX + 1)
    // …et pas au centre du carreau (qui serait recouvert par les enfants).
    expect(cy).toBeLessThan(animalia.y + animalia.h / 2)
  })
})

describe('TreemapRepresentation — identité et cas dégradés', () => {
  it('la racine « Vivant » n’est PAS rendue (aucun carreau, aucun label)', () => {
    const { container } = renderRepr()
    expect(container.querySelector('[data-node-key$=":Vivant"]')).toBeNull()
    expect(screen.queryByText('Vivant')).not.toBeInTheDocument()
  })

  it('RETOURNÉ — il n’y a plus de carreau « Inconnu » à pav­er ni à cliquer', () => {
    // La garde `isUnknown` de la Mosaïque reste en place (miroir strict de la table) ; elle ne
    // mord simplement plus sur aucun cas produit, puisque le bucket n'est plus émis.
    const { container } = renderRepr()
    expect(container.querySelector('[data-node-key="phylum:Inconnu"]')).toBeNull()
    expect(container.querySelector('[data-node-key$=":Inconnu"]')).toBeNull()
  })

  it('catalogue vide → SVG sans aucun carreau (jamais de crash)', () => {
    const empty: HierarchySource = { speciesData: new Map(), observedCdRefs: new Set(), cdRefByNode: new Map() }
    const { container } = renderRepr({ source: empty })
    expect(container.querySelector('svg')).not.toBeNull()
    expect(container.querySelectorAll('svg rect')).toHaveLength(0)
  })
})

describe('TreemapRepresentation — tooltip (métrique richesse)', () => {
  it('survol → « X espèces observées » (jamais « observations », INV-F/§P7)', () => {
    const { container } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="regne:Animalia"]')!, {
      clientX: 40,
      clientY: 40,
    })
    // 4 espèces sous Animalia (cdRefSp 1, 2, 3, 9) — la métrique est `cd_ref_sp`, pas `nb_obs`.
    expect(screen.getByText(/4 espèces observées/)).toBeInTheDocument()
    expect(screen.queryByText(/observations/)).not.toBeInTheDocument()
  })

  it('⛔ le tooltip ne promet PAS le double-clic : la Mosaïque n’a pas de drill', () => {
    const { container } = renderRepr()
    fireEvent.mouseEnter(container.querySelector('[data-node-key="regne:Animalia"]')!, {
      clientX: 40,
      clientY: 40,
    })
    // Le mensonge que 26-7 a fermé en sens inverse (une promesse sans comportement).
    expect(screen.queryByText(/Double-clic/i)).not.toBeInTheDocument()
  })
})

describe('TreemapRepresentation — labels sous la règle COMMUNE (AC-9e / AC-9f)', () => {
  it('AU FIT, un nœud est nommé SI ET SEULEMENT SI son nom tient — le rang n’entre plus (26-13)', () => {
    // ⭐⭐ **Assertion RETOURNÉE en 26-13.** Elle exigeait auparavant `nommes('ordre:') === 0` — les
    // ordres se taisant au fit par LOD de rang. C'est exactement le défaut rapporté par le porteur :
    // *« Diptères, Hémiptères auraient la place d'apparaître largement plus tôt… il y a la place »*.
    // Un Ordre dispose d'un bandeau de plusieurs centaines de px ; il était masqué par son RANG.
    //
    // ⚠️ **Ce que le test peut prouver ici est borné, et il faut l'écrire.** Sans drill,
    // `depth === level` pour tout nœud de la Mosaïque : cette suite ne peut pas distinguer les deux.
    // Elle asserte donc ce qui est vrai et falsifiable — que des ordres SONT nommés au fit alors
    // qu'aucun ne l'était, et que la hiérarchie de parenté tient (AC-7, prouvée à part sur un arbre
    // réaliste dans `suppressionLodRang2613.test.tsx`).
    const { container } = renderRepr()
    const nommes = (prefixe: string) =>
      [...container.querySelectorAll(`g[data-node-key^="${prefixe}"]`)].filter((g) => g.querySelector('text')).length
    expect(nommes('regne:'), 'les règnes sont nommés').toBeGreaterThan(0)
    expect(nommes('classe:'), 'les classes sont nommées').toBeGreaterThan(0)
    expect(nommes('ordre:'), 'les ordres ne sont plus muets PAR RANG').toBeGreaterThan(0)
  })

  it('hors viewport (aucune mesure de zoom) rien n’est masqué — les familles écrivent', () => {
    // ⚠️ **Ce test survit à 26-13, avec une portée RÉDUITE, et il faut le dire.** Il gardait le
    // défaut `null` du contexte de zoom : posé à `1`, les familles auraient disparu ici, en silence.
    // Ce défaut n'existe plus — plus aucune décision de rendu ne lit `z`. Ce qu'il prouve désormais
    // est plus faible mais toujours utile : monté hors `PanZoomViewport`, le chart écrit quand même,
    // donc aucune régression future ne pourra recoupler l'étiquetage à une mesure de viewport
    // absente.
    const { container } = renderChartSeul()
    const profonds = [...container.querySelectorAll('g[data-node-key^="famille:"]')].filter((g) =>
      g.querySelector('text'),
    )
    expect(profonds.length).toBeGreaterThan(0)
  })

  it('aucun label ne DÉPASSE sa boîte — métrique déterministe `CHAR_RATIO`, jamais `measureText`', () => {
    // ⚠️ Mesurer avec `measureText` testerait jsdom (qui ne mesure rien), pas le helper. La règle
    // est arithmétique : `nbCaractères × fontSize × CHAR_RATIO ≤ axe d'écriture disponible`.
    // ⚠️ `fontSize` est en px ÉCRAN divisé par `scale` ; hors viewport `scale === 1`.
    const { container } = renderRepr()
    const groupes = [...container.querySelectorAll('g[data-node-key]')]
    let mesures = 0
    for (const g of groupes) {
      const text = g.querySelector('text')
      const rect = g.querySelector('rect')
      if (!text || !rect || !text.textContent) continue
      const couche = (text.getAttribute('transform') ?? '').includes('rotate')
      const w = Number(rect.getAttribute('width'))
      const h = Number(rect.getAttribute('height'))
      const parent = !g.getAttribute('data-node-key')!.startsWith('famille:')
      // Axe d'écriture : la largeur à plat, la hauteur couché. Pour un parent à plat, la boîte est
      // le bandeau — même largeur, donc même budget horizontal.
      const axe = couche ? (parent ? Math.min(TREEMAP_HEADER_PX, h) : h) : w
      const largeurEstimee = [...text.textContent].length * Number(text.getAttribute('font-size')) * CHAR_RATIO
      expect(largeurEstimee, `${g.getAttribute('data-node-key')} : « ${text.textContent} »`).toBeLessThanOrEqual(
        axe - LABEL_PAD + 0.001,
      )
      mesures++
    }
    // Garde anti-tautologie : si aucun label n'était rendu, la boucle passerait à vide.
    expect(mesures).toBeGreaterThan(3)
  })

  it('⛔ aucun seuil de label en littéral dans les fichiers de la Mosaïque (preuve par grep)', async () => {
    // Les trois seuils que le moteur Nivo imposait — `labelSkipSize={42}`, `parentLabel: width < 80`
    // et le `18` de 26-3 — disparaissent AVEC lui. Tout ce qui décide « ce texte a-t-il le droit de
    // s'écrire » vit désormais dans `labelFit.ts`, intouché par cette story.
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    for (const f of [
      'src/components/dashboards/representations/TreemapRepresentation.tsx',
      'src/components/dashboards/representations/TreemapChart.tsx',
    ]) {
      const src = readFileSync(join(process.cwd(), f), 'utf8')
      // On lit le CODE seul : les blocs de doc citent nommément les seuils supprimés, et c'est
      // exactement ce qu'on veut qu'ils fassent (dire ce qui a disparu et pourquoi).
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code, `${f} : labelSkipSize`).not.toMatch(/labelSkipSize/)
      expect(code, `${f} : parentLabel`).not.toMatch(/parentLabel/)
      expect(code, `${f} : seuils 42 / 80`).not.toMatch(/\b(42|80)\b/)
    }
  })
})
