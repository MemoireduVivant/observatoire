// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/lib/adminConfig.ts (Story 4.0)
 *
 * Vérifie :
 * - getAdminConfig() retourne DEFAULT_ADMIN_CONFIG si DB vide
 * - getAdminConfig() merge correctement les valeurs DB avec le DEFAULT
 * - getAdminConfig() n'expose jamais admin_auth
 * - saveAdminSection() effectue un UPSERT correct
 * - DEFAULT_ADMIN_CONFIG possède toutes les clés attendues
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import {
  getAdminConfig,
  saveAdminSection,
  saveFicheFeatureFlags,
  saveEspecesFeatureFlags,
  getDonneesVolumineusesThreshold,
  invalidateFicheConfigCache,
  DEFAULT_ADMIN_CONFIG,
  MAX_LOGIN_ATTEMPTS,
  type AdminConfigKey,
} from '../adminConfig'
import {
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER,
} from '../ficheThresholds'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
})

// ─── DEFAULT_ADMIN_CONFIG structure ─────────────────────────────────────────

describe('DEFAULT_ADMIN_CONFIG', () => {
  const EXPECTED_KEYS: AdminConfigKey[] = [
    'admin_auth', 'site_access', 'theme', 'stats_config', 'territories_config',
    'basemaps', 'features', 'filters_config', 'filters_config_arbre',
    'filters_config_fiche', 'editorial',
    'logo', 'favicon', 'og_image', 'seo', 'share_config', 'share_menu', 'choropleth_ui',
    'choropleth_default',
    // Story backlog-admin-05 : le style de la carte choroplèthe (ex-table `choropleth_config`).
    'choropleth_style',
    // Story backlog-rampes-librairie-et-selecteur — composition du panneau « Couches ».
    'layers_config',
    // Story `backlog-statuts-s6` — ce que l'observatoire montre des statuts de conservation.
    'statuts_config',
    // Story `backlog-kpi-placement-1-cle-resolveur` — OÙ le bandeau de chiffres clés
    // s'affiche (`flux` | `entete`), par surface. Défaut `{}` (statu quo strict).
    'kpi_placement',
    // Story `backlog-sensibilite-7` — comment la page territoire signale les observations diffusées
    // à une échelle plus large. Défaut `{}` : le défaut de la clé (les quatre signaux) n'est jamais matérialisé.
    'diffusion_affichage',
    // Story `backlog-sommaire-4-contrat-layout-config` : l'ordre des graphiques et leurs sections, par
    // monde. Défaut `{}` gelé : la dérivation de l'ordre historique n'est jamais matérialisée.
    'layout_config',
    'map_constraints', 'region_ref', 'visu_config', 'fiche_config',
    'beta_features', 'representations_config', 'analytics_config',
    // Story `backlog-instances-gbif-5a-bloc-provenance` — faits d'import écrits en SQL par
    // l'opérateur. Défaut `{}` : ⛔ AUCUNE source par défaut, `resolveProvenance({})` rend `null`.
    'provenance',
  ]

  it('contient toutes les clés attendues', () => {
    for (const key of EXPECTED_KEYS) {
      expect(DEFAULT_ADMIN_CONFIG).toHaveProperty(key)
    }
  })

  it('n\'a pas de clés inattendues', () => {
    const keys = Object.keys(DEFAULT_ADMIN_CONFIG)
    expect(keys).toHaveLength(EXPECTED_KEYS.length)
  })

  it('theme.background_auto est true par défaut', () => {
    expect(DEFAULT_ADMIN_CONFIG.theme.background_auto).toBe(true)
  })

  it('region_ref.cd_sig est vide par défaut (neutre — jamais Picardie, prep-postepic10-7 AC3)', () => {
    expect(DEFAULT_ADMIN_CONFIG.region_ref).toEqual({ cd_sig: [] })
  })

  it('theme.accent_color est #a76528 par défaut (WCAG AA ≥ 4.5:1 sur fond blanc)', () => {
    // accent_color est séparé de la rampe primaire — couleur de contraste pour les dégradés de titres.
    // Story `backlog-a11y-quinn-trous-v010` (AC2 Option A) : #cd853f (ratio 2.99:1, hors-AA) → #a76528 (4.67:1).
    expect(DEFAULT_ADMIN_CONFIG.theme.accent_color).toBe('#a76528')
  })
})

// ─── getAdminConfig ──────────────────────────────────────────────────────────

describe('getAdminConfig()', () => {
  it('retourne DEFAULT_ADMIN_CONFIG si la DB est vide (rows = [])', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect(config).toBeDefined()
    // Vérifie que les clés publiques sont présentes
    expect(config).toHaveProperty('theme')
    expect(config).toHaveProperty('seo')
    expect(config).toHaveProperty('features')
  })

  it('ne retourne jamais admin_auth dans la config publique', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect(config).not.toHaveProperty('admin_auth')
  })

  it('merge les valeurs DB avec le DEFAULT', async () => {
    const dbTheme = { primary_ramp: ['#ff0000'], background_ramp: [], chart_ramp: [] }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'theme', value: dbTheme, updated_at: new Date() }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.theme).toEqual(dbTheme)
    // Les autres clés gardent leurs valeurs par défaut
    expect(config).toHaveProperty('seo')
  })

  it('exclut admin_auth même si présent en DB', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { key: 'admin_auth', value: { hash: 'secret', mustChangePassword: false }, updated_at: new Date() },
        { key: 'seo', value: { title: 'Custom Title' }, updated_at: new Date() },
      ],
      rowCount: 2,
    } as any)

    const config = await getAdminConfig()

    expect(config).not.toHaveProperty('admin_auth')
    expect(config.seo.title).toBe('Custom Title')
  })

  it('complète un `seo` partiel en base par son défaut (ligne posée en psql, runbook 11 §10.a)', async () => {
    // Constaté sur biodiv-pne le 2026-10-11 : la ligne ne portait que data_provider et
    // geo_attribution ; l'écran Identité visuelle renvoyait un `seo` sans `subtitle` et
    // l'enregistrement était refusé par `seoSchema`.
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'seo', value: { data_provider: 'PNE', geo_attribution: 'IGN' }, updated_at: new Date() }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.seo).toEqual({ ...DEFAULT_ADMIN_CONFIG.seo, data_provider: 'PNE', geo_attribution: 'IGN' })
    expect(config.seo).not.toHaveProperty('espece')
  })

  it('retourne DEFAULT_ADMIN_CONFIG sans erreur si la DB lève une exception', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB connection failed'))

    const config = await getAdminConfig()
    expect(config).not.toHaveProperty('admin_auth')
    expect(config.seo.title).toBe('Mon Observatoire')
    expect(config.logo).toMatchObject({ alt: 'Logo', href: '' })
  })
})

