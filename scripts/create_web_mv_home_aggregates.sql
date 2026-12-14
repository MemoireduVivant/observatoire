-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VMs : web.home_global_stats + web.territoire_stats_summary + web.home_emprise (story backlog-territoires-3)
-- Agrégats précalculés pour la home page (compteurs globaux + cards par zone)
-- Pattern dupliqué de scripts/create_web_mv_geom_simplified.sql.
--
-- Sources : web.observatoire_{commune,znieff,ens,protection,epci,mailles}
-- (VMs grain fin `(code_zone × an × mois × cd_ref)` rafraîchies en amont
--  par scripts/refresh_all_web_mv.sql)
-- + diffusion.obs_zone_publique (la couche de diffusion, story backlog-sensibilite-4) pour
--   le SEUL comptage d'observations distinctes (cf. bandeau « DEUX BLOCS » ci-dessous).
--
-- Objectifs :
--   1. home_global_stats         — 1 ligne par type de territoire
--                                   (`area_type, total_obs, total_obs_distinct, total_esp`)
--                                   utilisée par /api/data/global-stats
--   2. territoire_stats_summary  — 1 ligne par zone, mailles comprises
--                                   (`area_type, code, nom, nb_obs, nb_esp`)
--                                   utilisée par /api/territoires/stats
--
-- Types couverts home_global_stats        : com, znieff, ens, pnr, rnn, epci, mailles (7)
-- Types couverts territoire_stats_summary : com, znieff, ens, pnr, rnn, epci, mailles (7)
--   → ⛔ les mailles y sont, et doivent y rester. La Sidebar ne liste pas les mailles,
--     mais la carte choroplèthe SANS filtre lit cette vue pour TOUT type (via
--     /api/territoires/stats). Sans ligne `mailles`, la route rend `200 []` et la légende
--     dit « Aucune donnée à afficher » : la carte d'une instance servie aux mailles reste
--     vide en silence (story backlog-choropleth-mailles-sans-filtre, 2026-10-11 ; l'exclusion
--     venait de backlog-perf-home-precompute-aggregates).
--
-- pnr / rnn partagent web.observatoire_protection (discriminés via WHERE type_zone).
--
-- [20-2 / ADR-20-04] Le « nombre d'espèces » (total_esp / nb_esp) compte
--   COUNT(DISTINCT cd_ref_sp) — colonne de repli infra-spécifique → espèce portée
--   par les observatoire_* : une sous-espèce et son espèce ne comptent plus pour deux.
--
-- ⚠️ [backlog-comptage-especes-rangs-supra] `cd_ref_sp` est NULLABLE depuis cette story :
--   NULL = « ce taxon n'est pas une espèce » (genre, famille, ordre…). Ce fichier n'a
--   PAS été modifié, et c'est le point : `COUNT(DISTINCT expr)` IGNORE nativement les
--   NULL, donc les 14 comptages ci-dessous se corrigent d'eux-mêmes au refresh. Ne PAS
--   « réparer » en ajoutant un COALESCE ni un FILTER — ce serait rétablir le
--   sur-comptage de +18,4 % que la story a retiré, silencieusement.
--   `SUM(nb_obs)` est intouché : les observations d'un taxon au genre restent comptées (D4).
--
-- ============================================================
-- ⛔ DEUX BLOCS SE RESSEMBLENT DANS CE FICHIER, ET UN SEUL EST FAUX.
--    (story backlog-comptage-obs-distinctes-2-accueil)
--
-- `gn_synthese.cor_area_synthese` rattache une observation à TOUTES les zones que sa
-- géométrie intersecte. C'est le comportement CORRECT de GeoNature, et les rattachements
-- sont LÉGITIMES (story 1, Faits 1 à 3 : aucun ST_Point n'atteint deux communes, 0 sur
-- 1 189 702). ⛔ RIEN N'EST À CORRIGER EN BASE.
--
-- Le défaut est EXCLUSIVEMENT cross-zones, et c'est ce qui sépare les deux blocs :
--
--   VM 1 `home_global_stats`        — `SUM(nb_obs)` SANS `GROUP BY` ⇒ la somme FRANCHIT la
--     frontière de zone : une observation couvrant huit communes y pèse huit. Mesuré sur
--     une base réelle le 2026-09-21 : 6 359 611 affichés pour 5 040 485 observations réelles
--     (+26,2 % sur `com`). ⚠️ L'AMPLEUR DÉPEND DU ZONAGE — epci +3,9 %, mailles +6,7 %,
--     znieff +13,1 %, com +26,2 %, ens +158,8 % (pnr et rnn : ~0 %) ⇒ ⛔ AUCUN FACTEUR
--     GLOBAL NE PEUT CORRIGER CE BANDEAU. Chaque ligne a besoin de son propre comptage.
--
--   VM 2 `territoire_stats_summary` — `SUM(nb_obs) … GROUP BY code` ⇒ la somme est BORNÉE
--     à une zone, donc EXACTE (mesuré sur les 3 787 communes : gonflement 0,0 %,
--     corrélation de rang 1,0000). ⛔ NE PAS « HARMONISER » LES DEUX BLOCS : le second est
--     juste, classement compris, et c'est lui qui alimente la carte choroplèthe d'accueil.
--     Le corriger casserait une surface qui n'a jamais menti.
--
-- ⛔ DEUX MESURES, DEUX NOMS, ET LE MÉLANGE NE CASSE RIEN DE VISIBLE (D1) :
--   `total_obs`          compte des RATTACHEMENTS observation ↔ territoire. Il RESTE, et il
--                        répond correctement à cette question-là. C'est la même mesure
--                        (`nb_obs`) qui sert la carte. ADDITIF par zone.
--   `total_obs_distinct` compte des OBSERVATIONS (`COUNT(DISTINCT id_synthese)`), au
--                        périmètre de chaque type. NON ADDITIF par zone, par construction.
--
-- ⚠️ LE COMPTAGE DISTINCT SE CALCULE DEPUIS LA COUCHE DE DIFFUSION (la source publique depuis
-- la story backlog-sensibilite-4, jamais plus gn_synthese), ⛔ JAMAIS DEPUIS UNE VM AU GRAIN
-- ZONE : « ces N lignes sont la même observation » est précisément l'information que le
-- grain zone a détruite. Aucune colonne ajoutée à l'existant ne peut la porter.
--
-- ⚠️ ÉCART ASSUMÉ AVEC LA DÉCISION D2 DE LA STORY, ET IL EST MOTIVÉ. D2 prescrivait de
-- dériver la valeur de `web.observatoire_espece_temporel` (story 1) pour n'avoir qu'une
-- source. Ce serait exact pour `com` — l'égalité est MESURÉE (5 040 485 des deux côtés,
-- 2026-09-21) — mais IMPOSSIBLE pour les six autres types : cette VM n'a AUCUNE dimension
-- zone (c'est tout son objet) et porte le périmètre commune en dur, donc elle ne peut pas
-- répondre pour `ens` ou `epci`, que l'AC5 exige. Et l'en faire dépendre ferait entrer une
-- VM DÉLIBÉRÉMENT FACULTATIVE (hors HEALTH_EXPECTED_VMS, fallback gracieux, absente des
-- instances mdv) dans la définition d'une VM qui est un PRÉREQUIS DE DÉPLOIEMENT : sur un
-- tenant sans miroir, `home_global_stats` ne se créerait plus du tout, et l'accueil
-- tomberait en 500. Le risque que D2 nommait — deux sources qui divergent — est donc borné
-- autrement : par un golden qui compare les deux au REFRESH
-- (`npx tsx scripts/golden_comptage_accueil.ts`).
-- ============================================================
--
-- Index UNIQUE sur les 2 VMs pour permettre `REFRESH MATERIALIZED VIEW CONCURRENTLY`
-- (cf. scripts/refresh_all_web_mv.sql).
--
-- Schéma web (applicatif) — ne modifie pas gn_synthese.* / ref_geo.*.
--
-- ============================================================
-- ⚠️⚠️⚠️ AVERTISSEMENT EXÉCUTION ⚠️⚠️⚠️
--
--   PREMIER DÉPLOIEMENT (base vide, VMs absentes) :
--     ✅ Script sûr à exécuter en l'état (`psql -f ...`). DROP IF EXISTS no-op.
--
--   REFRESH NOCTURNE (cron prod) :
--     ❌ N'utilise PAS ce fichier. Le refresh nocturne passe par
--        `scripts/refresh_all_web_mv.sql` (bascule : construite en _new, RENAME en une transaction).
--
--   RE-EXÉCUTION EN PROD (changement de schéma, ajout de type) :
--     ❌ NE PAS réexécuter ce script tel quel — le DROP + CREATE coupe les
--        routes /api/data/global-stats et /api/territoires/stats pendant la
--        durée du CREATE + REFRESH initial (lignes 78-79 prennent un
--        ACCESS EXCLUSIVE LOCK qui bloque les lecteurs).
--     ✅ Suivre la stratégie de bascule atomique documentée dans
--        `docs/runbooks/01-rollback-vm-geom-simplified.md` (stratégie 2)
--        — même logique applicable aux 2 VMs ci-dessous (CREATE _new + RENAME
--        atomique en transaction). Sub-seconde de latency spike, pas de 500.
-- ============================================================

-- ─── Réglages de session ──────────────────────────────────────────────────
--
-- ⛔ `statement_timeout = 0` — NON DÉCORATIF, ET C'EST LA STORY 2 QUI LE REND NÉCESSAIRE.
-- Mesuré le 2026-09-21 : une base réelle impose un `statement_timeout` hérité de **1 min**,
-- et le comptage distinct des 7 types met ~180 s (le bloc VM 1 mettait ~20 s avant). Sans
-- cette ligne, l'opérateur voit `canceling statement due to statement timeout` et repart
-- avec une VM ABSENTE — ce qui ne casse rien de visible sur le moment. Portée SESSION : ne
-- change aucune politique serveur, ne survit pas au script.
-- ⚠️ MÊME RÉGLAGE REQUIS DANS `scripts/refresh_all_web_mv.sql`, pour la même raison : sans
-- lui, le refresh nocturne échoue à 60 s et `\set ON_ERROR_STOP on` arrête tout le reste.
SET statement_timeout = 0;

-- ⛔ `jit = off` — NON DÉCORATIF, et ce n'est pas une optimisation. Sur un serveur où le code
-- compilé de PostGIS est cassé, un plan dont le coût dépasse le seuil JIT fait tomber la session en
-- FATAL. Le pool applicatif est protégé (`jit=off` posé à la connexion) ; LES SCRIPTS NE LE
-- SONT PAS, et ce bloc agrège désormais plusieurs millions de lignes en joignant `l_areas`.
SET jit = off;

-- ─── VM 1 : home_global_stats ─────────────────────────────────────────────
DROP MATERIALIZED VIEW IF EXISTS web.home_global_stats;

-- COALESCE sur SUM : `SUM(nb_obs)` retourne NULL quand la VM source est vide
-- (fresh deploy, type sans observation sur l'instance, mdv partiel). Sans COALESCE,
-- la row de `home_global_stats` existe avec `total_obs = NULL`, et le payload route
-- renvoie `null` (parseInt(null) = NaN → JSON null) au lieu de 0.
-- COUNT(DISTINCT) retourne déjà 0 sur source vide — pas besoin de COALESCE pour total_esp.
CREATE MATERIALIZED VIEW web.home_global_stats AS

-- UN COMPTAGE PAR TYPE DE ZONAGE, sur la couche de diffusion (story backlog-sensibilite-4).
--
-- ⚠️ Le `COUNT(DISTINCT)` est ce qui neutralise le multi-rattachement ET la dilution :
-- l'observation à la maille, diluée dans vingt communes, produit vingt lignes de
-- `obs_zone_publique` ici, et n'est comptée qu'une. ⛔ Ne pas remplacer par un `COUNT(*)` ni
-- par un `SUM` : ce serait réécrire le défaut.
--
-- ⚠️ FILTRES IDENTIQUES aux six VMs de zone (`scripts/create_web_mv.sql`) : mono-mois, hors
-- absences, hors statuts de validation 3/4/5 (lus par leur code, NULL conservé), hors grain
-- `departement`, plus la DOUBLE JOINTURE TaxRef. Le périmètre DOIT être celui des VMs de
-- zone : sinon l'écart entre `total_obs` et `total_obs_distinct` ne serait plus le gonflement,
-- mais un mélange de gonflement et de périmètre. Les deux jointures taxref sont 1:1.
--
-- ⚠️ Le `zone_type_code` est celui de `ref_geo.bib_areas_types`, repris À L'IDENTIQUE des six
-- scripts `create_web_mv_*.sql` (COM / ZNIEFF1 / ENS / PNR / RNN / EPCI / M10). Un code qui
-- divergerait de sa VM de zone donnerait un comptage portant sur un autre périmètre, sans
-- erreur, et sans qu'aucun total ne paraisse absurde.
--
-- ⛔ `'M10'` N'EST PAS UNIVERSEL — src/lib/grilleMailles.ts (`GRILLE_MAILLE_SERVIE`, story
-- B13'). La grille servie n'est pas toujours M10 : Cap Biodiversité sert M2. Ce `CASE` doit
-- être adapté EN MÊME TEMPS que `scripts/create_web_mv_mailles.sql` sur tout tenant dont la
-- grille diffère — sinon la ligne `mailles` ne trouve jamais de correspondance ici, et
-- `COALESCE(d.total_obs_distinct, p.total_obs)` la fait retomber SILENCIEUSEMENT sur
-- l'ancien total gonflé, le défaut exact que cette story corrige. Ce script est du SQL, pas
-- du TypeScript : il ne peut pas lire la constante, d'où ce renvoi (même régime que le
-- commentaire AC14 de `create_web_mv_mailles.sql`).
WITH obs_distinctes AS (
    SELECT CASE z.zone_type_code
             WHEN 'COM'     THEN 'com'
             WHEN 'ZNIEFF1' THEN 'znieff'
             WHEN 'ENS'     THEN 'ens'
             WHEN 'PNR'     THEN 'pnr'
             WHEN 'RNN'     THEN 'rnn'
             WHEN 'EPCI'    THEN 'epci'
             WHEN 'M10'     THEN 'mailles'
           END::text                             AS area_type,
           COUNT(DISTINCT z.id_synthese)::bigint AS total_obs_distinct
      FROM diffusion.obs_zone_publique z
      JOIN taxonomie.taxref t    ON t.cd_nom    = z.cd_nom
      JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
     WHERE z.zone_type_code IN ('COM', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'EPCI', 'M10')
       AND z.sensi_grain <> 'departement'
       AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
       AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
       AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))
     GROUP BY 1
),

