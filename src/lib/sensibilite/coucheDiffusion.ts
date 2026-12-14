// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que l'application peut lire de la couche de diffusion (story `backlog-sensibilite-3`).
 *
 * La couche vit dans deux schémas à noms fixes (décision D-R8) : `sensi` (fabrication, jamais lu
 * par l'application) et `diffusion` (lu par l'application). Ce module fige la surface lisible :
 * les objets de `diffusion` et la liste blanche des colonnes de `diffusion.obs_diffusion`. Le
 * harnais (`scripts/sensibilite/harnais_fixture.ts`) vérifie que la base porte exactement ces
 * colonnes, dans cet ordre.
 *
 * Module pur, sans dépendance Node. SQL de la couche : `scripts/sensibilite/couche_diffusion.sql`
 * (le cœur) et un adaptateur (`adaptateur_web.sql` ou `adaptateur_mdv.sql`).
 * Documentation : `docs/diffusion/couche.md`.
 */

/** Schéma lu par l'application. Nom fixe sur toute instance, `web` comme `mdv`. */
export const SCHEMA_DIFFUSION = 'diffusion'

/**
 * Les objets de `diffusion`, seuls noms acceptés par `diffusion()` (`src/lib/dbSchema.ts`).
 * `zonage_type` et `zonage_zone` : le zonage publié (story `backlog-territoires-1`,
 * `src/lib/zonage/contratZonage.ts`) ; premier lecteur de `zonage_zone` : la boîte de cadrage de
 * l'emprise (`src/lib/zonage/cadrageEmprise.ts`, story `backlog-territoires-3`), `zonage_type`
 * sans lecteur avant la story 4. `zonage_couverture` : la
 * couverture du rattachement (story `backlog-territoires-2`), sans lecteur avant la story 5.
 * `zonage_part_hors_liens` : la part dans l'emprise des zones sans lien public (story
 * `backlog-zones-vides-2-communes`), lue par le filtre des zones vides de l'accueil
 * (`sqlFiltreEmpriseAvecVides`, `src/lib/seuilEmprise.ts`).
 */
export const OBJETS_DIFFUSION = [
  'obs_diffusion',
  'obs_zone_publique',
  'unite_zone',
  'resume_couche',
  'zonage_type',
  'zonage_zone',
  'zonage_couverture',
  'zonage_part_hors_liens',
] as const

export type ObjetDiffusion = (typeof OBJETS_DIFFUSION)[number]

/**
 * Colonnes de `diffusion.obs_diffusion`, dans l'ordre de la vue. Ce qui localise (géométries,
 * identifiant SINP, identifiant à la source, lieu-dit, altitudes, commentaire) vaut NULL pour
 * tout grain autre que `precis` (D-R15). Ni observateur, ni origine du niveau.
 */
export const COLONNES_OBS_DIFFUSION = [
  'id_synthese',
  'id_source',
  'cd_nom',
  'cd_ref',
  'date_min',
  'date_max',
  'statut_observation',
  'statut_validation',
  'sensi_grain',
  'unite_type_code',
  'unite_area_code',
  'geom',
  'geom_point',
  'unique_id_sinp',
  'id_obs_source',
  'lieu_dit',
  'altitude_min',
  'altitude_max',
  'commentaire',
  'generation',
] as const

/** Les colonnes qui localisent : NULL hors du grain `precis`. */
export const COLONNES_LOCALISANTES = [
  'geom',
  'geom_point',
  'unique_id_sinp',
  'id_obs_source',
  'lieu_dit',
  'altitude_min',
  'altitude_max',
  'commentaire',
] as const satisfies ReadonlyArray<(typeof COLONNES_OBS_DIFFUSION)[number]>

/** Colonnes de `diffusion.obs_zone_publique`, dans l'ordre de la vue. */
export const COLONNES_OBS_ZONE_PUBLIQUE = [
  'id_synthese',
  'id_source',
  'cd_nom',
  'cd_ref',
  'date_min',
  'date_max',
  'statut_observation',
  'statut_validation',
  'sensi_grain',
  'zone_id_area',
  'zone_type_code',
  'zone_area_code',
  'appartenance',
  // Story backlog-sensibilite-7 : la zone contient-elle l'unité entière ? NULL pour `exacte`.
  'unite_contenue',
] as const

