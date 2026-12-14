-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Couche de diffusion et contrat zonage : l'adaptateur `mdv`, base alimentée par `mdv-pipeline`
-- (stories backlog-sensibilite-8 et backlog-territoires-1). Minimal : il ne calcule aucun niveau. Une observation suit la
-- déclaration de sa source (D-R5) et le plancher `sensi.grain_declare_source` (D-R10).
--
-- Joué APRÈS le cœur (`couche_diffusion.sql`) et AVANT `scripts/zonage/zonage.sql` (ordre de jeu
-- D1-2, `docs/zonage/contrat.md`) :
--   psql -v ON_ERROR_STOP=1 -X -f couche_diffusion.sql -f adaptateur_mdv.sql -f ../zonage/zonage.sql
-- Jamais avec `adaptateur_web.sql` sur la même base : un seul adaptateur par base (D8-1).
-- À rejouer après chaque import de `mdv-pipeline` : il inscrit les sources nouvelles au registre.
--
-- Compte : celui qui possède `mdv.ref_geo` (sur une base `mdv`, le compte de `mdv-pipeline`, qui
-- est le compte de fabrication) : l'index d'expression ci-dessous ne se pose que par le
-- propriétaire de la table.
--
-- Contrat : cinq vues posées ici (`sensi.source_obs`, `zonage.source_zone`, `zonage.source_lien`,
-- `zonage.source_obs_geom`, `sensi.source_unites`), la table `zonage.zone_declaree` (zones
-- déclarées par la fabrication, réunies à `zonage.source_zone`, story backlog-territoires-3) et
-- `sensi.source_obs_zone`, posée par
-- `zonage.sql` sur `zonage.lien`. Les
-- colonnes, leurs types et leur ordre égalent `CONTRAT_ADAPTATEUR`
-- (`src/lib/sensibilite/coucheDiffusion.ts`) et `CONTRAT_ZONAGE_SOURCE`
-- (`src/lib/zonage/contratZonage.ts`), vérifiées par le harnais. D'où les casts : le DDL de
-- `mdv-pipeline` (`sql/01_schema.sql`, commit 9ce7bd2) porte des `bigint`, des dates et du 4326.
--
-- Décisions (story 8) :
--   D8-2  la déclaration reste par `id_source` entier : un registre donne à chaque `source` texte un
--         identifiant stable, jamais renuméroté.
--   D8-3  une observation d'une source non inscrite (importée après le dernier passage de ce
--         fichier) a `id_source` NULL : sans déclaration, elle n'est pas diffusée.
--   D8-4  identifiants castés en `integer` : un dépassement lève à la construction, la couche
--         précédente reste servie.
--   D8-5  SRID métrique 2154 en dur (le cœur calcule en mètres) ; `mdv-pipeline` ne charge que la
--         métropole.
--   D8-6  `is_sensitive = true` ne diffuse jamais : niveau renseigné mais sans code, que le cœur
--         traite en `code_inconnu`, quelle que soit la déclaration.
--   D8-7  pas d'identifiant SINP : une source déclarée `niveau_calcule` donne `defaut` partout.
--
-- Aucun nom GeoNature (`gn_synthese`, `ref_nomenclatures`, `ref_geo`, `taxonomie`) : `mdv` stocke
-- déjà le `cd_ref`. Idempotent ; une seule lecture de l'horloge, `inscrite_le` du registre.

-- ── Registre des sources (D8-2) ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sensi.source_mdv (
  id_source integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source text NOT NULL UNIQUE,
  inscrite_le timestamptz NOT NULL
);

INSERT INTO sensi.source_mdv (source, inscrite_le)
SELECT DISTINCT o.source, now() AS inscrite_le
  FROM mdv.observation o
 ORDER BY o.source
ON CONFLICT (source) DO NOTHING;

-- ── Index d'expression (D8-5) ───────────────────────────────────────────────────────────────
-- Sert la recherche de l'unité et la VM `unite_zone` sur le `ref_geo` national. L'expression doit
-- être EXACTEMENT celle de `zonage.source_zone` (que `sensi.source_unites` relit), sinon l'index
-- ne sert pas.

CREATE INDEX IF NOT EXISTS ref_geo_geom_2154_idx ON mdv.ref_geo USING gist (ST_Transform(geom, 2154));

-- Même patron pour les observations : la passe de `scripts/zonage/calculer_liens.sql` (story
-- backlog-territoires-2) cherche, zone par zone, les observations qu'elle intersecte. L'expression
-- doit être EXACTEMENT celle de `zonage.source_obs_geom`.
CREATE INDEX IF NOT EXISTS observation_geom_2154_idx ON mdv.observation USING gist (ST_Transform(geom, 2154));

-- ── Les vues de contrat ─────────────────────────────────────────────────────────────────────

CREATE SCHEMA IF NOT EXISTS zonage;

-- Le SRID des zones de la source (story backlog-territoires-9) : le 2154 des vues de cet adaptateur
-- (D8-5). Il passe en 4326 avec elles quand `mdv-pipeline` chargera autre chose que la métropole.
CREATE OR REPLACE FUNCTION zonage.srid_source()
RETURNS integer
LANGUAGE sql IMMUTABLE AS $$ SELECT 2154 $$;

