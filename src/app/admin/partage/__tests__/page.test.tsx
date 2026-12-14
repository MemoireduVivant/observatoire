// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — page /admin/partage (aiguillage `?monde=`).
 *
 * Story 12-6 (AC3) : le sous-onglet « Espèces » rendait un placeholder honnête.
 * Story 14-5 (AC9) : le placeholder a vécu — les deux mondes rendent le MÊME writer, paramétré
 * par `surface`. Ce fichier teste donc désormais la TRADUCTION `monde` → `surface`.
 *
 * La page est un Server Component async : on l'invoque puis on `render()` l'élément retourné.
 * `PartagePageClient` est stubbé pour isoler la logique d'aiguillage.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/appMode', () => ({
  getAppMode: vi.fn(async () => 'dual'),
}))

// ⚠️ Mock PROP-AWARE (14-5). Un stub aveugle aux props (`() => <div data-testid="…-panel" />`)
// rendrait le MÊME testid pour les deux mondes : le test ne distinguerait plus rien et
// resterait vert même si l'aiguillage envoyait tout le monde sur `territoire`.
vi.mock('../PartagePageClient', () => ({
  default: ({ surface }: { surface: string }) => (
    <div data-testid={`partage-panel-${surface}`}>Panneau {surface}</div>
  ),
}))

import PartagePage from '../page'
import { getAppMode } from '@/lib/appMode'

async function renderPage(monde?: string) {
  const ui = await PartagePage({ searchParams: Promise.resolve(monde ? { monde } : {}) })
  return render(ui)
}

describe('page /admin/partage — aiguillage monde → surface (14-5 AC9)', () => {
  it('monde=especes → writer RÉEL sur la surface `fiche`', async () => {
    await renderPage('especes')
    expect(screen.getByTestId('partage-panel-fiche')).toBeDefined()
    expect(screen.queryByTestId('partage-panel-territoire')).toBeNull()
  })

  it('monde=territoires → writer sur la surface `territoire`', async () => {
    await renderPage('territoires')
    expect(screen.getByTestId('partage-panel-territoire')).toBeDefined()
    expect(screen.queryByTestId('partage-panel-fiche')).toBeNull()
  })

  it('défaut (sans ?monde=) → surface `territoire`', async () => {
    await renderPage()
    expect(screen.getByTestId('partage-panel-territoire')).toBeDefined()
  })

  it('AC9 — le placeholder « disponible avec l’Epic 14 » a DISPARU des deux mondes', async () => {
    // La dette que 14-5 solde (12-6, AC4) : Léa lisait une promesse sur un écran qui lui
    // promettait un réglage.
    const { unmount } = await renderPage('especes')
    expect(screen.queryByTestId('partage-especes-placeholder')).toBeNull()
    expect(screen.queryByText(/disponible avec l’Epic 14/i)).toBeNull()
    unmount()

    await renderPage('territoires')
    expect(screen.queryByTestId('partage-especes-placeholder')).toBeNull()
  })
})

describe('backlog-admin-14a — page « Partage » dans la navigation par monde', () => {
  it('h1 « Partage » sous le fil « Général › Partage »', async () => {
    await renderPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Partage')
    expect(screen.getByRole('navigation', { name: /fil d.ariane/i }).textContent).toBe('Général›Partage')
  })

  it.each([
    ['territoire', 'Espèces'],
    ['espece', 'Territoires'],
  ] as const)('AC3 — mode %s : l’onglet du monde non publié (%s) n’est PAS rendu, même grisé', async (mode, absent) => {
    vi.mocked(getAppMode).mockResolvedValueOnce(mode)
    await renderPage()
    const onglets = screen.getByRole('navigation', { name: /mondes de l.observatoire/i })
    expect(onglets.textContent).not.toContain(absent)
    expect(onglets.querySelector('[aria-disabled]')).toBeNull()
  })
})
