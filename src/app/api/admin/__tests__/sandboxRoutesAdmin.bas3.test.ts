// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **le pendant ROUTES de la garde de
 * classement des pages** (`src/lib/__tests__/sandboxPagesAdmin.bas3.test.ts`, AC7).
 *
 * ⛔ **Pourquoi ce fichier existe — trou relevé par DEUX couches indépendantes de la revue
 * adverse (2026-09-03), et c'est le trou le plus cher du lot.**
 *
 * Avant BAS-3, le middleware portait un rempart **générique** : `if (!req.auth && isApiRoute)
 * return 401`. Aucune route sous `/api/admin/` ne pouvait être lue par un anonyme, qu'elle
 * porte ou non sa garde propre. BAS-3 remplace ce rempart par un **`return response` non borné
 * par le chemin** (`proxy.ts`, branche sandbox) : en bac à sable, **tout GET sous
 * `/api/admin/` traverse la porte n°1**, et la défense repose désormais ENTIÈREMENT sur le
 * `auth()` de chaque route.
 *
 * Or la story prouvait l'exhaustivité **pour les pages** (scan du système de fichiers +
 * classement obligatoire) et **pas pour les routes** : `sandbox.bas3.test.ts` énumère sept
 * `import` écrits à la main, et le chiffre « 7 routes » ne vivait que dans de la prose. Une
 * route ajoutée demain par quelqu'un qui sait le middleware fermé — `/api/admin/export`,
 * `/api/admin/audit-log` (la table `admin_audit_log` existe déjà) — serait lisible par un
 * anonyme sur l'instance de démonstration, **sans qu'aucun test ne rougisse et sans qu'aucun
 * écran ne l'expose**. Les écritures, elles, restent couvertes par `methodeEcrit` : l'échec
 * est donc **en lecture seule, et parfaitement muet**. C'est la définition du coût-du-mensonge.
 *
 * ⚠️ Découpage de commentaires par le module PARTAGÉ `src/test/stripComments` (sept copies
 * maison ont déjà rendu six gardiens aveugles ici). Ne pas en écrire une huitième.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_ROUTES = path.join(__dirname, '..')

/** Toutes les `src/app/api/admin/**\/route.ts`, en chemins de ROUTE (`/api/admin/...`). */
function routesAdmin(): string[] {
  const out: string[] = []
  const parcourir = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue
        parcourir(p)
      } else if (e.name === 'route.ts') {
        const rel = path.relative(RACINE_ROUTES, path.dirname(p)).split(path.sep).filter(Boolean)
        out.push(['/api/admin', ...rel].join('/'))
      }
    }
  }
  parcourir(RACINE_ROUTES)
  return out.sort()
}

const lire = (route: string) => {
  const sousChemin = route.replace(/^\/api\/admin\/?/, '')
  return stripComments(fs.readFileSync(path.join(RACINE_ROUTES, sousChemin, 'route.ts'), 'utf8'))
}

/**
 * ⛔ **Le CLASSEMENT, exigé route par route.** Deux régimes, et la question posée à l'auteur
 * d'une route neuve est celle du produit, pas celle du compilateur : *cette route doit-elle
 * être LISIBLE sans authentification sur l'instance de démonstration ?*
 *
 *  - `lecture-ouverte` : sa lecture alimente l'un des 10 écrans ouverts ⇒ elle passe par
 *    `refusLectureAdmin` (AC2). Trois routes, plus `zones-emprise` (story `backlog-territoires-6` :
 *    l'aperçu de « Carte d'accueil », des noms de zones et des comptes déjà publics).
 *  - `fermee` : son 401 nu est la bonne réponse (AC8) — l'écran de `analytics` est fermé (D5),
 *    `preview-territoire` est une route MORTE (G9). Elles ne connaissent pas le bac à sable.
 *  - `ecriture-seule` : aucune méthode de lecture à ouvrir ; seul le 403 machine les concerne.
 */
const CLASSEMENT_ROUTES: Record<string, 'lecture-ouverte' | 'fermee' | 'ecriture-seule'> = {
  '/api/admin/analytics': 'fermee',
  '/api/admin/choropleth-config': 'lecture-ouverte',
  '/api/admin/config': 'lecture-ouverte',
  // Story backlog-admin-06 : le lot transactionnel. Aucune lecture : seul le 403 machine la
  // concerne, et la capture du lot se fait côté client (`useAdminConfig.saveMany`).
  '/api/admin/config/batch': 'ecriture-seule',
  '/api/admin/preview-territoire': 'fermee',
  '/api/admin/reset': 'ecriture-seule',
  '/api/admin/revalidate-catalogue': 'ecriture-seule',
  '/api/admin/stat-info': 'lecture-ouverte',
  '/api/admin/zones-emprise': 'lecture-ouverte',
}

// ── Prédicats PURS, pour que le contrôle anti-tautologie puisse leur donner un faux code ──

const METHODES_ECRITURE = /export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/
// La garde est `sessionAdmin()` : `auth()` puis refus d'une session révoquée. Un `auth()` nu ne compte pas.
const appelleAuth = (code: string) => /await\s+sessionAdmin\s*\(\s*\)/.test(code)
const exporteGet = (code: string) => /export\s+(?:async\s+)?function\s+GET\b/.test(code)
const exporteEcriture = (code: string) => METHODES_ECRITURE.test(code)
const connaitLeSandbox = (code: string) =>
  /refusLectureAdmin|refusEcritureSandbox|isSandboxAdminEnabled|estSandboxAnonyme/.test(code)

