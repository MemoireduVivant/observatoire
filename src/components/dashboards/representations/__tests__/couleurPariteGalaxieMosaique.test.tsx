// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-6 (T1 / **AC12**) — **parité de teinte Galaxie ↔ Mosaïque, prouvée AU NIVEAU COMPOSANT.**
 * **Requalifié par la story 26-9** (portage de la Mosaïque sur `d3.treemap` maison).
 *
 * ⭐ **Pourquoi ce fichier existe alors que 26-1 a déjà un garde-fou « PARITÉ 4 REPRS ».** Celui de
 * 26-1 (`src/lib/especes/__tests__/partitionLayout.test.ts`) prouve que le *patron* est neutre : une
 * `Map` keyée `` `${rang}:${name}` `` remplie par `colorForNode` rend la même chose que `colorForNode`
 * appelée directement. C'est vrai — et **aveugle au composant** : il ne lit ni `GalaxieRepresentation`
 * ni `TreemapRepresentation`. Remplacer le `colorOf` de la Galaxie par une palette locale le
 * laisserait **vert**. C'est exactement l'ancre-test tautologique que le registre des invariants
 * décrit : elle rougit si on la casse, elle n'a jamais pu rougir sur la vraie faute.
 *
 * ⚠️⚠️ **CE FICHIER ÉTAIT LE PIÈGE DE LA STORY 26-9.** Il capturait la prop `colors` d'un
 * `ResponsiveTreeMap` mocké — une prop qui **n'existe plus**. Le réflexe (« il testait Nivo, on le
 * supprime ») aurait détruit la **seule preuve au niveau composant** d'AC12. Nouvelle forme, **plus
 * forte** : la Galaxie reste lue par sa prop (elle est encore Nivo), la Mosaïque est lue **au `fill`
 * du DOM**, c'est-à-dire à la couleur RÉELLEMENT PEINTE. Une règle de couleur locale posée dans
 * `TreemapChart` ferait rougir ce test, là où la version « prop » ne voyait qu'un cran d'indirection.
 *
 * ⚠️ **Le 3ᵉ `it` a changé de sens, et le motif est écrit** (26-9 / D7) : les deux reprs
 * n'estompent plus à l'identique. La Mosaïque, portée, est passée à `fillOpacity` (mécanique des
 * trois autres SVG maison) ; la Galaxie reste sur `dimHex` **parce qu'elle est la dernière repr
 * Nivo**. Ce n'est **pas** une régression : ce qu'AC12 protège vraiment — *« le bleu des oiseaux est
 * le même partout »* — est la **couleur de BASE**, et elle reste prouvée, y compris SOUS
 * cross-filter. L'assertion a donc été **requalifiée, pas supprimée**.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest'
import { render } from '@testing-library/react'
import type { HierarchySource, TaxoSpecies, SupraCoord } from '../types'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
// ⭐ **La MÊME rampe pour les deux reprs** — c'est le « à rampe égale » de l'AC. Un mock par repr
// rendrait le test vert par construction et ne prouverait rien.
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => false }))

interface CapturedGalaxie {
  data: { nodes: { id: string; lbNom: string; level: number; rang: string | null }[] }
  nodeColor: (n: unknown) => string
}
let galaxie: CapturedGalaxie | null = null

// Seule la GALAXIE est encore un moteur Nivo : elle reste donc lue par capture de prop. La Mosaïque
// n'a plus de moteur à mocker — elle est du SVG, on la lit au DOM.
vi.mock('@nivo/network', () => ({
  ResponsiveNetwork: (props: CapturedGalaxie) => {
    galaxie = props
    return <div data-testid="network-engine" />
  },
}))

import GalaxieRepresentation from '../GalaxieRepresentation'
import TreemapRepresentation from '../TreemapRepresentation'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}

/**
 * Fixture à **plusieurs branches et plusieurs classes** — indispensable : avec une seule classe,
 * `colorForNode` rendrait la même teinte partout et la parité serait vraie par accident. On veut
 * des classes d'index DFS distincts (donc des échantillons de rampe distincts) ET du tronc
 * (Règne/Phylum, `classeIndex < 0`), pour couvrir les deux branches du calcul.
 */