// ─── saveAdminSection ────────────────────────────────────────────────────────

const validSeoData = {
  title: 'Mon site',
  subtitle: 'Observatoire',
  description: 'Observatoire naturaliste',
  og_title: 'Mon site',
  og_description: 'Visualisation',
  og_url: '',
  lang: 'fr',
  robots: 'noindex',
}

const validThemeData = {
  primary_ramp: ['#2d5016'],
  background_ramp: ['#f3f4f6'],
  // 7 couleurs exactement depuis la story backlog-admin-07 (décision S2-D1, `length(7)`).
  chart_ramp: ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
}

const validFeaturesData = { share: true, download: false, comparison: true }

describe('saveAdminSection()', () => {
  it('effectue un UPSERT avec les bons paramètres', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await saveAdminSection('seo', validSeoData)

    expect(mockQuery).toHaveBeenCalledOnce()
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('ON CONFLICT')
    expect(sql).toContain('DO UPDATE')
    expect(params[0]).toBe('seo')
    expect(params[1]).toBe(JSON.stringify(validSeoData))
  })

  it('retourne { success: true, updated_at } après UPSERT valide', async () => {
    const updatedAt = new Date('2026-04-09T10:00:00Z')
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: updatedAt }], rowCount: 1 } as any)

    const result = await saveAdminSection('theme', validThemeData)

    expect(result.success).toBe(true)
    if (result.success) expect(result.updated_at).toEqual(updatedAt)
  })

  it('retourne { success: true, updated_at } pour features valide', async () => {
    const updatedAt = new Date()
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: updatedAt }], rowCount: 1 } as any)

    const result = await saveAdminSection('features', validFeaturesData)

    expect(result.success).toBe(true)
    if (result.success) expect(result.updated_at).toEqual(updatedAt)
    expect(mockQuery).toHaveBeenCalledOnce()
  })

  it('retourne { success: false } pour une clé vraiment inconnue', async () => {
    const result = await saveAdminSection('totally_unknown_key' as AdminConfigKey, { hash: 'x' })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toBe('Unknown section key')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('admin_auth : retourne { success: false } si hash invalide (pas bcrypt)', async () => {
    // admin_auth est maintenant dans ADMIN_SCHEMAS — doit rejeter les hashes non-bcrypt
    const result = await saveAdminSection('admin_auth' as AdminConfigKey, { hash: 'trop-court', mustChangePassword: true })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne { success: false } si type incorrect (boolean → string dans features)', async () => {
    const result = await saveAdminSection('features', { share: 'oui', download: false, comparison: true })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne { success: false } si couleur hex invalide dans theme', async () => {
    // primary_ramp contient une couleur non-hex → Zod rejette
    const result = await saveAdminSection('theme', { primary_ramp: ['not-a-color'] })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── saveFicheFeatureFlags — write PATH-SCOPED jsonb_set (story 19-12, AC6-9) ──

describe('saveFicheFeatureFlags() — jsonb_set path-scoped (story 19-12)', () => {
  it('AC9 (LE test anti-shallow-merge) : SQL path-scoped `fiche`, JAMAIS `||` ni `SET value = $`', async () => {
    // Ligne `features` préexistante : globaux territoire + une voisine fiche déjà posée.
    // Le helper ne doit toucher QUE la feuille `chart_png_export` — l'assertion porte sur la
    // FORME du SQL émis (le mock ne ré-exécute pas Postgres, mais le SQL est le contrat).
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const result = await saveFicheFeatureFlags({ chart_png_export: true })

    expect(result.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledOnce()
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]

    // (1) Écrit via jsonb_set ciblant le path interne `fiche` + la feuille concernée.
    expect(sql).toContain('jsonb_set')
    expect(sql).toContain("'{fiche,chart_png_export}'")
    // (2) VERROU anti-régression territoire (risque #1) : ni merge SHALLOW `||`, ni un
    //     `SET value = $N` qui remplacerait tout le `value` (perte des globaux + voisines).
    expect(sql).not.toContain('||')
    expect(sql).not.toMatch(/SET\s+value\s*=\s*\$\d/)
    // (3) La valeur booléenne passe en paramètre positionnel jsonb (jamais interpolée).
    expect(params).toContain(JSON.stringify(true))
  })

  it('AC8 : gère la ligne `features` absente (branche INSERT du squelette `{fiche:…}`)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await saveFicheFeatureFlags({ chart_table: false })

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('INSERT INTO')
    expect(sql).toContain('ON CONFLICT')
    expect(sql).toContain("jsonb_build_object('fiche'")
    // $1 = objet fiche complet pour la branche INSERT.
    expect(params[0]).toBe(JSON.stringify({ chart_table: false }))
  })

  it('AC8 : multi-clés atomiques — un seul UPSERT, un jsonb_set par feuille', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    await saveFicheFeatureFlags({ chart_table: false, chart_embed: true })

    expect(mockQuery).toHaveBeenCalledOnce() // atomique : une seule requête
    const [sql] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain("'{fiche,chart_table}'")
    expect(sql).toContain("'{fiche,chart_embed}'")
    expect(sql).not.toContain('||')
  })

  it('AC10 : rejette une clé inconnue (`csv`) dans le payload fiche — SANS UPSERT', async () => {
    const result = await saveFicheFeatureFlags({ csv: true } as unknown as { csv: boolean })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('rejette un payload vide (aucune surcharge) — SANS UPSERT', async () => {
    const result = await saveFicheFeatureFlags({})

    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── visu_config — writer admin ∩ registre (story 16-4, AC6/AC7) ──────────────

describe('saveAdminSection() — visu_config capability (16-4)', () => {
  it('AC7 — disponibilite hors-capability ("both" sur stat taxon-only) → success:false SANS UPSERT', async () => {
    const result = await saveAdminSection('visu_config', { disponibilite: { 'fiche.especes': 'both' } })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC7 — disponibilite in-capability ("taxon" sur la même stat) → success:true AVEC UPSERT', async () => {
    const updatedAt = new Date('2026-06-12T10:00:00Z')
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: updatedAt }], rowCount: 1 } as any)
    const result = await saveAdminSection('visu_config', { disponibilite: { 'fiche.especes': 'taxon' } })
    expect(result.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledOnce()
  })

  it('visible_by_default sur stat hors-capability → success:false SANS UPSERT', async () => {
    // story 18-55 : `pieGroupes` n'est plus écartée — `treeTaxo` reste la stat de capability vide.
    const result = await saveAdminSection('visu_config', { visible_by_default: { treeTaxo: true } })
    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('legacy {hidden, order} seul → success:true (read/write ne throw pas, rétro-compat)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)
    const result = await saveAdminSection('visu_config', { hidden: { 'fiche.kpi': true }, order: { fiche: ['fiche.kpi'] } })
    expect(result.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledOnce()
  })
})

// ─── share_menu — schéma Zod ──────────────────────────────────────────────────

const validShareMenu = {
  tabs: { partage: true, lien: true, pdf: true, fiche: false, donnees: true },
  partage_options: { qrcode: true, social: false, fiche_officielle: true, presenter: true, integrer: false },
}

describe('saveAdminSection() — share_menu', () => {
  it('retourne { success: true } pour share_menu valide', async () => {
    const updatedAt = new Date()
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: updatedAt }], rowCount: 1 } as any)

    const result = await saveAdminSection('share_menu', validShareMenu)

    expect(result.success).toBe(true)
  })

  it('retourne { success: false } si tabs.pdf est un string au lieu de boolean', async () => {
    const result = await saveAdminSection('share_menu', {
      tabs: { partage: true, lien: true, pdf: 'non', fiche: true, donnees: true },
      partage_options: validShareMenu.partage_options,
    })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne { success: false } si partage_options est incomplet (champ manquant)', async () => {
    const result = await saveAdminSection('share_menu', {
      tabs: validShareMenu.tabs,
      partage_options: { qrcode: true },
    })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── logo — schéma Zod (scale_*) ─────────────────────────────────────────────

const validLogoBase = {
  data: '/assets/logo/logo_nel.png',
  alt: 'Logo',
  href: '/',
}

describe('saveAdminSection() — logo scale', () => {
  it('accepte un logo sans aucun scale (rétrocompat — clés optionnelles)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const result = await saveAdminSection('logo', validLogoBase)

    expect(result.success).toBe(true)
  })

  it('accepte les 3 scale_* dans les bornes [0.5, 3]', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)

    const result = await saveAdminSection('logo', {
      ...validLogoBase,
      scale_desktop: 1.5,
      scale_mobile: 0.5,
      scale_header: 3,
    })

    expect(result.success).toBe(true)
  })

  it('rejette scale_desktop < 0.5', async () => {
    const result = await saveAdminSection('logo', { ...validLogoBase, scale_desktop: 0.1 })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('rejette scale_mobile > 3', async () => {
    const result = await saveAdminSection('logo', { ...validLogoBase, scale_mobile: 5 })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('rejette scale_header non numérique', async () => {
    const result = await saveAdminSection('logo', { ...validLogoBase, scale_header: 'big' as unknown as number })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('DEFAULT_ADMIN_CONFIG — logo scales', () => {
  it('initialise les 3 scale_* à 1', () => {
    expect(DEFAULT_ADMIN_CONFIG.logo.scale_desktop).toBe(1)
    expect(DEFAULT_ADMIN_CONFIG.logo.scale_mobile).toBe(1)
    expect(DEFAULT_ADMIN_CONFIG.logo.scale_header).toBe(1)
  })
})

// ─── DEFAULT_ADMIN_CONFIG — seo.espece (AC2 Story 10-2) ─────────────────────

describe('DEFAULT_ADMIN_CONFIG — seo.espece (10-2 AC2)', () => {
  it('DEFAULT_ADMIN_CONFIG.seo n\'a pas de clé espece (DEFAULT absent → fallback territoire en 10-3)', () => {
    expect(DEFAULT_ADMIN_CONFIG.seo).not.toHaveProperty('espece')
  })

  it('DEFAULT_ADMIN_CONFIG.seo conserve exactement ses champs territoire (non-régression)', () => {
    const seo = DEFAULT_ADMIN_CONFIG.seo
    expect(seo.title).toBe('Mon Observatoire')
    expect(seo.subtitle).toBe('Observatoire naturaliste')
    // backlog-admin-33 (AC6) : plus de jargon dans la phrase que les moteurs affichent.
    expect(seo.description).toBe('Observatoire naturaliste')
    expect(seo.robots).toBe('noindex')
  })

  it('backlog-admin-33 (AC6, D6) : les champs plus lus n’ont plus de défaut', () => {
    const seo = DEFAULT_ADMIN_CONFIG.seo
    for (const champ of ['og_title', 'og_description', 'og_url', 'lang']) {
      expect(seo).not.toHaveProperty(champ)
    }
  })

  it('backlog-admin-33 (AC6) : une ligne `seo` qui porte encore `og_title` et `lang` se relit intacte', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'seo', value: { title: 'T', subtitle: 'S', description: 'D', robots: 'index', og_title: 'X', lang: 'en' }, updated_at: new Date() }],
    } as never)
    const config = await getAdminConfig()
    expect(config.seo).toMatchObject({ og_title: 'X', lang: 'en' })
  })
})

// ─── getAdminConfig — merge seo avec/sans espece (compat ligne historique) ──

describe('getAdminConfig() — seo.espece (10-2 AC4)', () => {
  it('merge un row seo sans espece (ligne historique) — pas de crash, bloc territoire intact', async () => {
    const dbSeo = {
      title: 'Observatoire Exemple',
      subtitle: 'Réseau naturaliste exemple',
      description: 'Obs naturaliste',
      og_title: 'Observatoire Exemple',
      og_description: 'Visualisation naturaliste',
      og_url: '',
      lang: 'fr',
      robots: 'noindex',
    }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'seo', value: dbSeo, updated_at: new Date() }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.seo.title).toBe('Observatoire Exemple')
    expect(config.seo).not.toHaveProperty('espece')
  })

  it('merge un row seo avec espece bien formé — espece conservé dans config', async () => {
    const dbSeo = {
      title: 'Observatoire Exemple',
      subtitle: 'Observatoire',
      description: 'Obs naturaliste',
      og_title: 'Observatoire Exemple',
      og_description: 'Visualisation naturaliste',
      og_url: '',
      lang: 'fr',
      robots: 'noindex',
      espece: {
        title: 'Catalogue des espèces',
        subtitle: 'Explorer par espèce',
      },
    }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'seo', value: dbSeo, updated_at: new Date() }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.seo.espece).toBeDefined()
    expect(config.seo.espece?.title).toBe('Catalogue des espèces')
    expect(config.seo.espece?.subtitle).toBe('Explorer par espèce')
  })
})

// ─── DEFAULT_ADMIN_CONFIG — share_menu ──────────────────────────────────────

describe('DEFAULT_ADMIN_CONFIG — share_menu', () => {
  it('tous les tabs sont true par défaut (non-régression)', () => {
    const sm = DEFAULT_ADMIN_CONFIG.share_menu
    expect(sm.tabs.partage).toBe(true)
    expect(sm.tabs.lien).toBe(true)
    expect(sm.tabs.pdf).toBe(true)
    expect(sm.tabs.fiche).toBe(true)
    expect(sm.tabs.donnees).toBe(true)
  })

  it('tous les partage_options sont true par défaut (non-régression)', () => {
    const sm = DEFAULT_ADMIN_CONFIG.share_menu
    expect(sm.partage_options.qrcode).toBe(true)
    expect(sm.partage_options.social).toBe(true)
    expect(sm.partage_options.fiche_officielle).toBe(true)
    expect(sm.partage_options.presenter).toBe(true)
    expect(sm.partage_options.integrer).toBe(true)
  })

  it('getAdminConfig() retourne share_menu avec defaults si clé absente en DB', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect(config.share_menu).toBeDefined()
    expect(config.share_menu.tabs.partage).toBe(true)
    expect(config.share_menu.partage_options.qrcode).toBe(true)
  })
})

// ─── DEFAULT_ADMIN_CONFIG — share_config (story 14-5) ───────────────────────

describe('DEFAULT_ADMIN_CONFIG — share_config', () => {
  it('vaut exactement le schéma cible figé par 14-5 (AC1)', () => {
    expect(DEFAULT_ADMIN_CONFIG.share_config).toEqual({
      territoire: {
        tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'],
        options: {
          partager: ['qrcode', 'social', 'fiche_officielle', 'integrer', 'presenter', 'composition'],
        },
      },
      fiche: {
        // `donnees` présent depuis 14-8 (export CSV agrégé fiche livré, `DonneesTab` fiche-aware) :
        // il ALLUME mécaniquement le bouton « Télécharger » (`ficheDonneesTabEnabled` → true). `pdf`/
        // `fiche_synthese` sont présents BIEN QU'invisibles au repos — un tableau écrit remplace le
        // défaut, les omettre les rendrait inatteignables le jour où ils sortent de beta.
        tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'],
        // Territoire-only absents (§4ter) : pas de faux choix.
        options: { partager: ['qrcode', 'social'] },
      },
    })
  })

  it('getAdminConfig() laisse `share_config` ABSENT si la clé n\'est pas en DB (le défaut appartient à la cascade)', async () => {
    // ⚠️ Régression 14-5 : pré-remplir `share_config` avec le défaut tout-ON ici ferait
    // TOUJOURS gagner l'étape 1 de la cascade `getShareConfig` → le shim `share_menu` (qui
    // protège 100 % des instances en prod) serait MORT, et toute instance ayant customisé
    // `share_menu` régresserait silencieusement (AC5). `getAdminConfig` doit donc rendre
    // `share_config` ABSENT quand la DB ne le contient pas ; c'est `getShareConfig` qui applique
    // le défaut (étape 3) ou traduit `share_menu` (étape 2, shim).
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect(config.share_config).toBeUndefined()
  })

  it('getAdminConfig() n\'écrase PAS un `share_menu` legacy par un défaut `share_config` fantôme (shim vivant)', async () => {
    // Le juge de paix du fix : une instance legacy (seulement `share_menu`, aucun `share_config`)
    // doit ressortir avec `share_menu` intact et `share_config` absent, pour que la cascade
    // atteigne le shim. Si `share_config` réapparaissait tout-ON, le shim serait court-circuité.
    mockQuery.mockResolvedValueOnce({
      rows: [{
        key: 'share_menu',
        value: {
          tabs: { partage: true, lien: false, pdf: false, fiche: false, donnees: false },
          partage_options: { qrcode: true, social: true, fiche_officielle: true, integrer: true, presenter: true },
        },
        updated_at: new Date(),
      }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.share_config).toBeUndefined()
    expect(config.share_menu.tabs.lien).toBe(false)
  })

  it('un `tabs: []` en DB N\'EST PAS « réparé » en défauts (piège du deep-merge)', async () => {
    // Pour un OBJET, une clé absente hérite du défaut ; pour un TABLEAU, le défaut est
    // remplacé. C'est voulu : sans ça, un tenant ne pourrait JAMAIS retirer un onglet.
    // Corollaire : `tabs: []` doit rendre zéro onglet, pas les 4 par défaut.
    mockQuery.mockResolvedValueOnce({
      rows: [{
        key: 'share_config',
        value: {
          territoire: { tabs: [], options: { partager: [] } },
          fiche: { tabs: [], options: { partager: [] } },
        },
        updated_at: new Date(),
      }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.share_config.territoire.tabs).toEqual([])
    expect(config.share_config.territoire.options.partager).toEqual([])
  })

  it('share_menu reste servi À L\'IDENTIQUE — jamais DROP, jamais réécrit (AC5)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect(config.share_menu).toEqual(DEFAULT_ADMIN_CONFIG.share_menu)
  })
})

// ─── representations_config (story 23-3) — LECTURE publique + delete-au-merge ──

describe('getAdminConfig() — representations_config (story 23-3)', () => {
  it('laisse la clé ABSENTE si non présente en DB (le résolveur floore, distingue vierge/composé)', async () => {
    // Même discipline que share_config/choropleth_default : `getAdminConfig` deleted la clé au
    // merge pour que `getRepresentationsConfig(undefined)` rende la valeur pleine (2 tuiles, INV-E).
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect((config as Record<string, unknown>).representations_config).toBeUndefined()
  })

  it('RÉ-EXPOSE la valeur DB quand la ligne existe — preuve que la clé est dans PUBLIC_CONFIG_KEYS', async () => {
    // Si la clé était absente de PUBLIC_CONFIG_KEYS, la boucle de merge la `continue`rait
    // (échec MUET) : le menu montrerait le défaut pour toujours. Ici on prouve la LECTURE.
    const stored = { available: ['table', 'tree'], default: 'table' }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'representations_config', value: stored, updated_at: new Date() }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect((config as Record<string, unknown>).representations_config).toEqual(stored)
  })
})

// ─── choropleth_style (story backlog-admin-05) : LECTURE publique + delete-au-merge ──

describe('getAdminConfig(), choropleth_style (story backlog-admin-05)', () => {
  it('laisse la clé ABSENTE si non présente en DB : c’est ce qui réveille le shim de la table', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
    const config = await getAdminConfig()
    expect((config as Record<string, unknown>).choropleth_style).toBeUndefined()
  })

  it('laisse la clé ABSENTE aussi quand la DB est indisponible (chemin de repli)', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB down'))
    const config = await getAdminConfig()
    expect((config as Record<string, unknown>).choropleth_style).toBeUndefined()
  })

  it('RÉ-EXPOSE la valeur DB quand la ligne existe (lecture publique)', async () => {
    const stored = { obs: { ramp_id: 'viridis', fill_opacity: 1, outline_color_light: null, outline_color_dark: null } }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'choropleth_style', value: stored, updated_at: new Date() }],
      rowCount: 1,
    } as any)
    const config = await getAdminConfig()
    expect((config as Record<string, unknown>).choropleth_style).toEqual(stored)
  })
})

