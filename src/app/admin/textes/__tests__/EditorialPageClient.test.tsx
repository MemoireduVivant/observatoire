// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — EditorialPageClient (story 12-5, AC2/AC3/AC4 + INV-A/E), page « Textes et messages ».
 *
 * Vérifie :
 *   - AC2 : présentation PAR SURFACE (2 blocs + case « même contenu »)
 *   - AC4/INV-E : migration douce — legacy welcome* → bloc territoire pré-rempli,
 *     bloc espèce vide/désactivé
 *   - AC1/AC3 : payload exact (référence pas copie : case cochée → 1 entrée 2 surfaces)
 *   - AC3 : décochage → séparation, l'espèce démarre avec une copie du contenu courant
 *   - backlog-admin-14a (AC3) : monde Espèces non publié ⇒ bloc espèce et case ABSENTS (INV-B
 *     retiré), pop'up Espèces conservée à l'enregistrement (INV-A)
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { saveManyParSave } from '@/test/saveManyParSave'

const save = vi.fn(async () => ({ updated_at: new Date('2026-06-12T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-13c : la barre enregistre par un lot (simulé par des `save` successifs).
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    // Story BAS-3 (AC13) — le hook expose désormais si le dernier `save` s'est heurté au refus
    // du bac à sable. Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  resetAdminConfig: vi.fn(),
}))

// Story `backlog-images-admin-config` (T3/AC4) — le canvas n'existe pas sous jsdom
// (`getContext('2d')` rend `null`). On prouve donc le CÂBLAGE : quelle fonction l'écran
// appelle, avec quelle cible, et que c'est bien SA sortie qui entre dans la charge.
// L'arithmétique du redimensionnement est prouvée dans `imageCompression.test.ts`.
const preparerImageAdmin = vi.fn(async () => 'data:image/jpeg;base64,COMPRESSEE')
vi.mock('@/lib/imageCompression', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/imageCompression')>()
  return { ...reel, preparerImageAdmin: (...a: unknown[]) => preparerImageAdmin(...(a as [])) }
})

import EditorialPageClient from '../EditorialPageClient'

function makePayload(editorialOverride = {}) {
  return {
    config: {
      editorial: { footer: '', legal: '', welcome: '', ...editorialOverride },
    },
    updatedAt: {},
  }
}

type Payload = {
  welcome: string
  popups: { title?: string; content: string; image?: string; enabled?: boolean; surfaces: string[] }[]
}

/** « Enregistrer » de la barre (story backlog-admin-13c). */
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

/**
 * Story backlog-admin-13c : la barre n'apparaît qu'après une modification. Pour lire ce qu'un
 * enregistrement poste sans toucher aux pop'ups, on modifie le pied de page.
 */
const toucherPiedDePage = () =>
  fireEvent.change(screen.getByLabelText(/Texte du pied de page/), { target: { value: 'Pied de page' } })

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  preparerImageAdmin.mockClear()
})

// ─── AC2 — présentation par surface ──────────────────────────────────────────

describe('EditorialPageClient — présentation par surface (AC2)', () => {
  it('rend les 2 blocs + la case « même contenu »', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Coucou' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByTestId('popup-territoire-bloc')
    expect(screen.getByTestId('popup-espece-bloc')).toBeDefined()
    expect(screen.getByRole('checkbox', { name: /même contenu pour les deux/i })).toBeDefined()
  })
})

// ─── AC4 / INV-E — migration douce du contenu legacy ─────────────────────────

describe('EditorialPageClient — migration douce legacy (AC4/INV-E)', () => {
  it('legacy welcome → bloc territoire pré-rempli (texte affiché)', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Bienvenue naturaliste' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    // Attend que l'effet de chargement ait propagé le contenu legacy dans le bloc.
    expect(await screen.findByDisplayValue('Bienvenue naturaliste')).toBeDefined()
  })

  it('legacy → la case « même contenu » est décochée par défaut', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'X' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByTestId('popup-territoire-bloc')
    const same = screen.getByRole('checkbox', { name: /même contenu pour les deux/i }) as HTMLInputElement
    expect(same.checked).toBe(false)
  })
})

// ─── AC1/AC3 — payload exact (référence pas copie) ───────────────────────────

