// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-8 (AC9) — `GalaxieRepresentation` (wrapper CONTRACT-NATIVE, enregistré id `galaxie`,
 * `engine:'nivo'`). ⚠️ **Conformance DÉDIÉE, hors `SVG_REPRESENTATIONS_UNDER_CONTRACT`** : la liste
 * paramétrique de `representationContract.test.tsx` sonde des `data-node-key`/`data-active` DOM propres
 * aux SVG **hand-rollés** (icicle/sunburst) — `@nivo/network` ne les émet PAS (EXACTEMENT comme le
 * treemap). On mocke donc `@nivo/network` pour CAPTURER les props passées au moteur (patron
 * `TreemapRepresentation.test.tsx`) et prouver le contrat aux termes de Nivo : `onClick`→`onFilterNode`,
 * toggle→`null`, `Inconnu`/`Vivant` non cliquables, `onMouseEnter`→`onHover(supra)`, `onNavigateSpecies`
 * JAMAIS, `activeSelection`→highlight (couleur + taille), tooltip « X espèces observées » FR·Latin,
 * data-adapter câblé (graphe FLAT), catalogue vide → moteur non monté, **`animate=false` sous
 * reduced-motion (AC7 — assertion clé du risque vestibulaire)**.
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { HierarchySource, TaxoSpecies, SupraCoord } from '../types'

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))

// AC7 — le hook reduced-motion est mockable par test (défaut false ; un test le force à true).
const reducedMotion = { current: false }
vi.mock('@/hooks/usePrefersReducedMotion', () => ({
  usePrefersReducedMotion: () => reducedMotion.current,
}))

interface Captured {
  data: { nodes: any[]; links: any[] }
  nodeColor: (n: any) => string
  nodeSize: (n: any) => number
  onClick: (n: any) => void
  onMouseEnter: (n: any) => void
  onMouseLeave: () => void
  nodeTooltip: (arg: { node: any }) => React.ReactNode
  animate: boolean
  /** Story 26-6 (T2) — désormais une FONCTION `lien → rgba(…)` (le voile gris plat a disparu). */
  linkColor: (l: any) => string
  /** Story 26-6 (T2) — sous assertion depuis AC14 : `multiply` dépendait du fond du TENANT. */
  linkBlendMode: string
  linkDistance: number
  repulsivity: number
  iterations: number
  centeringStrength: number
}
let captured: Captured | null = null
vi.mock('@nivo/network', () => ({
  ResponsiveNetwork: (props: Captured) => {
    captured = props
    return <div data-testid="network-engine" />
  },
}))

import GalaxieRepresentation from '../GalaxieRepresentation'

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: null, phylum: null, classe: null, ordre: null, famille: null, ...o }
}
const source: HierarchySource = {
  speciesData: new Map<string, TaxoSpecies>([
    ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae', cdRefSp: 1 })],
    ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Corvidae', cdRefSp: 2 })],
    ['9', sp({ regne: 'Animalia', cdRefSp: 9 })], // → Inconnu à phylum..famille
  ]),
  observedCdRefs: new Set(['1', '2', '9']),
  cdRefByNode: new Map(),
}

const ANIMALIA: SupraCoord = { kind: 'supra', rang: 'regne', lbNom: 'Animalia' }

function renderRepr(overrides: Partial<React.ComponentProps<typeof GalaxieRepresentation>> = {}) {
  const onFilterNode = vi.fn()
  const onNavigateSpecies = vi.fn()
  const onHover = vi.fn()
  const utils = render(
    <GalaxieRepresentation
      source={source}
      activeSelection={null}
      onFilterNode={onFilterNode}
      onNavigateSpecies={onNavigateSpecies}
      onHover={onHover}
      {...overrides}
    />
  )
  return { ...utils, onFilterNode, onNavigateSpecies, onHover }
}

// Nœud Nivo synthétique (ce que le moteur passerait aux callbacks capturés).
const cnode = (data: Record<string, unknown>) => ({ data })

beforeEach(() => {
  captured = null
  reducedMotion.current = false
  vi.clearAllMocks()
})

