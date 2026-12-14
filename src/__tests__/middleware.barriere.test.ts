// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Barrière d'accès des pages, prise dans le proxy avant tout rendu. La mise en page racine prend
 * le même verdict, mais un rendu partiel demandé par le client ne l'exécute pas : seule une porte
 * placée avant le rendu tient. Le fichier testé est `src/proxy.ts`.
 * INV-011 (énoncé canonique: docs/invariants/README.md) — ancre-test.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({ auth: null as unknown, verdict: vi.fn(), lireSessions: vi.fn() }))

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

vi.mock('@/lib/siteAccess', () => ({ verdictAcces: (...a: unknown[]) => etat.verdict(...a) }))
vi.mock('@/lib/sessionAdminEtat', () => ({ lireEtatSessionsAdmin: (...a: unknown[]) => etat.lireSessions(...a) }))

const { NextRequest } = await import('next/server')
const { default: proxy } = await import('../proxy')
const { SANDBOX_LECTURE_SEULE } = await import('@/lib/sandboxAdmin')

const appel = async (chemin: string, init: { method?: string; headers?: Record<string, string> } = {}) =>
  (await proxy(new NextRequest(new URL(chemin, 'http://localhost'), init as never), {})) as Response

const laissePasser = (res: Response) => res.status === 200 && res.headers.get('x-middleware-next') === '1'
/** Cible d'une redirection vers le formulaire d'accès : son paramètre `from`, ou `null`. */
const renvoiVersAcces = (res: Response): string | null => {
  if (res.status !== 307) return null
  const cible = new URL(res.headers.get('location') as string)
  return cible.pathname === '/acces' ? cible.searchParams.get('from') : null
}

const REFUS = { kind: 'refuse', code: 'site_access_required' }
const ACCORD = { kind: 'autorise', cachePrive: true }

