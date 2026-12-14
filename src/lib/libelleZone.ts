// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-communes-homonymes-departement` (AC2) : le libellé d'une zone dont le nom existe
 * plusieurs fois dans le référentiel de l'instance, « Abancourt (Nord) » et « Abancourt (Oise) ».
 *
 * Noyau pur. Les faits viennent de `vm('zones_referentiel')` (`scripts/create_web_zones_referentiel.sql`) :
 * l'ambiguïté se calcule sur TOUT le référentiel du type, jamais sur les zones observées, sinon le
 * libellé d'Abancourt (Nord) changerait le jour où Abancourt (Oise) reçoit sa première observation.
 *
 * ⛔ Le département n'est JAMAIS déduit du code (`code.slice(0, 2)`) : faux pour les DOM, et un code
 *    belge (NIS 57081) donnerait « Moselle » sans erreur. Sans département connu, le code départage.
 */

export interface FaitsLibelleZone {
  nom: string | null | undefined
  /** Département du point intérieur de la zone, `null` si le référentiel n'en couvre pas la zone. */
  depNom?: string | null
  /** Le nom existe plusieurs fois dans le référentiel du type. */
  nomAmbigu?: boolean | null
  /** Le nom existe plusieurs fois dans le même département : le département ne suffit pas. */
  depAmbigu?: boolean | null
  code: string | null | undefined
}

const plein = (s: string | null | undefined): string | null => {
  const t = s?.trim()
  return t ? t : null
}

export function libelleZone({ nom, depNom, nomAmbigu, depAmbigu, code }: FaitsLibelleZone): string {
  const n = plein(nom)
  const c = plein(code)
  if (!n) return c ?? ''
  if (!nomAmbigu) return n

  const d = plein(depNom)
  const precisions = d ? (depAmbigu && c ? [d, c] : [d]) : c ? [c] : []
  return precisions.length ? `${n} (${precisions.join(', ')})` : n
}
