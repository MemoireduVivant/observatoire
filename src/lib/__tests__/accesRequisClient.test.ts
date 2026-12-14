// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC7 de backlog-acces-instance-privee-1 : un 401 de la barrière reçu côté client renvoie vers
 * `/acces?from=<chemin courant>`, `from` validé par `sanitizeFrom`.
 */
import { describe, it, expect, vi } from 'vitest'
import { estRouteDeDonnees, installerGardeAcces, urlAcces } from '@/lib/accesRequisClient'

const ORIGINE = 'https://instance.exemple'

function fenetre(reponse: Response, chemin = '/espece/60295', search = '?onglet=carte') {
  const assign = vi.fn()
  const f = {
    fetch: vi.fn(async () => reponse) as unknown as typeof fetch,
    location: { origin: ORIGINE, pathname: chemin, search, assign },
  }
  return { f, assign }
}

function refus(code: string) {
  return new Response(JSON.stringify({ error: code }), { status: 401, headers: { 'Content-Type': 'application/json' } })
}

describe('AC7 — garde client', () => {
  it('401 site_access_required sur une route de données : vers /acces avec le chemin courant', async () => {
    const { f, assign } = fenetre(refus('site_access_required'))
    installerGardeAcces(f)
    const r = await f.fetch('/api/especes/60295/points/')
    expect(r.status).toBe(401)
    expect(assign).toHaveBeenCalledWith('/acces?from=%2Fespece%2F60295%3Fonglet%3Dcarte')
  })

  it('401 site_access_stale : même renvoi', async () => {
    const { f, assign } = fenetre(refus('site_access_stale'))
    installerGardeAcces(f)
    await f.fetch(new URL('/api/territoires/synthese', ORIGINE))
    expect(assign).toHaveBeenCalledTimes(1)
  })

  it('la réponse reste lisible par l’appelant (le garde lit un clone)', async () => {
    const { f } = fenetre(refus('site_access_required'))
    installerGardeAcces(f)
    const r = await f.fetch('/api/x')
    expect(await r.json()).toEqual({ error: 'site_access_required' })
  })

  it('un autre 401, un 200, l’admin ou une autre origine : rien', async () => {
    for (const [reponse, url] of [
      [new Response(JSON.stringify({ error: 'Non autorisé' }), { status: 401 }), '/api/x'],
      [new Response('{}', { status: 200 }), '/api/x'],
      [refus('site_access_required'), '/api/admin/config'],
      [refus('site_access_required'), 'https://ailleurs.exemple/api/x'],
      [refus('site_access_required'), '/territoire/com/80021'],
    ] as const) {
      const { f, assign } = fenetre(reponse)
      installerGardeAcces(f)
      await f.fetch(url)
      expect(assign, url).not.toHaveBeenCalled()
    }
  })

  it('from passe par sanitizeFrom : un chemin protocole-relatif retombe sur /', () => {
    expect(urlAcces('//evil.exemple/x')).toBe('/acces?from=%2F')
    expect(urlAcces('/\\evil.exemple')).toBe('/acces?from=%2F')
    expect(urlAcces('/territoire/com/80021')).toBe('/acces?from=%2Fterritoire%2Fcom%2F80021')
  })

  it('idempotent et désinstallable ; un seul renvoi par page', async () => {
    const { f, assign } = fenetre(refus('site_access_required'))
    const original = f.fetch
    const retirer = installerGardeAcces(f)
    const pose = f.fetch
    installerGardeAcces(f)
    expect(f.fetch).toBe(pose)
    await Promise.all([f.fetch('/api/a'), f.fetch('/api/b')])
    expect(assign).toHaveBeenCalledTimes(1)
    retirer()
    expect(f.fetch).toBe(original)
  })

  it('estRouteDeDonnees : Request, URL, chaîne relative', () => {
    expect(estRouteDeDonnees(new Request(`${ORIGINE}/api/x`), ORIGINE)).toBe(true)
    expect(estRouteDeDonnees('/api/admin', ORIGINE)).toBe(false)
  })
})
