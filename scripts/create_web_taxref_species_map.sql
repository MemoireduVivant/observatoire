-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.taxref_species_map
-- Repli « infra-spécifique → espèce » : mappe chaque taxon VALIDE de TaxRef
-- sur le cd_ref de son espèce parente (rang ES), pour que le comptage
-- « nombre d'espèces » (câblé par la story 20-2) cesse de compter une
-- sous-espèce et son espèce comme deux espèces distinctes.
--
-- ⚠️ CETTE MAP EST LA DÉFINITION DE « QU'EST-CE QU'UNE ESPÈCE » POUR TOUT LE PRODUIT
--   (story backlog-comptage-especes-rangs-supra, décision D2). Un taxon ABSENT de la
--   map n'est pas comptable comme espèce — nulle part, sur aucune surface. C'est le
--   SEUL endroit où cette frontière se décide ; aucune route, aucun dashboard, aucune
--   représentation ne la redécide.
--
-- Grain : 1 ligne par taxon valide → (cd_ref, cd_ref_sp).
--   - taxon de rang ES ou AGES    → cd_ref_sp = cd_ref (se replie sur lui-même)
--   - taxon infra-ES (SSES, VAR,  → cd_ref_sp = cd_ref de l'ancêtre de rang ES
--     FO, CAR, FOES, SSFO, RACE, MO)
--   - taxon de rang >= genre       → ABSENT de la map (pas de ligne, pas de NULL) :
--     en remontant cd_sup on ne rencontre jamais ES/AGES → aucune ligne émise.
--
-- ── Frontière « espèce » : ES **+ AGES** (Q1, tranchée le 2026-08-03) ───────────
--   `AGES` (agrégat d'espèces) est TERMINAL au même titre que `ES` : il se replie sur
--   lui-même et compte pour UNE espèce. Motif, écrit une fois et non déduit d'un
--   tenant : un agrégat porte un nom BINOMIAL et correspond à une détermination de
--   niveau spécifique (complexe cryptique) — le compter 0 est plus faux que le
--   compter 1. La base FAUNE mesurée sous-estime l'enjeu (2 lignes AGES : Pemphredon
--   lethifer, Psenulus pallipes) ; sur une instance FLORE (AuRA) les agrégats
--   botaniques (Taraxacum, Rubus fruticosus agg., Ranunculus auricomus agg.) sont
--   massifs et systématiquement comptés comme taxons par les botanistes.
--
--   ⚠️ Sûreté vérifiée : la récursion PART du taxon lui-même, donc un `ES` s'arrête
--   immédiatement sur lui-même. Ajouter `AGES` comme terminal ne re-route JAMAIS une
--   espèce vers un agrégat parent — cela n'ajoute qu'un point d'arrêt pour les taxons
--   qui SONT des agrégats.
--
--   Écart mesuré sur une base réelle (2026-08-03) : sans AGES 7 919 espèces, avec 7 921.
--
-- ⚠️ GÉNÉRICITÉ NON NÉGOCIABLE (ADR-20-04, story 20-1) : le repli est calculé
--   par CTE RÉCURSIVE remontant taxonomie.taxref.cd_sup jusqu'au rang ES.
--   Il ne dépend d'AUCUN objet custom Picardie (taxonomie.pn_custom_taxref_tree*,
--   taxonomie.pn_custom_find_cdref_sp() — ABSENTS d'AuRA/mdv). Le même
--   script produit un résultat correct sur TOUTES les instances TaxRef-natives.
--
-- Volumétrie de référence d'une base réelle (ADR-20-04, 2026-07-08) :
--   228 039 lignes au total, dont 16 056 repliées (cd_ref_sp <> cd_ref, ~7 %).
--   Rangs infra-ES concernés : SSES, VAR, FO, CAR, FOES, SSFO, RACE, MO.
--   AC d'équivalence (20-1 AC4) : reproduit à 100 % la matview de référence
--   taxonomie.pn_custom_taxref_tree_sp (cd_ref → cd_ref_sp) sur cette base.
--
-- Consommée (à partir de la story 20-2) par le câblage du comptage
--   COUNT(DISTINCT cd_ref) → COUNT(DISTINCT cd_ref_sp). Cette story 20-1 ne
--   câble RIEN : elle crée l'objet et l'ajoute au refresh. Le comptage réel
--   reste inchangé partout tant que 20-2 n'est pas livrée.
--
-- ⚠️ MULTI-TENANT : script en `web.` littéral (variante `web`) — le runtime
--   passe par vm() côté Node (src/lib/dbSchema.ts). L'équivalent mdv.* vit dans
--   mdv-pipeline (repo séparé). NE PAS ajouter taxref_species_map à
--   HEALTH_EXPECTED_VMS : VM aggregate/enrichissement non health-checkée (même
--   règle que observatoire_taxon_rangs / home_global_stats) — l'ajouter ferait
--   boucler Coolify en restart sur toute instance où elle est absente.
--
-- Index UNIQUE (cd_ref) → permet REFRESH CONCURRENTLY + lookup O(log n).
--
-- Schéma web (applicatif) — lit taxonomie.taxref (source GeoNature) en amont,
--   ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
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
--        ACCESS EXCLUSIVE LOCK. Préférer une bascule atomique
--        (CREATE _new + RENAME) — cf. runbook 01, même logique.
-- ============================================================

-- Réglages session (réduit la pression mémoire au build de la CTE récursive)
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non
-- (story backlog-sensibilite-4, AC8).
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.taxref_species_map;

