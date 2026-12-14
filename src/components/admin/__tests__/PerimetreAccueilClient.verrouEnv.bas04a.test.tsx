// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04a-bas-mode-monde-previsualisables` — **AC9 : l'admin dit quand un
 * réglage est verrouillé par l'environnement.**
 *
 * `APP_MODE` (resp. `APP_DEFAULT_WORLD`) posé et valide l'emporte sur la base ET sur le preview.
 * Sans verrou affiché, l'admin choisit, enregistre, voit un toast vert, et le site ne bouge pas :
 * un réglage accepté et sans effet, la panne muette exacte qu'AC-BAS-6 interdit. L'écran
 * désactive donc le contrôle et le dit ; aucune écriture n'est possible, donc aucune capture.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, act } from '@testing-library/react'
import type { AppMode, Monde } from '@/lib/appModeCore'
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
    ouvrirPreview: vi.fn(),
  }),
}))

/** Toutes les écritures des lots, `[clé, valeur]`. */
const ecrits = () => saveMany.mock.calls.flatMap(([changes]) => changes.map((c) => [c.key, c.data]))
const barre = () => screen.queryByTestId('save-bar')

import { PerimetreAccueilClient } from '../PerimetreAccueilClient'

const VERROU = /Verrouillé par l’environnement de l’instance/

const REGNES: RegnePresent[] = [{ regne: 'Animalia', nbTaxons: 10, nbEspeces: 8, nbObs: 100 }]

function renderHome(opts: {
  mode?: AppMode
  world?: Monde | null
  modeVerrouille?: boolean
  mondeImposeParEnv?: Monde | null
}) {
  return render(
    <PerimetreAccueilClient
      initialMode={opts.mode ?? 'dual'}
      initialDefaultWorld={opts.world ?? null}
      initialPerimetreRegnes={null}
      regnesPresents={REGNES}
      modeVerrouille={opts.modeVerrouille}
      mondeImposeParEnv={opts.mondeImposeParEnv}
    />,
  )
}

const sectionTypeAppli = () =>
  screen.getByRole('heading', { name: /type d.application/i }).closest('.modern-card') as HTMLElement

/** Les trois types d'application (story backlog-admin-15 : un radiogroup, plus trois boutons). */
const cartes = () =>
  ['Territoires', 'Espèces', 'Les deux'].map((nom) =>
    within(screen.getByRole('radiogroup', { name: /type d.application/i })).getByRole('radio', {
      name: new RegExp(`^${nom}`),
    }),
  )

const radio = (nom: RegExp) =>
  within(screen.getByRole('radiogroup', { name: /à l’ouverture/i })).getByRole('radio', { name: nom })

const cliquer = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el)
  })
}

/** « Enregistrer » de la barre (story backlog-admin-13b) : sans modification, pas de barre. */
const enregistrer = async () => {
  const b = barre()
  if (b) await cliquer(within(b).getByRole('button', { name: /^enregistrer$/i }))
}

beforeEach(() => {
  saveMany.mockReset()
  saveMany.mockImplementation(reussite)
})

describe('AC9 — `APP_MODE` posé : la carte « Type d’application » est verrouillée', () => {
  it('les trois choix sont désactivés et l’écran dit pourquoi', () => {
    renderHome({ mode: 'territoire', modeVerrouille: true })
    // Story backlog-admin-15 (AC4) : `aria-disabled`, jamais `disabled` (le focus reste dans le groupe).
    for (const c of cartes()) {
      expect(c).toHaveAttribute('aria-disabled', 'true')
      expect(c).not.toBeDisabled()
    }
    expect(within(sectionTypeAppli()).getByText(VERROU)).toBeInTheDocument()
  })

  it('⛔ aucune écriture possible : clic sur une autre carte puis « Enregistrer » ⇒ aucun POST', async () => {
    renderHome({ mode: 'territoire', modeVerrouille: true })
    await cliquer(cartes()[1])
    expect(barre()).toBeNull()
    await enregistrer()
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('contrôle inverse : sans verrou, ni désactivation ni phrase', () => {
    renderHome({ mode: 'territoire' })
    for (const c of cartes()) expect(c).not.toHaveAttribute('aria-disabled')
    expect(screen.queryByText(VERROU)).toBeNull()
  })
})

describe('AC9 — `APP_DEFAULT_WORLD` posé : le choix « À l’ouverture » est verrouillé', () => {
  it('le radio coché est le monde IMPOSÉ, pas la valeur stockée, et l’écran dit pourquoi', () => {
    renderHome({ mode: 'dual', world: 'territoire', mondeImposeParEnv: 'espece' })
    expect(radio(/espèces/i)).toHaveAttribute('aria-checked', 'true')
    expect(radio(/territoires/i)).toHaveAttribute('aria-checked', 'false')
    expect(radio(/espèces/i)).toHaveAttribute('aria-disabled', 'true')
    expect(radio(/territoires/i)).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(VERROU)).toBeInTheDocument()
  })

  it('⛔ aucune écriture possible : clic sur l’autre monde puis « Enregistrer » ⇒ aucun POST', async () => {
    renderHome({ mode: 'dual', world: 'territoire', mondeImposeParEnv: 'espece' })
    await cliquer(radio(/territoires/i))
    expect(radio(/espèces/i)).toHaveAttribute('aria-checked', 'true')
    expect(barre()).toBeNull()
    await enregistrer()
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('le type d’application reste réglable : seul le monde est verrouillé', async () => {
    renderHome({ mode: 'dual', mondeImposeParEnv: 'espece' })
    for (const c of cartes()) expect(c).not.toHaveAttribute('aria-disabled')
    await cliquer(cartes()[0])
    await enregistrer()
    expect(ecrits()).toEqual([['app_mode', { mode: 'territoire' }]])
  })

  it('hors « Les deux », la phrase de mémoire ne promet pas qu’un choix stocké redeviendra actif', () => {
    // Le monde imposé gagnera toujours : « votre choix (Territoires) redeviendra actif » serait faux.
    renderHome({ mode: 'espece', world: 'territoire', mondeImposeParEnv: 'espece' })
    expect(screen.queryByText(/redeviendra actif/)).toBeNull()
  })
})
