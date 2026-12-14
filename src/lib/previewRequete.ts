// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La valeur d'aperçu d'une requête, telle que le proxy l'a posée. Tout lecteur passe par ici.
 * Piège : lue seulement sur une instance de démonstration. Ailleurs le proxy efface l'en-tête,
 * mais il ne voit pas tout chemin (son filtre en écarte) : la valeur viendrait alors du client.
 */
import { PREVIEW_HEADER } from './previewTransport'
import { isSandboxAdminEnabled } from './sandboxAdmin'

export function previewDeLaRequete(enTetes: Pick<Headers, 'get'>): string | null {
  return isSandboxAdminEnabled() ? enTetes.get(PREVIEW_HEADER) : null
}
