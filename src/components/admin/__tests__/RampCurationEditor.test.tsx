// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `RampCurationEditor` (story `backlog-rampes-librairie-et-selecteur`, T5 / ADR-04).
 *
 * ⚠️ Ce que ce fichier protège tient en une phrase : **avertissement SANS blocage**
 * (arbitrage PO du 2026-07-29). Un futur « durcissement » bien intentionné — désactiver la
 * case d'une rampe déconseillée, « réparer » une curation vide — renverserait la décision
 * sans qu'aucun autre test ne bronche. Les deux tests négatifs ci-dessous sont là pour ça.
 */
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import RampCurationEditor from '../RampCurationEditor'
import { DEFAULT_VISITOR_RAMP_IDS, RAMP_LIBRARY } from '@/lib/choropleth/rampLibrary'

const cases = () => screen.getAllByRole('checkbox')

describe('RampCurationEditor — trois états, pas deux', () => {
  it('`null` (aucune curation) : pas de liste, juste le nombre de palettes par défaut', () => {
    render(<RampCurationEditor value={null} onChange={() => {}} />)
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.getByText(new RegExp(`${DEFAULT_VISITOR_RAMP_IDS.length} palettes`))).toBeInTheDocument()
  })

  it('passer en curation PRÉ-REMPLIT avec la sélection par défaut (pas une page blanche)', () => {
    // Partir de zéro cases cochées ferait croire que « choisir moi-même » coupe le sélecteur.
    const onChange = vi.fn()
    render(<RampCurationEditor value={null} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Choisir moi-même/ }))
    expect(onChange).toHaveBeenCalledWith([...DEFAULT_VISITOR_RAMP_IDS])
  })

  it('revenir au défaut écrit `null`, jamais `[]`', () => {
    // ⚠️ La confusion qui compte : `[]` couperait le sélecteur au lieu de le remettre au défaut.
    const onChange = vi.fn()
    render(<RampCurationEditor value={['greens']} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Revenir à la sélection par défaut/ }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('en curation, le catalogue COMPLET est proposé (une case par rampe)', () => {
    render(<RampCurationEditor value={[]} onChange={() => {}} />)
    expect(cases()).toHaveLength(RAMP_LIBRARY.length)
  })

  it('cocher / décocher remonte la liste mise à jour', () => {
    const onChange = vi.fn()
    const { rerender } = render(<RampCurationEditor value={[]} onChange={onChange} />)
    fireEvent.click(cases()[0])
    expect(onChange).toHaveBeenCalledWith([RAMP_LIBRARY[0].id])

    onChange.mockClear()
    rerender(<RampCurationEditor value={[RAMP_LIBRARY[0].id]} onChange={onChange} />)
    fireEvent.click(cases()[0])
    expect(onChange).toHaveBeenCalledWith([])
  })
})

describe('RampCurationEditor — avertissement SANS blocage (ADR-04)', () => {
  it('la rampe déconseillée porte son ⚠️ explicite', () => {
    render(<RampCurationEditor value={[]} onChange={() => {}} />)
    expect(screen.getAllByText(/déconseillé pour une analyse de type magnitude/).length).toBeGreaterThan(0)
  })

  it('(négatif) AUCUNE case n\'est désactivée — pas même celles des rampes déconseillées', () => {
    // ⚠️ Le garde-fou dur proposé a été ÉCARTÉ par le PO. Ce test est ce qui empêche de le
    // réintroduire par inadvertance. Le jour où un tenant produit une carte trompeuse, c'est
    // la DÉCISION qu'il faudra rouvrir — pas ce test qu'il faudra contourner.
    render(<RampCurationEditor value={[]} onChange={() => {}} />)
    for (const c of cases()) expect(c).not.toBeDisabled()
  })

  it('(négatif) curation VIDE : un `role="status"` informe, et RIEN n\'est réparé', () => {
    const onChange = vi.fn()
    render(<RampCurationEditor value={[]} onChange={onChange} />)
    expect(screen.getByRole('status')).toHaveTextContent(/ne sera pas proposé au visiteur/)
    // Ni `role="alert"` (ce n'est pas une erreur), ni auto-correction vers le défaut.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('le bandeau disparaît dès qu\'une palette est cochée', () => {
    render(<RampCurationEditor value={['greens']} onChange={() => {}} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('RampCurationEditor — ce que l\'admin doit voir pour décider', () => {
  it('les badges CVD sont QUALIFIÉS — jamais un « accessible » nu', () => {
    render(<RampCurationEditor value={[]} onChange={() => {}} />)
    expect(screen.getAllByText('daltonisme : les 3 types').length).toBeGreaterThan(0)
    expect(screen.getAllByText('daltonisme : sauf tritanopie').length).toBeGreaterThan(0)
    expect(screen.queryByText(/^accessible$/i)).toBeNull()
  })

  it('le code technique reste visible en SECOND rang (ADR-03)', () => {
    // « BrBG » n'est pas déchiffrable par un chargé de mission — mais celui qui la CHERCHE
    // doit pouvoir la retrouver.
    render(<RampCurationEditor value={[]} onChange={() => {}} />)
    expect(screen.getByText('BrBG')).toBeInTheDocument()
    expect(screen.getByText('Brun-turquoise')).toBeInTheDocument()
  })

  it('le rangement par intention est rendu, déconseillées EN DERNIER', () => {
    render(<RampCurationEditor value={[]} onChange={() => {}} />)
    const legendes = screen.getAllByRole('group').map((g) => g.querySelector('legend')?.textContent)
    expect(legendes[0]).toBe('Dégradés')
    expect(legendes[legendes.length - 1]).toBe('Déconseillées pour une carte de magnitude')
  })
})
