// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-2 (AC6 à AC9) : les crédits des fonds sur l'écran Cartes.
 *
 * Preuve de RENDU avec le vrai hook de brouillon et la vraie barre : seuls `fetch` et l'aperçu
 * MapLibre (chargé par `next/dynamic`, que jsdom ne sait pas dessiner) sont simulés. Le double de
 * l'aperçu expose les props qu'il reçoit : c'est ce que l'écran lui confie qui est vérifié ici, la
 * construction de l'attribution l'est par `basemapConfig.test.ts`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

vi.mock('@/components/admin/SandboxChargeProvider', () => ({
  useSandboxCharge: () => ({ enregistrer: vi.fn(), entrees: new Map(), sandbox: false }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/carte',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('next/dynamic', () => ({
  default: () =>
    function ApercuDouble(props: { url: string; credits: unknown }) {
      return <div data-testid="apercu-fond" data-url={props.url} data-credits={JSON.stringify(props.credits)} />
    },
}))

const charge = vi.hoisted(() => ({ basemaps: undefined as unknown }))

vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: vi.fn(async () => ({ config: { basemaps: charge.basemaps }, updatedAt: {} })),
}))

import { CartesPageClient } from '../CartesPageClient'

const URL_TUILES = 'https://tile.opentopomap.org/{z}/{x}/{y}.png'
const base = { predefined: ['basic-v2'], dark_basemaps: [], api_keys: {}, labels: {}, default: 'basic-v2' }
const fondStocke = { key: 'custom-1', name: 'OpenTopoMap', url: URL_TUILES }

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ updated_at: {} }) }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const saisir = (nom: string | RegExp, valeur: string) => fireEvent.change(screen.getByLabelText(nom), { target: { value: valeur } })

const corpsEnvoye = async () => {
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  return JSON.stringify(JSON.parse(fetchMock.mock.calls[0][1].body as string))
}

