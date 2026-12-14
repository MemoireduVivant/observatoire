// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `EnfantsPhotoCarousel` (story 18-24, AC2/AC3/AC4/AC5/AC6/AC7).
 *
 * Carrousel demi-page « galerie des espèces filles » : modèle de slide ENRICHI
 * (identité espèce par-slide) + légende cliquable → `/espece/[cd_ref]` + micro-label
 * « N illustrées sur M ». Mécanique (dots, clavier, dead-URL, état vide) reprise de
 * `PhotoCarousel`. `next/link` mocké en `<a>` (miroir `FicheTaxonLink.test`) ;
 * lucide réel (svg jsdom OK, comme `PhotoCarousel.test`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import EnfantsPhotoCarousel from '../EnfantsPhotoCarousel'
import type { EspeceEnfantMedia } from '@/hooks/useEnfantsMedia'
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

function espece(over: Partial<EspeceEnfantMedia> = {}): EspeceEnfantMedia {
  return {
    cdRef: 1882,
    nom: 'Pisaure admirable',
    nomValide: 'Pisaura mirabilis',
    nbObs: 1234,
    photo: photo(),
    ...over,
  }
}

describe('EnfantsPhotoCarousel — navigation multi-espèces (AC2)', () => {
  const especes = [
    espece({ cdRef: 1, nom: 'Espèce Un', nomValide: 'Aaa aaa', photo: photo({ url: 'u1', author: 'A1' }) }),
    espece({ cdRef: 2, nom: 'Espèce Deux', nomValide: 'Bbb bbb', photo: photo({ url: 'u2', author: 'A2' }) }),
    espece({ cdRef: 3, nom: 'Espèce Trois', nomValide: 'Ccc ccc', photo: photo({ url: 'u3', author: 'A3' }) }),
  ]

  it('rend une image + prev/next + un dot par espèce', () => {
    render(<EnfantsPhotoCarousel especes={especes} nbEspecesTotal={3} />)
    // Série `backlog-noms-fr` (D-N1) : l'`alt` nomme l'espèce par son nom français.
    expect(screen.getByAltText('Photo de Espèce Un')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /photo précédente/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /photo suivante/i })).toBeInTheDocument()
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab')
    expect(tabs).toHaveLength(3)
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('next change l\'espèce affichée (nom + image)', () => {
    render(<EnfantsPhotoCarousel especes={especes} nbEspecesTotal={3} />)
    expect(screen.getByAltText('Photo de Espèce Un')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /photo suivante/i }))
    expect(screen.getByAltText('Photo de Espèce Deux')).toBeInTheDocument()
    expect(screen.getByText('Espèce Deux')).toBeInTheDocument()
  })

  it('navigation clavier (flèche droite) avance la slide', () => {
    render(<EnfantsPhotoCarousel especes={especes} nbEspecesTotal={3} />)
    const group = screen.getByRole('group')
    fireEvent.keyDown(group, { key: 'ArrowRight' })
    expect(screen.getByAltText('Photo de Espèce Deux')).toBeInTheDocument()
  })
})

describe('EnfantsPhotoCarousel — légende cliquable (AC3)', () => {
  it('vern présent → vern + binôme, lien /espece/[cd_ref] + aria-label', () => {
    render(<EnfantsPhotoCarousel especes={[espece({ cdRef: 1882 })]} nbEspecesTotal={1} />)
    const link = screen.getByRole('link', { name: 'Voir la fiche de Pisaure admirable' })
    expect(link).toHaveAttribute('href', '/espece/1882')
    expect(within(link).getByText('Pisaure admirable')).toBeInTheDocument()
    expect(within(link).getByText('Pisaura mirabilis')).toBeInTheDocument()
  })

  it('vern absent (nom null) → binôme seul, aria-label sur le binôme', () => {
    render(
      <EnfantsPhotoCarousel
        especes={[espece({ cdRef: 60585, nom: null, nomValide: 'Bufo bufo' })]}
        nbEspecesTotal={1}
      />
    )
    const link = screen.getByRole('link', { name: 'Voir la fiche de Bufo bufo' })
    expect(link).toHaveAttribute('href', '/espece/60585')
    expect(within(link).getByText('Bufo bufo')).toBeInTheDocument()
  })

  it('vern égal au binôme (réponse en cache d’avant la série) → binôme seul (pas de doublon)', () => {
    // Avant la série `backlog-noms-fr`, la route renvoyait nom = COALESCE(vern, nom_valide) :
    // une réponse encore en cache porte nom === nomValide, rendu une seule fois.
    render(
      <EnfantsPhotoCarousel
        especes={[espece({ cdRef: 7, nom: 'Bufo bufo', nomValide: 'Bufo bufo' })]}
        nbEspecesTotal={1}
      />
    )
    const link = screen.getByRole('link', { name: 'Voir la fiche de Bufo bufo' })
    expect(within(link).getAllByText('Bufo bufo')).toHaveLength(1)
  })
})

