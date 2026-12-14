// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-8-accueil-messages-et-boutons` (BAS-8) — **l'accueil qui
 * s'excusait quatre fois et qui enregistrait sans bouton.**
 *
 * Origine : un retour terrain sur une capture d'écran de `/admin` en bac à sable. Trois défauts
 * s'y cumulaient, et ce que ces tests protègent est ce qui casserait **en silence** :
 *
 *   1. quatre avertissements AMBRE servis AVANT que le visiteur ait lu une ligne sur le produit —
 *      un aveu qui arrive avant la question ne se lit pas comme de l'honnêteté, il se lit comme
 *      de l'anxiété ;
 *   2. une phrase RASSURANTE et FAUSSE en bac à sable (« aucun réglage n'est perdu », là où rien
 *      n'est enregistré) — ⛔ plus grave que les quatre alertes réunies : une alerte jaune se
 *      néglige, **une phrase rassurante se croit** ;
 *   3. trois réglages qui postaient AU CLIC DIRECT, seuls du back-office à le faire.
 *
 * ⚠️ **Cinq des treize AC sont NÉGATIFS**, et c'est le cœur du lot : « aucun POST » ne se prouve
 * pas par l'absence de toast, et « la phrase est tue » ne se prouve pas sans tester l'autre sens
 * (l'AC positif seul laisserait passer une suppression pure et simple).
 *
 * Story backlog-admin-13b : l'écran s'enregistre par la barre (`useAdminDraft` + `SaveBar`), en UN
 * lot (`saveMany`, tout ou rien). Les deux boutons de section deviennent la barre (AC4/AC5), la
 * réussite partielle n'existe plus (AC9, absorbée par l'atomicité de la story 06), un échec garde le
 * réglage à l'écran ET au brouillon au lieu de le rabattre (AC11), et la barre dit le décalage (D5).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, act } from '@testing-library/react'
import type { AppMode, Monde } from '@/lib/appModeCore'
import type { PerimetreRegnes, RegnePresent } from '@/lib/perimetreRegnesCore'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const reussite: SaveManyFn = async (changes) => ({
  updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-04T08:00:00.000Z'])),
  versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
})
const saveMany = vi.fn<SaveManyFn>(reussite)
const mockNotify = vi.fn()
const mockRefusSandbox = vi.fn(() => false)
// Story backlog-admin-14a : l'écran lit le bac à sable par `useAdminConfig().sandbox`, la porte
// déclarée (le provider du layout le pose), et non plus par une prop calculée par la page.
const mockSandbox = { valeur: false }

const mockRefresh = vi.fn()
// Story backlog-admin-14a (AC5) : après un `app_mode` enregistré, l'écran rafraîchit le layout.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
  usePathname: () => '/admin/perimetre',
}))

vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: mockNotify,
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: mockRefusSandbox,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
    ouvrirPreview: vi.fn(),
    sandbox: mockSandbox.valeur,
  }),
}))

import { PerimetreAccueilClient } from '../PerimetreAccueilClient'


/** Les règnes RÉELS d'une base en service — jamais une liste inventée (le produit n'en code aucune en dur). */
const REGNES_BASE_REELLE: RegnePresent[] = [
  { regne: 'Animalia', nbTaxons: 9541, nbEspeces: 7917, nbObs: 3250695 },
  { regne: 'Plantae', nbTaxons: 6, nbEspeces: 2, nbObs: 12 },
  { regne: 'Fungi', nbTaxons: 2, nbEspeces: 0, nbObs: 3 },
]

function renderHome(opts?: {
  mode?: AppMode
  world?: Monde | null
  stored?: PerimetreRegnes | null
  presents?: RegnePresent[]
  sandbox?: boolean
}) {
  mockSandbox.valeur = opts?.sandbox ?? false
  return render(
    <PerimetreAccueilClient
      initialMode={opts?.mode ?? 'dual'}
      initialDefaultWorld={opts?.world ?? null}
      initialPerimetreRegnes={opts?.stored ?? null}
      regnesPresents={opts?.presents ?? REGNES_BASE_REELLE}
      versions={{ app_mode: 'v-mode', default_world: 'v-monde', perimetre_regnes: null }}
    />,
  )
}

/** La carte qui porte ce titre (`AdminCard`). */
const carteDe = (titre: RegExp) =>
  screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement

