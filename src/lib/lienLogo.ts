// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-32 (D7, AC9) : le lien du logo des accueils.
 *
 * Rend l'adresse à mettre sous le logo, ou `null` quand le logo ne doit pas être cliquable :
 *   - `''` ou `/` : pas de lien. `/` est l'ancien défaut de `admin_config.logo.href`, jamais
 *     visible tant que seul le logo flottant (jamais monté, supprimé) le lisait. Sur l'accueil
 *     territoire il mènerait à la page elle-même, sur l'accueil Espèces au monde par défaut,
 *     sans que l'admin l'ait voulu ;
 *   - ce que `logoSchema` refuse (`//hôte`, `/\hôte`, un schéma autre que http(s), un chemin
 *     relatif ou avec espace) : pas de lien. Défense en profondeur, le schéma tient la porte à
 *     l'écriture ; une ligne posée en SQL ne passe pas par lui.
 *
 * Module pur, sans import : il est lu par un composant client.
 */
const EXTERNE = /^https?:\/\/[^\s]+$/i
/** Même motif que la branche « chemin interne » de `logoSchema` (anti open redirect). */
const INTERNE = /^\/(?![/\\])[^\s\\]*$/

export function lienLogo(href: string | null | undefined): string | null {
  const brut = (href ?? '').trim()
  if (brut === '' || brut === '/') return null
  if (EXTERNE.test(brut) || INTERNE.test(brut)) return brut
  return null
}

/** Un chemin du site (`/…`), à faire passer par la porte des liens internes (`LienInterne`). */
export function estLienInterne(href: string): boolean {
  return href.startsWith('/')
}
