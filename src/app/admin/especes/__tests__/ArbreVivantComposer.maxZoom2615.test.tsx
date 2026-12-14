// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-15 — **AC-10 : l'écran.** `/admin/arbre-vivant` est auth-gaté et couvert par AUCUN E2E ;
 * ces tests sont sa seule preuve de rendu. Et même s'il y en avait un, il ne dirait rien du réglage
 * lui-même : le serveur Playwright tourne sans base de données (D7).
 *
 * Ce qu'ils verrouillent, dans l'ordre de D6 :
 *  - le réglage est sur la carte de SA représentation, et **uniquement** pour les 5 zoomables ;
 *  - progressive disclosure : rien de posé ⇒ une ligne, aucun champ, aucun chiffre ;
 *  - le défaut se LIT comme un défaut ;
 *  - paliers nommés + « Avancé » borné avec un message qui EXPLIQUE ;
 *  - « Réinitialiser » par ligne, et il RETIRE la valeur (réversibilité visible) ;
 *  - ce que l'écran ENREGISTRE (AC-3 vu depuis l'UI : le POST porte bien les N valeurs).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, act } from '@testing-library/react'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const save = vi.fn(async () => ({ updated_at: new Date('2026-08-01T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-13c : la barre de la page enregistre par un lot (simulé par des `save`).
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
}))

// Story backlog-admin-13c : le composeur vit dans le brouillon de la page, qui le rend avec sa barre.
import { PageEspecesPanel } from '../PageEspecesPanel'
import {
  DEFAULT_MAX_ZOOM_BY_REPR,
  MAX_ZOOM_CEILING,
  MAX_ZOOM_FLOOR,
  MAX_ZOOM_PRESETS_BY_REPR,
  ZOOMABLE_REPRESENTATION_IDS,
  getMaxZoom,
  readStoredMaxZooms,
} from '@/lib/especes/zoomLimits'
import { REPRESENTATION_IDS } from '@/lib/representationsCatalog'

const EMPTY = { config: {}, updatedAt: {} }

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY)
})

async function renderComposer() {
  render(<PageEspecesPanel />)
  await screen.findByTestId('arbre-composer')
}

/**
 * Story backlog-admin-13c : la barre n'existe qu'après une modification. Pour lire ce qu'un
 * enregistrement poste SANS toucher au réglage observé, on désactive une autre vue.
 */
async function toucherUneAutreVue() {
  await act(async () => {
    fireEvent.click(within(screen.getByTestId('composer-card-table')).getByRole('switch'))
  })
}

/** Le payload réellement POSTé par « Enregistrer ». */
async function enregistrer(): Promise<Record<string, unknown>> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  })
  return save.mock.calls.at(-1)![1] as Record<string, unknown>
}

describe('AC-10 — le réglage vit sur la carte de sa représentation, et seulement là', () => {
  it('⭐ les 5 surfaces zoomables ont une ligne de zoom ; le Tableau et la Galaxie n’en ont AUCUNE', async () => {
    await renderComposer()
    for (const id of REPRESENTATION_IDS) {
      const carte = screen.getByTestId(`composer-card-${id}`)
      const ligne = within(carte).queryByTestId(`zoom-setting-${id}`)
      if (ZOOMABLE_REPRESENTATION_IDS.includes(id)) expect(ligne, id).toBeInTheDocument()
      else expect(ligne, `${id} : réglage inapplicable affiché`).toBeNull()
    }
  })

  it('la ligne est DANS la carte, pas dans un panneau global', async () => {
    await renderComposer()
    // Autant de lignes que de reprs zoomables — un panneau global en produirait une seule.
    expect(screen.getAllByTestId(/^zoom-setting-/)).toHaveLength(ZOOMABLE_REPRESENTATION_IDS.length)
  })
})

