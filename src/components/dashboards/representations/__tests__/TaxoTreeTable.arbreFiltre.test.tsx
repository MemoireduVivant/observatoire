// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (AC1, AC3, AC6) — **le Tableau filtré**. C'est le backbone
 * accessible des sept représentations (INV-C) : l'état éteint y est DIT (`aria-disabled`, nom
 * accessible), pas seulement dessiné.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import TaxoTreeTable from '../TaxoTreeTable'
import { TreeViewSignalsProvider } from '../TreeViewSignalsContext'
import type { FiltrageArbre, HierarchySource, TaxoSpecies } from '../types'

const sp = (regne: string, phylum: string): TaxoSpecies => ({ regne, phylum, classe: null, ordre: null, famille: null })
const DATA = new Map<string, TaxoSpecies>([
  ['1', sp('Animalia', 'Chordata')],
  ['2', sp('Animalia', 'Arthropoda')],
  ['3', sp('Plantae', 'Tracheophyta')],
])

function rendre(filtrage?: FiltrageArbre) {
  const onFilterNode = vi.fn()
  const onZoomNode = vi.fn()
  const source: HierarchySource = {
    speciesData: DATA,
    observedCdRefs: new Set(DATA.keys()),
    cdRefByNode: new Map(),
    ...(filtrage ? { filtrage } : {}),
  }
  render(
    <TreeViewSignalsProvider signals={{ selectedSpecies: null, resetNonce: 0, racineVue: null, onZoomNode }}>
      <TaxoTreeTable source={source} activeSelection={null} onFilterNode={onFilterNode} onNavigateSpecies={vi.fn()} />
    </TreeViewSignalsProvider>
  )
  const ligne = (nom: RegExp) => screen.queryByRole('treeitem', { name: nom })
  return { ligne, onFilterNode, onZoomNode }
}

describe('Tableau : arbre filtré', () => {
  it('sans filtre : aucune ligne désactivée, compte historique', () => {
    const { ligne } = rendre()
    expect(ligne(/^Plantes/)).not.toHaveAttribute('aria-disabled')
    expect(ligne(/^Plantes/)).toHaveAccessibleName(/1 espèce observée$/)
  })

  it('⭐ griser : la ligne hors sélection est aria-disabled et le dit ; clic et Entrée ne font rien', () => {
    const { ligne, onFilterNode, onZoomNode } = rendre({ selection: new Set(['1', '2']), mode: 'griser' })
    const plantes = ligne(/^Plantes/)!
    expect(plantes).toHaveAttribute('aria-disabled', 'true')
    expect(plantes).toHaveAccessibleName(/0 sur 1 espèce, écarté par les filtres$/)
    fireEvent.click(plantes)
    plantes.focus()
    fireEvent.keyDown(plantes, { key: 'Enter' })
    fireEvent.keyDown(plantes, { key: 'Enter', shiftKey: true })
    expect(onFilterNode).not.toHaveBeenCalled()
    expect(onZoomNode).not.toHaveBeenCalled()
  })

  it('griser : une ligne retenue reste active et filtre comme avant', () => {
    const { ligne, onFilterNode } = rendre({ selection: new Set(['1', '2']), mode: 'griser' })
    const animaux = ligne(/^Animaux/)!
    expect(animaux).not.toHaveAttribute('aria-disabled')
    // Tout le règne est retenu : « 2 sur 2 » n'apprendrait rien, la ligne historique reste.
    expect(animaux).toHaveAccessibleName(/2 espèces observées$/)
    fireEvent.click(animaux)
    expect(onFilterNode).toHaveBeenCalledWith({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })

  it('⭐ retirer : la ligne hors sélection n’existe pas', () => {
    const { ligne } = rendre({ selection: new Set(['1', '2']), mode: 'retirer' })
    expect(ligne(/^Plantes/)).toBeNull()
    expect(ligne(/^Animaux/)).not.toBeNull()
  })
})