describe('EnfantsPhotoCarousel — attribution inchangée (AC4)', () => {
  it('rend © Auteur · Licence · lien iNaturalist', () => {
    render(<EnfantsPhotoCarousel especes={[espece()]} nbEspecesTotal={1} />)
    expect(screen.getByText(/© Jean Dupont/)).toBeInTheDocument()
    expect(screen.getByText(/CC BY-NC-SA/)).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /iNaturalist/i })
    expect(link).toHaveAttribute('href', 'https://www.inaturalist.org/photos/1')
  })
})

describe('EnfantsPhotoCarousel — micro-label N/M (AC5)', () => {
  it('N < M → « X espèces illustrées sur M »', () => {
    render(
      <EnfantsPhotoCarousel
        especes={[espece({ cdRef: 1, photo: photo({ url: 'u1' }) }), espece({ cdRef: 2, photo: photo({ url: 'u2' }) })]}
        nbEspecesTotal={5}
      />
    )
    expect(screen.getByText(/2 espèces illustrées sur 5/)).toBeInTheDocument()
  })

  it('N === M → « M espèces » (pas de « illustrées sur »)', () => {
    render(
      <EnfantsPhotoCarousel
        especes={[espece({ cdRef: 1, photo: photo({ url: 'u1' }) }), espece({ cdRef: 2, photo: photo({ url: 'u2' }) })]}
        nbEspecesTotal={2}
      />
    )
    expect(screen.getByText('2 espèces')).toBeInTheDocument()
    expect(screen.queryByText(/illustrées sur/)).not.toBeInTheDocument()
  })

  it('accord singulier : 1 espèce illustrée sur M', () => {
    render(<EnfantsPhotoCarousel especes={[espece()]} nbEspecesTotal={4} />)
    expect(screen.getByText(/1 espèce illustrée sur 4/)).toBeInTheDocument()
  })
})

describe('EnfantsPhotoCarousel — lightbox + crédit aligné (story 18-40, AC1/AC2/AC7/AC8)', () => {
  it('image inline recentrée object-center + déclencheur accessible (AC1/AC2)', () => {
    render(<EnfantsPhotoCarousel especes={[espece({ nomValide: 'Pisaura mirabilis' })]} nbEspecesTotal={1} />)
    const img = screen.getByAltText('Photo de Pisaure admirable')
    expect(img).toHaveClass('object-cover', 'object-center')
    expect(img).not.toHaveClass('object-[center_top]')
    const trigger = screen.getByRole('button', { name: /agrandir la photo de pisaure admirable/i })
    expect(trigger.tagName).toBe('BUTTON')
    expect(within(trigger).getByAltText('Photo de Pisaure admirable')).toBeInTheDocument()
    // Icône d'agrandissement Maximize2 héritée via PhotoSlide (story 18-44, AC6).
    const icon = trigger.querySelector('span[aria-hidden="true"]')
    expect(icon).toBeTruthy()
    expect(icon).toHaveClass('pointer-events-none')
    expect(icon).not.toHaveClass('opacity-0')
  })

  it('légende + crédit dans un conteneur flex flex-wrap items-baseline justify-between (AC7)', () => {
    render(<EnfantsPhotoCarousel especes={[espece()]} nbEspecesTotal={1} />)
    const credit = screen.getByText(/© Jean Dupont/).closest('figcaption') as HTMLElement
    const container = credit.parentElement as HTMLElement
    expect(container).toHaveClass('flex', 'flex-wrap', 'items-baseline', 'justify-between')
  })

  it('truncate déplacé sur le bloc crédit (min-w-0 shrink truncate), nom non tronqué (AC8)', () => {
    render(<EnfantsPhotoCarousel especes={[espece()]} nbEspecesTotal={1} />)
    const credit = screen.getByText(/© Jean Dupont/).closest('figcaption') as HTMLElement
    expect(credit).toHaveClass('min-w-0', 'shrink', 'truncate')
  })

  it('le nom reste un FicheTaxonLink (href + ?from= inchangés) (AC7)', () => {
    render(
      <EnfantsPhotoCarousel
        especes={[espece({ cdRef: 1882 })]}
        nbEspecesTotal={1}
        fromHref="/territoire/com/80001"
      />
    )
    const link = screen.getByRole('link', { name: 'Voir la fiche de Pisaure admirable' })
    expect(link).toHaveAttribute('href', '/espece/1882?from=%2Fterritoire%2Fcom%2F80001')
  })
})

