// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T6 / **AC-R8, 4ᵉ clause**) — **le halo de label ne lit PAS `--color-accent`.**
 *
 * ⚠️ **Pourquoi cette clause a un test à elle, dans un fichier DOM, alors que les trois autres
 * volets d'AC-R8 sont prouvés en pur** (`especes/__tests__/colorRoles.test.ts`) : le halo n'est pas
 * une valeur rendue par `colorForNode`, c'est un attribut **écrit dans le JSX**. Aucune fonction
 * pure ne peut témoigner qu'il est resté littéral — seul le DOM le peut.
 *
 * ⚠️⚠️ **Le piège jsdom, et la raison de la 3ᵉ assertion.** jsdom ne résout PAS les `var()` : un
 * halo régressé en `stroke="var(--color-accent)"` rendrait la **même chaîne** sous les 5 accents, et
 * un test d'égalité seul resterait **vert** en laissant passer exactement la faute qu'il prétend
 * attraper. On assère donc aussi que la valeur ne référence **aucune** variable CSS — c'est cette
 * assertion-là qui mord, l'égalité ne fait que la doubler.
 *
 * Motif de fond (ADR-26-17) : `--color-accent` est une entrée **tenant NON CONTRAINTE**
 * (`admin_config['theme'].accent_color`, aucune validation de contraste). Un halo qui en dériverait
 * serait **non testable par principe** — on ne peut pas prouver la lisibilité d'un texte cerné d'une
 * couleur qu'un tenant choisira demain. Le halo est une **fonction** (détacher le texte des liens
 * qui passent dessous), pas une décoration : il reste blanc pur.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeChart from '../RadialTreeChart'
import { radialTreeLayout } from '@/lib/especes/radialTreeLayout'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'

const RAMP = ['#2d5016', '#4a7c23', '#6b9c3a', '#8fbc5a', '#b8d47e', '#cd853f', '#daa520']

/** Cinq accents VOLONTAIREMENT très éloignés (teinte, clarté, saturation) — un halo thémé varierait. */
const ACCENTS = ['#daa520', '#ff0000', '#0000ff', '#000000', '#00ff88']

function datum(o: Partial<RadialDatum> & { id: string; name: string; level: number }): RadialDatum {
  return {
    value: 10,
    coord: o.level === 0 ? null : { kind: 'supra', rang: 'classe', lbNom: o.name },
    isUnknown: false,
    classeIndex: 0,
    siblingIndex: 0,
    subtreeSize: 0,
    hasHiddenChildren: false,
    ...o,
  } as RadialDatum
}

/** Arbre minuscule : 2 règnes × 2 classes ⇒ des labels largement espacés, donc rendus. */
const ARBRE: RadialDatum = datum({
  id: '',
  name: 'Vivant',
  level: 0,
  children: [
    datum({
      id: 'Animalia',
      name: 'Animalia',
      level: 1,
      children: [
        datum({ id: 'Animalia/Aves', name: 'Aves', level: 3, classeIndex: 0 }),
        datum({ id: 'Animalia/Insecta', name: 'Insecta', level: 3, classeIndex: 1 }),
      ],
    }),
    datum({
      id: 'Plantae',
      name: 'Plantae',
      level: 1,
      children: [
        datum({ id: 'Plantae/Bryopsida', name: 'Bryopsida', level: 3, classeIndex: 2 }),
        datum({ id: 'Plantae/Magnoliopsida', name: 'Magnoliopsida', level: 3, classeIndex: 3 }),
      ],
    }),
  ],
})

const MARGIN = { top: 24, right: 90, bottom: 24, left: 90 }

/** Rend la Couronne sous un accent donné et rend les `stroke` (= halo) de tous les labels. */
function halosSousAccent(accent: string): string[] {
  document.documentElement.style.setProperty('--color-accent', accent)
  const { container } = render(
    <RadialTreeChart
      layout={radialTreeLayout<RadialDatum>(ARBRE, 200)}
      width={600}
      height={600}
      margin={MARGIN}
      activeSelection={null}
      onFilterNode={vi.fn()}
      reducedMotion={true}
      ramp={RAMP}
    />
  )
  // La passe de HALOS (D4 de `backlog-halo-labels-zoom-trois-moteurs`) : c'est elle qui peint le
  // blanc ; la passe de textes ne porte qu'un contour transparent de cible.
  const halos = Array.from(container.querySelectorAll('[data-passe="halo"] text')).map((t) => t.getAttribute('stroke') ?? '')
  cleanup()
  return halos
}

afterEach(() => {
  document.documentElement.style.removeProperty('--color-accent')
})

describe('AC-R8 (4) — le halo de label est INDÉPENDANT de `--color-accent`', () => {
  it('la fixture rend bien des labels (sans quoi le test ne prouverait rien)', () => {
    const halos = halosSousAccent(ACCENTS[0])
    expect(halos.length).toBeGreaterThan(0)
  })

  it('⭐ 5 accents très différents ⇒ 5 jeux de halos IDENTIQUES', () => {
    const rendus = ACCENTS.map(halosSousAccent)
    for (const rendu of rendus) expect(rendu).toEqual(rendus[0])
  })

  it('⭐⭐ le halo ne référence AUCUNE variable CSS — l’assertion qui mord vraiment sous jsdom', () => {
    // Sans elle, un `stroke="var(--color-accent)"` passerait le test d'égalité ci-dessus : jsdom
    // rend la chaîne telle quelle, donc « identique » sous les 5 accents. C'est le halo THÉMÉ qui
    // resterait vert.
    for (const halo of halosSousAccent(ACCENTS[1])) {
      expect(halo).not.toContain('var(')
      expect(halo.toLowerCase()).toBe('#ffffff')
    }
  })
})
