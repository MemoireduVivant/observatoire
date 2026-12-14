// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

type SaveSimule = (key: never, data: unknown, options?: never) => Promise<{ updated_at: unknown } | null>

/**
 * **`saveMany` simulé par des `save` successifs**, pour les tests d'ÉCRAN qui mockent
 * `useAdminConfig` (story `backlog-admin-06-enregistrement-atomique`).
 *
 * Ces tests prouvent la COMPOSITION du lot (quelles clés, quelles valeurs, dans quel ordre) en
 * lisant les appels de leur `save` simulé ; les garder tels quels évite de réécrire leurs
 * assertions. ⚠️ Ce n'est pas la sémantique réelle : le vrai lot part en UNE requête et il est
 * transactionnel (prouvé par `useAdminConfig.saveMany.test.tsx` et `config-batch.test.ts`). Ici, le
 * premier `null` arrête le lot et le rend `null`, ce qui suffit aux écrans : ils ne lisent que
 * « tout est passé » ou « rien ».
 *
 * Les options d'une entrée ne sont relayées que si elles existent, et `silencieux` s'y ajoute :
 * un `toHaveBeenCalledWith(cle, data)` à deux arguments reste vrai pour une entrée sans options.
 */
export function saveManyParSave(save: SaveSimule) {
  return async (changes: ChangementAdmin[], reglages?: { silencieux?: boolean }): Promise<ResultatLot | null> => {
    const updated_at: Record<string, string | null> = {}
    const versions: Record<string, string | null> = {}
    for (const { key, data, options } of changes) {
      const opts = reglages?.silencieux ? { ...options, silencieux: true } : options
      const r = opts === undefined ? await save(key as never, data) : await save(key as never, data, opts as never)
      if (!r) return null
      updated_at[key] = r.updated_at === undefined || r.updated_at === null ? null : String(r.updated_at)
      versions[key] = null
    }
    return { updated_at, versions }
  }
}
