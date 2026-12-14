-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Objets applicatifs minimaux pour le harnais des rôles (story backlog-sensibilite-6a, AC2 et AC3).
--
-- Joué par `scripts/roles/harnais_roles.ts` sur `sensi_fixture`, APRÈS `schema_min.sql` et
-- `donnees.sql` de la fixture F-diff, par `sensi_harnais`, qui tient ici le rôle du compte de
-- fabrication : il possède tout. Le harnais supprime ces schémas à la fin de chaque passage.
--
-- Ce n'est pas la couche de diffusion (story 3) : un témoin de chaque espèce d'objet dont la
-- matrice décrit les droits.
--   - `web` : une table admin par régime de droits, leurs séquences, deux VMs ;
--     `observatoire_commune` est créée par le harnais, qui la recrée ensuite (AC3) ;
--   - `sensi` : une table privée, qui garde la géométrie précise ;
--   - `diffusion` : une vue qui lit `gn_synthese.synthese` avec les droits de son propriétaire.
--     Le compte application la lit sans pouvoir lire la source : c'est la barrière.

CREATE SCHEMA web;

CREATE TABLE web.admin_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE web.stat_info_overrides (world text, stat_key text, PRIMARY KEY (world, stat_key));
CREATE TABLE web.choropleth_config (metric text PRIMARY KEY);
CREATE TABLE web.admin_audit_log (id serial PRIMARY KEY, actor text, action text, ts timestamptz NOT NULL DEFAULT now());
CREATE TABLE web.analytics_events (id bigserial PRIMARY KEY, event_type text);
CREATE TABLE web.share_images (id text PRIMARY KEY, data bytea, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE web.taxon_facts (id serial PRIMARY KEY, cd_ref integer);

CREATE MATERIALIZED VIEW web.home_global_stats AS
  SELECT count(*) AS nb_obs FROM gn_synthese.synthese;
CREATE MATERIALIZED VIEW web.geom_simplified AS
  SELECT a.id_area, a.geom FROM ref_geo.l_areas a;

CREATE SCHEMA sensi;
CREATE TABLE sensi.obs_sensibilite_temoin AS
  SELECT id_synthese, the_geom_local FROM gn_synthese.synthese;

CREATE SCHEMA diffusion;
CREATE VIEW diffusion.obs_temoin WITH (security_invoker = false, security_barrier = false) AS
  SELECT s.id_synthese, t.cd_ref
    FROM gn_synthese.synthese s
    JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom;