describe('EditorialPageClient — payload (AC1/AC3)', () => {
  it('case décochée → 2 entrées mono-surface ; welcome miroir mis à jour', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Coucou' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByDisplayValue('Coucou') // attend le chargement
    toucherPiedDePage()
    enregistrer()

    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [key, payload] = save.mock.calls[0] as [string, Payload]
    expect(key).toBe('editorial')
    expect(payload.welcome).toBe('Coucou') // miroir legacy
    expect(payload.popups).toHaveLength(2)
    expect(payload.popups[0].surfaces).toEqual(['territoire'])
    expect(payload.popups[0].content).toBe('Coucou')
    expect(payload.popups[1].surfaces).toEqual(['espece'])
    expect(payload.popups[1].enabled).toBe(false) // espèce off par défaut
  })

  it('case cochée → UNE entrée à deux surfaces (référence, pas copie)', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Commun' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByDisplayValue('Commun') // attend le chargement
    fireEvent.click(screen.getByRole('checkbox', { name: /même contenu pour les deux/i }))
    enregistrer()

    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [, payload] = save.mock.calls[0] as [string, Payload]
    expect(payload.popups).toHaveLength(1)
    expect(payload.popups[0].surfaces).toEqual(['territoire', 'espece'])
    expect(payload.popups[0].content).toBe('Commun')
  })

  it('décochage après cochage → séparation, l\'espèce démarre avec la copie du contenu (AC3)', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Source' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByDisplayValue('Source') // attend le chargement
    const same = screen.getByRole('checkbox', { name: /même contenu pour les deux/i })
    fireEvent.click(same) // cocher
    fireEvent.click(same) // décocher → scission + copie
    enregistrer()

    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [, payload] = save.mock.calls[0] as [string, Payload]
    expect(payload.popups).toHaveLength(2)
    // l'espèce a démarré avec une COPIE du contenu territoire courant (D-s3)
    const esp = payload.popups.find((p) => p.surfaces.includes('espece'))
    expect(esp?.content).toBe('Source')
  })
})

// ─── backlog-admin-14a (AC3) — monde Espèces non publié : bloc ABSENT (INV-B retiré) ──

describe('EditorialPageClient — monde Espèces non publié (backlog-admin-14a, AC3)', () => {
  it('ni bloc /especes, ni case « même contenu » : absents, pas grisés', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'X' }))
    render(<EditorialPageClient mondeEspecesPublie={false} />)

    await screen.findByTestId('popup-territoire-bloc')
    expect(screen.queryByTestId('popup-espece-bloc')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /même contenu pour les deux/i })).toBeNull()
    expect(screen.queryByText(/monde espèces est désactivé/i)).toBeNull()
  })

  it('⛔ la pop’up Espèces en base est CONSERVÉE à l’enregistrement (INV-A)', async () => {
    loadAdminConfig.mockResolvedValue(
      makePayload({
        welcome: 'T',
        popups: [
          { surfaces: ['territoire'], enabled: true, content: 'T' },
          { surfaces: ['espece'], enabled: true, content: 'E conservé' },
        ],
      }),
    )
    render(<EditorialPageClient mondeEspecesPublie={false} />)
    // ⚠️ Attendre le contenu CHARGÉ (et non le seul bloc) : le bloc paraît avant que l'effet de
    // chargement n'applique la base, et un clic trop tôt posterait l'état vide (course mesurée sous
    // la charge de la suite complète).
    await screen.findByDisplayValue('T')
    toucherPiedDePage()
    enregistrer()
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    const payload = save.mock.calls[0][1] as { popups: { surfaces: string[]; content: string }[] }
    expect(payload.popups.find((p) => p.surfaces.includes('espece'))?.content).toBe('E conservé')
  })

  it('monde publié : le bloc /especes et la case sont rendus, sans grisé', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'X' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    const espBloc = await screen.findByTestId('popup-espece-bloc')
    expect(espBloc.className).not.toMatch(/opacity-60/)
    expect(screen.getByRole('checkbox', { name: /même contenu pour les deux/i })).toBeDefined()
  })
})

// ─── 12-6 — Zone dangereuse retirée d'editorial (déplacée vers Sécurité) ──────

describe('EditorialPageClient — Zone dangereuse retirée (12-6 / AC1)', () => {
  it('ne rend plus la Zone dangereuse (déplacée vers /admin/securite)', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'X' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByTestId('popup-territoire-bloc')
    expect(screen.queryByText('Zone dangereuse')).toBeNull()
    expect(screen.queryByText('Réinitialiser la configuration')).toBeNull()
  })
})

// ─── backlog-images-admin-config / AC1 — le miroir MORT de l'image ne s'écrit plus ───

/**
 * T1/AC1 — `welcome_image` n'est plus écrit, ni recopié depuis la valeur chargée.
 *
 * ⚠️ Le second cas est celui qui compte, et il ne se déduit pas du premier : le payload
 * part d'un `...editorial` (la valeur CHARGÉE depuis la base). Retirer la seule ligne
 * `welcome_image: terr.image` laisse le spread réémettre l'image legacy telle quelle —
 * le poids ne baisse pas d'un octet, et rien ne rougit.
 *
 * ⚠️ Sonde de mutation (T11-a) : rétablir `welcome_image` dans le payload (par la ligne
 * explicite OU par le spread) doit faire rougir l'un des deux cas ci-dessous.
 */