describe('AC-10 (D6.2) — progressive disclosure : le défaut se lit COMME un défaut', () => {
  it('⭐ rien de posé ⇒ « Standard (par défaut) », aucun champ, aucun chiffre', async () => {
    await renderComposer()
    expect(screen.getByTestId('zoom-resume-treemap')).toHaveTextContent('Standard (par défaut)')
    // Pas de chiffre dans la ligne repliée…
    expect(screen.getByTestId('zoom-resume-treemap').textContent).not.toMatch(/\d/)
    // …et pas de champ tant qu'on n'a pas demandé à personnaliser.
    expect(screen.queryByTestId('zoom-input-treemap')).toBeNull()
    expect(screen.getByTestId('zoom-toggle-treemap')).toHaveTextContent('Personnaliser')
  })

  it('rien de posé ⇒ pas de « Réinitialiser » (il n’y a rien à défaire)', async () => {
    await renderComposer()
    expect(screen.queryByTestId('zoom-reset-treemap')).toBeNull()
  })

  it('une valeur posée s’affiche AVEC son chiffre et propose « Modifier » + « Réinitialiser »', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', treemap: { max_zoom: 16 } } },
      updatedAt: {},
    })
    await renderComposer()
    expect(screen.getByTestId('zoom-resume-treemap')).toHaveTextContent('Exploration (×16)')
    expect(screen.getByTestId('zoom-toggle-treemap')).toHaveTextContent('Modifier')
    expect(screen.getByTestId('zoom-reset-treemap')).toBeInTheDocument()
  })

  it('une valeur hors palier est nommée « Personnalisé », jamais rangée de force dans un palier', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', treemap: { max_zoom: 11 } } },
      updatedAt: {},
    })
    await renderComposer()
    expect(screen.getByTestId('zoom-resume-treemap')).toHaveTextContent('Personnalisé (×11)')
  })

  it('le dépli est annoncé (`aria-expanded`) et découvre le sélecteur de paliers', async () => {
    await renderComposer()
    const toggle = screen.getByTestId('zoom-toggle-treemap')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await act(async () => { fireEvent.click(toggle) })
    expect(screen.getByTestId('zoom-toggle-treemap')).toHaveAttribute('aria-expanded', 'true')
    const select = screen.getByLabelText(/zoomer dans/i)
    const options = within(select as HTMLElement).getAllByRole('option').map((o) => o.textContent)
    expect(options.join(' | ')).toMatch(/Vue d’ensemble \(×4\)/)
    expect(options.join(' | ')).toMatch(/Standard \(×8\), par défaut/)
    expect(options.join(' | ')).toMatch(/Exploration \(×16\)/)
  })
})

describe('AC-10 — choisir un palier, et ce que ça ENREGISTRE', () => {
  it('⭐ choisir « Exploration » sur la Mosaïque POSE la valeur, et elle seule', async () => {
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/zoomer dans/i), { target: { value: 'exploration' } })
    })
    const payload = await enregistrer()
    expect(getMaxZoom(payload, 'treemap')).toBe(MAX_ZOOM_PRESETS_BY_REPR.treemap.exploration)
    // Les voisines n'ont RIEN gagné au passage (une instance vierge n'écrit aucun autre plafond).
    expect(readStoredMaxZooms(payload)).toEqual({ treemap: MAX_ZOOM_PRESETS_BY_REPR.treemap.exploration })
  })

  it('⭐ re-choisir « Standard » RETIRE la valeur — il ne fige pas le défaut du jour en base', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', treemap: { max_zoom: 16 } } },
      updatedAt: {},
    })
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/zoomer dans/i), { target: { value: 'standard' } })
    })
    const payload = await enregistrer()
    expect(readStoredMaxZooms(payload)).toEqual({})
    expect(getMaxZoom(payload, 'treemap')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.treemap)
  })

  it('⭐ « Réinitialiser » retire la valeur et fait disparaître son propre bouton', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', treemap: { max_zoom: 4 } } },
      updatedAt: {},
    })
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-reset-treemap')) })
    expect(screen.queryByTestId('zoom-reset-treemap')).toBeNull()
    expect(screen.getByTestId('zoom-resume-treemap')).toHaveTextContent('Standard (par défaut)')
    expect(readStoredMaxZooms(await enregistrer())).toEqual({})
  })
})

