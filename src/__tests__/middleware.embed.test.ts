// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-embed-sites-autorises`, T3 (AC7, AC10) : le middleware pose
 * `Content-Security-Policy: frame-ancestors …` sur `/embed/*`, et nulle part ailleurs.
 *
 * Le lecteur `@/lib/embed/embedConfig` est mocké : la preuve de la branche configurée est
 * unitaire (méta-patron 9 de `docs/admin-config/README.md`), Playwright tournant sans base.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({
  auth: null as unknown,
  imports: 0,
  lire: (() => Promise.resolve({ frame_ancestors: [] as string[] })) as () => Promise<{
    frame_ancestors: readonly string[]
  }>,
}))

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

vi.mock('@/lib/embed/embedConfig', () => {
  etat.imports++
  return { getEmbedConfig: vi.fn(() => etat.lire()) }
})

const { NextRequest } = await import('next/server')

function requete(url: string) {
  return new NextRequest(new URL(url, 'http://localhost'))
}

function headersTransmis(res: Response): Headers {
  const out = new Headers()
  const noms = res.headers.get('x-middleware-override-headers')
  if (!noms) return out
  for (const nom of noms.split(',').map((n) => n.trim())) {
    const v = res.headers.get(`x-middleware-request-${nom}`)
    if (v !== null) out.set(nom, v)
  }
  return out
}

async function charger() {
  return (await import('../proxy')).default as (req: unknown, ev?: unknown) => Response | Promise<Response>
}

beforeEach(() => {
  etat.auth = null
  etat.lire = () => Promise.resolve({ frame_ancestors: [] })
  delete process.env.SANDBOX_ADMIN_ENABLED
})

afterEach(() => {
  vi.useRealTimers()
})

describe('config du middleware (AC7)', () => {
  it('runtime Node sans clé `runtime` (le proxy y tourne toujours, la clé fait échouer la construction)', async () => {
    const { config } = await import('../proxy')
    expect(Object.keys(config)).toEqual(['matcher'])
    expect(config.matcher).toHaveLength(1)
  })

  it('le filtre n’écarte que les vrais fichiers statiques, sur une frontière de segment', async () => {
    // Un chemin écarté ne traverse pas le proxy : ni barrière, ni effacement de l'en-tête d'aperçu.
    // `/_next/staticX` ou `/favicon.icoX` ne correspondent à aucun fichier et se rendent comme des pages.
    const { config } = await import('../proxy')
    const filtre = new RegExp(`^${config.matcher[0]}$`)
    for (const chemin of ['/_next/static/chunks/a.js', '/_next/image', '/_next/image/', '/favicon.ico']) {
      expect(filtre.test(chemin), `${chemin} devrait être écarté`).toBe(false)
    }
    for (const chemin of ['/', '/territoires/', '/admin', '/api/health', '/_next/staticX', '/_next/static', '/_next/imageX', '/favicon.icoX', '/favicon-ico']) {
      expect(filtre.test(chemin), `${chemin} devrait traverser le proxy`).toBe(true)
    }
  })
})

describe('hors /embed : aucune CSP, aucun import du lecteur (AC7)', () => {
  it.each(['/', '/territoire/com/80021/', '/embedded', '/api/territoires/synthese', '/admin/login'])(
    '%s',
    async (chemin) => {
      vi.resetModules()
      etat.imports = 0
      const middleware = await charger()
      const res = await middleware(requete(chemin), {})
      expect(res.headers.get('Content-Security-Policy')).toBeNull()
      expect(etat.imports, 'le lecteur pg ne doit être importé que sur /embed').toBe(0)
    }
  )

  it('/admin/... (branche NextAuth) : aucune CSP', async () => {
    vi.resetModules()
    etat.imports = 0
    etat.auth = { user: { name: 'admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
    const middleware = await charger()
    const res = await middleware(requete('/admin/territoires/boutons-et-filtres'), {})
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Security-Policy')).toBeNull()
    expect(etat.imports).toBe(0)
  })
})

describe('/embed : CSP sérialisée depuis embed_config (AC7, AC4)', () => {
  it.each(['/embed/com/80021/phenologie/', '/embed/com/80021/phenologie', '/embed'])(
    '%s porte la liste',
    async (chemin) => {
      etat.lire = () => Promise.resolve({ frame_ancestors: ['https://www.gon.fr', 'https://a.fr'] })
      const middleware = await charger()
      const res = await middleware(requete(chemin), {})
      expect(res.headers.get('Content-Security-Policy')).toBe(
        "frame-ancestors 'self' https://www.gon.fr https://a.fr"
      )
    }
  )

  it("liste vide : frame-ancestors 'self'", async () => {
    const middleware = await charger()
    const res = await middleware(requete('/embed/com/80021/phenologie/'), {})
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'self'")
  })

  it("une entrée injectée en base ne passe jamais dans l'en-tête", async () => {
    etat.lire = () =>
      Promise.resolve({ frame_ancestors: ['https://a.fr; script-src *', 'https://ok.fr'] })
    const middleware = await charger()
    const res = await middleware(requete('/embed/com/80021/phenologie/'), {})
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'self' https://ok.fr")
  })

  it("lecteur en erreur : 'self' (D6)", async () => {
    etat.lire = () => Promise.reject(new Error('down'))
    const middleware = await charger()
    const res = await middleware(requete('/embed/com/80021/phenologie/'), {})
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'self'")
  })

  it("lecteur au-delà de 1 s : 'self', sans attendre la base (D6)", async () => {
    vi.useFakeTimers()
    etat.lire = () => new Promise(() => {}) // ne répond jamais
    const middleware = await charger()
    const p = Promise.resolve(middleware(requete('/embed/com/80021/phenologie/'), {}))
    await vi.advanceTimersByTimeAsync(999)
    let fini = false
    void p.then(() => (fini = true))
    await Promise.resolve()
    expect(fini).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const res = await p
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'self'")
  })

  it('non-régression BAS-0 : x-pathname posé, x-preview-config forgé effacé', async () => {
    const middleware = await charger()
    const req = new NextRequest(new URL('/embed/com/80021/phenologie/', 'http://localhost'), {
      headers: { 'x-preview-config': 'Zm9yZ2U=' },
    })
    const res = await middleware(req, {})
    const vue = headersTransmis(res)
    expect(vue.get('x-pathname')).toBe('/embed/com/80021/phenologie/')
    expect(vue.get('x-preview-config')).toBeNull()
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'self'")
  })

  it("AC10 : le middleware ne lit pas `features` (chart_embed), seulement embed_config", async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const source = fs.readFileSync(path.join(__dirname, '..', 'proxy.ts'), 'utf8')
    expect(source).not.toMatch(/chart_embed|getAdminConfig|features/)
  })
})
