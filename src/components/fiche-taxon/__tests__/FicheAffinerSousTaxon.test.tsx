// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test du contrôle « Affiner sous ce <rang> » (Epic 17, story 17-5, AC-A6 / AC-9.7).
 *
 * Composant PUR (props + callback `onApply`) : testable sans Provider. On vérifie
 * l'habillage A6 (label-verbe rang-dynamique, défaut « Toute la <rang> (X) »
 * présélectionné, microcopy, chip réversible), le comportement radio mono-sélection,
 * et l'ABSENCE de tout lien (`<a>`) — règle d'or A6 « contrôle ≠ lien ».
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheAffinerSousTaxon from '../sections/FicheAffinerSousTaxon'

const SUBGROUPS = ['Canis lupus', 'Vulpes vulpes']

describe('FicheAffinerSousTaxon (axe taxo single, AC-A6)', () => {
  it('rend le label-verbe rang-dynamique + le défaut « Toute la famille (X) » présélectionné', () => {
    render(
      <FicheAffinerSousTaxon rang="famille" lbNom="Canidae" subgroups={SUBGROUPS} value={null} onApply={vi.fn()} />,
    )
    // (a) label PAR LE VERBE, pas « Groupe taxonomique ».
    expect(screen.getAllByText('Affiner sous cette famille').length).toBeGreaterThan(0)
    // (c) défaut « Toute la famille (Canidés) » présélectionné (radio checked). Série
    // `backlog-noms-fr` : le taxon courant est nommé en français (D-N1).
    const tout = screen.getByRole('radio', { name: 'Toute la famille (Canidés)' })
    expect((tout as HTMLInputElement).checked).toBe(true)
    // (e) microcopy levant l'ambiguïté affiner ≠ naviguer.
    expect(screen.getByText(/Réduit l'affichage à un sous-groupe/)).toBeInTheDocument()
  })

  it('label-verbe varie selon le rang (« cet ordre »)', () => {
    render(
      <FicheAffinerSousTaxon rang="ordre" lbNom="Carnivora" subgroups={SUBGROUPS} value={null} onApply={vi.fn()} />,
    )
    expect(screen.getAllByText('Affiner sous cet ordre').length).toBeGreaterThan(0)
    expect(screen.getByRole('radio', { name: "Tout l'ordre (Carnivores)" })).toBeInTheDocument()
  })

  it('sélection d\'un sous-groupe → onApply(valeur) (radio mono-sélection, AC-9.7.1)', () => {
    const onApply = vi.fn()
    render(
      <FicheAffinerSousTaxon rang="famille" lbNom="Canidae" subgroups={SUBGROUPS} value={null} onApply={onApply} />,
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Vulpes vulpes' }))
    expect(onApply).toHaveBeenCalledWith('Vulpes vulpes')
  })

  it('affiche le chip réversible quand actif ; sa croix → onApply(null) (AC-A6 d / AC-9.7.2)', () => {
    const onApply = vi.fn()
    render(
      <FicheAffinerSousTaxon rang="famille" lbNom="Canidae" subgroups={SUBGROUPS} value="Vulpes vulpes" onApply={onApply} />,
    )
    // chip de filtre actif présent + radio du sous-groupe coché.
    expect(screen.getByTestId('fiche-affiner-taxo-chip')).toHaveTextContent('Vulpes vulpes')
    expect((screen.getByRole('radio', { name: 'Vulpes vulpes' }) as HTMLInputElement).checked).toBe(true)
    // la croix ramène au défaut « tout » (null).
    fireEvent.click(screen.getByRole('button', { name: "Retirer l'affinage Vulpes vulpes" }))
    expect(onApply).toHaveBeenCalledWith(null)
  })

  it('apparence CONTRÔLE jamais lien : aucun <a> dans le contrôle (règle d\'or A6)', () => {
    const { container } = render(
      <FicheAffinerSousTaxon rang="famille" lbNom="Canidae" subgroups={SUBGROUPS} value="Vulpes vulpes" onApply={vi.fn()} />,
    )
    expect(container.querySelectorAll('a').length).toBe(0)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N2, D-N10) : le taxon courant et ses sous-groupes sont
 * nommés en français, le latin en second (romain pour un rang supra, italique pour un binôme) ; la
 * valeur émise reste latine.
 */
describe('FicheAffinerSousTaxon — noms français (backlog-noms-fr)', () => {
  it('fiche Aves : « Toute la classe (Oiseaux) », pilule « Passereaux » + latin romain, clic ⇒ latin', () => {
    const onApply = vi.fn()
    render(
      <FicheAffinerSousTaxon rang="classe" lbNom="Aves" subgroups={['Passeriformes', 'Anseriformes']} value={null} onApply={onApply} />,
    )
    expect(screen.getByRole('radio', { name: 'Toute la classe (Oiseaux)' })).toBeInTheDocument()
    const radio = screen.getByRole('radio', { name: /Passereaux/ })
    const latin = radio.closest('label')!.querySelector('[data-testid="fiche-affiner-latin"]') as HTMLElement
    expect(latin.textContent).toBe('Passeriformes')
    expect(latin.className).not.toMatch(/\bitalic\b/)
    fireEvent.click(radio)
    expect(onApply).toHaveBeenCalledWith('Passeriformes')
  })

  it('fiche d’ordre, famille absente du fichier : le latin seul, une fois, en romain', () => {
    render(
      <FicheAffinerSousTaxon rang="ordre" lbNom="Stylommatophora" subgroups={['Succineidae', 'Helicidae']} value="Succineidae" onApply={vi.fn()} />,
    )
    const label = screen.getByRole('radio', { name: 'Succineidae' }).closest('label')!
    expect(label.querySelector('[data-testid="fiche-affiner-latin"]')).toBeNull()
    expect((label.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
    const chip = screen.getByTestId('fiche-affiner-taxo-chip')
    expect(chip).toHaveTextContent('Succineidae')
    expect(chip.querySelector('.italic')).toBeNull()
  })

  it('fiche famille : les binômes d’espèce restent latins, en italique', () => {
    render(
      <FicheAffinerSousTaxon rang="famille" lbNom="Pieridae" subgroups={['Gonepteryx rhamni', 'Pieris rapae']} value="Gonepteryx rhamni" onApply={vi.fn()} />,
    )
    expect(screen.getByRole('radio', { name: 'Toute la famille (Piéridés)' })).toBeInTheDocument()
    const label = screen.getByRole('radio', { name: 'Gonepteryx rhamni' }).closest('label')!
    expect(label.querySelector('.italic')?.textContent).toBe('Gonepteryx rhamni')
    expect(screen.getByTestId('fiche-affiner-taxo-chip').querySelector('.italic')?.textContent).toBe('Gonepteryx rhamni')
  })
})
