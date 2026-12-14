-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.home_commune_stats
-- Stats par commune pré-agrégées pour le CHOROPLÈTHE / les compteurs de la
-- page d'accueil (grain `insee`). Story backlog-perf-accueil-stats-vm
-- (F6).
--
-- PROBLÈME RÉSOLU (EXPLAIN ANALYZE sur une base réelle, 2026-07-14) :
--   /api/communes/stats agrégeait EN LIVE à chaque atterrissage accueil :
--     GroupAggregate (rows=2457)
--       -> Index Scan on observatoire_commune (rows=2 026 972)   -- scan INTÉGRAL
--     Execution Time: 1003.591 ms      (VM source 572 Mo, ~2 M lignes)
--   Un index ne réduit pas un GroupAggregate full-scan → seule la
--   matérialisation au grain insee (2 457 lignes) descend sous le SLO.
--
-- Anomalie de patron réparée : /api/territoires/stats lit déjà une VM
-- pré-agrégée (territoire_stats_summary) ; la home commune n'avait JAMAIS eu
-- la sienne. Objet DISTINCT de home_global_stats (bandeau KPI global, 1 ligne
-- par type) — ne pas confondre ni fusionner.
--
-- Grain : 1 ligne par `insee` (~2 457 sur une base réelle). Colonnes = EXACTEMENT ce
-- que sert communes/stats/route.ts :
--   insee, nom_commune (MAX), nb_obs (SUM), nb_especes (COUNT DISTINCT cd_ref_sp).
--
-- [20-2 / ADR-20-04] Le « nombre d'espèces » compte COUNT(DISTINCT cd_ref_sp)
--   — colonne de repli infra-spécifique → espèce parente portée par
--   observatoire_commune : une sous-espèce et son espèce ne comptent plus pour
--   deux. JAMAIS cd_ref / cd_nom. Sémantique BYTE-IDENTIQUE à la requête live
--   (fallback) de la route → golden scripts/spike_perf_accueil_stats_golden.ts.
--
-- COALESCE sur SUM : `SUM(nb_obs)` peut retourner NULL si une commune existe
-- dans la VM source sans observation (rare au grain fin, mais défensif et gratuit).
--
-- Index UNIQUE (insee) → permet REFRESH MATERIALIZED VIEW CONCURRENTLY
-- (cf. scripts/refresh_all_web_mv.sql) + lookup O(log n).
--
-- ⚠️ MULTI-TENANT : la route fait un FALLBACK gracieux vers la requête live si
-- cette VM est absente (instances mdv non seedées → 42P01 catché) OU renvoie 0
-- ligne. NE PAS ajouter `home_commune_stats` à HEALTH_EXPECTED_VMS : VM aggregate
-- non health-checkée (comme home_global_stats / territoire_stats_summary /
-- observatoire_taxon_rangs) rendue optionnelle par le fallback — l'ajouter ferait
-- boucler Coolify en restart sur toute instance où elle est absente (runbook 06).
-- Pour les instances mdv (AuRA), VM équivalente via mdv-pipeline — OU le
-- fallback live suffit (petites bases → 1 s de scan acceptable).
--
-- Schéma web (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️⚠️⚠️ AVERTISSEMENT EXÉCUTION ⚠️⚠️⚠️
--
--   PREMIER DÉPLOIEMENT (VM absente) :
--     ✅ Script sûr à exécuter en l'état (`psql -f ...`). DROP IF EXISTS no-op.
--
--   REFRESH NOCTURNE (cron prod) :
--     ❌ N'utilise PAS ce fichier. Le refresh nocturne passe par
--        scripts/refresh_all_web_mv.sql (bascule : construite en _new, RENAME en une transaction).
--
--   RE-EXÉCUTION EN PROD (changement de schéma) :
--     ❌ NE PAS réexécuter ce script tel quel — DROP + CREATE prend un
--        ACCESS EXCLUSIVE LOCK. La route tombe alors en fallback live
--        (~1 s de scan) le temps du CREATE, sans 500. Préférer une bascule
--        atomique (CREATE _new + RENAME) — cf. runbook 01, même logique.
-- ============================================================

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non
-- (story backlog-sensibilite-4, AC8).
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.home_commune_stats;

CREATE MATERIALIZED VIEW web.home_commune_stats AS
SELECT
  insee,
  MAX(nom_commune)                AS nom_commune,
  COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs,
  -- [20-2] repli sous-espèce → espèce parente : cd_ref_sp (jamais cd_ref/cd_nom)
  COUNT(DISTINCT cd_ref_sp)::int   AS nb_especes
FROM web.observatoire_commune
GROUP BY insee;

CREATE UNIQUE INDEX idx_home_commune_stats_insee
    ON web.home_commune_stats (insee);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.home_commune_stats;

-- ============================================================
-- Regression check (à exécuter post-refresh — cohérence VM vs requête live) :
--
--   -- Totaux : la VM doit égaler l'agrégat live sur observatoire_commune
--   SELECT
--     (SELECT SUM(nb_obs)::bigint            FROM web.home_commune_stats)  AS vm_obs,
--     (SELECT SUM(nb_obs)::bigint            FROM web.observatoire_commune) AS live_obs,
--     (SELECT COUNT(*)                       FROM web.home_commune_stats)  AS vm_lignes,
--     (SELECT COUNT(DISTINCT insee)          FROM web.observatoire_commune) AS live_communes;
--   -- attendu : vm_obs = live_obs ET vm_lignes = live_communes (égalité stricte)
--
--   -- Golden complet (par insee, nb_obs/nb_especes/nom byte-identiques) :
--   --   npx tsx scripts/spike_perf_accueil_stats_golden.ts
-- ============================================================
