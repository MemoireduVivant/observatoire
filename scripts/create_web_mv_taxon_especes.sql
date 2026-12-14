-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_taxon_especes  (story backlog-perf-fiche-taxon, T1 + T3)
--
-- VM species-grain agrégée pour les feeds PER-ESPÈCE de la fiche taxon supra
-- (structure, statuts-cube, especes, annuel-nb_especes, découvertes) sur les gros
-- taxa. Motivation mesurée (2026-07-11, spike scripts/spike_perf_taxon_vm2.ts,
-- ROLLBACK non destructif sur une base en service) :
--   - Les feeds per-espèce filtrent `WHERE {rang} = $1` sur web.observatoire_commune
--     (2 027 027 lignes / 572 Mo) SANS index rang → Seq Scan, mais le vrai coût est le
--     VOLUME d'agrégation sur les géants (Aves ~400k lignes, Animalia ~2M) :
--       structure·Aves 739 ms · especes·Aves 284 ms · structure·Animalia 976 ms (live).
--   - Un index couvrant species-grain est DOMINÉ (reste volume-bound sur les géants,
--     rend especes·Aves PIRE + bloat + surcoût REFRESH) → rejeté.
--   - Cette VM pré-agrège d'un cran : structure·Aves → ~12 ms, especes·Aves → ~7,5 ms,
--     structure·Animalia → ~71 ms (mesuré VM#2 spike). Taille bare-grain ~28 Mo / 380 500
--     lignes ; avec l'ascendance dénormalisée + colonnes représentant (ci-dessous) compter
--     ~2-3× (les noms/ascendance sont constants par cd_ref → aucune ligne en plus, colonnes
--     texte en plus). Reste minuscule vs les 572 Mo de la source.
--
-- Grain : 1 ligne par (rang, nom_taxon, cd_ref, an_obs). `cd_ref_sp` (fonctionnellement
-- dépendant de cd_ref) est CONSERVÉ à côté de `cd_ref` :
--   - structure / statuts-cube groupent sur `cd_ref` RÉEL (attribution de statut 20-4/5) ;
--   - especes / annuel-nb_especes / découvertes dénombrent sur `cd_ref_sp` (repli
--     sous-espèce → espèce parente, ADR-20-04). COUNT(DISTINCT cd_ref_sp) reste ré-calculable
--     depuis ce grain (contrairement à la VM coarse temporelle).
-- UNION des 5 rangs supra (regne/phylum/classe/ordre/famille) — mêmes 5 que
-- observatoire_taxon_rangs et RANG_COL (taxonRang.ts). `genre` exclu (colonne absente).
--
-- ⚠️ SÉMANTIQUE BYTE-IDENTIQUE aux builders live (taxonStatsQueries.ts) — parité VM≡live :
--   - buildTaxonStructureFromEspecesSql  ≡ buildTaxonStructureSql       (GROUP BY cd_ref, an_obs)
--   - buildTaxonStatutsCubeFromEspecesSql≡ buildTaxonStatutsCubeObsSql  (GROUP BY cd_ref, an_obs)
--   - buildTaxonAnnuelFromEspecesSql     ≡ buildTaxonAnnuelSql          (GROUP BY an_obs)
--   - buildTaxonDecouvertesFromEspecesSql≡ buildTaxonDecouvertesSql     (MIN par cd_ref_sp)
--   - buildTaxonEspecesFromEspecesSql    ≡ buildTaxonEspecesSql         (représentant par cd_ref_sp)
--   Golden byte-identique déféré : scripts/spike_perf_taxon_golden.ts (à lancer post-refresh).
--
-- ─── T3 : représentant précalculé (repr_cd_ref + noms) ──────────────────────
-- La colonne `repr_cd_ref` (+ repr_nom_vern / repr_nom_valide / repr_group2_inpn) matérialise
-- le REPRÉSENTANT d'une espèce repliée (cd_ref_sp) EXACTEMENT comme le fait
-- buildTaxonEspecesSql par requête (story 20-2c) :
--     (array_agg(cd_ref ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC))[1]
-- = l'espèce elle-même si observée, sinon le min(cd_ref) observé. C'est le LYNCHPIN de
-- parité cold↔filtré 18-37/18-56 (tie-break d'ordre sur cd_ref_sp) — il DOIT rester
-- byte-identique à `foldEspecesByRepr` (client). Grâce à lui, buildTaxonEspecesFromEspecesSql
-- fait un pur `GROUP BY cd_ref_sp` (MAX des colonnes repr constantes) : ZÉRO array_agg par
-- requête (T3), suspecté hog des ~1800 ms hors-agrégation de /especas (2405 ms).
--
-- ⚠️ INVARIANCE au périmètre (justifie le calcul GLOBAL, une fois) : tous les cd_ref d'un
-- même cd_ref_sp partagent la même ascendance (une sous-espèce et son espèce ont même
-- genre/famille/…/règne) → sous TOUT taxon supra ils sont présents ou absents ENSEMBLE. Le
-- SET de cd_ref observés d'un cd_ref_sp est donc identique quel que soit le rang filtré → le
-- représentant calculé globalement (PARTITION cd_ref_sp) == le représentant per-taxon de
-- buildTaxonEspecesSql (`WHERE {rang}=$1 GROUP BY cd_ref_sp`). Prouvé byte-identique par le
-- golden (déféré). ⚠️ PRÉREQUIS T3 (story) : un A/B EXPLAIN (avec/sans array_agg) doit CONFIRMER
-- que l'array_agg est bien le hog avant de se fier à ce gain — la colonne est build-ready ;
-- la validation perf est déférée avec le golden.
--
-- ⚠️ MULTI-TENANT : les routes font un FALLBACK GRACIEUX vers les builders live si cette VM
-- est absente (instance mdv sans la VM → 42P01) OU ne contient pas le taxon (0 ligne, refresh
-- en retard) — même contrat que observatoire_taxon_rangs (Plan C). NE PAS ajouter
-- `taxon_especes` à HEALTH_EXPECTED_VMS (VM aggregate non health-checkée + fallback gracieux ⇒
-- l'ajouter ferait boucler Coolify en restart, cf. runbook 06). Pour les instances mdv
-- (AuRA), miroir à créer dans mdv-pipeline/sql/ (repo séparé) — OU fallback live
-- suffit (petites bases).
--
-- Index UNIQUE (rang, nom_taxon, cd_ref, an_obs) → REFRESH CONCURRENTLY + lookup O(log n)
-- (leading (rang, nom_taxon) sert le `WHERE rang=$1 AND nom_taxon=$2` des builders).
--
-- Schéma web (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️⚠️⚠️ AVERTISSEMENT EXÉCUTION ⚠️⚠️⚠️
--   PREMIER DÉPLOIEMENT (VM absente) : ✅ sûr à exécuter (`psql -f ...`). DROP IF EXISTS no-op.
--   REFRESH NOCTURNE (cron prod)     : ❌ passe par scripts/refresh_all_web_mv.sql (bascule _new).
--   RE-EXÉCUTION EN PROD (schéma)    : ❌ NE PAS réexécuter tel quel (DROP+CREATE = ACCESS
--       EXCLUSIVE LOCK). Les routes tombent en fallback live (lent mais pas 500) le temps du
--       CREATE. Préférer une bascule atomique CREATE _new + RENAME — cf. runbook 01.
-- ============================================================

-- ── Lot comptage (story backlog-comptage-especes-1-lot-comptage, D1 / D8) ────
--   Colonne `nb_obs_distinct` : observations DISTINCTES au grain (rang, nom_taxon, cd_ref,
--   an_obs), par jointure sur `observatoire_espece_temporel` sommée sur les mois, clé
--   (cd_ref, an_obs). Exacte : une observation a un seul cd_ref et une seule année. Pas de
--   jointure sur `nom_taxon` ici : le rang vient de la même ligne que le comptage de zone.
--   `nb_obs` reste (somme de RATTACHEMENTS de zone) : c'est lui que lit le chemin live, et le
--   golden `spike_perf_taxon_golden.ts` compare la COMPOSITION des feeds, pas cette colonne.
--   Les listes d'espèces de la fiche taxon supra étaient gonflées de +28,9 % sur une base réelle (fiche
--   Aves : 4 474 102 affichées pour 3 471 950 réelles) : D8, chaque monde reçoit la règle que
--   l'autre applique déjà.
--   ⚠️ DÉPENDANCE D'ORDRE : `observatoire_espece_temporel` doit être rafraîchie AVANT.

-- ⛔ SOUS `psql`, JOUER AVEC `-1` (`--single-transaction`) : sans lui, chaque instruction est
-- validée seule, et quand l'assertion lève, le `DROP` et le `CREATE` sont DÉJÀ validés — la VM
-- fautive reste publiée, l'ancienne est perdue. `ON_ERROR_STOP` arrête `psql`, il n'annule rien
-- (revue adverse, 2026-09-29). Les clients `pg` n'ont pas ce défaut (transaction implicite).
\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_taxon_especes;

CREATE MATERIALIZED VIEW web.observatoire_taxon_especes AS
WITH repr AS (
  -- Représentant par espèce repliée (cd_ref_sp), calculé GLOBALEMENT (invariant au
  -- périmètre, cf. tête). Formule byte-identique à buildTaxonEspecesSql / foldEspecesByRepr.
  -- Source dédupliquée par cd_ref (noms fonctionnellement déterminés par cd_ref dans la VM
  -- commune → DISTINCT = 1 ligne/cd_ref).
  --
  -- ⚠️ [backlog-comptage-especes-rangs-supra] `WHERE cd_ref_sp IS NOT NULL` : depuis que
  -- la colonne vaut NULL pour les taxons non-espèce (genre, famille…), un GROUP BY nu
  -- ferait un GROUPE NULL rassemblant les ~1 460 taxons supra, dont le « représentant »
  -- serait un genre tiré au sort. Ce groupe ne serait de toute façon jamais joint en aval
  -- (`ON r.cd_ref_sp = b.cd_ref_sp` — NULL = NULL est UNKNOWN, jamais vrai) : on l'écarte
  -- ici pour que la CTE dise ce qu'elle fait, plutôt que de compter sur cette subtilité.
  SELECT
    d.cd_ref_sp,
    (array_agg(d.cd_ref      ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_cd_ref,
    (array_agg(d.nom_vern    ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_nom_vern,
    (array_agg(d.nom_valide  ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_nom_valide,
    (array_agg(d.group2_inpn ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_group2_inpn
  FROM (
    SELECT DISTINCT cd_ref, cd_ref_sp, nom_vern, nom_valide, group2_inpn
    FROM web.observatoire_commune
    WHERE cd_ref_sp IS NOT NULL
  ) d
  GROUP BY d.cd_ref_sp
),
base AS (
  SELECT 'regne'::text   AS rang, regne   AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide) AS nom_valide, MAX(nom_vern) AS nom_vern, MAX(group2_inpn) AS group2_inpn,
         MAX(famille) AS famille, MAX(ordre) AS ordre, MAX(classe) AS classe, MAX(phylum) AS phylum, MAX(regne) AS regne,
         SUM(nb_obs)::bigint AS nb_obs
    FROM web.observatoire_commune WHERE regne   IS NOT NULL GROUP BY regne,   cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'phylum'::text  AS rang, phylum  AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune WHERE phylum  IS NOT NULL GROUP BY phylum,  cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'classe'::text  AS rang, classe  AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune WHERE classe  IS NOT NULL GROUP BY classe,  cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'ordre'::text   AS rang, ordre   AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune WHERE ordre   IS NOT NULL GROUP BY ordre,   cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'famille'::text AS rang, famille AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune WHERE famille IS NOT NULL GROUP BY famille, cd_ref, cd_ref_sp, an_obs
),
-- D1 — observations distinctes par (cd_ref, année). ⛔ LEFT JOIN plus bas, jamais INNER.
obs_an AS (
  SELECT cd_ref, an_obs, SUM(nb_obs_distinct)::bigint AS nb_obs_distinct
    FROM web.observatoire_espece_temporel
   GROUP BY cd_ref, an_obs
)
SELECT
  b.rang,
  b.nom_taxon,
  b.cd_ref,
  b.cd_ref_sp,
  -- [T3] représentant précalculé (constant par cd_ref_sp) — voir tête + repr CTE.
  r.repr_cd_ref,
  r.repr_nom_vern,
  r.repr_nom_valide,
  r.repr_group2_inpn,
  -- ascendance/noms par cd_ref RÉEL (structure/statuts-cube).
  b.nom_valide,
  b.nom_vern,
  b.group2_inpn,
  b.famille,
  b.ordre,
  b.classe,
  b.phylum,
  b.regne,
  b.an_obs,
  b.nb_obs,
  oa.nb_obs_distinct
FROM base b
LEFT JOIN repr r ON r.cd_ref_sp = b.cd_ref_sp
LEFT JOIN obs_an oa ON oa.cd_ref = b.cd_ref AND oa.an_obs = b.an_obs;

CREATE UNIQUE INDEX idx_observatoire_taxon_especes_pk
    ON web.observatoire_taxon_especes (rang, nom_taxon, cd_ref, an_obs);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.observatoire_taxon_especes;

-- ─── ⛔ Assertion de build (lot comptage, D11) ─────────────────────────────────
DO $assertion$
DECLARE
  n_null bigint;
BEGIN
  SELECT count(*) INTO n_null FROM web.observatoire_taxon_especes WHERE nb_obs_distinct IS NULL;
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_especes.nb_obs_distinct : % ligne(s) NULL. observatoire_espece_temporel est absente de la jointure ou en retard : la rafraîchir AVANT ce script.', n_null;
  END IF;
END
$assertion$;

-- ============================================================
-- Regression check (post-refresh — cohérence VM vs live, à recouper avec le golden) :
--
--   -- structure·Aves : le SUM total doit égaler le live sur observatoire_commune
--   SELECT
--     (SELECT SUM(nb_obs)::bigint FROM web.observatoire_taxon_especes WHERE rang='classe' AND nom_taxon='Aves') AS vm_obs,
--     (SELECT SUM(nb_obs)::bigint FROM web.observatoire_commune       WHERE classe='Aves')                       AS live_obs;
--   -- attendu : vm_obs = live_obs (égalité stricte)
--
--   -- nb_especes·Aves (repli cd_ref_sp)
--   SELECT
--     (SELECT COUNT(DISTINCT cd_ref_sp) FROM web.observatoire_taxon_especes WHERE rang='classe' AND nom_taxon='Aves') AS vm_sp,
--     (SELECT COUNT(DISTINCT cd_ref_sp) FROM web.observatoire_commune       WHERE classe='Aves')                       AS live_sp;
--   -- attendu : vm_sp = live_sp
-- ============================================================
