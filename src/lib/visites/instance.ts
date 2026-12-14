// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `VISITES_INSTANCE`, story `backlog-visites-1-moteur` (D1-8). Doc : `docs/configuration/env.md`.
 *
 * La seule porte d'une visite guidée. Lue côté serveur, À L'EXÉCUTION (une variable de build ferait
 * deux vérités). Valeur valide : une clé du registre `src/content/visites/index.ts`.
 *
 * - absente : aucune visite, rien de monté (le « vrai zéro » du cadrage §12) ;
 * - posée mais inconnue : aucune visite, et UN SEUL `console.error` par process qui nomme la valeur.
 *
 * ⛔ `console.error`, jamais `console.warn` : `npm run build:prod` retire les `console.warn` de
 * `src/` (`scripts/remove-debug-logs.js`), l'alerte disparaîtrait précisément en production.
 *
 * ⛔ Lecture LITTÉRALE `process.env.VISITES_INSTANCE`, jamais indexée (même raison que
 * `src/lib/sandboxAdmin.ts`), et jamais `NEXT_PUBLIC_`.
 */
import { estSlugVisites } from '@/content/visites'

export const VISITES_INSTANCE_ENV = 'VISITES_INSTANCE'

let alerteEmise = false

/** Le slug de visites de l'instance, ou `null` si elle n'en a pas. */
export function lireVisitesInstance(): string | null {
  const brute = process.env.VISITES_INSTANCE?.trim()
  if (!brute) return null
  if (estSlugVisites(brute)) return brute
  if (!alerteEmise) {
    alerteEmise = true
    console.error(
      `[visites] ${VISITES_INSTANCE_ENV}="${brute}" ne désigne aucune visite connue : aucune visite n’est servie.`,
    )
  }
  return null
}