describe('GalaxieRepresentation — moteur @nivo/network câblé (data-adapter FLAT)', () => {
  it('monte le moteur avec un graphe FLAT { nodes, links } (hub Vivant inclus)', () => {
    renderRepr()
    expect(screen.getByTestId('network-engine')).toBeInTheDocument()
    expect(Array.isArray(captured!.data.nodes)).toBe(true)
    expect(Array.isArray(captured!.data.links)).toBe(true)
    // Le hub Vivant (level 0) est présent + relié aux règnes (aucune arête orpheline).
    expect(captured!.data.nodes.some((n) => n.lbNom === 'Vivant' && n.level === 0)).toBe(true)
    const ids = new Set(captured!.data.nodes.map((n) => n.id))
    expect(captured!.data.links.every((l) => ids.has(l.source) && ids.has(l.target))).toBe(true)
  })

  it('catalogue vide → moteur NON monté (cadre vide, aucun crash Nivo)', () => {
    const empty: HierarchySource = { speciesData: new Map(), observedCdRefs: new Set(), cdRefByNode: new Map() }
    renderRepr({ source: empty })
    expect(screen.queryByTestId('network-engine')).not.toBeInTheDocument()
  })

  // Story repr-polish Commit 8 — param-tuning + liens estompés. On n'assert PAS les positions (force
  // stochastique → revue visuelle, 5 cases en Completion Notes), mais le CÂBLAGE des réglages.
  //
  // ⚠️ **Story 26-6 (T2/AC14) — cette assertion a CHANGÉ DE SENS, elle n'a pas été relâchée.**
  // L'ancienne version plafonnait l'alpha à `0.25` : c'était l'intention « brume, pas barbelés » de
  // repr-polish, et le résultat mesuré était l'inverse du but — `rgba(80,80,80,0.18)` + `multiply`
  // rendait *une bouillie grise* (grief du porteur, ADR-26-19). Le seuil est donc devenu un
  // **INTERVALLE borné des DEUX côtés** : sous `LIEN_ALPHA_MIN` on retombe dans le voile, au-dessus
  // de `LIEN_ALPHA_MAX` les traits redeviennent des barbelés. La valeur retenue (0,55) n'est pas un
  // réglage à l'œil : c'est le `LINK_OPACITY` de la **Couronne** (26-11, ADR-26-17), seule autre
  // repr qui dessine des arêtes — même problème, même réponse.
  const LIEN_ALPHA_MIN = 0.35
  const LIEN_ALPHA_MAX = 0.85
  /** Alpha d'un `rgba(…)` rendu par `linkColor` ; `null` si la forme n'est pas un rgba. */
  const alphaDe = (rgba: string): number | null => {
    const m = /rgba?\([^)]*?,\s*([0-9.]+)\s*\)/.exec(rgba)
    return m ? parseFloat(m[1]) : null
  }
  /** Lien Nivo synthétique — seul `target.data` est lu par `linkColor` (parent → enfant). */
  const clink = (targetData: Record<string, unknown>) => ({
    source: { data: { level: 0, rang: null, lbNom: 'Vivant' } },
    target: { data: targetData },
  })

  it('liens LISIBLES : alpha dans un intervalle borné des DEUX côtés (ni voile, ni barbelés)', () => {
    renderRepr()
    const couleur = captured!.linkColor(clink({ level: 3, rang: 'classe', lbNom: 'Aves' }))
    const alpha = alphaDe(couleur)
    expect(alpha).not.toBeNull()
    expect(alpha!).toBeGreaterThanOrEqual(LIEN_ALPHA_MIN)
    expect(alpha!).toBeLessThanOrEqual(LIEN_ALPHA_MAX)
  })

  it('liens TEINTÉS par la branche : plus une couleur unique pour tout le graphe (fin du voile gris)', () => {
    renderRepr()
    // Chaque arête prend la teinte de SON enfant via `colorForNode(…, 'link')` ⇒ deux arêtes dont
    // les cibles diffèrent ne peuvent pas rendre la même couleur. Un voile plat en rendrait UNE.
    const couleurs = new Set(
      captured!.data.links.map((l) =>
        captured!.linkColor({
          source: { data: captured!.data.nodes.find((n) => n.id === l.source) },
          target: { data: captured!.data.nodes.find((n) => n.id === l.target) },
        }),
      ),
    )
    expect(couleurs.size).toBeGreaterThan(1)
  })

  it('AC14 — linkBlendMode NEUTRE : le rendu ne dépend plus du `background_ramp` du tenant', () => {
    renderRepr()
    // `multiply` MULTIPLIE le lien par le fond : sur un `background_ramp` sombre posé par un tenant,
    // les liens DISPARAISSAIENT — sans erreur, sans test rouge (bug multi-tenant silencieux, D6).
    // Assertion AJOUTÉE par 26-6 : la prop n'était couverte par AUCUN test, elle pouvait régresser
    // en silence.
    expect(captured!.linkBlendMode).toBe('normal')
  })

  it('sélection active → les liens NON actifs s’estompent par l’ALPHA (jamais par un mélange vers le blanc)', () => {
    // ⚠️ Pourquoi l'alpha et pas `dimHex` : mélanger vers le blanc AUGMENTE le contraste sur un fond
    // tenant sombre (limite connue de `dimHex`, consignée par D8 et hors périmètre ici). Baisser
    // l'alpha rapproche le trait du fond QUEL QU'IL SOIT — c'est la même exigence que l'AC14.
    const aves = { level: 3, rang: 'classe', lbNom: 'Aves' }
    renderRepr()
    const repos = alphaDe(captured!.linkColor(clink(aves)))!
    renderRepr({ activeSelection: ANIMALIA })
    const estompe = alphaDe(captured!.linkColor(clink(aves)))!
    expect(estompe).toBeLessThan(repos)
    expect(estompe).toBeGreaterThan(0)
  })

  it('forces recalibrées pour ~40 nœuds : moins de rappel central qu’avant (anti timbre-poste)', () => {
    renderRepr()
    // centeringStrength ABAISSÉ sous l'ancien 0.5 (un rappel fort donnait une pelote centrée).
    expect(captured!.centeringStrength).toBeLessThan(0.5)
    // Bras plus longs / répulsion accrue vs l'ancien (linkDistance 55, repulsivity 12).
    expect(captured!.linkDistance).toBeGreaterThan(55)
    expect(captured!.repulsivity).toBeGreaterThan(12)
    // Itérations suffisantes pour se poser (~1-2 s).
    expect(captured!.iterations).toBeGreaterThanOrEqual(120)
  })

  it('constantes de force LOCALES : la galaxie espèces N’IMPORTE PAS la galaxie territoire (NetworkGalaxie)', () => {
    // Garde-fou story Commit 8 : tuner les forces ne doit toucher QUE cette repr. Un fork/import du
    // composant territoire ré-introduirait un couplage (hypothèse invalidée : forces locales).
    const src = readFileSync(
      join(process.cwd(), 'src/components/dashboards/representations/GalaxieRepresentation.tsx'),
      'utf8',
    )
    // Aucune ligne d'IMPORT ne tire NetworkGalaxie (la mention en commentaire, qui documente le
    // réemploi du MOTEUR @nivo/network, est autorisée — ce n'est pas un couplage de code).
    const importLines = src.split('\n').filter((l) => /^\s*import\b/.test(l))
    expect(importLines.some((l) => /NetworkGalaxie/.test(l))).toBe(false)
    // Les 4 littéraux de force sont bien définis EN LOCAL dans ce fichier.
    expect(src).toMatch(/const GALAXIE_LINK_DISTANCE\s*=/)
    expect(src).toMatch(/const GALAXIE_REPULSIVITY\s*=/)
    expect(src).toMatch(/const GALAXIE_ITERATIONS\s*=/)
    expect(src).toMatch(/const GALAXIE_CENTERING_STRENGTH\s*=/)
  })
})

