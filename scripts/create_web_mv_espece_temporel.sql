-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_espece_temporel
--      (story backlog-comptage-obs-distinctes-1-fiches, D1 — T1)
--
-- ⛔ CE QUE CETTE VM EXISTE POUR CORRIGER, ET CE QU'ELLE NE CORRIGE PAS.
--
-- `gn_synthese.cor_area_synthese` rattache une observation à TOUTES les zones que sa
-- géométrie intersecte. C'est le comportement CORRECT de GeoNature, et les rattachements
-- sont LÉGITIMES : mesuré le 2026-09-12 sur le lot SiRF, aucun `ST_Point` n'atteint deux
-- communes (0 sur 1 189 702 — une loi géométrique), et la surface médiane croît de façon
-- monotone avec le nombre de communes touchées (13,33 km² à 8 communes et plus). ⛔ RIEN
-- N'EST À CORRIGER EN BASE : borner les rattachements détruirait de l'information vraie.
--
-- Le défaut est EXCLUSIVEMENT cross-zones. `web.observatoire_commune` est au grain
-- (commune × an × mois × cd_ref) : une observation y occupe N lignes, toutes de zone
-- DIFFÉRENTE. Donc :
--   - toute somme qui NE FRANCHIT PAS la frontière de zone est EXACTE (carte choroplèthe,
--     `territoire_stats_summary`, `home_commune_stats`, toute page territoire — mesuré sur
--     les 3 787 communes : gonflement 0,0 %, corrélation de rang 1,0000, écart de rang 0) ;
--   - une FICHE espèce agrège SANS restriction de zone : son `SUM(nb_obs)` franchit la
--     frontière et compte une observation une fois par commune touchée.
--
-- ⛔ ET LE DÉFAUT N'EST PAS UNIFORME DANS LE TEMPS — c'est ce qui rend la story bloquante.
-- Les courbes sont indexées sur l'ANNÉE D'OBSERVATION, pas sur la date d'import : il n'y a
-- aucune marche, mais un GRADIENT (la part de géométries étendues a varié par décennie).
-- Mesuré sur la base entière : de 2014 à 2022 l'observatoire affichait +8 % (368 794 →
-- 398 847) là où la réalité est +50 % (244 191 → 366 773). ⚠️ Un chiffre faux se redresse
-- dans la tête du lecteur (« il surcompte d'un quart ») ; UNE PENTE FAUSSE, NON.
--
-- ⛔ AUCUNE VM EXISTANTE N'EST MODIFIÉE (D1). `nb_obs` garde son sens — il compte des
-- RATTACHEMENTS, il est JUSTE au grain zone, et c'est lui qui sert la carte. Le défaut
-- n'était pas de compter les liens, c'était de les appeler observations.
--
-- ------------------------------------------------------------
-- Grain : (cd_ref, an_obs, mois_obs) — AUCUNE dimension zone, c'est tout l'objet.
-- Mesure : nb_obs_distinct = COUNT(DISTINCT s.id_synthese).
--
-- ⚠️ POURQUOI UN RECALCUL DEPUIS LA SOURCE, ET PAS UNE COLONNE AJOUTÉE À L'EXISTANT.
-- Un `COUNT(DISTINCT)` cross-zones est une propriété D'ENSEMBLE : aucune colonne ajoutée au
-- grain zone ne peut le porter, puisque l'information « ces N lignes sont la même
-- observation » est précisément ce que le grain zone a détruit. ⛔ La VM lit donc
-- `gn_synthese.synthese` et JAMAIS une VM au grain zone (AC2). Les deux VM d'agrégats taxon
-- existantes héritent du gonflement pour cette raison exacte : elles font un `SUM(nb_obs)`
-- sur `web.observatoire_commune`, c'est-à-dire un SUM qui franchit déjà la frontière.
--
-- ⚠️ LA SOMMABILITÉ SUR L'AXE TEMPS EST CE QUI PERMET DE SERVIR LE KPI TOTAL D'ICI, et elle
-- est MESURÉE, pas supposée (2026-09-21, Pinson des arbres 4564) : une observation a
-- exactement UNE `date_min`, donc elle occupe exactement UNE ligne de cette VM pour un
-- cd_ref donné ⇒ `SUM(nb_obs_distinct)` sur (an, mois) = 89 092 = le `COUNT(DISTINCT
-- id_synthese)` recalculé depuis la source. Égalité stricte. C'est pourquoi le KPI, la
-- phéno, l'annuel et l'an×mois d'une fiche espèce tombent TOUS de cette seule VM — et
-- pourquoi ils ne peuvent pas se contredire entre eux (risque nommé au cadrage).
--
-- ⚠️ FILTRES BYTE-IDENTIQUES à `scripts/create_web_mv.sql` (mono-mois, hors absences, hors
-- statuts de validation 3/4/5) + DOUBLE JOINTURE TaxRef (`docs/sql-geonature.md`) : le
-- périmètre de cette VM doit être LE MÊME que celui des VM de zone, sinon l'écart mesuré
-- entre les deux ne serait plus le gonflement mais un mélange de gonflement et de périmètre.
--
-- ⛔ ET LE PÉRIMÈTRE NE SE LIT PAS DANS LE SEUL `WHERE` — c'est le piège de cette story, il
-- est MUET, et il s'est déclenché (2026-09-21). `web.observatoire_commune` porte un filtre
-- IMPLICITE que sa clause `WHERE` ne montre pas : sa JOINTURE INTERNE sur
-- `cor_area_synthese` → `l_areas` (type `COM`) écarte toute observation rattachée à AUCUNE
-- commune. Mesuré : **120 078 observations sur 5 160 563 (2,33 %)** sont dans ce cas — des
-- observations hors du territoire de l'observatoire (le bornage Hauts-de-France a été fait
-- EN BASE, par les rattachements).
--
-- ⚠️ SANS le `EXISTS` ci-dessous, cette VM comptait PLUS que la somme de zone sur certaines
-- années — arithmétiquement impossible à périmètre égal, et c'est ce drapeau qui a révélé
-- l'écart (Aves 2001 : 39 827 contre 37 327 en somme de zone ; restreint : 37 127 ✔).
-- ⛔ Le retirer ferait compter à une fiche des observations situées HORS du territoire
-- qu'elle prétend décrire : on remplacerait un mensonge par un autre, sur la page même que
-- cette story répare, et aucun compteur de zone ne pourrait plus jamais s'y raccorder.
--
-- ⚠️ CONSÉQUENCE ASSUMÉE, ÉCRITE ICI PARCE QU'ELLE CONTREDIT LE CADRAGE : le cadrage fixait
-- le KPI du Pinson des arbres (4564) à **89 092**. Ce chiffre est celui du périmètre LARGE
-- (sans rattachement) ; le périmètre de l'observatoire en rend **88 375**. La différence est
-- de 717 observations hors territoire. C'est 88 375 qui est servi.
-- ⛔ Les prédicats de statut tolèrent le NULL (`IS NULL OR <>`) : sur un tenant dont les
-- statuts ne sont pas renseignés, un `<>` nu vaut NULL et LA VM SE CONSTRUIT VIDE, sans erreur
-- et sans un log (mesuré le 2026-09-08 sur le tenant INTERREG). Ne pas « simplifier » ces deux
-- `IS NULL OR`. (Les statuts se lisent par leur code depuis la story 4 : plus de COALESCE à -1.)
--
-- ⚠️ MULTI-TENANT : FALLBACK GRACIEUX côté routes si absente (42P01) ou taxon absent
-- (0 ligne) ⇒ comportement d'AVANT la story, jamais un 500, ⛔ JAMAIS UN 0 AFFICHÉ (un
-- compteur à zéro est un mensonge pire que le gonflement). NE PAS ajouter cette VM à
-- `HEALTH_EXPECTED_VMS` (INV-005 — sinon restart-loop Coolify 90 s, runbook 06).
-- Miroir `mdv-pipeline/sql/` pour AuRA (repo séparé) OU le fallback live suffit.
--
-- Index UNIQUE (cd_ref, an_obs, mois_obs) → REFRESH CONCURRENTLY + lookup.
--
-- Schéma web (applicatif) — ne modifie ni gn_synthese.*, ni ref_geo.*, ni taxonomie.*.
--
-- ============================================================
-- v3 (2026-10-10, story backlog-sensibilite-4) : lit la couche de diffusion
--   (`diffusion.obs_diffusion`, docs/diffusion/couche.md) et non plus gn_synthese : ce qui
--   est dit plus haut de « la source » vaut désormais pour la couche, qui est la source
--   publique. Le semi-join « au moins une commune » passe par `obs_zone_publique`. Statuts
--   lus par leur code. Construite en `_new` par la bascule de refresh_all_web_mv.sql.
-- ============================================================
-- ⚠️⚠️⚠️ AVERTISSEMENT EXÉCUTION ⚠️⚠️⚠️
--   PREMIER DÉPLOIEMENT (VM absente) : ✅ sûr à exécuter (`psql -f ...`). DROP IF EXISTS no-op.
--   REFRESH NOCTURNE (cron prod)     : ❌ passe par scripts/refresh_all_web_mv.sql (bascule _new).
--   RE-EXÉCUTION EN PROD (schéma)    : ❌ NE PAS réexécuter tel quel (DROP+CREATE = lock). Les
--       routes tombent en fallback live le temps du CREATE. Bascule atomique — cf. runbook 01.
-- ============================================================

