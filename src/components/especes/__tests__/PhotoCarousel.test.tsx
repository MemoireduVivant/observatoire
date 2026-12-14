// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `PhotoCarousel` + helper pur `formatLicense` (story 13-5, AC3/AC4/AC6/AC7).
 *
 * Couvre : N=1 (pas de contrôles, image + attribution), N>1 (prev/next + dots +
 * navigation), `alt` descriptif, `loading=lazy`, attribution (auteur + licence +
 * lien source_url), navigation clavier (flèches), et le filet D8 (toutes les photos
 * en erreur → état sans-photo digne, jamais d'icône brisée).
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import PhotoCarousel, { formatLicense } from '../PhotoCarousel'
import type { MediaPhoto } from '@/lib/taxonMedia'

function photo(over: Partial<MediaPhoto> = {}): MediaPhoto {
  return {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg',
    license: 'cc-by-nc-sa',
    attribution: '(c) Jean Dupont, some rights reserved',
    author: 'Jean Dupont',
    source_url: 'https://www.inaturalist.org/photos/1',
    ...over,
  }
}

describe('formatLicense — pure', () => {
  it('formate les codes iNat en libellés lisibles', () => {
    expect(formatLicense('cc-by-nc-sa')).toBe('CC BY-NC-SA')
    expect(formatLicense('cc-by')).toBe('CC BY')
    expect(formatLicense('cc0')).toBe('CC0')
    expect(formatLicense('CC-BY-SA')).toBe('CC BY-SA')
  })
  it('null/vide/non-classable → null ou uppercase brut', () => {
    expect(formatLicense(null)).toBeNull()
    expect(formatLicense('')).toBeNull()
    expect(formatLicense(undefined)).toBeNull()
  })
})

describe('PhotoCarousel — N=1 (pas de contrôles)', () => {
  it('rend une image simple sans prev/next ni dots, alt descriptif + lazy', () => {
    render(<PhotoCarousel photos={[photo()]} taxonName="Lutra lutra" />)
    const img = screen.getByAltText('Photo de Lutra lutra')
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(screen.queryByRole('button', { name: /photo précédente/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /photo suivante/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('affiche l\'attribution (auteur + licence + lien source iNat)', () => {
    render(<PhotoCarousel photos={[photo()]} taxonName="Lutra lutra" />)
    expect(screen.getByText(/© Jean Dupont/)).toBeInTheDocument()
    expect(screen.getByText(/CC BY-NC-SA/)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /iNaturalist/i })
    expect(link).toHaveAttribute('href', 'https://www.inaturalist.org/photos/1')
  })
})

describe('PhotoCarousel — N>1 (navigation + dots)', () => {
  const photos = [
    photo({ url: 'u1', author: 'A1' }),
    photo({ url: 'u2', author: 'A2' }),
    photo({ url: 'u3', author: 'A3' }),
  ]

  it('rend prev/next + un dot par photo', () => {
    render(<PhotoCarousel photos={photos} taxonName="Test" />)
    expect(screen.getByRole('button', { name: /photo précédente/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /photo suivante/i })).toBeInTheDocument()
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab')
    expect(tabs).toHaveLength(3)
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('next avance la slide (attribution change)', () => {
    render(<PhotoCarousel photos={photos} taxonName="Test" />)
    expect(screen.getByText(/© A1/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /photo suivante/i }))
    expect(screen.getByText(/© A2/)).toBeInTheDocument()
  })

  it('navigation clavier (flèche droite) avance la slide', () => {
    render(<PhotoCarousel photos={photos} taxonName="Test" />)
    const group = screen.getByRole('group', { name: /photos de test/i })
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(screen.getByText(/© A2/)).toBeInTheDocument()
  })

  it('clic sur un dot saute à la photo correspondante', () => {
    render(<PhotoCarousel photos={photos} taxonName="Test" />)
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab')
    fireEvent.click(tabs[2])
    expect(screen.getByText(/© A3/)).toBeInTheDocument()
  })
})

describe('PhotoCarousel — lightbox + recadrage (story 18-40, AC1/AC2)', () => {
  it('image inline recentrée object-center (plus object-[center_top]) (AC1)', () => {
    render(<PhotoCarousel photos={[photo()]} taxonName="Lutra lutra" />)
    const img = screen.getByAltText('Photo de Lutra lutra')
    expect(img).toHaveClass('object-cover', 'object-center')
    expect(img).not.toHaveClass('object-[center_top]')
  })

  it('image enveloppée dans un déclencheur accessible nommant le taxon (AC2)', () => {
    render(<PhotoCarousel photos={[photo()]} taxonName="Lutra lutra" />)
    const trigger = screen.getByRole('button', { name: /agrandir la photo de lutra lutra/i })
    expect(trigger.tagName).toBe('BUTTON')
    // L'image inline est bien un descendant du déclencheur.
    expect(within(trigger).getByAltText('Photo de Lutra lutra')).toBeInTheDocument()
    // Fermée par défaut : pas de lightbox tant qu'on n'a pas cliqué (AC3).
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('icône d\'agrandissement Maximize2 héritée via PhotoSlide (story 18-44, AC6)', () => {
    render(<PhotoCarousel photos={[photo()]} taxonName="Lutra lutra" />)
    const trigger = screen.getByRole('button', { name: /agrandir la photo de lutra lutra/i })
    const icon = trigger.querySelector('span[aria-hidden="true"]')
    expect(icon).toBeTruthy()
    expect(icon).toHaveClass('pointer-events-none')
    expect(icon).not.toHaveClass('opacity-0')
  })
})

describe('PhotoCarousel — robustesse runtime (D8)', () => {
  it('une photo en erreur est retirée, la suivante reste affichée', () => {
    const photos = [photo({ url: 'u1', author: 'A1' }), photo({ url: 'u2', author: 'A2' })]
    render(<PhotoCarousel photos={photos} taxonName="Test" />)
    // L'image courante (u1) échoue → retirée ; u2 devient la seule vivante.
    const img = screen.getByAltText('Photo de Test')
    fireEvent.error(img)
    expect(screen.getByText(/© A2/)).toBeInTheDocument()
    // Plus qu'une photo vivante → contrôles disparus.
    expect(screen.queryByRole('button', { name: /photo suivante/i })).not.toBeInTheDocument()
  })

  it('toutes les photos en erreur → état sans-photo digne, jamais d\'icône brisée', () => {
    const photos = [photo({ url: 'u1' })]
    render(<PhotoCarousel photos={photos} taxonName="Test" />)
    fireEvent.error(screen.getByAltText('Photo de Test'))
    expect(screen.getByRole('img', { name: /aucune photo disponible/i })).toBeInTheDocument()
    expect(screen.queryByAltText('Photo de Test')).not.toBeInTheDocument()
  })
})
