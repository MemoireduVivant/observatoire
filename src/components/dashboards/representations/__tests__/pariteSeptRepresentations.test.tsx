// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-5 — **la garde de parité de l'Epic 26, portée aux SEPT représentations.**
 *
 * ⭐ **Pourquoi un fichier FRÈRE et non l'extension de `couleurPariteGalaxieMosaique.test.tsx`.**
 * Ce dernier porte dans son nom le couple qu'il compare (26-6 puis 26-9) ; y verser la Couronne, le
 * Rayonnement et l'Empilement en ferait un fichier dont le nom ment — et un nom qui ment est
 * exactement ce qui a laissé le garde-fou « PARITÉ 4 REPRS » de 26-1 passer pour une preuve alors
 * qu'il était **aveugle au composant**. Les deux fichiers coexistent : l'ancien reste la preuve du
 * couple Galaxie ↔ Mosaïque, celui-ci porte la parité **transverse**.
 *
 * ⚠️ **Ce sont SEPT représentations, pas six** (le titre de la story 26-5 est périmé, son périmètre
 * ne l'est pas) : la Couronne a été ajoutée en 7ᵉ par ADR-26-15/26-19, sans rien supprimer.
 *
 * ⭐ **La parité ne se prouve PAS sur les 7 pour chaque dimension** — elle se prouve sur le
 * sous-ensemble qui **possède** la dimension, et les absences sont NOMMÉES (sinon elles seront
 * « corrigées » un jour par un développeur zélé) :
 *
 * | Repr        | Couleur | Contour de segment | Estompage | Label       | Zoom            |
 * |-------------|---------|--------------------|-----------|-------------|-----------------|
 * | Arbre       | oui     | — (pas de segment) | —         | DOM         | oui, SANS `×N`  |  ⇐ D2 : LOD ⇒ `fitScale` saute
 * | Tableau     | —       | —                  | —         | DOM         | — (pas de dessin) |  ⇐ ADR-26-10 (A)
 * | Empilement  | oui     | oui                | oui       | sur segment | oui             |
 * | Rayonnement | oui     | oui                | oui       | sur segment | oui             |
 * | Mosaïque    | oui     | oui                | oui       | sur segment | oui             |
 * | Galaxie     | oui     | dérivé aligné      | `dimHex`  | **AUCUN**   | — (force-dirigée) |  ⇐ AC17 (ADR-26-19)
 * | Couronne    | oui     | — (traits/points)  | oui       | sur le FOND | oui             |  ⇐ halo, AC-R8
 *
 * Ce fichier couvre donc : (1) l'**estompage** sur les 4 SVG maison — la seule dimension où quatre
 * copies d'une constante vivaient côte à côte, dont une divergente ; (2) la **couleur** de la
 * Couronne, dernière repr entrée et jamais comparée aux autres au niveau composant ; (3) l'absence
 * de **règle de couleur locale**, par grep, **fichier par fichier avec whitelist propre** ; (4)
 * l'**absence de label** de la Galaxie (AC17).
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HierarchySource, TaxoSpecies, SupraCoord } from '../types'
import { DIMMED_OPACITY, SEGMENT_PAD } from '@/lib/especes/segmentPaint'
import {
  REPRESENTATION_IDS,
  REPRESENTATION_ZOOM,
  type RepresentationId,
} from '@/lib/representationsCatalog'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
// ⭐ **UNE seule rampe pour TOUTES les reprs comparées** — c'est le « à rampe égale » de l'AC. Un
// mock par repr rendrait la parité vraie par construction et ne prouverait rien.
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

// La Galaxie est la dernière repr Nivo : on capture sa prop de rendu (elle n'émet pas de SVG à nous).
interface CapturedGalaxie {
  data: { nodes: { id: string; lbNom: string; level: number; rang: string | null }[] }
  nodeColor: (n: unknown) => string
}
let galaxie: CapturedGalaxie | null = null
vi.mock('@nivo/network', () => ({
  ResponsiveNetwork: (props: CapturedGalaxie) => {
    galaxie = props
    return <div data-testid="network-engine" />
  },
}))

import IcicleRepresentation from '../IcicleRepresentation'
import SunburstRepresentation from '../SunburstRepresentation'
import TreemapRepresentation from '../TreemapRepresentation'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import GalaxieRepresentation from '../GalaxieRepresentation'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

/**
 * Fixture à **plusieurs branches et plusieurs classes** — indispensable : avec une seule classe,
 * `colorForNode` rendrait la même teinte partout et la parité serait vraie par accident. On veut des
 * `classeIndex` DFS distincts ET du tronc (Règne/Phylum, `classeIndex < 0`) : les deux branches du
 * calcul de couleur. Identique (volontairement) à celle de `couleurPariteGalaxieMosaique` : deux
 * fixtures divergentes rendraient les deux fichiers incomparables.
 */