const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['3', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', cdRefSp: 3 })],
    ['4', sp({ regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Coleoptera', famille: 'Carabidae', cdRefSp: 4 })],
    ['5', sp({ regne: 'Plantae', phylum: 'Tracheophyta', classe: 'Magnoliopsida', ordre: 'Rosales', famille: 'Rosaceae', cdRefSp: 5 })],
    ['9', sp({ regne: 'Animalia', cdRefSp: 9 })], // → bucket `Inconnu` à phylum..famille
  ]),
  observedCdRefs: new Set(['1', '2', '3', '4', '5', '9']),
  cdRefByNode: new Map(),
}

const noop = () => {}

/** Monte les deux reprs et rend un lecteur `(rang, lbNom) → fill` côté Mosaïque, lu **au DOM**. */
function monterLesDeux(activeSelection: SupraCoord | null = null) {
  render(
    <GalaxieRepresentation
      source={source}
      activeSelection={activeSelection}
      onFilterNode={noop}
      onNavigateSpecies={noop}
      onHover={noop}
    />,
  )
  const { container } = render(
    <TreemapRepresentation
      source={source}
      activeSelection={activeSelection}
      onFilterNode={noop}
      onNavigateSpecies={noop}
      onHover={noop}
    />,
  )
  // ⚠️ **`data-node-key` = `${rang}:${lbNom}`** — l'identité DU CONTRAT, la même que la table et
  // que l'Empilement. Elle remplace l'ancien id d'adapter `nom|compteurDFS`, qui était **instable
  // sous changement de profondeur** (le défaut même qui a fait abandonner 26-10 côté Galaxie).
  const fillDe = (rang: string | null, lbNom: string): string | null =>
    container.querySelector(`[data-node-key="${rang}:${lbNom}"] rect`)?.getAttribute('fill') ?? null
  return { fillDe, container }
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
  // ⚠️ `else delete` obligatoire (correctif de revue) : jsdom pose `clientWidth`/`clientHeight` sur
  // `Element.prototype`, donc `getOwnPropertyDescriptor(HTMLElement.prototype, …)` rend `undefined`
  // et sans cette branche le stub 900×600 fuirait sur tous les fichiers suivants du même worker.
  if (widthSpy) Object.defineProperty(HTMLElement.prototype, 'clientWidth', widthSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
  if (heightSpy) Object.defineProperty(HTMLElement.prototype, 'clientHeight', heightSpy)
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
})

beforeEach(() => {
  galaxie = null
})

describe('AC12 — parité de teinte Galaxie ↔ Mosaïque (même `(rang, lbNom)` ⇒ même couleur)', () => {
  it('chaque astre rend EXACTEMENT la couleur PEINTE du carreau de même `(rang, lbNom)`', () => {
    const { fillDe } = monterLesDeux()
    // Le hub `Vivant` (level 0) est HORS `buildPartition`/`buildTreemap` — il n'a pas de carreau
    // homologue. On compare donc les taxa réels (level ≥ 1).
    const astres = galaxie!.data.nodes.filter((n) => n.level >= 1)
    expect(astres.length).toBeGreaterThan(5) // la fixture doit bien produire un graphe non trivial

    let compares = 0
    for (const astre of astres) {
      const teinteMosaique = fillDe(astre.rang, astre.lbNom)
      if (teinteMosaique === null) continue // astre sans carreau homologue (ne devrait pas arriver)
      expect(galaxie!.nodeColor(astre), `${astre.rang}:${astre.lbNom}`).toBe(teinteMosaique)
      compares++
    }
    // Garde : le lecteur DOM doit avoir trouvé les carreaux, sinon la boucle passerait à vide et le
    // test serait vert sans rien comparer.
    expect(compares).toBe(astres.length)
  })

  it('le test MORD : la fixture produit bien plusieurs teintes distinctes (sinon la parité serait triviale)', () => {
    monterLesDeux()
    // Garde anti-tautologie **conservée telle quelle** (26-9) : si toutes les couleurs étaient
    // identiques, l'assertion ci-dessus passerait sur n'importe quelle règle locale qui rendrait,
    // elle aussi, une couleur unique.
    const teintes = new Set(galaxie!.data.nodes.filter((n) => n.level >= 1).map((n) => galaxie!.nodeColor(n)))
    expect(teintes.size).toBeGreaterThan(3)
  })

  it('la COULEUR DE BASE reste identique sous cross-filter — l’ESTOMPAGE, lui, diverge (26-9/D7)', () => {
    // ⚠️ **Requalification assumée, pas suppression.** Cette assertion disait « les deux reprs
    // estompent à l'identique » : ce n'est plus vrai depuis le portage, et c'est VOULU. La Mosaïque
    // estompe par pré-mélange sur la pile de ses parents (`couleurPeinte`, `backlog-arbre-couleurs-1`,
    // avant par `fill-opacity`) ; la Galaxie calcule un HEX éclairci vers le blanc (`dimHex`). Deux
    // MÉCANIQUES, une seule IDENTITÉ : la COULEUR DE BASE, lue avant peinture, sur le montage sans
    // sélection (l'assertion de parité plus haut). C'est elle qu'AC12 protège.
    // Rendu 1 — SANS sélection : on mémorise les fills de référence.
    const repos = monterLesDeux()
    const astres = galaxie!.data.nodes.filter((n) => n.level >= 1 && n.lbNom !== 'Aves')
    expect(astres.length).toBeGreaterThan(3)
    const reference = new Map(astres.map((a) => [`${a.rang}:${a.lbNom}`, repos.fillDe(a.rang, a.lbNom)]))

    // Rendu 2 — `Aves` sélectionné : les non-actifs sont estompés.
    galaxie = null
    const filtre = monterLesDeux({ kind: 'supra', rang: 'classe', lbNom: 'Aves' })
    let dimGalaxie = 0
    let dimMosaique = 0
    for (const astre of astres) {
      const cle = `${astre.rang}:${astre.lbNom}`
      // ① Le `fill` du carreau NON actif est sa couleur PEINTE, opaque : elle a changé.
      if (filtre.fillDe(astre.rang, astre.lbNom) !== reference.get(cle)) dimMosaique++
      // ② La Galaxie, elle, a bien CHANGÉ de couleur (`dimHex`) : la divergence de MÉCANIQUE est
      //    mesurée, pas supposée — c'est ce qui rend la requalification honnête.
      if (galaxie!.nodeColor(astre) !== reference.get(cle)) dimGalaxie++
    }
    expect(dimGalaxie, 'la Galaxie estompe bien par la COULEUR (dimHex)').toBe(astres.length)

    // ③ La Mosaïque estompe elle aussi par la couleur, désormais, et sans aucune opacité au DOM.
    expect(dimMosaique, 'la Mosaïque estompe par la couleur peinte').toBe(astres.length)
    const rects = [...filtre.container.querySelectorAll('g[data-node-key] rect')]
    expect(rects.length).toBeGreaterThan(0)
    expect(rects.filter((r) => r.hasAttribute('fill-opacity'))).toHaveLength(0)
  })
})

describe('AC12 / AC-9d — aucune RÈGLE de couleur locale (preuve par grep)', () => {
  // ⚠️ **Whitelist PAR FICHIER, jamais mutualisée** (correctif de revue de code 26-9). La première
  // écriture passait `['#888888', '#2d5016']` aux trois fichiers via `it.each` : commode, mais elle
  // DESSERRAIT la garde de la Galaxie — un fichier que cette story n'avait pas le droit de toucher
  // et qui n'a besoin que de `#888888`. Le vert de marque n'est légitime que dans `TreemapChart`
  // (repli de `var(--color-primary)` sur le contour de SÉLECTION : un état d'interaction, pas un
  // encodage taxonomique). Élargir une tolérance locale en règle globale est exactement la manière
  // dont un portage « coûte une garde pour un zoom » (D9).
  it.each([
    ['src/components/dashboards/representations/GalaxieRepresentation.tsx', ['#888888']],
    // Story 26-9 — la Mosaïque entre dans ce grep avec sa couche de rendu : c'est LÀ qu'une teinte
    // locale s'écrirait désormais, le wrapper n'ayant plus de `colors`/`colorOf`.
    ['src/components/dashboards/representations/TreemapRepresentation.tsx', []],
    ['src/components/dashboards/representations/TreemapChart.tsx', ['#2d5016']],
  ] as const)('%s — ni palette, ni `generateCategoricalColors`, ni constante hexadécimale de teinte de taxon', async (fichier, tolerees) => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(process.cwd(), fichier), 'utf8')
    // ⚠️ AC12 se lit « aucune RÈGLE de couleur locale », PAS « aucun `Map` » (D1) : le `colorMap` de
    // la Galaxie est un INDEX de lookup `rang:lbNom → couleur`, rendu nécessaire par le fait qu'un
    // `GalaxieNode` n'est pas un `PartitionNode`. La Mosaïque portée n'en a MÊME PLUS besoin : un
    // `TreemapRect` satisfait `ColorableNode`, elle appelle donc `colorForNode` directement.
    expect(src).not.toMatch(/generateCategoricalColors/)
    expect(src).not.toMatch(/\bconst\s+\w*(PALETTE|COLORS|COULEURS)\w*\s*=/)
    // Chaque fichier n'a droit QU'À ses tolérances propres (cf. le bloc ci-dessus) : `#888888` est
    // le gris de dernier recours de la Galaxie (pas une teinte de taxon), `#2d5016` le vert de
    // marque du contour de sélection de `TreemapChart`. Toute autre couleur en dur = règle locale.
    const hex = src.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
    expect(hex.filter((h) => !(tolerees as readonly string[]).includes(h.toLowerCase()))).toEqual([])
  })

  it('la couleur ne peut venir QUE du helper partagé (les trois fichiers l’appellent ou le passent)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const galaxieSrc = readFileSync(
      join(process.cwd(), 'src/components/dashboards/representations/GalaxieRepresentation.tsx'),
      'utf8',
    )
    const chartSrc = readFileSync(
      join(process.cwd(), 'src/components/dashboards/representations/TreemapChart.tsx'),
      'utf8',
    )
    expect(galaxieSrc).toMatch(/colorForNode/)
    expect(chartSrc).toMatch(/colorForNode/)
  })
})