// ─── DEFAULT_ADMIN_CONFIG — beta_features (story 14-4) ──────────────────────

describe('DEFAULT_ADMIN_CONFIG — beta_features', () => {
  it('tous les flags sont OFF par défaut — l\'inverse de share_menu, et c\'est voulu (D7)', () => {
    // `share_menu` défaut = tout `true` (composition fail-open) ; `beta_features` défaut
    // = tout `false` (cycle de vie fail-safe). Les deux fallbacks divergent EXPRÈS : une
    // capacité en test ne doit jamais être servie sans geste explicite de l'exploitant.
    expect(DEFAULT_ADMIN_CONFIG.beta_features).toEqual({
      pdf: false,
      fiche_synthese: false,
      presentation: false,
    })
  })

  it('getAdminConfig() retourne beta_features OFF si clé absente en DB (instance vierge)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const config = await getAdminConfig()

    expect(config.beta_features).toEqual({ pdf: false, fiche_synthese: false, presentation: false })
  })

  it('getAdminConfig() deep-merge un beta_features partiel sur les défauts (AC4)', async () => {
    // Version antérieure en base : `{"pdf": true}` sans les flags ajoutés depuis.
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'beta_features', value: { pdf: true }, updated_at: null }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    // Les flags absents héritent du défaut OFF — jamais `undefined` (sinon un
    // `beta.fiche_synthese === undefined` côté gate serait falsy par accident, pas par contrat).
    expect(config.beta_features).toEqual({ pdf: true, fiche_synthese: false, presentation: false })
  })

  it('getAdminConfig() respecte un beta_features complet en base', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        key: 'beta_features',
        value: { pdf: true, fiche_synthese: true, presentation: true },
        updated_at: null,
      }],
      rowCount: 1,
    } as any)

    const config = await getAdminConfig()

    expect(config.beta_features).toEqual({ pdf: true, fiche_synthese: true, presentation: true })
  })
})

