// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `FicheEnQuelquesMotsDuo` (Epic 16, story 16-10 — AC2/AC3/AC4/AC5/AC8).
 *
 * Le duo issu de la scission de l'ancien « En quelques mots » (13-5) en 2 stats
 * demi-écran : carte de répartition (`fiche.repartitionMonde`) + galerie photos
 * (`fiche.galeriePhotos`). Les hooks `useRepartition` / `useTaxonMedia` et les
 * enfants lourds (`RepartitionMondeMapClientLoader` MapLibre, `PhotoCarousel`)
 * sont mockés — on teste le LAYOUT (masquage par-stat + `getColSpan` résolu), pas
 * leur rendu interne.
 *
 * Pivot — les 4 combinaisons DATA (∅∅ / carte∅ / ∅photo / carte+photo) + la 5ᵉ
 * combinaison POLICY (1 clé retirée des slots résolus → l'autre pleine largeur
 * MÊME avec donnée présente) + l'anti-reflow (skeletons pendant le chargement).
 * Invariant transverse : le nom scientifique n'est JAMAIS rendu (AC3, il vit dans
 * le header de fiche).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const useRepartitionMock = vi.fn()
const useTaxonMediaMock = vi.fn()
const useEnfantsMediaMock = vi.fn()

vi.mock('@/hooks/useRepartition', () => ({
  useRepartition: (...args: unknown[]) => useRepartitionMock(...args),
}))
vi.mock('@/hooks/useTaxonMedia', () => ({
  useTaxonMedia: (...args: unknown[]) => useTaxonMediaMock(...args),
}))
vi.mock('@/hooks/useEnfantsMedia', () => ({
  useEnfantsMedia: (...args: unknown[]) => useEnfantsMediaMock(...args),
}))
// `EnfantsPhotoCarousel` mocké pour isoler le LAYOUT (branchement taxon-only).
vi.mock('../EnfantsPhotoCarousel', () => ({
  default: ({ especes, nbEspecesTotal }: { especes: unknown[]; nbEspecesTotal: number }) => (
    <div data-testid="enfants-carousel" data-count={especes.length} data-total={nbEspecesTotal} />
  ),
}))
vi.mock('../RepartitionMondeMapClientLoader', () => ({
  default: ({ nbPays }: { nbPays: number }) => (
    <div data-testid="repartition-monde-map" data-nb-pays={nbPays} />
  ),
}))
// `PhotoCarousel` mocké pour isoler le LAYOUT, MAIS on garde le vrai `EtatSansPhoto`
// (cadre état-vide réel) pour vérifier son ratio `aspect-[3/2]` (gémellité, story 18-19).
vi.mock('../PhotoCarousel', async (importActual) => {
  const actual = await importActual<typeof import('../PhotoCarousel')>()
  return {
    default: ({ photos, taxonName }: { photos: unknown[]; taxonName: string }) => (
      <div data-testid="photo-carousel" data-count={photos.length} data-name={taxonName} />
    ),
    EtatSansPhoto: actual.EtatSansPhoto,
  }
})

import FicheEnQuelquesMotsDuo, {
  KEY_REPARTITION_MONDE,
  KEY_GALERIE_PHOTOS,
} from '../FicheEnQuelquesMotsDuo'

const TARGET = { kind: 'espece', cdRef: 60630 } as const
const NOM = 'Lutra lutra'
const BOTH_KEYS = [KEY_REPARTITION_MONDE, KEY_GALERIE_PHOTOS]

function setHooks(opts: {
  rep?: Partial<{ pays: unknown[]; nbPays: number; loading: boolean; error: string | null }>
  media?: Partial<{ photos: unknown[]; loading: boolean; error: string | null }>
  enfants?: Partial<{ especes: unknown[]; nbEspecesTotal: number; loading: boolean; error: string | null }>
} = {}) {
  useRepartitionMock.mockReturnValue({ pays: [], nbPays: 0, loading: false, error: null, ...opts.rep })
  useTaxonMediaMock.mockReturnValue({ photos: [], loading: false, error: null, ...opts.media })
  useEnfantsMediaMock.mockReturnValue({
    especes: [],
    nbEspecesTotal: 0,
    loading: false,
    error: null,
    ...opts.enfants,
  })
}

