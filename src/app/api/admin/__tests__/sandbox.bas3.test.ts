// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **T3 : la porte n°3, les 7 routes API.**
 *
 * ⛔ **C'est la porte que l'on oublie, et c'est celle qui transforme un oubli en boucle** (D1).
 * `redirectToLoginOn401` (`src/lib/data/admin.ts`, G4) expulse le navigateur vers
 * `/admin/login` sur **tout** 401 reçu par un loader admin. Une seule route de lecture laissée
 * fermée, et le bac à sable renvoie le prospect à un formulaire de mot de passe qu'il n'a pas.
 * Le symptôme n'est pas « il manque des données », c'est « la page part ».
 *
 * ⚠️ Le middleware refuse déjà les écritures anonymes (porte n°1). Ces gardes-ci sont la
 * **défense en profondeur** : elles valent même si quelqu'un « simplifie » le middleware, et
 * ce sont elles qui prouvent qu'AUCUNE écriture n'atteint la base (AC3 : `pool.query` non
 * appelé, pas seulement un statut 403).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: () => unknown) => fn,
}))

import { auth } from '@/auth'
import pool from '@/lib/db'
import { SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'

import { GET as configGET, POST as configPOST } from '../config/route'
import { GET as statInfoGET, POST as statInfoPOST } from '../stat-info/route'
import { GET as choroGET, PUT as choroPUT } from '../choropleth-config/route'
import { POST as resetPOST } from '../reset/route'
import { POST as revalidatePOST } from '../revalidate-catalogue/route'
import { GET as analyticsGET } from '../analytics/route'
import { GET as previewGET } from '../preview-territoire/route'

const mockAuth = vi.mocked(auth)
const mockQuery = vi.mocked(pool.query)

const req = (url: string, method = 'GET', body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

beforeEach(() => {
  mockAuth.mockReset()
  mockQuery.mockReset()
  delete process.env.SANDBOX_ADMIN_ENABLED
  // Anonyme par défaut : c'est le visiteur du bac à sable.
  mockAuth.mockResolvedValue(null as never)
  mockQuery.mockResolvedValue({ rows: [] } as never)
})

// ─── AC2 : les 3 lectures dont les 10 écrans ont besoin ──────────────────────

const LECTURES = [
  ['config', () => configGET()],
  ['stat-info', () => statInfoGET(req('/api/admin/stat-info'))],
  ['choropleth-config', () => choroGET()],
] as const

describe('BAS-3 / AC2 — les 3 lectures s’ouvrent en bac à sable', () => {
  it.each(LECTURES)('GET %s ⇒ 200 avec le flag', async (_nom, appel) => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    const res = await appel()
    expect(res.status).toBe(200)
  })

  it.each(LECTURES)('GET %s ⇒ 401 SANS le flag (AC9)', async (_nom, appel) => {
    const res = await appel()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Non autorisé' })
  })

  it.each(LECTURES)('GET %s ⇒ 200 avec une session, flag ou non (AC6)', async (_nom, appel) => {
    mockAuth.mockResolvedValue({ user: { name: 'admin' } } as never)
    expect((await appel()).status).toBe(200)
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    expect((await appel()).status).toBe(200)
  })

  it('⛔ `GET /api/admin/config` ne publie NI `admin_auth` NI `site_access.hash` (G3)', async () => {
    // La garde existe déjà dans `getAdminConfig()` (whitelist `PUBLIC_CONFIG_KEYS` + deux
    // `delete` explicites, chemin normal ET chemin de repli). Ce test l'ÉNONCE au niveau où
    // BAS-3 la rend publique ; il n'ajoute AUCUN second filtre — une deuxième vérité serait
    // désynchronisable.
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    mockQuery.mockResolvedValue({
      rows: [
        { key: 'admin_auth', value: { hash: '$2a$SECRET', mustChangePassword: false }, updated_at: null },
        { key: 'site_access', value: { enabled: true, hash: '$2a$AUTRE_SECRET', version: 3 }, updated_at: null },
      ],
    } as never)
    const res = await configGET()
    expect(res.status).toBe(200)
    const brut = JSON.stringify(await res.json())
    expect(brut).not.toContain('SECRET')
    expect(brut).not.toContain('admin_auth')
  })
})

// ─── AC3 : les 5 écritures sont refusées, et rien n’atteint la base ──────────

const ECRITURES = [
  ['config POST', () => configPOST(req('/api/admin/config', 'POST', { key: 'seo', data: {} }))],
  ['stat-info POST', () => statInfoPOST(req('/api/admin/stat-info', 'POST', { stat_key: 'x', data: {} }))],
  ['choropleth-config PUT', () => choroPUT(req('/api/admin/choropleth-config', 'PUT', {
    metric: 'obs', ramp: ['#000000', '#ffffff'], fill_opacity: 0.5,
    outline_color_light: null, outline_color_dark: null,
  }))],
  ['reset POST', () => resetPOST(req('/api/admin/reset', 'POST'))],
  ['revalidate-catalogue POST', () => revalidatePOST(req('/api/admin/revalidate-catalogue', 'POST'))],
] as const

describe('BAS-3 / AC3 — les 5 écritures répondent 403 machine, sans toucher la base', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it.each(ECRITURES)('%s ⇒ 403 `sandbox_lecture_seule`', async (_nom, appel) => {
    const res = await appel()
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
  })

  it.each(ECRITURES)('%s ⇒ AUCUNE requête base (l’assertion qui compte)', async (_nom, appel) => {
    // Un 403 rendu APRÈS l'écriture serait un mensonge parfait : le statut dit « refusé »,
    // la base dit le contraire, et personne ne s'en aperçoit avant le prochain visiteur.
    await appel()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it.each(ECRITURES)('%s ⇒ 403 et NON 401 (sinon la page part, G4)', async (_nom, appel) => {
    expect((await appel()).status).not.toBe(401)
  })
})

describe('BAS-3 / AC9 — sans le flag, les 5 écritures répondent 401 comme avant', () => {
  it.each(ECRITURES)('%s ⇒ 401', async (_nom, appel) => {
    const res = await appel()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Non autorisé' })
  })
})

// ─── AC8 : les 2 routes qui restent FERMÉES ─────────────────────────────────

describe('BAS-3 / AC8 (négatif) — `analytics` et `preview-territoire` restent en 401', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it('GET /api/admin/analytics ⇒ 401 : son ÉCRAN est fermé (D5)', async () => {
    // Ouvrir la route « par symétrie » avec les trois autres lectures publierait les chiffres
    // de fréquentation d'un tenant à quiconque connaît l'URL, sans qu'aucun écran ne le
    // montre — donc sans que personne ne s'en aperçoive.
    const res = await analyticsGET(req('/api/admin/analytics'))
    expect(res.status).toBe(401)
  })

  it('GET /api/admin/preview-territoire ⇒ 401 : route MORTE (G9)', async () => {
    // Aucun consommateur dans `src/**`. La laisser fermée ne casse rien ; l'ouvrir n'apporte
    // rien et élargit la surface.
    const res = await previewGET()
    expect(res.status).toBe(401)
  })
})