// ─── checkAndIncrementAttempt ────────────────────────────────────────────────
// La sémantique du SQL (fenêtre, refus non compté, fusible global, concurrence) a été rejouée sur
// un Postgres 16 réel (story backlog-revue-demo, Completion Notes) : ici, la forme et le câblage.

describe('checkAndIncrementAttempt(source)', () => {
  it('admis : { blocked: false } et le compte de la source', async () => {
    const { checkAndIncrementAttempt } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ admis: true, count: 1 }], rowCount: 1 } as any)

    const result = await checkAndIncrementAttempt('cle-a')

    expect(result).toEqual({ blocked: false, count: 1 })
  })

  it('refusé par la base : { blocked: true }', async () => {
    const { checkAndIncrementAttempt } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ admis: false, count: MAX_LOGIN_ATTEMPTS }], rowCount: 1 } as any)

    expect((await checkAndIncrementAttempt('cle-a')).blocked).toBe(true)
  })

  it('UPSERT atomique paramétré : la source, la borne par source, le fusible global et la ligne en $1 à $4', async () => {
    const { checkAndIncrementAttempt, MAX_TENTATIVES_GLOBALES } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ admis: true, count: 1 }], rowCount: 1 } as any)

    await checkAndIncrementAttempt('cle-a')

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('ON CONFLICT')
    expect(sql).toContain('DO UPDATE')
    expect(sql).toContain('VALUES ($4::text')
    expect(sql).toContain('RETURNING')
    expect(sql).toMatch(/'sources'/)
    expect(sql).toMatch(/'global'/)
    expect(params).toEqual(['cle-a', MAX_LOGIN_ATTEMPTS, MAX_TENTATIVES_GLOBALES, 'login_attempts'])
    // La clé de source n'est jamais interpolée dans le SQL.
    expect(sql).not.toContain('cle-a')
  })

  it('fenêtre de 15 minutes évaluée en base, `last` NULL traité comme expiré (epoch)', async () => {
    const { checkAndIncrementAttempt } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ admis: true, count: 1 }], rowCount: 1 } as any)

    await checkAndIncrementAttempt('cle-a')

    const [sql] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toMatch(/interval '15 minutes'/)
    expect(sql).toMatch(/COALESCE\(.*'last'.*::timestamptz, 'epoch'::timestamptz\)/)
  })

  it('fail-closed : retourne blocked=true si pool.query lève une erreur', async () => {
    const { checkAndIncrementAttempt } = await import('../adminConfig')
    mockQuery.mockRejectedValueOnce(new Error('DB down'))

    expect((await checkAndIncrementAttempt('cle-a')).blocked).toBe(true)
  })
})