describe('AC-9/AC-10 (D6.4) — « Avancé » : borné, expliqué, et JAMAIS clampé en silence', () => {
  /**
   * ⛔ **CODE REVIEW 2026-08-01 — le champ committait à la FRAPPE, et c'était deux bugs.**
   * Taper « 4 » avant « 45 » commitait `4` (une frappe intermédiaire dans les bornes est une valeur
   * légale…), et effacer le champ sortait par `return` sans rien défaire : la valeur abandonnée
   * restait dans l'état et partait en base. Le commit se fait donc au `blur` ou à `Entrée`, et le
   * champ VIDÉ remet au défaut. Ces tests exercent le nouveau contrat.
   */
  it('une valeur légale est prise au blur', async () => {
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '11' } })
      fireEvent.blur(screen.getByTestId('zoom-input-treemap'))
    })
    expect(getMaxZoom(await enregistrer(), 'treemap')).toBe(11)
  })

  it('… et à `Entrée` (l’admin qui valide au clavier ne perd pas sa saisie)', async () => {
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '11' } })
      fireEvent.keyDown(screen.getByTestId('zoom-input-treemap'), { key: 'Enter' })
    })
    expect(getMaxZoom(await enregistrer(), 'treemap')).toBe(11)
  })

  it('⭐ une frappe INTERMÉDIAIRE légale n’est pas committée (« 4 » en route vers « 45 »)', async () => {
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '4' } })
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '45' } })
      fireEvent.blur(screen.getByTestId('zoom-input-treemap'))
    })
    // `45` est hors bornes ⇒ rien n'est posé. Et surtout : PAS `4`, la frappe de passage. Story
    // backlog-admin-13c : rien n'est entré au brouillon, la barre n'apparaît même pas.
    expect(screen.queryByTestId('save-bar')).toBeNull()
    await toucherUneAutreVue()
    expect(readStoredMaxZooms(await enregistrer())).toEqual({})
  })

  it('⭐ VIDER le champ remet au défaut — il ne laisse pas la valeur abandonnée dans l’état', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', treemap: { max_zoom: 20 } } },
      updatedAt: {},
    })
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '' } })
      fireEvent.blur(screen.getByTestId('zoom-input-treemap'))
    })
    expect(screen.getByTestId('zoom-resume-treemap')).toHaveTextContent('Standard (par défaut)')
    expect(readStoredMaxZooms(await enregistrer())).toEqual({})
  })

  it('⭐ le champ s’ouvre SUR la valeur en vigueur (pas vide en face d’un réglage posé)', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', treemap: { max_zoom: 20 } } },
      updatedAt: {},
    })
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    expect(screen.getByTestId('zoom-input-treemap')).toHaveValue(20)
  })

  it('⭐ une valeur hors bornes n’est PAS enregistrée — et surtout, elle n’est pas remplacée par la borne', async () => {
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '400' } })
    })
    expect(screen.queryByTestId('save-bar')).toBeNull()
    await toucherUneAutreVue()
    const payload = await enregistrer()
    expect(readStoredMaxZooms(payload)).toEqual({})
    // ⛔ Le clamp est la faute qu'on empêche : afficher 40 là où l'admin a tapé 400, sans dire non.
    expect(getMaxZoom(payload, 'treemap')).not.toBe(MAX_ZOOM_CEILING)
    expect(getMaxZoom(payload, 'treemap')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.treemap)
  })

  it('⭐ et l’écran EXPLIQUE pourquoi (message, pas une erreur qui gronde)', async () => {
    await renderComposer()
    await act(async () => { fireEvent.click(screen.getByTestId('zoom-toggle-treemap')) })
    await act(async () => {
      fireEvent.change(screen.getByTestId('zoom-input-treemap'), { target: { value: '1' } })
    })
    const aide = screen.getByTestId('zoom-hint-treemap')
    expect(aide).toHaveTextContent(new RegExp(`×${MAX_ZOOM_FLOOR}`))
    expect(aide).toHaveTextContent(new RegExp(`×${MAX_ZOOM_CEILING}`))
    expect(screen.getByTestId('zoom-input-treemap')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('AC-3 vu depuis l’ÉCRAN — un « Enregistrer » de composition n’efface aucun plafond', () => {
  it('⭐ réordonner puis enregistrer conserve les N plafonds ET la profondeur de 26-11', async () => {
    const blocs = Object.fromEntries(ZOOMABLE_REPRESENTATION_IDS.map((r, i) => [r, { max_zoom: 3 + i * 2 }]))
    loadAdminConfig.mockResolvedValue({
      config: {
        representations_config: {
          available: ['tree', 'table', 'radial'],
          default: 'tree',
          ...blocs,
          radial: { ...blocs.radial, default_depth: 'classe' },
        },
      },
      updatedAt: {},
    })
    await renderComposer()
    // Mutation de COMPOSITION SEULE : on descend la première carte d'un cran.
    const carte = screen.getByTestId('composer-card-tree')
    await act(async () => {
      fireEvent.click(within(carte).getByRole('button', { name: /Descendre/i }))
    })
    const payload = await enregistrer()
    ZOOMABLE_REPRESENTATION_IDS.forEach((r, i) => {
      expect(getMaxZoom(payload, r), r).toBe(3 + i * 2)
    })
    expect(payload.radial).toMatchObject({ default_depth: 'classe' })
  })
})
