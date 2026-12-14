// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `CarteAccueilPanel` (story backlog-admin-14a, page « Territoires › Carte d'accueil »).
 *
 * Repris de `carte-panneau-couches.test.tsx` (`/admin/carte`), d'où viennent le style de la carte,
 * ses rampes et l'analyse par défaut :
 *  - AC12 de backlog-admin-06 : un enregistrement est UN lot, et la mémoire de `layers_config`
 *    suit la base (story backlog-admin-13c : la barre de la page, qui ne poste que ce qui a bougé) ;
 *  - ADR-04 : « Niveaux de filtre taxonomique autorisés » est GRISÉ quand le filtre n'est pas
 *    exposé, désormais lu sur la composition PERSISTÉE du panneau « Couches » (page « Cartes ») ;
 *  - AC9 de 14a : cette page n'écrit de `layers_config` que les rampes, sur l'état persisté.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react'

const save = vi.fn(async () => ({ updated_at: new Date('2026-07-30T10:00:00Z') }))
const dernierEchec = vi.fn((): string | null => null)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    dernierEchec,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    dernierRefusSandbox: () => false,
    sandbox: false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  // Story backlog-admin-05 : clé `choropleth_style` absente ⇒ l'écran lit le style publié.
  loadStyleCartePublie: vi.fn(async () => undefined),
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
vi.mock('@/components/ChoroplethTaxoSearch', () => ({
  default: () => <div data-testid="stub-taxo-search" />,
}))
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({
  default: () => <div data-testid="stub-style-editor" />,
}))
// Stub CLIQUABLE, pour changer la curation sans monter l'éditeur.
vi.mock('@/components/admin/RampCurationEditor', () => ({
  default: ({ onChange }: { onChange: (v: string[] | null) => void }) => (
    <button type="button" data-testid="stub-ramp-curation" onClick={() => onChange(['magma'])}>
      choisir magma
    </button>
  ),
}))

import { CarteAccueilPanel } from '../CarteAccueilPanel'

const EMPTY_CONFIG = { config: {}, updatedAt: {} }

beforeEach(() => {
  save.mockReset()
  save.mockImplementation(async () => ({ updated_at: new Date('2026-07-30T10:00:00Z') }))
  dernierEchec.mockReset()
  dernierEchec.mockReturnValue(null)
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY_CONFIG)
})

/** Monte l'écran et attend que le prefill soit RÉELLEMENT passé (cf. `carte-panneau-couches`). */
async function monterEcran(config: unknown = EMPTY_CONFIG) {
  loadAdminConfig.mockResolvedValue(config)
  render(<CarteAccueilPanel />)
  await waitFor(() => expect(loadAdminConfig).toHaveBeenCalled())
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  await waitFor(() => expect(niveaux()).toBeInTheDocument())
}

const niveaux = () => screen.getByRole('group', { name: /Niveaux de filtre taxonomique autorisés/i })
const caseNiveau = (nom: RegExp) => within(niveaux()).getByRole('checkbox', { name: nom }) as HTMLInputElement
const enregistrer = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

describe('AC12 · un enregistrement : un lot, une mémoire fidèle', () => {
  it('succès : UN lot des clés modifiées, la barre disparaît', async () => {
    await monterEcran()
    fireEvent.click(caseNiveau(/Espèce$/i))
    fireEvent.click(screen.getByTestId('stub-ramp-curation'))
    enregistrer()
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(save.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['choropleth_ui', 'layers_config'])
    expect(screen.queryByText('Rampes enregistrées')).toBeNull()
  })

  it('échec du lot puis nouvel essai SANS remount : le payload repart de la base, pas du lot refusé', async () => {
    await monterEcran({ config: { layers_config: { blocks: ['basemaps'], ramps: { allowed: ['viridis'] } } }, updatedAt: {} })
    fireEvent.click(caseNiveau(/Espèce$/i))
    fireEvent.click(screen.getByTestId('stub-ramp-curation')) // l'admin choisit « magma »
    save.mockImplementation(async (cle: string) => (cle === 'choropleth_ui' ? null : { updated_at: new Date() }) as never)
    enregistrer()
    await waitFor(() => expect(save).toHaveBeenCalledWith('choropleth_ui', expect.anything()))
    // L'échec garde le brouillon : la barre reste, rien n'est annoncé comme enregistré.
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()

    save.mockClear()
    save.mockImplementation(async () => ({ updated_at: new Date() }) as never)
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))
    const appel = save.mock.calls.find((c) => (c as unknown[])[0] === 'layers_config') as unknown as [string, Record<string, unknown>]
    // La composition persistée est reprise telle quelle ; seule la curation est celle de l'écran.
    expect(appel[1]).toEqual({ blocks: ['basemaps'], ramps: { allowed: ['magma'] } })
  })
})

