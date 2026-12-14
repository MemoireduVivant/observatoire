// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-2` (AC6, AC8) : **le rang s'écrit sous le libellé quand la fratrie
 * mélange les rangs**, sur les trois surfaces à libellés, et le clic sur une ancre sans classe émet
 * son vrai rang. Story `backlog-couronne-labels-3` (AC2 à AC4) : la Couronne est la quatrième.
 *
 * Fixture herpéto (mesurée le 2026-10-26) : sous `Chordata`, la classe `Amphibia` et l'ordre
 * `Squamata` sont frères (TaxRef ne donne aucune classe aux reptiles).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import PartitionChart from '../PartitionChart'
import SunburstChart from '../SunburstChart'
import TreemapChart from '../TreemapChart'
import RadialTreeChart from '../RadialTreeChart'
import { PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { RANG_FONT_RATIO } from '@/lib/especes/rangVisible'
import { LABEL_GAP, linkRadialPath, type RadialTreeLayoutResult, type RadialTreeNode } from '@/lib/especes/radialTreeLayout'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'
import { CADRE_COURONNE, GRAND_ARBRE, HERPETO as HERPETO_COURONNE, MARGES_COURONNE, layoutCouronne } from './fixtures/couronneHerpeto'
import { boitesTexteCouronne, seChevauchent, textesLibelles } from './fixtures/mesureLabels'
import { PanZoomScaleContext } from '@/components/dashboards/PanZoomViewport'
import { buildTaxoTree, computeAggregates } from '@/lib/especes/buildTaxoTree'
import { buildPartition } from '@/lib/especes/partitionLayout'
import { buildTreemap } from '@/lib/especes/treemapLayout'
import type { TaxoSpecies } from '../types'

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']

function sp(o: Partial<TaxoSpecies>): TaxoSpecies {
  return { regne: '', phylum: '', classe: '', ordre: '', famille: '', ...o }
}

const HERPETO: Array<[string, TaxoSpecies]> = [
  ['1', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae', cdRefSp: 1 })],
  ['2', sp({ regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae', cdRefSp: 2 })],
  ['3', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae', cdRefSp: 3 })],
  ['4', sp({ regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae', cdRefSp: 4 })],
]

function racine() {
  const root = buildTaxoTree(new Map(HERPETO), new Set(HERPETO.map(([k]) => k)))!
  computeAggregates(root)
  return root
}

/** Le rang écrit dans le nœud `cle` (`${rang}:${nom}`), ou `null`. */
function rangDe(container: HTMLElement, cle: string): string | null {
  const g = container.querySelector(`[data-node-key="${cle}"]`)
  expect(g, cle).not.toBeNull()
  return g!.querySelector('tspan[data-rang]')?.textContent ?? null
}

const COMMUNS = { activeSelection: null, reducedMotion: false, ramp: RAMP }

function rendre(el: React.ReactElement) {
  return render(<PanZoomScaleContext.Provider value={1}>{el}</PanZoomScaleContext.Provider>)
}

describe('AC6 : le rang sous le libellé, seulement dans une fratrie mixte', () => {
  it('buildPartition marque la fratrie mixte, pas les fratries homogènes', () => {
    const nodes = buildPartition(racine())
    const mixte = nodes.filter((n) => n.fratrieMixte).map((n) => n.name).sort()
    expect(mixte).toEqual(['Amphibia', 'Squamata'])
  })

  it('Empilement : « classe » sous Amphibia, « ordre » sous Squamata, rien sous Anura ni Urodela', () => {
    const { container } = rendre(
      <PartitionChart nodes={buildPartition(racine())} width={1200} height={600} onFilterNode={vi.fn()} {...COMMUNS} />,
    )
    expect(rangDe(container, 'classe:Amphibia')).toBe('classe')
    expect(rangDe(container, 'ordre:Squamata')).toBe('ordre')
    expect(rangDe(container, 'ordre:Anura')).toBeNull()
    expect(rangDe(container, 'ordre:Urodela')).toBeNull()
    expect(rangDe(container, 'famille:Lacertidae')).toBeNull()
    // Petites capitales, et la même couleur que le libellé : le `<tspan>` n'a pas de `fill` propre.
    const t = container.querySelector('[data-node-key="ordre:Squamata"] tspan[data-rang]')!
    expect(t.getAttribute('font-variant')).toBe('small-caps')
    expect(t.hasAttribute('fill')).toBe(false)
  })

  it('Rayonnement : même règle', () => {
    const { container } = rendre(
      <SunburstChart nodes={buildPartition(racine())} width={1000} height={1000} onFilterNode={vi.fn()} {...COMMUNS} />,
    )
    expect(rangDe(container, 'classe:Amphibia')).toBe('classe')
    expect(rangDe(container, 'ordre:Squamata')).toBe('ordre')
    expect(rangDe(container, 'ordre:Anura')).toBeNull()
  })

  it('Mosaïque : le rang est sur la même ligne que le nom, dans le bandeau', () => {
    const nodes = buildTreemap(racine(), { width: 1200, height: 800 })
    const { container } = rendre(<TreemapChart nodes={nodes} width={1200} height={800} onFilterNode={vi.fn()} {...COMMUNS} />)
    expect(rangDe(container, 'classe:Amphibia')).toBe('classe')
    expect(rangDe(container, 'ordre:Squamata')).toBe('ordre')
    expect(rangDe(container, 'ordre:Anura')).toBeNull()
    const t = container.querySelector('[data-node-key="ordre:Squamata"] tspan[data-rang]')!
    // En ligne : décalé par `dx`, sans position absolue qui ouvrirait une seconde ligne.
    expect(t.hasAttribute('dx')).toBe(true)
    expect(t.hasAttribute('y')).toBe(false)
  })

  it('jamais le rang en latin ni en anglais', () => {
    const { container } = rendre(
      <PartitionChart nodes={buildPartition(racine())} width={1200} height={600} onFilterNode={vi.fn()} {...COMMUNS} />,
    )
    const textes = [...container.querySelectorAll('tspan[data-rang]')].map((t) => t.textContent)
    expect(textes.length).toBeGreaterThan(0)
    for (const t of textes) expect(['règne', 'embranchement', 'classe', 'ordre', 'famille']).toContain(t)
  })

  it('case trop petite : rang omis, libellé intact', () => {
    const { container } = rendre(
      <PartitionChart nodes={buildPartition(racine())} width={1200} height={90} onFilterNode={vi.fn()} {...COMMUNS} />,
    )
    expect(container.querySelectorAll('tspan[data-rang]')).toHaveLength(0)
  })
})

describe('AC8 : le clic sur l’ancre émet son vrai rang', () => {
  it('Squamata ⇒ { kind: supra, rang: ordre, lbNom: Squamata }', () => {
    const onFilterNode = vi.fn()
    const { container } = rendre(
      <PartitionChart nodes={buildPartition(racine())} width={1200} height={600} onFilterNode={onFilterNode} {...COMMUNS} />,
    )
    fireEvent.click(container.querySelector('[data-node-key="ordre:Squamata"]')!)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'ordre', lbNom: 'Squamata' })
  })
})

describe('backlog-couronne-labels-3 : la Couronne écrit le rang d’une fratrie mixte', () => {
  const HERPETO_LAYOUT = layoutCouronne(HERPETO_COURONNE)
  const GRAND_LAYOUT = layoutCouronne(GRAND_ARBRE)

  function monterCouronne(layout: RadialTreeLayoutResult<RadialDatum>, scale: number) {
    return render(
      <PanZoomScaleContext.Provider value={scale}>
        <PanZoomZoomContext.Provider value={scale}>
          <RadialTreeChart
            layout={layout}
            width={CADRE_COURONNE.width}
            height={CADRE_COURONNE.height}
            margin={MARGES_COURONNE}
            activeSelection={null}
            onFilterNode={vi.fn()}
            reducedMotion
            ramp={RAMP}
          />
        </PanZoomZoomContext.Provider>
      </PanZoomScaleContext.Provider>,
    )
  }

  /** Le `<text>` de la passe texte dont la PREMIÈRE ligne (ou le texte seul) est `nom`. */
  function libelle(container: HTMLElement, nom: string): SVGTextElement | undefined {
    return [...container.querySelectorAll<SVGTextElement>('[data-passe="texte"] > text')].find(
      (t) => (t.querySelector(':scope > tspan')?.textContent ?? t.textContent) === nom,
    )
  }
  const rangSous = (t: Element | undefined) => t?.querySelector('tspan[data-rang]')?.textContent ?? null

  it('AC2 : « classe » sous Amphibiens, « ordre » sous Squamates et Chéloniens, rien sous les ordres d’Amphibiens', () => {
    const { container } = monterCouronne(HERPETO_LAYOUT, 1)
    expect(rangSous(libelle(container, 'Amphibiens'))).toBe('classe')
    expect(rangSous(libelle(container, 'Squamates'))).toBe('ordre')
    expect(rangSous(libelle(container, 'Chéloniens'))).toBe('ordre')
    // Fratrie homogène : Anoures et Urodèles sont deux ordres. Libellés écrits, sans rang.
    expect(libelle(container, 'Anoures')).toBeDefined()
    expect(rangSous(libelle(container, 'Anoures'))).toBeNull()
    expect(rangSous(libelle(container, 'Urodèles'))).toBeNull()
    // Le titre central n'a pas de fratrie.
    expect(container.querySelector('[data-titre-centre] tspan[data-rang]')).toBeNull()
    for (const t of container.querySelectorAll('tspan[data-rang]')) {
      expect(['règne', 'embranchement', 'classe', 'ordre', 'famille']).toContain(t.textContent)
    }
  })

  it('AC2 : petites capitales, 0,7 × la police du libellé, couleur du libellé, dans les deux passes', () => {
    for (const scale of [1, 2, 8]) {
      const { container, unmount } = monterCouronne(HERPETO_LAYOUT, scale)
      const t = libelle(container, 'Amphibiens')!
      const rang = t.querySelector('tspan[data-rang]')!
      expect(rang.getAttribute('font-variant')).toBe('small-caps')
      expect(Number(rang.getAttribute('font-size'))).toBeCloseTo(Number(t.getAttribute('font-size')) * RANG_FONT_RATIO, 9)
      expect(rang.hasAttribute('fill')).toBe(false)
      // Les deux `<tspan>` portent la position : le `<text>` ne garde ni `dx` ni `dy`, qui
      // s'ajouteraient au premier caractère.
      expect(t.hasAttribute('dx')).toBe(false)
      expect(t.hasAttribute('dy')).toBe(false)
      const halos = container.querySelectorAll('[data-passe="halo"] tspan[data-rang]')
      const textes = container.querySelectorAll('[data-passe="texte"] tspan[data-rang]')
      expect(halos.length).toBe(textes.length)
      unmount()
    }
  })

  it('AC2 : le rang suit la rotation du libellé, jamais tête en bas, et le bloc reste centré sur le rayon', () => {
    const { container } = monterCouronne(HERPETO_LAYOUT, 1)
    const avecRang = [...container.querySelectorAll('[data-passe="texte"] > text')].filter((t) => t.querySelector('tspan[data-rang]'))
    expect(avecRang.length).toBeGreaterThanOrEqual(3)
    // Non vacu : l'hémisphère gauche (contre-rotation, ancrage `end`) est éprouvé.
    expect(avecRang.some((t) => t.getAttribute('text-anchor') === 'end')).toBe(true)
    for (const t of avecRang) {
      const [nom, rang] = [...t.querySelectorAll(':scope > tspan')]
      expect(nom.hasAttribute('transform') || rang.hasAttribute('transform')).toBe(false)
      const deg = Number(/rotate\(([-+\d.eE]+)\)/.exec(t.getAttribute('transform')!)![1])
      expect(Math.cos((deg * Math.PI) / 180), t.textContent!).toBeGreaterThan(-1e-9)
      // Le rang est SOUS le nom, dans le repère tourné ; le bloc est centré sur l'axe du nœud.
      const font = Number(t.getAttribute('font-size'))
      const fontRang = Number(rang.getAttribute('font-size'))
      const haut = Number(nom.getAttribute('y')) - font / 2
      const bas = Number(rang.getAttribute('y')) + fontRang / 2
      expect(Number(rang.getAttribute('y'))).toBeGreaterThan(Number(nom.getAttribute('y')))
      expect((haut + bas) / 2).toBeCloseTo(0, 9)
      expect(nom.getAttribute('x')).toBe(rang.getAttribute('x'))
    }
  })

  it('AC3 : la boîte posée par la Couronne est celle du bloc à deux lignes', () => {
    // Deux voisins posés à la main, `angleGap` infini pour que le rang tienne : à leur bord
    // intérieur, ils sont écartés de 15 px, plus qu'une ligne de frange (11 px), moins qu'un bloc
    // (≈ 20 px). Les noms seuls passeraient tous les deux ; avec le rang, l'un est écarté.
    const R = 200
    const delta = 15 / (R + LABEL_GAP)
    const datum = (id: string, name: string, level: number, rang: 'phylum' | 'classe' | 'ordre', extra: Partial<RadialDatum> = {}): RadialDatum => ({
      id, name, level, value: 2, coord: { kind: 'supra', rang, lbNom: name }, isUnknown: false,
      classeIndex: -1, siblingIndex: 0, subtreeSize: 0, hasHiddenChildren: false, ...extra,
    })
    const amphibia = datum('Animalia/Chordata/Amphibia', 'Amphibia', 3, 'classe', { fratrieMixte: true })
    const squamata = datum('Animalia/Chordata/Squamata', 'Squamata', 4, 'ordre', { fratrieMixte: true })
    const centre = datum('Animalia/Chordata', 'Chordata', 2, 'phylum', { children: [amphibia, squamata] })
    const place = (data: RadialDatum, angle: number, radius: number, depth: number): RadialTreeNode<RadialDatum> => ({
      data, angle, radius, x: radius * Math.sin(angle), y: -radius * Math.cos(angle), depth, isLeaf: depth > 0, angleGap: Infinity,
    })
    const c = place(centre, 0, 0, 0)
    const a = place(amphibia, Math.PI / 2 - delta / 2, R, 1)
    const b = place(squamata, Math.PI / 2 + delta / 2, R, 1)
    const layout: RadialTreeLayoutResult<RadialDatum> = {
      nodes: [c, a, b],
      links: [a, b].map((t) => ({ source: c, target: t, path: linkRadialPath(0, 0, t.angle, t.radius) })),
      pasAnneau: R,
    }
    const { container } = monterCouronne(layout, 1)
    const ecrits = [...container.querySelectorAll('[data-passe="texte"] > text')].filter((t) => !t.closest('[data-titre-centre]'))
    expect(ecrits).toHaveLength(1)
    expect(ecrits[0].querySelector('tspan[data-rang]')).not.toBeNull()
  })

  describe('AC3 : aucun bloc rendu n’en touche un autre (SAT)', () => {
    for (const [nom, layout] of [['herpéto', HERPETO_LAYOUT], ['grand arbre', GRAND_LAYOUT]] as const) {
      for (const scale of [1, 2, 8]) {
        it(`${nom}, scale ${scale}`, () => {
          const { container, unmount } = monterCouronne(layout, scale)
          const textes = textesLibelles(container).filter((t) => !t.closest('[data-titre-centre]'))
          const tous = textesLibelles(container)
          const boites = boitesTexteCouronne(container).filter((_, k) => textes.includes(tous[k]))
          const recouvrements: string[] = []
          for (let i = 0; i < boites.length; i++) {
            for (let j = i + 1; j < boites.length; j++) {
              if (seChevauchent(boites[i], boites[j])) recouvrements.push(`${textes[i].textContent} ∩ ${textes[j].textContent}`)
            }
          }
          expect(recouvrements).toEqual([])
          if (nom === 'herpéto') expect(container.querySelectorAll('[data-passe="texte"] tspan[data-rang]').length).toBeGreaterThan(0)
          unmount()
        })
      }
    }
  })
})
