// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le contrat « zonage » (story `backlog-territoires-1-contrat-zonage`, décision D-T1 du cadrage) :
 * types, zones et liens observation × zone, source-neutres, que GeoNature et `mdv` remplissent
 * comme deux adaptateurs.
 *
 * Deux schémas à noms fixes (D1-1) :
 *   zonage     fabrication seule : vues de l'adaptateur, registre des types, liens, publication.
 *              Jamais lu par l'application.
 *   diffusion  ce que l'application lira (stories 4 et 5) : `zonage_type`, `zonage_zone`, à côté
 *              du lien publié `obs_zone_publique`.
 *
 * Ce module fige les colonnes du contrat (le harnais `scripts/sensibilite/harnais_fixture.ts`
 * vérifie que la base les porte exactement, dans cet ordre) et les 7 types historiques, que
 * `scripts/zonage/zonage.sql` recopie dans son bloc `types-historiques` (garde vitest
 * `__tests__/contratZonage.test.ts`). Le registre TS (`territoireConfig.ts`) reste la source des
 * libellés des 7 historiques ; un type de la base prend ceux du registre publié (story
 * `backlog-territoires-5`, `typesTerritoire.ts`).
 *
 * Module pur : aucune lecture de base, de fichier ni de réseau. Documentation : `docs/zonage/contrat.md`.
 */
import {
  TERRITOIRE_CONFIG,
  TERRITOIRE_LABELS,
  TERRITOIRE_LABELS_SINGULAR,
  TERRITOIRE_ORDER,
} from '../territoireConfig'
import { CODES_GRILLE_MAILLE, GRILLE_MAILLE_SERVIE, libelleGrille } from '../grilleMailles'

/** Schéma de fabrication du zonage. Nom fixe sur toute instance, `web` comme `mdv`. */
export const SCHEMA_ZONAGE = 'zonage'

/**
 * Les vues que pose un adaptateur (`adaptateur_web.sql`, `adaptateur_mdv.sql`), colonnes et
 * type `udt_name` dans l'ordre. `id_zone` n'est qu'une clé de jointure, valable dans une
 * génération (elle vaut `id_area` sur les deux adaptateurs) ; l'identité d'une zone est
 * `(code_source, code)` (D1-3). `geom` dans le SRID de la source, unique par base (story
 * `backlog-territoires-9` ; 2154 en `mdv`, D8-5). Aucune colonne `enable` (D-T4).
 * `source_obs_geom` (story `backlog-territoires-2`) : la géométrie de chaque observation, que
 * `scripts/zonage/calculer_liens.sql` rattache aux types que la source ne rattache pas.
 */
export const CONTRAT_ZONAGE_SOURCE = {
  source_zone: [
    ['id_zone', 'int4'],
    ['code_source', 'text'],
    ['code', 'text'],
    ['libelle', 'text'],
    ['geom', 'geometry'],
    ['provenance', 'text'],
  ],
  source_lien: [
    ['id_synthese', 'int4'],
    ['id_zone', 'int4'],
    ['code_source', 'text'],
    ['code', 'text'],
  ],
  source_obs_geom: [
    ['id_synthese', 'int4'],
    ['geom', 'geometry'],
  ],
} as const satisfies Record<string, ReadonlyArray<readonly [string, string]>>

/** Colonnes de `diffusion.zonage_type`, publiée par `zonage.publier()`. */
export const COLONNES_ZONAGE_TYPE = [
  ['id_type', 'text'],
  ['code_source', 'text'],
  ['libelle', 'text'],
  ['libelle_singulier', 'text'],
  ['famille', 'text'],
  ['provenance', 'text'],
  ['nb_zones', 'int4'],
  ['generation', 'text'],
] as const

/**
 * Colonnes de `diffusion.zonage_zone`, publiée par `zonage.publier()`. `geom_cadrage` égale `geom`
 * (D1-9). `part_emprise` (story `backlog-territoires-6`, D6-8, D6-9) : part de la surface de la zone
 * dans l'emprise publiée, de 0 à 1, NULL sans emprise ; ajoutée en fin, comme toute colonne neuve
 * d'une vue redéfinie au même OID, mesurée sur l'ellipsoïde depuis la story `backlog-territoires-9`.
 * `surface_m2` reste un nom réservé, sans colonne (D9-6).
 */
