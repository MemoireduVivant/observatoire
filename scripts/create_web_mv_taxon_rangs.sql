-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_taxon_rangs
-- KPI précalculés par (rang taxonomique supra × nom du taxon).
-- Plan C (architecture §1.7) — déclenché par la story prep-postepic9-1 (AC3) :
-- le KPI du rang RÈGNE (`WHERE regne = 'Animalia'`, ~2M lignes, COUNT DISTINCT
-- cd_ref + insee) a franchi le SLO 1 s sur une instance en service (mesuré ~1,1-1,2 s warm,
-- 2026-06-04 ; il était à ~0,9 s au spike 9-1). Un index n'aide pas (Animalia
-- = 99,99 % des lignes → Seq Scan optimal). Seule la matérialisation résout.
--
-- Grain : 1 ligne par (rang, nom_taxon). Volumétrie d'une base réelle 2026-06-04 :
--   regne 3 + phylum 13 + classe 26 + ordre 122 + famille 753 = ~917 lignes.
--
-- ⚠️ SÉMANTIQUE IDENTIQUE à la requête live `buildTaxonKpiSql` (taxonStatsQueries.ts) :
--   `COUNT(DISTINCT cd_ref)` = nb_especes, `COUNT(DISTINCT insee)` = nb_zones,
--   `SUM(nb_obs)`, `MIN/MAX(an_obs)`, agrégés `GROUP BY {rang_col}` sur
--   web.observatoire_commune (grain le plus fin). PAS de désambiguïsation par
--   regne → un nom de famille/ordre homonyme inter-règne (Cepolidae,
--   Smirnovipinidae — spike 9-1 W1-S4) agrège les deux, EXACTEMENT comme la
--   requête live `WHERE famille = $1`. Les résultats VM == résultats live.
--
-- Consommée par /api/taxons/[rang]/[cd_ref]/stats (KPI uniquement). Les autres
-- agrégations de la fiche (phéno ~334 ms, espèces ~485 ms, top, mailles) restent
-- en match-colonne live (sous SLO) — cf. taxonStatsQueries.ts (stratégie W1=b).
--
-- ⚠️ MULTI-TENANT : la route fait un FALLBACK gracieux vers la requête live si
-- cette VM est absente (instances mdv sans la VM → 42P01 catché). NE PAS ajouter
-- `taxon_rangs` à HEALTH_EXPECTED_VMS : c'est une VM aggregate non health-checkée
-- (comme home_global_stats / territoire_stats_summary) et le fallback gracieux la
-- rend optionnelle — l'ajouter ferait boucler Coolify en restart sur toute instance
-- où elle est absente par construction (cf. runbook 06).
-- Pour les instances mdv (AuRA), la VM équivalente est créée via
-- mdv-pipeline (cf. mdv-pipeline/sql/) — OU le fallback live suffit (petites bases).
--
-- Index UNIQUE (rang, nom_taxon) → permet REFRESH CONCURRENTLY + lookup O(log n).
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
--        ACCESS EXCLUSIVE LOCK. La route KPI tombe alors en fallback live
--        (~1,2 s règne) le temps du CREATE, sans 500. Préférer une bascule
--        atomique (CREATE _new + RENAME) — cf. runbook 01, même logique.
-- ============================================================

