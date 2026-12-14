// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-8 — **AC2 et AC10, avec le VRAI hook et le VRAI bandeau.**
 *
 * ⛔ **Ces deux AC ne peuvent pas être prouvés avec `useAdminConfig` mocké**, et c'est tout leur
 * intérêt :
 *
 *   - **AC2 est un AC NÉGATIF de non-régression.** BAS-8 retire quatre avertissements « sans
 *     filet » au motif que le bandeau porte déjà l'information. Si cette hypothèse est fausse, la
 *     story ne désencombre pas : elle SUPPRIME un aveu. La vérification passe donc par un rendu du
 *     bandeau, jamais par la seule absence de la mention.
 *   - **AC10 est une chaîne de six maillons** (bouton → `save` → 403 `sandbox_lecture_seule` →
 *     `enregistrerDansCharge` → accumulateur → bandeau). Couper n'importe lequel laisse l'écran
 *     parfaitement normal et la suite verte — c'est la leçon de BAS-2 et de S6 (retirer une prop
 *     laissait 674 tests verts sur 49 fichiers).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, fireEvent, act } from '@testing-library/react'
import { SandboxChargeProvider } from '../SandboxChargeProvider'
import { SandboxBanner } from '../SandboxBanner'
const mockRefresh = vi.fn()
// Story backlog-admin-14a (AC5) : après un `app_mode` enregistré, l'écran rafraîchit le layout.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
  usePathname: () => '/admin/perimetre',
}))

import { PerimetreAccueilClient } from '../PerimetreAccueilClient'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import type { RegnePresent } from '@/lib/perimetreRegnesCore'


const REGNES_BASE_REELLE: RegnePresent[] = [
  { regne: 'Animalia', nbTaxons: 9541, nbEspeces: 7917, nbObs: 3250695 },
  { regne: 'Plantae', nbTaxons: 6, nbEspeces: 2, nbObs: 12 },
  { regne: 'Fungi', nbTaxons: 2, nbEspeces: 0, nbObs: 3 },
]

/** Le back-office en bac à sable : l'écran RÉEL, sous le provider et le bandeau RÉELS. */
function rendreBacASable() {
  return render(
    <SandboxChargeProvider sandbox>
      <SandboxBanner />
      <PerimetreAccueilClient
        initialMode="dual"
        initialDefaultWorld="territoire"
        initialPerimetreRegnes={null}
        regnesPresents={REGNES_BASE_REELLE}
      />
    </SandboxChargeProvider>
  )
}

/** Le serveur refuse TOUTE écriture en bac à sable — 403 au code machine dédié (BAS-3). */
const refusSandbox = () =>
  vi.fn(async () => ({
    ok: false,
    status: 403,
    json: async () => ({ error: SANDBOX_LECTURE_SEULE }),
  }))

/**
 * « Enregistrer » de la barre (story backlog-admin-13b) : un seul bouton pour la page, quelle que
 * soit la carte modifiée. Le titre ne sert qu'à dire, au site d'appel, ce qu'on enregistre.
 */
const boutonEnregistrer = (_carte: RegExp) =>
  within(screen.getByTestId('save-bar')).getByRole('button', { name: /^enregistrer$/i })

/**
 * ⚠️ Plusieurs tours : le bandeau compresse la charge par `CompressionStream` (API de flux), donc
 * il ne connaît son verdict qu'au tick suivant. Un seul `await` lirait l'état vide, c'est-à-dire un
 * bandeau parfaitement honnête mais qui n'a encore rien à dire.
 */
const laisserLeBandeauCalculer = async () => {
  for (let tour = 0; tour < 6; tour++) {
    await act(async () => {
      await new Promise((resoudre) => setTimeout(resoudre, 5))
    })
  }
}

const cliquer = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el)
  })
}

/** Un type d'application (story backlog-admin-15 : une option du radiogroup). */
const typeAppli = (nom: RegExp) =>
  within(screen.getByRole('radiogroup', { name: /type d.application/i })).getByRole('radio', { name: nom })

