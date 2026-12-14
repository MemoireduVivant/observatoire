-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_calendrier_densite
-- Densité d'observations au grain JOUR pour le calendrier des fiches
-- espèce/taxon (Epic 17, story 17-4 — matérialisation du verdict spike 17-3).
--
-- Grain : (cd_ref × date_iso). 1 ligne par (taxon de référence × jour observé).
-- Colonnes :
--   cd_ref  (int)    — taxon de référence (tref.cd_ref, après double-jointure)
--   regne, phylum, classe, ordre, famille (text) — colonnes de PÉRIMÈTRE supra
--     (= RANG_COL de src/lib/taxonRang.ts) pour le filtre `WHERE {rang} = $1`
--   date_iso (text 'YYYY-MM-DD') — jour de date_min
--   nb_obs   (bigint) — COUNT(*) des observations ce jour-là (bigint = cohérent avec
--     buildJournalierSql live, protège contre l'overflow sur grandes bases)
--
-- ⚠️ DIVERGENCE ASSUMÉE vs la sémantique mensuelle des observatoire_* :
--   Cet agrégat est **byte-identique à `buildJournalierSql`** (taxonStatsQueries.ts) :
--   COUNT(*) groupé par to_char(date_min,'YYYY-MM-DD'),
--   filtre `date_min IS NOT NULL` SEUL. PAS de filtre mono-mois `date_trunc`,
--   PAS d'exclusion absences/invalides. Objectif = IDENTITÉ avec le calendrier
--   live actuel (« même calendrier, juste plus rapide »), PAS alignement avec la
--   sémantique mensuelle des VMs territoire. Répliquer mono-mois / exclusions
--   ferait diverger les chiffres affichés aujourd'hui (régression silencieuse).
--   (La dette « calendar route sans filtre mono-mois » du territoire est un sujet
--   distinct, hors scope ici.)
--
-- ⚠️ Double-jointure TaxRef obligatoire (`docs/sql-geonature.md`) :
--   t    : résout le cd_nom saisi (peut être un synonyme pur)
--   tref : remonte au taxon de référence (cd_nom = cd_ref), toujours renseigné
--   → capture aussi les obs saisies sous un synonyme. GROUP BY sur les colonnes
--   tref.*. PAS de find_cdref() (surcoût ×1,5 au REFRESH).
--
-- Le jour n'existe PAS dans les observatoire_* (grain zone×an×mois×cd_ref, aucun
-- EXTRACT(DAY)). Cette VM est donc un nouvel objet dédié au grain jour, sans
-- code_zone (le calendrier fiche agrège sur tout le territoire).
--
-- Consommée par /api/especes/[cd_ref]/journalier (whereCol='cd_ref') et son
-- miroir /api/taxons/[rang]/[cd_ref]/journalier (whereCol=RANG_COL[rang],
-- SUM(nb_obs) car un supra agrège plusieurs cd_ref sur la même date) via le
-- helper partagé src/lib/fiches/journalierService.ts.
--
-- ⚠️ MULTI-TENANT : les routes font un FALLBACK gracieux vers la requête live
-- `buildJournalierSql` si cette VM est absente (instances mdv sans la VM →
-- 42P01/42703 catché). vm()-compatible (préfixe ${DB_SCHEMA}). NE PAS ajouter
-- `calendrier_densite` à HEALTH_EXPECTED_VMS : c'est une VM aggregate non
-- health-checkée (comme home_global_stats / observatoire_taxon_rangs) et le
-- fallback gracieux la rend optionnelle — l'ajouter ferait boucler Coolify en
-- restart sur toute instance où elle est absente par construction (runbook 06).
-- Pour les instances mdv (AuRA) : VM équivalente via mdv-pipeline OU
-- fallback live suffit (petites bases, le live cold y reste sous le SLO).
--
-- Index UNIQUE (cd_ref, date_iso) → requis pour REFRESH CONCURRENTLY. Index
-- B-tree par colonne de périmètre supra (chacun + date_iso pour couvrir le
-- `WHERE {rang}=$1 ... ORDER BY date_iso`).
--
-- Schéma web (applicatif) — ne modifie pas gn_synthese.* / taxonomie.*.
--
-- v2 (2026-10-10, story backlog-sensibilite-4) : lit la couche de diffusion
--   (`diffusion.obs_diffusion`, docs/diffusion/couche.md) et non plus gn_synthese. Ses filtres
--   restent les siens (`date_min IS NOT NULL` seul). ⚠️ Le repli live `buildJournalierSql`
--   lit encore la source jusqu'à la story backlog-sensibilite-5b : d'ici là, VM et repli
--   divergent du volume non diffusé. Construite en `_new` par la bascule de
--   scripts/refresh_all_web_mv.sql.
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
--        ACCESS EXCLUSIVE LOCK. Les routes /journalier tombent alors en
--        fallback live (cold supra ~7,9 s) le temps du CREATE, sans 500.
--        Préférer une bascule atomique (CREATE _new + RENAME) — runbook 01.
-- ============================================================