const TYPE_APPLI = /type d.application/i
const REGNES = /règnes affichés/i

/** Toutes les écritures des lots, `[clé, valeur]`. */
const ecrits = () => saveMany.mock.calls.flatMap(([changes]) => changes.map((c) => [c.key, c.data]))
const barre = () => screen.queryByTestId('save-bar')
const boutonEnregistrer = () => within(barre()!).getByRole('button', { name: /^enregistrer$/i })

const cliquer = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el)
  })
}
/** « Enregistrer » de la barre, s'il y a quelque chose à enregistrer. */
const enregistrer = async () => {
  if (barre()) await cliquer(boutonEnregistrer())
}

/** Un type d'application (story backlog-admin-15 : une option du radiogroup, plus un bouton pressé). */
const carte = (nom: RegExp) =>
  within(screen.getByRole('radiogroup', { name: /type d.application/i })).getByRole('radio', { name: nom })
const radiogroup = () => screen.queryByRole('radiogroup', { name: /à l’ouverture/i })
const caseDe = (regne: RegExp) => screen.getByRole('checkbox', { name: regne }) as HTMLInputElement

beforeEach(() => {
  saveMany.mockReset()
  saveMany.mockImplementation(reussite)
  mockNotify.mockReset()
  mockRefusSandbox.mockReset()
  mockRefusSandbox.mockReturnValue(false)
  mockRefresh.mockReset()
})

// ─── AC1 — plus aucun avertissement ambre ────────────────────────────────────

describe('AC1 — ⛔ aucun paragraphe d’avertissement ambre, en bac à sable comme ailleurs', () => {
  it.each([true, false])('sandbox=%s → aucun `role="note"` sur l’écran', (sandbox) => {
    renderHome({ sandbox, stored: null })
    expect(screen.queryAllByRole('note')).toHaveLength(0)
  })

  it('⛔ et la formule de BAS-7 a disparu du DOM, pas seulement son rôle ARIA', () => {
    renderHome({ sandbox: true })
    expect(screen.queryByText(/ne peut pas voyager dans le lien/i)).toBeNull()
    expect(screen.queryByText(/il ne suivra pas la personne/i)).toBeNull()
  })
})

// ─── AC3 — la phrase fausse, TUE en bac à sable et RENDUE ailleurs ───────────

describe('AC3 — la réassurance est conditionnée, et les DEUX sens sont testés', () => {
  const PHRASE = /revenir en arrière à tout moment/i

  it('hors bac à sable → la phrase EST rendue (elle y est vraie, pour 100 % des tenants)', () => {
    renderHome({ sandbox: false })
    expect(screen.getByText(PHRASE, { exact: false })).toBeInTheDocument()
  })

  it('⛔ en bac à sable → la phrase est ABSENTE (rien n’y est enregistré)', () => {
    renderHome({ sandbox: true })
    expect(screen.queryByText(PHRASE, { exact: false })).toBeNull()
  })

  it('⚠️ l’intitulé de la carte SURVIT dans les deux cas : on tait la phrase, on ne vide pas la carte', () => {
    for (const sandbox of [true, false]) {
      const { unmount } = renderHome({ sandbox })
      expect(screen.getByText(/choisissez ce que vos visiteurs voient/i)).toBeInTheDocument()
      unmount()
    }
  })
})

// ─── AC4 / AC5 : UNE barre, au même libellé que partout ailleurs ────────────

describe('AC4 / AC5 (backlog-admin-13b) : une seule barre « Enregistrer », plus de bouton par carte', () => {
  it('rien de modifié : aucun bouton « Enregistrer » (S3-D1)', () => {
    renderHome()
    expect(screen.queryByRole('button', { name: /^enregistrer$/i })).toBeNull()
  })

  it('une modification dans chaque carte : UN seul « Enregistrer », dans la barre, aucun dans les cartes', async () => {
    renderHome({ stored: null })
    await cliquer(carte(/^Espèces/))
    await cliquer(caseDe(/Plantae/))
    expect(screen.getAllByRole('button', { name: /^enregistrer$/i })).toHaveLength(1)
    expect(within(carteDe(TYPE_APPLI)).queryByRole('button', { name: /^enregistrer$/i })).toBeNull()
    expect(within(carteDe(REGNES)).queryByRole('button', { name: /^enregistrer$/i })).toBeNull()
  })

  it('⛔ le libellé ne change PAS en bac à sable (« le vrai back-office », pas une maquette)', async () => {
    renderHome({ sandbox: true })
    await cliquer(carte(/^Espèces/))
    expect(boutonEnregistrer()).toHaveTextContent(/^enregistrer$/i)
    // …et aucun des noms écartés par D3 (« Prévisualiser » appartient à la barre, rendu seulement
    // quand la page serveur l'active : il ne remplace jamais « Enregistrer »).
    expect(screen.queryByRole('button', { name: /essayer|ajouter au lien/i })).toBeNull()
  })
})

