// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import pool from '@/lib/db'
import { PARAMS_BARRIERE_SOURCE, SQL_BARRIERE_SOURCE, etatBarriere, type EtatBarriereSource } from '@/lib/barriereSource'

/**
 * Lecture de l'état de la barrière de la source pour l'admin (story `backlog-sensibilite-6a`,
 * AC6). Bornée : une base lente ou absente rend `indisponible`, jamais une page admin bloquée.
 * `/api/health` joue la même requête par son propre `withTimeout`.
 */
export async function lireBarriereSource(delaiMs = 2000): Promise<EtatBarriereSource> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  const delai = new Promise<null>((resoudre) => {
    minuteur = setTimeout(() => resoudre(null), delaiMs)
  })
  try {
    const res = await Promise.race([
      Promise.resolve()
        .then(() => pool.query(SQL_BARRIERE_SOURCE, [...PARAMS_BARRIERE_SOURCE]))
        .catch(() => null),
      delai,
    ])
    return etatBarriere(res)
  } finally {
    if (minuteur !== undefined) clearTimeout(minuteur)
  }
}
