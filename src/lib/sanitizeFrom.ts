// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Anti open-redirect pour la gate `/acces` (cf. story
 * `backlog-security-acces-open-redirect`).
 *
 * Le filtre historique `from.startsWith('/')` laissait passer les URLs
 * protocol-relative (`//evil.com`) et leur variante backslash (`/\evil.com`,
 * normalisée en `//evil.com` par Firefox/WebKit). Conséquence : après login
 * sur la gate, `redirect(from)` envoyait la victime vers un domaine externe
 * qui pouvait phisher le mot de passe partagé.
 *
 * Ce helper accepte uniquement un chemin interne simple commençant par un
 * slash unique non suivi d’un slash ni d’un backslash. Tout le reste fallback
 * sur `/`. Trois durcissements défense en profondeur post-code-review :
 *
 * 1. Type guard `typeof from !== 'string'` : Next.js 15 `searchParams.from`
 *    peut être `string | string[] | undefined` quand la query répète le param
 *    (`?from=a&from=b`). Le typing `Promise<{ from?: string }>` est une
 *    coercion TS, pas une validation runtime — un array crash `startsWith`.
 * 2. Strip `\t`/`\n`/`\r` avant validation : le WHATWG URL parser strippe
 *    ces caractères du `Location` header AVANT navigation côté browser.
 *    Sans strip serveur, `/\t//evil.com` passe le check `startsWith('//')`
 *    puis devient `//evil.com` côté browser → exfiltration.
 * 3. Fallback `'/'` pour `null`, `undefined`, chaîne vide, et toute valeur
 *    qui ne survit pas le strip (ex. uniquement composée de control chars).
 *
 * Pattern jumeau de `sanitizeCallbackUrl` dans `src/app/admin/login/page.tsx`
 * (gate admin, fallback `/admin`). Duplication intentionnelle à 2 call-sites
 * — abstraction commune différée tant qu’un 3e usage n’apparaît pas.
 */
export function sanitizeFrom(from: unknown): string {
  if (typeof from !== 'string') {
    return '/'
  }
  const cleaned = from.replace(/[\t\n\r]/g, '')
  if (
    !cleaned ||
    !cleaned.startsWith('/') ||
    cleaned.startsWith('//') ||
    /^\/[\\]/.test(cleaned)
  ) {
    return '/'
  }
  return cleaned
}