describe('GalaxieRepresentation — cross-filter (miroir strict table/treemap)', () => {
  it('clic astre supra → onFilterNode(SupraCoord) ; onNavigateSpecies JAMAIS', () => {
    const { onFilterNode, onNavigateSpecies } = renderRepr()
    captured!.onClick(cnode({ level: 1, rang: 'regne', lbNom: 'Animalia', isUnknown: false }))
    expect(onFilterNode).toHaveBeenCalledWith(ANIMALIA)
    expect(onNavigateSpecies).not.toHaveBeenCalled()
  })

  it('toggle : re-cliquer l’astre actif → onFilterNode(null)', () => {
    const { onFilterNode } = renderRepr({ activeSelection: ANIMALIA })
    captured!.onClick(cnode({ level: 1, rang: 'regne', lbNom: 'Animalia', isUnknown: false }))
    expect(onFilterNode).toHaveBeenCalledWith(null)
  })

  it('bucket Inconnu → NON cliquable (miroir strict)', () => {
    const { onFilterNode } = renderRepr()
    captured!.onClick(cnode({ level: 2, rang: 'phylum', lbNom: 'Inconnu', isUnknown: true }))
    expect(onFilterNode).not.toHaveBeenCalled()
  })

  it('hub Vivant (level 0) → NON cliquable', () => {
    const { onFilterNode } = renderRepr()
    captured!.onClick(cnode({ level: 0, rang: null, lbNom: 'Vivant', isUnknown: false }))
    expect(onFilterNode).not.toHaveBeenCalled()
  })

  it('hover astre supra → onHover(SupraCoord) ; sortie → onHover(null)', () => {
    const { onHover } = renderRepr()
    captured!.onMouseEnter(cnode({ level: 1, rang: 'regne', lbNom: 'Animalia', isUnknown: false }))
    expect(onHover).toHaveBeenCalledWith(ANIMALIA)
    captured!.onMouseLeave()
    expect(onHover).toHaveBeenLastCalledWith(null)
  })
})

