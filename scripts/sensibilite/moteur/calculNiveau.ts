// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Calcul du niveau de sensibilité par le moteur (`gn_sensitivity.sql`), appelé comme une bibliothèque
 * (story `backlog-sensibilite-0` ; cadrage `backlog-diffusion-especes-sensibles.md` §9.2, §9.3).
 *
 * Le MÊME SQL sert la fixture F-calc (`harnais_calcul.ts`) et le lot réel (`calcul_a_blanc.ts`) :
 * ce que la fixture prouve est ce qui tourne sur le lot.
 *
 * Par observation, le moteur est appelé deux fois :
 *   - niveau STRICT : les critères tels quels, comme les déclencheurs de la base d'origine les
 *     passent (STATUT_BIO, OCC_COMPORTEMENT, METH_OBS) ;
 *   - niveau PRUDENT : chaque critère NULL remplacé par TOUTES les valeurs de son type. Le moteur
 *     lit les valeurs du jsonb sans regarder les clés (« no need to check criteria type ») et
 *     garde le maximum des règles qui correspondent : un seul appel vaut donc « appeler pour
 *     chaque valeur possible et garder le maximum » (repli prudent, §9.3).
 *
 * Origine (§9.2) :
 *   - `defaut`              : rien n'a pu être évalué (taxon hors TaxRef, géométrie absente, ou
 *                             identifiant rendu hors du type SENSIBILITE) ; niveau NULL ;
 *   - `non_sensible`        : niveau `0` (aucune règle, ou aucune ne s'applique même en prudent) ;
 *   - `referentiel`         : niveau > 0, identique en strict et en prudent ;
 *   - `referentiel_prudent` : le niveau prudent dépasse le strict ; c'est lui qui est retenu.
 *
 * Un taxon sans aucune règle n'appelle pas le moteur : il rendrait `0` (« aucune règle ⇒ niveau
 * 0 »). Même résultat, sans 2 millions d'appels inutiles.
 *
 * ⚠️ La durée se lit sur `CURRENT_TIMESTAMP` dans le moteur : un niveau calculé vaut pour l'année
 *    civile du calcul. Le recalcul annuel est au cadrage §9.6.
 */
import { COLONNE_CRITERE, CRITERES_MOTEUR } from './moteurVersion'

export const ORIGINES_CALCUL = ['referentiel', 'referentiel_prudent', 'non_sensible', 'defaut'] as const
export type OrigineCalcul = (typeof ORIGINES_CALCUL)[number]

/**
 * Les observations à calculer. Toutes les valeurs passent en paramètres positionnels.
 *   - `tout`                 : toute la synthèse (fixture) ;
 *   - `idSource`             : une source ; `exclureSource` : toutes sauf une (contrôle de fidélité) ;
 *   - `cdRefs`               : ces taxons de référence ;
 *   - `plage`                : `id_synthese` entre deux bornes incluses (tranches parallèles) ;
 *   - `taxonsARegleSeuls`    : seulement les taxons qui ont une règle ;
 *   - `echantillon`          : une observation sur `echantillon` (`id_synthese` modulo).
 */
export type FiltreCalcul =
  | { tout: true }
  | {
      idSource?: number
      exclureSource?: number
      cdRefs?: number[]
      plage?: [number, number]
      taxonsARegleSeuls?: boolean
      echantillon?: number
    }

export interface LigneCalcul {
  id_synthese: number
  unique_id_sinp: string | null
  cd_ref: number | null
  niveau_strict: string | null
  niveau_prudent: string | null
  niveau: string | null
  origine: OrigineCalcul
}

const criteresBruts = CRITERES_MOTEUR.map((c) => `'${c}', s.${COLONNE_CRITERE[c]}`).join(', ')
const elargissements = CRITERES_MOTEUR.map(
  (c) =>
    `CASE WHEN s.${COLONNE_CRITERE[c]} IS NULL THEN COALESCE((SELECT ids FROM toutes WHERE critere = '${c}'), '{}'::jsonb) ELSE '{}'::jsonb END`,
).join('\n           || ')

