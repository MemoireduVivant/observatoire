// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  loadSiteInfo,
  loadShareImage,
  uploadShareImage,
  loadTerritoireGpkg,
  loadEspeceGpkg,
  loadTaxonGpkg,
} from '../share'

const ok = (json: unknown) => ({ ok: true, json: () => Promise.resolve(json) } as unknown as Response)
const fail = (status: number, body?: unknown) =>
  ({ ok: false, status, json: () => Promise.resolve(body ?? {}) } as unknown as Response)

describe('share loaders', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loadSiteInfo retourne data sur 200', async () => {
    const payload = { siteTitle: 'Test', accentColor: '#fff' }
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(ok(payload))
    await expect(loadSiteInfo()).resolves.toEqual(payload)
  })

  it('loadSiteInfo retourne null silencieusement si !ok', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(500))
    await expect(loadSiteInfo()).resolves.toBeNull()
  })

  it('code review P1 — loadSiteInfo retourne null sur fetch reject TypeError (extension Blind F4)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(loadSiteInfo()).resolves.toBeNull()
  })

  it('code review P1 — loadSiteInfo ré-émet AbortError sans wrap (extension Blind F4)', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(abortErr)
    await expect(loadSiteInfo()).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('loadShareImage encode l\'id dans la querystring', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({ data: 'data:image/png;base64,xx' }))
    await loadShareImage('uuid 123')
    expect(mockFetch).toHaveBeenCalledWith('/api/share/image/?id=uuid%20123', undefined)
  })

  it('loadShareImage retourne null silencieusement sur 404 (verrou contrat !ok → null)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(404))
    await expect(loadShareImage('missing-id')).resolves.toBeNull()
  })

  it('loadShareImage retourne null silencieusement sur 500 (pas de throw, pas string vide)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(500))
    await expect(loadShareImage('any-id')).resolves.toBeNull()
  })

  it('uploadShareImage POST avec body JSON et retourne {id}', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(ok({ id: 'abc-123' }))
    const result = await uploadShareImage('data:image/png;base64,xxxxx')
    expect(result).toEqual({ id: 'abc-123' })
    expect(mockFetch).toHaveBeenCalledWith('/api/share/image/', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }))
  })

  it('uploadShareImage throw avec message du body sur !ok', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(fail(413, { error: 'Image trop grande' }))
    await expect(uploadShareImage('xxx')).rejects.toThrow(/Image trop grande/)
  })

  it('loadTerritoireGpkg retourne la Response brute (binaire)', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    const fakeRes = { ok: true, blob: () => Promise.resolve(new Blob()) } as unknown as Response
    mockFetch.mockResolvedValueOnce(fakeRes)
    const res = await loadTerritoireGpkg('com', '80021')
    expect(res).toBe(fakeRes)
    expect(mockFetch).toHaveBeenCalledWith('/api/territoires/gpkg/?type=com&code=80021', undefined)
  })

  it('loadTerritoireGpkg pass-through Response brut sur 500 (caller DonneesTab fait son propre check)', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    const fakeRes = { ok: false, status: 500, blob: () => Promise.resolve(new Blob()) } as unknown as Response
    mockFetch.mockResolvedValueOnce(fakeRes)
    const res = await loadTerritoireGpkg('com', '80021')
    expect(res).toBe(fakeRes)
    expect(res.ok).toBe(false)
    expect(res.status).toBe(500)
  })

  // ─── Story backlog-loaders-hardening AC2/AC3 — try/catch silent fallback ──

  it('AC2 loaders-hardening — loadShareImage retourne null sur fetch reject TypeError (network error)', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(loadShareImage('any-id')).resolves.toBeNull()
  })

  it('AC2 loaders-hardening — loadShareImage ré-émet AbortError sans wrap', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(abortErr)
    await expect(loadShareImage('any-id')).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('AC3 loaders-hardening / 14-1 AC2 — loadTerritoireGpkg retourne Response 503 synthétique marquée X-Synthetic sur fetch reject TypeError', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const res = await loadTerritoireGpkg('com', '80021')
    expect(res.ok).toBe(false)
    expect(res.status).toBe(503)
    expect(res.statusText).toBe('Network Unavailable')
    // Story 14-1 (AC2) — la panne réseau est distinguable d'un vrai statut serveur
    expect(res.headers.get('X-Synthetic')).toBe('1')
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
  })

  it('14-1 AC2 — le pass-through Response serveur (200/500) ne porte PAS de X-Synthetic', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    // 200 binaire : Response réelle sans header synthétique
    mockFetch.mockResolvedValueOnce(new Response('binaire', { status: 200 }))
    const ok = await loadTerritoireGpkg('com', '80021')
    expect(ok.headers.get('X-Synthetic')).toBeNull()
    // 500 JSON amont : Response réelle sans header synthétique
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Erreur serveur' }), { status: 500 }),
    )
    const err = await loadTerritoireGpkg('com', '80021')
    expect(err.status).toBe(500)
    expect(err.headers.get('X-Synthetic')).toBeNull()
  })

  it('AC3 loaders-hardening — loadTerritoireGpkg ré-émet AbortError sans wrap', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(abortErr)
    await expect(loadTerritoireGpkg('com', '80021')).rejects.toMatchObject({ name: 'AbortError' })
  })

  // ─── Story 14-7 — loaders GPKG fiche espèce/taxon (miroirs loadTerritoireGpkg) ──

  it('14-7 — loadEspeceGpkg pass-through Response serveur (200/500) sans X-Synthetic', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(new Response('binaire', { status: 200 }))
    const ok = await loadEspeceGpkg('60630')
    expect(ok.status).toBe(200)
    expect(ok.headers.get('X-Synthetic')).toBeNull()
    expect(mockFetch).toHaveBeenCalledWith('/api/especes/60630/gpkg/', undefined)

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Erreur serveur' }), { status: 500 }))
    const err = await loadEspeceGpkg('60630')
    expect(err.status).toBe(500)
    expect(err.headers.get('X-Synthetic')).toBeNull()
  })

  it('14-7 — loadEspeceGpkg retourne 503 synthétique marqué X-Synthetic sur reject réseau', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const res = await loadEspeceGpkg('60630')
    expect(res.ok).toBe(false)
    expect(res.status).toBe(503)
    expect(res.headers.get('X-Synthetic')).toBe('1')
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
  })

  it('14-7 — loadEspeceGpkg ré-émet AbortError sans wrap', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(abortErr)
    await expect(loadEspeceGpkg('60630')).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('14-7 — loadTaxonGpkg construit l\'URL rang/cd_ref et pass-through 200', async () => {
    const mockFetch = global.fetch as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(new Response('binaire', { status: 200 }))
    const res = await loadTaxonGpkg('classe', '186537')
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Synthetic')).toBeNull()
    expect(mockFetch).toHaveBeenCalledWith('/api/taxons/classe/186537/gpkg/', undefined)
  })

  it('14-7 — loadTaxonGpkg retourne 503 synthétique sur reject réseau', async () => {
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const res = await loadTaxonGpkg('classe', '186537')
    expect(res.status).toBe(503)
    expect(res.headers.get('X-Synthetic')).toBe('1')
  })

  it('14-7 — loadTaxonGpkg ré-émet AbortError sans wrap', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' })
    ;(global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(abortErr)
    await expect(loadTaxonGpkg('classe', '186537')).rejects.toMatchObject({ name: 'AbortError' })
  })
})
