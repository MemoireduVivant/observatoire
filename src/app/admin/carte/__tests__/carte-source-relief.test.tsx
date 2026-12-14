// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le choix de la source d'altitude sur `/admin/carte` (story `backlog-fonds-libres-8-relief-sans-cle`,
 * AC6, AC7, AC9).
 *
 * Le choix part STOCKÉ dans `layers_config.relief`, à côté de la composition (postée résolue). Deux
 * pièges muets : un geste sur la composition qui revient à la référence effaçait le choix de source
 * (la comparaison ne portait que sur la composition), et un enregistrement sans geste sur la source
 * ne doit pas figer le défaut d'usine en base.
 *
 * Banc repris de `carte-panneau-couches.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react'

const maptiler = vi.hoisted(() => ({ apiKey: 'CLE_TEST' }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: maptiler }))

const save = vi.fn(async () => ({ updated_at: new Date('2026-07-30T10:00:00Z') }))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    dernierEchec: () => null,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStyleCartePublie: vi.fn(async () => undefined),
}))

vi.mock('@/components/ChoroplethTaxoSearch', () => ({ default: () => <div /> }))
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({ default: () => <div /> }))
vi.mock('@/components/admin/RampCurationEditor', () => ({ default: () => <div /> }))

import CartePage from '../page'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

beforeEach(() => {
  save.mockClear()
  maptiler.apiKey = 'CLE_TEST'
  loadAdminConfig.mockReset()
})

async function monterEcran(layersConfig?: unknown) {
  loadAdminConfig.mockResolvedValue({ config: layersConfig === undefined ? {} : { layers_config: layersConfig }, updatedAt: {} })
  render(<CartePage />)
  await waitFor(() => expect(loadAdminConfig).toHaveBeenCalled())
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  await waitFor(() => expect(groupeRelief()).toBeInTheDocument())
}

const groupeRelief = () => screen.getByRole('group', { name: /Source du relief/i })
const radio = (nom: RegExp) => within(groupeRelief()).getByRole('radio', { name: nom }) as HTMLInputElement
const caseBloc = (nom: RegExp) =>
  within(screen.getByRole('group', { name: /Blocs exposés/i })).getByRole('checkbox', { name: nom }) as HTMLInputElement

async function enregistrer(): Promise<Record<string, unknown>> {
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))
  const appel = save.mock.calls.find((c) => (c as unknown[])[0] === 'layers_config') as unknown as [string, Record<string, unknown>]
  return appel[1]
}

describe('AC6 : la valeur affichée', () => {
  it('rien de stocké, clé posée : MapTiler (le défaut d\'usine, statu quo biodivhdf)', async () => {
    await monterEcran()
    expect(radio(/MapTiler/)).toBeChecked()
    expect(radio(/MapTiler/)).not.toBeDisabled()
  })

  // Story backlog-fonds-libres-10 (AC8, D10-4) : sans clé, le choix MapTiler n'est plus grisé mais
  // absent, et le paragraphe ne le nomme plus.
  it('rien de stocké, sans clé : « Aucune », et MapTiler absent', async () => {
    maptiler.apiKey = ''
    await monterEcran()
    expect(radio(/Aucune/)).toBeChecked()
    expect(within(groupeRelief()).queryByRole('radio', { name: /MapTiler/ })).toBeNull()
    expect(radio(/Mapterhorn/)).not.toBeDisabled()
    expect(groupeRelief().textContent).not.toMatch(/MapTiler/)
  })

  it('MapTiler stocké sans clé : le choix reste affiché, coché et désactivé', async () => {
    maptiler.apiKey = ''
    await monterEcran({ relief: 'maptiler' })
    expect(radio(/MapTiler/)).toBeChecked()
    expect(radio(/MapTiler/)).toBeDisabled()
  })

  it('le choix stocké l\'emporte sur le défaut', async () => {
    await monterEcran({ relief: 'mapterhorn' })
    expect(radio(/Mapterhorn/)).toBeChecked()
    expect(within(groupeRelief()).getByText(/sans garantie de disponibilité/)).toBeInTheDocument()
  })

  it('MapTiler stocké sans clé : l\'écran le dit (la carte s\'ouvre sans relief)', async () => {
    maptiler.apiKey = ''
    await monterEcran({ relief: 'maptiler' })
    expect(within(groupeRelief()).getByText(/aucune clé MapTiler n.est posée/)).toBeInTheDocument()
  })
})

describe('AC9 : l\'enregistrement', () => {
  it('choisir Mapterhorn le poste, accepté par le schéma', async () => {
    await monterEcran()
    fireEvent.click(radio(/Mapterhorn/))
    const payload = await enregistrer()
    expect(payload.relief).toBe('mapterhorn')
    expect(ADMIN_SCHEMAS.layers_config.safeParse(payload).success).toBe(true)
  })

  it('sans geste sur la source, `relief` reste absent : le défaut d\'usine n\'est pas figé en base', async () => {
    await monterEcran()
    fireEvent.click(caseBloc(/Bâtiments 3D/))
    const payload = await enregistrer()
    expect(payload).not.toHaveProperty('relief')
  })

  it('un aller-retour sur la composition ne perd pas le choix de source', async () => {
    await monterEcran()
    fireEvent.click(radio(/Mapterhorn/))
    // Décocher puis recocher : la composition revient à la référence.
    fireEvent.click(caseBloc(/Bâtiments 3D/))
    fireEvent.click(caseBloc(/Bâtiments 3D/))
    expect(radio(/Mapterhorn/)).toBeChecked()
    const payload = await enregistrer()
    expect(payload.relief).toBe('mapterhorn')
  })

  it('les rampes de « Carte d\'accueil » survivent à un changement de source', async () => {
    await monterEcran({ ramps: { allowed: ['viridis'] } })
    fireEvent.click(radio(/Aucune/))
    const payload = await enregistrer()
    expect(payload).toMatchObject({ relief: 'aucune', ramps: { allowed: ['viridis'] } })
  })
})

describe('AC7 : le libellé du bloc', () => {
  // Story backlog-fonds-libres-9 : le bloc s'appelle « Relief », l'estompage n'est pas de la 3D.
  it('l\'aide du bloc « Relief » parle de la source du relief, plus de la clé MapTiler', async () => {
    await monterEcran()
    const label = caseBloc(/^Relief/).closest('label') as HTMLElement
    expect(label.textContent).toMatch(/source du relief/)
    expect(label.textContent).not.toMatch(/sans clé MapTiler/)
  })
})

// ─── L'estompage IGN (story backlog-fonds-libres-9-estompage-ign, AC10) ───────────────────────
describe('AC10 : l\'estompage IGN dans « Source du relief »', () => {
  it('quatre choix, dans l\'ordre : les sources libres d\'abord, MapTiler en dernier', async () => {
    await monterEcran()
    const noms = within(groupeRelief()).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)
    expect(noms).toEqual(['aucune', 'mapterhorn', 'ign-estompage', 'maptiler'])
  })

  it('son aide dit qu\'il est à plat et ne couvre que la France ; disponible sans clé', async () => {
    maptiler.apiKey = ''
    await monterEcran()
    expect(radio(/Estompage IGN/)).not.toBeDisabled()
    expect(
      within(groupeRelief()).getByText('Relief ombré à plat, sans incliner la vue. France seule. Libre, sans compte.'),
    ).toBeInTheDocument()
  })

  it('stocké, il est coché', async () => {
    await monterEcran({ relief: 'ign-estompage' })
    expect(radio(/Estompage IGN/)).toBeChecked()
  })

  it('le choisir le poste, accepté par le schéma', async () => {
    await monterEcran()
    fireEvent.click(radio(/Estompage IGN/))
    const payload = await enregistrer()
    expect(payload.relief).toBe('ign-estompage')
    expect(ADMIN_SCHEMAS.layers_config.safeParse(payload).success).toBe(true)
  })

  it('les libellés ne disent plus « Relief 3D » : le relief peut être à plat', async () => {
    await monterEcran()
    expect(screen.queryByText(/Relief 3D/)).toBeNull()
    expect(radio(/Aucune/).closest('label')?.textContent).toMatch(/Pas de relief sur la carte\./)
    expect(screen.getByRole('checkbox', { name: /Relief allumé au chargement/ })).toBeInTheDocument()
  })
})
