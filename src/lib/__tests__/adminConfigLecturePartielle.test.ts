// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde du méta-patron 3 de `docs/admin-config/README.md` : « le deep-merge sur les défauts,
 * à la lecture, tient lieu de migration ».
 *
 * Une ligne `admin_config` peut être PARTIELLE : posée en `psql` par un runbook (runbook 11
 * §10.a pose `seo` avec le seul `geo_attribution`), ou écrite par une version antérieure du
 * code, avant l'ajout d'un champ. Un écran admin qui relit cette valeur et la renvoie telle
 * quelle se fait refuser par le schéma d'écriture. Constaté sur biodiv-pne le 2026-10-11 :
 * « Enregistrement refusé pour « seo », champ subtitle ».
 *
 * La sonde est la ligne la plus partielle possible, `{}`. Le merge étant shallow, une clé qui
 * passe avec `{}` passe avec tout sous-ensemble de champs valides.
 *
 * Chaque clé à défaut objet choisit son camp : complétée à la lecture par `getAdminConfig`,
 * ou listée dans `EXEMPTEES` avec sa raison. Une clé neuve qui ne fait ni l'un ni l'autre
 * rougit ici. Cliquet : une exemption devenue inutile rougit aussi, pour être retirée.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('next/cache', () => ({
  unstable_cache: (fn: unknown) => fn,
  revalidateTag: vi.fn(),
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { getAdminConfig, DEFAULT_ADMIN_CONFIG } from '../adminConfig'
import { ADMIN_SCHEMAS } from '../adminSchemas'

const mockQuery = vi.mocked(pool.query)

const DETTE = 'dette : backlog-admin-config-lecture-partielle'

const EXEMPTEES: Record<string, string> = {
  // L'absence a un sens : retirée au merge, complétée par le résolveur de la clé.
  share_config: 'absence signifiante : getShareConfig lit le shim share_menu',
  choropleth_default: 'absence signifiante : retirée au merge, résolue par choroplethDefault.ts',
  representations_config: 'absence signifiante : retirée au merge, getRepresentationsConfig(undefined) = vierge',
  share_menu: 'legacy : plus aucun writer depuis 14-5, jamais renvoyée par un écran',
  site_access: 'le hash est retiré de la lecture publique par construction ; écrite par sa route dédiée',
  // Même trou que `seo` avant le 2026-10-11, à traiter clé par clé dans une story dédiée.
  theme: DETTE,
  basemaps: DETTE,
  editorial: DETTE,
  logo: DETTE,
  map_constraints: DETTE,
  region_ref: DETTE,
}

function estObjet(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

const CLES_OBJET = Object.entries(DEFAULT_ADMIN_CONFIG)
  .filter(([cle, defaut]) => estObjet(defaut) && ADMIN_SCHEMAS[cle] !== undefined)
  .map(([cle]) => cle)

async function lirePartielle(cle: string): Promise<unknown> {
  mockQuery.mockResolvedValueOnce({
    rows: [{ key: cle, value: {}, updated_at: new Date() }],
    rowCount: 1,
  } as any)
  const config = (await getAdminConfig()) as unknown as Record<string, unknown>
  return config[cle]
}

beforeEach(() => {
  mockQuery.mockReset()
})

describe('getAdminConfig : une ligne partielle se relit valide pour son schéma d\'écriture', () => {
  it('la sonde couvre des clés (garde non vide)', () => {
    expect(CLES_OBJET.length).toBeGreaterThan(10)
    expect(CLES_OBJET).toContain('seo')
  })

  it.each(CLES_OBJET.filter((c) => !(c in EXEMPTEES)))('%s : `{}` en base se relit valide', async (cle) => {
    const lu = await lirePartielle(cle)
    const verdict = ADMIN_SCHEMAS[cle].safeParse(lu)
    expect(
      verdict.success,
      `« ${cle} » partielle en base se relit invalide (${verdict.error?.issues.map((i) => i.path.join('.')).join(', ')}). ` +
        `Compléter par son défaut dans getAdminConfig, ou l'exempter avec sa raison dans EXEMPTEES.`,
    ).toBe(true)
  })

  it.each(Object.keys(EXEMPTEES))('%s : l\'exemption est encore nécessaire (cliquet)', async (cle) => {
    expect(CLES_OBJET, `« ${cle} » n'est plus une clé à défaut objet : retirer son exemption`).toContain(cle)
    const lu = await lirePartielle(cle)
    expect(
      ADMIN_SCHEMAS[cle].safeParse(lu).success,
      `« ${cle} » se relit valide : retirer son exemption de EXEMPTEES`,
    ).toBe(false)
  })
})