const map = () => screen.queryByLabelText('Section Répartition mondiale')
const gallery = () => screen.queryByLabelText('Section En images')
// Cadres état-vide jumeaux (story 18-19) — rendus en DUO quand une donnée manque.
const mapEmpty = () => screen.queryByLabelText('Répartition mondiale indisponible pour ce taxon')
const galleryEmpty = () => screen.queryByLabelText('Aucune photo disponible pour ce taxon')

beforeEach(() => {
  useRepartitionMock.mockReset()
  useTaxonMediaMock.mockReset()
  useEnfantsMediaMock.mockReset()
})

describe('FicheEnQuelquesMotsDuo — DATA en DUO : état-vide symétrique (story 18-19, AC6)', () => {
  it('carte + photo : 2 stats côte à côte (chacune mi-largeur, PAS lg:col-span-2)', () => {
    setHooks({ rep: { nbPays: 2, pays: [{ c: 'FR' }, { c: 'BE' }] }, media: { photos: [{ url: 'u1' }] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
    // pair → mi-largeur : col-span-1 sans le passage pleine largeur
    expect(map()).toHaveClass('col-span-1')
    expect(map()).not.toHaveClass('lg:col-span-2')
    expect(gallery()).not.toHaveClass('lg:col-span-2')
    expect(screen.getByTestId('repartition-monde-map')).toHaveAttribute('data-nb-pays', '2')
    expect(screen.getByTestId('photo-carousel')).toHaveAttribute('data-count', '1')
    // AC3 : le nom scientifique n'est jamais rendu en clair
    expect(screen.queryByText(NOM)).not.toBeInTheDocument()
  })

  it('duo, photos=[] : galerie en CADRE ÉTAT-VIDE jumeau (PAS masquée), carte en contenu réel', () => {
    setHooks({ rep: { nbPays: 3 }, media: { photos: [] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    // Les DEUX sections restent présentes et jumelles (mi-largeur), gémellité 18-19.
    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
    expect(map()).not.toHaveClass('lg:col-span-2')
    expect(gallery()).not.toHaveClass('lg:col-span-2')
    // Carte : contenu réel ; galerie : cadre état-vide (EtatSansPhoto réel).
    expect(screen.getByTestId('repartition-monde-map')).toHaveAttribute('data-nb-pays', '3')
    expect(screen.queryByTestId('photo-carousel')).not.toBeInTheDocument()
    expect(galleryEmpty()).toBeInTheDocument()
  })

  it('duo, nbPays=0 : carte en CADRE ÉTAT-VIDE jumeau (PAS masquée), galerie en contenu réel', () => {
    setHooks({ rep: { nbPays: 0 }, media: { photos: [{ url: 'u1' }] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
    expect(map()).not.toHaveClass('lg:col-span-2')
    expect(gallery()).not.toHaveClass('lg:col-span-2')
    // Galerie : contenu réel ; carte : cadre état-vide (CarteEtatVide).
    expect(screen.getByTestId('photo-carousel')).toHaveAttribute('data-count', '1')
    expect(screen.queryByTestId('repartition-monde-map')).not.toBeInTheDocument()
    expect(mapEmpty()).toBeInTheDocument()
  })

  it('duo, ∅∅ : deux cadres état-vide jumeaux (gémellité, pas de return null en duo)', () => {
    setHooks({ rep: { nbPays: 0 }, media: { photos: [] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
    expect(mapEmpty()).toBeInTheDocument()
    expect(galleryEmpty()).toBeInTheDocument()
    expect(screen.queryByTestId('repartition-monde-map')).not.toBeInTheDocument()
    expect(screen.queryByTestId('photo-carousel')).not.toBeInTheDocument()
  })

  it('gémellité : les 2 cadres état-vide portent le même ratio aspect-[3/2]', () => {
    setHooks({ rep: { nbPays: 0 }, media: { photos: [] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    expect(mapEmpty()).toHaveClass('aspect-[3/2]')
    expect(galleryEmpty()).toHaveClass('aspect-[3/2]')
  })
})

describe('FicheEnQuelquesMotsDuo — DATA en SOLO : masquage franc (story 18-19, AC6)', () => {
  it('solo (carte seule exposée), nbPays=0 : masquage FRANC (rien rendu, pas de cadre orphelin)', () => {
    setHooks({ rep: { nbPays: 0 }, media: { photos: [{ url: 'u1' }] } })
    const { container } = render(
      <FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={[KEY_REPARTITION_MONDE]} />,
    )

    expect(container).toBeEmptyDOMElement()
    expect(mapEmpty()).not.toBeInTheDocument()
  })

  it('solo (galerie seule exposée), photos=[] : masquage FRANC (rien rendu, pas de cadre orphelin)', () => {
    setHooks({ rep: { nbPays: 4 }, media: { photos: [] } })
    const { container } = render(
      <FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={[KEY_GALERIE_PHOTOS]} />,
    )

    expect(container).toBeEmptyDOMElement()
    expect(galleryEmpty()).not.toBeInTheDocument()
  })

  it('solo (carte seule exposée) avec donnée : pleine largeur, contenu réel', () => {
    setHooks({ rep: { nbPays: 5 }, media: { photos: [] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={[KEY_REPARTITION_MONDE]} />)

    expect(map()).toBeInTheDocument()
    expect(map()).toHaveClass('lg:col-span-2')
    expect(screen.getByTestId('repartition-monde-map')).toHaveAttribute('data-nb-pays', '5')
  })

  it('∅∅ en solo (une seule exposée, vide) : return null (jamais de demi-case orpheline)', () => {
    setHooks({ rep: { nbPays: 0 }, media: { photos: [] } })
    const { container } = render(
      <FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={[KEY_REPARTITION_MONDE]} />,
    )
    expect(container).toBeEmptyDOMElement()
  })
})

describe('FicheEnQuelquesMotsDuo — 5ᵉ combinaison POLICY (masquage admin, AC5)', () => {
  it('galerie retirée des slots résolus → carte SEULE pleine largeur MÊME avec photo disponible', () => {
    // Donnée présente sur les DEUX, mais l'admin a retiré galeriePhotos des slots résolus.
    setHooks({ rep: { nbPays: 4 }, media: { photos: [{ url: 'u1' }, { url: 'u2' }] } })
    render(
      <FicheEnQuelquesMotsDuo
        target={TARGET}
        nomScientifique={NOM}
        slotKeys={[KEY_REPARTITION_MONDE]}
      />,
    )

    expect(map()).toBeInTheDocument()
    expect(map()).toHaveClass('lg:col-span-2') // le duo se résout sur les SLOTS, pas la donnée
    expect(gallery()).not.toBeInTheDocument()
    expect(screen.queryByTestId('photo-carousel')).not.toBeInTheDocument()
    // AC7 : masquage policy FRANC — aucun cadre état-vide pour la stat retirée.
    expect(galleryEmpty()).not.toBeInTheDocument()
  })

  it('carte retirée des slots résolus → galerie SEULE pleine largeur MÊME avec pays disponibles', () => {
    setHooks({ rep: { nbPays: 4 }, media: { photos: [{ url: 'u1' }] } })
    render(
      <FicheEnQuelquesMotsDuo
        target={TARGET}
        nomScientifique={NOM}
        slotKeys={[KEY_GALERIE_PHOTOS]}
      />,
    )

    expect(gallery()).toBeInTheDocument()
    expect(gallery()).toHaveClass('lg:col-span-2')
    expect(map()).not.toBeInTheDocument()
    expect(screen.queryByTestId('repartition-monde-map')).not.toBeInTheDocument()
    // AC7 : masquage policy FRANC — aucun cadre état-vide pour la stat retirée.
    expect(mapEmpty()).not.toBeInTheDocument()
  })
})

describe('FicheEnQuelquesMotsDuo — anti-reflow pendant le chargement (D7)', () => {
  it('montre les skeletons (jamais l\'état vide) tant que les hooks chargent', () => {
    setHooks({ rep: { loading: true, nbPays: 0 }, media: { loading: true, photos: [] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    // Les 2 cartes sont présentes (réservent la place) avec leurs skeletons.
    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
    expect(screen.getByLabelText('Chargement de la répartition mondiale')).toBeInTheDocument()
    expect(screen.getByLabelText('Chargement des photos')).toBeInTheDocument()
    // Ni carte ni carrousel définitifs tant que ça charge.
    expect(screen.queryByTestId('repartition-monde-map')).not.toBeInTheDocument()
    expect(screen.queryByTestId('photo-carousel')).not.toBeInTheDocument()
  })
})

describe('FicheEnQuelquesMotsDuo — ordre des demi-pages = slotKeys (story 18-14, ordre admin)', () => {
  it('slotKeys [galerie, répartition] → En images rendu AVANT Répartition (ordre admin, pas JSX figé)', () => {
    setHooks({ rep: { nbPays: 2 }, media: { photos: [{ url: 'u1' }] } })
    const { rerender } = render(
      <FicheEnQuelquesMotsDuo
        target={TARGET}
        nomScientifique={NOM}
        slotKeys={[KEY_GALERIE_PHOTOS, KEY_REPARTITION_MONDE]}
      />,
    )
    // En images précède Répartition mondiale dans le DOM.
    expect(
      gallery()!.compareDocumentPosition(map()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // Ordre admin inverse → Répartition précède En images (rendu historique).
    rerender(
      <FicheEnQuelquesMotsDuo
        target={TARGET}
        nomScientifique={NOM}
        slotKeys={[KEY_REPARTITION_MONDE, KEY_GALERIE_PHOTOS]}
      />,
    )
    expect(
      map()!.compareDocumentPosition(gallery()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

describe('FicheEnQuelquesMotsDuo — défaut slotKeys (INV-E, aucune config admin)', () => {
  it('sans prop slotKeys, les 2 stats sont candidates (comportement registre brut)', () => {
    setHooks({ rep: { nbPays: 2 }, media: { photos: [{ url: 'u1' }] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} />)

    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
  })
})

// ─────────────── Story 18-24 — branchement galerie espèces filles (taxon-only) ───────────────

const TAXON_TARGET = { kind: 'taxon', rang: 'famille', cdRef: 184379 } as const
// Cadre état-vide jumeau de la galerie TAXON (story 18-24, AC6).
const enfantsEmpty = () =>
  screen.queryByLabelText("Aucune photo d'espèce disponible pour ce taxon")

describe('FicheEnQuelquesMotsDuo — galerie espèces filles TAXON (story 18-24, AC2/AC8)', () => {
  it('kind=taxon ⇒ moitié « En images » = EnfantsPhotoCarousel (PhotoCarousel jamais rendu)', () => {
    setHooks({ rep: { nbPays: 2 }, enfants: { especes: [{ cdRef: 1 }, { cdRef: 2 }], nbEspecesTotal: 7 } })
    render(<FicheEnQuelquesMotsDuo target={TAXON_TARGET} nomScientifique="Pisauridae" slotKeys={BOTH_KEYS} />)

    expect(gallery()).toBeInTheDocument()
    const carousel = screen.getByTestId('enfants-carousel')
    expect(carousel).toHaveAttribute('data-count', '2')
    expect(carousel).toHaveAttribute('data-total', '7')
    // Le carrousel espèce n'est pas monté pour un taxon.
    expect(screen.queryByTestId('photo-carousel')).not.toBeInTheDocument()
    // Le hook enfants reçoit la cible taxon ; le hook média espèce est au repos (null).
    expect(useEnfantsMediaMock).toHaveBeenCalledWith({ rang: 'famille', cdRef: 184379 })
    expect(useTaxonMediaMock).toHaveBeenCalledWith(null)
    // Layout duo conservé (mi-largeur, gémellité).
    expect(gallery()).not.toHaveClass('lg:col-span-2')
  })

  it('kind=espece ⇒ moitié « En images » = PhotoCarousel (EnfantsPhotoCarousel jamais monté, ISO AC8)', () => {
    setHooks({ rep: { nbPays: 2 }, media: { photos: [{ url: 'u1' }] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={BOTH_KEYS} />)

    expect(screen.getByTestId('photo-carousel')).toBeInTheDocument()
    expect(screen.queryByTestId('enfants-carousel')).not.toBeInTheDocument()
    // Le hook enfants est au repos (null) pour une espèce.
    expect(useEnfantsMediaMock).toHaveBeenCalledWith(null)
  })

  it('taxon, especes=[] en DUO ⇒ cadre état-vide jumeau au même aspect-[3/2] (duo non cassé)', () => {
    setHooks({ rep: { nbPays: 3 }, enfants: { especes: [], nbEspecesTotal: 0 } })
    render(<FicheEnQuelquesMotsDuo target={TAXON_TARGET} nomScientifique="Pisauridae" slotKeys={BOTH_KEYS} />)

    expect(map()).toBeInTheDocument()
    expect(gallery()).toBeInTheDocument()
    expect(gallery()).not.toHaveClass('lg:col-span-2')
    expect(screen.queryByTestId('enfants-carousel')).not.toBeInTheDocument()
    expect(enfantsEmpty()).toBeInTheDocument()
    expect(enfantsEmpty()).toHaveClass('aspect-[3/2]')
  })

  it('taxon, especes=[] en SOLO (galerie seule exposée) ⇒ masquage FRANC (rien rendu)', () => {
    setHooks({ rep: { nbPays: 3 }, enfants: { especes: [], nbEspecesTotal: 0 } })
    const { container } = render(
      <FicheEnQuelquesMotsDuo target={TAXON_TARGET} nomScientifique="Pisauridae" slotKeys={[KEY_GALERIE_PHOTOS]} />
    )
    expect(container).toBeEmptyDOMElement()
    expect(enfantsEmpty()).not.toBeInTheDocument()
  })

  it('taxon, chargement ⇒ skeleton (jamais l\'état vide tant que ça charge, anti-reflow)', () => {
    setHooks({ rep: { nbPays: 2 }, enfants: { loading: true, especes: [] } })
    render(<FicheEnQuelquesMotsDuo target={TAXON_TARGET} nomScientifique="Pisauridae" slotKeys={BOTH_KEYS} />)

    expect(screen.getByLabelText('Chargement des photos')).toBeInTheDocument()
    expect(screen.queryByTestId('enfants-carousel')).not.toBeInTheDocument()
    expect(enfantsEmpty()).not.toBeInTheDocument()
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : le carrousel de l'espèce est nommé par son nom
 * français (`nomFrancaisEspece` du `nomVern` reçu, D-N4), plus par son latin ; sans nom français,
 * par son latin. `nomVern` est optionnel : sans lui, rendu inchangé (le latin).
 */
describe('FicheEnQuelquesMotsDuo — nom du carrousel (backlog-noms-fr)', () => {
  it('espèce avec `nomVern` : le carrousel s’appelle « Citron », jamais la liste brute', () => {
    setHooks({ rep: { nbPays: 2 }, media: { photos: [{ url: 'u1' }] } })
    render(
      <FicheEnQuelquesMotsDuo
        target={{ kind: 'espece', cdRef: 54383 }}
        nomScientifique="Gonepteryx rhamni"
        nomVern="Citron (Le), Limon (Le), Piéride du Nerprun (La)"
        slotKeys={BOTH_KEYS}
      />,
    )
    expect(screen.getByTestId('photo-carousel')).toHaveAttribute('data-name', 'Citron')
  })

  it('espèce sans nom français : le latin', () => {
    setHooks({ rep: { nbPays: 2 }, media: { photos: [{ url: 'u1' }] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} nomVern={null} slotKeys={BOTH_KEYS} />)
    expect(screen.getByTestId('photo-carousel')).toHaveAttribute('data-name', 'Lutra lutra')
  })
})

// Story `backlog-bandeau-9` (AC7, D9-4) : la grille du duo porte `data-paire-demi`, que la règle
// `@container colonne` de `globals.css` met sur une piste en bandeau latéral sous le seuil (sans
// elle, deux moitiés d'environ 300 px à 1024 px). Ses classes ne changent pas.
describe('FicheEnQuelquesMotsDuo : la grille porte `data-paire-demi` (backlog-bandeau-9)', () => {
  it.each([
    ['deux moitiés', BOTH_KEYS],
    ['une seule', [KEY_REPARTITION_MONDE]],
  ] as const)('%s présente(s)', (_cas, slotKeys) => {
    setHooks({ rep: { nbPays: 2, pays: [{ c: 'FR' }, { c: 'BE' }] }, media: { photos: [{ url: 'u1' }] } })
    render(<FicheEnQuelquesMotsDuo target={TARGET} nomScientifique={NOM} slotKeys={[...slotKeys]} />)
    const grille = map().parentElement!
    expect(grille).toHaveAttribute('data-paire-demi')
    expect(grille.className).toBe('grid grid-cols-1 lg:grid-cols-2 gap-6 w-full')
  })
})
