-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Déclarer l'emprise de l'instance (story backlog-territoires-3-emprise-instance). Documentation :
-- `docs/zonage/contrat.md`, § « L'emprise de l'instance » ; procédure : runbook 12, « Déclarer
-- l'emprise ».
--
-- L'emprise est le contour du territoire que l'observatoire annonce : l'accueil compte les
-- observations qui lui sont rattachées, une fois chacune, et la carte s'y cadre. Elle se déclare
-- depuis des zones de la source, nommées par type et codes, plusieurs types séparés par `;` :
--   -v zones='PNR:FR8000012'            un parc
--   -v zones='DEP:02,59,60,62,80'       une liste de départements
--   -v zones='REG:32'                   une région
-- Un contour absent du référentiel y entre d'abord (runbook 11, étape 10), sous un type existant.
-- Aucune bande marine n'est calculée : une emprise départementale ou régionale terrestre laisse
-- les observations en mer hors des compteurs, et la répétition à sec le chiffre.
--
-- Par le compte de fabrication, après les trois fichiers qui définissent la couche et le zonage
-- (ordre de jeu D1-2). Trois usages :
--   psql -X -v ON_ERROR_STOP=1 -v zones='DEP:02,59' < scripts/zonage/declarer_emprise.sql
--       répétition à sec (défaut) : rien n'est écrit, jouable en session en lecture seule
--       (PGOPTIONS='-c default_transaction_read_only=on -c jit=off') ; imprime les zones unies,
--       la surface (sur l'ellipsoïde, `sensi.aire_m2`), l'étendue en degrés, les observations dans l'emprise et hors d'elle ;
--   psql -X -v ON_ERROR_STOP=1 -v zones='DEP:02,59' -v appliquer=1 [-v libelle='…'] < …
--       déclare : le type `emprise` (famille `instance`), sa ligne de `sensi.type_zone_publie`, la
--       zone `EMPRISE`/`INSTANCE`, le type au profil de rattachement ;
--   psql -X -v ON_ERROR_STOP=1 -v retirer=1 < …
--       retire tout ce que la déclaration a posé, liens calculés compris.
-- Ensuite, dans cet ordre : `calculer_liens.sql -v code_source=EMPRISE` (sans lui, la
-- construction refuse), `construire_couche.sql`, puis le refresh des VMs (`home_emprise`).
--
-- Sur une instance distante, lancer DÉTACHÉ sur le serveur (un tube SSH se coupe au-delà de ~25 min), le
-- script passé par l'entrée standard :
--   nohup sh -c 'psql -X -v ON_ERROR_STOP=1 -v zones=DEP:02,59 < /root/produit-sql/zonage/declarer_emprise.sql; echo "exit=$?"' \
--     > declarer_emprise.log 2>&1 < /dev/null &
-- Toute écriture sur une base d'instance demande l'accord du mainteneur (série backlog-territoires,
-- D-T20 : herpéto seul pendant la série).
--
-- Décisions :
--   D3-1  l'emprise est l'unique zone (`INSTANCE`) du type `emprise` / `EMPRISE`, famille
--         `instance`, provenance `declaree`, inscrit par ce geste seulement.
--   D3-2  la zone vit dans `zonage.zone_declaree` (identifiant -1), réunie par l'adaptateur à
--         `zonage.source_zone` : calcul des liens, couche et publication la voient sans changer.
--   D3-3  une seule source : l'union de zones de la source ; rejouer avec les mêmes zones ne
--         réécrit pas la géométrie, d'autres zones la remplacent (jamais deux emprises).
--   D3-4  la répétition à sec dit ce que l'emprise exclut, avant de la poser.
-- La logique vit dans `zonage.sql` (`zonage.designation_emprise`, `zonage.union_emprise`,
-- `zonage.declarer_emprise`, `zonage.retirer_emprise`) ; ce script leur passe l'horloge et
-- l'auteur. Ne nomme aucune source.

\set ON_ERROR_STOP on
\timing on

\if :{?zones}
\else
\set zones ''
\endif
\if :{?libelle}
\else
\set libelle ''
\endif
\if :{?appliquer}
\else
\set appliquer 0
\endif
\if :{?retirer}
\else
\set retirer 0
\endif

\if :appliquer
\if :retirer
DO $ensemble$ BEGIN
  RAISE EXCEPTION 'declarer_emprise.sql refusé : -v appliquer=1 et -v retirer=1 ensemble ; choisir l''un ou l''autre';
END $ensemble$;
\endif
\endif

-- ⛔ Une base peut imposer un `statement_timeout` hérité ; le comptage des observations le dépasse.
SET statement_timeout = 0;
-- ⛔ Là où le code compilé de PostGIS est cassé, un plan au coût élevé fait tomber la session en FATAL.
SET jit = off;
SET work_mem = '256MB';

-- Verrou consultatif des données (CLE_VERROU_DONNEES, scripts/concordance/verrou.ts), de session :
-- la couche ne se construit pas pendant la déclaration, et inversement.
SELECT pg_advisory_lock(7202609290);

\if :retirer
-- ── Retrait ──────────────────────────────────────────────────────────────────────────────────
BEGIN;
SELECT zonage.retirer_emprise() AS retrait;
COMMIT;
\echo 'emprise retirée : construire la couche (construire_couche.sql), puis rafraîchir les VMs.'
\else
-- ── Répétition à sec (D3-4) : ce que l'emprise garde et ce qu'elle exclut ────────────────────
-- CTE matérialisées, aucune table temporaire : jouable en session en lecture seule. La règle est
-- celle du rattachement (D2-2) : intersection, et une géométrie non ponctuelle qui ne fait que
-- toucher l'emprise n'y est pas.
WITH designees AS MATERIALIZED (
  SELECT DISTINCT d.type_designe, d.code_designe, d.id_zone_designee
    FROM zonage.designation_emprise(:'zones') d
),
emprise AS MATERIALIZED (
  SELECT zonage.union_emprise(:'zones') AS geom
),
observations AS MATERIALIZED (
  SELECT count(*) AS total, count(*) FILTER (WHERE o.geom IS NULL) AS sans_geometrie
    FROM zonage.source_obs_geom o
),
dedans AS MATERIALIZED (
  SELECT count(*) AS n
    FROM zonage.source_obs_geom o, emprise e
   WHERE ST_Intersects(o.geom, e.geom)
     AND (ST_GeometryType(o.geom) = 'ST_Point' OR NOT ST_Touches(o.geom, e.geom))
)
SELECT (SELECT string_agg(x.type_designe || ' ' || x.n, ', ' ORDER BY x.type_designe)
          FROM (SELECT type_designe, count(*) AS n FROM designees GROUP BY 1) x) AS zones_unies,
       round((sensi.aire_m2(e.geom) / 1e6)::numeric, 1) AS surface_km2,
       ST_NPoints(e.geom) AS sommets,
       format('[[%s, %s], [%s, %s]]',
              round(ST_XMin(ST_Transform(e.geom, 4326))::numeric, 4), round(ST_YMin(ST_Transform(e.geom, 4326))::numeric, 4),
              round(ST_XMax(ST_Transform(e.geom, 4326))::numeric, 4), round(ST_YMax(ST_Transform(e.geom, 4326))::numeric, 4)) AS etendue_degres,
       d.n AS obs_dans_emprise,
       o.total - o.sans_geometrie - d.n AS obs_hors_emprise,
       o.sans_geometrie AS obs_sans_geometrie,
       o.total AS obs_du_contrat
  FROM emprise e, observations o, dedans d;

\if :appliquer
-- ── Déclaration (D3-3) ───────────────────────────────────────────────────────────────────────
BEGIN;
SELECT zonage.declarer_emprise(:'zones', :'libelle', now(), current_user) AS declaration;
COMMIT;
\echo 'emprise déclarée : jouer calculer_liens.sql -v code_source=EMPRISE, puis construire_couche.sql, puis rafraîchir les VMs.'
\else
\echo 'répétition à sec : rien n''est écrit. Ajouter -v appliquer=1 pour déclarer.'
\endif
\endif

SELECT pg_advisory_unlock(7202609290);
