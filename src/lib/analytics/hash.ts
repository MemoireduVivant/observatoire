// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Hash cookieless du visiteur (story analytics-1, AC3). **Helper PUR, server-only.**
 *
 * `visitorHash` produit un SHA-256 non réversible à partir de (IP, user-agent, jour-ISO,
 * sel). Il sert UNIQUEMENT à dédupliquer un visiteur DANS LA JOURNÉE : ni l'IP ni le UA
 * brut ne sont jamais stockés (seul le hash entre en base). Le `dayISO` en entrée fait
 * **tourner le hash par jour** ⇒ la ré-identification cross-jour est impossible par
 * construction (on mesure des uniques/JOUR, jamais /mois exact — corollaire assumé du
 * cookieless propre, argument d'exemption CNIL).
 *
 * ⚠️ Utilise `crypto` (Node) ⇒ **jamais** importé depuis un Client Component. Le client
 * n'en a pas besoin : le hash est dérivé SERVEUR dans la route /api/track.
 */
import { createHash, createHmac, randomBytes } from 'crypto'

/** Sel de repli de ce processus, tiré une fois : sans aucun secret, mieux qu'une constante publique. */
let selDuProcessus: string | null = null

/**
 * Sel du hash visiteur : `ANALYTICS_HASH_SALT` si elle est posée, sinon un sel dérivé
 * d'`AUTH_SECRET` sous une étiquette propre à cet usage (il ne le révèle pas et ne sert à rien
 * d'autre), sinon un sel tiré au hasard pour ce processus.
 * Piège : jamais une constante du code. Le code est public ; avec un sel connu, le hash d'une
 * adresse se retrouve par simple énumération.
 */
export function selVisiteur(env: NodeJS.ProcessEnv = process.env): string {
  if (env.ANALYTICS_HASH_SALT) return env.ANALYTICS_HASH_SALT
  if (env.AUTH_SECRET) return createHmac('sha256', env.AUTH_SECRET).update('frequentation:sel-visiteur').digest('hex')
  return (selDuProcessus ??= randomBytes(32).toString('hex'))
}

/**
 * SHA-256 hex de `ip|ua|dayISO|salt`. Pur, déterministe, testable hors DB. La sortie fait
 * toujours 64 caractères hex et ne contient — par nature du hachage — ni l'IP ni le UA en
 * clair. Une IP absente (chaîne vide) dégrade la déduplication sans jamais throw.
 */
export function visitorHash(ip: string, ua: string, dayISO: string, salt: string): string {
  return createHash('sha256').update(`${ip}|${ua}|${dayISO}|${salt}`).digest('hex')
}

/**
 * Catégorie d'appareil dérivée du user-agent — jamais le UA brut. Heuristique simple et
 * ordonnée : les bots d'abord (un crawler mobile reste un bot), puis mobile, sinon desktop.
 */
export function deviceFromUserAgent(ua: string): 'mobile' | 'desktop' | 'bot' {
  if (/bot|crawl|spider/i.test(ua)) return 'bot'
  if (/mobile|android|iphone|ipad|ipod/i.test(ua)) return 'mobile'
  return 'desktop'
}