-- Les 7 lignes historiques, INCHANGÉES. `total_obs` reste ce qu'il a toujours été. Seule
-- `nb_zones` s'ajoute (story backlog-territoires-4), en dernière colonne : zones distinctes de la VM.
par_type AS (
SELECT 'com'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT insee)::int AS nb_zones FROM web.observatoire_commune
UNION ALL
SELECT 'znieff'::text  AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_znieff
UNION ALL
SELECT 'ens'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_ens
UNION ALL
SELECT 'pnr'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_protection WHERE type_zone = 'PNR'
UNION ALL
SELECT 'rnn'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_protection WHERE type_zone = 'RNN'
UNION ALL
SELECT 'epci'::text    AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_epci
UNION ALL
SELECT 'mailles'::text AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_mailles
)

-- ─── Les types génériques (story backlog-territoires-4, D4-7) ─────────────────────────────
-- Une ligne par type CONSTRUIT par la VM générique (`observatoire_zonage`) : types du profil
-- publiés, hors des 7 historiques ci-dessus et hors de la famille `instance` (l'emprise, D3-1).
-- Un type construit sans observation garde sa ligne, à 0 : c'est elle qui dit à
-- `resolveTerritoireConfig` (`src/lib/territoireConfigServeur.ts`) que le type est servi.
-- Bloc `zonage-historiques` égal à `TERRITOIRE_ORDER` (garde `scriptsVmDiffusion.test.ts`).
, types_construits AS (
SELECT t.id_type, t.code_source
  FROM diffusion.zonage_couverture c
  JOIN diffusion.zonage_type t ON t.code_source = c.code_source
 WHERE t.famille <> 'instance'
   AND t.id_type NOT IN (
       -- zonage-historiques:debut
       'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'
       -- zonage-historiques:fin
   )
),

-- Le comptage distinct d'un type générique : MÊMES FILTRES et même double jointure TaxRef que
-- `obs_distinctes`, par code source (la couche ne connaît que lui), rendu sous l'`id_type`.
-- ⛔ `COUNT(DISTINCT)`, jamais `SUM(nb_obs)` : sur une grille fine, une observation diluée vit dans
-- plusieurs zones (16,5 % des observations en M1 sur une base réelle, story backlog-territoires-0).
obs_distinctes_zonage AS (
    SELECT tc.id_type                            AS area_type,
           COUNT(DISTINCT z.id_synthese)::bigint AS total_obs_distinct
      FROM diffusion.obs_zone_publique z
      JOIN types_construits tc   ON tc.code_source = z.zone_type_code
      JOIN taxonomie.taxref t    ON t.cd_nom    = z.cd_nom
      JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
     WHERE z.sensi_grain <> 'departement'
       AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
       AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
       AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))
     GROUP BY tc.id_type
),

