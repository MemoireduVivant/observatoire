// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import pool from '@/lib/db'
import { SQL_RESUME_COUCHE, etatResume, type EtatResumeCouche } from './resumeCouche'

/**
 * Lecture du résumé de la dernière construction de la couche pour l'admin (story
 * `backlog-sensibilite-8`, AC3). Bornée : une base lente rend `indisponible`, jamais une page admin
 * bloquée. Table absente (42P01, couche jamais définie) : `absente`. Jamais dans `/api/health`.
 */
export async function lireResumeCouche(delaiMs = 2000): Promise<EtatResumeCouche> {
  let minuteur: ReturnType<typeof setTimeout> | undefined
  const delai = new Promise<null>((resoudre) => {
    minuteur = setTimeout(() => resoudre(null), delaiMs)
  })
  try {
    const res = await Promise.race([
      Promise.resolve()
        .then(() => pool.query(SQL_RESUME_COUCHE))
        .catch((e: { code?: string }) => (e?.code === '42P01' ? { rows: [] } : null)),
      delai,
    ])
    return etatResume(res)
  } finally {
    if (minuteur !== undefined) clearTimeout(minuteur)
  }
}
