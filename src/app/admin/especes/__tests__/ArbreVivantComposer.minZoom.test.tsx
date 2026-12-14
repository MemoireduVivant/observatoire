// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin`. **AC8 : la section « Recul maximal ».**
 * `/admin/arbre-vivant` est auth-gaté et sans E2E possible (serveur Playwright sans base) : ces
 * tests sont la seule preuve de rendu. Modèle : `ArbreVivantComposer.maxZoom2615.test.tsx`.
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

const save = vi.fn(async () => ({ updated_at: new Date('2026-10-01T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-13c : la barre de la page enregistre par un lot (simulé par des `save`).
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

// Story backlog-admin-13c : le composeur vit dans le brouillon de la page, qui le rend avec sa barre.
import { PageEspecesPanel } from '../PageEspecesPanel'
import { MIN_ZOOM_CHOICES, ZOOMABLE_REPRESENTATION_IDS } from '@/lib/especes/zoomLimits'
import { REPRESENTATIONS_REGISTRY } from '@/components/dashboards/representations/representationsRegistry'

const LIBELLES = ['Aucun recul (×1)', 'Léger recul (×0,75), recommandé', 'Recul large (×0,5)']

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue({ config: {}, updatedAt: {} })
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

function groupe() {
  return screen.getByRole('radiogroup', { name: 'Recul maximal' })
}

function radios() {
  return within(groupe()).getAllByRole('radio')
}

function coches() {
  return radios().filter((r) => r.getAttribute('aria-checked') === 'true')
}

async function enregistrer(): Promise<Record<string, unknown>> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  })
  return save.mock.calls.at(-1)![1] as Record<string, unknown>
}

describe('AC8 : la section, ses textes et sa sémantique', () => {
  it('⭐ un radiogroup « Recul maximal », trois radios aux libellés exacts, dans l’ordre des choix', async () => {
    await renderComposer()
    expect(screen.getByRole('heading', { name: 'Recul maximal' })).toBeInTheDocument()
    expect(radios().map((r) => r.textContent)).toEqual(LIBELLES)
    // AC4 côté écran : une option par choix, ni plus ni moins.
    expect(radios()).toHaveLength(MIN_ZOOM_CHOICES.length)
  })

  it('l’aide dit où le réglage s’applique', async () => {
    await renderComposer()
    expect(
      within(screen.getByTestId('min-zoom-section')).getByText(
        'Jusqu’où le visiteur peut s’éloigner de la vue d’ensemble, sur la page Espèces.'
      )
    ).toBeInTheDocument()
  })

  it('⭐ sans valeur stockée, « Léger recul (×0,75), recommandé » est coché, et lui seul', async () => {
    await renderComposer()
    expect(coches()).toHaveLength(1)
    expect(coches()[0]).toHaveTextContent('Léger recul (×0,75), recommandé')
    expect(coches()[0]).toHaveAttribute('tabindex', '0')
    expect(radios().filter((r) => r.getAttribute('tabindex') === '-1')).toHaveLength(2)
  })

  it('une valeur stockée est cochée', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', min_zoom: 0.5 } },
      updatedAt: {},
    })
    await renderComposer()
    expect(coches()).toHaveLength(1)
    expect(coches()[0]).toHaveTextContent('Recul large (×0,5)')
  })

  it('une valeur hors liste en base s’affiche comme le défaut (ce que voit le visiteur)', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', min_zoom: 0.6 } },
      updatedAt: {},
    })
    await renderComposer()
    expect(coches()[0]).toHaveTextContent('Léger recul (×0,75), recommandé')
    expect(screen.getByTestId('min-zoom-section').textContent).not.toMatch(/Personnalisé/)
  })

  it('⭐ la ligne de portée liste EXACTEMENT les représentations zoomables du registre', async () => {
    await renderComposer()
    const portee = screen.getByTestId('min-zoom-portee').textContent ?? ''
    expect(portee).toMatch(/^S’applique à : /)
    const noms = portee.replace(/^S’applique à : /, '').split(', ')
    expect([...noms].sort()).toEqual(
      ZOOMABLE_REPRESENTATION_IDS.map((id) => REPRESENTATIONS_REGISTRY[id].label).sort()
    )
    expect(portee).toBe('S’applique à : Arbre, Empilement, Rayonnement, Mosaïque, Couronne')
  })

  it('aucun tiret cadratin dans les textes de la section', async () => {
    await renderComposer()
    expect(screen.getByTestId('min-zoom-section').textContent).not.toMatch(/—/)
  })
})

describe('AC8 : clavier : les flèches déplacent le choix ET le focus (WAI-ARIA APG)', () => {
  it.each([
    ['ArrowDown', 'Recul large (×0,5)'],
    ['ArrowRight', 'Recul large (×0,5)'],
    ['ArrowUp', 'Aucun recul (×1)'],
    ['ArrowLeft', 'Aucun recul (×1)'],
  ])('%s depuis « Léger recul » ⇒ %s, coché et focalisé', async (touche, attendu) => {
    await renderComposer()
    const depart = coches()[0]
    depart.focus()
    fireEvent.keyDown(depart, { key: touche })
    expect(coches()).toHaveLength(1)
    expect(coches()[0]).toHaveTextContent(attendu)
    expect(document.activeElement).toBe(coches()[0])
  })

  it('les flèches bouclent aux extrémités', async () => {
    await renderComposer()
    fireEvent.keyDown(coches()[0], { key: 'ArrowDown' }) // ×0,5
    fireEvent.keyDown(coches()[0], { key: 'ArrowDown' }) // boucle ⇒ ×1
    expect(coches()[0]).toHaveTextContent('Aucun recul (×1)')
  })
})

describe('AC8 : ce que l’écran ENREGISTRE', () => {
  it('⭐ choisir « Aucun recul » puis Enregistrer ⇒ `min_zoom: 1` dans le POST', async () => {
    await renderComposer()
    fireEvent.click(screen.getByRole('radio', { name: 'Aucun recul (×1)' }))
    expect((await enregistrer()).min_zoom).toBe(1)
  })

  it('⭐ revenir à « recommandé » RETIRE la clé du POST', async () => {
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree', min_zoom: 0.5 } },
      updatedAt: {},
    })
    await renderComposer()
    fireEvent.click(screen.getByRole('radio', { name: 'Léger recul (×0,75), recommandé' }))
    expect(await enregistrer()).not.toHaveProperty('min_zoom')
  })

  it('instance vierge ⇒ aucune clé `min_zoom` dans le POST', async () => {
    await renderComposer()
    await toucherUneAutreVue()
    expect(await enregistrer()).not.toHaveProperty('min_zoom')
  })
})