-- `LEFT JOIN` : un type construit sans ligne dans la VM garde la sienne ici (0, 0, 0).
par_type_zonage AS (
SELECT tc.id_type                          AS area_type,
       COALESCE(SUM(o.nb_obs), 0)::bigint  AS total_obs,
       COUNT(DISTINCT o.cd_ref_sp)::int    AS total_esp,
       COUNT(DISTINCT o.code_zone)::int    AS nb_zones
  FROM types_construits tc
  LEFT JOIN web.observatoire_zonage o ON o.type_zone = tc.id_type
 GROUP BY tc.id_type
)

SELECT
    p.area_type,

    -- ⛔ CONSERVÉE, ET CE N'EST PAS UN OUBLI (D1). Elle compte des RATTACHEMENTS
    -- observation ↔ territoire — la question à laquelle elle répond correctement — et une
    -- surface pourrait légitimement vouloir la poser. C'est le totalisable ; son voisin est
    -- le non-totalisable ; ils portent deux noms parce qu'un call-site qui les mélange
    -- n'affiche rien d'anormal, juste un chiffre gonflé.
    p.total_obs,

    -- ⛔ LE REPLI EST `total_obs`, JAMAIS 0 (D4). Le mode de panne qu'il ferme : un
    -- `type_code` absent de `bib_areas_types` sur un tenant laisserait la jointure sans
    -- ligne, et un accueil à « 0 observation » est une panne VISIBLE là où le gonflement
    -- était invisible. Dans le cas légitime (type réellement sans observation), les deux
    -- valent 0 et le repli est neutre.
    COALESCE(d.total_obs_distinct, p.total_obs)::bigint AS total_obs_distinct,

    -- ⛔ INTOUCHÉ, ET SURTOUT PAS « PAR SYMÉTRIE » AVEC SON VOISIN. Sur la même ligne de
    -- SQL, un COUNT(DISTINCT) dit vrai là où un SUM ment : une espèce vue dans huit
    -- communes reste une espèce. Le faire bouger rendrait faux un chiffre qui ne l'a jamais
    -- été. (Et il ignore nativement les `cd_ref_sp` NULL — INV-004, cf. bandeau.)
    p.total_esp,

    -- Zones distinctes du type dans sa VM (story backlog-territoires-4, D4-7), lu par la story 5
    -- (D-T10). Toutes les lignes, historiques comprises ; ajoutée EN FIN de vue.
    p.nb_zones

  FROM par_type p
  LEFT JOIN obs_distinctes d ON d.area_type = p.area_type

