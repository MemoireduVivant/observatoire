// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **T2 : la porte n°1, le middleware.**
 *
 * ⚠️ Ce fichier ne prouve QUE la première des trois portes (D1). Les deux autres — la garde de
 * page et la garde de route API — ont leurs propres fichiers. Un middleware ouvert seul produit
 * une panne qui **ressemble à un succès** : l'écran s'affiche, puis `redirectToLoginOn401`
 * (G4) expulse le visiteur vers `/admin/login` au premier chargement de données. Le symptôme
 * n'est pas « il manque des données », c'est « la page part ».
 *
 * ⛔ Le cas le plus cher du fichier est `POST /admin/login` : sans l'exemption
 * `PUBLIC_ADMIN_PATHS` (D7), **plus personne ne se connecte à l'instance de démonstration**,
 * exploitant compris, et le symptôme est un formulaire qui ne répond rien.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({ auth: null as unknown }))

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

// État des sessions admin lu par le proxy : version 0, aucun opérateur. Les sessions de ce fichier
// portent la même version, donc elles valent.
vi.mock('@/lib/sessionAdminEtat', () => ({
  lireEtatSessionsAdmin: async () => ({ kind: 'lu' as const, versionSessions: 0, empreinteOperateur: null }),
}))

const { NextRequest } = await import('next/server')
const { default: middleware } = await import('../proxy')
const { SANDBOX_LECTURE_SEULE } = await import('@/lib/sandboxAdmin')

function requete(chemin: string, method = 'GET') {
  return new NextRequest(new URL(chemin, 'http://localhost'), { method } as never)
}

const appel = async (chemin: string, method = 'GET') =>
  (await middleware(requete(chemin, method), {})) as Response

/** Une réponse « laissée passer » par le middleware : 200 + les headers de requête réécrits. */
function laissePasser(res: Response): boolean {
  return res.status === 200 && res.headers.get('x-middleware-override-headers') !== null
}

/** Les écrans ouverts en bac à sable (G11), navigation par monde de la story backlog-admin-14a. */
const ECRANS_OUVERTS = [
  '/admin',
  '/admin/perimetre',
  '/admin/fiches',
  '/admin/carte',
  '/admin/partage',
  '/admin/textes',
  '/admin/identite',
  '/admin/couleurs',
  '/admin/territoires',
  '/admin/territoires/carte-accueil',
  '/admin/territoires/graphiques',
  '/admin/territoires/boutons-et-filtres',
  '/admin/especes',
  '/admin/especes/fiche',
  '/admin/especes/graphiques',
  '/admin/fonctions-en-test',
]

beforeEach(() => {
  etat.auth = null
  delete process.env.SANDBOX_ADMIN_ENABLED
})

// ─── AC9 : sans le flag, RIEN ne change ──────────────────────────────────────

describe('BAS-3 / AC9 — sans `SANDBOX_ADMIN_ENABLED`, le comportement est celui d’aujourd’hui', () => {
  it.each(ECRANS_OUVERTS)('%s ⇒ redirection vers /admin/login', async (chemin) => {
    const res = await appel(chemin)
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('/admin/login')
  })

  it.each([
    ['/api/admin/config', 'GET'],
    ['/api/admin/config', 'POST'],
    ['/api/admin/reset', 'POST'],
    ['/api/admin/choropleth-config', 'PUT'],
  ])('%s %s ⇒ 401', async (chemin, method) => {
    const res = await appel(chemin, method)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Non autorisé' })
  })

  it.each(['oui', '0', 'false', '', 'TRUE'])(
    'SANDBOX_ADMIN_ENABLED=%o n’ouvre rien (aucune coercition truthy)',
    async (v) => {
      process.env.SANDBOX_ADMIN_ENABLED = v
      expect((await appel('/admin/identite')).status).toBe(307)
    }
  )
})

// ─── AC14 : `/api/admin` exact, sans slash (D12) ─────────────────────────────