// ─── resetLoginAttempts ──────────────────────────────────────────────────────

describe('resetLoginAttempts()', () => {
  it('avec une source : retire sa seule entrée, paramétrée', async () => {
    const { resetLoginAttempts } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any)

    await resetLoginAttempts('cle-a')

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('WHERE key = $2')
    expect(sql).toMatch(/\(value->'sources'\) - \$1::text/)
    expect(params).toEqual(['cle-a', 'login_attempts'])
  })

  it('lireSiteAccessStocke : la ligne lue, le défaut sans ligne, et null si la base échoue', async () => {
    const { lireSiteAccessStocke, getSiteAccessConfig } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ value: { enabled: true, hash: 'h', version: 5 } }] } as any)
    expect(await lireSiteAccessStocke()).toEqual({ enabled: true, hash: 'h', version: 5 })
    mockQuery.mockResolvedValueOnce({ rows: [] } as any)
    expect(await lireSiteAccessStocke()).toEqual({ enabled: false, hash: '', version: 0 })
    mockQuery.mockRejectedValueOnce(new Error('connexion perdue'))
    expect(await lireSiteAccessStocke()).toBeNull()
    // Le lecteur d'affichage, lui, garde son repli sur le défaut.
    mockQuery.mockRejectedValueOnce(new Error('connexion perdue'))
    expect(await getSiteAccessConfig()).toEqual({ enabled: false, hash: '', version: 0 })
  })

  it('mot de passe du site : sa propre ligne, dix essais par source, aucun fusible global', async () => {
    const { checkAndIncrementAccesAttempt, MAX_ESSAIS_ACCES } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ admis: true, count: 1 }], rowCount: 1 } as any)

    expect(await checkAndIncrementAccesAttempt('cle-a')).toEqual({ blocked: false })

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(MAX_ESSAIS_ACCES).toBe(10)
    // Le fusible global est au plafond d'un entier : les essais d'un seul ne ferment jamais /acces à tous.
    expect(params).toEqual(['cle-a', 10, 2_147_483_647, 'acces_attempts'])
  })

  it('mot de passe du site : source refusée par la base, ou base en erreur, essai refusé', async () => {
    const { checkAndIncrementAccesAttempt } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [{ admis: false, count: 10 }], rowCount: 1 } as any)
    expect(await checkAndIncrementAccesAttempt('cle-a')).toEqual({ blocked: true })
    mockQuery.mockRejectedValueOnce(new Error('connexion perdue'))
    expect(await checkAndIncrementAccesAttempt('cle-a')).toEqual({ blocked: true })
  })

  it('mot de passe du site : un bon mot de passe retire l’entrée de la source, sur sa ligne', async () => {
    const { resetAccesAttempts } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any)

    await resetAccesAttempts('cle-a')

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('WHERE key = $2')
    expect(params).toEqual(['cle-a', 'acces_attempts'])
  })

  it('sans source : vide tout le compteur', async () => {
    const { resetLoginAttempts } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 } as any)

    await resetLoginAttempts()

    const [sql] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain("'{}'::jsonb")
    expect(sql).toContain("'login_attempts'")
  })

  it('ne throw pas si pool.query lève une erreur (fail-silent)', async () => {
    const { resetLoginAttempts } = await import('../adminConfig')
    mockQuery.mockRejectedValueOnce(new Error('DB down'))

    await expect(resetLoginAttempts('cle-a')).resolves.toBeUndefined()
  })
})

