// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — section « À propos » de la fiche (story prep-postepic10-14, AC5).
 *
 * La fiche lit la même route `/api/taxons/{rang}/{cd_ref}/description/` que le panneau
 * de l'arbre, mais SANS dégradation ancêtre (candidat unique). On vérifie : rendu
 * paragraphé (N <p>, pas de troncature), attribution CC-BY-SA, section masquée quand
 * aucune description directe. `fetch` mocké.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import TaxonAPropos from '../TaxonAPropos'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('TaxonAPropos — rendu intro complète paragraphée', () => {
  it('rend un <p> par paragraphe + attribution Wikipédia (CC BY-SA)', async () => {
    const intro = 'Le lion est un félin.\n\nIl vit en Afrique.\n\nC’est un super-prédateur.'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ description: intro, source_url: 'https://fr.wikipedia.org/wiki/Lion' }),
          { status: 200 }
        )
      )
    )
    const { container } = render(<TaxonAPropos rang="espece" cdRef={60585} nom="Panthera leo" />)

    await waitFor(() => expect(screen.getByText(/félin/i)).toBeInTheDocument())
    expect(screen.getByText(/vit en Afrique/i)).toBeInTheDocument()
    expect(screen.getByText(/super-prédateur/i)).toBeInTheDocument()
    expect(container.textContent).not.toContain('…')

    const paras = container.querySelectorAll('section p.text-gray-700')
    expect(paras.length).toBeGreaterThanOrEqual(3)

    const lien = screen.getByRole('link', { name: /Wikipédia/i })
    expect(lien).toHaveAttribute('href', 'https://fr.wikipedia.org/wiki/Lion')
    expect(screen.getByText(/CC BY-SA/i)).toBeInTheDocument()
  })

  it('appelle la route avec le bon rang et cd_ref (rang supra)', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ description: 'Les félins forment une famille.', source_url: 'u' }), { status: 200 })
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<TaxonAPropos rang="famille" cdRef={300} nom="Felidae" />)
    await waitFor(() => expect(screen.getByText(/forment une famille/i)).toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/taxons/famille/300/description/',
      expect.anything()
    )
  })
})

describe('TaxonAPropos — section masquée', () => {
  it('ne rend RIEN quand NI description NI date géo (couverture partielle assumée, D3)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ description: null }), { status: 200 }))
    )
    const { container } = render(<TaxonAPropos rang="espece" cdRef={99999} nom="Inconnu" />)
    // Laisse le fetch se résoudre puis vérifie l'absence de section.
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled())
    await waitFor(() => expect(container.querySelector('section')).toBeNull())
    expect(screen.queryByText(/À propos/i)).toBeNull()
  })
})

// Story prep-postepic10-16 : plage chiffrée sur la fiche (même formulation que le panneau
// /especes — asymétrie 10-15 fermée) + masquage D3 « description OU date géo ».
describe('TaxonAPropos — date géo plage chiffrée (10-16, AC5/D3)', () => {
  it('affiche la plage inline + la description quand les deux sont présents', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            description: 'Les félins sont des mammifères carnivores.',
            date_geo_ma: 56,
            date_geo_ma_end: 33.9,
            date_geo_label: 'Éocène',
            source_url: 'https://fr.wikipedia.org/wiki/Felidae',
          }),
          { status: 200 }
        )
      )
    )
    render(<TaxonAPropos rang="famille" cdRef={186212} nom="Felidae" />)
    await waitFor(() =>
      expect(screen.getByText(/Les félins sont des mammifères/i)).toBeInTheDocument()
    )
    expect(
      screen.getByText(/Apparu à l'Éocène \(-56 à -34 millions d'années\)/i)
    ).toBeInTheDocument()
  })

  it('D3 : affiche la section (plage seule) même SANS description', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            description: null,
            date_geo_ma: 323.2,
            date_geo_ma_end: 298.9,
            date_geo_label: 'Carbonifère supérieur',
          }),
          { status: 200 }
        )
      )
    )
    render(<TaxonAPropos rang="ordre" cdRef={167810} nom="Orthoptera" />)
    await waitFor(() =>
      expect(
        screen.getByText(/Apparu au Carbonifère supérieur \(-323 à -299 millions d'années\)/i)
      ).toBeInTheDocument()
    )
    expect(screen.getByLabelText('Section À propos')).toBeInTheDocument()
  })
})
