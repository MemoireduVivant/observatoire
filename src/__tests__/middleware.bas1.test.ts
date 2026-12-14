// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1-surfaces` (BAS-1) — **AC4 : le transport est GATÉ.**
 *
 * BAS-0 posait le header sur **toutes** les instances. Tant que rien ne le lisait, c'était
 * inoffensif. BAS-1 câble 19 fichiers : sans ce gate, un
 * `https://tenant-payant.fr/territoires?preview=<b64>` servirait logo, textes et thème
 * arbitraires sur n'importe quelle instance en production.
 *
 * Le coût de fermer est **nul, et mesuré** : aucun fichier de `src/**` ne fabrique d'URL
 * `?preview=` (0 producteur au 2026-09-03), et le paramètre n'est pas non plus utilisé à la
 * main. Le producteur de liens est le livrable de BAS-4, sur l'instance de démonstration.
 *
 * ⚠️ **Ce que ce gate RETIRE, en connaissance de cause (AC14)** : le preview admin historique
 * des deux pages territoire cesse de fonctionner sans le flag. C'est un retrait de
 * fonctionnalité assumé, pas une régression accidentelle — les deux pages ne lisent plus
 * `searchParams.preview` mais le header, donc elles passent derrière ce verrou.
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

const { NextRequest } = await import('next/server')
const { default: middleware } = await import('../proxy')
const { PREVIEW_HEADER } = await import('@/lib/previewTransport')

/** Charge valide portant un `+`, comme celle de BAS-0 (un fixture jouet prouve le chemin jouet). */
const CHARGE = Buffer.from(JSON.stringify({ editorial: { titre: 'Bœuf ~~~' } })).toString('base64')

function requete(url: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(url, 'http://localhost'), { headers } as never)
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

/** Contrôle positif : sans lui, tous les `toBeNull()` de ce fichier passeraient à vide. */
function attesteVueNonVide(vue: Headers, chemin: string): void {
  expect(vue.get('x-pathname'), 'vue de headers VIDE : le test négatif passerait à vide').toBe(chemin)
}

beforeEach(() => {
  etat.auth = null
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('BAS-1 — AC4 : sans `SANDBOX_ADMIN_ENABLED`, `?preview=` est INERTE', () => {
  it.each(['/territoires', '/especes', '/territoire/com/80001', '/api/site-info'])(
    '%s?preview=<valide> ⇒ aucun header porté',
    async (chemin) => {
      const res = (await middleware(requete(`${chemin}?preview=${CHARGE}`), {})) as Response
      attesteVueNonVide(headersTransmis(res), chemin)
      expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
    }
  )

  it.each(['oui', '0', 'false', '', 'TRUE'])(
    'SANDBOX_ADMIN_ENABLED=%o n’allume rien (pas de coercition truthy)',
    async (valeur) => {
      process.env.SANDBOX_ADMIN_ENABLED = valeur
      const res = (await middleware(requete('/territoires?preview=' + CHARGE), {})) as Response
      expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
    }
  )
})

describe('BAS-1 — AC4 : avec le flag, le transport fonctionne comme en BAS-0', () => {
  it.each(['1', 'true'])('SANDBOX_ADMIN_ENABLED=%s ⇒ header porté', async (valeur) => {
    process.env.SANDBOX_ADMIN_ENABLED = valeur
    const res = (await middleware(requete('/territoires?preview=' + CHARGE), {})) as Response
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBe(CHARGE)
  })
})

describe('BAS-1 — ⛔ l’effacement d’un header FORGÉ reste INCONDITIONNEL', () => {
  // C'est la moitié du gate qu'il ne faut surtout pas gater. Un `if (!flag) return` placé
  // AVANT le `delete` rouvrirait exactement la faille que BAS-0 a fermée : n'importe qui
  // pose `x-preview-config` au curl sur un tenant payant, et l'URL n'en montre rien.
  it.each([
    ['sans le flag', undefined],
    ['avec le flag', '1'],
  ])('%s, un header forgé est effacé', async (_cas, valeur) => {
    if (valeur === undefined) delete process.env.SANDBOX_ADMIN_ENABLED
    else process.env.SANDBOX_ADMIN_ENABLED = valeur
    const res = (await middleware(requete('/territoires', { [PREVIEW_HEADER]: CHARGE }), {})) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })

  it('sans le flag, un header forgé n’est pas non plus « restauré » par l’URL', async () => {
    const res = (await middleware(
      requete('/territoires?preview=' + CHARGE, { [PREVIEW_HEADER]: CHARGE }),
      {}
    )) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })
})