/**
 * Origine du niveau d'une observation (`sensi.obs_sensibilite.sensi_origine`, cadrage §9.2 revu) :
 *   moteur_base                           un moteur a tourné dans la base source
 *   referentiel, referentiel_prudent,
 *   non_sensible                          niveau calculé par le moteur (story 0), repris tel quel
 *   source                                le floutage déjà fait par la source a relevé le grain
 *   declaration_ne_pas_diffuser,
 *   declaration_diffuser_au_precis,
 *   declaration_publique_deja_diffusable  niveau vide, traité selon la déclaration de la source
 *   non_declaree                          source sans déclaration : non diffusée
 *   code_inconnu                          code de sensibilité hors correspondance : non diffusée
 *   defaut                                aucune règle n'a pu s'appliquer (niveau calculé absent
 *                                         ou en défaut) : non diffusée, c'est un bug à chiffrer
 * L'escalade géométrique n'est pas une origine : colonne `escalade` à part.
 */
export const ORIGINES = [
  'moteur_base',
  'referentiel',
  'referentiel_prudent',
  'non_sensible',
  'source',
  'declaration_ne_pas_diffuser',
  'declaration_diffuser_au_precis',
  'declaration_publique_deja_diffusable',
  'non_declaree',
  'code_inconnu',
  'defaut',
] as const

export type Origine = (typeof ORIGINES)[number]

/** Traitements d'une source sans niveau (`sensi.declaration_source.traitement`, D-R5). */
export const TRAITEMENTS_DECLARATION = [
  'ne_pas_diffuser',
  'diffuser_au_precis',
  'publique_deja_diffusable',
  'niveau_calcule',
] as const

/**
 * Contrat d'un adaptateur (story `backlog-sensibilite-8`, D-R10, D8-1) : les trois vues de `sensi`
 * que le cœur lit, avec leurs colonnes et le type `udt_name` de chacune, dans l'ordre
 * (`information_schema.columns`, `ordinal_position`). Relevé sur l'adaptateur `web` joué ; le
 * harnais vérifie que `adaptateur_web.sql` et `adaptateur_mdv.sql` le rendent exactement.
 * Géométries : `geom` dans le SRID de la source, unique par base, métrique ou non (story
 * `backlog-territoires-9` : les grandeurs se mesurent sur l'ellipsoïde, `docs/diffusion/couche.md`
 * § Surfaces et distances), `geom_point` en 4326.
 */
export const CONTRAT_ADAPTATEUR = {
  source_obs: [
    ['id_synthese', 'int4'],
    ['unique_id_sinp', 'uuid'],
    ['id_source', 'int4'],
    ['id_obs_source', 'text'],
    ['cd_nom', 'int4'],
    ['cd_ref', 'int4'],
    ['date_min', 'timestamp'],
    ['date_max', 'timestamp'],
    ['niveau_source_renseigne', 'bool'],
    ['niveau_source', 'text'],
    ['statut_observation', 'text'],
    ['statut_validation', 'text'],
    ['geom', 'geometry'],
    ['geom_point', 'geometry'],
    ['precision_m', 'int4'],
    ['lieu_dit', 'text'],
    ['altitude_min', 'int4'],
    ['altitude_max', 'int4'],
    ['commentaire', 'text'],
  ],
  source_obs_zone: [
    ['id_synthese', 'int4'],
    ['id_area', 'int4'],
    ['type_code', 'text'],
    ['area_code', 'text'],
  ],
  source_unites: [
    ['id_area', 'int4'],
    ['type_code', 'text'],
    ['area_code', 'text'],
    ['geom', 'geometry'],
    ['enable', 'bool'],
  ],
} as const satisfies Record<string, ReadonlyArray<readonly [string, string]>>

export type VueContrat = keyof typeof CONTRAT_ADAPTATEUR
