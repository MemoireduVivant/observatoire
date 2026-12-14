// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-1-moteur` (D1-6, D1-10, AC1, AC2) : la route de lancement d'une visite.
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, afterEach } from 'vitest'

async function appeler(parcours: string, entetes: Record<string, string> = {}, requete = '') {
  vi.resetModules()
  const { GET } = await import('../route')
  const req = new Request(`http://localhost:3000/visite/${parcours}/${requete}`, { headers: entetes })
  return GET(req, { params: Promise.resolve({ parcours }) })
}

/** La valeur du cookie de lancement, décodée : `{ parcours, retour? }`, ou l'identifiant nu. */
function valeurCookie(res: Response): unknown {
  const brut = /^obs_visite=([^;]*)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? ''
  const v = decodeURIComponent(brut)
  return v.startsWith('{') ? JSON.parse(v) : v
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

// Story `backlog-visites-5-v1-pnr` (AC4) : la visite du PNR n'est servie que par l'instance du PNR.
// Story `backlog-visites-13-retours-2026-10-29` (D13-1) : Omar remplace Élise, l'adresse suit.
describe('visites · GET /visite/sonneur-omar/ (backlog-visites-5-v1-pnr, AC4 ; backlog-visites-13, AC1)', () => {
  it('instance pnr-livradois-forez : 307 vers l’accueil territoire', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'pnr-livradois-forez')
    const res = await appeler('sonneur-omar')
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('/territoires/')
    expect(res.headers.get('set-cookie') ?? '').toMatch(/^obs_visite=sonneur-omar;/)
  })

  it('instance herpetologie : 404, la visite du parc n’y existe pas', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'herpetologie')
    const res = await appeler('sonneur-omar')
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('l’ancienne adresse sonneur-elise redirige (308) vers la nouvelle, requête conservée, sans cookie', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'pnr-livradois-forez')
    const res = await appeler('sonneur-elise', {}, '?src=stand')
    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe('/visite/sonneur-omar/?src=stand')
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('l’ancienne adresse sur une autre instance : 404', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'herpetologie')
    const res = await appeler('sonneur-elise')
    expect(res.status).toBe(404)
  })
})

// Story `backlog-visites-6-v2-herpeto` (AC5) : la V2, servie par l'instance herpéto seule.
describe('visites · GET /visite/sonneur-france/ (backlog-visites-6-v2-herpeto, AC5)', () => {
  it('instance herpetologie : 307 vers l’accueil espèce', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'herpetologie')
    const res = await appeler('sonneur-france')
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('/especes/')
    expect(res.headers.get('set-cookie') ?? '').toMatch(/^obs_visite=sonneur-france;/)
  })

  it('instance pnr-livradois-forez : 404, la visite herpéto n’y existe pas', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'pnr-livradois-forez')
    const res = await appeler('sonneur-france')
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})

describe('visites · GET /visite/[parcours] (AC2)', () => {
  it('parcours connu : 307 vers la page de départ, liaisons résolues, cookie court, noindex', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('moteur')
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('/territoires/')
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toMatch(/^obs_visite=moteur;/)
    expect(cookie).toContain('Max-Age=600')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('SameSite=Lax')
    // Le cookie est LU par l'amorce, côté client : il ne peut pas être HttpOnly.
    expect(cookie).not.toMatch(/HttpOnly/i)
    expect(res.headers.get('x-robots-tag')).toBe('noindex')
    expect(res.headers.get('cache-control')).toContain('no-store')
  })

  it('parcours inconnu : 404, sans cookie', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('nulle-part')
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
    expect(res.headers.get('x-robots-tag')).toBe('noindex')
  })

  it('liaison manquante : 404 (le parcours n’est pas proposé), jamais une étape cassée', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('liaison-manquante')
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('identifiant malformé : 404, sans chercher plus loin', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    for (const p of ['../admin', 'MOTEUR', 'a b', 'x'.repeat(65), '']) {
      const res = await appeler(p)
      expect(res.status).toBe(404)
    }
  })

  it('AC1 · instance sans visite : 404 sur n’importe quel parcours', async () => {
    vi.stubEnv('VISITES_INSTANCE', '')
    const res = await appeler('moteur')
    expect(res.status).toBe(404)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('instance au slug inconnu : 404', async () => {
    vi.stubEnv('VISITES_INSTANCE', 'parc-imaginaire')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await appeler('moteur')
    expect(res.status).toBe(404)
  })
})

describe('visites · la vue de départ dans le cookie (story backlog-visites-4-etat-visiteur, D4-1, AC1)', () => {
  it('`Referer` de même origine : son chemin et sa requête vont dans le cookie, jamais son hôte', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('moteur', {
      host: 'localhost:3000',
      referer: 'http://localhost:3000/territoire/com/63113/?stats=pheno,taxo#carte',
    })
    expect(res.status).toBe(307)
    expect(valeurCookie(res)).toEqual({ parcours: 'moteur', retour: '/territoire/com/63113/?stats=pheno,taxo' })
    expect(res.headers.get('set-cookie')).toContain('Max-Age=600')
  })

  it('derrière le proxy, l’hôte public est celui de `X-Forwarded-Host`, pas celui du conteneur', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('moteur', {
      host: 'conteneur:3000',
      'x-forwarded-host': 'pnr.exemple.org',
      referer: 'https://pnr.exemple.org/especes/?lr=nationale%3AVU',
    })
    expect(valeurCookie(res)).toEqual({ parcours: 'moteur', retour: '/especes/?lr=nationale%3AVU' })
  })

  it.each([
    ['absent', {}],
    ['d’une autre origine (QR code, lien externe)', { host: 'localhost:3000', referer: 'https://ailleurs.example/territoire/com/1/' }],
    ['illisible', { host: 'localhost:3000', referer: 'pas une adresse' }],
    ['une autre visite (relance)', { host: 'localhost:3000', referer: 'http://localhost:3000/visite/cartes/' }],
  ])('`Referer` %s : pas de vue de départ', async (_l, entetes) => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('moteur', entetes)
    expect(res.status).toBe(307)
    expect(valeurCookie(res)).toBe('moteur')
  })

  it('lancement du stand (`?src=stand`) : pas de vue de départ, jamais la page du visiteur précédent', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler(
      'moteur',
      { host: 'localhost:3000', referer: 'http://localhost:3000/territoire/com/63113/?selectedMois=5' },
      '?src=stand',
    )
    expect(valeurCookie(res)).toBe('moteur')
  })

  it('valeur trop longue (> 1 Ko encodé) : pas de vue de départ, jamais un cookie tronqué', async () => {
    vi.stubEnv('VISITES_INSTANCE', '__test__')
    const res = await appeler('moteur', {
      host: 'localhost:3000',
      referer: `http://localhost:3000/especes/?q=${'é'.repeat(400)}`,
    })
    expect(valeurCookie(res)).toBe('moteur')
    const brut = /^obs_visite=([^;]*)/.exec(res.headers.get('set-cookie') ?? '')?.[1] ?? ''
    expect(brut.length).toBeLessThanOrEqual(1024)
  })
})