CREATE MATERIALIZED VIEW web.taxref_species_map AS
WITH RECURSIVE anc AS (
    -- Seed : chaque taxon VALIDE (cd_nom = cd_ref), on part de lui-même.
    -- On ne peuple la map qu'à partir des taxons valides — les synonymes sont
    -- résolus en amont par la double jointure taxref des VMs observatoire_*.
    SELECT
        t.cd_ref  AS cd_ref,   -- clé : le taxon d'origine dont on cherche l'espèce
        t.cd_nom  AS node_cd,  -- nœud courant remonté dans l'arbre (toujours valide)
        t.cd_sup  AS cd_sup,
        t.id_rang AS id_rang,
        1         AS depth     -- garde-fou anti-boucle (cf. clause WHERE de la récursion)
    FROM   taxonomie.taxref t
    WHERE  t.cd_nom = t.cd_ref

    UNION ALL

    -- Récursion : tant que le nœud courant n'est PAS terminal (ES / AGES), on remonte
    -- au parent via cd_sup. La jointure p.cd_nom = p.cd_ref force à ne remonter que
    -- par des taxons valides (évite un cd_sup pointant un synonyme). Si cd_sup
    -- est NULL ou ne matche aucun parent valide, la récursion s'arrête
    -- naturellement (racines de l'arbre) — pas de boucle possible sur un DAG
    -- ascendant TaxRef bien formé. Garde-fou `depth < 30` : la profondeur
    -- taxonomique réelle (ES→…→règne) ne dépasse jamais ~10 niveaux ; ce plafond
    -- protège uniquement contre une anomalie de données (cd_sup cyclique) qui
    -- ferait sinon boucler le REFRESH indéfiniment au lieu d'échouer proprement.
    SELECT
        a.cd_ref,
        p.cd_nom,
        p.cd_sup,
        p.id_rang,
        a.depth + 1
    FROM   anc a
    JOIN   taxonomie.taxref p
           ON p.cd_nom = a.cd_sup
          AND p.cd_nom = p.cd_ref
    WHERE  a.id_rang NOT IN ('ES', 'AGES')
      AND  a.depth < 30
)
-- On ne conserve que le nœud TERMINAL (ES / AGES) atteint en remontant : son cd_nom
-- (== cd_ref car valide) est le cd_ref_sp du taxon d'origine. Les taxons dont la
-- remontée ne rencontre jamais de terminal (rang >= genre) n'émettent aucune ligne —
-- ils ne sont donc comptables comme espèce nulle part (D2).
SELECT
    anc.cd_ref              AS cd_ref,
    anc.node_cd             AS cd_ref_sp
FROM   anc
WHERE  anc.id_rang IN ('ES', 'AGES');

-- Index UNIQUE sur cd_ref : clé de la map (un taxon valide a un seul cd_ref_sp).
-- Requis pour REFRESH MATERIALIZED VIEW CONCURRENTLY.
CREATE UNIQUE INDEX idx_taxref_species_map_cd_ref
    ON web.taxref_species_map (cd_ref);

COMMENT ON MATERIALIZED VIEW web.taxref_species_map IS
    'Repli infra-spécifique → espèce (cd_ref → cd_ref_sp) via CTE récursive sur '
    'taxonomie.taxref.cd_sup jusqu''au rang ES. Générique (aucun objet custom '
    'Picardie), story 20-1 / ADR-20-04. Reconstruite en tête de la bascule de '
    'scripts/refresh_all_web_mv.sql. Hors HEALTH_EXPECTED_VMS.';

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.taxref_species_map;

-- ============================================================
-- Regression check (à exécuter post-refresh) :
--
--   -- (1) Compte total : > 228 039 depuis l'ajout d'AGES (référence 20-1 : 228 039 sans AGES)
--   SELECT count(*) FROM web.taxref_species_map;
--
--   -- (2) Compte replié (cd_ref_sp <> cd_ref) — référence 20-1 : 16 056
--   SELECT count(*) FROM web.taxref_species_map WHERE cd_ref_sp <> cd_ref;
--
--   -- (3) Les AGES sont bien présents et repliés sur eux-mêmes (Q1)
--   SELECT count(*) FROM web.taxref_species_map m
--   JOIN taxonomie.taxref t ON t.cd_nom = m.cd_ref
--   WHERE t.id_rang = 'AGES' AND m.cd_ref_sp = m.cd_ref;   -- attendu : tous les AGES valides
--
--   -- (4) Test ponctuel : la SSES 971792 doit se replier sur l'ES 971791
--   SELECT cd_ref_sp FROM web.taxref_species_map WHERE cd_ref = 971792;  -- attendu 971791
--
--   -- (5) Golden de comptage par surface (AC3 de la story) — DOIT être vert après refresh :
--   --     npx tsx scripts/spike_comptage_especes_golden.ts
--
-- ⚠️ L'AC4 d'équivalence stricte de la story 20-1 (FULL OUTER JOIN contre
--   taxonomie.pn_custom_taxref_tree_sp, objet CUSTOM Picardie) NE VAUT PLUS et a été
--   retirée : depuis l'ajout d'AGES, cette map DIVERGE volontairement de la référence
--   Picardie sur les lignes AGES. Une divergence sur ces lignes est le comportement
--   ATTENDU, pas une régression — l'y comparer ferait conclure l'inverse.
-- ============================================================