UNION ALL

-- ⛔ Repli à 0, JAMAIS sur `total_obs` : pour un type générique, le comptage distinct et la somme
-- sortent des mêmes types construits ; un type sans observation vaut 0 des deux côtés, et un repli
-- sur une somme qui croise les zones réécrirait le gonflement (INV-009, INV-013).
SELECT g.area_type,
       g.total_obs,
       COALESCE(dz.total_obs_distinct, 0)::bigint AS total_obs_distinct,
       g.total_esp,
       g.nb_zones
  FROM par_type_zonage g
  LEFT JOIN obs_distinctes_zonage dz ON dz.area_type = g.area_type;

CREATE UNIQUE INDEX idx_home_global_stats_type
    ON web.home_global_stats (area_type);

-- ─── VM 2 : territoire_stats_summary ──────────────────────────────────────
-- 7 types, mailles comprises : la choroplèthe sans filtre en dépend (cf. en-tête).
DROP MATERIALIZED VIEW IF EXISTS web.territoire_stats_summary;

-- COALESCE sur SUM : même rationale que home_global_stats — `SUM(nb_obs)` peut
-- retourner NULL si une zone existe dans la VM source mais sans aucune observation
-- (cas rare mais possible : zone créée sans donnée encore ingérée). Le grain fin
-- de la VM source `(code_zone × an × mois × cd_ref)` rend ce cas peu probable
-- en pratique (une zone sans observation n'a pas de ligne du tout), mais COALESCE
-- est défensif et gratuit.
CREATE MATERIALIZED VIEW web.territoire_stats_summary AS
SELECT 'com'::text    AS area_type, insee     AS code, MAX(nom_commune) AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_commune    GROUP BY insee
UNION ALL
SELECT 'znieff'::text AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_znieff     GROUP BY code_zone
UNION ALL
SELECT 'ens'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_ens        GROUP BY code_zone
UNION ALL
SELECT 'pnr'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_protection WHERE type_zone = 'PNR' GROUP BY code_zone
UNION ALL
SELECT 'rnn'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_protection WHERE type_zone = 'RNN' GROUP BY code_zone
UNION ALL
SELECT 'epci'::text   AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_epci        GROUP BY code_zone
UNION ALL
SELECT 'mailles'::text AS area_type, code_zone AS code, MAX(nom_zone)  AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_mailles     GROUP BY code_zone
UNION ALL
-- Les types génériques (story backlog-territoires-4, D4-7) : une ligne par zone de la VM générique,
-- grilles comprises (comme `mailles`), `area_type` = `id_type`. Somme bornée à UNE zone : exacte.
SELECT type_zone      AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_zonage     GROUP BY type_zone, code_zone;

CREATE UNIQUE INDEX idx_territoire_stats_summary_type_code
    ON web.territoire_stats_summary (area_type, code);

-- ─── VM 3 : home_emprise ──────────────────────────────────────────────────
-- L'emprise de l'instance (story backlog-territoires-3-emprise-instance, D3-5). Quand la
-- fabrication a déclaré et publié une emprise (`scripts/zonage/declarer_emprise.sql`), l'accueil
-- affiche UN chiffre pour tous les types : les observations rattachées à l'emprise, chacune une
-- fois, et leurs espèces. Une ligne (`code_source = 'EMPRISE'`), ou AUCUNE quand l'instance n'a
-- rien déclaré : la route `/api/data/global-stats` sert alors le chiffre par type, inchangé.
--
-- ⚠️ MÊMES FILTRES ET MÊME DOUBLE JOINTURE TaxRef QUE `obs_distinctes` (VM 1) : le chiffre de
-- l'emprise se compare à celui d'un type sans écart de périmètre. ⛔ `COUNT(DISTINCT)` : une
-- observation diluée à la maille, à cheval sur le bord de l'emprise, porte une ligne `EMPRISE`
-- dans `obs_zone_publique` ; jamais `SUM(nb_obs)` (INV-009, INV-013). Espèces par `cd_ref_sp`
-- de `taxref_species_map`, sans `COALESCE` : NULL veut dire « pas une espèce » (INV-004). Le
-- périmètre de règnes ne s'y applique pas, comme à la VM 1 (`src/lib/perimetreRegnes.ts`).
--
-- Contrôle (doit rendre la même ligne) :
--   SELECT count(DISTINCT z.id_synthese) FROM diffusion.obs_zone_publique z
--     JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
--    WHERE z.zone_type_code = 'EMPRISE' AND z.sensi_grain <> 'departement'
--      AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
--      AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
--      AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'));
DROP MATERIALIZED VIEW IF EXISTS web.home_emprise;

CREATE MATERIALIZED VIEW web.home_emprise AS
SELECT z.zone_type_code::text                AS code_source,
       COUNT(DISTINCT z.id_synthese)::bigint AS total_obs_distinct,
       COUNT(DISTINCT m.cd_ref_sp)::int AS total_esp
  FROM diffusion.obs_zone_publique z
  JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom
  JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
  LEFT JOIN web.taxref_species_map m ON m.cd_ref = tref.cd_nom
 WHERE z.zone_type_code = 'EMPRISE'
   AND z.sensi_grain <> 'departement'
   AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
   AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
   AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))
 GROUP BY z.zone_type_code;

