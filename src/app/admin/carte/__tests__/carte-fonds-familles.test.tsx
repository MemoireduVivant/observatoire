// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'écran Cartes présente les fonds libres d'abord, rangés par usage, et dit leurs limites (story
 * `backlog-fonds-libres-10-ecran-admin-familles`, D-F1, D-F3,
 * D-F6 ; décisions D10-1 à D10-4 de la story).
 *
 * Banc repris de `carte-source-relief.test.tsx` : la clé d'environnement est simulée, remise à zéro
 * avant chaque test.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react'

const maptiler = vi.hoisted(() => ({ apiKey: '' }))
vi.mock('@/config/maptiler', () => ({ MAPTILER_CONFIG: maptiler }))

const save = vi.fn(async () => ({ updated_at: new Date('2026-10-14T10:00:00Z') }))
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

const QUATRE_MAPTILER = ['basic-v2', 'satellite', 'streets-v2', 'outdoor-v2']

beforeEach(() => {
  save.mockClear()
  maptiler.apiKey = ''
  loadAdminConfig.mockReset()
})

async function monterEcran(config: Record<string, unknown> = {}) {
  loadAdminConfig.mockResolvedValue({ config, updatedAt: {} })
  render(<CartePage />)
  await waitFor(() => expect(loadAdminConfig).toHaveBeenCalled())
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  await screen.findByRole('switch', { name: 'OpenFreeMap Positron' })
}

const basemaps = (b: Record<string, unknown>) => ({
  basemaps: { predefined: ['positron'], dark_basemaps: [], custom: [], api_keys: {}, labels: {}, default: 'positron', ...b },
})

const interrupteur = (nom: string) => screen.getByRole('switch', { name: nom })
const ligne = (nom: string) => interrupteur(nom).closest('[data-fond]') as HTMLElement
const blocCle = () => screen.getByText("Avec une clé d'API", { exact: false }).closest('details') as HTMLDetailsElement

async function enregistrerBasemaps(): Promise<Record<string, unknown>> {
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
  await waitFor(() => expect(save).toHaveBeenCalledWith('basemaps', expect.anything()))
  const appel = save.mock.calls.find((c) => (c as unknown[])[0] === 'basemaps') as unknown as [string, Record<string, unknown>]
  return appel[1]
}

describe('AC1 : les fonds rangés par usage, MapTiler à part', () => {
  it('trois groupes dans l’ordre, puis le bloc « Avec une clé d’API »', async () => {
    await monterEcran()
    const titres = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    const i = ['Plan', 'Vue aérienne', 'Topographie'].map((t) => titres.indexOf(t))
    expect(i.every((n) => n >= 0)).toBe(true)
    expect([...i].sort((a, b) => a - b)).toEqual(i)
  })

  it('chaque fond libre est dans le groupe de son usage, recommandés avant les fonds en option', async () => {
    await monterEcran()
    // Une ligne par fond (un fond actif a aussi son interrupteur « Fond sombre »).
    const groupe = (titre: string) =>
      Array.from(screen.getByRole('region', { name: titre }).querySelectorAll('[data-fond]')).map((l) => l.getAttribute('data-fond'))
    expect(groupe('Plan')).toEqual([
      'positron', 'liberty', 'bright', 'ign-gris', 'ign-vecteur', 'ign', 'versatiles-gray', 'versatiles-muted', 'versatiles-colorful',
    ])
    expect(groupe('Vue aérienne')).toEqual(['ign-ortho', 'versatiles-satellite'])
    expect(groupe('Topographie')).toEqual(['opentopomap'])
  })

  it('les quatre fonds MapTiler sont dans le bloc, replié par défaut', async () => {
    await monterEcran()
    expect(blocCle().open).toBe(false)
    for (const cle of QUATRE_MAPTILER) {
      expect(blocCle().querySelector(`[data-fond="${cle}"]`)).not.toBeNull()
    }
  })

  it('le titre du bloc compte les fonds activés, sans nommer le fournisseur', async () => {
    maptiler.apiKey = 'CLE_ENV'
    await monterEcran(basemaps({ predefined: ['positron', 'basic-v2', 'satellite'] }))
    const resume = blocCle().querySelector('summary') as HTMLElement
    expect(resume.textContent).toBe("Avec une clé d'API, 2 fonds activés")
  })
})

