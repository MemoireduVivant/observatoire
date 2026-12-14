// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Série `backlog-noms-fr` (story 4, lot B) : le fil d'Ariane de l'accueil Espèce.
 *
 * L'espèce courante prend son nom français (`nomFrancaisEspece` par `nomAffichableTaxon`, D-N4),
 * jamais la liste `nom_vern` brute ni son latin seul ; le latin suit, atténué, en italique pour une
 * espèce et en ROMAIN pour un rang supra (D-N10). Sans nom français, le latin seul, une fois. Le
 * clic renvoie le segment tel quel : nom latin et `cd_ref` (D-N2).
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import BreadcrumbTaxonomique from '../BreadcrumbTaxonomique'
import { RACINE_LABEL, type TaxonPathSegment } from '@/lib/taxonPath'

afterEach(cleanup)

const CITRON: TaxonPathSegment[] = [
  { rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false },
  { rang: 'classe', nom: 'Aves', cdRef: 185961, isCurrent: false },
  { rang: 'famille', nom: 'Pieridae', cdRef: 714314, isCurrent: false },
  {
    rang: 'espece',
    nom: 'Gonepteryx rhamni',
    cdRef: 54383,
    isCurrent: true,
    nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
  },
]

const SANS_NOM: TaxonPathSegment[] = [
  { rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false },
  { rang: 'famille', nom: 'Succineidae', cdRef: 1, isCurrent: false },
  { rang: 'espece', nom: 'Xus yus', cdRef: 9, isCurrent: true, nomVern: null },
]

const fil = (container: HTMLElement) => container.querySelector('nav > ol') as HTMLElement

describe('Fil d’Ariane de l’accueil Espèce : noms français (backlog-noms-fr)', () => {
  it('espèce courante : « Citron », puis *Gonepteryx rhamni* en italique, jamais la liste brute', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={CITRON} onSelect={() => {}} />)
    const courant = fil(container).querySelector('[aria-current="page"]') as HTMLElement
    // Le nom français est le texte propre du segment courant (pas d'enveloppe), en romain.
    expect(screen.getAllByText('Citron')[0]).toBe(courant)
    expect(courant).not.toHaveClass('italic')
    expect(within(courant).getByText('· Gonepteryx rhamni')).toHaveClass('italic')
    expect(container.textContent).not.toMatch(/Limon|\(Le\)/)
  })

  it('rang supra : « Oiseaux » puis « Aves » en ROMAIN', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={CITRON} onSelect={() => {}} />)
    expect(within(fil(container)).getByText('Oiseaux')).toBeInTheDocument()
    expect(within(fil(container)).getByText('· Aves')).not.toHaveClass('italic')
    expect(within(fil(container)).getByText('· Pieridae')).not.toHaveClass('italic')
  })

  it('espèce sans nom français : le latin seul, une fois, en italique ; famille absente du fichier en romain', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={SANS_NOM} onSelect={() => {}} />)
    const courant = fil(container).querySelector('[aria-current="page"]') as HTMLElement
    expect(courant.textContent).toBe('Xus yus')
    expect(courant).toHaveClass('italic')
    const famille = within(fil(container)).getByText('Succineidae')
    expect(famille).not.toHaveClass('italic')
    expect(fil(container).textContent?.match(/Succineidae/g)).toHaveLength(1)
  })

  it('D-N2 : le clic sur un ancêtre renvoie le segment tel quel (latin, `cd_ref`)', () => {
    const onSelect = vi.fn()
    render(<BreadcrumbTaxonomique segments={CITRON} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /Oiseaux/ }))
    expect(onSelect).toHaveBeenCalledWith(CITRON[1])
  })

  it('le fil replié annonce l’espèce courante par son nom français', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={CITRON} onSelect={() => {}} variant="etroit" />)
    const annonce = container.querySelector('.sr-only[aria-current="page"]')
    expect(annonce?.textContent).toBe('Citron')
  })
})
