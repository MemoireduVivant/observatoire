// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-2` (AC2, AC3, AC6) : **une taille par rôle sur la Couronne**, à
 * tout zoom, et une course intérieure qui reste dans son anneau.
 *
 * Rôle lu sur la VUE DESSINÉE (D2-1) : `frange` = nœud sans enfant dessiné (`isLeaf`), `interieur` =
 * nœud qui en a au moins un, `titre` = le centre-taxon (story 1). Un `<text>` est rattaché à son
 * nœud par son `translate(x,y)` : les libellés ne portent pas de clé (réservée à la sonde de parité).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import RadialTreeChart, { COURONNE_POLICE_ECRAN, LABEL_RUN } from '../RadialTreeChart'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { LABEL_GAP, type RadialTreeLayoutResult, type RadialTreeNode } from '@/lib/especes/radialTreeLayout'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'
import { CHAR_RATIO } from '@/lib/especes/labelFit'
import { haloStrokeWidth } from '@/lib/especes/segmentPaint'
import { CADRE_COURONNE, GRAND_ARBRE, HERPETO, MARGES_COURONNE, layoutCouronne } from './fixtures/couronneHerpeto'
import { boitesTexteCouronne, textesLibelles } from './fixtures/mesureLabels'

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']
const FIXTURES = [
  ['herpéto', layoutCouronne(HERPETO)],
  ['grand arbre', layoutCouronne(GRAND_ARBRE)],
] as const
const SCALES = [1, 2, 8] as const

function monter(layout: RadialTreeLayoutResult<RadialDatum>, scale: number) {
  return render(
    <PanZoomScaleContext.Provider value={scale}>
      <PanZoomZoomContext.Provider value={scale}>
        <RadialTreeChart
          layout={layout}
          width={CADRE_COURONNE.width}
          height={CADRE_COURONNE.height}
          margin={MARGES_COURONNE}
          activeSelection={null}
          onFilterNode={() => {}}
          reducedMotion
          ramp={RAMP}
        />
      </PanZoomZoomContext.Provider>
    </PanZoomScaleContext.Provider>
  )
}

/** Libellés RADIAUX de la passe texte, chacun rattaché à son nœud par sa position. */
function radiaux(container: HTMLElement, layout: RadialTreeLayoutResult<RadialDatum>) {
  const parPosition = new Map(layout.nodes.map((n) => [`${n.x},${n.y}`, n]))
  const textes = textesLibelles(container).filter((t) => !t.closest('[data-titre-centre]'))
  const boites = boitesTexteCouronne(container)
  const tous = textesLibelles(container)
  return textes.map((t) => {
    const m = /translate\(([^,]+),([^)]+)\)/.exec(t.getAttribute('transform') ?? '')
    const noeud = m ? parPosition.get(`${m[1]},${m[2]}`) : undefined
    return { t, noeud: noeud as RadialTreeNode<RadialDatum>, boite: boites[tous.indexOf(t)] }
  })
}

