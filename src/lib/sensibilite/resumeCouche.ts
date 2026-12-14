// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Déclarations des sources, telles que la dernière construction de la couche les a lues (story
 * `backlog-sensibilite-8`, AC3). Module pur : la requête, la lecture de sa réponse, les libellés.
 * Lecture bornée côté serveur : `resumeCoucheServeur.ts`. Affichage : la carte en lecture seule
 * `src/app/admin/securite/CarteDeclarationsSources.tsx`.
 *
 * ⛔ Informatif seulement : jamais dans `/api/health` (INV-005). Rien ici ne bloque une
 * construction ni une source (D-R3, la déclaration appartient au gestionnaire).
 */
import { diffusion } from '@/lib/dbSchema'
import { TRAITEMENTS_DECLARATION } from './coucheDiffusion'

/** La dernière construction (une ligne par construction, `generation` en clé). */
export const SQL_RESUME_COUCHE = `SELECT calcule_le, resume FROM ${diffusion('resume_couche')} ORDER BY calcule_le DESC LIMIT 1`

export type Traitement = (typeof TRAITEMENTS_DECLARATION)[number]

/** Ce que la déclaration fait d'une observation sans niveau, en mots d'administrateur. */
export const LIBELLES_TRAITEMENT: Record<Traitement, string> = {
  ne_pas_diffuser: 'Observations sans niveau non diffusées',
  diffuser_au_precis: 'Observations sans niveau diffusées au point',
  publique_deja_diffusable: 'Données déjà publiques, diffusées telles quelles',
  niveau_calcule: 'Niveau calculé par l’observatoire',
}

export interface SourceResume {
  /** Identifiant de la source ; `null` : observations d'une source non inscrite. */
  idSource: number | null
  /** Traitement déclaré, `null` : la source n'est pas déclarée. */
  traitement: Traitement | null
  /** Observations non diffusées faute de déclaration (0 pour une source déclarée). */
  nonDiffusees: number
}

export type EtatResumeCouche =
  | { etat: 'ok'; calculeLe: Date; sources: SourceResume[] }
  | { etat: 'absente' }
  | { etat: 'indisponible' }

const estTraitement = (t: unknown): t is Traitement => (TRAITEMENTS_DECLARATION as readonly unknown[]).includes(t)

/**
 * `absente` : table vide (aucune construction). `indisponible` : réponse illisible. Une table
 * absente (42P01) se traduit en réponse vide par le lecteur serveur.
 */
export function etatResume(res: { rows?: unknown[] } | null | undefined): EtatResumeCouche {
  if (!res || !Array.isArray(res.rows)) return { etat: 'indisponible' }
  const ligne = res.rows[0] as { calcule_le?: unknown; resume?: unknown } | undefined
  if (!ligne) return { etat: 'absente' }
  const resume = ligne.resume as { declarations?: unknown; sources_non_declarees?: unknown } | null
  const calculeLe = ligne.calcule_le instanceof Date ? ligne.calcule_le : new Date(String(ligne.calcule_le))
  if (!resume || typeof resume !== 'object' || Number.isNaN(calculeLe.getTime())) return { etat: 'indisponible' }

  const declarations = (resume.declarations ?? {}) as Record<string, unknown>
  const nonDeclarees = (resume.sources_non_declarees ?? {}) as Record<string, unknown>
  const sources: SourceResume[] = []
  for (const [cle, traitement] of Object.entries(declarations)) {
    const id = Number(cle)
    if (Number.isInteger(id) && estTraitement(traitement)) sources.push({ idSource: id, traitement, nonDiffusees: 0 })
  }
  for (const [cle, n] of Object.entries(nonDeclarees)) {
    const id = cle === 'non_inscrite' ? null : Number(cle)
    if (id !== null && !Number.isInteger(id)) continue
    sources.push({ idSource: id, traitement: null, nonDiffusees: Number(n) || 0 })
  }
  // Les sources numérotées dans l'ordre, la source non inscrite en dernier.
  sources.sort((a, b) => (a.idSource ?? Number.MAX_SAFE_INTEGER) - (b.idSource ?? Number.MAX_SAFE_INTEGER))
  return { etat: 'ok', calculeLe, sources }
}