describe('AC6 : le formulaire « Ajouter un fond » exige une mention', () => {
  it('« Ajouter » reste inactif sans mention, puis le fond part avec ses deux mentions', async () => {
    charge.basemaps = { ...base, custom: [] }
    render(<CartesPageClient />)
    await screen.findByLabelText('Nom du fond à ajouter')
    saisir('Nom du fond à ajouter', 'OpenTopoMap')
    saisir('URL XYZ du fond à ajouter', URL_TUILES)

    const ajouter = screen.getByRole('button', { name: 'Ajouter' })
    expect(ajouter).toBeDisabled()

    saisir('Mention 1 du fond à ajouter', '© OpenStreetMap contributors')
    saisir('Lien de la mention 1 du fond à ajouter', 'https://www.openstreetmap.org/copyright')
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter une mention' }))
    saisir('Mention 2 du fond à ajouter', '© OpenTopoMap (CC-BY-SA)')
    expect(ajouter).toBeEnabled()

    fireEvent.click(ajouter)
    const barre = await screen.findByTestId('save-bar')
    fireEvent.click(within(barre).getByRole('button', { name: 'Enregistrer' }))
    const ecrit = await corpsEnvoye()
    expect(ecrit).toContain(
      '"credits":[{"label":"© OpenStreetMap contributors","href":"https://www.openstreetmap.org/copyright"},{"label":"© OpenTopoMap (CC-BY-SA)"}]',
    )
  })

  it('un lien non https est signalé et garde « Ajouter » inactif', async () => {
    charge.basemaps = { ...base, custom: [] }
    render(<CartesPageClient />)
    await screen.findByLabelText('Nom du fond à ajouter')
    saisir('Nom du fond à ajouter', 'OpenTopoMap')
    saisir('URL XYZ du fond à ajouter', URL_TUILES)
    saisir('Mention 1 du fond à ajouter', 'OSM')
    saisir('Lien de la mention 1 du fond à ajouter', 'http://www.openstreetmap.org/copyright')
    expect(screen.getByText('Le lien doit commencer par https://.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled()
  })

  it('trois mentions au plus', async () => {
    charge.basemaps = { ...base, custom: [] }
    render(<CartesPageClient />)
    await screen.findByLabelText('Nom du fond à ajouter')
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter une mention' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter une mention' }))
    expect(screen.getByLabelText('Mention 3 du fond à ajouter')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Ajouter une mention' })).toBeNull()
  })

  it('modifier l’URL d’un fond existant sans mention bloque l’enregistrement, jusqu’à la mention', async () => {
    charge.basemaps = { ...base, custom: [fondStocke] }
    render(<CartesPageClient />)
    await screen.findByLabelText('URL XYZ du fond OpenTopoMap')
    saisir('URL XYZ du fond OpenTopoMap', 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png')

    const barre = await screen.findByTestId('save-bar')
    expect(within(barre).getByText(/OpenTopoMap.*au moins une mention/)).toBeInTheDocument()
    expect(within(barre).getByRole('button', { name: 'Enregistrer' })).toBeDisabled()

    saisir('Mention 1 du fond OpenTopoMap', '© OpenTopoMap (CC-BY-SA)')
    expect(within(barre).getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
  })
})

describe('AC7 : un fond existant sans crédit est signalé, jamais bloqué', () => {
  it('l’avertissement s’affiche, et un autre réglage s’enregistre', async () => {
    charge.basemaps = { ...base, custom: [fondStocke] }
    render(<CartesPageClient />)
    expect(await screen.findByText(/Ce fond ne crédite personne/)).toBeInTheDocument()
    // Aucune modification ouverte au chargement.
    expect(screen.queryByTestId('save-bar')).toBeNull()

    saisir('Libellé affiché du fond ' + URL_TUILES, 'Topo')
    const barre = await screen.findByTestId('save-bar')
    expect(within(barre).getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
  })

  it('contrôle : un fond crédité n’est pas signalé', async () => {
    charge.basemaps = { ...base, custom: [{ ...fondStocke, credits: [{ label: '© OpenTopoMap (CC-BY-SA)' }] }] }
    render(<CartesPageClient />)
    await screen.findByLabelText('URL XYZ du fond OpenTopoMap')
    expect(screen.queryByText(/Ce fond ne crédite personne/)).toBeNull()
  })

  it('des crédits stockés abîmés sont écartés du brouillon, et l’enregistrement passe', async () => {
    charge.basemaps = {
      ...base,
      custom: [{ ...fondStocke, credits: [{ label: '© OpenTopoMap' }, { label: 'Piège', href: 'javascript:alert(1)' }] }],
    }
    render(<CartesPageClient />)
    const barre = await screen.findByTestId('save-bar')
    fireEvent.click(within(barre).getByRole('button', { name: 'Enregistrer' }))
    const ecrit = await corpsEnvoye()
    expect(ecrit).toContain('"credits":[{"label":"© OpenTopoMap"}]')
    expect(ecrit).not.toContain('javascript:')
  })
})

describe('AC8 : le crédit des fonds prédéfinis, en lecture seule', () => {
  // Story backlog-fonds-libres-10 (AC7) : le crédit s'affiche sous CHAQUE fond, coché ou non (la
  // vignette est une image dérivée de ses tuiles). Le test lit donc la ligne de chaque fond.
  const ligne = (nom: string) => screen.getByRole('switch', { name: nom }).closest('[data-fond]') as HTMLElement

  it('sous chaque fond, son crédit et ses liens', async () => {
    charge.basemaps = { ...base, predefined: ['basic-v2', 'ign'], custom: [] }
    render(<CartesPageClient />)
    await screen.findByRole('switch', { name: 'Plan IGN' })
    expect(within(ligne('Plan IGN')).getByText(/© IGN, Plan IGN 2026/)).toBeInTheDocument()
    expect(within(ligne('Plan IGN')).getByRole('link', { name: 'Licence Ouverte 2.0' })).toHaveAttribute(
      'href',
      'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
    )
    expect(within(ligne('MapTiler Clair')).getByRole('link', { name: '© MapTiler' })).toBeInTheDocument()
    // Un fond décoché montre aussi le sien.
    expect(within(ligne('OpenTopoMap')).getByText(/Kartendarstellung: © OpenTopoMap/)).toBeInTheDocument()
  })
})

describe('AC9 : l’aperçu suit la saisie', () => {
  it('apparaît avec l’URL, et reçoit les mentions au fil de la frappe', async () => {
    charge.basemaps = { ...base, custom: [] }
    render(<CartesPageClient />)
    await screen.findByLabelText('Nom du fond à ajouter')
    expect(screen.queryByTestId('apercu-fond')).toBeNull()

    saisir('URL XYZ du fond à ajouter', URL_TUILES)
    const apercu = screen.getByTestId('apercu-fond')
    expect(apercu).toHaveAttribute('data-url', URL_TUILES)

    saisir('Mention 1 du fond à ajouter', '© OpenTopoMap')
    expect(screen.getByTestId('apercu-fond').getAttribute('data-credits')).toContain('© OpenTopoMap')
  })
})
