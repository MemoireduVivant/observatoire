// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les textes d'une carte qui ne peut pas s'afficher, un seul module pour toutes les cartes. La
 * cause dit le geste utile au visiteur : changer de navigateur, ou recharger la page. L'admin a
 * les siens : recharger y ferait perdre le fond en cours de saisie. Garde :
 * `__tests__/carteIndisponible.test.tsx`, aucun jargon technique ni tiret cadratif.
 */
export type CauseCarteIndisponible = 'navigateur' | 'chargement'

export const TEXTES_CARTE_INDISPONIBLE = {
  navigateur: "Cette carte ne peut pas s'afficher dans votre navigateur. Le relancer, ou en ouvrir un autre, règle souvent le problème.",
  chargement: "La carte n'a pas pu se charger. Rechargez la page.",
  /** L'aperçu d'un fond dans l'admin : l'ajout du fond reste possible sans lui. */
  apercuAdmin: "L'aperçu ne peut pas s'afficher dans ce navigateur. Vous pouvez quand même ajouter ce fond.",
  apercuAdminChargement: "L'aperçu n'a pas pu se charger. Vous pouvez quand même ajouter ce fond.",
} as const

export function texteCarteIndisponible(cause: CauseCarteIndisponible, admin = false): string {
  if (admin) return cause === 'navigateur' ? TEXTES_CARTE_INDISPONIBLE.apercuAdmin : TEXTES_CARTE_INDISPONIBLE.apercuAdminChargement
  return TEXTES_CARTE_INDISPONIBLE[cause]
}
