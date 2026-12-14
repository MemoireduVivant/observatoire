// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  loadAdminConfig,
  loadStatInfo,
  saveStatInfo,
  loadStyleCartePublie,
  resetAdminConfig,
  redirectToLoginOn401,
} from '../admin'

const ok = (json: unknown) => ({ ok: true, json: () => Promise.resolve(json) } as unknown as Response)
const fail = (status: number) => ({ ok: false, status, text: () => Promise.resolve('') } as unknown as Response)

describe('admin loaders', () => {
  let assignSpy: ReturnType<typeof vi.fn>
  let originalLocation: Location

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    // Mock window.location complet — jsdom rend Location non-redéfinissable au
    // niveau de `assign` mais le descripteur de `window.location` lui-même est
    // configurable. On remplace l'objet entier par un stub.
    originalLocation = window.location
    assignSpy = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: {
        pathname: '/admin/securite',
        search: '',
        href: 'http://localhost/admin/securite',
        assign: assignSpy,
      },
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    })
  })

  it('loadAdminConfig retourne { config, updatedAt } sur 200', async () => {
    const payload = { config: { theme: {} }, updatedAt: { theme: '2026-04-30' } }
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(ok(payload))
    await expect(loadAdminConfig()).resolves.toEqual(payload)
    const [url] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toBe('/api/admin/config/')
  })

  it('loadStatInfo throw sur 401 ET déclenche un redirect login (cohérence avec autres loaders admin — review patch P2)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(401))
    await expect(loadStatInfo()).rejects.toThrow(/Session admin expirée/)
    expect(assignSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/login\?callbackUrl=/))
  })

  it('loadStatInfo retourne {} silencieusement si 500 (verrou contrat fall-back tous !ok)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(500))
    await expect(loadStatInfo()).resolves.toEqual({})
  })

  it('loadStatInfo retourne {} silencieusement si 503 (admin perd ses overrides sans warning)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(503))
    await expect(loadStatInfo()).resolves.toEqual({})
  })

  it('loadStatInfo retourne {} silencieusement si 502 (proxy infra Bad Gateway)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(502))
    await expect(loadStatInfo()).resolves.toEqual({})
  })

  // ─── Story backlog-loaders-hardening AC1 — try/catch silent fallback ──────

  it('AC1 loaders-hardening — loadStatInfo retourne {} sur fetch reject TypeError (network error)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(loadStatInfo()).resolves.toEqual({})
  })

  it('AC1 loaders-hardening — loadStatInfo ré-émet AbortError sans wrap', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(abortErr)
    await expect(loadStatInfo()).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('AC1 loaders-hardening — loadStatInfo retourne {} sur res.json() SyntaxError (body HTML upstream)', async () => {
    const brokenRes = {
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON at position 0')),
    } as unknown as Response
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(brokenRes)
    await expect(loadStatInfo()).resolves.toEqual({})
  })

  it('saveStatInfo POST avec headers CSRF X-Requested-With', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({}))
    await saveStatInfo('test_stat', { abscisse: 'X', ordonnee: 'Y' })
    expect(mockFetch).toHaveBeenCalledWith('/api/admin/stat-info/', expect.objectContaining({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ world: 'territoire', stat_key: 'test_stat', data: { abscisse: 'X', ordonnee: 'Y' } }),
    }))
  })

  it('saveStatInfo throw sur !ok', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(500))
    await expect(saveStatInfo('x', {})).rejects.toThrow(/Erreur 500/)
  })

  it('loadStyleCartePublie lit la route PUBLIQUE, sans `?preview=` (rideau R4), et rend le style', async () => {
    const style = { obs: { ramp: ['#000000', '#ffffff'] } }
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({ allowed_ranks: [], choropleth_style: style }))
    await expect(loadStyleCartePublie()).resolves.toEqual(style)
    expect(mockFetch.mock.calls[0][0]).toBe('/api/choropleth-ui/')
    // La route est en cache public : l'écran admin relit la base, jamais une copie du navigateur.
    expect(mockFetch.mock.calls[0][1]).toMatchObject({ cache: 'no-store' })
  })

  it('loadStyleCartePublie throw quand la route dit le style ILLISIBLE (défauts, pas le tenant)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      ok({ choropleth_style: { obs: {} }, choropleth_style_illisible: true }),
    )
    await expect(loadStyleCartePublie()).rejects.toThrow(/illisible/)
  })

  it('loadStyleCartePublie throw sur !ok (l’écran affiche les défauts et bloque l’enregistrement)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(500))
    await expect(loadStyleCartePublie()).rejects.toThrow(/500/)
  })

  it('resetAdminConfig POST sans body avec X-Requested-With', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({ ok: true }))
    await resetAdminConfig()
    expect(mockFetch).toHaveBeenCalledWith('/api/admin/reset/', {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
  })

  // ─── R6 AC7 — propagation AbortSignal ──────────────────────────────────────

  it('loadAdminConfig propage `signal` à fetch (race condition unmount admin)', async () => {
    const payload = { config: { theme: {} }, updatedAt: {} }
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(ok(payload))
    const controller = new AbortController()
    await loadAdminConfig(controller.signal)
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/config/', { signal: controller.signal })
  })

  it('loadAdminConfig rejette avec AbortError quand le signal est déjà aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    ;(global.fetch as ReturnType<typeof vi.fn>).mockImplementationOnce(
      (_url: string, opts?: { signal?: AbortSignal }) => {
        if (opts?.signal?.aborted) {
          return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        }
        return Promise.resolve(ok(null))
      }
    )
    await expect(loadAdminConfig(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('loadStatInfo propage `signal` à fetch', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(ok({}))
    const controller = new AbortController()
    await loadStatInfo('territoire', controller.signal)
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/stat-info/?world=territoire', { signal: controller.signal })
  })

  it('loadStatInfo world=fiche cible le slice fiche (story 19-17)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(ok({}))
    await loadStatInfo('fiche')
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/stat-info/?world=fiche', undefined)
  })

  it('saveStatInfo world=fiche envoie world dans le payload (story 19-17)', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({}))
    await saveStatInfo('fiche.kpi', { methode: 'M' }, 'fiche')
    expect(mockFetch).toHaveBeenCalledWith('/api/admin/stat-info/', expect.objectContaining({
      body: JSON.stringify({ world: 'fiche', stat_key: 'fiche.kpi', data: { methode: 'M' } }),
    }))
  })

  // ─── Story backlog-cleanup-a11y-residuel AC6 — redirect login auto sur 401 ─

  it('AC6 — loadAdminConfig 401 throw + déclenche redirect login', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(401))
    await expect(loadAdminConfig()).rejects.toThrow(/Session admin expirée/)
    expect(assignSpy).toHaveBeenCalledTimes(1)
    expect(assignSpy).toHaveBeenCalledWith(expect.stringMatching(/^\/admin\/login\?callbackUrl=/))
  })

  it('AC6 — loadStatInfo 500 NE déclenche PAS de redirect (fallback {} silencieux préservé)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(500))
    await expect(loadStatInfo()).resolves.toEqual({})
    expect(assignSpy).not.toHaveBeenCalled()
  })

  it('AC6 — redirectToLoginOn401 helper retourne false sur status non-401', () => {
    const res200 = { status: 200 } as Response
    const res500 = { status: 500 } as Response
    expect(redirectToLoginOn401(res200)).toBe(false)
    expect(redirectToLoginOn401(res500)).toBe(false)
    expect(assignSpy).not.toHaveBeenCalled()
  })

  it('AC6 — redirectToLoginOn401 ne boucle pas si déjà sur /admin/login (Règle n°3 garde anti-boucle)', () => {
    // Remplace l'objet location entier pour ce test (le pathname stub écrasé
    // par beforeEach n'est pas configurable individuellement).
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { pathname: '/admin/login', search: '', assign: assignSpy },
    })
    const res401 = { status: 401 } as Response
    expect(redirectToLoginOn401(res401)).toBe(false)
    expect(assignSpy).not.toHaveBeenCalled()
  })
})
