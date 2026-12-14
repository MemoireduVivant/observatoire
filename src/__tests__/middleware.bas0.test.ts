// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-0-transport` (BAS-0) — TRANSPORT du preview.
 *
 * Ce fichier prouve les quatre choses que le middleware doit faire, et les trois qu'il
 * ne doit **pas** faire. Toutes sont invisibles à TypeScript : un paramètre perdu en
 * route rend une page parfaitement normale, servie avec la configuration de la base.
 *
 * `next-auth` est mocké pour rendre `req.auth` contrôlable — sans quoi la branche admin
 * (AC6) ne serait pas testable de façon déterministe.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({ auth: null as unknown }))

vi.mock('next-auth', () => ({
  default: () => ({
    auth: (handler: (req: unknown) => unknown) => (req: object) => {
      // `NextRequest` expose `nextUrl`/`headers` en getters natifs à slot interne : un
      // `Object.create(req)` puis une affectation lève. D'où le Proxy, dont le `Reflect.get`
      // garde le RECEIVER sur la cible — seule `auth` est surchargée.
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
const { PREVIEW_HEADER } = await import('@/lib/previewTransport')

/**
 * Charge base64 valide et anodine — assez pour être portée.
 *
 * ⚠️ **Elle contient délibérément un `+`.** Le fixture d'origine (`{"theme":{}}` ⇒
 * `eyJ0aGVtZSI6e319`) n'en avait aucun : c'est exactement pourquoi la suite est restée
 * verte pendant que le transport perdait toute charge réelle (une query string décode
 * `+` en espace, hors alphabet base64). Un fixture jouet prouve le chemin jouet.
 */
const CHARGE = Buffer.from(JSON.stringify({ editorial: { titre: 'Bœuf ~~~' } })).toString('base64')

function requete(url: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(url, 'http://localhost'), { headers } as never)
}

/**
 * Les headers que le middleware a demandé à Next de faire suivre à la route.
 *
 * ⛔ Tout test NÉGATIF qui lit cette vue DOIT l'accompagner de `attesteVueNonVide` :
 * sans override encodé dans la réponse, cette fonction rend un `Headers` **vide**, et
 * tous les `expect(...).toBeNull()` passent à vide. Un `NextResponse.next()` sans
 * `request.headers` laisserait alors filer un header forgé, test au vert (revue
 * adverse 2026-09-03).
 */
function headersTransmis(res: Response): Headers {
  // NextResponse.next({ request: { headers } }) encode la surcharge dans `x-middleware-override-headers`
  // + un `x-middleware-request-<nom>` par header. On reconstruit la vue côté route.
  const out = new Headers()
  const noms = res.headers.get('x-middleware-override-headers')
  if (!noms) return out
  for (const nom of noms.split(',').map((n) => n.trim())) {
    const v = res.headers.get(`x-middleware-request-${nom}`)
    if (v !== null) out.set(nom, v)
  }
  return out
}

/** Contrôle positif : la vue reconstruite porte bien quelque chose (cf. `headersTransmis`). */
function attesteVueNonVide(vue: Headers, chemin: string): void {
  expect(vue.get('x-pathname'), 'vue de headers VIDE : le test négatif passerait à vide').toBe(chemin)
}

beforeEach(() => {
  etat.auth = null
  delete process.env.SANDBOX_ADMIN_ENABLED
})

/**
 * ⚠️ **BAS-1 (AC4) a GATÉ le transport sur `SANDBOX_ADMIN_ENABLED`**, alors que BAS-0 le
 * portait sur toutes les instances. Les tests POSITIFS de ce bloc posent donc le flag : ils
 * prouvent toujours la même chose (la recopie `?preview=` → header), mais dans le seul régime
 * où elle a désormais lieu.
 *
 * ⛔ **ET LES TESTS NÉGATIFS AUSSI — ne PAS les laisser tourner sans le flag.** C'est
 * l'erreur qu'a faite la première version de ce fichier, relevée en revue adverse le
 * 2026-09-03 par deux couches indépendantes, et elle est du genre confortable : le commentaire
 * disait « sans flag, c'est le régime le plus strict ». **C'est l'inverse.** `porterPreview`
 * fait `if (!isSandboxAdminEnabled()) return` **AVANT** de lire la query string : sans le flag,
 * ni `valeurs.length !== 1` ni `sanitizePreviewParam` ne sont jamais atteints. Les deux
 * `toBeNull()` qui prouvaient le refus d'une charge malformée et d'un paramètre répété étaient
 * donc satisfaits par le `return` anticipé — **ils seraient restés verts si on avait supprimé
 * `sanitizePreviewParam` en entier**, ou remplacé `getAll` par `get`. Ancre-test tautologique
 * parfaite : elle rougit si on la casse, elle n'aurait jamais rougi sur la vraie faute.
 *
 * ⇒ Tout test qui prouve une VALIDATION pose le flag (c'est le seul régime où la validation
 * s'exécute). Seul l'effacement du header FORGÉ est joué sur les deux branches — lui est
 * inconditionnel par construction, et c'est ce qui doit être prouvé de lui.
 *
 * L'inertie sans flag est prouvée ailleurs, exprès : `middleware.bas1.test.ts`.
 */
describe('BAS-0 — AC1 : le middleware porte `?preview=` en header', () => {
  it('⚠️ le fixture contient bien un `+` (sinon tout ce fichier retesterait le chemin jouet)', async () => {
    expect(CHARGE).toContain('+')
  })

  it('`?preview=<base64>` ⇒ header `x-preview-config` transmis à la route', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1' // BAS-1 (AC4) : le transport est gaté
    const res = (await middleware(requete('/territoires?preview=' + CHARGE), {})) as Response
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBe(CHARGE)
  })

  it('sans `?preview=`, AUCUN header preview n’est posé', async () => {
    const res = (await middleware(requete('/territoires'), {})) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })

  it('un `?preview=` malformé n’est PAS porté (et ne fait pas planter la page)', async () => {
    // Alphabet hors base64 : sans la garde, `Headers.set` lèverait sur un CRLF et
    // rendrait une 500 sur toute page portant une URL partagée abîmée.
    // ⛔ **Le flag est OBLIGATOIRE ici** : sans lui, `porterPreview` sort avant même de lire
    // l'URL, et ce test resterait vert avec `sanitizePreviewParam` SUPPRIMÉE (cf. l'en-tête).
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    const res = (await middleware(requete('/territoires?preview=' + encodeURIComponent('ab\r\ncd')), {})) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })

  it('⚠️ une charge TROP GROSSE n’est pas portée non plus (plafond de taille)', async () => {
    // Second volet de `sanitizePreviewParam`, qu'aucun test n'exerçait plus depuis le gate.
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    const enorme = 'A'.repeat(64_000)
    const res = (await middleware(requete('/territoires?preview=' + enorme), {})) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })

  it('⛔ un header `x-preview-config` FORGÉ par le client est effacé', async () => {
    // Sans le `delete`, n’importe qui déforme la config servie au curl, sans que
    // l’URL ne le montre — sur toute instance, pas seulement celle de démonstration.
    const res = (await middleware(requete('/territoires', { [PREVIEW_HEADER]: CHARGE }), {})) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })

  it('un header forgé est remplacé par la valeur de l’URL, jamais concaténé', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1' // BAS-1 (AC4) : le transport est gaté
    const autre = Buffer.from(JSON.stringify({ logo: {} })).toString('base64')
    const res = (await middleware(requete('/territoires?preview=' + CHARGE, { [PREVIEW_HEADER]: autre }), {})) as Response
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBe(CHARGE)
  })
})

describe('BAS-0 — le paramètre RÉPÉTÉ est refusé en bloc', () => {
  it('`?preview=a&preview=b` ⇒ aucun header porté', async () => {
    // `searchParams.get()` rendrait le premier, alors que les deux pages historiques
    // reçoivent de Next un TABLEAU qu'elles coercent en `"a,b"` et rejettent. Deux
    // vérités sur la même URL, qui basculeraient en silence au câblage de BAS-1.
    // ⛔ **Le flag est OBLIGATOIRE ici** : sans lui ce test resterait vert avec
    // `if (valeurs.length !== 1) return` SUPPRIMÉ (cf. l'en-tête du fichier).
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    const autre = Buffer.from(JSON.stringify({ logo: {} })).toString('base64')
    const res = (await middleware(requete(`/territoires?preview=${CHARGE}&preview=${autre}`), {})) as Response
    attesteVueNonVide(headersTransmis(res), '/territoires')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })
})

describe('BAS-0 — non-régression : `x-pathname` intact', () => {
  it.each(['/territoires', '/especes', '/api/territoires/stats'])(
    '%s ⇒ x-pathname inchangé',
    async (chemin) => {
      const res = (await middleware(requete(chemin), {})) as Response
      expect(headersTransmis(res).get('x-pathname')).toBe(chemin)
    }
  )

  it('x-pathname est posé MÊME en présence d’un preview', async () => {
    const res = (await middleware(requete('/territoires?preview=' + CHARGE), {})) as Response
    expect(headersTransmis(res).get('x-pathname')).toBe('/territoires')
  })
})

describe('BAS-0 — AC7 (négatif) : aucun cookie sur le chemin preview', () => {
  it('le chemin preview ne pose AUCUN Set-Cookie', async () => {
    // Décision 1 : un cookie est une écriture, et surtout un état INVISIBLE — le
    // visiteur revient trois jours plus tard sur l’URL nue et voit une instance
    // déformée sans comprendre pourquoi. Personne ne débogue ça.
    const res = (await middleware(requete('/territoires?preview=' + CHARGE), {})) as Response
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})

/**
 * ⚰️ **PIERRE TOMBALE — l'AC6 de BAS-0 (« le flag est posé et lu, PAS AGI ») a été RETIRÉ le
 * 2026-09-03 par la story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3).**
 *
 * Il affirmait trois choses désormais FAUSSES par construction, et c'était le but de BAS-0 :
 * avec `SANDBOX_ADMIN_ENABLED=1`, `/admin/*` redirigeait toujours vers `/admin/login` et
 * `/api/admin/*` répondait toujours 401. **BAS-3 est la story qui fait agir le flag** : la
 * décision vit maintenant dans `authMiddleware`, sur la branche `!req.auth` (D8), et les
 * assertions correspondantes ont MIGRÉ, en s'inversant, vers `middleware.bas3.test.ts`.
 *
 * ⛔ Ne pas « restaurer » ces trois cas : les remettre au vert exigerait de refermer le bac à
 * sable, c'est-à-dire de défaire BAS-3 en silence. Ce qui reste ici est ce qui n'a pas bougé —
 * le comportement **sans** le flag (AC9 de BAS-3), et celui d'un admin authentifié (AC6).
 */
describe('BAS-0 — AC6 : ce qui en RESTE après BAS-3 (le flag agit désormais)', () => {
  it('sans le flag, le comportement d’authentification est strictement inchangé', async () => {
    const res = (await middleware(requete('/admin/statistiques'), {})) as Response
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toContain('/admin/login')
  })

  it('un admin authentifié passe, flag posé ou non', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    etat.auth = { user: { name: 'admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
    const res = (await middleware(requete('/admin/statistiques'), {})) as Response
    expect(res.status).toBe(200)
  })

  it('⛔ la branche admin ne PORTE jamais de preview, même forgé', async () => {
    etat.auth = { user: { name: 'admin', versionSessions: 0, connecteA: Math.floor(Date.now() / 1000) } }
    const res = (await middleware(
      requete('/admin/statistiques?preview=' + CHARGE, { [PREVIEW_HEADER]: CHARGE }),
      {}
    )) as Response
    attesteVueNonVide(headersTransmis(res), '/admin/statistiques')
    expect(headersTransmis(res).get(PREVIEW_HEADER)).toBeNull()
  })
})