export const COLONNES_ZONAGE_ZONE = [
  ['id_zone', 'int4'],
  ['code_source', 'text'],
  ['code', 'text'],
  ['libelle', 'text'],
  ['geom', 'geometry'],
  ['geom_cadrage', 'geometry'],
  ['provenance', 'text'],
  ['generation', 'text'],
  ['part_emprise', 'float8'],
] as const

/**
 * Colonnes de `diffusion.zonage_part_hors_liens`, publiée par `zonage.publier()` (story
 * `backlog-zones-vides-2-communes`, DZV-1) : la part dans l'emprise des zones de la source SANS lien
 * public, que l'accueil peut montrer « 0 obs. » (`zones_affichees = referentiel`). Seules les zones
 * dont la boîte rencontre celle de l'emprise ont une ligne ; sans emprise publiée, la vue est vide.
 */
export const COLONNES_ZONAGE_PART_HORS_LIENS = [
  ['code_source', 'text'],
  ['code', 'text'],
  ['part_emprise', 'float8'],
] as const

/**
 * Colonnes de `diffusion.zonage_couverture`, publiée par `zonage.publier()` (story
 * `backlog-territoires-2`, D2-5) : `zonage.rattachement` sans ses empreintes, plus `generation` et
 * `a_jour` (la dernière passe du type a vu les observations et les zones d'aujourd'hui ; revue du
 * 2026-10-14). Une ligne par type du profil de rattachement ; aucune ligne quand le profil est vide.
 */
export const COLONNES_ZONAGE_COUVERTURE = [
  ['code_source', 'text'],
  ['provenance', 'text'],
  ['nb_obs', 'int8'],
  ['nb_obs_liees', 'int8'],
  ['nb_obs_sans_lien', 'int8'],
  ['nb_obs_manquantes', 'int8'],
  ['nb_liens', 'int8'],
  ['nb_zones', 'int8'],
  ['duree_s', 'numeric'],
  ['calcule_le', 'timestamptz'],
  ['generation', 'text'],
  ['a_jour', 'bool'],
] as const

/**
 * Provenance du rattachement d'un type (D2-4), fixée au premier passage de `calculer_liens.sql` :
 * `source` si la source porte au moins un lien du type (mesuré, jamais complété), `fabrication`
 * sinon (calculé, dans `zonage.lien_calcule`).
 */
export const PROVENANCES_RATTACHEMENT = ['source', 'fabrication'] as const
export type ProvenanceRattachement = (typeof PROVENANCES_RATTACHEMENT)[number]

/**
 * Les zones que la fabrication déclare elle-même, hors de la source (story
 * `backlog-territoires-3-emprise-instance`, D3-2) : `zonage.zone_declaree`, créée à l'identique par
 * les deux adaptateurs et réunie par eux à `zonage.source_zone` (provenance `declaree`). Les trois
 * dernières colonnes ne sortent pas de la fabrication. `id_zone` est négatif : il ne rencontre
 * jamais un identifiant de la source.
 */
export const COLONNES_ZONE_DECLAREE = [
  ['id_zone', 'int4'],
  ['code_source', 'text'],
  ['code', 'text'],
  ['libelle', 'text'],
  ['geom', 'geometry'],
  ['declaree_depuis', 'text'],
  ['declaree_le', 'timestamptz'],
  ['declaree_par', 'text'],
] as const

/** Provenance d'un type du registre (CHECK de `zonage.type.provenance`). */
export const PROVENANCES_TYPE = ['source', 'declaree'] as const
export type ProvenanceType = (typeof PROVENANCES_TYPE)[number]

/** Familles d'un type (CHECK de `zonage.type.famille`). */
export const FAMILLES_ZONAGE = ['administratif', 'espaces_naturels', 'grille', 'instance'] as const
export type FamilleZonage = (typeof FAMILLES_ZONAGE)[number]

/** Famille des 7 types historiques : une proposition (question 1 de la story), ouverte. */
const FAMILLE_TYPE_HISTORIQUE: Record<string, FamilleZonage> = {
  com: 'administratif',
  znieff: 'espaces_naturels',
  ens: 'espaces_naturels',
  pnr: 'espaces_naturels',
  rnn: 'espaces_naturels',
  epci: 'administratif',
  mailles: 'grille',
}

export interface TypeZonage {
  id_type: string
  code_source: string
  libelle: string
  libelle_singulier: string
  famille: FamilleZonage
  provenance: ProvenanceType
}

