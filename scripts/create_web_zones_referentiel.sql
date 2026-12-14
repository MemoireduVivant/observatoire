-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- Table : web.zones_referentiel (story backlog-communes-homonymes-departement, AC1)
--
-- UNE LIGNE PAR ZONE DU RÉFÉRENTIEL DE L'INSTANCE (`ref_geo.l_areas`, tous types), observée ou
-- non, avec les faits qui départagent deux zones du même nom :
--
--   id_area      ref_geo.l_areas.id_area
--   area_type    ref_geo.bib_areas_types.type_code (COM, EPCI, ZNIEFF1, ENS, PNR, RNN, M10…),
--                le `areaTypeCode` de la config d'un type (src/lib/territoireConfig.ts)
--   code, nom    area_code, area_name
--   dep_code     département du POINT INTÉRIEUR de la zone (`ST_PointOnSurface` dans une zone DEP),
--   dep_nom      calculé pour toute commune (COM) et pour toute zone au nom ambigu ; NULL sinon,
--                et NULL quand aucune zone DEP ne couvre le point (commune belge, référentiel
--                sans DEP)
--   nom_ambigu   le nom (casse et espaces de bord ignorés) existe plusieurs fois DANS LE TYPE
--   dep_ambigu   … et plusieurs fois dans le même département : le département ne suffit pas
--   geometry_json  contour simplifié à 0.002° (~220 m), en 4326, des types dont l'accueil peut
--                montrer les zones sans observation (`TYPES_AVEC_ZONES_VIDES`,
--                `src/lib/zonesAffichees.ts`) : COM (story `backlog-zones-vides-2-communes`), puis
--                ZNIEFF1, ENS, PNR, RNN, EPCI et la grille servie M10 (story
--                `backlog-zones-vides-3-autres-types`) ; NULL pour les autres types. Lu par
--                `/api/communes/geojson` et `/api/territoires/geojson` quand
--                `zones_affichees = referentiel` : `geom_simplified` ne porte que les zones observées,
--                et doit le rester (un code d'avant le filtre de lecture montrerait tout le référentiel).
--                ⚠️ Tolérance recopiée de `create_web_mv_geom_simplified.sql` : changer l'une impose
--                l'autre, sinon les contours sautent au passage d'un mode à l'autre.
--   touche_commune  la maille de la grille servie touche au moins une commune du référentiel ; NULL
--                pour tout autre type (story `backlog-zones-vides-3-autres-types`, AC3). Une maille
--                vide qui ne touche aucune commune n'est pas montrée : la grille de `ref_geo` est un
--                rectangle, et sur herpéto 3 635 des 3 656 mailles vides sont en mer ou à l'étranger
--                (décision du 2026-10-17). La colonne est aussi le témoin du script : sans
--                elle, l'application ne sert les zones vides que des communes
--                (`contoursDuTypePrets`, `src/lib/zonesAfficheesServeur.ts`).
--                ⚠️ La grille servie est décidée dans `src/lib/grilleMailles.ts`
--                (`GRILLE_MAILLE_SERVIE`) ; ce script la recopie (M10), changer l'une impose l'autre.
--
-- Lue par `src/lib/libelleZoneServeur.ts` (routes /api/territoires/stats, geojson, badge), qui
-- met les faits en forme par `src/lib/libelleZone.ts`. ⛔ Le libellé n'est PAS concaténé ici.
--
-- ⚠️ L'AMBIGUÏTÉ SE CALCULE SUR TOUT LE RÉFÉRENTIEL, jamais sur les zones observées (décision du
-- 2026-10-07) : sinon le libellé d'Abancourt (Nord) changerait le jour où Abancourt (Oise) reçoit
-- sa première observation.
--
-- ⛔ LE DÉPARTEMENT NE SE DÉDUIT JAMAIS DU CODE (`left(code, 2)`) : faux pour les DOM (97x), et un
-- code belge (NIS 57081, Tournai) donnerait « Moselle » sans erreur. `li_municipalities.nom_dep`
-- n'est pas une source non plus : vide sur herpéto et pnrlf, table absente sur une base régionale (mesuré le
-- 2026-10-07). Reste la jointure spatiale, ici.
--
-- Objet unique de référence par instance : la série `backlog-zones-vides` y ajoute la géométrie
-- simplifiée. Jamais un second objet. Elle n'y ajoute PAS `a_obs` (décision du 2026-10-17) : la
-- table ne se rafraîchit qu'à la main, et « la zone a des observations » serait faux dès la première
-- observation d'une commune. « Sans observation » se lit à la requête, sur les VMs zonales.
--
-- Hors `HEALTH_EXPECTED_VMS` : absente, les routes servent le nom nu, sans 500 (repli PG_UNDEFINED).
-- Les grilles (M1, M2…) y figurent comme les autres types : leurs noms sont uniques, aucune
-- géométrie n'est calculée pour elles.
--
-- Story `backlog-zones-vides-3-autres-types`, mesuré à blanc le 2026-10-17 : contours des sept
--   types 10,7 s sur herpéto (19 Mo pour les communes, 1,6 Mo pour 9 625 mailles), 6 s sur une base régionale ;
--   `touche_commune` 2 s sur herpéto (5 876 mailles sur 9 625), 0,2 s sur la base régionale (398 sur 585).
-- Mesuré le 2026-10-17 (script entier joué à blanc, en tables temporaires, sur un serveur d'instances) :
--   base régionale 30 s (195 415 zones), herpéto 69 s (802 593), pnrlf 95 s (792 746). Homonymes :
--   communes 306 (base régionale), 3 690 (herpéto), 3 647 (pnrlf), aucune dans un même département ;
--   ENS de la base régionale 1 575, dont 1 572 dans un même département (parcelles d'un même site).
--
-- ============================================================
-- EXÉCUTION : par le compte de FABRICATION de la base (droits par défaut vers `{base}_app`,
-- runbook 13), détachée sur le serveur (un tube SSH se coupe sur les longs scripts) :
--
--   nohup sh -c "psql -h localhost -U <fabrication> -d <base> -v ON_ERROR_STOP=1 \
--     -f create_web_zones_referentiel.sql; echo exit=\$?" > zones_referentiel.log 2>&1 < /dev/null &
--
-- Re-exécutable : la table est construite à côté (`_new`) puis basculée en une transaction ;
-- les lecteurs ne voient jamais la table absente.
-- ⚠️ À rejouer quand `ref_geo` change (nouveau type, nouveau découpage) : rien ne la rafraîchit.
-- ============================================================

\set ON_ERROR_STOP on

SET statement_timeout = 0;
-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non.
SET jit = off;
SET work_mem = '64MB';

CREATE SCHEMA IF NOT EXISTS web;

-- ─── 1. Toutes les zones, et la clé de comparaison des noms ───────────────────────────────
DROP TABLE IF EXISTS pg_temp.zr_zone;
CREATE TEMP TABLE zr_zone AS
SELECT a.id_area,
       t.type_code::text                       AS area_type,
       a.area_code::text                       AS code,
       a.area_name::text                       AS nom,
       NULLIF(lower(btrim(a.area_name)), '')   AS cle
  FROM ref_geo.l_areas a
  JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type;

-- ─── 2. Les noms ambigus, PAR TYPE (une ENS et une commune du même nom ne se confondent pas) ─
-- Un nom vide n'est jamais ambigu : le libellé retombe sur le code (src/lib/libelleZone.ts).
DROP TABLE IF EXISTS pg_temp.zr_ambigu;
CREATE TEMP TABLE zr_ambigu AS
SELECT area_type, cle
  FROM zr_zone
 WHERE cle IS NOT NULL
 GROUP BY area_type, cle
HAVING count(*) > 1;

-- ─── 3. Le point intérieur : communes, et zones au nom ambigu ──────────────────────────────
-- Le département d'une région ou d'une intercommunalité ne dit rien : il n'est calculé que là où
-- il départage, et pour toute commune (la série zones-vides en a besoin).
DROP TABLE IF EXISTS pg_temp.zr_point;
CREATE TEMP TABLE zr_point AS
SELECT z.id_area, ST_PointOnSurface(a.geom) AS geom
  FROM zr_zone z
  JOIN ref_geo.l_areas a ON a.id_area = z.id_area
 WHERE a.geom IS NOT NULL
   AND (z.area_type = 'COM'
        OR EXISTS (SELECT 1 FROM zr_ambigu g WHERE g.area_type = z.area_type AND g.cle = z.cle));
CREATE INDEX ON zr_point USING gist (geom);
ANALYZE zr_point;

-- ─── 4. Le département du point ───────────────────────────────────────────────────────────
-- ⚠️ L'INDEX EST SUR LES POINTS, ET C'EST TOUTE LA PERFORMANCE. Les ~100 départements sont la
-- boucle externe : chaque contour, très détaillé, est préparé une fois et testé contre les points
-- de sa boîte. Dans l'autre sens (un contour de département par point, sans index sur les points),
-- la jointure dépassait 60 s sur les 34 839 communes de herpéto ; avec `ST_Subdivide`, la seule
-- subdivision des départements de la base régionale prenait 2 min 45. Ici : 0,6 s sur herpéto, 3 s sur
-- la base régionale (mesuré le 2026-10-17).
-- Un point sur la frontière de deux départements : le plus petit code, déterministe ; le cas est
-- compté au contrôle (section 7), jamais mesuré à ce jour.
DROP TABLE IF EXISTS pg_temp.zr_point_dep;
CREATE TEMP TABLE zr_point_dep AS
SELECT p.id_area,
       min(d.area_code::text)              AS dep_code,
       count(DISTINCT d.area_code)         AS nb_dep
  FROM ref_geo.l_areas d
  JOIN ref_geo.bib_areas_types t ON t.id_type = d.id_type AND t.type_code = 'DEP'
  JOIN zr_point p ON ST_Intersects(d.geom, p.geom)
 GROUP BY p.id_area;

DROP TABLE IF EXISTS pg_temp.zr_dep;
CREATE TEMP TABLE zr_dep AS
SELECT a.area_code::text AS dep_code, a.area_name::text AS dep_nom
  FROM ref_geo.l_areas a
  JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type
 WHERE t.type_code = 'DEP';

-- ─── 4 bis. Les contours simplifiés des types aux zones vides montrables ──────────────────
-- Même calcul que `geom_simplified` (tolérance 0.002°, 4326). La liste est celle de
-- `TYPES_AVEC_ZONES_VIDES` (`src/lib/zonesAffichees.ts`), par code `ref_geo` : changer l'une impose
-- l'autre. Les types génériques (grilles fines, départements…) n'y sont pas.
DROP TABLE IF EXISTS pg_temp.zr_geom;
CREATE TEMP TABLE zr_geom AS
SELECT z.id_area,
       ST_AsGeoJSON(ST_SimplifyPreserveTopology(ST_Transform(a.geom, 4326), 0.002))::json AS geometry_json
  FROM zr_zone z
  JOIN ref_geo.l_areas a ON a.id_area = z.id_area
 WHERE z.area_type IN ('COM', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'EPCI', 'M10')
   AND a.geom IS NOT NULL;
CREATE UNIQUE INDEX ON zr_geom (id_area);

-- ─── 4 ter. Les mailles de la grille servie qui touchent une commune ──────────────────────
-- ⚠️ L'INDEX EST SUR LES MAILLES, ET LES COMMUNES SONT LA BOUCLE EXTERNE (même raison qu'en
-- section 4) : chaque contour de commune est préparé une fois et testé contre les mailles de sa
-- boîte. Dans l'autre sens (un `EXISTS` sur les communes par maille), 44 s sur herpéto ; ici 2 s.
DROP TABLE IF EXISTS pg_temp.zr_maille;
CREATE TEMP TABLE zr_maille AS
SELECT z.id_area, a.geom
  FROM zr_zone z
  JOIN ref_geo.l_areas a ON a.id_area = z.id_area
 WHERE z.area_type = 'M10'
   AND a.geom IS NOT NULL;
CREATE INDEX ON zr_maille USING gist (geom);
ANALYZE zr_maille;

DROP TABLE IF EXISTS pg_temp.zr_maille_commune;
CREATE TEMP TABLE zr_maille_commune AS
SELECT DISTINCT m.id_area
  FROM ref_geo.l_areas c
  JOIN ref_geo.bib_areas_types t ON t.id_type = c.id_type AND t.type_code = 'COM'
  JOIN zr_maille m ON ST_Intersects(c.geom, m.geom);
CREATE UNIQUE INDEX ON zr_maille_commune (id_area);

-- ─── 5. La table, construite à côté ───────────────────────────────────────────────────────
DROP TABLE IF EXISTS web.zones_referentiel_new;
CREATE TABLE web.zones_referentiel_new AS
SELECT z.id_area,
       z.area_type,
       z.code,
       z.nom,
       pd.dep_code,
       d.dep_nom,
       (g.cle IS NOT NULL) AS nom_ambigu,
       (g.cle IS NOT NULL AND pd.dep_code IS NOT NULL
        AND count(*) OVER (PARTITION BY z.area_type, z.cle, pd.dep_code) > 1) AS dep_ambigu,
       ge.geometry_json,
       CASE WHEN z.area_type = 'M10' THEN mc.id_area IS NOT NULL END AS touche_commune
  FROM zr_zone z
  LEFT JOIN zr_ambigu g     ON g.area_type = z.area_type AND g.cle = z.cle
  LEFT JOIN zr_point_dep pd ON pd.id_area = z.id_area
  LEFT JOIN zr_dep d        ON d.dep_code = pd.dep_code
  LEFT JOIN zr_geom ge      ON ge.id_area = z.id_area
  LEFT JOIN zr_maille_commune mc ON mc.id_area = z.id_area;

CREATE UNIQUE INDEX zones_referentiel_new_type_code ON web.zones_referentiel_new (area_type, code);
-- Les lecteurs ne lisent que les zones ambiguës d'un type (`libelleZoneServeur.ts`).
CREATE INDEX zones_referentiel_new_ambigu ON web.zones_referentiel_new (area_type) WHERE nom_ambigu;
ANALYZE web.zones_referentiel_new;

-- ─── 6. Bascule ───────────────────────────────────────────────────────────────────────────
BEGIN;
DROP TABLE IF EXISTS web.zones_referentiel;
ALTER TABLE web.zones_referentiel_new RENAME TO zones_referentiel;
ALTER INDEX web.zones_referentiel_new_type_code RENAME TO zones_referentiel_type_code;
ALTER INDEX web.zones_referentiel_new_ambigu RENAME TO zones_referentiel_ambigu;
COMMIT;

-- ─── 7. Contrôles ─────────────────────────────────────────────────────────────────────────
-- Les homonymes que le département ne départage pas (AC1) : le libellé y ajoute le code. Ce n'est
-- pas une panne, c'est un fait à connaître (mesuré le 2026-10-17 : 0 commune, mais des parcelles
-- d'ENS du même nom dans le Pas-de-Calais sur une base régionale).
DO $controle$
DECLARE
  r record;
  n int := 0;
BEGIN
  FOR r IN
    SELECT area_type, min(nom) AS nom, dep_nom, count(*) AS nb
      FROM web.zones_referentiel
     WHERE nom_ambigu
     GROUP BY area_type, lower(btrim(nom)), dep_nom
    HAVING count(*) > 1
     ORDER BY count(*) DESC, 1, 2
  LOOP
    n := n + 1;
    IF n <= 50 THEN
      RAISE WARNING 'Homonymes dans un même département : % « % » (%) ×%', r.area_type, r.nom, coalesce(r.dep_nom, 'sans département'), r.nb;
    END IF;
  END LOOP;
  IF n > 50 THEN
    RAISE WARNING '… et % autres noms.', n - 50;
  END IF;
END
$controle$;

-- Un point intérieur dans deux départements distincts : jamais mesuré, signalé s'il arrive.
DO $deux_dep$
DECLARE
  n int;
BEGIN
  SELECT count(*) INTO n FROM pg_temp.zr_point_dep WHERE nb_dep > 1;
  IF n > 0 THEN
    RAISE WARNING '% zone(s) dont le point intérieur touche deux départements : le plus petit code est retenu.', n;
  END IF;
END
$deux_dep$;

-- Le compte application lit-il la table ? Recréée hors du compte de fabrication, elle naît
-- illisible et les routes servent le nom nu sans rien dire (runbook 13).
DO $droits_app$
DECLARE
  role_app text := current_database() || '_app';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_app) THEN
    RAISE NOTICE 'Rôle % absent : droits du compte application non vérifiés (base à compte unique).', role_app;
  ELSIF NOT has_table_privilege(role_app, 'web.zones_referentiel', 'SELECT') THEN
    RAISE WARNING 'Le compte application % ne lit pas web.zones_referentiel : droits par défaut absents (docs/runbooks/13-comptes-fabrication-application.md).', role_app;
  END IF;
END
$droits_app$;

-- Le bilan, par type.
SELECT area_type,
       count(*)                                           AS zones,
       count(*) FILTER (WHERE nom_ambigu)                 AS zones_au_nom_ambigu,
       count(*) FILTER (WHERE dep_ambigu)                 AS dont_meme_departement,
       count(*) FILTER (WHERE nom_ambigu AND dep_nom IS NULL) AS ambigues_sans_departement,
       count(*) FILTER (WHERE area_type = 'COM' AND dep_nom IS NULL) AS communes_sans_departement,
       count(*) FILTER (WHERE geometry_json IS NOT NULL)  AS contours_simplifies,
       count(*) FILTER (WHERE touche_commune)             AS mailles_touchant_une_commune
  FROM web.zones_referentiel
 GROUP BY area_type
 ORDER BY count(*) FILTER (WHERE nom_ambigu) DESC, area_type;
