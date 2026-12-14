// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Aucune réponse de l'admin n'entre dans un cache, partagé ou non : le proxy pose
 * `Cache-Control: private, no-store` sur tout ce qui sort de `/admin` et de `/api/admin`,
 * laissé-passer, refus et redirection compris. Le fichier testé est `src/proxy.ts`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({ auth: null as unknown, lire: vi.fn() }))

vi.mock('next-auth', () => ({
  default: () => ({
    auth: (handler: (req: unknown) => unknown) => (req: object) => {
      const enrichi = new Proxy(req, {
        get(cible, prop) {
          if (prop === 'auth') return etat.auth
          const v = Reflect.get(cible, prop, cible)
          return typeof v === 'function' ? v.bind(cible) : v
        },
      })
      return handler(enrichi)
    },
  }),
}))

vi.mock('@/lib/sessionAdminEtat', () => ({
  lireEtatSessionsAdmin: (...a: unknown[]) => etat.lire(...a),
}))

const { NextRequest } = await import('next/server')
const { default: proxy } = await import('../proxy')

const appel = async (chemin: string, method = 'GET') =>
  (await proxy(new NextRequest(new URL(chemin, 'http://localhost'), { method } as never), {})) as Response

const SANS_CACHE = 'private, no-store'
const ENTETES_CACHE_PARTAGE = ['CDN-Cache-Control', 'Cloudflare-CDN-Cache-Control', 'Netlify-CDN-Cache-Control']

beforeEach(() => {
  etat.auth = null
  etat.lire.mockReset()
  etat.lire.mockResolvedValue({ kind: 'lu', versionSessions: 0, empreinteOperateur: null })
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('réponses de l’admin : jamais mises en cache', () => {
  it('session valide : la page et la route passent, avec l’en-tête', async () => {
    etat.auth = { user: { name: 'Admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
    for (const chemin of ['/admin/perimetre', '/api/admin/config', '/api/admin']) {
      const res = await appel(chemin)
      expect(res.status, chemin).toBe(200)
      expect(res.headers.get('Cache-Control'), chemin).toBe(SANS_CACHE)
      for (const nom of ENTETES_CACHE_PARTAGE) expect(res.headers.get(nom), `${chemin} ${nom}`).toBe('no-store')
    }
  })

  it('sans session : la redirection et le 401 le portent aussi', async () => {
    const page = await appel('/admin/perimetre')
    expect(page.status).toBe(307)
    expect(page.headers.get('Cache-Control')).toBe(SANS_CACHE)
    const api = await appel('/api/admin/config')
    expect(api.status).toBe(401)
    expect(api.headers.get('Cache-Control')).toBe(SANS_CACHE)
    for (const nom of ENTETES_CACHE_PARTAGE) expect(api.headers.get(nom), nom).toBe('no-store')
  })

  it('pages publiques de l’admin (connexion, rotation)', async () => {
    for (const chemin of ['/admin/login', '/admin/change-password']) {
      expect((await appel(chemin)).headers.get('Cache-Control'), chemin).toBe(SANS_CACHE)
    }
  })

  it('bac à sable : la lecture ouverte au passant et le refus d’écriture', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    const lecture = await appel('/api/admin/config')
    expect(lecture.status).toBe(200)
    expect(lecture.headers.get('Cache-Control')).toBe(SANS_CACHE)
    const ecriture = await appel('/api/admin/config', 'POST')
    expect(ecriture.status).toBe(403)
    expect(ecriture.headers.get('Cache-Control')).toBe(SANS_CACHE)
  })
})

describe('hors de l’admin : le proxy ne touche pas au cache', () => {
  it('une page et une route publiques sortent sans Cache-Control posé par le proxy', async () => {
    for (const chemin of ['/territoires', '/api/territoires/synthese', '/acces']) {
      expect((await appel(chemin)).headers.get('Cache-Control'), chemin).toBeNull()
    }
  })
})