describe('backlog-admin-14a / AC9 — cette page n’écrit que les rampes de `layers_config`', () => {
  it('la composition du panneau « Couches » est reprise de la BASE, jamais réécrite autrement', async () => {
    await monterEcran({
      config: { layers_config: { enabled: false, blocks: ['basemaps', 'choropleth'], defaults: { buildings3d: true, terrain3d: false } } },
      updatedAt: {},
    })
    fireEvent.click(screen.getByTestId('stub-ramp-curation'))
    enregistrer()
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))
    const appel = save.mock.calls.find((c) => (c as unknown[])[0] === 'layers_config') as unknown as [string, Record<string, unknown>]
    expect(appel[1]).toEqual({
      enabled: false,
      blocks: ['basemaps', 'choropleth'],
      defaults: { buildings3d: true, terrain3d: false },
      ramps: { allowed: ['magma'] },
    })
  })

  it('aucune case du panneau « Couches » sur cette page : elle se règle sur « Cartes »', async () => {
    await monterEcran()
    expect(screen.queryByRole('group', { name: /Blocs exposés/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /Enregistrer/i })).toBeNull()
  })
})

describe('ADR-04 — grisage de « Niveaux de filtre taxonomique autorisés », sur la composition PERSISTÉE', () => {
  it('filtre exposé (instance vierge) ⇒ la section est pilotable (précondition)', async () => {
    await monterEcran()
    expect(caseNiveau(/Groupe d'espèces/i)).not.toBeDisabled()
  })

  it('parent `choropleth` absent en base ⇒ section grisée (le cas le plus courant)', async () => {
    // ⚠️ Le prédicat est `isLayerBlockVisible`, jamais `blocks.includes('choropleth_filters')` :
    // ici l'enfant est EN BASE, mais son parent n'y est pas, donc le filtre n'est pas affiché.
    await monterEcran({ config: { layers_config: { blocks: ['basemaps', 'choropleth_filters'] } }, updatedAt: {} })
    expect(caseNiveau(/Groupe d'espèces/i)).toBeDisabled()
    expect(screen.getByRole('link', { name: 'Cartes' })).toHaveAttribute('href', '/admin/carte')
  })

  it('encart masqué en base ⇒ section grisée aussi', async () => {
    await monterEcran({ config: { layers_config: { enabled: false } }, updatedAt: {} })
    expect(caseNiveau(/Groupe d'espèces/i)).toBeDisabled()
  })

  it('grisée ≠ EFFACÉE : les niveaux restent cochés, et un enregistrement voisin ne les touche pas', async () => {
    await monterEcran({ config: { layers_config: { blocks: ['basemaps'] } }, updatedAt: {} })
    expect(caseNiveau(/Groupe d'espèces/i)).toBeChecked()
    // Story backlog-admin-13c : la barre ne poste que ce qui a bougé ; les niveaux grisés restent
    // en base tels quels, jamais réécrits ni vidés.
    fireEvent.click(screen.getByTestId('stub-ramp-curation'))
    enregistrer()
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))
    expect(save.mock.calls.map((c) => (c as unknown[])[0])).not.toContain('choropleth_ui')
    expect(caseNiveau(/Groupe d'espèces/i)).toBeChecked()
  })
})
