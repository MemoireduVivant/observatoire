// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { generateTerritoireShareLink, type ShareLinkOptions } from '@/utils/urlUtils'
import type { FilterState } from '@/types'
import type { ShareMode } from './territoireShareStats'

/**
 * Construction d'URL de partage territoire — helper PUR extrait de ShareExportModal.tsx
 * (story 14-2a, commit 2). Absorbe la « triple signature » `generateTerritoireShareLink`
 * du tronc (filteredShareUrl / baseShareUrl / enrichedUrl) derrière `serializeLink`, que le
 * ShareWorld expose.
 *
 * MODE UNIQUE `quick` (story 14-3, D11). Les modes `present` et `data` ont été retirés : ils
 * n'ont JAMAIS eu de call-site de production. `PartageRapideTab` fabriquait son propre
 * `presentUrl` concurrent (deferred `:2034` : « réunir les deux implémentations OU retirer les
 * modes morts ») et a disparu avec le défork ; `action=donnees` n'était produit par personne.
 * Le foyer UNIQUE du mode présentation est désormais le toggle `shareOptions.viewPresent`, qui
 * passe par `options` — donc par `quick`.
 *
 * - `quick` : lien courant (filtres+stats selon shareMode) ; sans meta/options = `activeUrl`,
 *             avec meta/options = `enrichedUrl`.
 *
 * Règle shareMode (verbatim tronc) : `filtered` → filtres+stats courants ; `full` → `{}` + `[]`
 * (aucun paramètre de filtre/stats). `generateTerritoireShareLink` n'ajoute `?stats=` que si
 * `statsOrder.length > 0`, donc `[]` ≡ `undefined` (byte-identique à `baseShareUrl`).
 */

export type ShareLinkMode = 'quick'

export interface TerritoireShareBase {
  type: string
  code: string
  filters: FilterState
  statsOrder: string[]
  shareMode: ShareMode
}

export interface SerializeLinkOpts {
  mode: ShareLinkMode
  meta?: object
  options?: ShareLinkOptions
}

/**
 * Résout le lien `quick`.
 *
 * ⚠️ Parité stricte : reproduit les **arités d'appel exactes** du tronc pré-extraction, pas
 * seulement l'URL produite. Les tests existants fossilisent la signature d'appel
 * (`BadgeImage.test.tsx` : `toHaveBeenCalledWith('com', '80021', {})` — 3 args stricts), donc
 * passer systématiquement 6 args casserait le filet alors que l'URL est byte-identique :
 * - sans meta ni options → ex-`activeUrl` : `filtered` = 4 args (filters+statsOrder),
 *   `full` = 3 args (`{}` seul) ;
 * - avec meta/options → ex-`enrichedUrl` : 6 args.
 */
function buildQuickUrl(base: TerritoireShareBase, meta?: object, options?: ShareLinkOptions): string {
  if (meta === undefined && options === undefined) {
    return base.shareMode === 'filtered'
      ? generateTerritoireShareLink(base.type, base.code, base.filters, base.statsOrder)
      : generateTerritoireShareLink(base.type, base.code, {})
  }
  const activeFilters = base.shareMode === 'filtered' ? base.filters : {}
  const activeStatsOrder = base.shareMode === 'filtered' ? base.statsOrder : []
  return generateTerritoireShareLink(base.type, base.code, activeFilters, activeStatsOrder, meta, options)
}

export function buildTerritoireShareUrl(
  base: TerritoireShareBase,
  { meta, options }: SerializeLinkOpts
): string {
  return buildQuickUrl(base, meta, options)
}
