// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-fonds-libres-4 : OpenFreeMap Positron par défaut, OSM retiré, des crédits qui ne
 * viennent que du catalogue (décisions D-F1, D-F2, D-F4, D-F7 du 2026-10-12).
 *
 * ⚠️ Le TileJSON d'OpenFreeMap (`tiles.openfreemap.org/planet`, lu le 2026-10-13) porte sa propre
 * attribution, sans `rel="noopener"`, et le style Positron n'en déclare AUCUNE dans ses sources :
 * retirer le champ ne suffit pas, MapLibre le reprendrait du TileJSON. Une option de source
 * explicite prime sur le TileJSON (`loadTileJson`, maplibre-gl 5.24) : la neutralisation POSE donc
 * l'attribution du formateur sur chaque source, d'où les tests « absente au départ » ci-dessous.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import path from 'path'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

import { renderHook } from '@testing-library/react'
import pool from '@/lib/db'
import { useAppStore } from '@/store/useAppStore'
import { useAvailableBasemaps } from '@/hooks/useAvailableBasemaps'
import { getAdminConfig, DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import {
  FOND_PAR_DEFAUT,
  FONDS_RETIRES,
  PREDEFINED_BASEMAPS,
  clesFondRetirees,
  fondCarteTenant,
  fondDessine,
  fondsDisponibles,
  fondsParDefaut,
  isBasemapDark,
  neutraliserAttributions,
  normaliserBasemapsConfig,
  normaliserCleFond,
  resolveBasemapStyle,
  styleEmbarque,
} from '@/lib/basemapConfig'
import { CREDITS_CATALOGUE, creditsDuFond, formaterCreditsHtml } from '@/lib/carte/creditsCarte'
import { chargerStyleFond } from '@/lib/carte/chargerStyleFond'

const SRC = path.resolve(__dirname, '../..')
const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

function fichiersTs(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTs(chemin))
    else if (/\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

const URL_POSITRON = 'https://tiles.openfreemap.org/styles/positron'
const HTML_POSITRON = formaterCreditsHtml(creditsDuFond('positron', {}))

/** Le style Positron tel qu'OpenFreeMap le sert : sources sans `attribution` (elle vient du TileJSON). */
const stylePositronSimule = () => ({
  version: 8 as const,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    ne2_shaded: { type: 'raster', url: 'https://tiles.openfreemap.org/natural_earth/ne2sr', tileSize: 256 },
    openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
  },
  layers: [{ id: 'background', type: 'background' }],
})

/** Un style MapTiler : son attribution vient du style distant, hors formateur. */
const styleMaptilerSimule = () => ({
  version: 8 as const,
  sources: {
    maptiler_planet: {
      type: 'vector',
      url: 'https://api.maptiler.com/tiles/v3/tiles.json?key=k',
      attribution: '<a href="https://www.maptiler.com/copyright/" target="_blank">&copy; MapTiler</a>',
    },
  },
  layers: [],
})

describe('AC1 : Positron entre au catalogue', () => {
  it('vecteur libre, recommandé, plan, monde, bâtiments 3D', () => {
    const positron = PREDEFINED_BASEMAPS.find((b) => b.key === 'positron')
    expect(positron).toMatchObject({
      acces: 'libre', classe: 'recommande', usage: 'plan', couverture: 'monde', batiments3d: true,
    })
    expect(positron?.source.kind).toBe('vecteur')
    expect(resolveBasemapStyle('positron', {}, [])).toBe(URL_POSITRON)
  })

  it('crédits : OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors, avec leurs liens', () => {
    expect(CREDITS_CATALOGUE.positron).toEqual([
      { label: 'OpenFreeMap', href: 'https://openfreemap.org/' },
      { label: '© OpenMapTiles', href: 'https://www.openmaptiles.org/' },
      { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
    ])
  })

  it('Positron est clair : contours du thème inchangés', () => {
    expect(isBasemapDark('positron', [], [])).toBe(false)
  })
})

describe('AC2 : le défaut d’usine est Positron', () => {
  it('FOND_PAR_DEFAUT', () => {
    expect(FOND_PAR_DEFAUT).toBe('positron')
  })

  it('fondsParDefaut : Positron seul sans clé, Positron puis les fonds MapTiler avec', () => {
    expect(fondsParDefaut('')).toEqual(['positron'])
    expect(fondsParDefaut('cle-env')).toEqual(['positron', 'basic-v2', 'satellite', 'streets-v2', 'outdoor-v2'])
  })

  it('une instance sans ligne `basemaps` (DEFAULT_ADMIN_CONFIG) part sur Positron', () => {
    expect(DEFAULT_ADMIN_CONFIG.basemaps.default).toBe('positron')
    expect(DEFAULT_ADMIN_CONFIG.basemaps.predefined).toEqual(['positron'])
  })
})

describe('AC3 : OSM Standard quitte le catalogue', () => {
  it('hors catalogue, dans FONDS_RETIRES, raison consignée dans l’en-tête du catalogue', () => {
    expect(PREDEFINED_BASEMAPS.some((b) => b.key === 'osm-standard')).toBe(false)
    expect(FONDS_RETIRES['osm-standard']).toBe('OSM Standard')
    const entete = lire('lib/basemapConfig.ts').split('export const PREDEFINED_BASEMAPS')[0]
    expect(entete).toMatch(/`osm-standard`/)
  })

  it('une config stockée `{ default: \'osm-standard\' }` se lit Positron et l’écran la signale', () => {
    const stockee = { default: 'osm-standard', predefined: [] as string[], custom: [] }
    expect(normaliserBasemapsConfig(stockee, '').default).toBe('positron')
    expect(normaliserBasemapsConfig(stockee, 'cle-env').default).toBe('positron')
    expect(fondCarteTenant(stockee, '').cle).toBe('positron')
    expect(clesFondRetirees(stockee)).toEqual(['osm-standard'])
  })

  describe('lecture serveur : aucune écriture en base', () => {
    const mockQuery = vi.mocked(pool.query)
    beforeEach(() => mockQuery.mockReset())

    it('getAdminConfig puis fondCarteTenant : Positron, et pool.query n’a fait que lire', async () => {
      mockQuery.mockResolvedValue({
        rows: [{ key: 'basemaps', value: { default: 'osm-standard', predefined: ['osm-standard'] }, updated_at: new Date() }],
        rowCount: 1,
      } as never)
      const config = await getAdminConfig()
      expect(fondCarteTenant(config.basemaps, '').cle).toBe('positron')
      expect(mockQuery).toHaveBeenCalled()
      const ecritures = mockQuery.mock.calls.map(([sql]) => String(sql)).filter((sql) => /\b(UPDATE|INSERT|DELETE)\b/i.test(sql))
      expect(ecritures).toEqual([])
    })
  })
})

describe('AC4 : un fond MapTiler sans clé se lit Positron, avec clé il reste', () => {
  const stockee = { default: 'basic-v2', predefined: [] as string[], custom: [] }

  it('sans clé (ni api_keys, ni environnement) : Positron', () => {
    expect(normaliserBasemapsConfig(stockee, '').default).toBe('positron')
    expect(normaliserCleFond('basic-v2', stockee, '')).toBe('positron')
    expect(fondCarteTenant(stockee, '').cle).toBe('positron')
  })

  it('même retenu dans `predefined`, sans clé il n’est pas proposé', () => {
    const retenu = { default: 'basic-v2', predefined: ['basic-v2', 'satellite', 'ign'], custom: [] }
    expect(fondsDisponibles(retenu, '')).toEqual(['ign'])
    expect(normaliserBasemapsConfig(retenu, '').default).toBe('ign')
  })

  it('avec la clé d’environnement : `basic-v2` reste (story 1)', () => {
    expect(normaliserBasemapsConfig(stockee, 'cle-env').default).toBe('basic-v2')
    expect(fondCarteTenant(stockee, 'cle-env').cle).toBe('basic-v2')
  })

  describe('le store et le sélecteur, sans clé d’environnement', () => {
    afterEach(() => {
      useAppStore.setState({ adminBasemapsConfig: null, mapStyle: useAppStore.getInitialState().mapStyle })
    })

    it('la config de biodivhdf sans sa clé, Plan IGN en plus : la carte arrive sur le Plan IGN, aucun fond MapTiler proposé', () => {
      const biodivhdfSansCle = { default: 'basic-v2', predefined: ['basic-v2', 'satellite', 'ign'], dark_basemaps: ['satellite'], api_keys: {}, custom: [] }
      useAppStore.getState().initPublicConfig(biodivhdfSansCle as never, {} as never)
      expect(useAppStore.getState().mapStyle).toBe('ign')
      const { result, unmount } = renderHook(() => useAvailableBasemaps())
      expect(result.current.map((b) => b.key)).toEqual(['ign'])
      unmount()
    })

    it('le fond d’usine du store est Positron', () => {
      expect(useAppStore.getInitialState().mapStyle).toBe('positron')
    })
  })

  it('avec une clé admin pour ce fond : `basic-v2` reste', () => {
    const avecCle = { ...stockee, api_keys: { 'basic-v2': 'cle-admin' } }
    expect(normaliserBasemapsConfig(avecCle, '').default).toBe('basic-v2')
    expect(fondCarteTenant(avecCle, '').cle).toBe('basic-v2')
  })
})

describe('AC5 : repli ultime sur Positron, puis sur un style embarqué', () => {
  it('une clé inconnue se résout en Positron, et c’est Positron que l’export crédite', () => {
    expect(resolveBasemapStyle('inexistant', {}, [])).toBe(URL_POSITRON)
    expect(fondDessine('inexistant', [])).toBe('positron')
  })

  it('repliOsm a disparu', () => {
    expect(lire('lib/basemapConfig.ts')).not.toMatch(/repliOsm/)
  })

  it('le style embarqué : un fond uni, aucune source', () => {
    const s = styleEmbarque('#123456')
    expect(s.sources).toEqual({})
    expect(s.layers).toEqual([{ id: 'fond-embarque', type: 'background', paint: { 'background-color': '#123456' } }])
  })
})

/** Une carte factice : enregistre les `setStyle` et rejoue les écouteurs `error`. */
function carteFactice() {
  const ecouteurs = new Set<(e: unknown) => void>()
  const appels: { style: unknown; options: any }[] = []
  return {
    appels,
    setStyle: vi.fn((style: unknown, options?: unknown) => { appels.push({ style, options }) }),
    on: vi.fn((type: string, f: (e: unknown) => void) => { if (type === 'error') ecouteurs.add(f) }),
    off: vi.fn((type: string, f: (e: unknown) => void) => { if (type === 'error') ecouteurs.delete(f) }),
    erreur: (e: unknown) => [...ecouteurs].forEach((f) => f(e)),
    nbEcouteurs: () => ecouteurs.size,
  }
}

describe('AC5 et AC6 : chargerStyleFond', () => {
  it('charge le style par setStyle avec transformStyle', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    expect(carte.appels).toHaveLength(1)
    expect(carte.appels[0].style).toBe(URL_POSITRON)
    expect(typeof carte.appels[0].options.transformStyle).toBe('function')
  })

  it('le style distant échoue : bascule sur le style embarqué', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    carte.erreur({ type: 'error', error: new Error('Failed to fetch') })
    expect(carte.appels).toHaveLength(2)
    expect(carte.appels[1].style).toMatchObject({ version: 8, sources: {} })
    expect(carte.nbEcouteurs()).toBe(0)
  })

  it('une erreur de tuile ne déclenche pas le repli', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    carte.erreur({ type: 'error', error: new Error('404'), sourceId: 'openmaptiles' })
    expect(carte.appels).toHaveLength(1)
  })

  it('une fois le style reçu, une erreur ne le remplace plus', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    carte.appels[0].options.transformStyle(undefined, stylePositronSimule())
    carte.erreur({ type: 'error', error: new Error('sprite') })
    expect(carte.appels).toHaveLength(1)
    expect(carte.nbEcouteurs()).toBe(0)
  })

  it('un nouveau chargement détache l’écouteur du précédent', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'positron', {}, '')
    chargerStyleFond(carte as never, 'ign', {}, '')
    expect(carte.nbEcouteurs()).toBe(1)
  })

  it('AC6 : un style MapTiler perd son attribution distante au profit du formateur', () => {
    const carte = carteFactice()
    chargerStyleFond(carte as never, 'basic-v2', {}, 'cle-env')
    const style = carte.appels[0].options.transformStyle(undefined, styleMaptilerSimule())
    expect(style.sources.maptiler_planet.attribution).toBe(formaterCreditsHtml(creditsDuFond('basic-v2', {})))
    expect(style.sources.maptiler_planet.attribution).toContain('rel="noopener noreferrer"')
  })
})

