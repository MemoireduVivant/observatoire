// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  fondDessine,
  resolveBasemapStyle,
  PREDEFINED_BASEMAPS,
  fondsDisponibles,
  fondRepliable,
  normaliserCleFond,
  normaliserBasemapsConfig,
  sanitizeStoredBasemaps,
  clesFondRetirees,
  styleDuFond,
  fondCarteTenant,
} from '../basemapConfig'
import { creditsDuFond, formaterCreditsHtml } from '../carte/creditsCarte'

describe('resolveBasemapStyle', () => {
  it('retourne une URL style.json pour MapTiler avec une clé API', () => {
    const result = resolveBasemapStyle('basic-v2', { 'basic-v2': 'mykey' }, [])
    expect(result).toBe('https://api.maptiler.com/maps/basic-v2/style.json?key=mykey')
  })

  it('retourne une URL style.json MapTiler sans clé (la clé est vide — Map.tsx injecte le fallback)', () => {
    const result = resolveBasemapStyle('basic-v2', {}, [])
    // Retourne l'URL avec clé vide — Map.tsx intercepte avant si MAPTILER_CONFIG.apiKey est défini
    expect(result).toBe('https://api.maptiler.com/maps/basic-v2/style.json?key=')
  })

  it('retourne un objet StyleSpec inline pour un fond raster du catalogue (Plan IGN)', () => {
    const result = resolveBasemapStyle('ign', {}, []) as any
    expect(result.version).toBe(8)
    expect(result.sources['raster-tiles'].tiles[0]).toContain('data.geopf.fr')
  })

  it('retourne un objet StyleSpec inline pour un fond personnalisé XYZ', () => {
    const custom = [{ key: 'mon-fond', name: 'Mon serveur', url: 'https://my.tiles.com/{z}/{x}/{y}.png' }]
    const result = resolveBasemapStyle('mon-fond', {}, custom) as any
    expect(result.version).toBe(8)
    expect(result.sources['raster-tiles'].tiles[0]).toBe('https://my.tiles.com/{z}/{x}/{y}.png')
  })

  it('retourne Positron pour une clé inconnue (backlog-fonds-libres-4, AC5)', () => {
    expect(resolveBasemapStyle('inexistant', {}, [])).toBe('https://tiles.openfreemap.org/styles/positron')
  })

  it('ign retourne tileSize 256 (tuiles standard)', () => {
    const result = resolveBasemapStyle('ign', {}, []) as any
    expect(result.sources['raster-tiles'].tileSize).toBe(256)
  })
})

