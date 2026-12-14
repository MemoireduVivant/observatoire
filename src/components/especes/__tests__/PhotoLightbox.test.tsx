// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `PhotoLightbox` + déclencheur `PhotoSlide` + helper pur `toOriginalUrl`
 * (story 18-40 + 18-44).
 *
 * Couvre : lightbox fermée par défaut, ouverture au déclencheur, fermeture
 * Escape/backdrop/croix, focus restitué, substitution d'URL `/medium.`→`/original.`
 * + fallback `onError`, backdrop flouté, crédit lisible + lien iNaturalist.
 *
 * 18-44 : portal (`createPortal(document.body)`, AC1), navigation ←/→ ne ferme
 * pas la lightbox + handler ciblé non-global (AC2/AC9), backdrop voile + flou de
 * page + fallback no-blur sous reduced-motion (AC3/AC5), blur-du-cliché conservé
 * (AC4), icône `Maximize2` persistante non-imbriquée traversée par le clic (AC6/AC7).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PhotoLightbox, PhotoSlide, toOriginalUrl } from '../PhotoLightbox'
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

describe('toOriginalUrl — pure', () => {
  it('substitue le jeton de taille medium → original', () => {
    expect(toOriginalUrl('https://x/photos/1/medium.jpg')).toBe('https://x/photos/1/original.jpg')
  })
  it('no-op si pas de jeton /medium. (photos *-nd déjà en original)', () => {
    expect(toOriginalUrl('https://x/photos/1/original.jpg')).toBe('https://x/photos/1/original.jpg')
  })
})

