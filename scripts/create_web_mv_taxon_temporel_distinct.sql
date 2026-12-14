-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_taxon_temporel_distinct
--      (story backlog-comptage-obs-distinctes-1-fiches, D1 — T1)
--
-- Jumelle de `web.observatoire_espece_temporel` pour les 5 rangs SUPRA de la fiche taxon.
-- Le bandeau « ce que ces VM corrigent, et ce qu'elles ne corrigent pas » vit en tête de
-- `scripts/create_web_mv_espece_temporel.sql` — le lire AVANT de toucher à ce fichier.
--
-- Grain : (rang, nom_taxon, an_obs, mois_obs) — AUCUNE dimension zone.
-- Mesure : nb_obs_distinct = COUNT(DISTINCT s.id_synthese).
--
-- ⛔ POURQUOI UNE SECONDE VM, ET POURQUOI LA RAISON ÉCRITE AU CADRAGE ÉTAIT FAUSSE.
-- Le cadrage justifiait cette VM par « un COUNT(DISTINCT) ne s'agrège pas, on ne peut pas
-- sommer des cd_ref pour obtenir une classe ». ⚠️ C'EST RÉFUTÉ PAR LA MESURE (2026-09-21) :
-- une observation porte exactement UN `cd_ref` (via `tref`), donc les `cd_ref` PARTITIONNENT
-- les observations et leurs comptes distincts S'ADDITIONNENT bel et bien — vérifié sur la
-- classe Aves, 0 observation sur ~1,5 M en porte deux (scan de 54 s).
--
-- ⇒ La vraie raison de cette VM est la PERFORMANCE, et elle seule : sommer à la volée tous
-- les `cd_ref` d'une classe impose de rejoindre TaxRef et de scanner la VM espèce entière à
-- chaque fiche. C'est exactement le motif qui a fait naître `observatoire_taxon_temporel`
-- (phéno·Aves : 1 572 ms en live → 0,41 ms via la VM).
--
-- ⚠️ CETTE NUANCE N'EST PAS DE L'ÉRUDITION : si l'on croit que « COUNT(DISTINCT) ne
-- s'agrège jamais », on en conclut qu'un total KPI ne peut pas être servi depuis une VM
-- temporelle, et l'on construit une TROISIÈME VM pour rien. Il n'en faut pas.
--
-- ⚠️ UNE SEULE PASSE SUR LA SOURCE. La CTE `obs` est référencée 5 fois, donc PostgreSQL la
-- matérialise (elle n'est pas inlinée) : la couche de diffusion est lue UNE fois, puis
-- agrégée 5 fois. ⛔ Ne pas « simplifier » en 5 SELECT indépendants sur la source : ce
-- serait 5 passes complètes, pour un résultat identique.
--
-- ⛔ LIT LA COUCHE DE DIFFUSION (`diffusion.obs_diffusion`, story backlog-sensibilite-4),
-- JAMAIS gn_synthese ni UNE VM AU GRAIN ZONE (AC2), y compris jamais la VM
-- espèce jumelle : ce serait correct arithmétiquement (cf. la partition mesurée ci-dessus)
-- mais cela créerait entre les deux VM une dépendance d'ORDRE au refresh, dont la violation
-- servirait des chiffres périmés sans qu'une ligne de log le dise.
--
-- ⚠️ FILTRES BYTE-IDENTIQUES à `scripts/create_web_mv.sql` + double jointure TaxRef.
-- Les 5 rangs sont les MÊMES que ceux d'`observatoire_taxon_rangs` / `_temporel`
-- (regne/phylum/classe/ordre/famille — `genre` est absent des VM, décision archi D1).
-- Le périmètre est porté par `tref`, jamais par `t` : un synonyme pur n'a pas ses colonnes
-- taxonomiques renseignées.
--
-- ⚠️ MULTI-TENANT : FALLBACK GRACIEUX côté routes si absente (42P01) ou taxon absent
-- (0 ligne) ⇒ comportement d'AVANT la story, jamais un 500, ⛔ jamais un 0 affiché.
-- NE PAS ajouter à `HEALTH_EXPECTED_VMS` (INV-005 — sinon restart-loop Coolify, runbook 06).
--
-- Index UNIQUE (rang, nom_taxon, an_obs, mois_obs) → REFRESH CONCURRENTLY + lookup.
--
-- Schéma web (applicatif) — ne modifie ni gn_synthese.*, ni ref_geo.*, ni taxonomie.*.
--
-- ============================================================
-- ⚠️⚠️⚠️ AVERTISSEMENT EXÉCUTION ⚠️⚠️⚠️
--   PREMIER DÉPLOIEMENT (VM absente) : ✅ sûr à exécuter (`psql -f ...`). DROP IF EXISTS no-op.
--   REFRESH NOCTURNE (cron prod)     : ❌ passe par scripts/refresh_all_web_mv.sql (bascule _new).
--   RE-EXÉCUTION EN PROD (schéma)    : ❌ NE PAS réexécuter tel quel (DROP+CREATE = lock). Les
--       routes tombent en fallback live le temps du CREATE. Bascule atomique — cf. runbook 01.
-- ============================================================

SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

-- ⛔ `statement_timeout = 0` — NON DÉCORATIF, et ce script est le PLUS exposé du lot :
-- mesuré ~210 s le 2026-09-21, contre un `statement_timeout` hérité de **1 min** sur la
-- base réelle. Sans cette ligne il est tué à 60 s, et l'échec est DISCRET : la VM reste
-- absente, les routes tombent en fallback live, rien ne casse à l'œil, et le déploiement
-- passe pour réussi. Portée SESSION : aucune politique serveur n'est changée.
SET statement_timeout = 0;

-- ⛔ `jit = off` — cf. scripts/create_web_mv_espece_temporel.sql : le bitcode PostGIS est
-- cassé sur certains serveurs et seul le pool applicatif est protégé, pas les scripts.
SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_taxon_temporel_distinct;

CREATE MATERIALIZED VIEW web.observatoire_taxon_temporel_distinct AS
WITH obs AS (
    -- Passe UNIQUE sur la couche. Référencée 5 fois ci-dessous ⇒ matérialisée par PostgreSQL.
    -- ⛔ La couche de diffusion, jamais gn_synthese (story backlog-sensibilite-4) ; et aucune
    -- jointure sur obs_zone_publique hors du semi-join : c'est tout l'objet de cette VM.
    SELECT
        d.id_synthese,
        EXTRACT(YEAR  FROM d.date_min)::smallint AS an_obs,
        EXTRACT(MONTH FROM d.date_min)::smallint AS mois_obs,
        tref.regne,
        tref.phylum,
        tref.classe,
        tref.ordre,
        tref.famille
    FROM diffusion.obs_diffusion d
    JOIN taxonomie.taxref t
        ON  t.cd_nom = d.cd_nom
    JOIN taxonomie.taxref tref
        ON  tref.cd_nom = t.cd_ref
    WHERE
        date_trunc('month', d.date_min) = date_trunc('month', d.date_max)
        -- Statuts lus par leur code ; un statut non renseigné est conservé (tenant INTERREG).
        AND (d.statut_observation IS NULL OR d.statut_observation <> 'No')
        AND (d.statut_validation IS NULL OR d.statut_validation NOT IN ('3', '4', '5'))
        -- ⛔ PÉRIMÈTRE DE L'OBSERVATOIRE — reproduit la jointure interne de
        -- `web.observatoire_commune` : l'observation est vue dans au moins une commune, exacte
        -- ou diluée. Les observations hors territoire et celles au grain `departement` en
        -- sortent. ⚠️ SEMI-JOIN (`EXISTS`), jamais un `JOIN` : un `JOIN` réintroduirait le
        -- multi-rattachement que cette VM existe pour neutraliser. Détail complet du piège :
        -- scripts/create_web_mv_espece_temporel.sql.
        AND EXISTS (
            SELECT 1
              FROM diffusion.obs_zone_publique z
             WHERE z.id_synthese = d.id_synthese
               AND z.zone_type_code = 'COM'
        )
)
SELECT 'regne'::text   AS rang, regne   AS nom_taxon, an_obs, mois_obs, COUNT(DISTINCT id_synthese)::bigint AS nb_obs_distinct FROM obs WHERE regne   IS NOT NULL GROUP BY regne,   an_obs, mois_obs
UNION ALL
SELECT 'phylum'::text  AS rang, phylum  AS nom_taxon, an_obs, mois_obs, COUNT(DISTINCT id_synthese)::bigint AS nb_obs_distinct FROM obs WHERE phylum  IS NOT NULL GROUP BY phylum,  an_obs, mois_obs
UNION ALL
SELECT 'classe'::text  AS rang, classe  AS nom_taxon, an_obs, mois_obs, COUNT(DISTINCT id_synthese)::bigint AS nb_obs_distinct FROM obs WHERE classe  IS NOT NULL GROUP BY classe,  an_obs, mois_obs
UNION ALL
SELECT 'ordre'::text   AS rang, ordre   AS nom_taxon, an_obs, mois_obs, COUNT(DISTINCT id_synthese)::bigint AS nb_obs_distinct FROM obs WHERE ordre   IS NOT NULL GROUP BY ordre,   an_obs, mois_obs
UNION ALL
SELECT 'famille'::text AS rang, famille AS nom_taxon, an_obs, mois_obs, COUNT(DISTINCT id_synthese)::bigint AS nb_obs_distinct FROM obs WHERE famille IS NOT NULL GROUP BY famille, an_obs, mois_obs

WITH DATA;

CREATE UNIQUE INDEX idx_ottd_pk
    ON web.observatoire_taxon_temporel_distinct (rang, nom_taxon, an_obs, mois_obs);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.observatoire_taxon_temporel_distinct;

-- ============================================================
-- Regression check (post-refresh) — parité contre la SOURCE :
--
--   SELECT SUM(nb_obs_distinct)::bigint
--     FROM web.observatoire_taxon_temporel_distinct
--    WHERE rang = 'classe' AND nom_taxon = 'Aves';
--   -- doit égaler le COUNT(DISTINCT id_synthese) recalculé depuis gn_synthese (mêmes filtres).
--
-- ⚠️ Le golden qui fait foi compare CHAQUE POINT DE SÉRIE, jamais le seul total :
--   npx tsx scripts/golden_comptage_obs_distinctes.ts
-- ============================================================