-- 1. Réglages session (réduit la pression mémoire partagée)
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

-- ⛔ `statement_timeout = 0` — NON DÉCORATIF. Mesuré le 2026-09-21 : une base réelle
-- impose un `statement_timeout` hérité de **1 min**, et ce script met ~140 s (sa jumelle
-- taxon, ~210 s). Sans cette ligne, l'opérateur qui lance `psql -f …` voit
-- `canceling statement due to statement timeout` et repart avec une VM ABSENTE — ce qui
-- ne casse rien de visible (les routes tombent en fallback live) et laisse donc croire au
-- déploiement réussi. Le réglage est de PORTÉE SESSION : il ne change aucune politique
-- serveur et ne survit pas au script.
--
-- ⚠️ L'INSTRUCTION AVAIT ÉTÉ OUBLIÉE sous ce commentaire à la première écriture, et le
-- script échouait donc exactement comme décrit ci-dessus. Un commentaire n'exécute rien.
SET statement_timeout = 0;

-- ⛔ `jit = off` — NON DÉCORATIF, et ce n'est pas une optimisation.
-- Sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le seuil JIT
-- fait tomber la session en FATAL. Le pool applicatif est protégé (`jit=off` posé à la
-- connexion) ; LES SCRIPTS NE LE SONT PAS. Cette VM agrège plusieurs millions de lignes,
-- donc elle est exactement dans la classe de plans concernée.
SET jit = off;