-- ── Zones déclarées par la fabrication (story backlog-territoires-3, D3-2) ───────────────────
-- Les zones que la fabrication déclare elle-même, hors de la source : l'emprise de l'instance,
-- posée par `scripts/zonage/declarer_emprise.sql`. Bloc écrit à l'identique dans les deux
-- adaptateurs (garde vitest `contratZonage.test.ts`) : la table naît ici parce que
-- `zonage.source_zone` la réunit à la source (provenance `declaree`), et qu'une vue ne se crée
-- pas sur une relation absente. Tous les lecteurs du contrat (calcul des liens, empreintes,
-- publication, couche par `sensi.source_unites`) la voient ainsi sans changer une ligne.
-- `id_zone` est négatif : il ne rencontre jamais un identifiant de la source. `geom` a le type
-- des zones de la source (MultiPolygon, dans le SRID de la source que rend `zonage.srid_source()`,
-- story backlog-territoires-9), sinon l'union changerait le type de la colonne de la vue et
-- `CREATE OR REPLACE VIEW` refuserait, et une base d'outre-mer ne pourrait pas déclarer son
-- emprise ; une table déjà créée dans un autre SRID lève. La clé étrangère vers le registre est
-- posée par `zonage.sql`, qui crée le registre après ce fichier.
-- zone-declaree:debut
DO $zone_declaree$
BEGIN
  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS zonage.zone_declaree (
      id_zone integer NOT NULL PRIMARY KEY CHECK (id_zone < 0),
      code_source text NOT NULL,
      code text NOT NULL,
      libelle text NOT NULL,
      geom geometry(MultiPolygon, %s) NOT NULL,
      declaree_depuis text NOT NULL,
      declaree_le timestamptz NOT NULL,
      declaree_par text NOT NULL,
      CONSTRAINT zone_declaree_identite UNIQUE (code_source, code)
    )$ddl$, zonage.srid_source());
  IF Find_SRID('zonage', 'zone_declaree', 'geom') <> zonage.srid_source() THEN
    RAISE EXCEPTION 'zonage.zone_declaree : geom en SRID %, la source en SRID % ; retirer l''emprise (declarer_emprise.sql -v retirer=1), supprimer la table, rejouer l''adaptateur',
      Find_SRID('zonage', 'zone_declaree', 'geom'), zonage.srid_source();
  END IF;
END
$zone_declaree$;
-- zone-declaree:fin

CREATE OR REPLACE VIEW sensi.source_obs AS
SELECT o.id::integer AS id_synthese,
       NULL::uuid AS unique_id_sinp,
       r.id_source,
       o.gbif_id::text AS id_obs_source,
       o.cd_nom,
       o.cd_ref,
       o.date_obs::timestamp AS date_min,
       o.date_obs::timestamp AS date_max,
       COALESCE(o.is_sensitive, false) AS niveau_source_renseigne,
       NULL::text AS niveau_source,
       NULL::text AS statut_observation,
       NULL::text AS statut_validation,
       ST_Transform(o.geom, 2154) AS geom,
       o.geom AS geom_point,
       NULL::integer AS precision_m,
       NULL::text AS lieu_dit,
       NULL::integer AS altitude_min,
       NULL::integer AS altitude_max,
       NULL::text AS commentaire
  FROM mdv.observation o
  LEFT JOIN sensi.source_mdv r ON r.source = o.source;

CREATE OR REPLACE VIEW zonage.source_zone AS
SELECT a.id_area::integer AS id_zone, a.type_code AS code_source, a.area_code AS code, a.area_name AS libelle,
       ST_Transform(a.geom, 2154) AS geom, 'mdv'::text AS provenance
  FROM mdv.ref_geo a
UNION ALL
-- Les zones déclarées par la fabrication (story backlog-territoires-3, D3-2) : même texte dans les
-- deux adaptateurs.
SELECT d.id_zone, d.code_source, d.code, d.libelle, d.geom, 'declaree'::text AS provenance
  FROM zonage.zone_declaree d;

CREATE OR REPLACE VIEW zonage.source_lien AS
SELECT c.obs_id::integer AS id_synthese, a.id_area::integer AS id_zone, a.type_code AS code_source, a.area_code AS code
  FROM mdv.cor_obs_areas c
  JOIN mdv.ref_geo a ON a.id_area = c.area_id;

CREATE OR REPLACE VIEW zonage.source_obs_geom AS
SELECT o.id::integer AS id_synthese, ST_Transform(o.geom, 2154) AS geom
  FROM mdv.observation o;

-- Aucune zone désactivée dans `mdv` : `enable` vaut toujours vrai (D1-4).
CREATE OR REPLACE VIEW sensi.source_unites AS
SELECT z.id_zone AS id_area, z.code_source AS type_code, z.code AS area_code, z.geom, true AS enable
  FROM zonage.source_zone z;