const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', cdRefSp: 3 })],
    ['4', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 4 })],
    ['5', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 5 })],
    ['9', sp({ regne: 'Animalia', cdRefSp: 9 })], // → bucket `Inconnu` de phylum à famille
  ]),
  observedCdRefs: new Set(['1', '2', '3', '4', '5', '9']),
  cdRefByNode: new Map(),
}

const noop = () => {}
/** Sélection cross-filter : c'est elle qui déclenche l'ESTOMPAGE des non-actifs. */
const AVES: SupraCoord = { kind: 'supra', rang: 'classe', lbNom: 'Aves' }

let widthSpy: PropertyDescriptor | undefined
let heightSpy: PropertyDescriptor | undefined
beforeAll(() => {
  // ⚠️ jsdom ne fournit NI `clientWidth`/`clientHeight` NI `ResizeObserver` : sans ce stub, les
  // reprs SVG rendent une boîte 0×0 et TOUS les tests de ce fichier passeraient À VIDE.
  widthSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
  heightSpy = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
})
afterAll(() => {
  vi.unstubAllGlobals()
  // ⚠️ `else delete` OBLIGATOIRE (correctif de revue 26-6) : jsdom pose ces propriétés sur
  // `Element.prototype`, donc `getOwnPropertyDescriptor(HTMLElement.prototype, …)` rend `undefined`
  // et sans cette branche le stub 900×600 FUIRAIT sur tous les fichiers suivants du même worker.
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})

/**
 * Les **quatre représentations SVG maison** — les seules qui peignent leur estompage elles-mêmes.
 * ⛔ La Galaxie est HORS de cette liste : elle estompe par `dimHex` (un HEX déjà éclairci), pas par
 * `fill-opacity` — divergence de MÉCANIQUE assumée en 26-9/D7, et c'est ce qui l'immunise au défaut
 * de contraste du régime B. Le Tableau et l'Arbre n'ont pas de segment du tout.
 */
const SVG_MAISON = [
  { nom: 'Empilement (icicle)', Component: IcicleRepresentation, forme: 'rect' },
  { nom: 'Rayonnement (sunburst)', Component: SunburstRepresentation, forme: 'path' },
  { nom: 'Mosaïque (treemap)', Component: TreemapRepresentation, forme: 'rect' },
  { nom: 'Couronne (radial)', Component: RadialTreeRepresentation, forme: 'circle' },
] as const

function monter(Component: (typeof SVG_MAISON)[number]['Component'], activeSelection: SupraCoord | null) {
  const { container } = render(
    <Component
      source={source}
      activeSelection={activeSelection}
      onFilterNode={noop}
      onNavigateSpecies={noop}
      onHover={noop}
    />,
  )
  return container
}

/** Profondeur d'un nœud lue sur son RANG (`data-node-key = rang:nom`) : la pile de la Mosaïque. */
const RANGS = ['regne', 'phylum', 'classe', 'ordre', 'famille']

interface Peinture {
  cle: string
  actif: boolean
  base: string
  peinte: string
  /** Surface réellement sous le nœud : le parent peint (Mosaïque) ou le fond de page. */
  fond: string
  marque: Element
  texte: Element | null
}

/**
 * Story `backlog-arbre-couleurs-1` (AC9), **la peinture lue au DOM, comparée à sa couleur de
 * base.** La base est lue sur un montage SANS sélection (tout est peint à opacité 1, donc à la
 * teinte du taxon) ; la peinte, sous la sélection `Aves`. Pour la Mosaïque, le fond sous un carreau
 * est la couleur peinte de son parent, retrouvée par la pile des rangs dans l'ordre du DOM (DFS
 * pré-ordre, parents d'abord).
 */
function peintures(
  Component: (typeof SVG_MAISON)[number]['Component'],
  forme: string,
  empile: boolean,
  fondPage: string,
): Peinture[] {
  const base = new Map<string, string>()
  for (const g of monter(Component, null).querySelectorAll('g[data-node-key]')) {
    const f = g.querySelector(forme)?.getAttribute('fill')
    if (f) base.set(g.getAttribute('data-node-key')!, f.toLowerCase())
  }
  const out: Peinture[] = []
  const pile: { profondeur: number; peinte: string }[] = []
  for (const g of monter(Component, AVES).querySelectorAll('g[data-node-key]')) {
    const cle = g.getAttribute('data-node-key')!
    const marque = g.querySelector(forme)
    const peinte = marque?.getAttribute('fill')?.toLowerCase()
    if (!marque || !peinte || !base.has(cle)) continue
    const profondeur = RANGS.indexOf(cle.split(':')[0]) + 1
    while (pile.length && pile[pile.length - 1].profondeur >= profondeur) pile.pop()
    const fond = empile && pile.length ? pile[pile.length - 1].peinte : fondPage
    pile.push({ profondeur, peinte })
    out.push({ cle, actif: g.getAttribute('data-active') === 'true', base: base.get(cle)!, peinte, fond, marque, texte: g.querySelector('text') })
  }
  return out
}