describe('AC7 (inverse)', () => {
  it('aucune occurrence de tile.openstreetmap.org dans src/ hors tests', () => {
    const fautifs = fichiersTs(SRC)
      .filter((f) => readFileSync(f, 'utf8').includes('tile.openstreetmap.org'))
      .map((f) => path.relative(SRC, f))
    expect(fautifs).toEqual([])
  })

  it('style OpenFreeMap simulé : chaque source porte l’attribution du formateur, et elle seule', () => {
    const style = neutraliserAttributions(stylePositronSimule(), creditsDuFond('positron', {}))
    const attributions = Object.values(style.sources).map((s) => (s as { attribution?: unknown }).attribution)
    expect(attributions).toEqual([HTML_POSITRON, HTML_POSITRON])
  })

  it('contrôle anti-tautologie : une attribution distante présente au départ est remplacée', () => {
    const style = neutraliserAttributions(styleMaptilerSimule(), creditsDuFond('positron', {}))
    expect(style.sources.maptiler_planet.attribution).toBe(HTML_POSITRON)
    expect(style.sources.maptiler_planet.url).toBe('https://api.maptiler.com/tiles/v3/tiles.json?key=k')
  })
})

describe('câblage : les cartes chargent leur fond par chargerStyleFond', () => {
  const SITES = [
    'components/Map.tsx',
    'components/ObsMap.tsx',
    'components/fiche-taxon/sections/EspeceMap.tsx',
    'components/admin/ApercuFondCarte.tsx',
  ]

  it.each(SITES)('%s : chargerStyleFond, jamais un setStyle ni un style de fond au constructeur', (site) => {
    const code = lire(site)
    expect(code).toMatch(/chargerStyleFond\(/)
    expect(code).not.toMatch(/\.setStyle\(/)
    expect(code).toMatch(/style:\s*styleEmbarque\(/)
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('ObsMapControls : aucun fond proposé, aucun sélecteur vide', () => {
  it('la liste vide ne rend pas de sélecteur ; un fond le rend', async () => {
    const { render, screen, cleanup } = await import('@testing-library/react')
    const { createElement } = await import('react')
    const { default: ObsMapControls } = await import('@/components/ObsMapControls')
    const props = {
      presentGroups: [], presentGroup2s: [], isDrillDown: false, groupeColors: {}, group2Colors: {},
      mapStyle: 'positron', setMapStyle: () => {},
    }
    render(createElement(ObsMapControls, { ...props, availableBasemaps: [] }))
    expect(screen.queryByLabelText('Fond de carte')).toBeNull()
    cleanup()
    render(createElement(ObsMapControls, { ...props, availableBasemaps: [{ key: 'positron', name: 'OpenFreeMap Positron' }] }))
    expect(screen.queryByLabelText('Fond de carte')).not.toBeNull()
    cleanup()
  })
})