// ─── AC6 — ⛔ le clic n'émet AUCUN POST ──────────────────────────────────────

describe('AC6 : ⛔ AC NÉGATIF : cliquer n’écrit rien (prouvé par l’absence d’appel à `saveMany`)', () => {
  it('cliquer une carte de mode ne poste pas', async () => {
    renderHome({ mode: 'dual' })
    await cliquer(carte(/^Espèces/))
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('…mais l’état AFFICHÉ suit le clic (D5 : le clic affiche, la barre écrit)', async () => {
    renderHome({ mode: 'dual' })
    await cliquer(carte(/^Espèces/))
    expect(carte(/^Espèces/)).toHaveAttribute('aria-checked', 'true')
  })

  it('cliquer une option du radiogroup ne poste pas', async () => {
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    expect(saveMany).not.toHaveBeenCalled()
    expect(within(radiogroup()!).getByRole('radio', { name: /espèces/i })).toHaveAttribute('aria-checked', 'true')
  })

  it('les FLÈCHES du radiogroup ne postent pas non plus (même porte, autre geste)', async () => {
    renderHome({ mode: 'dual', world: 'territoire' })
    const radios = within(radiogroup()!).getAllByRole('radio')
    await act(async () => {
      fireEvent.keyDown(radios[0], { key: 'ArrowDown' })
    })
    expect(saveMany).not.toHaveBeenCalled()
    expect(radios[1]).toHaveAttribute('aria-checked', 'true')
  })

  it('cocher/décocher un règne ne poste pas', async () => {
    renderHome()
    await cliquer(caseDe(/Plantae/))
    expect(saveMany).not.toHaveBeenCalled()
    expect(caseDe(/Plantae/).checked).toBe(false)
  })
})

// ─── AC7 — ⛔ l'aller-retour n'écrit rien ────────────────────────────────────

describe('AC7 : ⛔ AC NÉGATIF, le plus important : un aller-retour ne compte rien et n’écrit rien', () => {
  it('`app_mode` : je change de mode, je reviens → la barre disparaît, rien ne part', async () => {
    renderHome({ mode: 'dual' })
    await cliquer(carte(/^Espèces/))
    expect(barre()).not.toBeNull()
    await cliquer(carte(/^Les deux/))
    expect(barre()).toBeNull()
    await enregistrer()
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('`default_world` : je bascule, je reviens → rien', async () => {
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /territoires/i }))
    expect(barre()).toBeNull()
    await enregistrer()
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('⚠️ `default_world` RIEN EN BASE (`null`) : l’état d’une instance vierge ne se matérialise pas', async () => {
    // `null` et « Territoires » désignent le MÊME rendu : un enregistrement ne doit pas écrire
    // le défaut en base pour un admin qui a simplement cliqué puis s'est ravisé.
    renderHome({ mode: 'dual', world: null })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /territoires/i }))
    expect(barre()).toBeNull()
    await enregistrer()
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('⛔ `perimetre_regnes` À `null` EN BASE, toutes les cases cochées : l’instance vierge n’a rien à enregistrer', () => {
    // Écrire ici la liste complète des règnes figerait le périmètre du tenant tel qu'il est
    // AUJOURD'HUI : un règne apparu demain dans sa base serait invisible à vie.
    renderHome({ stored: null })
    expect(barre()).toBeNull()
  })

  it('⛔ `perimetre_regnes` À `null` : décocher puis recocher ne compte rien', async () => {
    renderHome({ stored: null })
    await cliquer(caseDe(/Plantae/))
    await cliquer(caseDe(/Plantae/))
    expect(barre()).toBeNull()
  })

  it('⚠️ `perimetre_regnes` : décocher PUIS recocher change l’ORDRE, pas l’ENSEMBLE', async () => {
    renderHome({ stored: { regnes: ['Animalia', 'Plantae', 'Fungi'] } })
    await cliquer(caseDe(/Plantae/)) // → ['Animalia', 'Fungi']
    await cliquer(caseDe(/Plantae/)) // → ['Animalia', 'Fungi', 'Plantae'] : même ensemble
    expect(barre()).toBeNull()
    await enregistrer()
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('un vrai changement, lui, PART (sinon la garde ci-dessus serait une tautologie)', async () => {
    renderHome({ stored: null })
    await cliquer(caseDe(/Plantae/))
    await enregistrer()
    expect(ecrits()).toEqual([['perimetre_regnes', { regnes: ['Animalia', 'Fungi'] }]])
  })
})

// ─── AC8 — seules les clés CHANGÉES sont écrites ────────────────────────────

describe('AC8 : seules les clés CHANGÉES partent, chacune avec sa version (backlog-admin-13b, AC3)', () => {
  it('changer le monde d’accueil seul → une entrée, `default_world`, avec sa version', async () => {
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await enregistrer()
    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(saveMany.mock.calls[0][0]).toEqual([{ key: 'default_world', data: { world: 'espece' }, version: 'v-monde' }])
  })

  it('changer le mode seul → une entrée, `app_mode` (INV-A : jamais `features`)', async () => {
    renderHome({ mode: 'dual', world: null })
    await cliquer(carte(/^Espèces/))
    await enregistrer()
    expect(saveMany.mock.calls[0][0]).toEqual([{ key: 'app_mode', data: { mode: 'espece' }, version: 'v-mode' }])
  })

  it('changer les deux cartes → UN lot, une entrée par clé, jamais un payload fusionné', async () => {
    renderHome({ mode: 'dual', world: 'territoire', stored: null })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await cliquer(caseDe(/Fungi/))
    await cliquer(carte(/^Territoires/))
    await enregistrer()
    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(saveMany.mock.calls[0][0]).toEqual([
      { key: 'app_mode', data: { mode: 'territoire' }, version: 'v-mode' },
      { key: 'default_world', data: { world: 'espece' }, version: 'v-monde' },
      // `null` : la ligne n'existe pas encore, le lot l'affirme.
      { key: 'perimetre_regnes', data: { regnes: ['Animalia', 'Plantae'] }, version: null },
    ])
  })

  it('⚠️ après succès, la référence a avancé : la barre disparaît, rien à reposter', async () => {
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await enregistrer()
    expect(barre()).toBeNull()
  })

  it('⛔ …mais après un ÉCHEC, la référence n’avance PAS : le second clic REPOSTE', async () => {
    // Sans cette garde, un premier enregistrement refusé rendrait le second clic parfaitement
    // silencieux — plus aucun POST, et le réglage perdu sans un mot.
    saveMany.mockResolvedValueOnce(null)
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await enregistrer()
    expect(saveMany).toHaveBeenCalledTimes(1)
    await enregistrer()
    expect(saveMany).toHaveBeenCalledTimes(2)
    expect(ecrits().at(-1)).toEqual(['default_world', { world: 'espece' }])
  })
})

// ─── AC9 : la réussite partielle n'existe plus ──────────────────────────────

describe('AC9 (backlog-admin-13b) : un lot tout ou rien : aucune réussite partielle à rédiger', () => {
  it('les deux réglages partent dans le MÊME lot : un échec n’en écrit aucun', async () => {
    saveMany.mockResolvedValueOnce(null)
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await cliquer(carte(/^Territoires/))
    await enregistrer()
    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(saveMany.mock.calls[0][0].map((c) => c.key)).toEqual(['app_mode', 'default_world'])
    // Les deux restent à enregistrer : rien n'est passé à moitié.
    expect(barre()).toHaveTextContent(/2 modifications non enregistrées/)
  })

  it('⛔ l’écran ne rédige plus de message de réussite partielle (le message vient du lot)', async () => {
    saveMany.mockResolvedValueOnce(null)
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await cliquer(carte(/^Territoires/))
    await enregistrer()
    expect(mockNotify).not.toHaveBeenCalled()
  })
})

// ─── AC10 — le refus du bac à sable est NEUTRE ──────────────────────────────

describe('AC10 — en bac à sable, le refus est NEUTRE, jamais rouge', () => {
  beforeEach(() => {
    saveMany.mockResolvedValue(null)
    mockRefusSandbox.mockReturnValue(true)
  })

  it('« Type d’application » → aucun message d’erreur de l’écran (le toast neutre vient du lot)', async () => {
    renderHome({ mode: 'dual', world: 'territoire', sandbox: true })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await enregistrer()
    expect(saveMany).toHaveBeenCalledTimes(1)
    // ⛔ Jamais un message d'échec : en bac à sable, « rien n'a été enregistré » est VRAI mais
    // alarmant, et la démonstration rougirait à chaque clic.
    expect(mockNotify).not.toHaveBeenCalledWith(expect.anything(), true)
  })

  it('⛔ et l’écran GARDE le réglage refusé — sinon le prospect le voit s’effacer sous ses yeux', async () => {
    renderHome({ mode: 'dual', world: 'territoire', sandbox: true })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await enregistrer()
    expect(within(radiogroup()!).getByRole('radio', { name: /espèces/i })).toHaveAttribute('aria-checked', 'true')
    // La référence est ce que le lien emporte : la barre disparaît, comme après un succès.
    expect(barre()).toBeNull()
  })

  it('« Règnes affichés » : même refus neutre, même conservation à l’écran', async () => {
    renderHome({ sandbox: true, stored: null })
    await cliquer(caseDe(/Plantae/))
    await enregistrer()
    expect(ecrits()).toEqual([['perimetre_regnes', { regnes: ['Animalia', 'Fungi'] }]])
    expect(caseDe(/Plantae/).checked).toBe(false)
    expect(mockNotify).not.toHaveBeenCalledWith(expect.anything(), true)
  })
})

// ─── AC11 : un échec garde le réglage à l'écran ─────────────────────────────

describe('AC11 (backlog-admin-13b) : un échec ORDINAIRE garde le réglage à l’écran ET au brouillon', () => {
  beforeEach(() => {
    saveMany.mockResolvedValue(null)
    mockRefusSandbox.mockReturnValue(false) // panne réseau / 422, pas un refus de bac à sable
  })

  it('mode : la carte choisie reste, la barre reste, rien n’est perdu', async () => {
    renderHome({ mode: 'dual', world: null })
    await cliquer(carte(/^Espèces/))
    await enregistrer()
    expect(carte(/^Espèces/)).toHaveAttribute('aria-checked', 'true')
    expect(barre()).not.toBeNull()
  })

  it('monde d’accueil : le choix reste, la barre reste', async () => {
    renderHome({ mode: 'dual', world: 'territoire' })
    await cliquer(within(radiogroup()!).getByRole('radio', { name: /espèces/i }))
    await enregistrer()
    expect(within(radiogroup()!).getByRole('radio', { name: /espèces/i })).toHaveAttribute('aria-checked', 'true')
    expect(barre()).not.toBeNull()
  })

  it('règnes : la case décochée reste, « Annuler » rend la valeur persistée', async () => {
    renderHome({ stored: null })
    await cliquer(caseDe(/Plantae/))
    await enregistrer()
    expect(caseDe(/Plantae/).checked).toBe(false)
    await cliquer(within(barre()!).getByRole('button', { name: 'Annuler' }))
    expect(caseDe(/Plantae/).checked).toBe(true)
  })
})

// ─── D5 : le décalage entre l'écran et la base est DIT, par la barre ────────

describe('D5 (backlog-admin-13b) : la barre avoue le décalage, plus de mention locale', () => {
  it('absente tant que rien n’a bougé', () => {
    renderHome()
    expect(barre()).toBeNull()
    expect(screen.queryByText(/modifications? non enregistrées?/i)).toBeNull()
  })

  it('présente après un clic, et AUCUNE mention locale dans les cartes (AC4)', async () => {
    renderHome({ stored: null })
    await cliquer(caseDe(/Plantae/))
    expect(barre()).toHaveTextContent(/1 modification non enregistrée/)
    expect(within(carteDe(REGNES)).queryByText(/non enregistrée/i)).toBeNull()
    expect(within(carteDe(TYPE_APPLI)).queryByText(/non enregistrée/i)).toBeNull()
  })

  it('disparaît après un enregistrement réussi', async () => {
    renderHome({ stored: null })
    await cliquer(caseDe(/Plantae/))
    await enregistrer()
    expect(barre()).toBeNull()
  })
})
