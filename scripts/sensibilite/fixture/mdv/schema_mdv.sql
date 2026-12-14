-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture `mdv` : le schéma d'une base alimentée par `mdv-pipeline` (story backlog-sensibilite-8).
--
-- RECOPIÉ de `github.com/NatureEnLigne/mdv-pipeline`, `sql/01_schema.sql`, commit 9ce7bd2
-- (2026-04-27) : noms, types, contraintes et index identiques, sans les `DROP … CASCADE` ni
-- `mdv.taxref` (que l'adaptateur ne lit pas). Relire le DDL d'origine :
--   gh api repos/NatureEnLigne/mdv-pipeline/contents/sql/01_schema.sql -H 'Accept: application/vnd.github.raw'
-- Un écart entre ce fichier et le DDL du pipeline est une dérive à reporter ici, jamais à taire.

CREATE SCHEMA mdv;

CREATE TABLE mdv.ref_geo (
    id_area    BIGSERIAL PRIMARY KEY,
    type_code  TEXT NOT NULL,
    area_code  TEXT NOT NULL,
    area_name  TEXT NOT NULL,
    geom       GEOMETRY(MultiPolygon, 4326) NOT NULL
);

CREATE UNIQUE INDEX uniq_refgeo_type_code ON mdv.ref_geo (type_code, area_code);
CREATE INDEX idx_refgeo_geom ON mdv.ref_geo USING GIST (geom);

CREATE TABLE mdv.observation (
    id           BIGSERIAL PRIMARY KEY,
    gbif_id      BIGINT,
    cd_nom       INT      NOT NULL,
    cd_ref       INT      NOT NULL,
    date_obs     DATE     NOT NULL,
    an_obs       SMALLINT NOT NULL,
    mois_obs     SMALLINT NOT NULL,
    geom         GEOMETRY(Point, 4326) NOT NULL,
    source       TEXT     NOT NULL,
    dataset_key  TEXT,
    is_sensitive BOOLEAN DEFAULT FALSE
);

CREATE INDEX idx_obs_cd_ref    ON mdv.observation (cd_ref);
CREATE INDEX idx_obs_an_mois   ON mdv.observation (an_obs, mois_obs);
CREATE INDEX idx_obs_geom      ON mdv.observation USING GIST (geom);
CREATE INDEX idx_obs_date_brin ON mdv.observation USING BRIN (date_obs);

CREATE TABLE mdv.cor_obs_areas (
    obs_id  BIGINT NOT NULL REFERENCES mdv.observation(id) ON DELETE CASCADE,
    area_id BIGINT NOT NULL REFERENCES mdv.ref_geo(id_area) ON DELETE CASCADE,
    PRIMARY KEY (obs_id, area_id)
);

CREATE INDEX idx_cor_area ON mdv.cor_obs_areas (area_id);
