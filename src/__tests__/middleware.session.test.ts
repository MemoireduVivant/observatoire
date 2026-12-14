// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Première porte de l'admin, le proxy : une session ne passe que si elle vaut encore contre
 * l'état lu en base. Session révoquée, sans `user`, ou base illisible : même traitement qu'une
 * absence de session. Le fichier testé est `src/proxy.ts`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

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
const { SANDBOX_LECTURE_SEULE } = await import('@/lib/sandboxAdmin')

const lu = (versionSessions: number, empreinteOperateur: string | null = null) => ({
  kind: 'lu' as const,
  versionSessions,
  empreinteOperateur,
})
const admin = (versionSessions?: number) => ({ user: { name: 'Admin', versionSessions, connecteA: Math.floor(Date.now() / 1000) } })
const operateur = (empreinteOperateur: string) => ({ user: { isOperator: true, empreinteOperateur, connecteA: Math.floor(Date.now() / 1000) } })

const appel = async (chemin: string, method = 'GET') =>
  (await proxy(new NextRequest(new URL(chemin, 'http://localhost'), { method } as never), {})) as Response

const laissePasser = (res: Response) =>
  res.status === 200 && res.headers.get('x-middleware-override-headers') !== null
const renvoieALaConnexion = (res: Response) =>
  res.status === 307 && new URL(res.headers.get('location') as string).pathname === '/admin/login'

beforeEach(() => {
  etat.auth = null
  etat.lire.mockReset()
  etat.lire.mockResolvedValue(lu(0))
  delete process.env.SANDBOX_ADMIN_ENABLED
})
afterEach(() => vi.useRealTimers())

describe('session qui vaut encore', () => {
  it('admin à la version de la base : la page et la route passent', async () => {
    etat.auth = admin(3)
    etat.lire.mockResolvedValue(lu(3))
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
    expect(laissePasser(await appel('/api/admin/config'))).toBe(true)
  })

  it('opérateur à l’empreinte du haché courant : passe, quelle que soit la version', async () => {
    etat.auth = operateur('abc')
    etat.lire.mockResolvedValue(lu(9, 'abc'))
    expect(laissePasser(await appel('/admin'))).toBe(true)
  })
})

describe('session révoquée', () => {
  it('jeton émis avant un changement de mot de passe : page renvoyée à la connexion, route en 401', async () => {
    etat.auth = admin(2)
    etat.lire.mockResolvedValue(lu(3))
    expect(renvoieALaConnexion(await appel('/admin/perimetre'))).toBe(true)
    const api = await appel('/api/admin/config')
    expect(api.status).toBe(401)
    expect(await api.json()).toEqual({ error: 'Non autorisé' })
  })

  it('jeton sans version : refusé', async () => {
    etat.auth = admin()
    expect(renvoieALaConnexion(await appel('/admin'))).toBe(true)
  })

  it('jeton opérateur après un changement du haché : refusé', async () => {
    etat.auth = operateur('abc')
    etat.lire.mockResolvedValue(lu(0, 'def'))
    expect(renvoieALaConnexion(await appel('/admin'))).toBe(true)
    expect((await appel('/api/admin/config')).status).toBe(401)
  })

  it('objet de session sans user : refusé, sans lire la base', async () => {
    etat.auth = { expires: '2099-01-01' }
    expect(renvoieALaConnexion(await appel('/admin/perimetre'))).toBe(true)
    expect((await appel('/api/admin/config')).status).toBe(401)
    expect(etat.lire).not.toHaveBeenCalled()
  })
})

describe('base illisible ou muette', () => {
  it('état illisible : refus', async () => {
    etat.auth = admin(0)
    etat.lire.mockResolvedValue({ kind: 'illisible' })
    expect(renvoieALaConnexion(await appel('/admin'))).toBe(true)
    expect((await appel('/api/admin/config')).status).toBe(401)
  })

  it('lecteur qui lève : refus', async () => {
    etat.auth = admin(0)
    etat.lire.mockRejectedValue(new Error('connexion perdue'))
    expect((await appel('/api/admin/config')).status).toBe(401)
  })

  it('lecteur muet au-delà d’une seconde : refus, sans attendre davantage', async () => {
    vi.useFakeTimers()
    etat.auth = admin(0)
    etat.lire.mockReturnValue(new Promise(() => {}))
    const enCours = appel('/api/admin/config')
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await enCours).status).toBe(401)
  })
})

