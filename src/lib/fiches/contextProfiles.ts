// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ContextProfile, FicheContext } from './types'

/**
 * Profils de contexte (A.6 / AD3). Un axe ANCRÉ est l'axe déjà fixé par le
 * contexte → non filtrable (filtrer dessus n'a pas de sens) :
 *
 * - `territoire` : ancré sur la GÉOGRAPHIE (on regarde UN territoire).
 * - `espece` / `taxon` : ancrés sur la TAXONOMIE (on regarde UN taxon).
 *
 * Inversion gratuite (A.6) : une visu `axis:'geographic'` est donc filtrable sur
 * fiche espèce/taxon (géo NON ancrée) mais pas sur territoire (géo ancrée).
 *
 * Ces profils sont la donnée que l'admin Epic 12 paramétrera (AD10) — injectable
 * dans `isFilterableInContext` sans toucher la dérivation.
 */
export const CONTEXT_PROFILES: Record<FicheContext, ContextProfile> = {
  territoire: { anchored: ['geographic'] },
  espece: { anchored: ['taxonomic'] },
  taxon: { anchored: ['taxonomic'] },
}
