// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — PerimetreAccueilClient (ex-AdminHomeClient, story backlog-admin-14a) : section « Règnes affichés »
 * (story `backlog-perimetre-regnes-admin`).
 *
 * Ce que ces tests protègent, et qui casserait EN SILENCE :
 *   - décocher le dernier règne rendrait le périmètre LIBRE côté résolveur (liste
 *     vide = aucun filtre) donc réafficherait tout — l'inverse du geste ;
 *   - la section ne doit écrire QUE `perimetre_regnes` (discipline INV-A) ;
 *   - une base mono-règne ne doit pas afficher une card inarbitrable ;
 *   - l'écart assumé sur les compteurs précalculés doit être DIT, sinon il se lit
 *     comme un bug.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import type { AppMode } from '@/lib/appModeCore'
import type { RegnePresent } from '@/lib/perimetreRegnesCore'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const mockRefresh = vi.fn()
// Story backlog-admin-14a (AC5) : après un `app_mode` enregistré, l'écran rafraîchit le layout.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
  usePathname: () => '/admin/perimetre',
}))

type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const reussite: SaveManyFn = async (changes) => ({
  updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-04T08:00:00.000Z'])),
  versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
})
// Story backlog-admin-13b : l'écran s'enregistre par la barre, en UN lot (`saveMany`).
const saveMany = vi.fn<SaveManyFn>(reussite)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    // Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
    ouvrirPreview: vi.fn(),
  }),
}))

/** Toutes les écritures des lots, `[clé, valeur]`. */
const ecrits = () => saveMany.mock.calls.flatMap(([changes]) => changes.map((c) => [c.key, c.data]))
const barre = () => screen.queryByTestId('save-bar')

import { PerimetreAccueilClient } from '../PerimetreAccueilClient'


const REGNES_BASE_REELLE: RegnePresent[] = [
  { regne: 'Animalia', nbTaxons: 9541, nbEspeces: 7917, nbObs: 3250695 },
  { regne: 'Plantae', nbTaxons: 6, nbEspeces: 2, nbObs: 12 },
  { regne: 'Fungi', nbTaxons: 2, nbEspeces: 0, nbObs: 3 },
]

function renderHome(opts?: {
  mode?: AppMode
  stored?: { regnes: string[] } | null
  presents?: RegnePresent[]
}) {
  return render(
    <PerimetreAccueilClient
      initialMode={opts?.mode ?? 'dual'}
      initialDefaultWorld={null}
      initialPerimetreRegnes={opts?.stored ?? null}
      regnesPresents={opts?.presents ?? REGNES_BASE_REELLE}
    />,
  )
}

const caseDe = (regne: RegExp) =>
  screen.getByRole('checkbox', { name: regne }) as HTMLInputElement

/**
 * « Enregistrer » de la barre, **c'est lui qui poste depuis BAS-8**, plus la case. La case
 * cochait ET écrivait, seule du back-office avec deux autres réglages du même écran à le faire : le
 * visiteur cherchait un bouton qui n'existait pas. Story backlog-admin-13b : sans modification, il
 * n'y a pas de barre.
 */
const enregistrerRegnes = () => {
  const b = barre()
  if (b) fireEvent.click(within(b).getByRole('button', { name: /^enregistrer$/i }))
}

beforeEach(() => {
  saveMany.mockReset()
  saveMany.mockImplementation(reussite)
})

describe('Rendu de la section', () => {
  it('liste les règnes RÉELS de la base, jamais une liste codée en dur', () => {
    renderHome()
    // « Français (Latin) » depuis backlog-noms-fr-4 (D-N13, AC4) ; la valeur enregistrée reste le latin.
    expect(screen.getByText('Animaux (Animalia)')).toBeInTheDocument()
    expect(screen.getByText('Plantes (Plantae)')).toBeInTheDocument()
    expect(screen.getByText('Champignons (Fungi)')).toBeInTheDocument()
  })

  it('montre le VOLUME avant de couper (2 espèces / 12 obs, pas juste « Plantae »)', () => {
    renderHome()
    expect(screen.getByText(/2 espèces · 12 observations/)).toBeInTheDocument()
  })

  it('« jamais réglé » (null) affiche TOUT coché, sans rien écrire en base', () => {
    renderHome({ stored: null })
    expect(caseDe(/Animalia/).checked).toBe(true)
    expect(caseDe(/Plantae/).checked).toBe(true)
    expect(barre()).toBeNull()
  })

  it('un périmètre stocké est reflété tel quel', () => {
    renderHome({ stored: { regnes: ['Animalia'] } })
    expect(caseDe(/Animalia/).checked).toBe(true)
    expect(caseDe(/Plantae/).checked).toBe(false)
  })

  it('base MONO-RÈGNE ⇒ aucune section (pas de card inarbitrable)', () => {
    renderHome({ presents: [REGNES_BASE_REELLE[0]] })
    expect(screen.queryByRole('heading', { name: /Règnes affichés/i })).toBeNull()
  })

  it('AUCUN règne lisible (DB muette, fail-open) ⇒ aucune section, jamais un titre sur du vide', () => {
    renderHome({ presents: [] })
    expect(screen.queryByRole('heading', { name: /Règnes affichés/i })).toBeNull()
  })
})

describe('Écriture', () => {
  it('⛔ BAS-8 — décocher un règne n’écrit RIEN : la case coche, le bouton poste', async () => {
    renderHome()
    fireEvent.click(caseDe(/Plantae/))
    await waitFor(() => expect(caseDe(/Plantae/).checked).toBe(false))
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('la barre n’écrit QUE `perimetre_regnes` (INV-A)', async () => {
    renderHome()
    fireEvent.click(caseDe(/Plantae/))
    enregistrerRegnes()
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(ecrits()).toEqual([['perimetre_regnes', { regnes: ['Animalia', 'Fungi'] }]])
  })

  // Story backlog-admin-13b : la barre GARDE le réglage après un échec (au lieu de le rabattre).
  it('échec de l’enregistrement : la case décochée reste, la barre reste', async () => {
    saveMany.mockResolvedValueOnce(null)
    renderHome()
    fireEvent.click(caseDe(/Plantae/))
    enregistrerRegnes()
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    expect(caseDe(/Plantae/).checked).toBe(false)
    expect(barre()).not.toBeNull()
  })

  it('le DERNIER règne coché n’est pas décochable (sinon « rien » voudrait dire « tout »)', async () => {
    renderHome({ stored: { regnes: ['Animalia'] } })
    const derniere = caseDe(/Animalia/)
    expect(derniere.disabled).toBe(true)
    fireEvent.click(derniere)
    expect(barre()).toBeNull()
    enregistrerRegnes()
    expect(saveMany).not.toHaveBeenCalled()
    expect(caseDe(/Animalia/).checked).toBe(true)
  })
})

describe('Honnêteté sur la portée', () => {
  it('périmètre restreint ⇒ dit ce qui est retiré ET l’écart des compteurs précalculés', () => {
    renderHome({ stored: { regnes: ['Animalia'] } })
    const note = screen.getByText(/Retiré de l’affichage/)
    expect(note.textContent).toMatch(/Plantae/)
    expect(note.textContent).toMatch(/Fungi/)
    expect(note.textContent).toMatch(/compteurs généraux .* précalculés/i)
  })

  it('périmètre complet ⇒ aucune note (rien à signaler)', () => {
    renderHome({ stored: null })
    expect(screen.queryByText(/Retiré de l’affichage/)).toBeNull()
  })
})