describe('backlog-carte-credits-2 (AC4) : un fond custom crédite ses ayants droit, jamais son nom', () => {
  const url = 'https://my.tiles.com/{z}/{x}/{y}.png'

  it('sans crédit : attribution vide, le nom n’apparaît pas', () => {
    const result = resolveBasemapStyle('mon-fond', {}, [{ key: 'mon-fond', name: 'Mon serveur', url }]) as any
    expect(result.sources['raster-tiles'].attribution).toBe('')
  })

  it('avec crédits : le HTML du formateur, liens compris, et toujours pas le nom', () => {
    const custom = [{
      key: 'mon-fond',
      name: 'Mon serveur',
      url,
      credits: [
        { label: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
        { label: '© OpenTopoMap (CC-BY-SA)' },
      ],
    }]
    const attribution: string = (resolveBasemapStyle('mon-fond', {}, custom) as any).sources['raster-tiles'].attribution
    expect(attribution).toBe(
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>' +
        ' | © OpenTopoMap (CC-BY-SA)',
    )
    expect(attribution).not.toContain('Mon serveur')
  })

  it('un crédit stocké piégé est échappé, son lien non https ignoré', () => {
    const custom = [{ key: 'f', name: 'F', url, credits: [{ label: '<img src=x onerror=alert(1)>', href: 'javascript:alert(1)' }] }]
    const attribution: string = (resolveBasemapStyle('f', {}, custom) as any).sources['raster-tiles'].attribution
    expect(attribution).not.toContain('<img')
    expect(attribution).not.toContain('<a')
  })

  it('le repli d’une clé inconnue est crédité comme Positron, OSM et son lien de copyright compris', () => {
    const attribution = formaterCreditsHtml(creditsDuFond(fondDessine('inexistant', []), {}))
    expect(attribution).toContain('href="https://www.openstreetmap.org/copyright"')
    expect(attribution).toContain('© OpenStreetMap contributors')
  })
})

describe('PREDEFINED_BASEMAPS (backlog-carte-credits-1, AC1)', () => {
  // Depuis backlog-fonds-libres-5 (AC1) et 6 : les fonds libres recommandés, puis en option, puis à clé.
  it('contient les fonds qui marchent et créditent, dans cet ordre', () => {
    expect(PREDEFINED_BASEMAPS.map(b => b.key)).toEqual([
      'positron', 'liberty', 'bright', 'ign-gris', 'ign-vecteur', 'ign', 'ign-ortho',
      'versatiles-gray', 'versatiles-muted', 'versatiles-colorful', 'versatiles-satellite', 'opentopomap',
      'basic-v2', 'satellite', 'streets-v2', 'outdoor-v2',
    ])
  })

  it.each(['osm-hot', 'carto-light', 'carto-dark', 'mapbox', 'osm-standard'])('%s est retiré du catalogue', (cle) => {
    expect(PREDEFINED_BASEMAPS.find(b => b.key === cle)).toBeUndefined()
  })

  it('la route proxy HOT n’existe plus', () => {
    expect(existsSync(path.resolve(__dirname, '../../app/api/tiles'))).toBe(false)
  })

  it('basic-v2 nécessite une clé API', () => {
    const def = PREDEFINED_BASEMAPS.find(b => b.key === 'basic-v2')
    expect(def?.acces).toBe('cle-maptiler')
  })

  it('positron ne nécessite pas de clé API', () => {
    const def = PREDEFINED_BASEMAPS.find(b => b.key === 'positron')
    expect(def?.acces).toBe('libre')
  })
})

describe('IGN servi par la Géoplateforme (AC4)', () => {
  const ign = PREDEFINED_BASEMAPS.find(b => b.key === 'ign')!

  it('ne demande plus de clé', () => {
    expect(ign.acces).toBe('libre')
  })

  it('sert data.geopf.fr, couche PLANIGNV2, sans gabarit de clé', () => {
    const result = resolveBasemapStyle('ign', {}, []) as any
    const tuile: string = result.sources['raster-tiles'].tiles[0]
    expect(tuile.startsWith('https://data.geopf.fr/wmts?')).toBe(true)
    expect(tuile).toContain('LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2')
    expect(tuile).not.toContain('{apiKey}')
    expect(tuile).not.toContain('wxs.ign.fr')
  })

  it('crédite le concédant et la date, sous Licence Ouverte 2.0 avec un lien vers la licence', () => {
    const result = resolveBasemapStyle('ign', {}, []) as any
    const attribution: string = result.sources['raster-tiles'].attribution
    expect(attribution).toContain('IGN')
    expect(attribution).toMatch(/20\d\d/)
    expect(attribution).toContain('Licence Ouverte 2.0')
    expect(attribution).toMatch(/<a href="https:\/\/www\.etalab\.gouv\.fr\/licence-ouverte-open-licence\/?"/)
  })
})

// ⚠️ Depuis backlog-fonds-libres-4 (AC4), un fond MapTiler n'est servable qu'avec une clé : ces cas,
// qui portent sur la résolution des clés RETIRÉES, posent la clé d'environnement `CLE_ENV`.
const CLE_ENV = 'cle-env'

describe('normaliserCleFond : une clé retirée se résout à la lecture (AC2)', () => {
  it('cas de la story : `carto-light` en défaut, deux fonds MapTiler retenus → basic-v2', () => {
    expect(normaliserCleFond('carto-light', { predefined: ['basic-v2', 'satellite'], custom: [] }, CLE_ENV)).toBe('basic-v2')
  })

  it('le premier fond disponible suit l’ordre du sélecteur visiteur (catalogue, puis custom)', () => {
    // Depuis backlog-fonds-libres-5 : `ign`, libre, précède les fonds à clé.
    expect(normaliserCleFond('osm-hot', { predefined: ['ign', 'satellite'], custom: [] }, CLE_ENV)).toBe('ign')
    expect(normaliserCleFond('osm-hot', { predefined: ['outdoor-v2', 'satellite'], custom: [] }, CLE_ENV)).toBe('satellite')
    expect(
      normaliserCleFond('mapbox', { predefined: [], custom: [{ key: 'custom-1', name: 'Le mien', url: 'https://x/{z}/{x}/{y}.png' }] }, CLE_ENV),
    ).toBe('custom-1')
  })

  it('aucun fond disponible : Positron', () => {
    expect(normaliserCleFond('carto-dark', { predefined: ['carto-dark'], custom: [] }, CLE_ENV)).toBe('positron')
    expect(normaliserCleFond('carto-dark', {}, CLE_ENV)).toBe('positron')
  })

  it('une clé du catalogue ou un fond custom passent tels quels, même hors `predefined`', () => {
    expect(normaliserCleFond('ign', { predefined: ['basic-v2'], custom: [] }, CLE_ENV)).toBe('ign')
    expect(
      normaliserCleFond('custom-9', { predefined: ['basic-v2'], custom: [{ key: 'custom-9', name: 'n', url: 'https://x' }] }, CLE_ENV),
    ).toBe('custom-9')
  })
})

describe('fondsDisponibles', () => {
  it('écarte les clés retirées de `predefined`, garde l’ordre du catalogue, ajoute les custom', () => {
    const custom = [{ key: 'custom-1', name: 'Le mien', url: 'https://x/{z}/{x}/{y}.png' }]
    expect(fondsDisponibles({ predefined: ['basic-v2', 'carto-light', 'ign'], custom }, CLE_ENV)).toEqual(['ign', 'basic-v2', 'custom-1'])
  })
})

describe('normaliserBasemapsConfig : ce que le store reçoit (AC2)', () => {
  const stockee = {
    predefined: ['basic-v2', 'carto-light', 'satellite'],
    dark_basemaps: ['satellite', 'carto-dark'],
    custom: [],
    api_keys: {},
    labels: {},
    default: 'carto-light',
  }

  it('écarte les clés retirées de `predefined` et résout `default`', () => {
    const n = normaliserBasemapsConfig(stockee, CLE_ENV)
    expect(n.predefined).toEqual(['basic-v2', 'satellite'])
    expect(n.default).toBe('basic-v2')
  })

  it('JSONB incomplet : un champ absent reste absent, rien ne lève', () => {
    const partielle = { default: 'carto-light' } as unknown as typeof stockee
    const n = normaliserBasemapsConfig(partielle, CLE_ENV)
    expect(n.predefined).toBeUndefined()
    expect(n.default).toBe('positron')
  })

  it('ne touche pas une configuration saine (même référence)', () => {
    const saine = { ...stockee, predefined: ['basic-v2', 'satellite'], default: 'satellite' }
    expect(normaliserBasemapsConfig(saine, CLE_ENV)).toBe(saine)
  })
})

describe('sanitizeStoredBasemaps : ce que l’écran Cartes re-poste (AC3)', () => {
  it('écarte les clés retirées de chaque champ, résout `default`', () => {
    const s = sanitizeStoredBasemaps({
      predefined: ['basic-v2', 'carto-light', 'osm-hot'],
      dark_basemaps: ['satellite', 'carto-dark', 'custom-1'],
      custom: [{ key: 'custom-1', name: 'Le mien', url: 'https://x/{z}/{x}/{y}.png', dark: true }],
      api_keys: { 'basic-v2': 'k', ign: 'vieille-cle', mapbox: 'tok' },
      labels: { 'carto-light': 'Clair', 'basic-v2': 'Mon clair', 'custom-1': 'Le mien' },
      default: 'carto-light',
    })
    expect(s.predefined).toEqual(['basic-v2'])
    expect(s.dark_basemaps).toEqual(['satellite', 'custom-1'])
    expect(s.api_keys).toEqual({ 'basic-v2': 'k' })
    expect(s.labels).toEqual({ 'basic-v2': 'Mon clair', 'custom-1': 'Le mien' })
    expect(s.default).toBe('basic-v2')
    expect(s.custom).toHaveLength(1)
  })

  it('préserve l’absence : aucun champ matérialisé', () => {
    expect(sanitizeStoredBasemaps({ predefined: ['basic-v2'] })).toEqual({ predefined: ['basic-v2'] })
    const sansCredits = { key: 'c', name: 'C', url: 'https://x/{z}/{x}/{y}.png' }
    expect(sanitizeStoredBasemaps({ custom: [sansCredits] }).custom).toEqual([sansCredits])
    expect(sanitizeStoredBasemaps(undefined)).toEqual({})
    expect(sanitizeStoredBasemaps('n’importe quoi')).toEqual({})
  })
})

describe('sanitizeStoredBasemaps : les crédits des fonds custom (backlog-carte-credits-2, AC2)', () => {
  const fond = { key: 'c', name: 'C', url: 'https://x/{z}/{x}/{y}.png' }

  it('écarte une entrée invalide, garde les valides, trois au plus', () => {
    const s = sanitizeStoredBasemaps({
      custom: [{
        ...fond,
        credits: [
          { label: 'OSM', href: 'https://www.openstreetmap.org/copyright' },
          { label: 'Piège', href: 'javascript:alert(1)' },
          { label: '   ' },
          { label: 'x'.repeat(121) },
          { label: 'B' },
          { label: 'C' },
          { label: 'D' },
        ],
      }],
    })
    expect(s.custom?.[0].credits).toEqual([
      { label: 'OSM', href: 'https://www.openstreetmap.org/copyright' },
      { label: 'B' },
      { label: 'C' },
    ])
  })

  it('des crédits illisibles (pas une liste) sont retirés, sans défaut matérialisé', () => {
    const s = sanitizeStoredBasemaps({ custom: [{ ...fond, credits: 'OSM' }] })
    expect(s.custom).toEqual([fond])
  })

  it('une liste vide reste vide', () => {
    expect(sanitizeStoredBasemaps({ custom: [{ ...fond, credits: [] }] }).custom).toEqual([{ ...fond, credits: [] }])
  })
})

describe('clesFondRetirees : ce que l’écran signale (AC3)', () => {
  it('liste une fois chaque clé inconnue de `predefined` et de `default`', () => {
    expect(clesFondRetirees({ predefined: ['basic-v2', 'carto-light', 'mapbox'], default: 'carto-light', custom: [] }))
      .toEqual(['carto-light', 'mapbox'])
  })

  it('signale aussi une clé retirée trouvée dans `dark_basemaps`, `labels` ou `api_keys`', () => {
    expect(clesFondRetirees({
      predefined: ['basic-v2'], default: 'basic-v2', custom: [],
      dark_basemaps: ['satellite', 'carto-dark'], labels: { mapbox: 'M' }, api_keys: { 'osm-hot': 'x' },
    })).toEqual(['carto-dark', 'mapbox', 'osm-hot'])
  })

  it('ne dit pas « retiré du catalogue » d’un fond custom supprimé', () => {
    expect(clesFondRetirees({ predefined: ['basic-v2'], default: 'custom-3', custom: [] })).toEqual([])
  })

  it('`custom` non tableau ou à élément nul : la liste des fonds ne plante pas', () => {
    expect(fondsDisponibles({ predefined: ['basic-v2'], custom: { a: 1 } as any }, CLE_ENV)).toEqual(['basic-v2'])
    expect(fondsDisponibles({ predefined: ['basic-v2'], custom: [null, { key: 'c1' }] as any }, CLE_ENV)).toEqual(['basic-v2', 'c1'])
  })

  it('rien à signaler sur une configuration saine ou absente', () => {
    expect(clesFondRetirees({ predefined: ['basic-v2'], default: 'basic-v2', custom: [] })).toEqual([])
    expect(clesFondRetirees(undefined)).toEqual([])
  })
})

describe('fondRepliable : qui permet de replier son attribution (AC5)', () => {
  it.each(['basic-v2', 'satellite', 'streets-v2', 'outdoor-v2'])(
    'MapTiler (%s) : jamais replié (CG MapTiler §6.7)',
    (cle) => { expect(fondRepliable(cle, [])).toBe(false) },
  )

  it.each(['positron', 'ign'])('%s : repliable', (cle) => {
    expect(fondRepliable(cle, [])).toBe(true)
  })

  it('un fond custom n’est jamais replié (conditions inconnues)', () => {
    expect(fondRepliable('custom-1', [{ key: 'custom-1' }])).toBe(false)
  })

  it('une clé inconnue n’est pas repliée (prudence)', () => {
    expect(fondRepliable('carto-light', [])).toBe(false)
  })
})

describe('fondDessine : le fond que la carte dessine, donc celui qu’un export crédite (backlog-carte-credits-3, AC2)', () => {
  const custom = [{ key: 'topo', label: 'Topo', url: 'https://tuiles.exemple.org/{z}/{x}/{y}.png' }]

  it('fond prédéfini : lui-même', () => {
    for (const { key } of PREDEFINED_BASEMAPS) expect(fondDessine(key, [])).toBe(key)
  })

  it('fond custom : lui-même', () => {
    expect(fondDessine('topo', custom)).toBe('topo')
  })

  it('clé inconnue : le repli Positron que resolveBasemapStyle dessine (backlog-fonds-libres-4, AC5)', () => {
    expect(fondDessine('osm-standard', [])).toBe('positron')
    expect(resolveBasemapStyle('osm-standard', {}, [])).toEqual(resolveBasemapStyle('positron', {}, []))
  })
})

describe('styleDuFond : le style d’un fond, avec le repli MapTiler de l’environnement (backlog-carte-credits-4, AC1)', () => {
  it('MapTiler sans clé admin : la clé d’environnement est injectée', () => {
    expect(styleDuFond('basic-v2', {}, [], 'env-key')).toBe('https://api.maptiler.com/maps/basic-v2/style.json?key=env-key')
  })

  it('MapTiler avec clé admin : la clé admin l’emporte', () => {
    expect(styleDuFond('satellite', { satellite: 'admin-key' }, [], 'env-key'))
      .toBe('https://api.maptiler.com/maps/satellite/style.json?key=admin-key')
  })

  it('sans clé d’environnement : le résolveur décide seul', () => {
    expect(styleDuFond('basic-v2', {}, [], '')).toEqual(resolveBasemapStyle('basic-v2', {}, []))
  })

  it('raster et custom : exactement ce que rend resolveBasemapStyle', () => {
    const custom = [{ key: 'topo', name: 'Topo', url: 'https://tuiles.exemple.org/{z}/{x}/{y}.png' }]
    expect(styleDuFond('ign', {}, custom, 'env-key')).toEqual(resolveBasemapStyle('ign', {}, custom))
    expect(styleDuFond('topo', {}, custom, 'env-key')).toEqual(resolveBasemapStyle('topo', {}, custom))
  })
})

describe('fondCarteTenant : le fond d’une carte sans sélecteur, celui du tenant (backlog-carte-credits-4, AC1)', () => {
  it('le fond par défaut du tenant, ses clés d’API et ses fonds custom', () => {
    const custom = [{ key: 'topo', name: 'Topo', url: 'https://tuiles.exemple.org/{z}/{x}/{y}.png' }]
    expect(fondCarteTenant({ predefined: ['ign'], custom, api_keys: { 'basic-v2': 'k' }, default: 'topo' }, CLE_ENV))
      .toEqual({ cle: 'topo', apiKeys: { 'basic-v2': 'k' }, custom, sombre: false })
  })

  it('aucune configuration : le défaut du produit, jamais `streets-v2`', () => {
    expect(fondCarteTenant(null, CLE_ENV)).toEqual({ cle: 'positron', apiKeys: {}, custom: [], sombre: false })
    expect(fondCarteTenant(undefined, '').cle).toBe('positron')
  })

  it('un défaut retiré du catalogue se résout au premier fond disponible', () => {
    expect(fondCarteTenant({ predefined: ['ign', 'carto-light'], default: 'carto-light' }, CLE_ENV).cle).toBe('ign')
  })

  it('sans défaut stocké : le premier fond disponible', () => {
    expect(fondCarteTenant({ predefined: ['ign'] }, CLE_ENV).cle).toBe('ign')
  })

  it('un JSONB abîmé ne casse rien : `custom` et `api_keys` illisibles valent vide', () => {
    const abime = { custom: 'pas une liste', api_keys: 'non', default: 'ign' } as unknown as Parameters<typeof fondCarteTenant>[0]
    expect(fondCarteTenant(abime, CLE_ENV)).toEqual({ cle: 'ign', apiKeys: {}, custom: [], sombre: false })
  })

  it('backlog-admin-28 / AC3 : le fond dit s’il est sombre (natif, liste du tenant, fond custom)', () => {
    expect(fondCarteTenant({ predefined: ['satellite'], default: 'satellite' }, CLE_ENV).sombre).toBe(true)
    expect(fondCarteTenant({ predefined: ['ign'], default: 'ign', dark_basemaps: ['ign'] }, CLE_ENV).sombre).toBe(true)
    expect(fondCarteTenant({ predefined: ['ign'], default: 'ign', dark_basemaps: [] }, CLE_ENV).sombre).toBe(false)
    const nuit = [{ key: 'nuit', name: 'Nuit', url: 'https://tuiles.exemple.org/{z}/{x}/{y}.png', dark: true }]
    expect(fondCarteTenant({ custom: nuit, default: 'nuit' }, CLE_ENV).sombre).toBe(true)
    const abime = { predefined: ['ign'], default: 'ign', dark_basemaps: 'ign' } as unknown as Parameters<typeof fondCarteTenant>[0]
    expect(fondCarteTenant(abime, CLE_ENV).sombre).toBe(false)
  })
})