beforeEach(() => {
  etat.auth = null
  etat.verdict.mockReset()
  etat.verdict.mockResolvedValue(ACCORD)
  etat.lireSessions.mockReset()
  etat.lireSessions.mockResolvedValue({ kind: 'lu', versionSessions: 0, empreinteOperateur: null })
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('pages du site : le verdict tombe dans le proxy', () => {
  it.each(['/', '/territoires', '/territoire/com/80021/', '/espece/60630/', '/taxon/famille/1234', '/especes', '/z/ma-zone'])(
    '%s sans credential : renvoi vers /acces, avec le chemin de retour',
    async (chemin) => {
      etat.verdict.mockResolvedValue(REFUS)
      expect(renvoiVersAcces(await appel(chemin))).toBe(chemin)
    },
  )

  it('verdict accordé : la page passe', async () => {
    expect(laissePasser(await appel('/territoires'))).toBe(true)
    expect(etat.verdict).toHaveBeenCalledTimes(1)
  })

  it('le verdict est celui d’une page gardée, pris sur les en-têtes de la requête', async () => {
    await appel('/territoires', { headers: { cookie: 'obs_access=v2.x' } })
    const [arg] = etat.verdict.mock.calls[0] as [{ classe: string; surface: string; entetes: Headers }]
    expect(arg.classe).toBe('gated')
    expect(arg.surface).toBe('page')
    expect(arg.entetes.get('cookie')).toBe('obs_access=v2.x')
  })

  it('une action serveur (POST vers l’adresse d’une page) reçoit le même refus', async () => {
    etat.verdict.mockResolvedValue(REFUS)
    expect(renvoiVersAcces(await appel('/territoires', { method: 'POST' }))).toBe('/territoires')
  })

  it('un chemin dont le dernier segment porte un point, sans être un fichier connu, reste gardé', async () => {
    etat.verdict.mockResolvedValue(REFUS)
    expect(renvoiVersAcces(await appel('/territoire/zonage/FR.123'))).toBe('/territoire/zonage/FR.123')
  })
})

describe('ce que le proxy ne garde pas lui-même', () => {
  it.each([
    ['/acces', 'le formulaire d’accès, sinon il se renverrait vers lui-même'],
    ['/acces/', 'le même, avec sa barre finale'],
    ['/embed/com/80021/especes', 'la vue intégrée rend « Contenu réservé » elle-même'],
    ['/api/territoires/synthese', 'les routes de données ont leur propre verdict, avant leur handler'],
    ['/logo.png', 'un fichier de public/, servi sans handler'],
    ['/assets/fonts/sora.woff2', 'idem'],
    ['/robots.txt', 'idem'],
  ])('%s : aucun verdict demandé (%s)', async (chemin) => {
    etat.verdict.mockResolvedValue(REFUS)
    expect(laissePasser(await appel(chemin))).toBe(true)
    expect(etat.verdict).not.toHaveBeenCalled()
  })
})

describe('admin : la barrière ne concerne que le passant du bac à sable', () => {
  it('hors bac à sable, aucun verdict de barrière sur l’admin', async () => {
    etat.verdict.mockResolvedValue(REFUS)
    expect((await appel('/admin/perimetre')).headers.get('location')).toContain('/admin/login')
    etat.auth = { user: { name: 'Admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
    expect(etat.verdict).not.toHaveBeenCalled()
  })

  it('bac à sable, passant sans credential : la page de l’admin renvoie vers /acces', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    etat.verdict.mockResolvedValue(REFUS)
    expect(renvoiVersAcces(await appel('/admin/perimetre'))).toBe('/admin/perimetre')
    expect(renvoiVersAcces(await appel('/admin'))).toBe('/admin')
  })

  it('bac à sable, passant autorisé par la barrière : la page de l’admin passe', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
    expect(etat.verdict).toHaveBeenCalledTimes(1)
  })

  it('bac à sable : la connexion reste ouverte à l’exploitant, sans verdict', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    etat.verdict.mockResolvedValue(REFUS)
    expect(laissePasser(await appel('/admin/login'))).toBe(true)
    expect(laissePasser(await appel('/admin/login', { method: 'POST' }))).toBe(true)
    expect(etat.verdict).not.toHaveBeenCalled()
  })

  it('bac à sable : l’exploitant connecté passe sans verdict de barrière', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    etat.verdict.mockResolvedValue(REFUS)
    etat.auth = { user: { name: 'Admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
    expect(etat.verdict).not.toHaveBeenCalled()
  })

  it('bac à sable : les routes de l’admin gardent leur propre verdict, l’écriture son refus', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    etat.verdict.mockResolvedValue(REFUS)
    expect(laissePasser(await appel('/api/admin/config'))).toBe(true)
    const ecriture = await appel('/admin/perimetre', { method: 'POST' })
    expect(ecriture.status).toBe(403)
    expect(await ecriture.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
    expect(etat.verdict).not.toHaveBeenCalled()
  })
})

describe('pages derrière la barrière : jamais dans un cache partagé', () => {
  const CACHES_PARTAGES = ['cdn-cache-control', 'cloudflare-cdn-cache-control', 'netlify-cdn-cache-control']

  it('page accordée par le cookie : les trois en-têtes à no-store, réponse qui varie sur le cookie', async () => {
    const res = await appel('/territoires', { headers: { cookie: 'obs_access=v2.x' } })
    expect(laissePasser(res)).toBe(true)
    for (const nom of CACHES_PARTAGES) expect(res.headers.get(nom)).toBe('no-store')
    expect(res.headers.get('vary')).toMatch(/Cookie/)
    expect(res.headers.get('vary')).toMatch(/Authorization/)
  })

  it('renvoi vers /acces : ni navigateur ni cache partagé ne le gardent', async () => {
    etat.verdict.mockResolvedValue(REFUS)
    const res = await appel('/territoires')
    expect(res.headers.get('cache-control')).toBe('no-store')
    for (const nom of CACHES_PARTAGES) expect(res.headers.get(nom)).toBe('no-store')
  })

  it('barrière désactivée : la page passe telle quelle, aucun en-tête ajouté', async () => {
    etat.verdict.mockResolvedValue({ kind: 'autorise', cachePrive: false })
    const res = await appel('/territoires')
    expect(laissePasser(res)).toBe(true)
    for (const nom of CACHES_PARTAGES) expect(res.headers.get(nom)).toBeNull()
    expect(res.headers.get('vary')).toBeNull()
  })
})
