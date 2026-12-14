// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `buildFicheTableData` : alias fiche du projecteur commun `projeterTable` (story
 * `backlog-vue-tableau-1`, D1-1), sans contexte. Le projecteur vit dans
 * `src/lib/charts/projeterTable.ts` ; le site d'appel fiche l'appelle directement avec le
 * `ContexteTable` de son descripteur. L'alias disparaît à la story `backlog-vue-tableau-9`.
 *
 * @see docs/tables/contrat-vue-tableau.md
 */
import type { ChartTableData } from '@/utils/chartDataExport'
import { projeterTable } from '@/lib/charts/projeterTable'

/**
 * Familles routées vers l'ÉCHAPPATOIRE HEAVY (extracteur dédié relisant `obsFiltrables`) :
 * VIDE depuis 19-3 (Q5 §9 tranché, cap ≤2). Toutes les familles se projettent depuis leurs props.
 * Verrouillé par le test « échappatoire heavy ≤2 ».
 */
export const FICHE_HEAVY_PRESENTATION_KINDS: readonly string[] = []

export const buildFicheTableData = (famille: string, props: unknown): ChartTableData | null =>
  projeterTable(famille, props, undefined)
