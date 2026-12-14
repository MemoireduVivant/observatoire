// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useRef } from 'react'

/**
 * Le monde résolu de `layout_config`, **stable par valeur** : tant que son contenu ne change pas, la
 * référence rendue est celle du rendu précédent (story `backlog-sommaire-9`, AC1 ter, R9-2).
 *
 * Pourquoi : un rechargement RSC (`router.refresh`, retour de navigation) renvoie des props égales
 * en valeur mais neuves en référence. La carte n'en déclenche plus : elle écrit `?map=` par
 * `history.replaceState` depuis `a834ae43`. Une dépendance de l'effet d'init qui change de référence joue son nettoyage
 * (`resetAdminFiltersConfig`, qui remet la signature à `null`), et l'init suivante réinitialise tout
 * le store, ordre de clic compris.
 *
 * ⛔ **Posé au premier maillon client de chaque chaîne**, et c'est la valeur rendue ici qui entre dans
 * `initFromAdminConfig` et dans les dépendances de l'effet. Recomposer le monde en aval (spread,
 * nouvel appel au résolveur) refait une référence et rouvre la panne.
 */
export function useMondeStable<T>(monde: T): T {
  const cle = JSON.stringify(monde)
  const precedent = useRef<{ cle: string; monde: T } | null>(null)
  if (precedent.current === null || precedent.current.cle !== cle) precedent.current = { cle, monde }
  return precedent.current.monde
}