// ─── getAdminAuthHash ────────────────────────────────────────────────────────

describe('getAdminAuthHash()', () => {
  it('retourne null si aucun hash en DB', async () => {
    // Import dynamique pour tester la fonction interne
    const { getAdminAuthHash } = await import('../adminConfig')
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)

    const result = await getAdminAuthHash()

    expect(result).toBeNull()
  })

  it('retourne hash et mustChangePassword depuis DB', async () => {
    const { getAdminAuthHash } = await import('../adminConfig')
    const authData = { hash: '$2b$12$abc', mustChangePassword: false }
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'admin_auth', value: authData }],
      rowCount: 1,
    } as any)

    const result = await getAdminAuthHash()

    expect(result).not.toBeNull()
    expect(result!.hash).toBe('$2b$12$abc')
    expect(result!.mustChangePassword).toBe(false)
  })
})

// ─── getDonneesVolumineusesThreshold — seuil tenant (story opt-in #2) ─────────

describe('getDonneesVolumineusesThreshold()', () => {
  // ⚠️ A7/D3 — ce résolveur est CACHÉ (TTL de process + `cache()` React) depuis la story
  // `backlog-perf-budget-clients-pool` : sans cette invalidation, chaque cas servirait la
  // valeur posée par le PREMIER, et les six assertions ci-dessous passeraient au vert en ne
  // mesurant plus que le cache.
  beforeEach(() => {
    invalidateFicheConfigCache()
  })

  it('AC3 — clé fiche_config absente (rows=[]) → défaut 60 000', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })

  it('AC3 — fallback gracieux : pool.query throw (42P01 instance mdv) → défaut 60 000', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('relation does not exist'), { code: '42P01' }))
    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })

  it('AC1 — valeur valide dans la plage → respectée telle quelle', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ value: { donnees_volumineuses_threshold: 20_000 } }],
      rowCount: 1,
    } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(20_000)
  })

  it('AC2 — sous le plancher → clampée au plancher', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ value: { donnees_volumineuses_threshold: 1_000 } }],
      rowCount: 1,
    } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER)
  })

  it('AC2 — au-dessus de 60 000 → clampée à 60 000 (jamais de relèvement, NO-GO Chemin 1)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ value: { donnees_volumineuses_threshold: 999_999 } }],
      rowCount: 1,
    } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })

  it('AC3 — valeur null / non-numérique → défaut 60 000', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ value: { donnees_volumineuses_threshold: null } }],
      rowCount: 1,
    } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
  })

  it('lit la clé fiche_config via une requête paramétrée', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as any)
    await getDonneesVolumineusesThreshold()
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('WHERE key = $1')
    expect(params[0]).toBe('fiche_config')
  })

  // ───────────────────────────────────────────────────────────────────────────
  //  A7/AC3 — LE CINQUIÈME CLIENT N'EXISTE PLUS.
  //
  //  ⛔ Ce résolveur était un `pool.query` NU sur le chemin nominal des deux routes `stats`
  //  des fiches : quatre agrégations plus lui, soit CINQ clients sur un pool de CINQ. La
  //  salve mesurée le 2026-09-13 à huit visiteurs rendait 2 × HTTP 500 à 5,45 s, signature
  //  exacte de `connectionTimeoutMillis`. Le remède est le CACHE, pas une borne à 4 — qui
  //  aurait ajouté un aller-retour sur la surface prioritaire de la directive perf.
  // ───────────────────────────────────────────────────────────────────────────
  it('A7/AC3 — une seule requête pour N appels dans le même cycle de rendu', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ value: { donnees_volumineuses_threshold: 20_000 } }],
      rowCount: 1,
    } as any)

    const valeurs = await Promise.all([
      getDonneesVolumineusesThreshold(),
      getDonneesVolumineusesThreshold(),
      getDonneesVolumineusesThreshold(),
      getDonneesVolumineusesThreshold(),
      getDonneesVolumineusesThreshold(),
    ])

    expect(valeurs).toEqual([20_000, 20_000, 20_000, 20_000, 20_000])
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('A7/AC3 — le repli du chemin d’ERREUR est caché lui aussi (pas de martèlement d’une base KO)', async () => {
    // ⛔ Cacher le seul chemin heureux laisserait le cas le plus coûteux à découvert : une
    // instance dont la table admin est absente (42P01 sur mdv) repartirait en requête à
    // chaque fiche, c'est-à-dire précisément quand le pool est déjà en peine.
    mockQuery.mockRejectedValue(
      Object.assign(new Error('relation does not exist'), { code: '42P01' }),
    )

    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)
    expect(await getDonneesVolumineusesThreshold()).toBe(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)

    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('A7/AC3 — l’invalidation explicite rend la main à la base (l’admin voit son réglage)', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ value: { donnees_volumineuses_threshold: 20_000 } }],
      rowCount: 1,
    } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(20_000)

    mockQuery.mockResolvedValue({
      rows: [{ value: { donnees_volumineuses_threshold: 30_000 } }],
      rowCount: 1,
    } as any)
    // Sans invalidation, l'admin enregistre, l'écran dit « enregistré », et les fiches
    // servent l'ancien seuil pendant ≤ 30 s : le piège n°1 de `default_world`.
    expect(await getDonneesVolumineusesThreshold()).toBe(20_000)

    invalidateFicheConfigCache()
    expect(await getDonneesVolumineusesThreshold()).toBe(30_000)
  })

  it('A7/AC3 — une invalidation PENDANT une lecture en vol n’est pas écrasée par son résultat', async () => {
    // ⛔ Fenêtre étroite mais réelle : une lecture partie AVANT l'enregistrement de l'admin
    // résout APRÈS lui. Sans la génération, elle réécrirait l'ANCIENNE valeur dans un cache
    // tout juste vidé — l'admin verrait son réglage ignoré 30 s de plus, PARCE QU'ON A INVALIDÉ.
    let resoudre!: (v: unknown) => void
    mockQuery.mockReturnValueOnce(new Promise((r) => { resoudre = r }) as any)

    const enVol = getDonneesVolumineusesThreshold()
    invalidateFicheConfigCache()
    resoudre({ rows: [{ value: { donnees_volumineuses_threshold: 20_000 } }], rowCount: 1 })
    expect(await enVol).toBe(20_000)

    // La lecture suivante doit REPARTIR en base, et non servir la valeur périmée.
    mockQuery.mockResolvedValue({
      rows: [{ value: { donnees_volumineuses_threshold: 30_000 } }],
      rowCount: 1,
    } as any)
    expect(await getDonneesVolumineusesThreshold()).toBe(30_000)
  })
})

