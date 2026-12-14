-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture `mdv` : projection de F-diff dans le schéma `mdv` (story backlog-sensibilite-8, AC2).
--
-- Joué par `harnais_fixture.ts --adaptateur mdv`, après `schema_min.sql`, `donnees.sql` (F-diff)
-- et `mdv/schema_mdv.sql`, AVANT la suppression des schémas GeoNature : c'est le seul fichier qui
-- les lit. La couche, construite ensuite par `adaptateur_mdv.sql`, n'a plus que `mdv`. Aucune
-- valeur calculée par la couche n'est écrite ici.
--
-- Ce qui est repris :
-- - toutes les zones de `ref_geo.l_areas`, en 4326 et en multipolygone, comme les charge le
--   pipeline (même `id_area`, même `type_code` et `area_code`) ; aucune zone inactive dans F-diff ;
-- - les observations des cas 08, 19, 20, 21 et 22 (identifiants 8, 21 à 24), sans niveau de
--   sensibilité : même `id`, `gbif_id` = `id`, `source` = 'fixture-' || id_source, `cd_ref` résolu
--   par `taxonomie.taxref` comme le fait le pipeline, point en 4326. Des points intérieurs : un
--   point sur une frontière (CAS-13) dépendrait de l'aller-retour 2154, 4326, 2154 ;
-- - les cas propres à `mdv` (MDV-02 et MDV-03, `attendus_mdv.json`), écrits en Lambert 93 puis
--   transformés. MDV-01 arrive après l'adaptateur : `import_tardif.sql`.
--
-- Rattachement à la façon de `mdv-pipeline` (`scripts/05_build_cor_areas.py`) : `ST_Intersects`
-- en 4326. ⚠️ Le pipeline ne rattache que COM, EPCI et M10 ; la fixture rattache tous les types,
-- pour garder les attendus F-diff tels qu'écrits (M20, M50…). Le relevé des types réellement
-- rattachés sur une base `mdv` est celui de `preflight_sources.ts --inventaire-mdv`.

INSERT INTO mdv.ref_geo (id_area, type_code, area_code, area_name, geom)
SELECT a.id_area, t.type_code, a.area_code, a.area_name, ST_Multi(ST_Transform(a.geom, 4326))
  FROM ref_geo.l_areas a
  JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type;

INSERT INTO mdv.observation (id, gbif_id, cd_nom, cd_ref, date_obs, an_obs, mois_obs, geom, source, dataset_key, is_sensitive)
SELECT s.id_synthese, s.id_synthese, s.cd_nom, t.cd_ref, s.date_min::date,
       extract(year FROM s.date_min)::smallint, extract(month FROM s.date_min)::smallint,
       ST_Transform(s.the_geom_local, 4326), 'fixture-' || s.id_source, NULL, false
  FROM gn_synthese.synthese s
  JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom
 WHERE s.id_synthese IN (8, 21, 22, 23, 24);

-- Colonnes de la liste : id, source, is_sensitive, cd_nom (= cd_ref), point Lambert 93, jour.
INSERT INTO mdv.observation (id, gbif_id, cd_nom, cd_ref, date_obs, an_obs, mois_obs, geom, source, dataset_key, is_sensitive)
SELECT v.id, v.id, v.cd_nom, v.cd_nom, v.jour::date,
       extract(year FROM v.jour::date)::smallint, extract(month FROM v.jour::date)::smallint,
       ST_Transform(ST_GeomFromText(v.wkt, 2154), 4326), v.source, NULL, v.is_sensitive
  FROM (VALUES
    -- MDV-02
    (102, 'fixture-14', true, 9000001, 'POINT(617000 6915000)', '2024-06-02'),
    -- MDV-03
    (103, 'fixture-16', false, 9000001, 'POINT(612000 6916000)', '2024-06-03')
  ) AS v (id, source, is_sensitive, cd_nom, wkt, jour);

INSERT INTO mdv.cor_obs_areas (obs_id, area_id)
SELECT o.id, rg.id_area
  FROM mdv.observation o
  JOIN mdv.ref_geo rg ON ST_Intersects(o.geom, rg.geom);