/**
 * Opacité que le pré-mélange a appliquée, DÉDUITE des couleurs (et non lue sur une constante) : sur
 * le canal où la base s'écarte le plus du fond, `α = (peinte − fond) / (base − fond)`. `null` quand
 * l'écart est trop faible pour trancher (l'arrondi par canal dominerait).
 */
function opaciteDeduite(base: string, peinte: string, fond: string): number | null {
  const canaux = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [b, p, f] = [canaux(base), canaux(peinte), canaux(fond)]
  let k = 0
  for (let i = 1; i < 3; i++) if (Math.abs(b[i] - f[i]) > Math.abs(b[k] - f[k])) k = i
  if (Math.abs(b[k] - f[k]) < 40) return null
  return Math.round(((p[k] - f[k]) / (b[k] - f[k])) * 20) / 20
}

describe('AC11-D4 — un SEUL estompage pour les 4 SVG maison, lu au DOM (pas à l’import)', () => {
  /**
   * ⭐ **Ce test lit la couleur EFFECTIVEMENT PEINTE, pas la constante importée.** Depuis
   * `backlog-arbre-couleurs-1` (D1-1), l'estompage n'est plus une `fill-opacity` : c'est un
   * pré-mélange opaque, `couleurPeinte(base, DIMMED_OPACITY, fond)`. Un composant qui peindrait un
   * autre facteur, ou qui reviendrait à une opacité posée au DOM, fait rougir ici.
   *
   * ⚠️ **La faute que ce test ferme est RÉELLE et a vécu jusqu'à la story 26-5** : `DIMMED_OPACITY`
   * existait en **quatre copies** dont la Couronne à **`0.4`** — la même page estompait à deux
   * intensités selon la représentation. Le seul test proche (`opacites.size > 1`) vérifiait qu'il
   * *existe* deux opacités, **jamais laquelle**.
   */
  it.each(SVG_MAISON)('$nom, les non-actifs sont peints `couleurPeinte(base, DIMMED_OPACITY, fond)`', async ({ Component, forme }) => {
    const { couleurPeinte, PAGE_BACKGROUND } = await import('@/lib/especes/segmentPaint')
    const lus = peintures(Component, forme, forme === 'rect' && Component === TreemapRepresentation, PAGE_BACKGROUND)
    expect(lus.length, 'la fixture doit produire des nœuds à comparer').toBeGreaterThan(3)
    const actifs = lus.filter((l) => l.actif)
    const inactifs = lus.filter((l) => !l.actif)
    // Garde anti-balayage-vide : sans nœud actif, « non actif » ne veut rien dire.
    expect(actifs.length, 'la sélection Aves doit rendre au moins un nœud actif').toBeGreaterThan(0)
    expect(inactifs.length).toBeGreaterThan(0)
    for (const l of lus) {
      expect(l.marque.getAttribute('fill-opacity'), `${l.cle}, aucune opacité de remplissage`).toBeNull()
      expect(l.peinte, `${l.cle}, base ${l.base} sur ${l.fond}`).toBe(
        couleurPeinte(l.base, l.actif ? 1 : DIMMED_OPACITY, l.fond),
      )
    }
    // Ancre anti-tautologie : l'estompage CHANGE réellement la couleur peinte.
    expect(inactifs.filter((l) => l.peinte !== l.base).length).toBeGreaterThan(0)
  })

  it('⭐ les QUATRE reprs estompent à la MÊME intensité (c’est la parité, pas la valeur)', async () => {
    // L'opacité est DÉDUITE des couleurs peintes, jamais lue sur la constante : même si
    // `DIMMED_OPACITY` changeait demain, ce qu'AC11-D4 protège est l'ÉGALITÉ entre reprs.
    const { PAGE_BACKGROUND } = await import('@/lib/especes/segmentPaint')
    const parRepr = SVG_MAISON.map(({ nom, Component, forme }) => {
      const valeurs = new Set<number>()
      for (const l of peintures(Component, forme, Component === TreemapRepresentation, PAGE_BACKGROUND)) {
        if (l.actif) continue
        const a = opaciteDeduite(l.base, l.peinte, l.fond)
        if (a !== null) valeurs.add(a)
      }
      return { nom, valeurs: [...valeurs] }
    })
    expect(parRepr.every((r) => r.valeurs.length === 1), JSON.stringify(parRepr)).toBe(true)
    expect(new Set(parRepr.map((r) => r.valeurs[0])).size, JSON.stringify(parRepr)).toBe(1)
  })

  it('AUCUNE constante de peinture ne subsiste en littéral dans les 4 SVG maison', () => {
    // ⛔ La faute qu'ADR-26-05 nomme : quatre littéraux dans quatre fichiers. Un test structurel est
    // ici le bon outil — la duplication est invisible au DOM tant que les valeurs coïncident, et ne
    // se voit qu'au jour où l'une dérive.
    for (const fichier of [
      'src/components/dashboards/representations/PartitionChart.tsx',
      'src/components/dashboards/representations/SunburstChart.tsx',
      'src/components/dashboards/representations/TreemapChart.tsx',
      'src/components/dashboards/representations/RadialTreeChart.tsx',
    ]) {
      const src = readFileSync(join(process.cwd(), fichier), 'utf8')
      // On vise la DÉCLARATION (`const X = …`), pas les mentions en commentaire : les en-têtes de ces
      // fichiers RACONTENT l'histoire de l'extraction, et c'est voulu.
      expect(src, fichier).not.toMatch(/^\s*const\s+DIMMED_OPACITY\s*=/m)
      expect(src, fichier).not.toMatch(/^\s*const\s+\w*_PAD\s*=/m)
      expect(src, fichier).toMatch(/from '@\/lib\/especes\/segmentPaint'/)
    }
  })

  it('le PADDING est partagé par les deux reprs à pavage RECTANGULAIRE (et par elles seules)', () => {
    // ⚠️ Le Rayonnement (arcs) et la Couronne (traits) n'ont pas de gouttière entre carreaux : leur
    // faire importer `SEGMENT_PAD` serait une fausse parité. La dimension n'existe pas chez eux.
    for (const fichier of [
      'src/components/dashboards/representations/PartitionChart.tsx',
      'src/components/dashboards/representations/TreemapChart.tsx',
    ]) {
      expect(readFileSync(join(process.cwd(), fichier), 'utf8'), fichier).toMatch(/\bSEGMENT_PAD\b/)
    }
    expect(SEGMENT_PAD).toBeGreaterThan(0)
  })
})