// ─── saveAdminSection — fiche_config (clamp à l'écriture, AC2/AC4) ────────────

describe('saveAdminSection() — fiche_config', () => {
  it('AC4 — valeur dans la plage → success:true, stockée telle quelle', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)
    const result = await saveAdminSection('fiche_config', { donnees_volumineuses_threshold: 30_000 })
    expect(result.success).toBe(true)
    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(JSON.parse(params[1] as string)).toEqual({ donnees_volumineuses_threshold: 30_000 })
  })

  it('AC2 — sous plancher → clampée au plancher AVANT l\'UPSERT (transform Zod)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)
    const result = await saveAdminSection('fiche_config', { donnees_volumineuses_threshold: 10 })
    expect(result.success).toBe(true)
    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(JSON.parse(params[1] as string).donnees_volumineuses_threshold).toBe(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD_PLANCHER,
    )
  })

  it('AC2 — > 60 000 → clampée à 60 000 AVANT l\'UPSERT (jamais de relèvement)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as any)
    const result = await saveAdminSection('fiche_config', { donnees_volumineuses_threshold: 500_000 })
    expect(result.success).toBe(true)
    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(JSON.parse(params[1] as string).donnees_volumineuses_threshold).toBe(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
    )
  })

  it('rejette une valeur non-numérique (Validation failed, pas d\'UPSERT)', async () => {
    const result = await saveAdminSection('fiche_config', {
      donnees_volumineuses_threshold: 'beaucoup' as unknown as number,
    })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── DEFAULT_ADMIN_CONFIG — fiche_config (story opt-in #2) ────────────────────

describe('DEFAULT_ADMIN_CONFIG — fiche_config', () => {
  it('seuil par défaut = plafond (aucune instance ne change sans abaissement explicite)', () => {
    expect(DEFAULT_ADMIN_CONFIG.fiche_config.donnees_volumineuses_threshold).toBe(
      DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
    )
  })
})

// ─── features.show_apropos_especes (story backlog-apropos-especes-optionnel) ───
//
// ADR-01 : le booléen vit dans `features` (sac plat de booléens de capacité, précédent
// `show_header_kpis`) — PAS dans une clé neuve, qui aurait coûté DEUX entrées de whitelist
// désynchronisables (`ALLOWED_API_KEYS`, échec bruyant 400 / `PUBLIC_CONFIG_KEYS`, échec MUET).
// `features` est déjà dans les deux : aucune whitelist à toucher.
// ADR-04 : défaut `true` = statu quo — aucune instance existante ne change de comportement,
// aucune ligne DB requise, zéro migration SQL.

describe('DEFAULT_ADMIN_CONFIG — features.show_apropos_especes', () => {
  it('défaut `true` : le panneau « À propos » de /especes reste visible sans réglage', () => {
    expect(DEFAULT_ADMIN_CONFIG.features.show_apropos_especes).toBe(true)
  })

  it('getAdminConfig() : clé `features` absente en DB (instance vierge) ⇒ true', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)

    const config = await getAdminConfig()

    expect(config.features.show_apropos_especes).toBe(true)
  })

  it('getAdminConfig() : ligne `features` ANTÉRIEURE au champ ⇒ hérite du défaut true', async () => {
    // Instance déployée avant cette story : la ligne existe, le champ n'y est pas.
    // Le merge shallow sur `DEFAULT_ADMIN_CONFIG.features` le fait hériter — jamais `undefined`.
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'features', value: { share: true, download: false }, updated_at: null }],
      rowCount: 1,
    } as never)

    const config = await getAdminConfig()

    expect(config.features.show_apropos_especes).toBe(true)
    expect(config.features.share).toBe(true)
  })

  it('getAdminConfig() : `false` explicite en base est respecté (le réglage admin mord)', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'features', value: { show_apropos_especes: false }, updated_at: null }],
      rowCount: 1,
    } as never)

    const config = await getAdminConfig()

    expect(config.features.show_apropos_especes).toBe(false)
  })
})