CREATE UNIQUE INDEX idx_home_emprise_code
    ON web.home_emprise (code_source);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.home_global_stats;
REFRESH MATERIALIZED VIEW web.territoire_stats_summary;
REFRESH MATERIALIZED VIEW web.home_emprise;

-- ============================================================
-- Regression check (à exécuter manuellement post-refresh nocturne) :
--
--   -- AC1 : cohérence home_global_stats vs source observatoire_commune
--   SELECT
--     (SELECT total_obs FROM web.home_global_stats WHERE area_type = 'com') AS hg_obs,
--     (SELECT SUM(nb_obs)::bigint FROM web.observatoire_commune)            AS src_obs;
--   -- attendu : hg_obs = src_obs (égalité stricte)
--
--   -- AC2 : cohérence territoire_stats_summary vs source observatoire_znieff
--   SELECT
--     (SELECT SUM(nb_obs)::int FROM web.territoire_stats_summary WHERE area_type = 'znieff') AS sum_obs,
--     (SELECT SUM(nb_obs)::int FROM web.observatoire_znieff)                                  AS src_obs;
--   -- attendu : sum_obs = src_obs
--
--   -- [backlog-choropleth-mailles-sans-filtre] cohérence des lignes `mailles` vs leur source
--   SELECT
--     (SELECT SUM(nb_obs)::bigint FROM web.territoire_stats_summary WHERE area_type = 'mailles') AS sum_obs,
--     (SELECT SUM(nb_obs)::bigint FROM web.observatoire_mailles)                                  AS src_obs;
--   -- attendu : sum_obs = src_obs
--   SELECT
--     (SELECT COUNT(*) FROM web.territoire_stats_summary WHERE area_type = 'mailles') AS nb_lignes,
--     (SELECT COUNT(DISTINCT code_zone) FROM web.observatoire_mailles)               AS nb_mailles;
--   -- attendu : nb_lignes = nb_mailles
--
--   -- [backlog-comptage-obs-distinctes-2-accueil] Le compteur de l'accueil.
--   -- Valeurs mesurées sur une base réelle le 2026-09-21 :
--   --   com     6 359 611 → 5 040 485  (+26,2 %)     epci    5 194 933 → 4 997 681  (+3,9 %)
--   --   znieff  2 826 320 → 2 498 810  (+13,1 %)     mailles 5 495 180 → 5 147 872  (+6,7 %)
--   --   ens     3 090 886 → 1 194 358 (+158,8 %)     pnr / rnn : écart ~nul
--   SELECT area_type, total_obs, total_obs_distinct,
--          round(100.0 * (total_obs - total_obs_distinct) / NULLIF(total_obs_distinct, 0), 1) AS gonflement_pct
--     FROM web.home_global_stats ORDER BY area_type;
--
--   -- ⚠️ LE CONTRÔLE QUI FAIT FOI compare chaque type à la SOURCE, jamais à une autre VM
--   -- (dont le refresh peut être décalé), et vérifie en plus la parité `com` ↔ la VM de la
--   -- story 1 — c'est ce qui borne le risque de double source nommé par D2 :
--   --   npx tsx scripts/golden_comptage_accueil.ts
-- ============================================================