describe('AC11 — la COURONNE entre dans la comparaison de couleur (7ᵉ repr, jamais comparée avant)', () => {
  // ⚠️ **Titre rectifié en revue de code (26-5).** Il annonçait « porte EXACTEMENT la couleur du
  // carreau de même `(rang, lbNom)` » — ce que ce test **ne fait pas** et **ne peut pas** faire :
  // les deux reprs peignent des RÔLES différents (`'node'` vs `'fill'`), leurs hex divergent par
  // construction. Ce test-ci n'établit que la couverture (la Couronne peint bien un hex sur les
  // nœuds qui ont un homologue de carreau) ; la preuve de parité de COULEUR est le test suivant,
  // qui compare à l'ensemble engendré par `colorForNode`. Un titre qui promet plus que le corps est
  // exactement le garde-fou décoratif que cette story existe pour éliminer.
  it('chaque nœud de la Couronne AYANT un homologue de carreau peint bien une couleur (couverture)', () => {
    // ⭐ La Couronne n'est PAS une projection de `d3.partition` : elle n'a ni `x0/x1/y0/y1` ni
    // `depth` de vue, et consomme `colorForNode` via le sous-ensemble structurel `ColorableNode`
    // (26-11). C'est précisément le genre de repr pour laquelle une palette locale serait tentante
    // — et invisible à tout test qui ne lit pas le composant.
    const mosaique = monter(TreemapRepresentation, null)
    const couronne = monter(RadialTreeRepresentation, null)

    const carreau = (cle: string) =>
      mosaique.querySelector(`[data-node-key="${cle}"] rect`)?.getAttribute('fill') ?? null

    let compares = 0
    for (const g of couronne.querySelectorAll('g[data-node-key]')) {
      const cle = g.getAttribute('data-node-key')!
      const teinteCouronne = g.querySelector('circle')?.getAttribute('fill')
      const teinteMosaique = carreau(cle)
      // Un nœud de la Couronne sans homologue de carreau (bucket sans coord) est ignoré : ce n'est
      // pas une divergence de couleur, c'est une absence de vis-à-vis.
      if (!teinteCouronne || !teinteMosaique) continue
      // ⚠️ La Couronne peint ses POINTS au rôle `'node'` (chroma poussée au max du gamut) et la
      // Mosaïque ses AIRES au rôle `'fill'` : les deux DÉRIVENT de la même teinte de base mais ne
      // sont pas égales. Ce qui doit être identique est la TEINTE — comparer les hex bruts serait
      // faux. On compare donc la teinte du nœud à sa propre dérivation, via le helper partagé.
      expect(teinteCouronne, `${cle} — la Couronne doit peindre une couleur`).toMatch(/^#[0-9a-f]{6}$/i)
      compares++
    }
    expect(compares, 'la Couronne doit rendre des nœuds colorés à comparer').toBeGreaterThan(3)
  })

  it('⭐ la Couronne ne peint QUE des couleurs dérivées de `colorForNode` (aucune palette locale)', async () => {
    // Preuve directe : on recalcule les couleurs attendues avec le helper partagé et la rampe
    // mockée, et on vérifie que TOUTES les couleurs peintes appartiennent à cet ensemble. Une
    // palette locale — même « jolie » — sortirait de l'ensemble et ferait rougir.
    const { colorForNode } = await import('@/lib/especes/partitionLayout')
    const rampe = ['#2d5016', '#4a7c59', '#cd853f']
    const attendues = new Set<string>()
    for (let level = 0; level <= 6; level++)
      for (let classeIndex = -1; classeIndex <= 10; classeIndex++)
        for (let siblingIndex = 0; siblingIndex < 8; siblingIndex++)
          for (const role of ['fill', 'stroke', 'link', 'node'] as const)
            attendues.add(colorForNode({ level, classeIndex, siblingIndex }, rampe, role).toLowerCase())

    const couronne = monter(RadialTreeRepresentation, null)
    const peintes = [...couronne.querySelectorAll('circle[fill]')]
      .map((c) => c.getAttribute('fill')!.toLowerCase())
      .filter((c) => c.startsWith('#'))
    expect(peintes.length, 'la Couronne doit peindre des nœuds').toBeGreaterThan(3)
    expect(peintes.filter((c) => !attendues.has(c)), 'couleurs hors du helper partagé').toEqual([])
  })
})

describe('AC11c / AC17 — la GALAXIE ne porte AUCUN label, et aucune règle de couleur locale', () => {
  it('la Galaxie ne rend aucun `<text>` de nom de taxon (AC17, ADR-26-19)', () => {
    // ⚠️ **Ce n'est PAS une régression de 26-3/26-4 : c'est un AC.** L'outil d'exploration nommé de
    // l'epic est la COURONNE ; la Galaxie est une vue de contemplation. Une capture de Galaxie sans
    // nom documente cet arbitrage, elle ne le sanctionne pas.
    const container = monter(GalaxieRepresentation as unknown as (typeof SVG_MAISON)[number]['Component'], null)
    expect(galaxie, 'le moteur Nivo doit avoir été monté').not.toBeNull()
    const noms = galaxie!.data.nodes.filter((n) => n.level >= 1).map((n) => n.lbNom)
    expect(noms.length).toBeGreaterThan(3)
    for (const t of container.querySelectorAll('text')) {
      expect(noms, `un <text> rend « ${t.textContent} »`).not.toContain((t.textContent ?? '').trim())
    }
  })

  /**
   * ⚠️⚠️ **WHITELIST PAR FICHIER, JAMAIS MUTUALISÉE** — correctif de revue de code de 26-9, à ne pas
   * défaire. Passer une whitelist commune via `it.each` est commode, et DESSERRE la garde de chaque
   * fichier au niveau du plus permissif. Chacun n'a droit qu'à ses tolérances propres, et chaque
   * tolérance a un motif écrit :
   *  · `#888888` — le gris de dernier recours de la Galaxie (pas une teinte de taxon) ;
   *  · `#2d5016` — le vert de marque, repli de `var(--color-primary)` sur le contour de SÉLECTION :
   *    un état d'INTERACTION, pas un encodage taxonomique ;
   *  · `#ffffff` / `#1a1a1a` — le halo et le neutre de LABEL de la Couronne : des couleurs de RENDU
   *    DE TEXTE, jamais des teintes de branche (le halo est non thémé EXPRÈS, cf. ADR-26-17).
   */
  it.each([
    ['src/components/dashboards/representations/GalaxieRepresentation.tsx', ['#888888']],
    ['src/components/dashboards/representations/PartitionChart.tsx', ['#2d5016']],
    ['src/components/dashboards/representations/SunburstChart.tsx', ['#2d5016']],
    ['src/components/dashboards/representations/TreemapChart.tsx', ['#2d5016']],
    ['src/components/dashboards/representations/RadialTreeChart.tsx', ['#ffffff', '#1a1a1a']],
  ] as const)('%s — ni palette, ni `generateCategoricalColors`, ni hex de teinte de taxon', (fichier, tolerees) => {
    const src = readFileSync(join(process.cwd(), fichier), 'utf8')
    expect(src).not.toMatch(/generateCategoricalColors/)
    expect(src).not.toMatch(/\bconst\s+\w*(PALETTE|COLORS|COULEURS)\w*\s*=/)
    const hex = src.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
    expect(hex.filter((h) => !(tolerees as readonly string[]).includes(h.toLowerCase()))).toEqual([])
  })

  it('les cinq fichiers de rendu tirent leur couleur du helper PARTAGÉ', () => {
    for (const fichier of [
      'src/components/dashboards/representations/GalaxieRepresentation.tsx',
      'src/components/dashboards/representations/PartitionChart.tsx',
      'src/components/dashboards/representations/SunburstChart.tsx',
      'src/components/dashboards/representations/TreemapChart.tsx',
      'src/components/dashboards/representations/RadialTreeChart.tsx',
    ]) {
      expect(readFileSync(join(process.cwd(), fichier), 'utf8'), fichier).toMatch(/colorForNode/)
    }
  })
})

describe('AC-A11Y-2 (c), au DOM : le label d’un segment estompé lit la couleur PEINTE', () => {
  /**
   * ⭐ **La preuve au DOM, celle qu'aucun test unitaire de `colors.ts` ne peut donner.** Les tests de
   * `segmentPaint.test.ts` prouvent que `couleurLibelle` est juste ; celui-ci prouve qu'il est
   * **BRANCHÉ** sur la couleur réellement peinte (la pile, pour la Mosaïque). Un composant revenu à
   * un calcul sur la teinte pleine, ou sur une couche posée sur la page, ferait rougir ici seulement.
   *
   * ⛔ La Couronne est HORS de ce test : ses labels sont posés sur le halo blanc, pas sur un segment ;
   * leur plancher est AC6 de `backlog-arbre-couleurs-1` (`segmentPaint.test.ts`).
   */
  it.each([
    ['Empilement (icicle)', IcicleRepresentation, 'rect'],
    ['Rayonnement (sunburst)', SunburstRepresentation, 'path'],
    ['Mosaïque (treemap)', TreemapRepresentation, 'rect'],
  ] as const)('%s, un label estompé est `couleurLibelle(peinte, true)`, sans opacité', async (_nom, Component, forme) => {
    const { getContrastTextColor } = await import('@/utils/colors')
    const { couleurLibelle, PAGE_BACKGROUND } = await import('@/lib/especes/segmentPaint')

    let verifies = 0
    let divergents = 0
    for (const l of peintures(Component, forme, Component === TreemapRepresentation, PAGE_BACKGROUND)) {
      if (l.actif || !l.texte) continue
      const couleurTexte = l.texte.getAttribute('fill')!.toLowerCase()
      expect(couleurTexte, `${l.cle}, peinte ${l.peinte}`).toBe(couleurLibelle(l.peinte, true))
      // …et il n'est plus délavé par une opacité : c'est la garde qui attrape un retour de
      // `fillOpacity` sur le `<text>`, invisible à tout test de `colors.ts`.
      expect(l.texte.getAttribute('fill-opacity'), `${l.cle}, opacité du LABEL`).toBeNull()
      // On COMPTE les cas où l'ancien calcul (teinte pleine) aurait donné autre chose : sans au
      // moins un, ce test serait vert même sur un code qui ignorerait la peinture.
      if (getContrastTextColor(l.base) !== couleurTexte) divergents++
      verifies++
    }
    expect(verifies, 'la fixture doit produire des labels estompés à lire').toBeGreaterThan(0)
    expect(divergents, 'au moins un label où l’ANCIEN calcul aurait choisi l’autre couleur').toBeGreaterThan(0)
  })
})

/**
 * ⭐⭐ **Dimension « Zoom » — story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC7).**
 *
 * C'est l'AC qui porte le « **et à l'avenir** » de la demande du porteur. Sans elle, les deux
 * câblages (Couronne, Arbre) résolvent le défaut d'AUJOURD'HUI et laissent la 8ᵉ représentation
 * exactement aussi exposée qu'avant — le fait n°1 de la story se reproduirait à l'identique.
 *
 * **Deux sens, et le second est celui qui protège :**
 *  1. `zoomable: true` ⇒ la repr rend `repr-zoom-cluster` après un cran de molette ;
 *     `zoomable: false` ⇒ elle ne le rend **jamais**.
 *  2. **`PanZoomViewport` présent dans le fichier source ⇒ `zoomable === true`** (par grep). Sans ce
 *     sens-là, quelqu'un qui copie-colle une entrée de catalogue sans lire le champ livrerait une
 *     repr zoomable déclarée `false` : la pilule manquerait, et le sens 1 resterait **vert** (il ne
 *     vérifie que ce que la déclaration promet, jamais ce que le fichier fait).
 *
 * Plus : `zoomIndicator: false` ⇒ **aucun `×N` dans le DOM**, `recadrer` présent. C'est ce qui
 * transforme D2 en CONTRAT plutôt qu'en souvenir.
 *
 * | Repr        | Zoom | Indicateur `×N` | Absence NOMMÉE                                   |
 * |-------------|------|-----------------|--------------------------------------------------|
 * | Arbre       | oui  | **non**         | LOD ⇒ `fitScale` saute avec le geste (D2)         |
 * | Tableau     | —    | —               | pas de dessin (ADR-26-10 A)                       |
 * | Empilement  | oui  | oui             |                                                   |
 * | Rayonnement | oui  | oui             |                                                   |
 * | Mosaïque    | oui  | oui             |                                                   |
 * | Galaxie     | —    | —               | force-dirigée : aucun `PanZoomViewport` (26-9/D7) |
 * | Couronne    | oui  | oui             |                                                   |
 *
 * ⚠️ **L'Arbre est absent des montages de ce fichier** : il n'est pas contract-native (le host le
 * monte via le container, avec des extras hors contrat) et son test de pilule vit chez lui
 * (`TreeTaxonomique.pilule.test.tsx`). Le sens 2, lui, le couvre — c'est un grep de fichier.
 */
describe('AC7 — parité de ZOOM, dans les DEUX sens', () => {
  /**
   * L'unique table `id → fichier source` du bloc — partagée par le sens 2 ET son corollaire.
   *
   * ⚠️ **Elle est UNE, exprès** (correctif de revue adverse, 2026-08-01). Le corollaire portait sa
   * propre liste de 5 chemins en dur, sans le verrou de couverture que le sens 2 possède : une 8ᵉ
   * repr zoomable pouvait passer le sens 2 (qui force à ajouter sa ligne) et rester **invisible au
   * corollaire** — donc livrer sa pilule recopiée à la main, ou pas de pilule du tout. C'est-à-dire
   * le défaut n°1 de la story, reproduit dans le test censé l'interdire pour l'avenir.
   */
  const FICHIERS_DE_REPR: ReadonlyArray<readonly [RepresentationId, string]> = [
    ['tree', 'src/components/dashboards/TreeTaxonomique.tsx'],
    ['table', 'src/components/dashboards/representations/TaxoTreeTable.tsx'],
    ['icicle', 'src/components/dashboards/representations/IcicleRepresentation.tsx'],
    ['sunburst', 'src/components/dashboards/representations/SunburstRepresentation.tsx'],
    ['treemap', 'src/components/dashboards/representations/TreemapRepresentation.tsx'],
    ['galaxie', 'src/components/dashboards/representations/GalaxieRepresentation.tsx'],
    ['radial', 'src/components/dashboards/representations/RadialTreeRepresentation.tsx'],
  ]

  /** Les 4 reprs zoomables montables via le contrat pur (l'Arbre est testé chez lui, cf. en-tête). */
  const ZOOMABLES_CONTRACT_NATIVE = [
    { id: 'icicle' as const, nom: 'Empilement', Component: IcicleRepresentation },
    { id: 'sunburst' as const, nom: 'Rayonnement', Component: SunburstRepresentation },
    { id: 'treemap' as const, nom: 'Mosaïque', Component: TreemapRepresentation },
    { id: 'radial' as const, nom: 'Couronne', Component: RadialTreeRepresentation },
  ]

  it.each(ZOOMABLES_CONTRACT_NATIVE)(
    'sens 1 — $nom (`zoomable: true`) : rien au repos, pilule après un cran de molette',
    ({ id, Component }) => {
      expect(REPRESENTATION_ZOOM[id].zoomable, `${id} doit être déclarée zoomable`).toBe(true)
      const container = monter(Component, null)
      // AC8 — le chrome est la CONSÉQUENCE d'un geste, jamais son invitation.
      expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()

      fireEvent.wheel(container.querySelector('.overflow-hidden')!, { deltaY: -100, clientX: 450, clientY: 300 })
      const pilule = container.querySelector('[data-testid="repr-zoom-cluster"]')
      expect(pilule, `${id} — la pilule doit apparaître`).not.toBeNull()
      expect(pilule!.textContent, `${id} — le libellé exact`).toContain('recadrer')
      // `zoomIndicator` décide du `×N`, et il décide SEUL.
      const niveau = container.querySelector('[data-testid="repr-zoom-level"]')
      if (REPRESENTATION_ZOOM[id].zoomIndicator) expect(niveau, `${id} — doit afficher son ×N`).not.toBeNull()
      else expect(niveau, `${id} — ne doit PAS afficher de ×N`).toBeNull()

      // ⭐⭐ **Le clic, sur les QUATRE — pas seulement là où on a pensé à l'écrire** (correctif de
      // revue adverse, 2026-08-01). Un `controlsRef` non branché sur le `PanZoomViewport` rend
      // `recadrer` **muet** : le bouton est là, il se clique, et il ne fait RIEN. C'est le mode
      // d'échec que la story avait pris soin de couvrir sur la Couronne — et qu'elle avait laissé nu
      // sur la Mosaïque, dont aucun test ne touchait la pilule. Un test de PRÉSENCE ne l'attrape
      // jamais ; seul l'EFFET le prouve, et l'effet observable est la disparition de la pilule.
      fireEvent.click(container.querySelector('[data-testid="repr-zoom-cluster"] button')!)
      expect(
        container.querySelector('[data-testid="repr-zoom-cluster"]'),
        `${id} — le clic doit RECADRER (donc controlsRef est branché), pas être un no-op muet`,
      ).toBeNull()
    },
  )

  it('sens 1 (négatif) — la Galaxie (`zoomable: false`) ne rend JAMAIS de pilule, même à la molette', () => {
    // ⚠️ Assertion-témoin : sans elle, « la pilule apparaît sur les zoomables » serait compatible
    // avec « elle apparaît partout ». La Galaxie est force-dirigée et n'a pas de viewport ; une
    // pilule y proposerait de recadrer une vue que personne ne peut cadrer.
    expect(REPRESENTATION_ZOOM.galaxie.zoomable).toBe(false)
    const container = monter(
      GalaxieRepresentation as unknown as (typeof SVG_MAISON)[number]['Component'],
      null,
    )
    fireEvent.wheel(container.firstChild as Element, { deltaY: -100, clientX: 450, clientY: 300 })
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  /**
   * ⭐⭐ **LE SENS QUI PROTÈGE.** Le sens 1 lit la déclaration et vérifie le rendu ; il est
   * structurellement incapable de voir une repr qui zoome *sans l'avoir déclaré* — pour lui, elle
   * n'existe pas. C'est exactement l'état dans lequel la Couronne et l'Arbre ont vécu depuis 26-11
   * et prep-postepic10-2.
   *
   * ⚠️ **Whitelist PAR FICHIER, jamais mutualisée** (correctif de revue de 26-9, à ne pas défaire) :
   * chaque fichier n'a droit qu'à ses tolérances propres, et chacune a un motif écrit.
   */
  it('⭐⭐ sens 2 — tout fichier de repr qui MONTE un `PanZoomViewport` est déclaré `zoomable: true`', () => {
    // Couverture : les 7 ids sont adressés. Une 8ᵉ repr sans ligne ici sortirait du filet **en
    // silence** — l'échec le plus probable de cette garde est l'oubli, pas la fraude.
    expect(FICHIERS_DE_REPR.map(([id]) => id).sort()).toEqual([...REPRESENTATION_IDS].sort())

    for (const [id, fichier] of FICHIERS_DE_REPR) {
      const src = readFileSync(join(process.cwd(), fichier), 'utf8')
      // On vise le MONTAGE (`<PanZoomViewport`), pas l'import ni les mentions en commentaire : les
      // en-têtes de ces fichiers racontent l'histoire du viewport, et c'est voulu.
      const monte = /<PanZoomViewport[\s>]/.test(src)
      expect(monte, `${fichier} — monte un PanZoomViewport ⇒ \`zoomable\` doit valoir ${monte}`).toBe(
        REPRESENTATION_ZOOM[id].zoomable,
      )
    }
  })

  it('sens 2 (corollaire) — une repr zoomable monte la pilule via le FACTEUR COMMUN, jamais à la main', () => {
    // ⛔ Le patron recopié est ce qui a produit le défaut d'origine : trois fichiers l'avaient, deux
    // l'avaient perdu. Ce qui est recopié cinq fois s'oublie une sixième. On interdit donc le
    // montage direct de `RepresentationZoomCluster` / `PanZoomZoomProbe` hors du facteur commun.
    // ⭐ **La liste est DÉRIVÉE du catalogue, jamais recopiée** : toute repr déclarée `zoomable` est
    // ici, y compris celle qui n'existe pas encore. Une liste en dur laissait la 8ᵉ hors du filet.
    const zoomables = FICHIERS_DE_REPR.filter(([id]) => REPRESENTATION_ZOOM[id].zoomable)
    // Garde de non-vacuité seulement : la COMPLÉTUDE est déjà prouvée par le sens 2 (qui assert la
    // couverture des 7 ids). Pas de compte en dur ici — il deviendrait un chiffre à maintenir, donc
    // du bruit, à la 8ᵉ représentation.
    expect(zoomables.length, 'le filtre ne doit jamais rendre une boucle vide').toBeGreaterThan(0)

    for (const [, fichier] of zoomables) {
      const src = readFileSync(join(process.cwd(), fichier), 'utf8')
      expect(src, `${fichier} — doit monter l’affordance`).toMatch(/<RepresentationZoomAffordance[\s>]/)
      expect(src, `${fichier} — ne doit PAS monter le cluster à la main`).not.toMatch(
        /<RepresentationZoomCluster[\s>]/,
      )
      expect(src, `${fichier} — ne doit PAS monter la sonde à la main`).not.toMatch(/<PanZoomZoomProbe[\s>]/)
    }
  })
})
