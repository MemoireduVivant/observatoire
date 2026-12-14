// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — ArbreVivantComposer (story 23-4). L'écran `/admin/arbre-vivant` est auth-gaté et
 * n'est couvert par AUCUN E2E de grille (aucun bypass admin dans le repo) : ces tests sont sa
 * SEULE preuve de rendu ARIA + garde-fous d'UI. La logique de mutation elle-même est prouvée
 * séparément (`arbreComposerReducers.test.ts`).
 *
 * Ce qu'ils verrouillent :
 *  - AC5  — radiogroup « Vue d'ouverture » + role=radio/aria-checked sur la vue par défaut.
 *  - AC6  — toggle de la dernière carte activée DISABLED ; bandeau table a11y présent.
 *  - AC7  — boutons preset + « Tout activer » présents et déclenchent une mutation.
 *  - AC8  — lien « Voir en direct » href=/especes ; Enregistrer POST representations_config.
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

const save = vi.fn(async () => ({ updated_at: new Date('2026-07-23T10:00:00Z') }))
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

const EMPTY = { config: {}, updatedAt: {} }

beforeEach(() => {
  save.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY)
})

async function renderComposer() {
  render(<PageEspecesPanel />)
  // Amorçage async (useAbortableLoad) — attendre le rendu de la grille.
  await screen.findByTestId('arbre-composer')
}

// Nom accessible AC5 : « Vue d'ouverture » (le h2 « Vos représentations » titre la section, pas le groupe).
const radiogroup = () => screen.getByRole('radiogroup', { name: /vue d.ouverture/i })

describe('AC5 — radiogroup « Vue d’ouverture »', () => {
  it('rend un radiogroup avec un role=radio par carte activée + aria-checked sur le défaut', async () => {
    // Vierge → défauts pleins : [tree(default), table, icicle, sunburst, treemap, galaxie], les 6 activées (23-8).
    await renderComposer()
    const radios = within(radiogroup()).getAllByRole('radio')
    expect(radios).toHaveLength(7) // 26-11 : 7ᵉ représentation (Couronne)
    // Ordre grille défaut = tree, table, icicle, sunburst, treemap, galaxie ; tree est le défaut.
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false'])
  })

  it('roving tabindex — un seul arrêt de tabulation, sur la vue par défaut', async () => {
    await renderComposer()
    const radios = within(radiogroup()).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1', '-1', '-1'])
  })

  it('clic sur une autre vue déplace la sélection (aria-checked suit)', async () => {
    await renderComposer()
    const radios = within(radiogroup()).getAllByRole('radio')
    await act(async () => { fireEvent.click(radios[1]) })
    const after = within(radiogroup()).getAllByRole('radio')
    expect(after.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false', 'false', 'false', 'false'])
  })

  it('les flèches déplacent la sélection ET le focus', async () => {
    await renderComposer()
    const radios = within(radiogroup()).getAllByRole('radio')
    await act(async () => { fireEvent.keyDown(radios[0], { key: 'ArrowDown' }) })
    const after = within(radiogroup()).getAllByRole('radio')
    expect(after[1].getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(after[1])
  })
})

describe('AC6 — garde-fous', () => {
  it('quand une seule vue reste activée, son toggle est DISABLED (« au moins une vue »)', async () => {
    // Config composée : seule `tree` activée.
    loadAdminConfig.mockResolvedValue({
      config: { representations_config: { available: ['tree'], default: 'tree' } },
      updatedAt: {},
    })
    await renderComposer()
    // Le toggle de tree = switch verrouillé (dernière activée).
    const treeCard = screen.getByTestId('composer-card-tree')
    const treeSwitch = within(treeCard).getByRole('switch')
    expect(treeSwitch).toBeDisabled()
    // table est désactivée → son toggle reste actionnable.
    const tableCard = screen.getByTestId('composer-card-table')
    expect(within(tableCard).getByRole('switch')).not.toBeDisabled()
  })

  it('décocher la vue par défaut la déplace + affiche un micro-toast', async () => {
    await renderComposer() // [tree(default,on), table(on), icicle(on), sunburst(on), treemap(on), galaxie(on)]
    const treeCard = screen.getByTestId('composer-card-tree')
    await act(async () => { fireEvent.click(within(treeCard).getByRole('switch')) })
    // default déplacé sur table (1ʳᵉ activée restante) ; table+icicle+sunburst+treemap+galaxie restent → 5 radios.
    const radios = within(radiogroup()).getAllByRole('radio')
    expect(radios).toHaveLength(6) // 26-11 : 7 cartes − 1 décochée
    expect(radios[0].getAttribute('aria-checked')).toBe('true') // table = nouveau défaut
    expect(screen.getByTestId('default-moved-toast')).toBeInTheDocument()
  })

  it('rend le bandeau a11y « table toujours disponible »', async () => {
    await renderComposer()
    const banner = screen.getByTestId('table-a11y-banner')
    expect(banner).toHaveTextContent(/lecteurs d’écran/i)
  })
})

describe('AC7 — presets + « Tout activer »', () => {
  it('rend les 2 presets réels + le bouton « Tout activer »', async () => {
    await renderComposer()
    expect(screen.getByTestId('preset-naturaliste')).toBeInTheDocument()
    expect(screen.getByTestId('preset-grand_public')).toBeInTheDocument()
    expect(screen.getByTestId('preset-activate-all')).toBeInTheDocument()
  })

  it('un clic preset « Naturaliste » ouvre sur le tableau (default = table)', async () => {
    await renderComposer() // défaut = tree
    await act(async () => { fireEvent.click(screen.getByTestId('preset-naturaliste')) })
    // Naturaliste = { available: ['table','tree'], default: 'table' } → 1ʳᵉ carte = table cochée.
    const radios = within(radiogroup()).getAllByRole('radio')
    expect(radios[0].getAttribute('aria-checked')).toBe('true')
    // aucun POST : le preset ne fait que pré-remplir.
    expect(save).not.toHaveBeenCalled()
  })
})

describe('AC8 — boucle HERO', () => {
  it('le lien « Voir en direct » pointe /especes en nouvel onglet', async () => {
    await renderComposer()
    const link = screen.getByTestId('voir-en-direct')
    expect(link).toHaveAttribute('href', '/especes')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('Enregistrer POST representations_config avec {available (ordre grille), default}', async () => {
    await renderComposer() // défauts pleins : available [tree,table,icicle,sunburst,treemap,galaxie], default tree
    // Story backlog-admin-13c : rien n'est posté sans modification ; on choisit la vue d'ouverture.
    expect(screen.queryByTestId('save-bar')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: 'Ouvrir sur « Tableau »' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^enregistrer$/i })) })
    expect(save).toHaveBeenCalledTimes(1)
    // ⚠️ Story 26-11 (T4) — le bloc `radial` est ré-émis À CHAQUE enregistrement, même inchangé.
    // La clé est écrite en ENTIER (remplacement de la valeur JSONB) : l'omettre effacerait la
    // profondeur tenant dès que l'admin réordonne ses tuiles. Assertion d'ÉGALITÉ (pas
    // `objectContaining`) pour que l'oubli du bloc fasse rougir ce test, pas seulement le sien.
    expect(save).toHaveBeenCalledWith('representations_config', {
      available: ['tree', 'table', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial'],
      default: 'table',
      radial: { default_depth: 'famille' },
    })
  })
})