describe('BAS-3 / AC14 — `/api/admin` exact répond 401, pas une redirection HTML', () => {
  it('GET /api/admin sans session et sans flag ⇒ 401', async () => {
    // Dette consignée par BAS-0 : `isAdminRoute` teste `startsWith('/api/admin')` quand
    // `isApiRoute` testait `startsWith('/api/admin/')` — le chemin exact tombait donc sur la
    // redirection destinée aux PAGES. Inoffensif tant qu'aucune politique par méthode ne
    // portait sur ce préfixe ; incohérent dès que BAS-3 en écrit une.
    const res = await appel('/api/admin')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Non autorisé' })
  })

  it('POST /api/admin exact, en bac à sable ⇒ 403 machine (et non une redirection)', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    const res = await appel('/api/admin', 'POST')
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
  })
})

// ─── AC1 : les 10 écrans s’ouvrent ───────────────────────────────────────────

describe('BAS-3 / AC1 — avec le flag et sans session, les lectures passent', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it.each(ECRANS_OUVERTS)('GET %s ⇒ laissé passer, aucune redirection', async (chemin) => {
    const res = await appel(chemin)
    expect(res.headers.get('location'), `${chemin} redirige encore`).toBeNull()
    expect(laissePasser(res), `${chemin} n’est pas laissé passer`).toBe(true)
  })

  it.each(['/api/admin/config', '/api/admin/stat-info', '/api/admin/choropleth-config'])(
    'GET %s ⇒ laissé passer (la porte n°3 décide seule ensuite)',
    async (chemin) => {
      expect(laissePasser(await appel(chemin))).toBe(true)
    }
  )

  it('HEAD passe aussi (c’est une lecture)', async () => {
    expect(laissePasser(await appel('/admin/identite', 'HEAD'))).toBe(true)
  })
})

// ─── AC3 / AC4 : les écritures sont refusées ─────────────────────────────────

describe('BAS-3 / AC3 — toute écriture sous `/api/admin/*` ⇒ 403 machine', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it.each([
    ['/api/admin/config', 'POST'],
    ['/api/admin/stat-info', 'POST'],
    ['/api/admin/choropleth-config', 'PUT'],
    ['/api/admin/reset', 'POST'],
    ['/api/admin/revalidate-catalogue', 'POST'],
    ['/api/admin/config', 'PATCH'],
    ['/api/admin/config', 'DELETE'],
    ['/api/admin/config', 'OPTIONS'],
  ])('%s %s ⇒ 403 `sandbox_lecture_seule`', async (chemin, method) => {
    const res = await appel(chemin, method)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
  })
})

describe('BAS-3 / AC4 — un POST vers une PAGE (Server Action) est refusé, sauf les 2 publiques', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it.each(['/admin', '/admin/identite', '/admin/securite', '/admin/textes'])(
    'POST %s ⇒ 403 (une Server Action est un POST vers l’URL de la page, D6)',
    async (chemin) => {
      const res = await appel(chemin, 'POST')
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
    }
  )

  it.each(['/admin/login', '/admin/change-password'])(
    '⛔ POST %s reste OUVERT : sans cette exemption, plus personne ne se connecte (D7)',
    async (chemin) => {
      // Le formulaire de connexion est lui-même une Server Action. Un refus écrit « toute
      // méthode non-GET sous /admin » verrouille DÉFINITIVEMENT la connexion administrateur
      // de l'instance de démonstration, exploitant compris, et le symptôme est un formulaire
      // qui ne répond rien.
      expect(laissePasser(await appel(chemin, 'POST'))).toBe(true)
    }
  )
})

// ─── AC6 : l’exploitant garde ses pleins pouvoirs ────────────────────────────

describe('BAS-3 / AC6 — une session valide n’est JAMAIS gênée par le bac à sable', () => {
  beforeEach(() => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    etat.auth = { user: { name: 'admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
  })

  it.each([
    ['/api/admin/config', 'POST'],
    ['/api/admin/reset', 'POST'],
    ['/admin/securite', 'POST'],
    ['/admin/securite', 'GET'],
  ])('%s %s ⇒ laissé passer', async (chemin, method) => {
    // ⛔ C'est l'AC qui interdit d'écrire le refus AVANT `auth()` : l'exploitant doit pouvoir
    // continuer à configurer sa propre vitrine sur l'instance de démonstration (D3).
    // Avec une session, le proxy rend une promesse : il valide le jeton contre la base.
    expect(laissePasser(await appel(chemin, method))).toBe(true)
  })
})
