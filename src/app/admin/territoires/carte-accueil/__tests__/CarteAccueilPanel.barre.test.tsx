// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Territoires › Carte d'accueil » passe au kit et à la barre.
 *
 * Quatre clés (`choropleth_style`, `choropleth_ui`, `layers_config` pour les seules rampes,
 * `choropleth_default`), deux boutons auparavant : un brouillon, un lot, chaque entrée avec la
 * version lue, une carte et une date par clé. Les valeurs postées sont celles des anciens boutons.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-05T12:05:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    sandbox: false,
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/territoires/carte-accueil',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  loadStyleCartePublie: vi.fn(async () => undefined),
  loadZonesEmprise: vi.fn(async (type: string) => ({ emprise: { publiee: true, partsCalculees: true }, type, zones: null })),
}))
vi.mock('@/utils/csvLoader', () => ({ loadTerritoireStats: vi.fn(async () => []) }))

vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

// Le sélecteur de taxon : un témoin qui pose un filtre d'espèce.
vi.mock('@/components/ChoroplethTaxoSearch', () => ({
  default: ({ onChange }: { onChange: (f: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ kind: 'supra', rang: 'ordre', id: 'Odonata', label: 'Odonates' })}>
      filtrer sur les Odonates
    </button>
  ),
}))
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({
  default: ({ label, value, onChange }: { label: string; value: object; onChange: (v: unknown) => void }) => (
    <button type="button" onClick={() => onChange({ ...value, fill_opacity: 0.5 })}>{`opacité 0,5 : ${label}`}</button>
  ),
}))
vi.mock('@/components/admin/RampCurationEditor', () => ({
  default: ({ value, onChange }: { value: string[] | null; onChange: (v: string[] | null) => void }) => (
    <button type="button" onClick={() => onChange(value === null ? ['magma'] : null)}>
      {value === null ? 'curer : magma' : 'retirer la curation'}
    </button>
  ),
}))

// Story `backlog-territoires-6` : la page lit côté serveur les zones montrées autour du territoire
// (clé server-only), son jeton, l'état de l'emprise et les types. Ici, aucune emprise publiée.
vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfig')>()),
  getAdminConfigCached: vi.fn(async () => ({ territories_config: [] })),
  getAdminConfigReperes: vi.fn(async () => ({ seuil_emprise: { version: null, modifieA: null } })),
}))
vi.mock('@/lib/seuilEmprise', () => ({
  getSeuilEmpriseStored: vi.fn(async () => null),
  lireEtatEmprise: vi.fn(async () => ({ publiee: false, partsCalculees: false })),
}))
vi.mock('@/lib/territoireConfigServeur', () => ({
  getTypesTerritoire: vi.fn(async () => []),
}))
// Story `backlog-zones-vides-1-reglage` : la page lit aussi `zones_affichees` (server-only).
vi.mock('@/lib/zonesAfficheesServeur', () => ({
  getZonesAfficheesStored: vi.fn(async () => null),
}))

import CarteAccueilPage from '../page'
import { getAdminConfigReperes } from '@/lib/adminConfig'
import { getSeuilEmpriseStored, lireEtatEmprise } from '@/lib/seuilEmprise'
import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { getZonesAfficheesStored } from '@/lib/zonesAfficheesServeur'

const VERSIONS = {
  choropleth_style: 'v-style',
  choropleth_ui: 'v-niveaux',
  layers_config: 'v-couches',
  choropleth_default: 'v-defaut',
}

function charge(config: Record<string, unknown> = {}, updatedAt: Record<string, string> = {}) {
  return { config, updatedAt, versions: VERSIONS }
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(charge())
})

async function rendre() {
  const vue = render(await CarteAccueilPage())
  await screen.findByRole('heading', { name: 'Choroplèthe par défaut' })
  await act(async () => {})
  return vue
}

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement
const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

