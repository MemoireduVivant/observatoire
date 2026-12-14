// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — les anciennes URL de l'admin redirigent en 308 (story backlog-admin-14a, AC12, test 6).
 *
 * Les redirections de `next.config.js` s'appliquent AVANT le middleware : un visiteur non
 * authentifié reçoit la 308 vers la nouvelle page, puis la garde d'authentification de celle-ci
 * (le serveur E2E tourne sans session). On lit donc les réponses SANS les suivre
 * (`maxRedirects: 0`), saut par saut.
 *
 * ⚠️ `trailingSlash: true` : une URL SANS barre finale reçoit d'abord la 308 interne de Next vers sa
 * forme à barre, puis la nôtre. La chaîne entière est vérifiée : que des 308, et le bon `Location`
 * au bout. Une URL AVEC barre finale atteint la cible en UN saut.
 *
 * La table elle-même est gardée en unitaire (`src/lib/__tests__/adminRedirections.test.ts`).
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

const CAS: [string, string][] = [
  ['/admin/statistiques?monde=especes', '/admin/especes/graphiques/'],
  ['/admin/statistiques', '/admin/territoires/graphiques/'],
  ['/admin/fonctionnalites?monde=especes', '/admin/especes/'],
  ['/admin/fonctionnalites', '/admin/territoires/boutons-et-filtres/'],
  ['/admin/arbre-vivant', '/admin/especes/'],
  ['/admin/editorial', '/admin/textes/'],
]

/** La forme à barre finale d'une URL (`/a?b` ⇒ `/a/?b`). */
const avecBarre = (url: string) => url.replace(/^([^?]*?)\/?(\?.*)?$/, (_m, p: string, q?: string) => `${p}/${q ?? ''}`)

/** Suit les redirections à la main ; rend les statuts rencontrés et le dernier `Location` (chemin seul). */
async function chaine(request: APIRequestContext, url: string): Promise<{ statuts: number[]; cible: string }> {
  const statuts: number[] = []
  let courante = url
  for (let saut = 0; saut < 4; saut++) {
    const res = await request.get(courante, { maxRedirects: 0 })
    const location = res.headers()['location']
    if (!location || res.status() < 300 || res.status() >= 400) break
    statuts.push(res.status())
    const suivante = new URL(location, 'http://hote.invalide')
    courante = `${suivante.pathname}${suivante.search}`
    // On s'arrête à la première cible qui n'est plus une ancienne URL de l'admin.
    if (!/^\/admin\/(statistiques|fonctionnalites|arbre-vivant|editorial)\/?$/.test(suivante.pathname)) break
  }
  return { statuts, cible: courante }
}

test.describe('backlog-admin-14a — anciennes URL de l’admin : 308 vers la navigation par monde', () => {
  for (const [ancienne, nouvelle] of CAS) {
    test(`${ancienne} ⇒ ${nouvelle}`, async ({ request }) => {
      const { statuts, cible } = await chaine(request, ancienne)
      expect(statuts.length, 'aucune redirection').toBeGreaterThan(0)
      expect(statuts.every((s) => s === 308), `statuts ${statuts.join(', ')}`).toBe(true)
      // Next recopie la requête dans la cible (`?monde=…`) : inerte, aucune page ne la lit plus.
      expect(new URL(cible, 'http://h').pathname).toBe(nouvelle)
    })

    test(`${avecBarre(ancienne)} ⇒ ${nouvelle} en UN saut`, async ({ request }) => {
      const res = await request.get(avecBarre(ancienne), { maxRedirects: 0 })
      expect(res.status()).toBe(308)
      expect(new URL(res.headers()['location'], 'http://h').pathname).toBe(nouvelle)
    })
  }
})
