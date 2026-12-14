// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests : IdentitePageClient (story 12-4, AC1/AC2/AC3/AC4 ; story backlog-admin-13a, page pilote).
 *
 * Vérifie :
 *   - AC1 : interrupteur déplie / replie le second jeu de champs
 *   - AC2 : payload de sauvegarde exact (seo.espece inclus/exclu selon l'interrupteur)
 *   - AC4/INV-B : bloc espèce grisé + mention quand appMode = 'territoire'
 *   - INV-E : config sans seo.espece → interrupteur éteint par défaut
 *   - Story backlog-admin-13a : une seule barre d'enregistrement, UN lot `saveMany` avec la
 *     version de chaque clé, une image n'est postée que si elle a changé, une date par carte.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-02T12:05:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    toast: { visible: false, message: '', isError: false },
    // Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
    ouvrirPreview: vi.fn(),
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/identite',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

// Story `backlog-images-admin-config` (T4/AC5) — le canvas n'existe pas sous jsdom. On prouve
// le CÂBLAGE : quelle CIBLE chaque champ passe au compresseur partagé. L'aiguillage MIME
// lui-même (SVG jamais rastérisé, PNG → PNG) est prouvé dans `imageCompression.test.ts`.
const preparerImageAdmin = vi.fn(async (f: File) =>
  f.type === 'image/svg+xml' ? 'data:image/svg+xml;base64,UEFTU0U=' : 'data:image/jpeg;base64,COMPRESSEE',
)
vi.mock('@/lib/imageCompression', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/imageCompression')>()
  return { ...reel, preparerImageAdmin: (...a: unknown[]) => preparerImageAdmin(...(a as [File])) }
})

// Les marges minimales (backlog-admin-32) et le plafond mobile restent les VRAIS : la phrase de
// l'écran doit dire le plafond que l'accueil applique, pas une valeur de test.
vi.mock('@/lib/logoSizing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logoSizing')>()),
  LOGO_BASE_HEIGHTS: { desktop: 80, mobile: 60 },
  LOGO_SCALE_DEFAULT: 1,
  LOGO_SCALE_MAX: 3,
  LOGO_SCALE_MIN: 0.25,
  logoHeightPx: (_slot: string, scale: number) => 80 * scale,
}))

vi.mock('@/lib/appMode', () => ({ getAppMode: vi.fn(async () => 'dual') }))
vi.mock('@/lib/sandboxAdmin', () => ({ isSandboxAdminEnabled: () => false }))

import IdentitePageClient from '../IdentitePageClient'
import IdentitePage from '../page'

const SEO_BASE = {
  title: 'Mon Observatoire',
  subtitle: 'Naturaliste',
  description: '',
  og_title: '',
  og_description: '',
  og_url: '',
  lang: 'fr',
  robots: 'noindex',
}

const LOGO_BASE = {
  data: 'data:image/png;base64,LOGO',
  alt: '',
  href: '/',
  scale_desktop: 1,
  scale_mobile: 1,
  scale_header: 1,
}

const VERSIONS = { logo: 'v-logo', favicon: 'v-favicon', og_image: 'v-og', seo: 'v-seo' }

function makePayload(seoOverride = {}, extra: Record<string, unknown> = {}) {
  return {
    config: {
      seo: { ...SEO_BASE, ...seoOverride },
      logo: LOGO_BASE,
      favicon: { data: 'data:image/png;base64,FAVICON' },
      og_image: { data: 'data:image/jpeg;base64,OG' },
    },
    updatedAt: {},
    versions: VERSIONS,
    ...extra,
  }
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  preparerImageAdmin.mockClear()
})

/** Rend l'écran et attend que le brouillon soit chargé (la carte Logo n'existe qu'alors). */
async function rendre(payload: unknown = makePayload(), appMode: 'dual' | 'territoire' = 'dual') {
  loadAdminConfig.mockResolvedValue(payload)
  render(<IdentitePageClient appMode={appMode} />)
  await screen.findByRole('heading', { name: 'Logo' })
}

/** La carte dont le titre (h2) porte ce nom. */
const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement

