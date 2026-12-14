// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — FicheSousGroupesDescente (Story prep-postepic17-8, AC-8.1/8.2/8.4/8.7).
 *
 * Vérifie : liens `/taxon/{childRang}/{cdRef}?from=` (navigation, R+1 strict) ;
 * compteurs nbObs/nbEspeces ; famille → null (plafond, AC-8.2) ; liste vide →
 * null ; garde anti-contrôle = AUCUN `role=radio`/`radiogroup` (AC-8.4).
 *
 * Le hook `useFicheTaxonEnfants` est mocké (le composant le porte).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { TaxonEnfant } from '@/hooks/useFicheTaxonEnfants'

const mockUseEnfants = vi.fn()
vi.mock('@/hooks/useFicheTaxonEnfants', () => ({
  useFicheTaxonEnfants: (...args: unknown[]) => mockUseEnfants(...args),
}))

import FicheSousGroupesDescente from '../FicheSousGroupesDescente'

const ENFANTS: TaxonEnfant[] = [
  { nom: 'Passeriformes', cdRef: 3000, nbObs: 5000, nbEspeces: 120 },
  { nom: 'Anseriformes', cdRef: 2500, nbObs: 1200, nbEspeces: 30 },
]

beforeEach(() => { mockUseEnfants.mockReset() })

describe('FicheSousGroupesDescente', () => {
  it('AC-8.1 — rend des LIENS /taxon/{childRang}/{cdRef}?from= (classe → ordre)', () => {
    mockUseEnfants.mockReturnValue({ enfants: ENFANTS, loading: false })
    render(<FicheSousGroupesDescente rang="classe" cdRef={185961} fromHref="/territoire/com/80021" />)

    const lien = screen.getByRole('link', { name: /Passereaux/ })
    expect(lien).toHaveAttribute('href', '/taxon/ordre/3000?from=%2Fterritoire%2Fcom%2F80021')
    // childRang = R+1 du parent (classe → ordre) passé au hook
    expect(mockUseEnfants).toHaveBeenCalledWith('classe', 185961)
  })

  it('⭐ la provenance est TOUJOURS jointe — l’omission n’est plus écrivable', () => {
    // Story `backlog-retour-fiche-monde-intrinseque` (S3/D6) : `fromHref` est devenu
    // une prop REQUISE. Le cas « lien sans ?from= » que ce test couvrait auparavant
    // n'existe plus — c'était précisément le trou par lequel le contexte de retour
    // mourait en silence, un cran plus bas que le fil d'Ariane.
    mockUseEnfants.mockReturnValue({ enfants: ENFANTS, loading: false })
    render(<FicheSousGroupesDescente rang="classe" cdRef={185961} fromHref="/taxon/classe/185961" />)
    expect(screen.getByRole('link', { name: /Ansériformes/ })).toHaveAttribute(
      'href',
      '/taxon/ordre/2500?from=%2Ftaxon%2Fclasse%2F185961',
    )
  })

  it('AC-8.7 — affiche les compteurs nbObs/nbEspeces', () => {
    mockUseEnfants.mockReturnValue({ enfants: ENFANTS, loading: false })
    render(<FicheSousGroupesDescente rang="classe" cdRef={185961} fromHref="/taxon/classe/185961" />)
    // formatNumber(5000) = '5.0k'
    expect(screen.getByText(/5\.0k obs · 120 esp\./)).toBeInTheDocument()
  })

  it('AC-8.4 — aucun role radio/radiogroup (navigation, jamais contrôle)', () => {
    mockUseEnfants.mockReturnValue({ enfants: ENFANTS, loading: false })
    render(<FicheSousGroupesDescente rang="classe" cdRef={185961} fromHref="/taxon/classe/185961" />)
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })

  it('AC-8.2 — fiche famille → null (plafond, enfant = genre non routable)', () => {
    mockUseEnfants.mockReturnValue({ enfants: [], loading: false })
    const { container } = render(<FicheSousGroupesDescente rang="famille" cdRef={186141} fromHref="/taxon/famille/186141" />)
    expect(container.firstChild).toBeNull()
    // hook appelé avec rang null (court-circuit famille → pas de fetch utile)
    expect(mockUseEnfants).toHaveBeenCalledWith(null, null)
  })

  it('AC-8.2 — liste vide → null (aucun enfant matérialisé)', () => {
    mockUseEnfants.mockReturnValue({ enfants: [], loading: false })
    const { container } = render(<FicheSousGroupesDescente rang="ordre" cdRef={3000} fromHref="/taxon/ordre/3000" />)
    expect(container.firstChild).toBeNull()
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N10) : le nom français en principal, le latin d'un rang
 * supra en second et en ROMAIN ; sans nom français, le latin seul, une fois. Le lien reste celui du
 * `cd_ref` (D-N2).
 */
describe('FicheSousGroupesDescente — nom français, latin en romain (backlog-noms-fr)', () => {
  it('Aves (fiche d’embranchement) : « Oiseaux », latin « Aves » en romain', () => {
    mockUseEnfants.mockReturnValue({ enfants: [{ nom: 'Aves', cdRef: 185961, nbObs: 10, nbEspeces: 2 }], loading: false })
    render(<FicheSousGroupesDescente rang="phylum" cdRef={185694} fromHref="/taxon/phylum/185694" />)
    const lien = screen.getByRole('link', { name: /Oiseaux/ })
    expect(lien).toHaveAttribute('href', '/taxon/classe/185961?from=%2Ftaxon%2Fphylum%2F185694')
    const latin = lien.querySelector('[data-testid="sous-groupe-latin"]') as HTMLElement
    expect(latin.textContent).toBe('Aves')
    expect(latin.className).not.toMatch(/\bitalic\b/)
  })

  it('famille absente du fichier : le latin seul, une fois', () => {
    mockUseEnfants.mockReturnValue({ enfants: [{ nom: 'Succineidae', cdRef: 999, nbObs: 3, nbEspeces: 1 }], loading: false })
    render(<FicheSousGroupesDescente rang="ordre" cdRef={1} fromHref="/taxon/ordre/1" />)
    const lien = screen.getByRole('link', { name: /Succineidae/ })
    expect(lien.querySelector('[data-testid="sous-groupe-latin"]')).toBeNull()
    expect((lien.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })
})