export function sqlCalculNiveau(filtre: FiltreCalcul): { sql: string; params: unknown[] } {
  const params: unknown[] = []
  const conditions: string[] = []
  const p = (v: unknown) => {
    params.push(v)
    return `$${params.length}`
  }
  if (!('tout' in filtre)) {
    if (filtre.idSource !== undefined) conditions.push(`s.id_source = ${p(filtre.idSource)}`)
    if (filtre.exclureSource !== undefined) conditions.push(`s.id_source <> ${p(filtre.exclureSource)}`)
    if (filtre.cdRefs) conditions.push(`t.cd_ref = ANY(${p(filtre.cdRefs)}::int[])`)
    if (filtre.plage) conditions.push(`s.id_synthese BETWEEN ${p(filtre.plage[0])} AND ${p(filtre.plage[1])}`)
    if (filtre.taxonsARegleSeuls) conditions.push('t.cd_ref IN (SELECT cd_ref FROM regles)')
    if (filtre.echantillon) conditions.push(`s.id_synthese % ${p(filtre.echantillon)} = 0`)
    if (conditions.length === 0) throw new Error('sqlCalculNiveau : filtre vide, passer { tout: true } pour toute la synthèse.')
  }
  const where = conditions.length ? conditions.join(' AND ') : 'TRUE'
  const sql = `
    WITH niveaux AS (
      SELECT n.id_nomenclature, n.cd_nomenclature
        FROM ref_nomenclatures.t_nomenclatures n
        JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type AND b.mnemonique = 'SENSIBILITE'
    ), toutes AS (
      SELECT b.mnemonique AS critere,
             jsonb_object_agg(b.mnemonique || '#' || n.cd_nomenclature, n.id_nomenclature) AS ids
        FROM ref_nomenclatures.t_nomenclatures n
        JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type
       WHERE b.mnemonique IN (${CRITERES_MOTEUR.map((c) => `'${c}'`).join(', ')})
       GROUP BY b.mnemonique
    ), regles AS (
      SELECT DISTINCT cd_ref FROM gn_sensitivity.t_sensitivity_rules_cd_ref
    ), obs AS (
      SELECT s.id_synthese, s.unique_id_sinp, t.cd_ref, s.date_min::date AS date_obs, s.the_geom_local AS geom,
             jsonb_build_object(${criteresBruts}) AS criteres,
             jsonb_build_object(${criteresBruts})
           || ${elargissements} AS criteres_prudents,
             EXISTS (SELECT 1 FROM regles r WHERE r.cd_ref = t.cd_ref) AS taxon_a_regle
        FROM gn_synthese.synthese s
        LEFT JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom
       WHERE ${where}
    ), calc AS (
      SELECT o.id_synthese, o.unique_id_sinp, o.cd_ref, o.geom, o.taxon_a_regle,
             CASE WHEN o.taxon_a_regle AND o.geom IS NOT NULL THEN
               gn_sensitivity.get_id_nomenclature_sensitivity(o.date_obs, o.cd_ref, o.geom, o.criteres) END AS id_strict,
             CASE WHEN o.taxon_a_regle AND o.geom IS NOT NULL THEN
               gn_sensitivity.get_id_nomenclature_sensitivity(o.date_obs, o.cd_ref, o.geom, o.criteres_prudents) END AS id_prudent
        FROM obs o
    ), origine AS (
      SELECT c.id_synthese, c.unique_id_sinp, c.cd_ref,
             ns.cd_nomenclature AS niveau_strict, np.cd_nomenclature AS niveau_prudent,
             CASE
               WHEN c.cd_ref IS NULL OR c.geom IS NULL THEN 'defaut'
               WHEN NOT c.taxon_a_regle THEN 'non_sensible'
               WHEN ns.cd_nomenclature IS NULL OR np.cd_nomenclature IS NULL THEN 'defaut'
               WHEN np.cd_nomenclature = '0' THEN 'non_sensible'
               WHEN np.cd_nomenclature = ns.cd_nomenclature THEN 'referentiel'
               ELSE 'referentiel_prudent'
             END AS origine
        FROM calc c
        LEFT JOIN niveaux ns ON ns.id_nomenclature = c.id_strict
        LEFT JOIN niveaux np ON np.id_nomenclature = c.id_prudent
    )
    SELECT id_synthese, unique_id_sinp, cd_ref, niveau_strict, niveau_prudent,
           CASE origine WHEN 'defaut' THEN NULL WHEN 'non_sensible' THEN '0' ELSE niveau_prudent END AS niveau,
           origine
      FROM origine`
  return { sql, params }
}