describe('EnfantsPhotoCarousel — état vide + robustesse runtime (AC6)', () => {
  it('especes vides → état sans-photo digne, pas de micro-label', () => {
    render(<EnfantsPhotoCarousel especes={[]} nbEspecesTotal={0} />)
    expect(screen.getByRole('img', { name: /aucune photo/i })).toBeInTheDocument()
    expect(screen.queryByText(/espèces? illustrée/)).not.toBeInTheDocument()
  })

  it('une URL morte retire la slide, la suivante reste affichée', () => {
    const especes = [
      espece({ cdRef: 1, nom: null, nomValide: 'Aaa aaa', photo: photo({ url: 'u1', author: 'A1' }) }),
      espece({ cdRef: 2, nom: null, nomValide: 'Bbb bbb', photo: photo({ url: 'u2', author: 'A2' }) }),
    ]
    render(<EnfantsPhotoCarousel especes={especes} nbEspecesTotal={2} />)
    fireEvent.error(screen.getByAltText('Photo de Aaa aaa'))
    expect(screen.getByAltText('Photo de Bbb bbb')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /photo suivante/i })).not.toBeInTheDocument()
  })

  it('toutes les URLs mortes → état sans-photo digne', () => {
    render(<EnfantsPhotoCarousel especes={[espece({ nom: null, nomValide: 'Aaa aaa', photo: photo({ url: 'u1' }) })]} nbEspecesTotal={1} />)
    fireEvent.error(screen.getByAltText('Photo de Aaa aaa'))
    expect(screen.getByRole('img', { name: /aucune photo/i })).toBeInTheDocument()
    expect(screen.queryByAltText('Photo de Aaa aaa')).not.toBeInTheDocument()
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la route sert le `nom_vern` TaxRef BRUT, une LISTE.
 * La légende, l'`alt` et le nom accessible nomment l'espèce par `nomFrancaisEspece` (D-N4), le
 * latin en second et en italique ; sans nom français, le latin seul, une fois, en italique.
 */
describe('EnfantsPhotoCarousel — noms français (backlog-noms-fr)', () => {
  it('« Citron » en légende, *Gonepteryx rhamni* en italique dessous, jamais la liste brute', () => {
    render(
      <EnfantsPhotoCarousel
        especes={[espece({ cdRef: 54383, nom: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nomValide: 'Gonepteryx rhamni' })]}
        nbEspecesTotal={1}
      />,
    )
    const link = screen.getByRole('link', { name: 'Voir la fiche de Citron' })
    expect(within(link).getByText('Citron')).toBeInTheDocument()
    expect(within(link).getByText('Gonepteryx rhamni')).toHaveClass('italic')
    expect(screen.getByAltText('Photo de Citron')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Limon|\(Le\)/)
  })

  it('espèce sans nom français : le latin seul, une fois, en italique', () => {
    render(<EnfantsPhotoCarousel especes={[espece({ cdRef: 9, nom: null, nomValide: 'Xus yus' })]} nbEspecesTotal={1} />)
    const link = screen.getByRole('link', { name: 'Voir la fiche de Xus yus' })
    const noms = within(link).getAllByText('Xus yus')
    expect(noms).toHaveLength(1)
    expect(noms[0]).toHaveClass('italic')
  })
})
