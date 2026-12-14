// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-06-enregistrement-atomique`, AC13 : reprise des AC1 et AC2 de
 * `backlog-admin-messages-erreur-cause` sur `PUT /api/admin/choropleth-config`, route gardée sans
 * appelant par la story 05 (elle part avec sa table).
 *
 * ⚠️ Aucune de ces branches n'est couvrable en E2E (serveur Playwright sans base) : la preuve est ici.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('@/auth', () => ({ auth: vi.fn(async () => ({ user: { name: 'admin' } })) }))

const corpsValide = {
  metric: 'obs',
  ramp: ['#ffffff', '#000000'],
  fill_opacity: 0.7,
  outline_color_light: null,
  outline_color_dark: null,
}

const put = () =>
  new Request('http://localhost/api/admin/choropleth-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify(corpsValide),
  })

/** Recharge la route avec un `DB_SCHEMA` donné (lu à l'import de `dbSchema`). */
async function routeAvecSchema(schema: string | undefined, rejet: unknown) {
  vi.resetModules()
  if (schema === undefined) delete process.env.DB_SCHEMA
  else process.env.DB_SCHEMA = schema
  const pool = (await import('@/lib/db')).default
  vi.mocked(pool.query).mockRejectedValue(rejet)
  return (await import('../choropleth-config/route')).PUT
}

const SCHEMA_INITIAL = process.env.DB_SCHEMA
beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => {
  if (SCHEMA_INITIAL === undefined) delete process.env.DB_SCHEMA
  else process.env.DB_SCHEMA = SCHEMA_INITIAL
  vi.restoreAllMocks()
})

const tableAbsente = Object.assign(new Error('relation "web.choropleth_config" does not exist'), { code: '42P01' })

describe('PUT /api/admin/choropleth-config — la table absente se nomme', () => {
  it('42P01 ⇒ 500 inchangé, message qui nomme la table et le script', async () => {
    const PUT = await routeAvecSchema('web', tableAbsente)
    const res = await PUT(put())
    expect(res.status).toBe(500)
    const { error } = await res.json()
    expect(error).toMatch(/choropleth_config/)
    expect(error).toMatch(/scripts\/create_web_choropleth_config\.sql/)
    expect(error).toMatch(/schéma web/)
  })

  it('le schéma vient de DB_SCHEMA : sur une instance `mdv`, la phrase dit `mdv`, jamais `web`', async () => {
    const PUT = await routeAvecSchema('mdv', tableAbsente)
    const { error } = await (await PUT(put())).json()
    expect(error).toMatch(/schéma mdv/)
    expect(error).not.toMatch(/schéma web/)
  })

  it('jamais le texte brut de l’exception PostgreSQL', async () => {
    const PUT = await routeAvecSchema('web', tableAbsente)
    const texte = await (await PUT(put())).text()
    expect(texte).not.toMatch(/relation ".*" does not exist/)
  })

  it('tout autre code d’erreur garde le message générique (AC2 négatif)', async () => {
    for (const rejet of [Object.assign(new Error('duplicate'), { code: '23505' }), new Error('nue')]) {
      const PUT = await routeAvecSchema('web', rejet)
      const res = await PUT(put())
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: 'Erreur de sauvegarde' })
    }
  })
})