beforeEach(() => {
  vi.stubGlobal('fetch', refusSandbox())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('BAS-8 / AC10 — la chaîne bouton → 403 → accumulateur → bandeau, de bout en bout', () => {
  it('⛔ le bouton poste RÉELLEMENT (`/api/admin/config/batch/`), le refus est neutre, la charge capture', async () => {
    rendreBacASable()
    await cliquer(within(screen.getByRole('radiogroup', { name: /à l’ouverture/i })).getByRole('radio', { name: /espèces/i }))
    await cliquer(boutonEnregistrer(/type d.application/i))
    await laisserLeBandeauCalculer()

    // 1 — une écriture est bien partie, sur la seule clé changée (AC8).
    const appels = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
    expect(appels).toHaveLength(1)
    // Story backlog-admin-06 : `save` est un lot d'une entrée, posté sur la route par lot.
    expect(appels[0][0]).toBe('/api/admin/config/batch/')
    expect(JSON.parse((appels[0][1] as { body: string }).body)).toEqual({
      changes: [{ key: 'default_world', data: { world: 'espece' } }],
    })

    // 2 — le toast est NEUTRE : en démonstration, un rouge à chaque clic est l'inverse de la promesse.
    expect(screen.getByText(MESSAGE_REFUS_SANDBOX)).toBeInTheDocument()

    // 3 — ⛔ AC2 : l'accumulateur a reçu la section. ⚠️ Inversé par backlog-admin-04a (décision du
    //     2026-10-02) : `default_world` VOYAGE désormais dans le lien. Le bandeau ne
    //     l'avoue plus comme non portable, il la compte parmi ce que le lien emporte.
    expect(screen.queryByText(/ne voyage pas dans le lien/i)).toBeNull()
    expect(screen.getByText(/Ce lien emporte 1 réglage/)).toBeInTheDocument()
  })

  // ⚠️ Inversé par backlog-admin-04b (décision du 2026-10-02) : les règnes affichés
  // VOYAGENT désormais dans le lien. Le bandeau ne les avoue plus comme non portables, il les compte
  // parmi ce que le lien emporte. La chaîne reste prouvée de bout en bout : le clic poste la clé.
  it('⛔ AC2 — `perimetre_regnes` AUSSI : la case cochée poste, et le lien EMPORTE le réglage', async () => {
    rendreBacASable()
    await cliquer(screen.getByRole('checkbox', { name: /Plantae/ }))
    await cliquer(boutonEnregistrer(/règnes affichés/i))
    await laisserLeBandeauCalculer()

    const appels = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
    expect(appels).toHaveLength(1)
    const [change] = JSON.parse((appels[0][1] as { body: string }).body).changes
    expect(change.key).toBe('perimetre_regnes')
    expect(screen.queryByText(/ne voyage pas dans le lien/i)).toBeNull()
    expect(screen.getByText(/Ce lien emporte 1 réglage/)).toBeInTheDocument()
    // ⛔ Jamais l'identifiant technique sous les yeux du visiteur.
    expect(document.body.textContent).not.toContain('perimetre_regnes')
  })

  /**
   * ⛔ **`app_mode` n'était exercé par AUCUN des trois cas — sonde exécutée en revue adverse :
   * remplacer le `save('app_mode', …)` d'`enregistrerMode` par un `null` constant laissait ce
   * fichier 3/3 VERT.** Les deux premiers cas ne cliquent qu'une radio ou une case, donc
   * `modeChange` est faux et `enregistrerMode` rend `'skip'` : la chaîne
   * `save → enregistrerDansCharge → bandeau` n'était prouvée que pour `default_world` et
   * `perimetre_regnes`. Le relevé navigateur de la story le disait sans le voir — le bandeau
   * observé nommait « le monde d'accueil, le périmètre taxonomique », jamais « les mondes
   * publiés ». C'est pourtant la clé que l'AC2 cite en exemple.
   */
  // ⚠️ Inversé par backlog-admin-04a : `app_mode` est portable, le bandeau ne la nomme plus comme
  // un réglage qui ne voyage pas. La sonde de revue reste vraie : ce cas est le seul qui fasse
  // passer `enregistrerMode` par `save`, donc par l'accumulateur.
  it('⛔ AC2 — `app_mode` AUSSI : la carte cliquée poste, et le lien EMPORTE le réglage', async () => {
    rendreBacASable()
    await cliquer(typeAppli(/^Espèces/))
    await cliquer(boutonEnregistrer(/type d.application/i))
    await laisserLeBandeauCalculer()

    const appels = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
    expect(appels).toHaveLength(1)
    expect(JSON.parse((appels[0][1] as { body: string }).body)).toEqual({
      changes: [{ key: 'app_mode', data: { mode: 'espece' } }],
    })
    expect(screen.queryByText(/ne voyage pas dans le lien/i)).toBeNull()
    expect(screen.getByText(/Ce lien emporte 1 réglage/)).toBeInTheDocument()
  })

  it('⛔ backlog-admin-04a (revue) : l’aller-retour Espèces puis double POSTE le retour : le lien suit l’écran', async () => {
    rendreBacASable()
    await cliquer(typeAppli(/^Espèces/))
    await cliquer(boutonEnregistrer(/type d.application/i))
    await cliquer(typeAppli(/^Les deux/))
    await cliquer(boutonEnregistrer(/type d.application/i))

    const appels = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls
    // Sans le correctif, le second clic tombait sur « Aucune modification » (comparé à la BASE) :
    // aucun POST, aucune capture, et le lien restait limité à Espèces.
    expect(appels).toHaveLength(2)
    expect(JSON.parse((appels[1][1] as { body: string }).body)).toEqual({
      changes: [{ key: 'app_mode', data: { mode: 'dual' } }],
    })
  })

  it('⛔ AC6 — sans clic sur « Enregistrer », AUCUN appel réseau et AUCUN aveu (le lot ne s’amorce pas tout seul)', async () => {
    rendreBacASable()
    await cliquer(screen.getByRole('checkbox', { name: /Plantae/ }))
    await cliquer(within(screen.getByRole('radiogroup', { name: /à l’ouverture/i })).getByRole('radio', { name: /espèces/i }))
    await laisserLeBandeauCalculer()

    expect((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)
    // ⚠️ Avant BAS-8, le clic direct postait : le bandeau annonçait « Ce lien emporte 1 réglage »
    // pour un simple geste d'exploration.
    expect(screen.queryByText(/ne voyage pas dans le lien/i)).toBeNull()
    expect(screen.getByText(/aucun réglage à emporter/i)).toBeInTheDocument()
  })
})
