// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vm } from './dbSchema'

/**
 * Dernière bascule des VMs (story `backlog-sensibilite-4`, AC5) : la ligne la plus récente de
 * `journal_bascule_vms`, écrite par `scripts/refresh_all_web_mv.sql` à chaque passage.
 *
 * ⛔ **Informatif seulement**, comme `barriere_source` : affiché dans `/api/health`, jamais dans le
 * score de santé ni dans le code HTTP (INV-005, Coolify redémarrerait le conteneur en boucle). Une
 * bascule refusée laisse les VMs précédentes servies : l'instance est saine, elle est en retard.
 *
 * Aucun agrégat dans la requête (anneau 1 de la concordance, leçon de la story 6a) : la ligne
 * se lit telle quelle, les contrôles non verts se nomment ici, en TypeScript.
 */
export const SQL_JOURNAL_BASCULE = `SELECT generation, debut, fin, verdict, controles
  FROM ${vm('journal_bascule_vms')}
 ORDER BY id DESC
 LIMIT 1`

export type EtatBasculeVms =
  | 'ok'
  | 'refusee'
  | 'inconclusive'
  /** `fin` vide : passage en cours, ou interrompu (avant la sonde, ou après elle : lire le log). */
  | 'en_cours_ou_interrompue'
  /** Journal vide : aucune bascule jouée sur cette instance. */
  | 'aucune'
  /** Table absente (instance d'avant la story, `42P01`), délai dépassé ou réponse illisible. */
  | 'indisponible'

export interface BasculeVms {
  etat: EtatBasculeVms
  generation: string | null
  debut: string | null
  fin: string | null
  /** Contrôles dont l'état n'est ni `ok` ni `sans_objet` : ce qui a refusé ou laissé un doute. */
  controles_non_verts: string[]
}

export const BASCULE_INDISPONIBLE: BasculeVms = {
  etat: 'indisponible',
  generation: null,
  debut: null,
  fin: null,
  controles_non_verts: [],
}

const iso = (v: unknown): string | null => {
  if (v instanceof Date) return v.toISOString()
  return typeof v === 'string' ? v : null
}

/** L'état de la dernière bascule, depuis la réponse de `SQL_JOURNAL_BASCULE` (ou `null`). Pur. */
export function etatBascule(res: { rows?: unknown[] } | null | undefined): BasculeVms {
  if (!res || !Array.isArray(res.rows)) return BASCULE_INDISPONIBLE
  const ligne = res.rows[0] as Record<string, unknown> | undefined
  if (!ligne) return { ...BASCULE_INDISPONIBLE, etat: 'aucune' }
  const verdict = ligne.verdict
  const controles = (ligne.controles && typeof ligne.controles === 'object' ? ligne.controles : {}) as Record<string, unknown>
  const nonVerts = Object.entries(controles)
    .filter(([, c]) => {
      const e = (c as { etat?: unknown } | null)?.etat
      return typeof e === 'string' && e !== 'ok' && e !== 'sans_objet'
    })
    .map(([k]) => k)
    .sort()
  let etat: EtatBasculeVms
  // Le script écrit `fin` en dernière instruction : un verdict `ok`/`inconclusive` sans `fin` est un passage
  // encore en cours, ou tombé APRÈS la sonde (assertion, droits du compte application) : jamais « ok ».
  if ((verdict === 'ok' || verdict === 'inconclusive') && !ligne.fin) etat = 'en_cours_ou_interrompue'
  else if (verdict === 'ok' || verdict === 'refusee' || verdict === 'inconclusive') etat = verdict
  else if (verdict === null || verdict === undefined) etat = ligne.fin ? 'indisponible' : 'en_cours_ou_interrompue'
  else etat = 'indisponible'
  return {
    etat,
    generation: typeof ligne.generation === 'string' ? ligne.generation : null,
    debut: iso(ligne.debut),
    fin: iso(ligne.fin),
    controles_non_verts: nonVerts,
  }
}