/** Les 7 types d'aujourd'hui, dérivés de `territoireConfig.ts`, dans l'ordre du sélecteur. */
export const TYPES_HISTORIQUES: readonly TypeZonage[] = TERRITOIRE_ORDER.map((id) => ({
  id_type: id,
  code_source: TERRITOIRE_CONFIG[id]!.areaTypeCode,
  libelle: TERRITOIRE_LABELS[id],
  libelle_singulier: TERRITOIRE_LABELS_SINGULAR[id],
  famille: FAMILLE_TYPE_HISTORIQUE[id],
  provenance: 'source',
}))

/**
 * Les grilles autres que la grille servie (story `backlog-territoires-7-grilles`, D7-1, D7-2) :
 * chaque taille de maille est un type distinct (D-T8). `scripts/zonage/zonage.sql` les recopie
 * dans son bloc `types-grilles` (garde `__tests__/contratZonage.test.ts`) et ne les inscrit au
 * registre que si la source porte au moins deux zones du code. Tout se DÉRIVE de
 * `grilleMailles.ts`, dans l'ordre des côtés : identifiant = code en minuscules (D4-11), libellés
 * du côté. Inscrite, une grille est « à construire » dans l'admin ; seul l'opérateur la construit,
 * en la mettant au profil (D-T2). `mailles` reste l'identifiant de la grille servie.
 */
export const TYPES_GRILLES: readonly TypeZonage[] = CODES_GRILLE_MAILLE.filter((c) => c !== GRILLE_MAILLE_SERVIE).map((c) => ({
  id_type: c.toLowerCase(),
  code_source: c,
  libelle: libelleGrille(c, 'pluriel'),
  libelle_singulier: libelleGrille(c, 'singulier'),
  famille: 'grille',
  provenance: 'source',
}))

/**
 * Le catalogue des types administratifs et des sites de conservation (story
 * `backlog-territoires-8-types-administratifs`, D8T-1) : départements, régions, schémas de
 * cohérence territoriale, sites des Conservatoires d'espaces naturels. `scripts/zonage/zonage.sql`
 * les recopie dans son bloc `types-catalogue` (garde `__tests__/contratZonage.test.ts`) et ne les
 * inscrit au registre que si la source porte au moins deux zones du code. Inscrit, un type est
 * « à construire » dans l'admin ; seul l'opérateur le construit, en le mettant au profil (D-T2).
 * Aucun type propre à un tenant (D-T17, D8T-5) : un autre code s'inscrit à la main (runbook 12).
 */
export const TYPES_CATALOGUE: readonly TypeZonage[] = [
  { id_type: 'dep', code_source: 'DEP', libelle: 'Départements', libelle_singulier: 'Département', famille: 'administratif', provenance: 'source' },
  { id_type: 'reg', code_source: 'REG', libelle: 'Régions', libelle_singulier: 'Région', famille: 'administratif', provenance: 'source' },
  {
    id_type: 'scot',
    code_source: 'SCOT',
    libelle: 'Schémas de cohérence territoriale',
    libelle_singulier: 'Schéma de cohérence territoriale',
    famille: 'administratif',
    provenance: 'source',
  },
  {
    id_type: 'scen',
    code_source: 'SCEN',
    libelle: 'Sites des Conservatoires d’espaces naturels',
    libelle_singulier: 'Site d’un Conservatoire d’espaces naturels',
    famille: 'espaces_naturels',
    provenance: 'source',
  },
]

/**
 * L'emprise de l'instance (story `backlog-territoires-3-emprise-instance`, D3-1) : l'unique zone
 * d'un type de famille `instance`, déclarée par `scripts/zonage/declarer_emprise.sql` depuis des
 * zones de la source. Le type n'est inscrit au registre que par la déclaration, jamais par le bloc
 * `types-historiques`, et un type de famille `instance` n'est jamais proposé (chevron, admin des
 * types) ni construit par la VM générique (D-T10).
 */
export const TYPE_EMPRISE = {
  id_type: 'emprise',
  code_source: 'EMPRISE',
  libelle: 'Territoire de l’observatoire',
  libelle_singulier: 'Territoire de l’observatoire',
  famille: 'instance',
  provenance: 'declaree',
} as const satisfies TypeZonage

/** Code et clé de jointure de l'unique zone d'emprise. */
export const ZONE_EMPRISE = { code: 'INSTANCE', id_zone: -1 } as const