-- ── Lot comptage (story backlog-comptage-especes-1-lot-comptage) ─────────────
--   Colonne `nb_obs_distinct` (D1) : observations DISTINCTES du taxon. `nb_obs` reste, avec son
--   sens (somme de RATTACHEMENTS de zone, +28,9 % sur la classe Aves d'une base réelle).
--
--   ⚠️ ÉCART ASSUMÉ À LA LETTRE DU CADRAGE, pour tenir son intention. D1 disait « par jointure sur
--   `observatoire_taxon_temporel_distinct` ». Or cette VM prend ses rangs dans TaxRef BRUT
--   (`tref.classe`, NULL possible, exclu par `WHERE classe IS NOT NULL`), quand
--   `observatoire_commune` les prend par `COALESCE(tref.classe, '')`. Joindre sur `nom_taxon`
--   laissait donc sans correspondance les 4 branches « non renseignée » (`classe = ''`,
--   24 121 observations sur une base réelle, affichées dans l'arbre) : M-b, D11. On somme donc
--   `observatoire_espece_temporel` par `cd_ref` (clé sans ambiguïté) au travers de la CTE de clé
--   ci-dessous. Exact : chaque observation a un seul `cd_ref`, chaque `cd_ref` un seul taxon par
--   rang. Et aucune VM de plus à rebâtir sur les instances.
--
--   ⛔ CTE DE CLÉ (D11, rideau R-SQL-5 de `comptageZoneCablage.test.ts`) : le nom de taxon de
--   chaque rang est lu UNE fois, dans `cle_taxon`, et les DEUX côtés de la jointure finale
--   (`zone` et `distinctes`) le prennent là. Une clé écrite deux fois diverge un jour, et la
--   jointure perd alors des branches EN SILENCE. `LEFT JOIN`, jamais `INNER`.
--   ⛔ `COALESCE(nb_obs_distinct, 0)` interdit : un 0 sur une branche à 24 121 observations est un
--   mensonge pire que le gonflement. Un NULL fait échouer l'assertion de build en fin de script.
--   ⚠️ DÉPENDANCE D'ORDRE : `observatoire_espece_temporel` doit être rafraîchie AVANT.

-- ⛔ SOUS `psql`, JOUER AVEC `-1` (`--single-transaction`) : sans lui, chaque instruction est
-- validée seule, et quand l'assertion lève, le `DROP` et le `CREATE` sont DÉJÀ validés — la VM
-- fautive reste publiée, l'ancienne est perdue. `ON_ERROR_STOP` arrête `psql`, il n'annule rien
-- (revue adverse, 2026-09-29). Les clients `pg` n'ont pas ce défaut (transaction implicite).
\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_taxon_rangs;

CREATE MATERIALIZED VIEW web.observatoire_taxon_rangs AS
WITH cle_taxon AS (
  -- ⛔ CTE DE CLÉ — seule lecture des colonnes de rang de ce script (voir l'en-tête).
  SELECT cd_ref,
         MAX(regne)   AS regne,
         MAX(phylum)  AS phylum,
         MAX(classe)  AS classe,
         MAX(ordre)   AS ordre,
         MAX(famille) AS famille
    FROM web.observatoire_commune
   GROUP BY cd_ref
),
lignes AS (
  SELECT k.regne, k.phylum, k.classe, k.ordre, k.famille,
         c.cd_ref_sp, c.insee, c.an_obs, c.nb_obs
    FROM web.observatoire_commune c
    JOIN cle_taxon k ON k.cd_ref = c.cd_ref
),
obs_cd_ref AS (
  SELECT cd_ref, SUM(nb_obs_distinct)::bigint AS nb_obs_distinct
    FROM web.observatoire_espece_temporel
   GROUP BY cd_ref
),
distinctes AS (
  SELECT 'regne'::text   AS rang, k.regne   AS nom_taxon, SUM(o.nb_obs_distinct)::bigint AS nb_obs_distinct FROM cle_taxon k LEFT JOIN obs_cd_ref o ON o.cd_ref = k.cd_ref WHERE k.regne   IS NOT NULL GROUP BY k.regne
  UNION ALL
  SELECT 'phylum'::text  AS rang, k.phylum  AS nom_taxon, SUM(o.nb_obs_distinct)::bigint AS nb_obs_distinct FROM cle_taxon k LEFT JOIN obs_cd_ref o ON o.cd_ref = k.cd_ref WHERE k.phylum  IS NOT NULL GROUP BY k.phylum
  UNION ALL
  SELECT 'classe'::text  AS rang, k.classe  AS nom_taxon, SUM(o.nb_obs_distinct)::bigint AS nb_obs_distinct FROM cle_taxon k LEFT JOIN obs_cd_ref o ON o.cd_ref = k.cd_ref WHERE k.classe  IS NOT NULL GROUP BY k.classe
  UNION ALL
  SELECT 'ordre'::text   AS rang, k.ordre   AS nom_taxon, SUM(o.nb_obs_distinct)::bigint AS nb_obs_distinct FROM cle_taxon k LEFT JOIN obs_cd_ref o ON o.cd_ref = k.cd_ref WHERE k.ordre   IS NOT NULL GROUP BY k.ordre
  UNION ALL
  SELECT 'famille'::text AS rang, k.famille AS nom_taxon, SUM(o.nb_obs_distinct)::bigint AS nb_obs_distinct FROM cle_taxon k LEFT JOIN obs_cd_ref o ON o.cd_ref = k.cd_ref WHERE k.famille IS NOT NULL GROUP BY k.famille
),
zone AS (
  SELECT 'regne'::text   AS rang, regne   AS nom_taxon, COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs, COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes, COUNT(DISTINCT insee)::bigint AS nb_zones, MIN(an_obs)::int AS an_min, MAX(an_obs)::int AS an_max FROM lignes WHERE regne   IS NOT NULL GROUP BY regne
  UNION ALL
  SELECT 'phylum'::text  AS rang, phylum  AS nom_taxon, COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs, COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes, COUNT(DISTINCT insee)::bigint AS nb_zones, MIN(an_obs)::int AS an_min, MAX(an_obs)::int AS an_max FROM lignes WHERE phylum  IS NOT NULL GROUP BY phylum
  UNION ALL
  SELECT 'classe'::text  AS rang, classe  AS nom_taxon, COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs, COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes, COUNT(DISTINCT insee)::bigint AS nb_zones, MIN(an_obs)::int AS an_min, MAX(an_obs)::int AS an_max FROM lignes WHERE classe  IS NOT NULL GROUP BY classe
  UNION ALL
  SELECT 'ordre'::text   AS rang, ordre   AS nom_taxon, COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs, COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes, COUNT(DISTINCT insee)::bigint AS nb_zones, MIN(an_obs)::int AS an_min, MAX(an_obs)::int AS an_max FROM lignes WHERE ordre   IS NOT NULL GROUP BY ordre
  UNION ALL
  SELECT 'famille'::text AS rang, famille AS nom_taxon, COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs, COUNT(DISTINCT cd_ref_sp)::bigint AS nb_especes, COUNT(DISTINCT insee)::bigint AS nb_zones, MIN(an_obs)::int AS an_min, MAX(an_obs)::int AS an_max FROM lignes WHERE famille IS NOT NULL GROUP BY famille
)
SELECT z.rang, z.nom_taxon, z.nb_obs, z.nb_especes, z.nb_zones, z.an_min, z.an_max,
       d.nb_obs_distinct
  FROM zone z
  LEFT JOIN distinctes d ON d.rang = z.rang AND d.nom_taxon = z.nom_taxon;

CREATE UNIQUE INDEX idx_observatoire_taxon_rangs_rang_nom
    ON web.observatoire_taxon_rangs (rang, nom_taxon);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.observatoire_taxon_rangs;

-- ─── ⛔ Assertion de build (lot comptage, D11) ─────────────────────────────────
-- Deux portes, et la seconde est la plus discrète : un `SUM` ignore les NULL, donc un seul
-- `cd_ref` absent de la VM temporelle SOUS-COMPTE son taxon sans le rendre NULL.
DO $assertion$
DECLARE
  n_null    bigint;
  n_orphelins bigint;
BEGIN
  SELECT count(*) INTO n_null FROM web.observatoire_taxon_rangs WHERE nb_obs_distinct IS NULL;
  SELECT count(*) INTO n_orphelins FROM (SELECT DISTINCT cd_ref FROM web.observatoire_commune) c
   WHERE NOT EXISTS (SELECT 1 FROM web.observatoire_espece_temporel o WHERE o.cd_ref = c.cd_ref);
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_rangs.nb_obs_distinct : % ligne(s) NULL (D11). Vérifier la CTE de clé et observatoire_espece_temporel.', n_null;
  END IF;
  IF n_orphelins > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_rangs.nb_obs_distinct : % cd_ref de observatoire_commune absent(s) de observatoire_espece_temporel, leurs taxons seraient sous-comptés. Rafraîchir la VM temporelle AVANT.', n_orphelins;
  END IF;
END
$assertion$;

-- ============================================================
-- Regression check (à exécuter post-refresh — cohérence VM vs requête live) :
--
--   -- KPI règne Animalia : VM doit égaler la requête live
--   SELECT
--     (SELECT nb_obs FROM web.observatoire_taxon_rangs WHERE rang='regne' AND nom_taxon='Animalia') AS vm_obs,
--     (SELECT SUM(nb_obs)::bigint FROM web.observatoire_commune WHERE regne='Animalia')             AS live_obs;
--   -- attendu : vm_obs = live_obs (égalité stricte)
-- ============================================================
