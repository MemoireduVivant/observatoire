// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-2` (AC3, AC4) : la Vue tableau est l'alternative textuelle du
 * graphique ; elle doit être accessible au clavier et au lecteur d'écran (`docs/accessibility.md`).
 *
 * Boîte d'ordinateur : focus sur la table à l'ouverture, Échap ferme et rend le focus au
 * déclencheur, croix nommée, en-têtes triables par bouton avec `aria-sort`. En variante `calque`,
 * le focus et Échap appartiennent à `StatOverlay` : la table ne les double pas.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ChartDataTable from '../ChartDataTable'
import type { ChartTableData } from '@/utils/chartDataExport'

const DATA: ChartTableData = {
  headers: ['Groupe', "Nb d'observations"],
  rows: [['Oiseaux', 30], ['Insectes', 50], ['Mammifères', 10]],
}

/** Un déclencheur focalisé ouvre la table, comme le menu d'actions d'une carte. */
function Harnais({ variante, contexte }: { variante?: 'boite' | 'calque'; contexte?: string }) {
  const [ouverte, setOuverte] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOuverte(true)}>Déclencheur</button>
      {ouverte && (
        <ChartDataTable data={DATA} title="Groupes taxonomiques" onClose={() => setOuverte(false)} variante={variante} contexte={contexte} />
      )}
    </>
  )
}

function ouvrir(variante?: 'boite' | 'calque') {
  render(<Harnais variante={variante} />)
  const declencheur = screen.getByRole('button', { name: 'Déclencheur' })
  declencheur.focus()
  fireEvent.click(declencheur)
  return declencheur
}

describe('ChartDataTable, boîte d’ordinateur : focus et Échap (AC3)', () => {
  it('à l’ouverture, le focus va sur la table, nommée par son titre', () => {
    ouvrir()
    const region = screen.getByRole('region', { name: 'Groupes taxonomiques' })
    expect(region.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(region)
  })

  it('Échap ferme et rend le focus au déclencheur', () => {
    const declencheur = ouvrir()
    fireEvent.keyDown(screen.getByRole('region', { name: 'Groupes taxonomiques' }), { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Groupes taxonomiques' })).toBeNull()
    expect(document.activeElement).toBe(declencheur)
  })

  it('Échap depuis un bouton de tri ferme aussi', () => {
    const declencheur = ouvrir()
    const tri = screen.getByRole('button', { name: /Groupe/ })
    tri.focus()
    fireEvent.keyDown(tri, { key: 'Escape' })
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.activeElement).toBe(declencheur)
  })

  it('sous StrictMode (effet rejoué en dev), Échap rend toujours le focus au déclencheur', () => {
    render(<React.StrictMode><Harnais /></React.StrictMode>)
    const declencheur = screen.getByRole('button', { name: 'Déclencheur' })
    declencheur.focus()
    fireEvent.click(declencheur)
    fireEvent.keyDown(screen.getByRole('region', { name: 'Groupes taxonomiques' }), { key: 'Escape' })
    expect(document.activeElement).toBe(declencheur)
  })

  it('la croix porte « Fermer le tableau » et rend aussi le focus', () => {
    const declencheur = ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le tableau' }))
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.activeElement).toBe(declencheur)
  })
})

describe('ChartDataTable : tri au clavier (AC3)', () => {
  it('chaque en-tête contient un bouton ; aria-sort sur le th, flèches masquées', () => {
    ouvrir()
    const ths = screen.getAllByRole('columnheader')
    expect(ths).toHaveLength(2)
    for (const th of ths) {
      expect(th.querySelector('button')).not.toBeNull()
      expect(th.getAttribute('aria-sort')).toBe('none')
      for (const svg of th.querySelectorAll('svg')) expect(svg.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('le bouton trie : descending puis ascending, les autres colonnes restent à none', () => {
    ouvrir()
    const [thGroupe, thObs] = screen.getAllByRole('columnheader')
    fireEvent.click(thObs.querySelector('button')!)
    expect(thObs.getAttribute('aria-sort')).toBe('descending')
    expect(thGroupe.getAttribute('aria-sort')).toBe('none')
    expect(screen.getAllByRole('row')[1].textContent).toContain('Insectes')

    fireEvent.click(thObs.querySelector('button')!)
    expect(thObs.getAttribute('aria-sort')).toBe('ascending')
    expect(screen.getAllByRole('row')[1].textContent).toContain('Mammifères')
  })
})

describe('ChartDataTable, variante calque : StatOverlay garde le focus et Échap', () => {
  it('ni prise de focus ni Échap ni croix propres à la table', () => {
    const onClose = vi.fn()
    render(<ChartDataTable data={DATA} title="Groupes taxonomiques" onClose={onClose} variante="calque" />)
    expect(screen.queryByRole('region')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fermer le tableau' })).toBeNull()
    fireEvent.keyDown(screen.getByRole('table'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('ChartDataTable : ligne de contexte (AC4, C7)', () => {
  it('le contexte s’affiche au-dessus de la table, dans les deux variantes', () => {
    for (const variante of ['boite', 'calque'] as const) {
      const { unmount } = render(
        <ChartDataTable data={DATA} title="T" onClose={() => {}} variante={variante} contexte="Groupe : Oiseaux" />,
      )
      const ligne = screen.getByText('Groupe : Oiseaux')
      // La ligne précède la table dans l'ordre du document.
      expect(ligne.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      unmount()
    }
  })

  it('sans contexte, aucune ligne', () => {
    const { container } = render(<ChartDataTable data={DATA} title="T" onClose={() => {}} />)
    expect(container.querySelector('[data-contexte-table]')).toBeNull()
  })
})
