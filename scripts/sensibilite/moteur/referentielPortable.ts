// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le référentiel de sensibilité sous forme portable (story `backlog-sensibilite-0`, AC0).
 *
 * Entre deux bases, un identifiant ne veut rien dire : `id_nomenclature`, `id_area` et `id_type`
 * changent d'une base à l'autre. Le référentiel voyage donc par clés portables :
 *   - niveau  : `cd_nomenclature` du type SENSIBILITE ;
 *   - critère : (mnémonique du type, `cd_nomenclature`) ;
 *   - zone    : (`type_code`, `area_code`).
 * `id_sensitivity` est gardé tel quel : il n'est qu'une clé interne au référentiel, et il permet de
 * retrouver une règle dans la base d'origine.
 *
 * Une clé qui ne se résout pas sur la cible fait échouer l'installation : sans zone, une règle
 * vaudrait partout ; sans critère, elle s'appliquerait sans condition.
 */
import { sha256 } from './moteurVersion'

export interface RegleP {
  id_sensitivity: number
  cd_nom: number
  nom_cite: string | null
  niveau: string
  sensitivity_duration: number
  sensitivity_territory: string | null
  id_territory: string | null
  date_min: string | null
  date_max: string | null
  source: string | null
  comments: string | null
  meta_create_date: string | null
  meta_update_date: string | null
}

export interface ZoneP {
  id_sensitivity: number
  type_code: string
  area_code: string
}

export interface CritereP {
  id_sensitivity: number
  type: string
  cd_nomenclature: string
}

export interface TypeZoneP {
  niveau: string
  type_code: string
}

export interface ReferentielPortable {
  regles: RegleP[]
  zones: ZoneP[]
  criteres: CritereP[]
  typesZone: TypeZoneP[]
}

/** Règles ACTIVES seulement : la vue du moteur ne lit que celles-là. */
export const SQL_SOURCE_REGLES = `
  SELECT r.id_sensitivity, r.cd_nom, r.nom_cite, n.cd_nomenclature AS niveau, r.sensitivity_duration,
         r.sensitivity_territory, r.id_territory, r.date_min::text AS date_min, r.date_max::text AS date_max,
         r.source, r.comments, r.meta_create_date::text AS meta_create_date,
         r.meta_update_date::text AS meta_update_date
    FROM gn_sensitivity.t_sensitivity_rules r
    JOIN ref_nomenclatures.t_nomenclatures n ON n.id_nomenclature = r.id_nomenclature_sensitivity
    JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type AND b.mnemonique = 'SENSIBILITE'
   WHERE r.active IS TRUE`

export const SQL_SOURCE_NB_REGLES_ACTIVES = `SELECT count(*)::int AS n FROM gn_sensitivity.t_sensitivity_rules WHERE active IS TRUE`

export const SQL_SOURCE_ZONES = `
  SELECT c.id_sensitivity, t.type_code, a.area_code
    FROM gn_sensitivity.cor_sensitivity_area c
    JOIN gn_sensitivity.t_sensitivity_rules r ON r.id_sensitivity = c.id_sensitivity AND r.active IS TRUE
    JOIN ref_geo.l_areas a ON a.id_area = c.id_area
    JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type`

export const SQL_SOURCE_NB_ZONES = `
  SELECT count(*)::int AS n FROM gn_sensitivity.cor_sensitivity_area c
    JOIN gn_sensitivity.t_sensitivity_rules r ON r.id_sensitivity = c.id_sensitivity AND r.active IS TRUE`

/**
 * Le type d'un critère est celui de SA nomenclature, et doit égaler `id_type_nomenclature` :
 * une ligne incohérente est écartée par la jointure, donc comptée en moins, donc refusée.
 */
export const SQL_SOURCE_CRITERES = `
  SELECT c.id_sensitivity, b.mnemonique AS type, n.cd_nomenclature
    FROM gn_sensitivity.cor_sensitivity_criteria c
    JOIN gn_sensitivity.t_sensitivity_rules r ON r.id_sensitivity = c.id_sensitivity AND r.active IS TRUE
    JOIN ref_nomenclatures.t_nomenclatures n ON n.id_nomenclature = c.id_criteria
    JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type AND b.id_type = c.id_type_nomenclature`

export const SQL_SOURCE_NB_CRITERES = `
  SELECT count(*)::int AS n FROM gn_sensitivity.cor_sensitivity_criteria c
    JOIN gn_sensitivity.t_sensitivity_rules r ON r.id_sensitivity = c.id_sensitivity AND r.active IS TRUE`

export const SQL_SOURCE_TYPES_ZONE = `
  SELECT n.cd_nomenclature AS niveau, t.type_code
    FROM gn_sensitivity.cor_sensitivity_area_type c
    JOIN ref_nomenclatures.t_nomenclatures n ON n.id_nomenclature = c.id_nomenclature_sensitivity
    JOIN ref_geo.bib_areas_types t ON t.id_type = c.id_area_type`

function trier<T>(lignes: T[]): T[] {
  return lignes.map((l) => JSON.stringify(l, Object.keys(l as object).sort())).sort() as unknown as T[]
}

/** Empreinte indépendante de l'ordre des lignes et des clés. */
export function empreinteReferentiel(ref: ReferentielPortable): string {
  return sha256(
    JSON.stringify({
      regles: trier(ref.regles),
      zones: trier(ref.zones),
      criteres: trier(ref.criteres),
      typesZone: trier(ref.typesZone),
    }),
  )
}

/** Version lisible : les sources des règles, leur nombre, la dernière mise à jour, l'empreinte. */
export function versionReferentiel(ref: ReferentielPortable): string {
  const sources = [...new Set(ref.regles.map((r) => r.source ?? '(sans source)'))].sort()
  const majs = ref.regles.map((r) => r.meta_update_date ?? r.meta_create_date ?? '').filter(Boolean).sort()
  const derniere = majs.length ? majs[majs.length - 1].slice(0, 10) : 'inconnue'
  return `${ref.regles.length} règles actives, mise à jour ${derniere}, sha256:${empreinteReferentiel(ref).slice(0, 12)} ; sources : ${sources.join(' | ')}`
}
