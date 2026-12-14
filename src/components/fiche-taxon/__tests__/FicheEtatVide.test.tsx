// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — état vide DIGNE (Epic 15, story 15-10a — AC4 / D4).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheEtatVide from '../FicheEtatVide'

describe('FicheEtatVide', () => {
  it('affiche une phrase éditoriale (jamais un graphe blanc) + bouton de sortie', () => {
    render(<FicheEtatVide nom="Rana temporaria" onReset={() => {}} />)
    expect(screen.getByRole('heading', { name: /Aucune observation/i })).toBeInTheDocument()
    expect(screen.getByText('Rana temporaria')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Réinitialiser le lieu/i })).toBeInTheDocument()
  })

  it('le bouton appelle onReset', () => {
    const onReset = vi.fn()
    render(<FicheEtatVide nom="X" onReset={onReset} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onReset).toHaveBeenCalledTimes(1)
  })

  it('libellé bouton « Réinitialiser les filtres » quand la sortie est « tout »', () => {
    render(<FicheEtatVide onReset={() => {}} sortie="tout" />)
    expect(screen.getByRole('button', { name: /Réinitialiser les filtres/i })).toBeInTheDocument()
  })

  it('zone live polie (aria-live) pour annoncer le changement aux lecteurs d\'écran', () => {
    render(<FicheEtatVide onReset={() => {}} />)
    const region = screen.getByRole('status')
    expect(region).toHaveAttribute('aria-live', 'polite')
  })

  it('grain espèce (défaut) → « rencontrée » ; sujet par défaut « cette espèce » (D4 / 15-10a)', () => {
    render(<FicheEtatVide onReset={() => {}} />)
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent(/rencontrée/i)
    expect(region).toHaveTextContent(/cette espèce/i)
    expect(region).not.toHaveTextContent(/recensée/i)
  })

  it('grain supra → « recensée » ; sujet par défaut « ce taxon » (glissement sémantique D4 / 15-10b)', () => {
    render(<FicheEtatVide onReset={() => {}} grain="supra" />)
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent(/recensée/i)
    expect(region).toHaveTextContent(/ce taxon/i)
    expect(region).not.toHaveTextContent(/rencontrée/i)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N10) : un taxon supra se lit par son nom français, en
 * romain, « de » élidé devant une voyelle ; sans nom français, le latin, en romain. L'espèce garde
 * son binôme en italique.
 */
describe('FicheEtatVide — espèce nommée (backlog-noms-fr-4)', () => {
  it('« Aucune observation de Citron (Gonepteryx rhamni) rencontrée », le binôme en italique', () => {
    render(<FicheEtatVide nom="Gonepteryx rhamni" nomFrancais="Citron" onReset={() => {}} />)
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent(/Aucune observation de Citron \(Gonepteryx rhamni\) rencontrée/)
    expect(region.querySelector('em')?.textContent).toBe('Gonepteryx rhamni')
  })

  it('l’élision suit le nom français (« d’Ambrette amphibie »)', () => {
    render(<FicheEtatVide nom="Succinea putris" nomFrancais="Ambrette amphibie" onReset={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent(/Aucune observation d'Ambrette amphibie \(Succinea putris\)/)
  })
})

describe('FicheEtatVide — nom français du taxon supra (backlog-noms-fr)', () => {
  it('Aves : « Aucune observation d’Oiseaux recensée », en romain, sans le latin', () => {
    render(<FicheEtatVide nom="Aves" grain="supra" onReset={() => {}} />)
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent(/Aucune observation d'Oiseaux recensée/)
    expect(region).not.toHaveTextContent(/Aves/)
    expect(region.querySelector('em')).toBeNull()
  })

  it('famille absente du fichier : le latin seul, une fois, en romain', () => {
    render(<FicheEtatVide nom="Succineidae" grain="supra" onReset={() => {}} />)
    const region = screen.getByRole('status')
    expect(region).toHaveTextContent(/Aucune observation de Succineidae recensée/)
    expect((region.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
    expect(region.querySelector('em')).toBeNull()
  })

  it('espèce : le binôme reste en italique', () => {
    render(<FicheEtatVide nom="Gonepteryx rhamni" onReset={() => {}} />)
    expect(screen.getByText('Gonepteryx rhamni').tagName).toBe('EM')
  })
})