describe('AC2 : une taille écran par rôle, à tout zoom', () => {
  for (const [nom, layout] of FIXTURES) {
    for (const scale of SCALES) {
      it(`${nom}, scale ${scale} : frange ${COURONNE_POLICE_ECRAN.frange}, intérieur ${COURONNE_POLICE_ECRAN.interieur}`, () => {
        const { container, unmount } = monter(layout, scale)
        const libelles = radiaux(container, layout)
        expect(libelles.length, 'aucun libellé, l’AC serait vacu').toBeGreaterThan(0)
        const roles = new Set<string>()
        for (const { t, noeud } of libelles) {
          expect(noeud, t.textContent!).toBeDefined()
          const role = noeud.isLeaf ? 'frange' : 'interieur'
          roles.add(role)
          const ecran = Number(t.getAttribute('font-size')) * scale
          expect(ecran, `${t.textContent} (${role})`).toBeCloseTo(COURONNE_POLICE_ECRAN[role], 9)
        }
        // Non vacu : les deux rôles sont éprouvés, au moins au zoom où la frange s'écrit.
        if (scale === 8) expect([...roles].sort()).toEqual(['frange', 'interieur'])
        unmount()
      })
    }
  }

  it('le titre central est à la taille de rôle « titre »', () => {
    const [, layout] = FIXTURES[0]
    for (const scale of SCALES) {
      const { container, unmount } = monter(layout, scale)
      const titre = [...container.querySelectorAll('[data-passe="texte"] [data-titre-centre] text')].at(-1)!
      expect(Number(titre.getAttribute('font-size')) * scale).toBeCloseTo(COURONNE_POLICE_ECRAN.titre, 9)
      unmount()
    }
  })

  it('la frange ne descend jamais sous 11 px, l’intérieur et le titre restent au-dessus', () => {
    expect(COURONNE_POLICE_ECRAN.frange).toBeGreaterThanOrEqual(11)
    expect(COURONNE_POLICE_ECRAN.interieur).toBeGreaterThanOrEqual(COURONNE_POLICE_ECRAN.frange)
    expect(COURONNE_POLICE_ECRAN.titre).toBeGreaterThan(COURONNE_POLICE_ECRAN.interieur)
  })
})

describe('AC3 : un libellé intérieur ne traverse jamais l’anneau suivant', () => {
  for (const [nom, layout] of FIXTURES) {
    for (const scale of SCALES) {
      it(`${nom}, scale ${scale}`, () => {
        const { container, unmount } = monter(layout, scale)
        let mesures = 0
        for (const { t, noeud, boite } of radiaux(container, layout)) {
          if (noeud.isLeaf) continue
          mesures += 1
          // Projection RADIALE de la boîte rendue sur l'axe du nœud (0 = 12 h, horaire).
          const ux = Math.sin(noeud.angle)
          const uy = -Math.cos(noeud.angle)
          const portee = Math.max(...boite.map(([x, y]) => x * ux + y * uy))
          const limite = (noeud.depth + 1) * layout.pasAnneau - LABEL_GAP
          expect(portee, `${t.textContent} @ depth ${noeud.depth}`).toBeLessThanOrEqual(limite + 1e-6)
        }
        expect(mesures, 'aucun libellé intérieur, l’AC serait vacu').toBeGreaterThan(0)
        unmount()
      })
    }
  }

  it('la frange garde sa course `LABEL_RUN`', () => {
    const [, layout] = FIXTURES[0]
    const { container, unmount } = monter(layout, 8)
    const frange = radiaux(container, layout).filter((l) => l.noeud.isLeaf)
    expect(frange.length).toBeGreaterThan(0)
    for (const { t } of frange) {
      const font = Number(t.getAttribute('font-size'))
      expect([...t.textContent!].length * CHAR_RATIO * font).toBeLessThanOrEqual(LABEL_RUN + 1e-6)
    }
    unmount()
  })
})

describe('AC6 : le halo suit la taille de rôle', () => {
  it('chaque halo a la largeur `haloStrokeWidth(scale, taille de rôle)`', () => {
    const [, layout] = FIXTURES[0]
    for (const scale of SCALES) {
      const { container, unmount } = monter(layout, scale)
      const halos = [...container.querySelectorAll('[data-passe="halo"] > text')]
      expect(halos.length).toBeGreaterThan(0)
      for (const h of halos) {
        const ecran = Number(h.getAttribute('font-size')) * scale
        const attendu = haloStrokeWidth(scale, ecran)
        expect(Number(h.getAttribute('stroke-width'))).toBeCloseTo(attendu, 9)
        expect([COURONNE_POLICE_ECRAN.frange, COURONNE_POLICE_ECRAN.interieur].some((f) => Math.abs(f - ecran) < 1e-9)).toBe(true)
      }
      unmount()
    }
  })
})