const barre = () => screen.getByTestId('save-bar')
const enregistrer = () => fireEvent.click(within(barre()).getByRole('button', { name: 'Enregistrer' }))

/** Les entrées du seul lot posté. */
async function lotPoste(): Promise<ChangementAdmin[]> {
  await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
  return saveMany.mock.calls[0][0]
}

const basculerDifferencier = () => fireEvent.click(screen.getByRole('switch', { name: /différencier par monde/i }))

// ─── Structure (AC6, AC4) ────────────────────────────────────────────────────

describe('IdentitePage : structure de page (story backlog-admin-13a, AC6)', () => {
  it('un seul h1 à l’icône du menu, `max-w-5xl`, la phrase-contrat, aucune grille de page', async () => {
    loadAdminConfig.mockResolvedValue(makePayload())
    const { container } = render(await IdentitePage())
    await screen.findByRole('heading', { name: 'Logo' })

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Identité visuelle')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    // Story backlog-admin-16 : la carte « Crédits et citation » porte sa propre phrase-contrat,
    // la phrase de la page est la première.
    expect(screen.getAllByText(/^Ce que vos visiteurs voient : /)[0].textContent).toContain('le logo')
  })

  it('chaque carte qui écrit une clé porte sa date, « Modifié le », et une seule', async () => {
    await rendre(
      makePayload({ espece: { title: 'Espèces', subtitle: '' } }, {
        updatedAt: {
          logo: '01/10/2026 à 09:00',
          favicon: '01/10/2026 à 10:00',
          og_image: '01/10/2026 à 11:00',
          seo: '01/10/2026 à 12:00',
        },
      }),
    )
    expect(within(carte('Logo')).getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
    expect(within(carte('Favicon')).getByText('Modifié le 01/10/2026 à 10:00')).toBeDefined()
    expect(within(carte('Image de partage')).getByText('Modifié le 01/10/2026 à 11:00')).toBeDefined()
    expect(within(carte('SEO & Métadonnées')).getByText('Modifié le 01/10/2026 à 12:00')).toBeDefined()
    // La carte Espèces écrit `seo`, comme sa voisine : même date.
    expect(within(carte('Identité : monde Espèces')).getByText('Modifié le 01/10/2026 à 12:00')).toBeDefined()
    for (const titre of ['Logo', 'Favicon', 'Image de partage', 'SEO & Métadonnées', 'Identité : monde Espèces']) {
      expect(within(carte(titre)).getAllByText(/Modifié le/)).toHaveLength(1)
    }
    // L'interrupteur nomme le bloc qu'il déplie.
    expect(screen.getByRole('switch', { name: /différencier par monde/i }).getAttribute('aria-controls')).toBe(
      'seo-espece-bloc',
    )
  })

  it('aucun bouton d’enregistrement local : ni « Enregistrer le … », ni barre avant une modification', async () => {
    await rendre()
    expect(screen.queryByText(/Enregistrer (le|la|les|l’|l')/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

// ─── Le lot (AC2, AC3) ───────────────────────────────────────────────────────

describe('IdentitePageClient : un seul lot, avec les versions (AC2, AC3)', () => {
  it('une modification sur deux cartes part en UN `saveMany`, chaque entrée avec sa version', async () => {
    await rendre()
    fireEvent.change(within(carte('Logo')).getByPlaceholderText('Ex : Logo de mon organisation'), {
      target: { value: 'Logo du tenant' },
    })
    // Le titre du site est le premier des deux champs « Mon Observatoire » (le second : og:title).
    fireEvent.change(within(carte('SEO & Métadonnées')).getAllByPlaceholderText('Mon Observatoire')[0], {
      target: { value: 'Observatoire du tenant' },
    })
    enregistrer()

    const lot = await lotPoste()
    expect(lot.map((c) => c.key).sort()).toEqual(['logo', 'seo'])
    expect(lot.find((c) => c.key === 'logo')?.version).toBe('v-logo')
    expect(lot.find((c) => c.key === 'seo')?.version).toBe('v-seo')
  })

  it('modifier le seul texte alternatif ne poste ni le favicon ni l’image de partage', async () => {
    await rendre()
    fireEvent.change(within(carte('Logo')).getByPlaceholderText('Ex : Logo de mon organisation'), {
      target: { value: 'Logo' },
    })
    enregistrer()

    const lot = await lotPoste()
    expect(lot.map((c) => c.key)).toEqual(['logo'])
  })

  it('AC9 : la valeur écrite pour le logo est celle d’avant (échelles par défaut remplies)', async () => {
    await rendre(makePayload({}, { config: { ...makePayload().config, logo: { data: '', alt: '', href: '/' } } }))
    fireEvent.change(within(carte('Logo')).getByPlaceholderText('https://www.mon-organisme.fr'), {
      target: { value: '/accueil' },
    })
    enregistrer()

    const lot = await lotPoste()
    expect(lot[0].data).toEqual({
      data: '',
      alt: '',
      href: '/accueil',
      scale_desktop: 1,
      scale_mobile: 1,
      scale_header: 1,
    })
  })

  it('après le succès, la carte écrite affiche sa nouvelle date (fuseau de Paris) et la barre disparaît', async () => {
    await rendre()
    fireEvent.change(within(carte('Logo')).getByPlaceholderText('Ex : Logo de mon organisation'), {
      target: { value: 'Logo' },
    })
    enregistrer()

    await within(carte('Logo')).findByText('Modifié le 02/10/2026 à 14:05')
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(within(carte('Favicon')).queryByText(/Modifié le/)).toBeNull()
  })

  it('« Annuler » ramène le réglage et ne poste rien', async () => {
    await rendre()
    const alt = within(carte('Logo')).getByPlaceholderText('Ex : Logo de mon organisation') as HTMLInputElement
    fireEvent.change(alt, { target: { value: 'Logo' } })
    fireEvent.click(within(barre()).getByRole('button', { name: 'Annuler' }))

    expect(alt.value).toBe('')
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(saveMany).not.toHaveBeenCalled()
  })
})

// ─── Différencier par monde (12-4) ───────────────────────────────────────────

describe('IdentitePageClient : interrupteur « Différencier par monde » (AC1)', () => {
  it('éteint par défaut quand seo.espece est absent (INV-E)', async () => {
    await rendre()
    expect(screen.getByRole('switch', { name: /différencier par monde/i }).getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByLabelText('Titre Espèces')).toBeNull()
    expect(screen.queryByText('Identité : monde Espèces')).toBeNull()
  })

  it('allumé quand seo.espece est présent en base', async () => {
    await rendre(makePayload({ espece: { title: 'Catalogue', subtitle: 'sous-titre' } }))
    expect(screen.getByText('Identité : monde Espèces')).toBeDefined()
  })

  it('l’allumer déplie le second jeu de champs (AC1)', async () => {
    await rendre()
    basculerDifferencier()
    expect(screen.getByText('Identité : monde Espèces')).toBeDefined()
  })

  it('l’éteindre replie le second jeu de champs (AC1)', async () => {
    await rendre(makePayload({ espece: { title: 'E', subtitle: '' } }))
    basculerDifferencier()
    expect(screen.queryByText('Identité : monde Espèces')).toBeNull()
  })

  it('éteindre puis rallumer rend les champs Espèces saisis, sans modification comptée', async () => {
    await rendre(makePayload({ espece: { title: 'Catalogue', subtitle: 'Sous' } }))
    basculerDifferencier()
    basculerDifferencier()

    const bloc = screen.getByTestId('seo-espece-bloc')
    expect((within(bloc).getAllByRole('textbox')[0] as HTMLInputElement).value).toBe('Catalogue')
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('IdentitePageClient : payload du SEO (AC2/AC3)', () => {
  it('sans seo.espece quand l’interrupteur est éteint', async () => {
    await rendre(makePayload({ espece: { title: 'E', subtitle: '' } }))
    basculerDifferencier()
    enregistrer()

    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].key).toBe('seo')
    expect((lot[0].data as { espece?: unknown }).espece).toBeUndefined()
    expect(Object.hasOwn(lot[0].data as object, 'espece')).toBe(false)
  })

  it('avec seo.espece quand l’interrupteur est allumé (AC3)', async () => {
    await rendre()
    basculerDifferencier()
    const bloc = await screen.findByTestId('seo-espece-bloc')
    fireEvent.change(within(bloc).getAllByRole('textbox')[0], { target: { value: 'Catalogue espèces' } })
    enregistrer()

    const lot = await lotPoste()
    expect(lot[0].key).toBe('seo')
    expect((lot[0].data as { espece?: { title: string; subtitle: string } }).espece).toEqual({
      title: 'Catalogue espèces',
      subtitle: '',
    })
  })
})

describe('IdentitePageClient : INV-B (AC4)', () => {
  it('bloc espèce grisé avec mention quand appMode = territoire', async () => {
    await rendre(makePayload({ espece: { title: 'E', subtitle: '' } }), 'territoire')
    const bloc = screen.getByTestId('seo-espece-bloc')
    expect(screen.getByText(/monde espèces désactivé/i)).toBeDefined()
    expect(bloc.className).toMatch(/opacity-50/)
  })

  it('bloc espèce non grisé quand appMode = dual', async () => {
    await rendre(makePayload({ espece: { title: 'E', subtitle: '' } }))
    const bloc = screen.getByTestId('seo-espece-bloc')
    expect(screen.queryByText(/monde espèces désactivé/i)).toBeNull()
    expect(bloc.className).not.toMatch(/opacity-50/)
  })
})

// ─── backlog-images-admin-config / T4 · AC5 · D4 ──────────────────────────────

/**
 * T4/AC5 — aiguillage par CIBLE, champ par champ.
 *
 * ⛔ Le piège de cet écran : ses TROIS champs image passent par UN SEUL `handleFile`. Lui
 * donner une cible unique (ou, pire, la cible du popup) rastériserait le logo SVG et
 * écraserait la transparence du favicon — silencieusement, avec un aperçu qui a l'air normal.
 *
 * ⚠️ Sonde de mutation (T11) : remettre `reader.readAsDataURL(file)` doit faire rougir les
 * trois premiers cas ; imposer `format: 'jpeg'` au logo doit faire rougir le quatrième.
 */
function deposer(testId: string, file: File) {
  const input = screen.getByTestId(testId) as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}

describe('IdentitePageClient — compression au téléversement (T4/AC5)', () => {
  it('le LOGO part avec la cible logo : `selon-mime`, jamais un JPEG imposé (D4)', async () => {
    await rendre()
    deposer('fichier-logo', new File(['x'], 'l.png', { type: 'image/png' }))
    await waitFor(() => expect(preparerImageAdmin).toHaveBeenCalledOnce())
    const [, cible] = preparerImageAdmin.mock.calls[0] as unknown as [File, { format: string; maxWidth: number; maxHeight?: number }]
    expect(cible.format).toBe('selon-mime')
    // Bornes calibrées sur le rendu réel (64 px × scale 3 = 192 px, ×2 pour le DPR).
    expect(cible.maxHeight).toBe(400)
  })

  it('le FAVICON part en PNG 180 px (transparence requise)', async () => {
    await rendre()
    deposer('fichier-favicon', new File(['x'], 'f.png', { type: 'image/png' }))
    await waitFor(() => expect(preparerImageAdmin).toHaveBeenCalledOnce())
    const [, cible] = preparerImageAdmin.mock.calls[0] as unknown as [File, { format: string; maxWidth: number }]
    expect(cible.format).toBe('png')
    expect(cible.maxWidth).toBe(180)
  })

  it('l’OG IMAGE part en JPEG 1200 px (dimension canonique Open Graph)', async () => {
    await rendre()
    deposer('fichier-og-image', new File(['x'], 'og.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(preparerImageAdmin).toHaveBeenCalledOnce())
    const [, cible] = preparerImageAdmin.mock.calls[0] as unknown as [File, { format: string; maxWidth: number }]
    expect(cible.format).toBe('jpeg')
    expect(cible.maxWidth).toBe(1200)
  })

  it('c’est la sortie du compresseur qui entre dans le lot, et seule l’image changée part', async () => {
    await rendre()
    deposer('fichier-favicon', new File(['x'], 'f.png', { type: 'image/png' }))
    await screen.findByTestId('save-bar')
    enregistrer()

    const lot = await lotPoste()
    expect(lot.map((c) => c.key)).toEqual(['favicon'])
    expect((lot[0].data as { data: string }).data).toBe('data:image/jpeg;base64,COMPRESSEE')
    expect(lot[0].version).toBe('v-favicon')
  })

  it('un échec de préparation affiche une erreur et n’entre RIEN', async () => {
    preparerImageAdmin.mockRejectedValueOnce(new Error('Canvas indisponible'))
    await rendre()
    deposer('fichier-logo', new File(['x'], 'l.png', { type: 'image/png' }))
    await screen.findByText(/impossible de préparer l’image/i)
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('IdentitePageClient — SVG dangereux refusé (T5/AC6)', () => {
  it('⛔ un SVG portant <script> est REFUSÉ, et le message nomme la construction', async () => {
    const svgMalveillant =
      'data:image/svg+xml;base64,' +
      Buffer.from('<svg xmlns="x"><script>alert(1)</script></svg>', 'utf8').toString('base64')
    preparerImageAdmin.mockResolvedValueOnce(svgMalveillant)
    await rendre()
    deposer('fichier-logo', new File(['x'], 'l.svg', { type: 'image/svg+xml' }))

    await screen.findByText(/SVG refusé/i)
    expect(screen.getByText(/<script>/)).toBeDefined()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('un SVG propre est accepté (le refus n’est pas « tout SVG »)', async () => {
    const svgSain =
      'data:image/svg+xml;base64,' +
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>', 'utf8').toString('base64')
    preparerImageAdmin.mockResolvedValueOnce(svgSain)
    await rendre()
    deposer('fichier-logo', new File(['x'], 'l.svg', { type: 'image/svg+xml' }))

    await waitFor(() => expect(preparerImageAdmin).toHaveBeenCalledOnce())
    expect(screen.queryByText(/SVG refusé/i)).toBeNull()
  })
})

// ─── Story backlog-admin-16 : carte « Crédits et citation » ──────────────────

describe('IdentitePageClient : carte « Crédits et citation » (story backlog-admin-16)', () => {
  const LIBELLES = ['Auteur de la citation', 'Source des observations', 'Source des contours'] as const
  const champ = (libelle: string) => screen.getByLabelText(libelle) as HTMLInputElement
  const titreDuSite = () => within(carte('SEO & Métadonnées')).getAllByPlaceholderText('Mon Observatoire')[0]

  it('AC1 : la carte suit la carte SEO et s’ouvre sur la phrase-contrat', async () => {
    await rendre()
    const credits = carte('Crédits et citation')
    expect(carte('SEO & Métadonnées').compareDocumentPosition(credits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(
      within(credits).getByText(
        'Ce que vos visiteurs voient : vos crédits dans la citation qu’ils copient, en tête de chaque fichier qu’ils exportent, et sur les cartes de territoire.',
      ),
    ).toBeDefined()
  })

  it('AC1 : la carte suit aussi le bloc Espèces, qui reste collé à son interrupteur', async () => {
    await rendre(makePayload({ espece: { title: 'Catalogue', subtitle: '' } }))
    const bloc = screen.getByTestId('seo-espece-bloc')
    expect(bloc.compareDocumentPosition(carte('Crédits et citation')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('AC2 : trois champs nommés par rôle, chacun décrit par son aide', async () => {
    await rendre()
    const aide = (libelle: string) =>
      (champ(libelle).getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')

    expect(aide('Auteur de la citation')).toContain(
      'Repris dans la citation (APA, BibTeX) que vos visiteurs copient depuis le menu de partage. Laissé vide : « Observatoire naturaliste ».',
    )
    // AC7 : l'aide cite aussi l'export des données d'un graphique.
    expect(aide('Source des observations')).toContain(
      'Écrite en tête de chaque fichier exporté (tableur, archive, GeoPackage, GeoJSON, données d’un graphique). Par défaut : GeoNature. Si vos données viennent d’ailleurs (GBIF, SINP…), remplacez-la.',
    )
    expect(aide('Source des contours')).toContain(
      'Affichée dans le panneau « i » des cartes de territoire. Obligatoire si vos contours viennent d’OpenStreetMap (licence ODbL). Laissée vide : aucune mention. Ce n’est pas la source des observations.',
    )
  })

  it('AC2 : chaque champ compte ses caractères et refuse au-delà de 500 (borne du schéma)', async () => {
    await rendre(makePayload({ citation_author: 'Association' }))
    expect(champ('Auteur de la citation').getAttribute('aria-describedby')).toBeTruthy()
    expect(within(carte('Crédits et citation')).getByText('11 / 500')).toBeDefined()

    for (const libelle of LIBELLES) {
      expect(champ(libelle).maxLength).toBe(500)
      // `fireEvent.change` passe outre `maxLength` : c'est le gestionnaire qui doit borner.
      fireEvent.change(champ(libelle), { target: { value: 'x'.repeat(501) } })
      expect(champ(libelle).value).toHaveLength(500)
    }
    expect(within(carte('Crédits et citation')).getAllByText('500 / 500')).toHaveLength(3)
  })

  it('AC3 : un champ de chaque carte part dans UN seul objet `seo`, `espece` compris', async () => {
    await rendre(makePayload({ espece: { title: 'Catalogue', subtitle: '' } }))
    fireEvent.change(titreDuSite(), { target: { value: 'Observatoire du tenant' } })
    fireEvent.change(champ('Auteur de la citation'), { target: { value: 'Association du tenant' } })
    enregistrer()

    const lot = await lotPoste()
    expect(lot.map((c) => c.key)).toEqual(['seo'])
    expect(lot[0].version).toBe('v-seo')
    expect(lot[0].data).toMatchObject({
      title: 'Observatoire du tenant',
      citation_author: 'Association du tenant',
      espece: { title: 'Catalogue', subtitle: '' },
    })
  })

  it('AC4 : une valeur posée en base hors écran s’affiche, et survit à l’enregistrement d’une autre carte', async () => {
    const posees = {
      citation_author: 'Association du tenant',
      data_provider: 'SINP régional',
      geo_attribution: 'Contours : © les contributeurs OpenStreetMap, ODbL',
    }
    await rendre(makePayload(posees))
    expect(champ('Auteur de la citation').value).toBe(posees.citation_author)
    expect(champ('Source des observations').value).toBe(posees.data_provider)
    expect(champ('Source des contours').value).toBe(posees.geo_attribution)

    fireEvent.change(titreDuSite(), { target: { value: 'Observatoire du tenant' } })
    fireEvent.change(within(carte('Logo')).getByPlaceholderText('Ex : Logo de mon organisation'), {
      target: { value: 'Logo' },
    })
    enregistrer()

    const lot = await lotPoste()
    expect(lot.find((c) => c.key === 'seo')?.data).toMatchObject({ ...posees, title: 'Observatoire du tenant' })
  })

  it('AC5 : vider un champ enregistre une chaîne vide, la clé reste', async () => {
    await rendre(makePayload({ data_provider: 'SINP régional', geo_attribution: 'Contours : IGN' }))
    fireEvent.change(champ('Source des observations'), { target: { value: '' } })
    fireEvent.change(champ('Source des contours'), { target: { value: '' } })
    // Vide, la source des observations montre le défaut qui sera lu.
    expect(champ('Source des observations').placeholder).toBe('GeoNature')
    enregistrer()

    const lot = await lotPoste()
    expect(lot[0].data).toMatchObject({ data_provider: '', geo_attribution: '' })
  })

  it('le lien du « Reste à faire » amène sur la carte : l’ancre est suivie une fois la page chargée', async () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    window.history.replaceState(null, '', '/admin/identite#credits-et-citation')
    try {
      await rendre()
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce())
      expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('credits-et-citation'))
      expect(document.getElementById('credits-et-citation')?.contains(carte('Crédits et citation'))).toBe(true)
    } finally {
      window.history.replaceState(null, '', '/')
    }
  })
})

describe('IdentitePageClient : les sous-titres disent où ils s’affichent (story backlog-mobile-10, D4, AC5)', () => {
  // Depuis backlog-mobile-10, le sous-titre n'apparaît plus sur téléphone ni sur tablette en
  // portrait (le (i) des tiroirs est retiré). L'admin ne doit pas laisser croire le contraire.
  const aideDe = (valeur: string) => {
    const champ = screen.getByDisplayValue(valeur)
    const ids = (champ.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
    return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
  }

  it('« Sous-titre (partagé) » situe le texte sur ordinateur', async () => {
    await rendre()
    expect(aideDe('Naturaliste')).toBe(
      'Affiché sous le titre des accueils, sur ordinateur. Sur un écran plus étroit (téléphone, tablette en portrait), il n’apparaît pas. Repris aussi dans le titre de l’onglet du navigateur.',
    )
  })

  it('« Sous-titre Espèces » situe le texte sur ordinateur', async () => {
    await rendre(makePayload({ espece: { title: 'Catalogue', subtitle: 'Sous-titre des espèces' } }))
    expect(aideDe('Sous-titre des espèces')).toBe(
      'Affiché sous le titre de l’accueil Espèces, sur ordinateur. Sur un écran plus étroit (téléphone, tablette en portrait), il n’apparaît pas. Repris aussi dans le titre de l’onglet du navigateur.',
    )
  })

  it('un champ sans aide ne porte pas d’`aria-describedby` vide', async () => {
    await rendre()
    expect(screen.getByDisplayValue('Mon Observatoire').hasAttribute('aria-describedby')).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story backlog-admin-32 — la carte Logo : marges minimales (AC5), bandeau flottant retiré (AC8),
// lien du logo (AC9).
// ─────────────────────────────────────────────────────────────────────────────

describe('backlog-admin-32 · carte Logo', () => {
  const champMarge = (slot: 'bureau' | 'mobile') =>
    within(carte('Logo')).getByRole('spinbutton', { name: `Marge minimale au bord (${slot})` })

  it('AC5 : saisir 8 en bureau met `marge_min_desktop: 8` dans le lot, le reste du logo intact', async () => {
    await rendre()
    expect((champMarge('bureau') as HTMLInputElement).value).toBe('12')
    fireEvent.change(champMarge('bureau'), { target: { value: '8' } })
    enregistrer()

    const lot = await lotPoste()
    expect(lot.map((c) => c.key)).toEqual(['logo'])
    expect(lot[0].data).toEqual({ ...LOGO_BASE, marge_min_desktop: 8 })
  })

  it('AC5 : le bouton de réinitialisation remet la marge au défaut', async () => {
    await rendre(makePayload({}, { config: { ...makePayload().config, logo: { ...LOGO_BASE, marge_min_desktop: 20 } } }))
    expect((champMarge('bureau') as HTMLInputElement).value).toBe('20')
    fireEvent.click(within(carte('Logo')).getByRole('button', { name: 'Réinitialiser Marge minimale au bord (bureau)' }))
    expect((champMarge('bureau') as HTMLInputElement).value).toBe('12')
  })

  it('AC5 : les bornes de D4 sont celles du champ', async () => {
    await rendre()
    expect(champMarge('bureau').getAttribute('min')).toBe('4')
    expect(champMarge('bureau').getAttribute('max')).toBe('36')
    expect(champMarge('mobile').getAttribute('min')).toBe('4')
    expect(champMarge('mobile').getAttribute('max')).toBe('12')
  })

  it('AC5 : la phrase mobile dit le plafond calculé (44 px, puis 60 px à marge 4)', async () => {
    await rendre()
    const logo = carte('Logo')
    expect(within(logo).getByText('Sur téléphone, l’accueil plafonne le logo à 44 px de haut.')).toBeTruthy()
    fireEvent.change(champMarge('mobile'), { target: { value: '4' } })
    expect(within(logo).getByText('Sur téléphone, l’accueil plafonne le logo à 60 px de haut.')).toBeTruthy()
  })

  it('AC5 : l’aide bureau dit que le logo grandit dans la marge, puis agrandit le cadre', async () => {
    await rendre()
    const aide = champMarge('bureau').getAttribute('aria-describedby')!
    expect(document.getElementById(aide)!.textContent).toMatch(/grandit dans la marge du cadre.*agrandit le cadre/)
  })

  it('AC8 : aucun curseur « Bandeau flottant », et `scale_header` lu repart tel quel', async () => {
    await rendre(makePayload({}, { config: { ...makePayload().config, logo: { ...LOGO_BASE, scale_header: 2 } } }))
    expect(within(carte('Logo')).queryByRole('slider', { name: /bandeau flottant/i })).toBeNull()
    expect(within(carte('Logo')).queryByText(/bandeau flottant/i)).toBeNull()
    fireEvent.change(champMarge('mobile'), { target: { value: '8' } })
    enregistrer()

    const lot = await lotPoste()
    expect(lot[0].data).toMatchObject({ scale_header: 2, marge_min_mobile: 8 })
  })

  it('AC9 : « Lien du logo », son aide, et l’aide du texte alternatif qui suit le lien', async () => {
    await rendre(makePayload({}, { config: { ...makePayload().config, logo: { ...LOGO_BASE, href: '' } } }))
    const logo = carte('Logo')
    const lien = within(logo).getByPlaceholderText('https://www.mon-organisme.fr')
    expect(within(logo).getByText('Lien du logo')).toBeTruthy()
    expect(within(logo).queryByText('Lien du logo (href)')).toBeNull()
    expect(document.getElementById(lien.getAttribute('aria-describedby')!)!.textContent).toBe(
      'Adresse ouverte au clic sur le logo des accueils, par exemple le site de votre organisme. Laissé vide : le logo n’est pas cliquable.',
    )

    const alt = within(logo).getByPlaceholderText('Ex : Logo de mon organisation')
    expect(alt.getAttribute('aria-describedby')).toBeNull()
    fireEvent.change(lien, { target: { value: 'https://www.ecrins-parcnational.fr' } })
    const altApres = within(logo).getByPlaceholderText('Ex : Site du Parc national des Écrins')
    expect(document.getElementById(altApres.getAttribute('aria-describedby')!)!.textContent).toMatch(
      /logo est un lien.*où il mène/,
    )
  })
})

describe('IdentitePageClient : seuls les réglages qui servent (story backlog-admin-33, AC5)', () => {
  it('la carte SEO ne garde que titre, sous-titre, meta description et indexation', async () => {
    await rendre()
    const seo = carte('SEO & Métadonnées')
    // Par le texte des libellés : `Field` n'associe pas son `<label>` à sa saisie, un
    // `queryByLabelText` rendrait `null` même pour un champ présent (assertion vide).
    for (const retire of ['og:title', 'og:description', 'og:url', 'Langue']) {
      expect(within(seo).queryByText(retire)).toBeNull()
    }
    expect(within(seo).queryByRole('option', { name: /English/ })).toBeNull()
    for (const garde of ['Titre du site (partagé)', 'Sous-titre (partagé)', 'Meta description', 'Indexation']) {
      expect(within(seo).getByText(garde)).toBeTruthy()
    }
  })

  it('la carte « Image de partage » dit qu’aucune image n’est publiée derrière le mot de passe', async () => {
    await rendre()
    expect(within(carte('Image de partage')).getByText(/Si l’accès au site est protégé par mot de passe, aucune image n’est publiée\./)).toBeTruthy()
  })

  it('réenregistrer une ligne qui porte encore `og_title` et `lang` les renvoie intacts', async () => {
    await rendre(makePayload({ og_title: 'Ancien titre partagé', og_url: 'https://obs.example', lang: 'en' }))
    fireEvent.change(within(carte('SEO & Métadonnées')).getAllByPlaceholderText('Mon Observatoire')[0], {
      target: { value: 'Nouveau titre' },
    })
    enregistrer()

    const lot = await lotPoste()
    expect(lot.find((c) => c.key === 'seo')?.data).toMatchObject({
      title: 'Nouveau titre',
      og_title: 'Ancien titre partagé',
      og_url: 'https://obs.example',
      lang: 'en',
    })
  })
})