// ─── saveEspecesFeatureFlags — write PATH-SCOPED racine (backlog-apropos-especes-optionnel) ──
//
// Jumeau de `saveFicheFeatureFlags` (ADR-19-05) à une différence près : les feuilles sont à
// la RACINE de `features`, pas sous `features.fiche`. Le risque qu'il neutralise est PLUS
// aigu que pour la fiche : l'onglet Espèces ne charge JAMAIS l'état `features` global
// (`setFeatures` n'est appelé que dans la branche territoire), donc un `SET value = $N`
// émis d'ici ne « perdrait » pas les globaux territoire par accident de merge — il les
// remplacerait par un objet qui ne les contient pas. Silencieusement, au premier
// « Enregistrer » d'un admin venu régler tout autre chose.

describe('saveEspecesFeatureFlags() — jsonb_set path-scoped RACINE', () => {
  it('LE test anti-écrasement : path racine, JAMAIS `||` ni `SET value = $`', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)

    const result = await saveEspecesFeatureFlags({ show_apropos_especes: false })

    expect(result.success).toBe(true)
    expect(mockQuery).toHaveBeenCalledOnce()
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]

    // (1) Feuille RACINE — `'{show_apropos_especes}'` et surtout PAS `'{fiche,…}'`.
    expect(sql).toContain('jsonb_set')
    expect(sql).toContain("'{show_apropos_especes}'")
    expect(sql).not.toContain("'{fiche,")
    // (2) VERROU : ni merge shallow `||`, ni remplacement total du `value`.
    expect(sql).not.toContain('||')
    expect(sql).not.toMatch(/SET\s+value\s*=\s*\$\d/)
    // (3) La valeur passe en paramètre positionnel jsonb, jamais interpolée.
    expect(params).toContain(JSON.stringify(false))
  })

  it('gère la ligne `features` absente (branche INSERT)', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)

    await saveEspecesFeatureFlags({ show_apropos_especes: true })

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]]
    expect(sql).toContain('INSERT INTO')
    expect(sql).toContain('ON CONFLICT')
    expect(params[0]).toBe(JSON.stringify({ show_apropos_especes: true }))
  })

  // ⛔ Pas de test « multi-tenant » ici. Il serait FAUX ou TAUTOLOGIQUE : `vm()` résout vers
  // `web.admin_config` quand `DB_SCHEMA` est absent (le cas en test), donc asserter l'absence
  // de `web.` rougirait sur du code correct, et asserter la présence du préfixe rendu par
  // `vm()` ne ferait que comparer la fonction à elle-même. INV-003 est gardé par son
  // ancre-test statique dédiée (`dbSchema.noHardcodedSchema.test.ts`), qui voit l'ABSENCE
  // d'appel à `vm()` — ce qu'aucune assertion sur le SQL émis ne peut faire.

  it('rejette une clé inconnue — SANS UPSERT (le path SQL vient de ce schéma strict)', async () => {
    const result = await saveEspecesFeatureFlags({
      show_header_kpis: false,
    } as unknown as { show_apropos_especes: boolean })

    expect(result.success).toBe(false)
    if (!result.success) expect(result.error).toContain('Validation failed')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('rejette un payload vide — SANS UPSERT', async () => {
    const result = await saveEspecesFeatureFlags({})

    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('rejette une valeur non booléenne — SANS UPSERT', async () => {
    const result = await saveEspecesFeatureFlags({ show_apropos_especes: 'oui' })

    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})
