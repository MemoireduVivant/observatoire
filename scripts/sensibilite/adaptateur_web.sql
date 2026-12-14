-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Couche de diffusion et contrat zonage : l'adaptateur `web`, base GeoNature (stories
-- backlog-sensibilite-3 et -8, backlog-territoires-1).
--
-- Joué APRÈS le cœur (`couche_diffusion.sql`) et AVANT `scripts/zonage/zonage.sql`, par le même
-- compte de fabrication (ordre de jeu D1-2, `docs/zonage/contrat.md`) :
--   psql -v ON_ERROR_STOP=1 -X -f couche_diffusion.sql -f adaptateur_web.sql -f ../zonage/zonage.sql
-- Jamais avec `adaptateur_mdv.sql` sur la même base : un seul adaptateur par base (D8-1).
--
-- Contrat : cinq vues, toutes posées ici, et une sixième posée par `zonage.sql`.
--   sensi.source_obs       une ligne par observation (D-R10)
--   zonage.source_zone     les zones de référence, avec leur libellé (contrat zonage), plus les
--                          zones déclarées par la fabrication (`zonage.zone_declaree`, table
--                          créée ici, story backlog-territoires-3)
--   zonage.source_lien     les rattachements observation × zone de la source (contrat zonage)
--   zonage.source_obs_geom la géométrie métrique de chaque observation, que la fabrication
--                          rattache elle-même aux types que la source ne rattache pas (story
--                          backlog-territoires-2)
--   sensi.source_unites    les zones vues par la couche : `zonage.source_zone` plus `enable`
--   sensi.source_obs_zone  (posée par `zonage.sql`) les liens de `zonage.lien`, aux noms de la couche
-- Les colonnes de `sensi.*`, leurs types et leur ordre égalent `CONTRAT_ADAPTATEUR`
-- (`src/lib/sensibilite/coucheDiffusion.ts`), celles de `zonage.*` égalent `CONTRAT_ZONAGE_SOURCE`
-- (`src/lib/zonage/contratZonage.ts`) ; le harnais les vérifie. `CREATE OR REPLACE VIEW` refuse un
-- changement de type ou d'ordre : un contrat ne se modifie qu'en fin de vue.
--
-- `enable` de GeoNature est hors du contrat zonage (D-T4) : ignoré, jamais affiché. Il n'est rendu
-- qu'à `sensi.source_unites`, dont le contrat est inchangé (D1-4).
--
-- Seul fichier de la couche et du zonage qui nomme GeoNature. Les codes de nomenclature sont lus
-- par le mnémonique de leur type, jamais par un identifiant. Idempotent ; aucune lecture de l'horloge.

CREATE SCHEMA IF NOT EXISTS zonage;

-- Le SRID des zones de la source (story backlog-territoires-9) : celui de `ref_geo.l_areas`, que
-- portent aussi les zones déclarées. Une base d'outre-mer est en UTM local (2975 à La Réunion).
CREATE OR REPLACE FUNCTION zonage.srid_source()
RETURNS integer
LANGUAGE sql STABLE AS $$ SELECT Find_SRID('ref_geo', 'l_areas', 'geom') $$;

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
WITH nomenclature AS (
  SELECT tn.id_nomenclature, bt.mnemonique, tn.cd_nomenclature::text AS code
    FROM ref_nomenclatures.t_nomenclatures tn
    JOIN ref_nomenclatures.bib_nomenclatures_types bt ON bt.id_type = tn.id_type
   WHERE bt.mnemonique IN ('SENSIBILITE', 'STATUT_OBS', 'STATUT_VALID')
)
SELECT s.id_synthese,
       s.unique_id_sinp,
       s.id_source,
       s.entity_source_pk_value::text AS id_obs_source,
       s.cd_nom,
       tref.cd_nom AS cd_ref,
       s.date_min,
       s.date_max,
       (s.id_nomenclature_sensitivity IS NOT NULL) AS niveau_source_renseigne,
       ns.code AS niveau_source,
       no.code AS statut_observation,
       nv.code AS statut_validation,
       s.the_geom_local AS geom,
       s.the_geom_point AS geom_point,
       s."precision" AS precision_m,
       s.place_name::text AS lieu_dit,
       s.altitude_min,
       s.altitude_max,
       s.comment_description AS commentaire
  FROM gn_synthese.synthese s
  JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom
  JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
  LEFT JOIN nomenclature ns ON ns.id_nomenclature = s.id_nomenclature_sensitivity AND ns.mnemonique = 'SENSIBILITE'
  LEFT JOIN nomenclature no ON no.id_nomenclature = s.id_nomenclature_observation_status AND no.mnemonique = 'STATUT_OBS'
  LEFT JOIN nomenclature nv ON nv.id_nomenclature = s.id_nomenclature_valid_status AND nv.mnemonique = 'STATUT_VALID';

CREATE OR REPLACE VIEW zonage.source_zone AS
SELECT a.id_area AS id_zone, t.type_code::text AS code_source, a.area_code::text AS code,
       a.area_name::text AS libelle, a.geom, 'geonature'::text AS provenance
  FROM ref_geo.l_areas a
  JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type
UNION ALL
-- Les zones déclarées par la fabrication (story backlog-territoires-3, D3-2) : même texte dans les
-- deux adaptateurs.
SELECT d.id_zone, d.code_source, d.code, d.libelle, d.geom, 'declaree'::text AS provenance
  FROM zonage.zone_declaree d;

CREATE OR REPLACE VIEW zonage.source_lien AS
SELECT c.id_synthese, a.id_area AS id_zone, t.type_code::text AS code_source, a.area_code::text AS code
  FROM gn_synthese.cor_area_synthese c
  JOIN ref_geo.l_areas a ON a.id_area = c.id_area
  JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type;

-- La géométrie locale telle quelle (2154) : aucune reprojection, l'index GiST de la synthèse sert
-- la passe de `scripts/zonage/calculer_liens.sql` (D2-2).
CREATE OR REPLACE VIEW zonage.source_obs_geom AS
SELECT s.id_synthese, s.the_geom_local AS geom
  FROM gn_synthese.synthese s;

-- `enable` relu dans `ref_geo.l_areas` par la clé de jointure (D1-4). Jointure externe : une zone
-- déclarée par la fabrication (story backlog-territoires-3) n'a pas de ligne dans `l_areas` ; sans
-- elle, l'emprise n'aurait aucun lien dilué. Elle n'est jamais désactivée (le cœur ne lit plus
-- `enable`, la colonne reste pour le contrat de la couche).
CREATE OR REPLACE VIEW sensi.source_unites AS
SELECT z.id_zone AS id_area, z.code_source AS type_code, z.code AS area_code, z.geom, COALESCE(a.enable, true) AS enable
  FROM zonage.source_zone z
  LEFT JOIN ref_geo.l_areas a ON a.id_area = z.id_zone;