-- 1. Réglages session (réduit la pression mémoire sur un scan complet de synthese)
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non.
SET jit = off;

-- 2. Schéma
CREATE SCHEMA IF NOT EXISTS web;

-- 3. Vue matérialisée
DROP MATERIALIZED VIEW IF EXISTS web.observatoire_calendrier_densite;

CREATE MATERIALIZED VIEW web.observatoire_calendrier_densite AS
SELECT
    tref.cd_ref::int                      AS cd_ref,
    tref.regne                            AS regne,
    tref.phylum                           AS phylum,
    tref.classe                           AS classe,
    tref.ordre                            AS ordre,
    tref.famille                          AS famille,
    to_char(d.date_min, 'YYYY-MM-DD')     AS date_iso,
    COUNT(*)::bigint                      AS nb_obs
-- ⛔ La couche de diffusion, jamais gn_synthese (story backlog-sensibilite-4) : toute
-- observation diffusée, à n'importe quel grain, compte dans le calendrier ; une observation
-- non diffusée n'y compte pas. Le jour d'une observation diluée est publié (« le mois reste
-- affiché », cadrage §8 : la dilution porte sur le lieu, jamais sur la date).
FROM diffusion.obs_diffusion d
JOIN taxonomie.taxref t    ON t.cd_nom    = d.cd_nom
JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
WHERE d.date_min IS NOT NULL
GROUP BY 1, 2, 3, 4, 5, 6, 7
WITH DATA;

-- 4. Index UNIQUE (requis pour REFRESH CONCURRENTLY) + lookup espèce.
CREATE UNIQUE INDEX idx_ocd_pk
    ON web.observatoire_calendrier_densite (cd_ref, date_iso);

-- 5. Index de périmètre supra (filtre `WHERE {rang}=$1 ORDER BY date_iso`).
CREATE INDEX idx_ocd_famille ON web.observatoire_calendrier_densite (famille, date_iso);
CREATE INDEX idx_ocd_ordre   ON web.observatoire_calendrier_densite (ordre,   date_iso);
CREATE INDEX idx_ocd_classe  ON web.observatoire_calendrier_densite (classe,  date_iso);
CREATE INDEX idx_ocd_phylum  ON web.observatoire_calendrier_densite (phylum,  date_iso);
CREATE INDEX idx_ocd_regne   ON web.observatoire_calendrier_densite (regne,   date_iso);

-- 6. Commentaire
COMMENT ON MATERIALIZED VIEW web.observatoire_calendrier_densite IS
    'Densité d''observations au grain (cd_ref × jour) pour le calendrier des fiches '
    'espèce/taxon (story 17-4). Agrégation BYTE-IDENTIQUE à buildJournalierSql '
    '(date_min IS NOT NULL seul, COUNT(*), double-jointure taxref). Divergence assumée '
    'vs sémantique mensuelle observatoire_* (pas de mono-mois ni exclusions). '
    'Fallback live gracieux si absente. Hors HEALTH_EXPECTED_VMS. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new).';

-- 7. Pas de REFRESH explicite : le `WITH DATA` ci-dessus a déjà peuplé la VM.
--    (Un REFRESH redondant doublerait le scan de gn_synthese sans bénéfice.)

-- ============================================================
-- Regression check (à exécuter post-refresh — parité VM vs requête live AC-4.3) :
--
--   -- Pour une espèce donnée (ex. cd_ref = 4001), la VM doit égaler le live :
--   SELECT date_iso, nb_obs
--   FROM web.observatoire_calendrier_densite
--   WHERE cd_ref = 4001
--   ORDER BY date_iso
--   EXCEPT
--   SELECT to_char(s.date_min, 'YYYY-MM-DD') AS date_iso, COUNT(*)::bigint AS nb_obs
--   FROM gn_synthese.synthese s
--   JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
--   JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
--   WHERE tref.cd_ref = 4001 AND s.date_min IS NOT NULL
--   GROUP BY 1;
--   -- attendu : 0 ligne (identité stricte VM ≡ live).
-- ============================================================
