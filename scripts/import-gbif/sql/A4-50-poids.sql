-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ════════════════════════════════════════════════════════════════════════════
-- A4 · étape 50 : le poids réel, mesuré et non projeté.
--
-- ⚠️ L'ÉCART À LA PROJECTION EST EXPLIQUÉ, JAMAIS ABSORBÉ. La projection de départ
-- annonçait ~4 Go et ~3,7 Go pour les deux premières instances, et cette projection
-- repose entièrement sur une hypothèse de rattachement (cf. A4-20). Un chiffre réel qui s'en écarte
-- dit quelque chose ; un chiffre réel qu'on arrondit vers la projection ne dit plus
-- rien, et la prochaine instance sera dimensionnée sur du vent.
--
-- ── LE GEOJSON, ET LE PIÈGE DU POLYGONE DU PARC ────────────────────────────
--
-- `web.geom_simplified` ne prend que les zones RÉELLEMENT RATTACHÉES (elle porte un
-- `EXISTS` sur `cor_area_synthese`) : le profil de l'étape 10 gouverne donc aussi ce
-- poids, et c'est une bonne nouvelle — un type non rattaché n'y entre pas du tout.
--
-- ⚠️ Le polygone d'un parc naturel régional réel pèse **391 ko** brut, soit environ dix-huit
-- fois le poids moyen d'un PNR simplifié. La simplification (`ST_SimplifyPreserveTopology`
-- à 0,002°) doit le ramener dans le budget : ce contrôle affiche son poids APRÈS
-- simplification, ce qui est le seul chiffre que le visiteur paiera.
-- ⛔ Un polygone trop lourd ne casse rien : la page s'affiche, simplement plus tard,
-- et sur un réseau mobile « plus tard » veut dire « jamais » pour une partie des
-- visiteurs. C'est pourquoi il est mesuré ici et pas laissé à l'observation.
-- ════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;

\echo ''
\echo '── Poids de la base ──────────────────────────────────────────────────'

SELECT current_database()                              AS base,
       pg_size_pretty(pg_database_size(current_database())) AS poids_total;

\echo ''
\echo '── Les vingt plus gros objets ────────────────────────────────────────'

SELECT n.nspname || '.' || c.relname                        AS objet,
       CASE c.relkind WHEN 'm' THEN 'vue matérialisée'
                      WHEN 'r' THEN 'table'
                      WHEN 'i' THEN 'index' ELSE c.relkind::text END AS genre,
       pg_size_pretty(pg_total_relation_size(c.oid))        AS poids,
       pg_total_relation_size(c.oid)                        AS octets
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r', 'm')
   AND n.nspname IN ('gn_synthese', 'ref_geo', 'taxonomie', 'web')
 ORDER BY pg_total_relation_size(c.oid) DESC
 LIMIT 20;

\echo ''
\echo '── Poids par schéma ──────────────────────────────────────────────────'

SELECT n.nspname                                            AS schema,
       count(*)                                             AS objets,
       pg_size_pretty(SUM(pg_total_relation_size(c.oid)))   AS poids
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind IN ('r', 'm')
   AND n.nspname IN ('gn_synthese', 'ref_geo', 'taxonomie', 'web')
 GROUP BY n.nspname
 ORDER BY SUM(pg_total_relation_size(c.oid)) DESC;

\echo ''
\echo '── Poids GeoJSON SERVI, par type de territoire ───────────────────────'
\echo '   (ce que le visiteur télécharge pour afficher la carte de ce type)'

SELECT area_type_code                                                  AS type,
       count(*)                                                        AS zones,
       pg_size_pretty(SUM(length(geometry_json::text))::bigint)         AS geojson_total,
       pg_size_pretty(AVG(length(geometry_json::text))::bigint)         AS geojson_moyen,
       pg_size_pretty(MAX(length(geometry_json::text))::bigint)         AS geojson_max
  FROM web.geom_simplified
 GROUP BY area_type_code
 ORDER BY SUM(length(geometry_json::text)) DESC;

\echo ''
\echo '── Les cinq géométries les plus lourdes, toutes catégories ───────────'
\echo '   ⚠️ Un parc naturel y figure normalement : son contour est découpé au'
\echo '   détail, là où une commune est un polygone simple.'

SELECT area_type_code                                           AS type,
       area_code,
       left(area_name, 40)                                      AS nom,
       pg_size_pretty(length(geometry_json::text)::bigint)       AS geojson
  FROM web.geom_simplified
 ORDER BY length(geometry_json::text) DESC
 LIMIT 5;

-- ── Verdict sur le budget de transport ─────────────────────────────────────
-- ⚠️ SEUILS D'ALERTE, PAS D'ÉCHEC. Le poids acceptable dépend de ce que l'instance
-- sert réellement (story A5, `territories_config`) : un type lourd qui n'est jamais
-- exposé ne coûte rien au visiteur. Ce qu'il faut, c'est le SAVOIR avant de l'exposer.
DO $ctl$
DECLARE
  r      record;
  pire   bigint;
  nompire text;
BEGIN
  FOR r IN
    SELECT area_type_code, SUM(length(geometry_json::text)) AS total, count(*) AS n
      FROM web.geom_simplified GROUP BY area_type_code
  LOOP
    IF r.total > 10 * 1024 * 1024 THEN
      RAISE WARNING
        'A4-50 · le type % pèse % en GeoJSON (% zones). Au-delà de 10 Mo, ne pas '
        'l''exposer dans territories_config sans avoir mesuré son temps '
        'de rendu sur un réseau mobile.', r.area_type_code, pg_size_pretty(r.total), r.n;
    END IF;
  END LOOP;

  SELECT length(geometry_json::text), area_name INTO pire, nompire
    FROM web.geom_simplified ORDER BY 1 DESC LIMIT 1;

  IF pire > 300 * 1024 THEN
    RAISE WARNING
      'A4-50 · la géométrie la plus lourde est « % » à % APRÈS simplification. '
      'Le polygone brut d''un parc naturel régional réel pèse 391 ko ; si la valeur ci-dessus '
      'en est proche, la simplification n''a pas mordu et il faut revoir sa tolérance '
      'AVANT de servir ce territoire.', nompire, pg_size_pretty(pire);
  ELSIF pire IS NOT NULL THEN
    RAISE NOTICE 'A4-50 · géométrie la plus lourde : « % » à %.',
                 nompire, pg_size_pretty(pire);
  END IF;
END
$ctl$;