describe('EditorialPageClient — miroir mort de l\'image (AC1)', () => {
  it('une image saisie dans le bloc territoire ne part QUE dans popups[]', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Coucou' }))
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByDisplayValue('Coucou')
    toucherPiedDePage()
    enregistrer()

    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [, payload] = save.mock.calls[0] as [string, Payload]
    expect(Object.hasOwn(payload, 'welcome_image')).toBe(false)
    // Le miroir du TEXTE reste, lui : `welcome` est un champ requis du schéma.
    expect(payload.welcome).toBe('Coucou')
  })

  it('une image legacy déjà en base n\'est PAS recopiée par le spread', async () => {
    const IMAGE_LEGACY = 'data:image/png;base64,AAAABBBBCCCC'
    loadAdminConfig.mockResolvedValue(
      makePayload({ welcome: 'Legacy', welcome_image: IMAGE_LEGACY }),
    )
    render(<EditorialPageClient mondeEspecesPublie />)

    await screen.findByDisplayValue('Legacy')
    toucherPiedDePage()
    enregistrer()

    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [, payload] = save.mock.calls[0] as [string, Payload]
    expect(Object.hasOwn(payload, 'welcome_image')).toBe(false)
    // AC2 — l'image legacy n'est pas PERDUE pour autant : la migration douce l'a
    // portée dans le bloc territoire, donc elle repart dans `popups[]`.
    const terr = payload.popups.find((p) => p.surfaces.includes('territoire'))
    expect(terr?.image).toBe(IMAGE_LEGACY)
  })
})

// ─── backlog-images-admin-config / AC4 — l'image est compressée avant d'entrer ───

/**
 * T3/AC4 — l'écran éditorial ne pousse plus le fichier BRUT.
 *
 * ⚠️ Sonde de mutation (T11) : revenir à `reader.readAsDataURL(file)` doit faire rougir les
 * deux cas ci-dessous — le premier sur la cible, le second sur le contenu de la charge.
 */
describe('EditorialPageClient — compression au téléversement (AC4)', () => {
  it('appelle le compresseur partagé avec la cible POPUP (960 px / JPEG)', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Coucou' }))
    render(<EditorialPageClient mondeEspecesPublie />)
    await screen.findByDisplayValue('Coucou')
    // ⚠️ La migration douce rend le bloc territoire DÉJÀ activé (`enabled !== false`) :
    // cliquer sur « Activer la pop'up » l'ÉTEINDRAIT et démonterait l'éditeur.
    const bloc = screen.getByTestId('popup-territoire-bloc')

    const input = bloc.querySelector('input[type=file]') as HTMLInputElement
    expect(input).not.toBeNull()
    const file = new File(['xxxx'], 'banniere.jpg', { type: 'image/jpeg' })
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => expect(preparerImageAdmin).toHaveBeenCalledOnce())
    const [recu, cible] = preparerImageAdmin.mock.calls[0] as unknown as [File, { maxWidth: number; format: string }]
    expect(recu).toBe(file)
    expect(cible.maxWidth).toBe(960)
    expect(cible.format).toBe('jpeg')
  })

  it('c\'est la sortie COMPRESSÉE qui entre dans la charge, pas le fichier brut', async () => {
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Coucou' }))
    render(<EditorialPageClient mondeEspecesPublie />)
    await screen.findByDisplayValue('Coucou')
    // ⚠️ La migration douce rend le bloc territoire DÉJÀ activé (`enabled !== false`) :
    // cliquer sur « Activer la pop'up » l'ÉTEINDRAIT et démonterait l'éditeur.
    const bloc = screen.getByTestId('popup-territoire-bloc')

    const input = bloc.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, {
      target: { files: [new File(['xxxx'], 'b.jpg', { type: 'image/jpeg' })] },
    })
    await waitFor(() => expect(preparerImageAdmin).toHaveBeenCalledOnce())

    enregistrer()
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [, payload] = save.mock.calls[0] as [string, Payload]
    const terr = payload.popups.find((p) => p.surfaces.includes('territoire'))
    expect(terr?.image).toBe('data:image/jpeg;base64,COMPRESSEE')
  })

  it('un échec de compression affiche une erreur et n\'entre RIEN dans la charge', async () => {
    // ⚠️ Le geste est devenu ASYNCHRONE : sans branche d'échec, un canvas indisponible
    // laissait l'écran muet et l'admin croyait son image prise en compte.
    preparerImageAdmin.mockRejectedValueOnce(new Error('Canvas indisponible'))
    loadAdminConfig.mockResolvedValue(makePayload({ welcome: 'Coucou' }))
    render(<EditorialPageClient mondeEspecesPublie />)
    await screen.findByDisplayValue('Coucou')
    // ⚠️ La migration douce rend le bloc territoire DÉJÀ activé (`enabled !== false`) :
    // cliquer sur « Activer la pop'up » l'ÉTEINDRAIT et démonterait l'éditeur.
    const bloc = screen.getByTestId('popup-territoire-bloc')

    const input = bloc.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, {
      target: { files: [new File(['xxxx'], 'b.jpg', { type: 'image/jpeg' })] },
    })

    await screen.findByText(/impossible de préparer l’image|impossible de préparer l'image/i)
    // Story backlog-admin-13c : rien n'est entré au brouillon, la barre n'apparaît même pas.
    expect(screen.queryByTestId('save-bar')).toBeNull()
    toucherPiedDePage()
    enregistrer()
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const [, payload] = save.mock.calls[0] as [string, Payload]
    const terr = payload.popups.find((p) => p.surfaces.includes('territoire'))
    expect(terr?.image).toBeUndefined()
  })
})
