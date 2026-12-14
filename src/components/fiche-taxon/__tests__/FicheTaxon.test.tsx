// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests dispatcher `<FicheTaxon>`. Story 8-1 (AC12) + Story 9-5 (AC3).
 *
 * Vérifie le branchement par rang :
 *   - espece  → FicheEspeceContent (branche INCHANGÉE)
 *   - supra (famille/ordre/classe/phylum/regne) → FicheTaxonSupraContent
 *   - genre   → FicheTaxonNotImplemented (non routable, décision D1)
 * Coercion `id: number | string` testée pour la branche espèce.
 */
import { vi, describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../FicheEspeceContent', () => ({
  FicheEspeceContent: ({ cdRef, fromHref }: { cdRef: string; fromHref?: string }) => (
    <div data-testid="fiche-espece" data-cdref={cdRef} data-from={fromHref ?? ''} />
  ),
}))

vi.mock('../FicheTaxonNotImplemented', () => ({
  FicheTaxonNotImplemented: ({ rang }: { rang: string }) => (
    <div data-testid="not-implemented" data-rang={rang} />
  ),
}))

vi.mock('../FicheTaxonSupraContent', () => ({
  FicheTaxonSupraContent: ({ rang, cdRef }: { rang: string; cdRef: string }) => (
    <div data-testid="fiche-taxon-supra" data-rang={rang} data-cdref={cdRef} />
  ),
}))

import { FicheTaxon } from '../FicheTaxon'
import { layoutEspeceSansLigne } from '@/test/ordreHistoriqueFiche'

describe('<FicheTaxon layoutEspece={layoutEspeceSansLigne()}>', () => {
  // ── Branche espèce (INCHANGÉE — Story 8-1) ──────────────────────────────

  it("rend <FicheEspeceContent layoutEspece={layoutEspeceSansLigne()}> quand rang='espece'", () => {
    render(<FicheTaxon layoutEspece={layoutEspeceSansLigne()} rang="espece" id={60630} />)
    const node = screen.getByTestId('fiche-espece')
    expect(node).toBeInTheDocument()
    expect(node.getAttribute('data-cdref')).toBe('60630')
  })

  it('accepte une prop id sous forme string et la coerce en String(id)', () => {
    render(<FicheTaxon layoutEspece={layoutEspeceSansLigne()} rang="espece" id="12345" />)
    expect(screen.getByTestId('fiche-espece').getAttribute('data-cdref')).toBe('12345')
  })

  it('propage fromHref au composant espece', () => {
    render(<FicheTaxon layoutEspece={layoutEspeceSansLigne()} rang="espece" id={60630} fromHref="/territoire/com/80021" />)
    expect(screen.getByTestId('fiche-espece').getAttribute('data-from')).toBe(
      '/territoire/com/80021',
    )
  })

  // ── Branche supra (Story 9-5, AC3) ────────────────────────────────────

  it("rend <FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> quand rang='famille'", () => {
    render(<FicheTaxon layoutEspece={layoutEspeceSansLigne()} rang="famille" id={10000} />)
    const node = screen.getByTestId('fiche-taxon-supra')
    expect(node).toBeInTheDocument()
    expect(node.getAttribute('data-rang')).toBe('famille')
    expect(node.getAttribute('data-cdref')).toBe('10000')
  })

  it.each(['ordre', 'classe', 'phylum', 'regne'] as const)(
    "rend <FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> pour rang='%s'",
    (rang) => {
      render(<FicheTaxon layoutEspece={layoutEspeceSansLigne()} rang={rang} id={1} />)
      const node = screen.getByTestId('fiche-taxon-supra')
      expect(node).toBeInTheDocument()
      expect(node.getAttribute('data-rang')).toBe(rang)
    },
  )

  // ── Branche genre (non routable — décision D1) ─────────────────────────

  it("rend <FicheTaxonNotImplemented> avec le rang quand rang='genre'", () => {
    render(<FicheTaxon layoutEspece={layoutEspeceSansLigne()} rang="genre" id={1000} />)
    const node = screen.getByTestId('not-implemented')
    expect(node).toBeInTheDocument()
    expect(node.getAttribute('data-rang')).toBe('genre')
  })

  // ── Guard : espèce ne régresse pas après ajout branche supra ────────────

  it('rend toujours FicheEspeceContent pour espece même avec initialIdentite fourni', () => {
    render(
      <FicheTaxon layoutEspece={layoutEspeceSansLigne()}
        rang="espece"
        id={60630}
        initialIdentite={{
          cdRef: 60630,
          rang: 'famille',
          lbNom: 'Paridae',
          regne: null,
          phylum: null,
          classe: null,
          ordre: null,
          famille: null,
          cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null },
        }}
      />,
    )
    expect(screen.getByTestId('fiche-espece')).toBeInTheDocument()
    expect(screen.queryByTestId('fiche-taxon-supra')).not.toBeInTheDocument()
  })
})
