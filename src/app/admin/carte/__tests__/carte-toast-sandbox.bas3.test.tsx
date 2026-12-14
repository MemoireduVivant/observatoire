// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **AC13** : `/admin/carte` dit la VÉRITÉ
 * sur une écriture refusée.
 *
 * ⛔ **Pourquoi ce fichier existe.** La revue adverse (2026-09-03) avait mesuré
 * que le câblage du message honnête n'était gardé par rien : l'écran affichait « Contraintes
 * enregistrées » en vert sur une écriture refusée en 403. C'est le pire cas nommé par la story :
 * l'écran affirme avoir enregistré ce qu'il n'a pas enregistré.
 *
 * Story backlog-admin-13c : la page n'a plus de toast local. Elle enregistre par la barre
 * (`useAdminDraft` → `useAdminConfig.saveMany`), qui pose le seul toast de la page. Le fichier
 * prouve donc la chaîne avec le **VRAI hook** et la **VRAIE barre**, seul `fetch` simulé : un 403
 * `sandbox_lecture_seule` donne le message du bac à sable, jamais un succès ni une erreur ; une
 * panne donne une erreur, jamais le message du bac à sable.
 *
 * ⚠️ Preuve **de rendu**, pas statique : c'est le TEXTE vu par le prospect qui est le livrable
 * d'AC13, et un test lexical resterait vert sur un branchement inversé.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MESSAGE_REFUS_SANDBOX, SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
import { MESSAGE_FILET_ENREGISTREMENT } from '@/lib/adminMessagesEcriture'

vi.mock('@/components/admin/SandboxChargeProvider', () => ({
  useSandboxCharge: () => ({ enregistrer: vi.fn(), entrees: new Map(), sandbox: true }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/carte',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: vi.fn(async () => ({ config: {}, updatedAt: {} })),
}))

import { CartesPageClient } from '../CartesPageClient'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Une modification sur la carte des contraintes, puis « Enregistrer » de la barre. */
async function modifierEtEnregistrer() {
  render(<CartesPageClient />)
  fireEvent.click(await screen.findByRole('switch', { name: 'Limiter la zone de navigation' }))
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
}

describe('BAS-3 / AC13 — `/admin/carte` dit la VÉRITÉ sur une écriture refusée', () => {
  it('⛔ refus du bac à sable ⇒ le message honnête, jamais un succès', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: SANDBOX_LECTURE_SEULE }) })
    await modifierEtEnregistrer()

    await waitFor(() => expect(screen.getByText(MESSAGE_REFUS_SANDBOX)).toBeTruthy())
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/config/batch/')
    // Le mensonge d'origine : un toast VERT de succès sur un POST refusé en 403.
    expect(screen.queryByText('Contraintes enregistrées')).toBeNull()
    expect(screen.queryByText(/^Enregistré/)).toBeNull()
    // La capture avance la référence : la barre disparaît, le bandeau annonce le réglage emporté.
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
  })

  it('⚠️ contrôle anti-tautologie — hors bac à sable, l’échec reste une ERREUR, et la barre reste', async () => {
    // Sans ce cas, le fichier serait vert sur un écran qui dirait « Bac à sable » à TOUT
    // le monde, y compris à l'exploitant dont l'enregistrement a réellement échoué.
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'panne' }) })
    await modifierEtEnregistrer()

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled())
    // Story backlog-admin-06 (AC13) : la cause servie par le hook, ou le filet quand il n'en a pas.
    expect(screen.getByText(MESSAGE_FILET_ENREGISTREMENT)).toBeTruthy()
    expect(screen.queryByText(MESSAGE_REFUS_SANDBOX)).toBeNull()
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
  })
})
