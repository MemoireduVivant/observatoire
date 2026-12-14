// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Version figée du moteur de sensibilité (story `backlog-sensibilite-0`, AC0).
 *
 * Le moteur est celui de Picardie Nature, à l'identique (`gn_sensitivity.sql`). Sa version est
 * l'empreinte SHA-256 du corps de `get_id_nomenclature_sensitivity` (`pg_proc.prosrc`), relu sur
 * sa base le 2026-10-07. L'installation refuse une source dont le corps a une autre empreinte :
 * appeler un autre moteur, c'est diffuser autrement que Picardie Nature sans le savoir.
 *
 * Partagé par l'installation, le calcul, le harnais F-calc et leurs tests.
 */
import { createHash } from 'node:crypto'
import path from 'node:path'

export const FICHIER_MOTEUR = path.resolve(__dirname, 'gn_sensitivity.sql')

/** `sha256(pg_proc.prosrc)` de `gn_sensitivity.get_id_nomenclature_sensitivity`, base de Picardie Nature, 2026-10-07. */
export const MOTEUR_PROSRC_SHA256 = '7531dea3ca483bcc58276e98cc84e8eac2306418d3da9f842c026b86a03eb922'

export const MOTEUR_VERSION = `gn_sensitivity Picardie Nature (GeoNature adapté, critère METH_OBS, sans descente aux fils), prosrc sha256:${MOTEUR_PROSRC_SHA256.slice(0, 12)}`

/**
 * Les critères que les déclencheurs de Picardie Nature passent au moteur, dans leur ordre. Le
 * calcul les passe à l'identique ; l'installation vérifie que la source les passe encore.
 */
export const CRITERES_MOTEUR = ['STATUT_BIO', 'OCC_COMPORTEMENT', 'METH_OBS'] as const
export type CritereMoteur = (typeof CRITERES_MOTEUR)[number]

/** Colonne de `gn_synthese.synthese` qui porte chaque critère. */
export const COLONNE_CRITERE: Record<CritereMoteur, string> = {
  STATUT_BIO: 'id_nomenclature_bio_status',
  OCC_COMPORTEMENT: 'id_nomenclature_behaviour',
  METH_OBS: 'id_nomenclature_obs_technique',
}

export function sha256(texte: string): string {
  return createHash('sha256').update(texte, 'utf8').digest('hex')
}

/** Le corps de la fonction tel qu'il est écrit dans `gn_sensitivity.sql`, entre ses `$function$`. */
export function corpsFonctionMoteur(sql: string): string {
  const m = sql.match(/get_id_nomenclature_sensitivity\([^)]*\)[\s\S]*?AS \$function\$([\s\S]*?)\$function\$;/)
  if (!m) throw new Error('gn_sensitivity.sql : corps de get_id_nomenclature_sensitivity introuvable.')
  return m[1]
}

/**
 * Forme comparable d'une définition de vue : `pg_get_viewdef` ne met pas en page de la même façon
 * d'une version de PostgreSQL à l'autre (parenthèses autour des jointures et du WHERE, retours à
 * la ligne). On retire les parenthèses, le point-virgule final, et on réduit les espaces.
 */
export function normaliserDefinitionVue(def: string): string {
  return def
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/;\s*$/, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .trim()
}

/** Les clés de critère qu'un déclencheur passe à `jsonb_build_object('CLE', id_nomenclature_…)`. */
export function criteresPassesParDeclencheur(def: string): string[] {
  return [...def.matchAll(/'([A-Z_]+)'\s*,\s*(?:\w+\.)?id_nomenclature_\w+/g)].map((m) => m[1])
}