describe('PhotoSlide — déclencheur accessible (AC2)', () => {
  it('rend un <button> avec aria-label nommant le taxon, lightbox fermée par défaut', () => {
    render(
      <PhotoSlide photo={photo()} alt="Photo de Parus major" triggerLabel="Agrandir la photo de Parus major" onError={() => {}} />
    )
    const trigger = screen.getByRole('button', { name: 'Agrandir la photo de Parus major' })
    expect(trigger.tagName).toBe('BUTTON')
    // Fermée par défaut : aucune lightbox rendue (AC3).
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('image inline porte object-cover object-center (AC1) et conserve onError (AC9)', () => {
    const onError = vi.fn()
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={onError} />)
    const img = screen.getByAltText('Photo de X')
    expect(img).toHaveClass('object-cover', 'object-center')
    expect(img).not.toHaveClass('object-[center_top]')
    fireEvent.error(img)
    expect(onError).toHaveBeenCalledOnce()
  })
})

describe('PhotoSlide → PhotoLightbox — ouverture / fermeture (AC3/AC4)', () => {
  it('activation du déclencheur ouvre role="dialog" ; Escape ferme', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de X' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('clic sur le backdrop ferme la lightbox', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de X' }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('la croix de fermeture ferme la lightbox', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de X' }))
    fireEvent.click(screen.getByRole('button', { name: /fermer la photo/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('focus restitué au déclencheur à la fermeture (returnFocus)', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    const trigger = screen.getByRole('button', { name: 'Agrandir la photo de X' })
    trigger.focus()
    fireEvent.click(trigger)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(trigger).toHaveFocus()
  })
})

describe('PhotoLightbox — portal vers document.body (AC1)', () => {
  it('la lightbox est montée hors du sous-arbre du carrousel (createPortal document.body)', () => {
    const { container } = render(
      <PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de X' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeInTheDocument()
    // Portée : le dialog n'est PLUS dans le container du composant (échappe au
    // stacking context d'une `.modern-card` parente) — il vit dans document.body.
    expect(container.contains(dialog)).toBe(false)
    expect(document.body.contains(dialog)).toBe(true)
  })
})

describe('PhotoLightbox — navigation ←/→ en lightbox (AC2/AC9)', () => {
  it('←/→ ne ferment pas la lightbox et ne bubblent pas au handler de navigation parent', () => {
    const parentKeyDown = vi.fn()
    render(
      <div onKeyDown={parentKeyDown}>
        <PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />
      </div>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de X' }))
    const dialog = screen.getByRole('dialog')
    // ⚠️ Piège React : les events bubblent le long de l'arbre REACT (pas DOM) — ils
    // traversent le portal. Un handler ciblé ArrowLeft/Right doit donc stopper la
    // remontée vers le `onKeyDown` de navigation du carrousel (qui changerait la
    // slide → remontée de PhotoSlide → fermeture brutale).
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    expect(parentKeyDown).not.toHaveBeenCalled()
    // La lightbox reste ouverte après les flèches.
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // Escape (listener document) reste fonctionnel.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('le handler clavier est CIBLÉ (non-global) : une touche non-flèche bubble au parent', () => {
    const parentKeyDown = vi.fn()
    render(
      <div onKeyDown={parentKeyDown}>
        <PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />
      </div>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de X' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'a' })
    // Pas un `stopPropagation` global : seules les flèches sont neutralisées.
    expect(parentKeyDown).toHaveBeenCalled()
  })
})

describe('PhotoLightbox — full-résolution + fallback (AC5)', () => {
  it('src = url original (medium → original) à l\'ouverture', () => {
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    const img = screen.getByAltText('Photo de X')
    expect(img).toHaveAttribute('src', 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/original.jpg')
  })

  it('onError rebascule silencieusement sur l\'url d\'origine (medium)', () => {
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    const img = screen.getByAltText('Photo de X')
    fireEvent.error(img)
    expect(img).toHaveAttribute('src', 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/medium.jpg')
  })
})

describe('PhotoLightbox — backdrop : flou transparent + cliché flou (AC3/AC4, 18-45)', () => {
  it('flou de page (backdrop-blur-md) SANS teinte sombre sur l\'overlay', () => {
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    // Overlay portal dans document.body → query globale.
    const overlay = document.querySelector('.backdrop-blur-md')
    expect(overlay).toBeInTheDocument()
    // 18-45 — flou transparent : plus AUCUNE teinte noire (ni /50 ni /75) en mode flou.
    expect(overlay).not.toHaveClass('bg-black/50')
    expect(document.querySelector('.bg-black\\/50')).toBeNull()
    expect(document.querySelector('.bg-black\\/75')).toBeNull()
  })

  it('le blur-du-cliché AC6 18-40 est conservé (couche distincte du flou de page)', () => {
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    const blur = document.querySelector('img.blur-2xl')
    expect(blur).toBeInTheDocument()
    expect(blur).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('PhotoLightbox — fallback no-blur sous prefers-reduced-motion (AC5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reduced-motion → pas de backdrop-blur (voile sombre seul, sens préservé à 80 %)', () => {
    // `usePrefersReducedMotion` lit `window.matchMedia` ; on simule le réglage OS actif.
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })
    )
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    expect(document.querySelector('.backdrop-blur-md')).toBeNull()
    // Le voile sombre reste présent (le contexte « est encore là »).
    expect(document.querySelector('.bg-black\\/50')).toBeInTheDocument()
  })
})

describe('PhotoSlide — icône Maximize2 persistante non-imbriquée (AC6/AC7)', () => {
  it('icône en <span aria-hidden pointer-events-none> DANS l\'unique <button>, persistante (jamais opacity-0)', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    const trigger = screen.getByRole('button', { name: 'Agrandir la photo de X' })
    const span = trigger.querySelector('span[aria-hidden="true"]')
    expect(span).toBeTruthy()
    expect(span).toHaveClass('pointer-events-none')
    // Découvrable sur tactile : jamais masquée au repos.
    expect(span).not.toHaveClass('opacity-0')
    // L'icône lucide est rendue dans le span.
    expect(span?.querySelector('svg')).toBeTruthy()
  })

  it('un seul <button> + un seul aria-haspopup="dialog" (pas de bouton imbriqué)', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(document.querySelectorAll('[aria-haspopup="dialog"]')).toHaveLength(1)
  })

  it('le clic sur l\'icône traverse vers le bouton parent et ouvre la lightbox', () => {
    render(<PhotoSlide photo={photo()} alt="Photo de X" triggerLabel="Agrandir la photo de X" onError={() => {}} />)
    const trigger = screen.getByRole('button', { name: 'Agrandir la photo de X' })
    const span = trigger.querySelector('span[aria-hidden="true"]') as HTMLElement
    fireEvent.click(span)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('PhotoLightbox — navigation plein écran multi-photos (18-45)', () => {
  const slides = [
    { photo: photo({ url: 'https://x/photos/1/medium.jpg', author: 'Alice' }), alt: 'Photo 1' },
    { photo: photo({ url: 'https://x/photos/2/medium.jpg', author: 'Bob' }), alt: 'Photo 2' },
    { photo: photo({ url: 'https://x/photos/3/medium.jpg', author: 'Carol' }), alt: 'Photo 3' },
  ]

  it('rend les flèches précédent/suivant + le compteur de position quand slides > 1', () => {
    render(<PhotoLightbox slides={slides} index={0} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Photo précédente' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Photo suivante' })).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    // La photo affichée est bien la diapo d'entrée (index 0).
    expect(screen.getByAltText('Photo 1')).toHaveAttribute('src', 'https://x/photos/1/original.jpg')
  })

  it('clic « suivant » change la photo affichée (alt + src haute déf de la nouvelle diapo)', () => {
    render(<PhotoLightbox slides={slides} index={0} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Photo suivante' }))
    expect(screen.getByAltText('Photo 2')).toHaveAttribute('src', 'https://x/photos/2/original.jpg')
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    // Le crédit suit la diapo courante.
    expect(screen.getByText(/© Bob/)).toBeInTheDocument()
  })

  it('clic « précédent » depuis l\'index 0 boucle sur la dernière photo (modulo)', () => {
    render(<PhotoLightbox slides={slides} index={0} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Photo précédente' }))
    expect(screen.getByAltText('Photo 3')).toBeInTheDocument()
    expect(screen.getByText('3 / 3')).toBeInTheDocument()
  })

  it('les flèches clavier ←/→ naviguent en lightbox (sans la fermer)', () => {
    render(<PhotoLightbox slides={slides} index={0} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(screen.getByAltText('Photo 2')).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    expect(screen.getByAltText('Photo 1')).toBeInTheDocument()
    // La lightbox reste ouverte.
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('mono-photo (sans slides) → aucune flèche ni compteur', () => {
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Photo précédente' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Photo suivante' })).not.toBeInTheDocument()
  })

  it('ouvre la lightbox à l\'index de la diapo cliquée via PhotoSlide', () => {
    render(
      <PhotoSlide
        photo={slides[1].photo}
        alt={slides[1].alt}
        triggerLabel="Agrandir la photo de Bob"
        onError={() => {}}
        slides={slides}
        index={1}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Agrandir la photo de Bob' }))
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    // L'image inline ET la lightbox portent alt="Photo 2" → on cible la version haute
    // déf de la lightbox (substitution medium → original).
    const enlarged = screen
      .getAllByAltText('Photo 2')
      .find((img) => img.getAttribute('src') === 'https://x/photos/2/original.jpg')
    expect(enlarged).toBeTruthy()
  })
})

describe('PhotoLightbox — crédit + lien iNaturalist lisibles (AC10)', () => {
  it('crédit ≥ text-sm + lien source_url (target=_blank, rel, nom accessible)', () => {
    render(<PhotoLightbox photo={photo()} alt="Photo de X" onClose={() => {}} />)
    const banner = screen.getByText(/© Jean Dupont/).closest('figcaption')
    expect(banner).toHaveClass('text-sm')
    const link = screen.getByRole('link', { name: /iNaturalist/i })
    expect(link).toHaveAttribute('href', 'https://www.inaturalist.org/photos/1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('source_url absent → crédit affiché sans lien mort', () => {
    render(<PhotoLightbox photo={photo({ source_url: null })} alt="Photo de X" onClose={() => {}} />)
    expect(screen.getByText(/© Jean Dupont/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /iNaturalist/i })).not.toBeInTheDocument()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 28-1.5 — GARDE D'UNITÉ DE HAUTEUR (cliquet, PAS une preuve de layout)
// ─────────────────────────────────────────────────────────────────────────────

/** Classes ET styles inline de tout l'arbre rendu, aplatis (patron Sidebar.test.tsx:1397). */
function toutesLesClasses(container: HTMLElement): string {
  return Array.from(container.querySelectorAll<HTMLElement>('*'))
    .map(el => `${el.getAttribute('class') ?? ''} ${el.getAttribute('style') ?? ''}`)
    .join(' ')
}

describe('28-1.5 — plus aucune hauteur en vh dans la lightbox', () => {
  const slides = [
    { photo: photo({ url: 'https://x/photos/1/medium.jpg', author: 'Alice' }), alt: 'Photo 1' },
    { photo: photo({ url: 'https://x/photos/2/medium.jpg', author: 'Bob' }), alt: 'Photo 2' },
  ]

  /**
   * ⚠️ jsdom ne calcule aucun layout : ce test verrouille l'UNITÉ, pas l'EFFET (rituel `[MANUEL]`,
   * AC5). Sur iOS Safari, la croix de fermeture est positionnée par rapport au conteneur dont la
   * hauteur est celle de son CONTENU : plafonner la figure en `80dvh` au lieu de l'unité de
   * viewport historique la remonte dans la zone visible. C'est la conversion qui déplace
   * réellement des pixels.
   *
   * ⚠️ Motif `/(?<![dsl])vh\b/`, PAS `/\[\d+vh\]/` (revue adverse 2026-09-05) : ce dernier exige
   * un chiffre collé au crochet ouvrant et laisse donc passer `max-h-[90.5vh]`,
   * `h-[calc(100vh-4rem)]`, `h-[min(90vh,600px)]` et `[height:90vh]` — les formes par lesquelles
   * la régression reviendrait. Le lookbehind exclut `dvh`/`svh`/`lvh` par leur PRÉFIXE (le motif
   * `/vh\]/` de `Sidebar.test.tsx`, lui, matcherait `[80dvh]`, c'est-à-dire le correctif). Les
   * largeurs en `vw` sont hors d'atteinte du motif — non par une exception, mais parce que `vw`
   * n'est pas `vh`.
   */
  const MOTIF_VH_NU = /(?<![dsl])vh\b/
  /** `h-screen` compile en `height: 100vh` : même bug, invisible à tout motif `vh` littéral. */
  const MOTIF_H_SCREEN = /(^|[^a-z-])(min-|max-)?h-screen\b/

  it('aucune className de l\'arbre portalisé ne porte de littéral vh (AC2)', () => {
    render(<PhotoLightbox slides={slides} index={0} onClose={() => {}} />)

    // Témoins positifs : l'arbre est bien monté, croix ET contrôles de navigation compris —
    // c'est la raison invoquée du mode multi-photos, elle doit donc être vérifiée.
    expect(screen.getByLabelText('Fermer la photo agrandie')).toBeInTheDocument()
    expect(screen.getByLabelText('Photo précédente')).toBeInTheDocument()
    expect(screen.getByLabelText('Photo suivante')).toBeInTheDocument()

    // La lightbox est portalisée vers document.body : `container` seul serait vide.
    const classes = toutesLesClasses(document.body)

    // ⚠️ Positifs INDISPENSABLES : sans eux, supprimer purement et simplement les trois plafonds
    // laisse le négatif trivialement satisfait (mesuré en revue adverse) — et la lightbox n'a
    // alors plus AUCUNE borne de hauteur, ce qui est pire que le bug corrigé. Le témoin
    // `max-w-[90vw]` ne les remplace pas : il vit aussi sur la figcaption, donc il survit à la
    // disparition des trois `max-h-`.
    expect(classes).toMatch(/max-h-\[90dvh\]/)
    expect(classes).toMatch(/max-h-\[80dvh\]/)

    expect(classes).not.toMatch(MOTIF_VH_NU)
    expect(classes).not.toMatch(MOTIF_H_SCREEN)
    // Témoin de non-sur-mordage : la largeur en `vw` n'est PAS visée (les barres d'outils ne
    // rognent pas la largeur du viewport en portrait) et doit survivre au motif.
    expect(classes).toMatch(/\[90vw\]/)
  })

  it('le motif de garde mord sur les formes par lesquelles la régression revient (anti-tautologie)', () => {
    for (const regression of [
      'max-h-[80vh]',
      'max-h-[90.5vh]',
      'h-[calc(100vh-4rem)]',
      'h-[min(90vh,600px)]',
      '[height:90vh]',
      'max-height: 80vh',
    ]) {
      expect(regression).toMatch(MOTIF_VH_NU)
    }
    for (const legitime of ['max-h-[90dvh]', 'max-h-[80dvh]', 'h-[90svh]', 'h-[100lvh]', 'max-w-[90vw]']) {
      expect(legitime).not.toMatch(MOTIF_VH_NU)
    }
    expect('h-screen').toMatch(MOTIF_H_SCREEN)
    expect('max-h-[90dvh]').not.toMatch(MOTIF_H_SCREEN)
  })
})