describe('Carte d’accueil : structure (AC6)', () => {
  it('un seul h1, `max-w-5xl`, aucun bouton local ni barre avant une modification', async () => {
    const { container } = await rendre()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('une carte par clé, chacune avec SA date', async () => {
    loadAdminConfig.mockResolvedValue(
      charge({}, {
        choropleth_style: '01/10/2026 à 09:00',
        choropleth_ui: '02/10/2026 à 10:00',
        layers_config: '03/10/2026 à 11:00',
        choropleth_default: '04/10/2026 à 12:00',
      }),
    )
    await rendre()
    expect(within(carte('Style de la carte')).getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
    expect(within(carte('Niveaux de filtre taxonomique')).getByText('Modifié le 02/10/2026 à 10:00')).toBeDefined()
    expect(within(carte('Palettes proposées au visiteur')).getByText('Modifié le 03/10/2026 à 11:00')).toBeDefined()
    expect(within(carte('Choroplèthe par défaut')).getByText('Modifié le 04/10/2026 à 12:00')).toBeDefined()
    expect(screen.getAllByText(/Modifié le/)).toHaveLength(4)
  })
})

describe('Carte d’accueil : un seul lot, avec les versions (AC2, AC3, AC9)', () => {
  it('quatre cartes modifiées partent en UN `saveMany`, aux valeurs des anciens boutons', async () => {
    loadAdminConfig.mockResolvedValue(charge({ layers_config: { enabled: false, blocks: ['basemaps'] } }))
    await rendre()
    fireEvent.click(screen.getAllByRole('button', { name: /^opacité 0,5/ })[0])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Espèce' }))
    fireEvent.click(screen.getByRole('button', { name: 'curer : magma' }))
    fireEvent.click(screen.getByRole('button', { name: 'filtrer sur les Odonates' }))
    enregistrer()

    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const lot = saveMany.mock.calls[0][0]
    const entree = (cle: string) => lot.find((c) => c.key === cle)!
    expect(lot.map((c) => c.key)).toEqual(['choropleth_style', 'choropleth_ui', 'layers_config', 'choropleth_default'])
    for (const [cle, version] of Object.entries(VERSIONS)) expect(entree(cle).version).toBe(version)
    expect(entree('choropleth_ui').data).toEqual({ allowed_ranks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille'] })
    // La composition de « Cartes » reprise de la base, seules les rampes changent.
    expect(entree('layers_config').data).toEqual({ enabled: false, blocks: ['basemaps'], ramps: { allowed: ['magma'] } })
    // Le filtre stocké est un IDENTIFIANT (D6).
    expect(entree('choropleth_default').data).toEqual({
      metric: 'obs',
      filtre: { rang: 'ordre', valeur: 'Odonata', label: 'Odonates' },
    })
    expect(Object.values(entree('choropleth_style').data as Record<string, { fill_opacity: number }>)[0].fill_opacity).toBe(0.5)
  })

  it('⛔ instance vierge : aucune analyse choisie, et choisir « obs » ÉCRIT le défaut (la carte se colorera)', async () => {
    // Clé absente ≠ `{ obs, sans filtre }` : absente, la carte s'ouvre sans couleur. L'ancien bouton
    // écrivait la seconde sans geste ; c'est désormais le choix d'une analyse qui l'écrit.
    await rendre()
    const carteDefaut = carte('Choroplèthe par défaut')
    expect(within(carteDefaut).queryAllByRole('button', { pressed: true })).toHaveLength(0)
    expect(within(carteDefaut).getByText(/Aucune analyse n.est ouverte par défaut/)).toBeDefined()
    fireEvent.click(within(carteDefaut).getByRole('button', { name: /Nombre d.observations/ }))
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0][0]).toEqual([
      { key: 'choropleth_default', data: { metric: 'obs', filtre: null }, version: 'v-defaut' },
    ])
  })

  it('un défaut enregistré est coché, et y revenir ne compte rien', async () => {
    loadAdminConfig.mockResolvedValue(charge({ choropleth_default: { metric: 'obs', filtre: null } }))
    await rendre()
    const carteDefaut = carte('Choroplèthe par défaut')
    expect(within(carteDefaut).getByRole('button', { name: /Nombre d.observations/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(carteDefaut).getByRole('button', { name: /Nombre d.espèces/ }))
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(within(carteDefaut).getByRole('button', { name: /Nombre d.observations/ }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('poser puis retirer une curation ne compte aucune modification', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: 'curer : magma' }))
    expect(screen.getByTestId('save-bar')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'retirer la curation' }))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('après le succès, la carte écrite prend la date du lot', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Espèce' }))
    enregistrer()
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
    expect(within(carte('Niveaux de filtre taxonomique')).getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined()
    expect(within(carte('Style de la carte')).queryByText(/Modifié le/)).toBeNull()
  })
})

describe('Zones montrées autour du territoire (story backlog-territoires-6, AC8)', () => {
  it('la clé server-only part dans le MÊME lot, avec le jeton lu côté serveur, et prend sa date', async () => {
    vi.mocked(lireEtatEmprise).mockResolvedValueOnce({ publiee: true, partsCalculees: true })
    vi.mocked(getSeuilEmpriseStored).mockResolvedValueOnce({ seuil_pct: 10, toujours: [{ type: 'com', code: '80001' }], jamais: [] })
    vi.mocked(getAdminConfigReperes).mockResolvedValueOnce({ seuil_emprise: { version: 'v-seuil', modifieA: null } })
    vi.mocked(getTypesTerritoire).mockResolvedValueOnce([{ key: 'com', libelle: 'Communes', enabled: true } as never])
    await rendre()
    const carteZones = carte('Zones montrées autour du territoire')
    const seuil = within(carteZones).getByRole('spinbutton')
    expect((seuil as HTMLInputElement).value).toBe('10')
    fireEvent.change(seuil, { target: { value: '25' } })
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0][0]).toEqual([
      { key: 'seuil_emprise', data: { seuil_pct: 25, toujours: [{ type: 'com', code: '80001' }], jamais: [] }, version: 'v-seuil' },
    ])
    expect(await within(carteZones).findByText(/Modifié le/)).toBeDefined()
  })

  it('sans emprise publiée, la carte le dit et rien n’est modifiable', async () => {
    await rendre()
    const carteZones = carte('Zones montrées autour du territoire')
    expect(within(carteZones).getByText(/Aucun contour de territoire n’est déclaré/)).toBeDefined()
    expect((within(carteZones).getByRole('spinbutton') as HTMLInputElement).closest('fieldset')!.disabled).toBe(true)
  })
})

describe('Zones sans observation (story backlog-zones-vides-1-reglage, AC4)', () => {
  it('la clé server-only part dans le MÊME lot, avec le jeton lu côté serveur, et prend sa date', async () => {
    vi.mocked(getAdminConfigReperes).mockResolvedValueOnce({
      seuil_emprise: { version: null, modifieA: null },
      zones_affichees: { version: 'v-zones', modifieA: null },
    })
    await rendre()
    const carteZones = carte('Zones sans observation')
    expect(within(carteZones).getByRole('radio', { name: /Montrer seulement les zones observées/ })).toHaveProperty('checked', true)
    fireEvent.click(within(carteZones).getByRole('radio', { name: /Montrer aussi les zones sans observation/ }))
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0][0]).toEqual([{ key: 'zones_affichees', data: { mode: 'referentiel' }, version: 'v-zones' }])
    expect(await within(carteZones).findByText(/Modifié le/)).toBeDefined()
  })

  it('une valeur stockée relue telle quelle : le mode coché est celui de la base', async () => {
    vi.mocked(getZonesAfficheesStored).mockResolvedValueOnce({ mode: 'referentiel' })
    await rendre()
    const carteZones = carte('Zones sans observation')
    expect(within(carteZones).getByRole('radio', { name: /Montrer aussi les zones sans observation/ })).toHaveProperty('checked', true)
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('une valeur `departements` posée en psql se lit au statu quo, et l’assainisseur ne la re-poste pas', async () => {
    vi.mocked(getZonesAfficheesStored).mockResolvedValueOnce({ mode: 'departements', departements: ['80'] })
    await rendre()
    const carteZones = carte('Zones sans observation')
    expect(within(carteZones).getByRole('radio', { name: /Montrer seulement les zones observées/ })).toHaveProperty('checked', true)
    fireEvent.click(within(carteZones).getByRole('radio', { name: /Montrer aussi les zones sans observation/ }))
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0][0][0].data).toEqual({ mode: 'referentiel' })
  })
})
