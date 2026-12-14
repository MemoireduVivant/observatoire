// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10`, gate visuel du 2026-10-02 : **en mode retirer, la Couronne
 * s'ouvre sur le premier nœud qui se ramifie**, comme après un double clic. Sans cela, l'arbre
 * élagué gardait `Vivant` au centre et empilait Animaux › Cordés › Oiseaux sur une ligne, libellés
 * superposés.
 *
 * Sonde : la `resetKey` du viewport porte le chemin de la racine DESSINÉE (`…:Animalia/Chordata/Aves`
 * ou `…:racine`). Harnais de `RadialTreeRepresentation.cadrageStable.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import RadialTreeRepresentation from '../RadialTreeRepresentation'
import type { FiltrageArbre, HierarchySource, TaxoSpecies } from '../types'

vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#2d5016', '#4a7c59', '#cd853f'] }))
vi.mock('@/hooks/usePrefersReducedMotion', () => ({ usePrefersReducedMotion: () => true }))

const capture = vi.hoisted(() => ({ cles: [] as string[] }))
vi.mock('@/components/dashboards/PanZoomViewport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/dashboards/PanZoomViewport')>()
  return {
    ...actual,
    default: ({ resetKey, children }: { resetKey?: string | number; children: React.ReactNode }) => {
      capture.cles.push(String(resetKey))
      return <div data-testid="viewport">{children}</div>
    },
  }
})

const sp = (classe: string, ordre: string, famille: string, regne = 'Animalia', phylum = 'Chordata'): TaxoSpecies => ({
  regne,
  phylum,
  classe,
  ordre,
  famille,
})
const DATA = new Map<string, TaxoSpecies>([
  ['1', sp('Aves', 'Passeriformes', 'Paridae')],
  ['2', sp('Aves', 'Accipitriformes', 'Accipitridae')],
  ['3', sp('Insecta', 'Diptera', 'Muscidae', 'Animalia', 'Arthropoda')],
  ['4', sp('Magnoliopsida', 'Rosales', 'Rosaceae', 'Plantae', 'Tracheophyta')],
])

function rendre(filtrage?: FiltrageArbre) {
  const source: HierarchySource = {
    speciesData: DATA,
    observedCdRefs: new Set(DATA.keys()),
    cdRefByNode: new Map(),
    ...(filtrage ? { filtrage } : {}),
  }
  render(
    <RadialTreeRepresentation source={source} activeSelection={null} onFilterNode={() => {}} onNavigateSpecies={() => {}} />
  )
  return capture.cles.at(-1) ?? ''
}

beforeEach(() => {
  capture.cles = []
})
afterEach(cleanup)

describe('Couronne : racine implicite du mode retirer', () => {
  it('sans filtre : vue globale (statu quo)', () => {
    expect(rendre()).toMatch(/:racine$/)
  })

  it('⭐ retirer, Oiseaux seuls : la vue s’ouvre sur Aves', () => {
    expect(rendre({ selection: new Set(['1', '2']), mode: 'retirer' })).toMatch(/:Animalia\/Chordata\/Aves$/)
  })

  it('griser : jamais de racine implicite, l’arbre reste entier', () => {
    expect(rendre({ selection: new Set(['1', '2']), mode: 'griser' })).toMatch(/:racine$/)
  })

  it('retirer sur deux règnes : vue globale', () => {
    expect(rendre({ selection: new Set(['1', '4']), mode: 'retirer' })).toMatch(/:racine$/)
  })
})
