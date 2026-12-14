// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Un taxon nommé dans l'admin : « Français (Latin) », ou le latin seul (story `backlog-noms-fr-4`,
 * D-N13, D4-4).
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import NomTaxonAdmin from '../NomTaxonAdmin'
import { nomAffichableTaxon, nomEtLatin } from '@/lib/nomsFr/nomAffichableTaxon'
import { nomAffichableFiltreChoroplethe } from '@/lib/choroplethNoms'

describe('NomTaxonAdmin', () => {
  it('un règne : « Animaux (Animalia) », latin romain', () => {
    const { container } = render(<NomTaxonAdmin nom={nomAffichableTaxon({ rang: 'regne', latin: 'Animalia' })} />)
    expect(container.textContent).toBe('Animaux (Animalia)')
    expect(container.querySelector('em')).toBeNull()
  })

  it('une espèce : « Citron (Gonepteryx rhamni) », le binôme en italique', () => {
    const nom = nomAffichableTaxon({ rang: 'espece', latin: 'Gonepteryx rhamni', nomVern: 'Citron (Le), Limon (Le)', cdRef: 54417 })
    const { container } = render(<NomTaxonAdmin nom={nom} />)
    expect(container.textContent).toBe('Citron (Gonepteryx rhamni)')
    expect(container.querySelector('em')?.textContent).toBe('Gonepteryx rhamni')
  })

  it('sans nom français : le latin seul, une fois (italique pour une espèce)', () => {
    const { container } = render(<NomTaxonAdmin nom={nomAffichableTaxon({ rang: 'espece', latin: 'Xus yus', nomVern: null })} />)
    expect(container.textContent).toBe('Xus yus')
    expect(container.querySelector('em')?.textContent).toBe('Xus yus')
    const supra = render(<NomTaxonAdmin nom={nomAffichableTaxon({ rang: 'famille', latin: 'Succineidae' })} />)
    expect(supra.container.textContent).toBe('Succineidae')
  })
})

describe('nomEtLatin et le filtre de la carte d’accueil', () => {
  it('le texte brut du même nom', () => {
    expect(nomEtLatin(nomAffichableTaxon({ rang: 'regne', latin: 'Plantae' }))).toBe('Plantes (Plantae)')
    expect(nomEtLatin(nomAffichableTaxon({ rang: 'famille', latin: 'Succineidae' }))).toBe('Succineidae')
  })

  it('un filtre supra se recalcule depuis son id ; une espèce garde son libellé', () => {
    expect(nomEtLatin(nomAffichableFiltreChoroplethe({ kind: 'supra', rang: 'classe', id: 'Aves', label: 'Aves' }))).toBe('Oiseaux (Aves)')
    expect(nomEtLatin(nomAffichableFiltreChoroplethe({ kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }))).toBe('Oiseaux')
    expect(nomEtLatin(nomAffichableFiltreChoroplethe({ kind: 'espece', rang: 'espece', id: 54417, label: 'Citron' }))).toBe('Citron')
  })
})
