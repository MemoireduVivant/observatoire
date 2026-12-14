// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **lecture SERVEUR du preview courant.**
 *
 * ⚠️ **Point de lecture UNIQUE du header côté serveur pour cette story** (AC11). Les trois
 * consommateurs (`layout.tsx`, `src/app/z/[slug]/page.tsx`, `assertMondeActif`) passent par ici :
 * rouvrir `headers()` à la main dans chacun multiplierait les lectures et, surtout, ferait trois
 * endroits où oublier une règle.
 *
 * ⛔ **AUCUN `try/catch` autour de `headers()`, contrairement au réflexe** — même raison qu'en
 * BAS-1 (D1) : `headers()` appelé pendant une génération statique lève un `DynamicServerError`
 * que Next **utilise comme signal** pour basculer la route en dynamique. L'avaler rendrait la
 * page statique en servant la configuration de la base à tout le monde, silencieusement.
 *
 * La valeur rendue est la chaîne **BRUTE** du header, celle que le middleware a lui-même écrite
 * après `sanitizePreviewParam` (taille + alphabet base64 vérifiés). On la recopie telle quelle,
 * sans la re-parser : le lien doit transporter exactement ce que la page courante a reçu — une
 * charge que Zod rejetterait est déjà inerte au rendu, la propager la laisse inerte, tandis que
 * la re-sérialiser en fabriquerait une seconde vérité.
 */
import { cache } from 'react'
import { headers } from 'next/headers'
import { previewDeLaRequete } from './previewRequete'

/**
 * ⚠️ `cache()` de React = mémoïsation **par requête**, jamais un cache partagé entre visiteurs
 * (⛔ surtout pas `unstable_cache` : il servirait le décor d'un prospect à tout le monde).
 */
export const previewParamCourant = cache(async (): Promise<string | null> => {
  const enTetes = await headers()
  return previewDeLaRequete(enTetes)
})