describe('AC2 : une seule clé MapTiler, et le grisage', () => {
  it('saisir la clé l’écrit pour les quatre fonds, accepté par le schéma', async () => {
    await monterEcran(basemaps({}))
    fireEvent.change(screen.getByLabelText('Clé MapTiler'), { target: { value: 'K1' } })
    const payload = await enregistrerBasemaps()
    expect(payload.api_keys).toEqual(Object.fromEntries(QUATRE_MAPTILER.map((c) => [c, 'K1'])))
    expect(ADMIN_SCHEMAS.basemaps.safeParse(payload).success).toBe(true)
  })

  it('saisir puis effacer ne compte aucune modification', async () => {
    await monterEcran(basemaps({}))
    const champ = screen.getByLabelText('Clé MapTiler')
    fireEvent.change(champ, { target: { value: 'K1' } })
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
    fireEvent.change(champ, { target: { value: '' } })
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('le champ montre la clé stockée ; des clés différentes sont signalées', async () => {
    await monterEcran(basemaps({ api_keys: { 'basic-v2': 'K1', satellite: 'K2' } }))
    expect(screen.getByLabelText('Clé MapTiler')).toHaveValue('K1')
    expect(screen.getByText(/Ces fonds portent des clés différentes/)).toBeInTheDocument()
  })

  it('sans aucune clé, un fond MapTiler inactif ne s’active pas', async () => {
    await monterEcran(basemaps({}))
    expect(interrupteur('MapTiler Clair')).toBeDisabled()
    expect(screen.getByText('Sans clé, ces fonds ne sont pas proposés aux visiteurs et ne peuvent pas être activés.')).toBeInTheDocument()
  })

  it('sans aucune clé, un fond MapTiler déjà actif reste désactivable', async () => {
    await monterEcran(basemaps({ predefined: ['positron', 'basic-v2'] }))
    expect(interrupteur('MapTiler Clair')).not.toBeDisabled()
    expect(interrupteur('MapTiler Rues')).toBeDisabled()
  })

  it('une clé saisie dégrise les fonds', async () => {
    await monterEcran(basemaps({}))
    fireEvent.change(screen.getByLabelText('Clé MapTiler'), { target: { value: 'K1' } })
    expect(interrupteur('MapTiler Clair')).not.toBeDisabled()
  })

  it('la clé d’environnement suffit, et l’aide dit qu’une clé saisie la remplace', async () => {
    maptiler.apiKey = 'CLE_ENV'
    await monterEcran(basemaps({}))
    expect(interrupteur('MapTiler Clair')).not.toBeDisabled()
    expect(screen.getByText(/déjà posée sur le serveur.*la remplace pour ces fonds/)).toBeInTheDocument()
  })
})

describe('AC3 et AC4 : badges, fonds en option, phrase IGN', () => {
  it('chaque fond porte les badges de ses métadonnées', async () => {
    await monterEcran()
    expect(within(ligne('OpenFreeMap Positron')).getByText('Libre, sans compte')).toBeInTheDocument()
    expect(within(ligne('OpenFreeMap Positron')).queryByText('France seule')).toBeNull()
    expect(within(ligne('Plan IGN')).getByText('France seule')).toBeInTheDocument()
    expect(within(ligne('Photographies aériennes IGN')).getByText('France seule')).toBeInTheDocument()
    expect(within(ligne('MapTiler Clair')).getByText('Service commercial, clé requise')).toBeInTheDocument()
  })

  it('un fond en option avertit, un fond recommandé non', async () => {
    await monterEcran()
    const avertissement = 'Service bénévole, sans garantie de disponibilité.'
    for (const nom of ['VersaTiles Gray', 'VersaTiles Satellite', 'OpenTopoMap']) {
      expect(within(ligne(nom)).getByText(avertissement)).toBeInTheDocument()
    }
    expect(within(ligne('OpenFreeMap Positron')).queryByText(avertissement)).toBeNull()
  })

  it('la phrase IGN est sous le groupe Plan', async () => {
    await monterEcran()
    expect(within(screen.getByRole('region', { name: 'Plan' })).getByText(/Les fonds IGN ne couvrent que la France/)).toBeInTheDocument()
  })
})

describe('AC7 : des vignettes locales seulement', () => {
  it('une vignette locale par fond libre, aucune image chargée d’un autre hôte', async () => {
    await monterEcran()
    const images = Array.from(document.querySelectorAll('img'))
    expect(images).toHaveLength(12)
    for (const img of images) {
      expect(img.getAttribute('src')).toMatch(/^\/assets\/basemaps\/[a-z0-9-]+\.webp$/)
    }
    expect(ligne('Plan IGN').querySelector('img')).toHaveAttribute('src', '/assets/basemaps/ign.webp')
  })

  it('les fonds MapTiler n’ont pas de vignette', async () => {
    await monterEcran()
    expect(ligne('MapTiler Clair').querySelector('img')).toBeNull()
  })
})

describe('AC8 (inverse) : sans clé, « MapTiler » n’est visible nulle part hors du bloc replié', () => {
  /** Les éléments VISIBLES dont le texte propre nomme MapTiler. */
  const mentionsVisibles = () => {
    const vus: string[] = []
    const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
      const parent = n.parentElement
      if (!/MapTiler/.test(n.textContent ?? '') || !parent) continue
      try {
        expect(parent).toBeVisible()
        vus.push(n.textContent ?? '')
      } catch {
        // Invisible : dans le bloc replié.
      }
    }
    return vus
  }

  it('config biodivhdf (fonds MapTiler retenus) sur un serveur sans clé', async () => {
    await monterEcran({
      basemaps: { predefined: ['basic-v2', 'satellite', 'positron'], dark_basemaps: ['satellite'], custom: [], api_keys: {}, labels: {}, default: 'basic-v2' },
      layers_config: { defaults: { buildings3d: true, terrain3d: false } },
    })
    expect(mentionsVisibles()).toEqual([])
    // Le fond par défaut : MapTiler n'est pas proposé, et l'avertissement ne le nomme pas.
    const liste = screen.getByRole('combobox', { name: 'Fond par défaut' })
    expect(within(liste).queryByText(/MapTiler/)).toBeNull()
    expect(screen.getByText(/demande une clé d.API absente/).textContent).toMatch(/s.ouvre\s+sur OpenFreeMap Positron/)
    // L'aide des bâtiments 3D nomme les fonds OpenFreeMap seulement.
    expect(screen.getByText(/Seulement sur OpenFreeMap Positron, OpenFreeMap Liberty et OpenFreeMap Bright\./)).toBeInTheDocument()
  })

  it('contre-épreuve : avec la clé d’environnement, MapTiler est nommé hors du bloc', async () => {
    maptiler.apiKey = 'CLE_ENV'
    await monterEcran(basemaps({ predefined: ['basic-v2', 'positron'], default: 'basic-v2' }))
    expect(mentionsVisibles().length).toBeGreaterThan(0)
    expect(screen.getByText(/Seulement sur .*MapTiler Clair, MapTiler Rues et MapTiler Terrain\./)).toBeInTheDocument()
    expect(screen.queryByText(/demande une clé d.API absente/)).toBeNull()
  })

  it('une clé saisie pour les fonds suffit à les nommer dans l’aide des bâtiments 3D', async () => {
    await monterEcran(basemaps({ api_keys: { 'basic-v2': 'K1' } }))
    expect(screen.getByText(/Seulement sur .*MapTiler Clair/)).toBeInTheDocument()
  })
})