describe('BAS-3 — toute route `/api/admin/*` est CLASSÉE (le pendant routes de l’AC7)', () => {
  it('la découverte voit bien des routes (sinon tout ce fichier passerait à vide)', () => {
    expect(routesAdmin().length).toBeGreaterThanOrEqual(7)
  })

  it('⛔ aucune route NEUVE non classée (c’est ce test qui force la décision)', () => {
    const nonClassees = routesAdmin().filter((r) => !(r in CLASSEMENT_ROUTES))
    expect(
      nonClassees,
      'Route(s) `/api/admin/*` sans classement bac à sable :\n  ' + nonClassees.join('\n  ') +
        '\n→ ajouter chacune à CLASSEMENT_ROUTES en répondant : cette route doit-elle être ' +
        'LISIBLE sans authentification sur l’instance de démonstration ? ⛔ En bac à sable, le ' +
        'middleware laisse passer TOUT GET sous /api/admin/ : sans le `auth()` de la route, ' +
        'elle est publique, en silence.'
    ).toEqual([])
  })

  it('⛔ aucune entrée de CLASSEMENT_ROUTES ne désigne une route DISPARUE (sinon la garde ment)', () => {
    const fantomes = Object.keys(CLASSEMENT_ROUTES).filter((r) => !routesAdmin().includes(r))
    expect(fantomes, `Entrées orphelines :\n  ${fantomes.join('\n  ')}`).toEqual([])
  })
})

describe('BAS-3 — la porte n°3 est présente sur CHAQUE route, quelle que soit sa classe', () => {
  it.each(routesAdmin())('%s appelle `sessionAdmin()`', (route) => {
    // C'est la seule défense restante en bac à sable : le middleware ne borne plus rien en
    // lecture sous /api/admin/.
    expect(appelleAuth(lire(route)), `${route} n’appelle plus sessionAdmin() : elle devient PUBLIQUE`).toBe(true)
  })
})

describe('BAS-3 / AC2 — les 3 lectures ouvertes passent par `refusLectureAdmin`, les autres NON', () => {
  const parClasse = (c: string) =>
    Object.entries(CLASSEMENT_ROUTES).filter(([, v]) => v === c).map(([r]) => r)

  it.each(parClasse('lecture-ouverte'))('%s ouvre sa lecture par le garde partagé', (route) => {
    const code = lire(route)
    expect(exporteGet(code), `${route} n’exporte plus de GET : le classement est faux`).toBe(true)
    expect(
      /refusLectureAdmin/.test(code),
      `${route} n’ouvre plus sa lecture : l’écran qu’elle alimente partira vers /admin/login (G4)`
    ).toBe(true)
  })

  it.each(parClasse('fermee'))('⛔ %s ne connaît PAS le bac à sable (AC8)', (route) => {
    // La faute visée : ouvrir « par symétrie » avec les trois voisines qui, elles, se sont
    // ouvertes. `analytics` publierait les chiffres de fréquentation d'un tenant à qui connaît
    // l'URL, sans qu'aucun écran ne le montre — donc sans que personne ne s'en aperçoive.
    expect(
      connaitLeSandbox(lire(route)),
      `${route} a été ouverte au bac à sable : son écran est fermé (D5), le 401 nu est la bonne réponse`
    ).toBe(false)
  })
})

describe('BAS-3 / AC3 — toute route qui ÉCRIT porte le refus 403 machine', () => {
  const ecrivent = routesAdmin().filter((r) => exporteEcriture(lire(r)))

  it('les routes qui écrivent sont bien celles qu’on croit (6, G2 ; + le lot de backlog-admin-06)', () => {
    expect(ecrivent.sort()).toEqual([
      '/api/admin/choropleth-config',
      '/api/admin/config',
      '/api/admin/config/batch',
      '/api/admin/reset',
      '/api/admin/revalidate-catalogue',
      '/api/admin/stat-info',
    ])
  })

  it.each(ecrivent)('%s appelle `refusEcritureSandbox` (porte n°3, D3)', (route) => {
    expect(
      /refusEcritureSandbox/.test(lire(route)),
      `${route} écrit sans le refus de bac à sable : le middleware seul la protège, et la ` +
        'story vient de démontrer que ce raisonnement est celui qui casse'
    ).toBe(true)
  })
})

describe('⚠️ contrôle anti-tautologie — les prédicats MORDENT sur du faux code', () => {
  it('une route neuve sans `sessionAdmin()` est vue', () => {
    const neuve = "export const dynamic = 'force-dynamic'\nexport async function GET() { return Response.json({}) }"
    expect(appelleAuth(neuve)).toBe(false)
    expect(exporteGet(neuve)).toBe(true)
    // Lire la session sans la garde laisserait passer une session révoquée.
    expect(appelleAuth('const session = await auth()')).toBe(false)
  })

  it('une lecture « ouverte » sans `refusLectureAdmin` est vue', () => {
    const code = "export async function GET() {\n  const session = await sessionAdmin()\n  if (!session) return Response.json({}, { status: 401 })\n}"
    expect(appelleAuth(code)).toBe(true)
    expect(/refusLectureAdmin/.test(code)).toBe(false)
  })

  it('une écriture sans `refusEcritureSandbox` est vue, sur les 4 méthodes', () => {
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const code = `export async function ${m}(req: Request) { const s = await auth() }`
      expect(exporteEcriture(code), `méthode ${m} non détectée`).toBe(true)
      expect(/refusEcritureSandbox/.test(code)).toBe(false)
    }
  })

  it('…et elles ne CRIENT PAS sur les formes légitimes', () => {
    expect(exporteEcriture('const POSTAL = 1\nexport async function GET() {}')).toBe(false)
    expect(connaitLeSandbox("import { auth } from '@/auth'")).toBe(false)
  })
})
