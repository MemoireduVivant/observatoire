// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Reconnaît, dans un événement `error` de carte, l'échec du chargement d'un worker de MapLibre
 * (fichier introuvable après une mise à jour du site, par exemple). Aucune classe d'erreur ne le
 * distingue : son libellé est le seul signe. echecDuWorker.test.ts le relit dans le paquet
 * installé et rougit si une montée de MapLibre le reformule. Sans import de MapLibre : le
 * chargeur de fond s'en sert aussi.
 */
export const LIBELLE_ECHEC_DU_WORKER = 'Worker failed to load'

export function estEchecDuWorker(e: unknown): boolean {
  const message = (e as { error?: { message?: unknown } } | null | undefined)?.error?.message
  return typeof message === 'string' && message.startsWith(LIBELLE_ECHEC_DU_WORKER)
}