-- ⛔ `enable_nestloop = off` — mesuré sur la démo le 2026-10-12 (bascule de la story
-- backlog-sensibilite-4, AC7). Le filtre mono-mois fait estimer ~26 000 observations pour
-- 5,1 millions : le planificateur choisit alors 5,1 millions de lectures d'index sur les liens
-- exacts (172 s, puis 376 s avec l'ancien semi-join), contre 51 s en jointures par hachage
-- (80 s avant la couche). RÉINITIALISÉ en fin de script : ce fichier est concaténé aux autres
-- dans le bloc de bascule de refresh_all_web_mv.sql, et le réglage ne doit pas les suivre.
SET enable_nestloop = off;

-- 2. Schéma
CREATE SCHEMA IF NOT EXISTS web;

-- 3. Vue matérialisée
DROP MATERIALIZED VIEW IF EXISTS web.observatoire_espece_temporel;

CREATE MATERIALIZED VIEW web.observatoire_espece_temporel AS
SELECT
    tref.cd_nom                                        AS cd_ref,
    EXTRACT(YEAR  FROM d.date_min)::smallint           AS an_obs,
    EXTRACT(MONTH FROM d.date_min)::smallint           AS mois_obs,

    -- ⛔ LE NOM PORTE LA RÈGLE, et ce n'est pas du confort de lecture.
    -- `nb_obs` (VM de zone) compte des RATTACHEMENTS et s'additionne par zone ;
    -- `nb_obs_distinct` compte des OBSERVATIONS et NE S'ADDITIONNE PAS par zone.
    -- Deux noms distincts parce qu'un call-site qui les mélange ne casse RIEN DE VISIBLE.
    -- Garde statique de dépôt : src/lib/__tests__/comptageZoneCablage.test.ts.
    COUNT(DISTINCT d.id_synthese)::integer             AS nb_obs_distinct

-- ⛔ LA COUCHE DE DIFFUSION, JAMAIS gn_synthese (story backlog-sensibilite-4) : une ligne par
-- couple (observation DIFFUSÉE, zone), exacte ou diluée. Une observation non diffusée n'y est
-- pas, et ne compte donc dans aucun total. docs/diffusion/couche.md.
--
-- ⛔ PÉRIMÈTRE DE L'OBSERVATOIRE : seules les lignes de commune (`zone_type_code = 'COM'`),
-- comme la jointure interne de `web.observatoire_commune`. Une observation au grain
-- `departement` en sort (aucune commune ne contient un département) ; une observation à la
-- maille y reste.
--
-- ⛔ UNE LIGNE PAR COMMUNE, DONC LE COUNT(DISTINCT) EST VITAL : une observation précise sur une
-- frontière a deux communes, une observation à la maille une vingtaine. `COUNT(*)` ou une
-- jointure de plus réintroduirait le multi-rattachement que cette VM neutralise, EN SILENCE.
-- Lire `obs_zone_publique` directement remplace l'ancien `obs_diffusion` + `EXISTS` sur la même
-- vue : même résultat (mêmes colonnes, venues de `sensi.obs_publique`), 376 s → 51 s.
FROM diffusion.obs_zone_publique d

-- Double jointure TaxRef (`docs/sql-geonature.md`), sur le cd_nom saisi que la couche garde :
--   t    : résout le cd_nom saisi (peut être un synonyme pur)
--   tref : remonte au taxon de référence (cd_nom = cd_ref), toujours renseigné
-- Les deux jointures sont 1:1 (taxref.cd_nom est clef primaire) ⇒ elles ne multiplient
-- AUCUNE ligne.
JOIN taxonomie.taxref t
    ON  t.cd_nom = d.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

WHERE
    -- Filtre mono-mois, identique aux VMs de zone (scripts/create_web_mv.sql)
    date_trunc('month', d.date_min) = date_trunc('month', d.date_max)

    -- Absences et observations douteuses, invalides, non évaluables : lues par leur CODE, et
    -- un statut NON RENSEIGNÉ est conservé (un `<>` nu viderait la VM, tenant INTERREG).
    AND (d.statut_observation IS NULL OR d.statut_observation <> 'No')
    AND (d.statut_validation IS NULL OR d.statut_validation NOT IN ('3', '4', '5'))

    -- Périmètre de l'observatoire : au moins une commune (voir le FROM).
    AND d.zone_type_code = 'COM'

GROUP BY
    tref.cd_nom,
    EXTRACT(YEAR  FROM d.date_min)::smallint,
    EXTRACT(MONTH FROM d.date_min)::smallint

WITH DATA;

-- 4. Index unique (requis pour REFRESH CONCURRENTLY)
CREATE UNIQUE INDEX idx_oet_pk
    ON web.observatoire_espece_temporel (cd_ref, an_obs, mois_obs);

-- 5. Index de lookup — toutes les lectures filtrent sur cd_ref seul
CREATE INDEX idx_oet_cd_ref
    ON web.observatoire_espece_temporel (cd_ref);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.observatoire_espece_temporel;

-- Le réglage du planificateur ne suit pas ce script (voir l'en-tête).
RESET enable_nestloop;

-- ============================================================
-- Regression check (post-refresh) — parité contre la SOURCE, pas contre une autre VM :
--
--   -- Le total d'une espèce doit égaler le COUNT(DISTINCT) recalculé depuis gn_synthese,
--   -- AU MÊME PÉRIMÈTRE (semi-join commune inclus — sinon on compare deux univers).
--   -- Attendu sur une base réelle au 2026-09-21, Pinson des arbres (4564) : 88 375
--   -- (là où SUM(nb_obs) de web.observatoire_commune rend 105 053, soit +18,9 %).
--   SELECT SUM(nb_obs_distinct)::bigint
--     FROM web.observatoire_espece_temporel WHERE cd_ref = 4564;
--
-- ⚠️ Le golden qui fait foi compare CHAQUE POINT DE SÉRIE, jamais le seul total : un
-- contrôle sur les totaux serait VERT pendant que la courbe reste fausse.
--   npx tsx scripts/golden_comptage_obs_distinctes.ts
-- ============================================================