describe('GalaxieRepresentation — highlight activeSelection (couleur + taille)', () => {
  it('sélection active : l’astre actif garde teinte pleine + rayon agrandi, les autres estompés', () => {
    const activeNode = { level: 1, rang: 'regne', lbNom: 'Animalia', richness: 3 }
    const otherNode = { level: 2, rang: 'phylum', lbNom: 'Chordata', richness: 2 }

    // Rendu 1 — aucune sélection : couleurs pleines + rayon de base.
    renderRepr()
    const colorNoSel = captured!.nodeColor
    const sizeNoSel = captured!.nodeSize
    const activeBase = colorNoSel(activeNode)
    const otherBase = colorNoSel(otherNode)
    const activeSizeBase = sizeNoSel(activeNode)

    // Rendu 2 — Animalia actif.
    renderRepr({ activeSelection: ANIMALIA })
    const colorSel = captured!.nodeColor
    const sizeSel = captured!.nodeSize
    // L'astre ACTIF garde sa teinte pleine ET grandit ; les autres sont estompés.
    expect(colorSel(activeNode)).toBe(activeBase)
    expect(colorSel(otherNode)).not.toBe(otherBase)
    expect(sizeSel(activeNode)).toBeGreaterThan(activeSizeBase)
  })
})

describe('GalaxieRepresentation — tooltip (métrique richesse)', () => {
  it('tooltip = nom FR·Latin + « X espèces observées » (jamais « observations »)', () => {
    renderRepr()
    render(<>{captured!.nodeTooltip({ node: { data: { lbNom: 'Animalia', richness: 3 } } })}</>)
    expect(screen.getByText(/3 espèces observées/)).toBeInTheDocument()
    expect(screen.queryByText(/observations/)).not.toBeInTheDocument()
  })
})

describe('GalaxieRepresentation — AC7 reduced-motion FIGÉE (risque vestibulaire)', () => {
  it('reduced-motion actif → animate=false (layout statique, aucun auto-mouvement)', () => {
    reducedMotion.current = true
    renderRepr()
    expect(captured!.animate).toBe(false)
  })

  it('reduced-motion inactif → animate=true (entrée animée autorisée)', () => {
    reducedMotion.current = false
    renderRepr()
    expect(captured!.animate).toBe(true)
  })
})
