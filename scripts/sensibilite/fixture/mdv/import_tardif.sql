-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture `mdv` : un import arrivé après le dernier passage de l'adaptateur (story
-- backlog-sensibilite-8, cas MDV-01, décision D8-3).
--
-- Joué par `harnais_fixture.ts --adaptateur mdv` APRÈS `adaptateur_mdv.sql` : la source
-- `fixture-tardive` n'est donc pas inscrite au registre `sensi.source_mdv`. Rattachement comme
-- `depuis_fdiff.sql`.

INSERT INTO mdv.observation (id, gbif_id, cd_nom, cd_ref, date_obs, an_obs, mois_obs, geom, source, dataset_key, is_sensitive)
SELECT v.id, v.id, v.cd_nom, v.cd_nom, v.jour::date,
       extract(year FROM v.jour::date)::smallint, extract(month FROM v.jour::date)::smallint,
       ST_Transform(ST_GeomFromText(v.wkt, 2154), 4326), v.source, NULL, false
  FROM (VALUES
    -- MDV-01
    (101, 'fixture-tardive', 9000001, 'POINT(603000 6906000)', '2024-06-01')
  ) AS v (id, source, cd_nom, wkt, jour);

INSERT INTO mdv.cor_obs_areas (obs_id, area_id)
SELECT o.id, rg.id_area
  FROM mdv.observation o
  JOIN mdv.ref_geo rg ON ST_Intersects(o.geom, rg.geom)
 WHERE o.id = 101;