describe('ce qui ne lit pas la base', () => {
  it('visiteur sans session : refus direct', async () => {
    expect(renvoieALaConnexion(await appel('/admin/perimetre'))).toBe(true)
    expect(etat.lire).not.toHaveBeenCalled()
  })

  it('pages publiques de l’admin : passent pour toute méthode, session ou non', async () => {
    etat.auth = admin(2)
    etat.lire.mockResolvedValue(lu(3))
    expect(laissePasser(await appel('/admin/login', 'POST'))).toBe(true)
    expect(laissePasser(await appel('/admin/change-password'))).toBe(true)
    expect(etat.lire).not.toHaveBeenCalled()
  })

  it('chemin hors admin : jamais de lecture, même avec une session', async () => {
    etat.auth = admin(0)
    expect(laissePasser(await appel('/territoires'))).toBe(true)
    expect(etat.lire).not.toHaveBeenCalled()
  })
})

describe('bac à sable', () => {
  it('session révoquée : traitée comme un passant, lecture ouverte et écriture refusée', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    etat.auth = admin(2)
    etat.lire.mockResolvedValue(lu(3))
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
    const ecriture = await appel('/api/admin/config', 'POST')
    expect(ecriture.status).toBe(403)
    expect(await ecriture.json()).toEqual({ error: SANDBOX_LECTURE_SEULE })
  })

  it('session valide : l’exploitant connecté écrit', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    etat.auth = admin(3)
    etat.lire.mockResolvedValue(lu(3))
    expect(laissePasser(await appel('/api/admin/config', 'POST'))).toBe(true)
  })
})

describe('heure de connexion', () => {
  it('session ouverte il y a plus de douze heures, même active : refusée comme révoquée', async () => {
    etat.auth = { user: { name: 'Admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) - 12 * 3600 - 5 } }
    expect(renvoieALaConnexion(await appel('/admin/perimetre'))).toBe(true)
    expect((await appel('/api/admin/config')).status).toBe(401)
  })
})

describe('mot de passe à changer', () => {
  const aChanger = { ...lu(0), rotationExigee: true }

  it('admin : les pages renvoient vers le changement, les routes refusent en 403', async () => {
    etat.auth = admin(0)
    etat.lire.mockResolvedValue(aChanger)
    const page = await appel('/admin/perimetre')
    expect(page.status).toBe(307)
    expect(new URL(page.headers.get('location') as string).pathname).toBe('/admin/change-password')
    const api = await appel('/api/admin/config', 'POST')
    expect(api.status).toBe(403)
    expect(await api.json()).toEqual({ error: 'Mot de passe à changer' })
  })

  it('une action serveur (POST vers une page) est renvoyée elle aussi', async () => {
    etat.auth = admin(0)
    etat.lire.mockResolvedValue(aChanger)
    const action = await appel('/admin/securite', 'POST')
    expect(action.status).toBe(307)
    expect(new URL(action.headers.get('location') as string).pathname).toBe('/admin/change-password')
  })

  it('la page de changement reste ouverte', async () => {
    etat.auth = admin(0)
    etat.lire.mockResolvedValue(aChanger)
    expect(laissePasser(await appel('/admin/change-password'))).toBe(true)
    expect(laissePasser(await appel('/admin/change-password', 'POST'))).toBe(true)
  })

  it('l’opérateur n’y est pas soumis', async () => {
    etat.auth = operateur('abc')
    etat.lire.mockResolvedValue({ ...lu(0, 'abc'), rotationExigee: true })
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
    expect(laissePasser(await appel('/api/admin/config'))).toBe(true)
  })

  it('aucune rotation demandée : rien ne change', async () => {
    etat.auth = admin(0)
    etat.lire.mockResolvedValue({ ...lu(0), rotationExigee: false })
    expect(laissePasser(await appel('/admin/perimetre'))).toBe(true)
  })
})
