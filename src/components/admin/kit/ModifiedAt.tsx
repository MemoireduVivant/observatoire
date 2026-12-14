// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { TEINTE_SECONDAIRE } from './teintes'

/** La seule classe de la date de modification, sur toutes les pages (S3-D5). */
const CLASSE_MODIFIE_LE = `text-xs ${TEINTE_SECONDAIRE} mt-0.5`

/**
 * Date de modification d'un réglage : « Modifié le JJ/MM/AAAA à HH:MM », un seul libellé dans
 * toute l'admin (S3-D5, guide de rédaction règle 6).
 *
 * Affiche la chaîne reçue telle quelle, déjà formatée par le formateur unique
 * `formaterModifieLe` (`@/lib/formaterModifieLe`, fuseau `Europe/Paris` fixé, story 13a) : le
 * `GET` de la configuration l'emploie, et une page migrée aussi après un enregistrement réussi.
 *
 * `null` ou chaîne vide (aucune ligne en base) : ne rend rien.
 */
export function ModifiedAt({ valeur }: { valeur: string | null }) {
  if (!valeur) return null
  return <p className={CLASSE_MODIFIE_LE}>Modifié le {valeur}</p>
}
