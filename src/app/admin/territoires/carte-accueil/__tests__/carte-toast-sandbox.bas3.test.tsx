// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **AC13, le cran que la story a câblé
 * sans le prouver** : les toasts LOCAUX de la carte d'accueil (`CarteAccueilPanel`, story
 * backlog-admin-14a ; les toasts de « Cartes » restent gardés dans `src/app/admin/carte`).
 *
 * ⛔ **Pourquoi ce fichier existe.** La revue adverse (2026-09-03) a exécuté
 * la mutation totale du câblage — `dernierRefusSandbox() || estRefusSandbox(e)` remplacé par
 * `false` dans `carte/page.tsx` — et a mesuré **58 tests verts sur 58**. Le câblage le plus
 * cher de la story n'était donc gardé par rien : les 14 fichiers de tests d'écrans posent tous
 * `dernierRefusSandbox: () => false`, c'est-à-dire qu'aucun n'exerce la branche honnête.
 *
 * Ce qui était en jeu n'est pas cosmétique. `save()` de `useAdminConfig` **ne throw jamais**
 * (il rend `null`) : avant BAS-3, le `catch` de `saveConstraints` était donc MORT et la ligne
 * de succès s'exécutait quoi qu'il arrive — l'écran affichait **« Contraintes enregistrées »
 * en vert sur une écriture refusée en 403**. C'est le pire cas nommé par la story : l'écran
 * affirme avoir enregistré ce qu'il n'a pas enregistré. La correction est livrée ; ce fichier
 * est ce qui l'empêche de repartir en silence.
 *
 * ⚠️ Preuve **de rendu**, pas statique : c'est le TEXTE vu par le prospect qui est le livrable
 * d'AC13, et un test lexical resterait vert sur un branchement inversé.
 *
 * Story backlog-admin-13c : la page n'a plus de toast local ; elle enregistre par la barre
 * (`useAdminDraft` → `useAdminConfig.saveMany`), qui pose le seul toast de la page. Le fichier
 * prouve donc la chaîne avec le VRAI hook et la VRAIE barre, seul `fetch` simulé.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MESSAGE_REFUS_SANDBOX, SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
import { MESSAGE_FILET_ENREGISTREMENT } from '@/lib/adminMessagesEcriture'

vi.mock('@/components/admin/SandboxChargeProvider', () => ({
  useSandboxCharge: () => ({ enregistrer: vi.fn(), entrees: new Map(), sandbox: false }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/territoires/carte-accueil',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: vi.fn(async () => ({ config: {}, updatedAt: {} })),
  // Story backlog-admin-05 : clé `choropleth_style` absente ⇒ l'écran lit le style publié.
  loadStyleCartePublie: vi.fn(async () => undefined),
}))

vi.mock('@/components/ChoroplethTaxoSearch', () => ({ default: () => <div /> }))
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({ default: () => <div /> }))
vi.mock('@/components/admin/RampCurationEditor', () => ({ default: () => <div /> }))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
import { CarteAccueilPanel } from '../CarteAccueilPanel'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Deux cartes modifiées (un niveau de filtre, l'analyse par défaut), puis « Enregistrer ». */
async function modifierEtEnregistrer() {
  render(<CarteAccueilPanel />)
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Espèce' }))
  // L'analyse par défaut : la première qui n'est pas déjà choisie.
  fireEvent.click(screen.getAllByRole('button', { pressed: false })[0])
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
}

describe('BAS-3 / AC13 — la carte d’accueil dit la VÉRITÉ sur une écriture refusée', () => {
  it('⛔ refus du bac à sable ⇒ le message honnête, jamais un succès, et UN lot pour les deux cartes', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: SANDBOX_LECTURE_SEULE }) })
    await modifierEtEnregistrer()

    await waitFor(() => expect(screen.getByText(MESSAGE_REFUS_SANDBOX)).toBeTruthy())
    expect(screen.queryByText('Rampes enregistrées')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const corps = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body) as { changes: { key: string }[] }
    expect(corps.changes.map((c) => c.key).sort()).toEqual(['choropleth_default', 'choropleth_ui'])
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
  })

  it('⚠️ contrôle anti-tautologie — hors bac à sable, l’échec reste une ERREUR, et la barre reste', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'panne' }) })
    await modifierEtEnregistrer()
    await waitFor(() => expect(screen.getByText(MESSAGE_FILET_ENREGISTREMENT)).toBeTruthy())
    expect(screen.queryByText(MESSAGE_REFUS_SANDBOX)).toBeNull()
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
  })
})
