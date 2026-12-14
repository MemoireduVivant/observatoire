// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-02-bas-features-chemin` : toute écriture de `features` limitée à son chemin.
 *
 * Couvre AC1/AC2 (côté helper), AC3 (schémas stricts, fragment vide refusé, bornes de l'année)
 * et AC6 (par le SQL émis, pool simulé : un état d'écran périmé ne touche ni `fiche` ni
 * `show_apropos_especes`). Aucun test ici ne s'exécute contre PostgreSQL.
 *
 * ⛔ Le défaut qu'elles ferment : l'Accueil et l'onglet Territoires postaient la clé RÉELLE
 * `features` en entier, à partir d'un état chargé à l'ouverture. Un enregistrement fait après un
 * réglage Espèces remplaçait `value` et effaçait `fiche` et `show_apropos_especes`, toast vert.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import {
  getAdminConfig,
  saveAnneeDebutFeature,
  saveTerritoireFeatureFlags,
  DEFAULT_ADMIN_CONFIG,
} from '../adminConfig'
import type { z } from 'zod'
import {
  ADMIN_SCHEMAS,
  anneeDebutFeatureSchema,
  especesFeatureOverridesSchema,
  territoireFeatureOverridesSchema,
} from '../adminSchemas'

const mockQuery = vi.mocked(pool.query)
const ok = () => mockQuery.mockResolvedValueOnce({ rows: [{ updated_at: new Date() }], rowCount: 1 } as never)
const sqlEtParams = () => mockQuery.mock.calls[0] as [string, unknown[]]

beforeEach(() => {
  mockQuery.mockReset()
})

describe('saveAnneeDebutFeature : jsonb_set sur la SEULE feuille `default_year_start`', () => {
  it('AC6 · écrit la feuille racine, jamais `fiche` ni `show_apropos_especes`, jamais `SET value = $N`', async () => {
    ok()
    const result = await saveAnneeDebutFeature({ default_year_start: 1990 })
    expect(result.success).toBe(true)
    const [sql, params] = sqlEtParams()
    expect(sql).toContain('jsonb_set')
    expect(sql).toContain("'{default_year_start}'")
    expect(sql).not.toContain('fiche')
    expect(sql).not.toContain('show_apropos_especes')
    expect(sql).not.toContain('||')
    expect(sql).not.toMatch(/SET\s+value\s*=\s*\$\d/)
    expect(params).toContain(JSON.stringify(1990))
  })

  it('`null` (« toutes les années ») s’écrit comme un jsonb `null`, pas comme un SQL NULL', async () => {
    ok()
    const result = await saveAnneeDebutFeature({ default_year_start: null })
    expect(result.success).toBe(true)
    expect(sqlEtParams()[1]).toContain('null')
  })

  it('ligne `features` absente (branche INSERT) : le fragment seul est inséré', async () => {
    ok()
    await saveAnneeDebutFeature({ default_year_start: 2000 })
    const [sql, params] = sqlEtParams()
    expect(sql).toContain('INSERT INTO')
    expect(sql).toContain('ON CONFLICT')
    expect(params[0]).toBe(JSON.stringify({ default_year_start: 2000 }))
  })

  it('une `value` non-objet en base ne bloque pas l’écran à vie (jsonb_typeof)', async () => {
    ok()
    await saveAnneeDebutFeature({ default_year_start: 2000 })
    const [sql] = sqlEtParams()
    expect(sql).toContain('jsonb_typeof')
    expect(sql).toContain("ELSE '{}'::jsonb END")
  })

  it.each([1899, 2101, 1990.5, '1990'])('AC3 · %s hors bornes ou non entier ⇒ refusé SANS UPSERT', async (v) => {
    const result = await saveAnneeDebutFeature({ default_year_start: v })
    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC3 · fragment vide ⇒ refusé SANS UPSERT', async () => {
    const result = await saveAnneeDebutFeature({})
    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC3 · clé voisine (`fiche`, `show_apropos_especes`, `share`) ⇒ refusé SANS UPSERT', async () => {
    for (const extra of [{ fiche: {} }, { show_apropos_especes: false }, { share: true }]) {
      const result = await saveAnneeDebutFeature({ default_year_start: 1990, ...extra })
      expect(result.success).toBe(false)
    }
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('saveTerritoireFeatureFlags : jsonb_set sur les SEULES feuilles de l’onglet Territoires', () => {
  const FRAGMENT = {
    share: true,
    download: false,
    comparison: true,
    quick_copy: false,
    chart_info: true,
    chart_fullscreen: false,
    chart_table: false,
    chart_data_export: false,
    chart_png_export: false,
    chart_embed: false,
    show_incomplete_year: true,
    show_header_kpis: false,
  }

  it('AC6 · une feuille racine par clé, jamais `fiche` ni `show_apropos_especes` ni `default_year_start`', async () => {
    ok()
    const result = await saveTerritoireFeatureFlags(FRAGMENT)
    expect(result.success).toBe(true)
    const [sql] = sqlEtParams()
    for (const k of Object.keys(FRAGMENT)) expect(sql).toContain(`'{${k}}'`)
    expect(sql).not.toContain('fiche')
    expect(sql).not.toContain('show_apropos_especes')
    expect(sql).not.toContain('default_year_start')
    expect(sql).not.toContain('||')
    expect(sql).not.toMatch(/SET\s+value\s*=\s*\$\d/)
  })

  it('AC2 · `fiche`, `show_apropos_especes` et `default_year_start` ne passent JAMAIS le schéma', async () => {
    for (const extra of [
      { fiche: { chart_info: false } },
      { show_apropos_especes: false },
      { default_year_start: 1990 },
    ]) {
      expect(territoireFeatureOverridesSchema.safeParse({ ...FRAGMENT, ...extra }).success).toBe(false)
      const result = await saveTerritoireFeatureFlags({ ...FRAGMENT, ...extra })
      expect(result.success).toBe(false)
    }
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC3 · fragment vide ⇒ refusé SANS UPSERT', async () => {
    const result = await saveTerritoireFeatureFlags({})
    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC3 · valeur non booléenne ⇒ refusée SANS UPSERT', async () => {
    const result = await saveTerritoireFeatureFlags({ share: 'oui' })
    expect(result.success).toBe(false)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('un fragment partiel est légal : seules les feuilles envoyées sont écrites', async () => {
    ok()
    await saveTerritoireFeatureFlags({ share: false })
    const [sql] = sqlEtParams()
    expect(sql).toContain("'{share}'")
    expect(sql).not.toContain("'{download}'")
  })
})

describe('AC3 · schémas stricts', () => {
  it('anneeDebutFeatureSchema : `null` et la borne [1900, 2100] sont celles de `featuresSchema`', () => {
    expect(anneeDebutFeatureSchema.safeParse({ default_year_start: null }).success).toBe(true)
    expect(anneeDebutFeatureSchema.safeParse({ default_year_start: 1900 }).success).toBe(true)
    expect(anneeDebutFeatureSchema.safeParse({ default_year_start: 2100 }).success).toBe(true)
    expect(anneeDebutFeatureSchema.safeParse({ default_year_start: 1899 }).success).toBe(false)
    expect(anneeDebutFeatureSchema.safeParse({ 'a,b': 1 }).success).toBe(false)
  })

  it('⛔ les clés logiques couvrent TOUTES les feuilles de `features`, chacune une seule fois', () => {
    // Une feuille ajoutée à `featuresSchema` sans clé logique pour l'écrire : le toggle bascule à
    // l'écran, le fragment l'omet, toast vert, rien n'est enregistré.
    const parCle: Record<string, readonly string[]> = {
      features_annee_debut: Object.keys(anneeDebutFeatureSchema.shape),
      features_territoire: Object.keys(territoireFeatureOverridesSchema.shape),
      features_especes: Object.keys(especesFeatureOverridesSchema.shape),
      // `features_fiche` écrit sous `features.fiche` : une seule feuille racine.
      features_fiche: ['fiche'],
    }
    const toutes = Object.values(parCle).flat()
    expect(new Set(toutes).size, 'une feuille écrite par deux clés logiques').toBe(toutes.length)
    const feuilles = Object.keys((ADMIN_SCHEMAS.features as z.AnyZodObject).shape)
    expect([...toutes].sort()).toEqual([...feuilles].sort())
  })

  it('territoireFeatureOverridesSchema : clé interpolée dans le path ⇒ aucune clé inconnue', () => {
    expect(territoireFeatureOverridesSchema.safeParse({ share: true }).success).toBe(true)
    expect(territoireFeatureOverridesSchema.safeParse({ "x'}": true } as Record<string, boolean>).success).toBe(false)
  })
})

describe('Dev Notes · une ligne `features` réduite au fragment relit les défauts', () => {
  it('getAdminConfig fusionne sur DEFAULT_ADMIN_CONFIG : share, download, comparison ne manquent pas', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ key: 'features', value: { default_year_start: 1990 }, updated_at: new Date() }],
    } as never)
    const cfg = await getAdminConfig()
    expect(cfg.features.default_year_start).toBe(1990)
    expect(cfg.features.share).toBe(DEFAULT_ADMIN_CONFIG.features.share)
    expect(cfg.features.download).toBe(DEFAULT_ADMIN_CONFIG.features.download)
    expect(cfg.features.comparison).toBe(DEFAULT_ADMIN_CONFIG.features.comparison)
  })
})
