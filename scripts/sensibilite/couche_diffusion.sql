-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Couche de diffusion : le cœur (stories backlog-sensibilite-3 et -8). Joué AVANT un adaptateur.
--
-- Cadrage de la diffusion des espèces sensibles, §7 à §9,
-- décisions D-R5, D-R8 à D-R11, D-R15 (§13.0). Documentation : `docs/diffusion/couche.md`.
--
-- Ce fichier DÉFINIT la couche ; il ne la construit pas. Il est idempotent : le rejouer ne change
-- ni les entrées (déclarations, niveaux calculés) ni la couche servie. La construction se lance
-- par `scripts/sensibilite/construire_couche.sql` (psql) ou par le harnais, qui appellent
-- `sensi.construire_couche(date_reference)`.
--
-- Deux schémas à noms fixes (D-R8) :
--   sensi      fabrication seule : entrées, vues de l'adaptateur, calcul figé. Jamais lu par l'application.
--   diffusion  lu par l'application : obs_diffusion, unite_zone, obs_zone_publique, resume_couche.
-- Tout est possédé par le compte qui joue ce fichier : le compte de fabrication (story 6a).
--
-- Un cœur, des adaptateurs (D-R10). Le cœur ne lit la source qu'à travers trois vues de contrat :
--   sensi.source_obs       une ligne par observation : clés, taxon, dates, niveau SINP en code
--   sensi.source_obs_zone  les rattachements exacts observation × zone
--   sensi.source_unites    les zones de référence (unités de diffusion et zones publiques)
-- Ce fichier ne nomme aucune source : les trois vues sont posées par UN adaptateur, joué juste
-- après lui (story 8, décision D8-1) :
--   adaptateur_web.sql  base GeoNature (`gn_synthese`, `ref_geo`, `taxonomie`, `ref_nomenclatures`)
--   adaptateur_mdv.sql  base alimentée par `mdv-pipeline` (schéma `mdv`)
-- Le cœur se crée sans adaptateur : une fonction plpgsql ne résout ses relations qu'à l'exécution.
--
-- ⚠️ Gardes : le niveau se lit par son `cd_nomenclature` en texte, jamais par son identifiant,
-- jamais en entier (`1b`) ; une composante vide n'est jamais avalée par GREATEST ni remplacée par
-- 0 ; aucun now(), current_date ni clock_timestamp() hors de `calcule_le` (garde vitest
-- `coucheDiffusion.test.ts`).

CREATE SCHEMA IF NOT EXISTS sensi;
CREATE SCHEMA IF NOT EXISTS diffusion;

-- ── Correspondance SINP vers grain ──────────────────────────────────────────────────────────
-- Le bloc VALUES égale `src/lib/sensibilite/correspondance.ts` tuple pour tuple (test AC2). Son
-- empreinte (lignes `code<TAB>grain<TAB>mode` triées, `\n` final, sha256) est écrite dans chaque
-- ligne de `obs_sensibilite.version_regles`.

CREATE OR REPLACE FUNCTION sensi.correspondance()
RETURNS TABLE (code text, grain text, mode text)
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT v.code, v.grain, v.mode FROM (VALUES
    -- correspondance:debut
    ('0', 'precis', 'precis'),
    ('1', 'commune', 'dilution'),
    ('1b', 'maille5', 'dilution'),
    ('2', 'maille10', 'dilution'),
    ('3', 'departement', 'contenance'),
    ('4', 'non_diffuse', 'exclusion')
    -- correspondance:fin
  ) AS v (code, grain, mode)
$$;

CREATE OR REPLACE FUNCTION sensi.version_regles()
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT encode(sha256(convert_to(
           string_agg(c.code || E'\t' || c.grain || E'\t' || c.mode, E'\n' ORDER BY c.code COLLATE "C") || E'\n',
           'UTF8')), 'hex')
    FROM sensi.correspondance() c
$$;

-- Grains du plus fin au plus large ; le rang porte toute comparaison (jamais un niveau SINP).
CREATE OR REPLACE FUNCTION sensi.rang_grain(g text)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT array_position(ARRAY['precis', 'commune', 'maille5', 'maille10', 'departement', 'non_diffuse'], g) - 1
$$;

-- Le plus large de deux grains ; un grain vide ne compte pas (jamais GREATEST sur des NULL).
CREATE OR REPLACE FUNCTION sensi.grain_le_plus_large(a text, b text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN a IS NULL THEN b
    WHEN b IS NULL THEN a
    WHEN sensi.rang_grain(a) >= sensi.rang_grain(b) THEN a
    ELSE b
  END
$$;

-- Seuil de surface commune entre une unité et une zone pour que la dilution l'atteigne (mesure
-- M4 du 2026-10-07 : 1 ha écarte 98 paires commune × maille 10 km sur 4 616, les liserés). Mesuré
-- sur l'ellipsoïde depuis la story backlog-territoires-9 (`sensi.aire_m2`).
CREATE OR REPLACE FUNCTION sensi.seuil_unite_zone_m2()
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 10000::double precision $$;

-- ── Surfaces et distances sur l'ellipsoïde (story backlog-territoires-9, D9-1 à D9-3) ───────
-- Les géométries du contrat sont dans le SRID de la source, unique par base, qui n'a pas à être
-- métrique : une base d'outre-mer est en UTM, une base mondiale en 4326, et Lambert 93 lui-même
-- déforme les aires de 0,1 à 0,5 % en métropole. La topologie (`ST_Contains`, `ST_Covers`,
-- `ST_Intersects`, `ST_Touches`) reste en `geometry`, dans ce SRID ; les grandeurs passent par ces
-- fonctions, en mètres sur l'ellipsoïde WGS84 (GeographicLib, jamais la sphère). Hors de leurs
-- corps, ni la couche ni le zonage n'écrivent `ST_Area`, `ST_DWithin`, `ST_Buffer` ni `ST_Expand`
-- (garde vitest `grandeursSql.ts`). Une fonction SQL d'une expression, IMMUTABLE, sans SET ni
-- STRICT, est inlinée par le planificateur : ne rien leur ajouter. Une géométrie sans SRID lève.
-- La vue matérialisée `diffusion.unite_zone` dépend de `sensi.aire_m2` : `CREATE OR REPLACE` à
-- signature égale passe, une autre signature demande de supprimer la vue d'abord.

-- Le passage en `geography`. Une `geography` relie deux sommets par une géodésique, la source par
-- une droite de son SRID : sur une arête longue, les deux s'écartent (0,37 m au milieu d'une arête
-- de 20 km en Lambert 93), et l'aire d'un polygone dépendrait de ses sommets alignés (une zone
-- contenue dans l'emprise sortait à 0,999985, une zone de bord à 2,3e-5, fixture `mdv`). Les arêtes
-- sont donc découpées tous les 1 000 unités du SRID (1 km en Lambert 93 ou en UTM) : elles restent
-- droites dans le SRID de la source, comme la topologie, à moins d'un millimètre près. Une arête
-- courte (commune, observation) n'est pas touchée. Dans un SRID en degrés, 1 000 ne découpe rien :
-- la story backlog-territoires-10 fixe le pas d'une base en 4326.
CREATE OR REPLACE FUNCTION sensi.geographie(g geometry)
RETURNS geography
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT ST_Transform(ST_Segmentize(g, 1000), 4326)::geography $$;

-- Aire en m². Celle d'une intersection se calcule en deux temps (D9-3) : l'intersection en
-- `geometry`, dans le SRID de la source, puis l'aire de son résultat.
CREATE OR REPLACE FUNCTION sensi.aire_m2(g geometry)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT ST_Area(sensi.geographie(g)) $$;

-- Vrai si deux géométries sont à moins de `d` mètres. La forme `geography` sert la recherche de
-- l'unité, qui précalcule le bord de chaque unité candidate (D9-4).
CREATE OR REPLACE FUNCTION sensi.a_moins_de_m(a geography, b geography, d double precision)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT ST_DWithin(a, b, d) $$;

CREATE OR REPLACE FUNCTION sensi.a_moins_de_m(a geometry, b geometry, d double precision)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT sensi.a_moins_de_m(sensi.geographie(a), sensi.geographie(b), d) $$;

-- Tampon de `d` mètres, rendu en `geometry` dans le SRID d'entrée (8 segments par quart de cercle).
CREATE OR REPLACE FUNCTION sensi.tampon_m(g geometry, d double precision)
RETURNS geometry
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT ST_Transform(ST_Buffer(sensi.geographie(g), d)::geometry, ST_SRID(g)) $$;

-- ── Entrées : déclarations, niveaux calculés, floutage fait par la source ───────────────────
-- Jamais vidées ni reconstruites par la couche : elles sont écrites par le gestionnaire (au
-- provisionnement) ou par le calcul du niveau (story 0, lot B).

-- Sensibilité vide (D-R5) : le gestionnaire déclare, par source, comment la traiter. Une source
-- sans déclaration n'est pas diffusée du tout (`non_declaree`).
--   ne_pas_diffuser           une observation sans niveau n'est pas diffusée
--   diffuser_au_precis        une observation sans niveau est diffusée au précis
--   publique_deja_diffusable  la source a déjà généralisé ses données (GBIF…) : au précis
--   niveau_calcule            le niveau se lit dans sensi.niveau_calcule (story 0)
CREATE TABLE IF NOT EXISTS sensi.declaration_source (
  id_source integer NOT NULL PRIMARY KEY,
  traitement text NOT NULL,
  declare_le timestamptz NOT NULL,
  declare_par text NOT NULL
);
ALTER TABLE sensi.declaration_source DROP CONSTRAINT IF EXISTS declaration_source_traitement_check;
ALTER TABLE sensi.declaration_source ADD CONSTRAINT declaration_source_traitement_check
  CHECK (traitement IN ('ne_pas_diffuser', 'diffuser_au_precis', 'publique_deja_diffusable', 'niveau_calcule'));

-- Niveau calculé par le moteur de sensibilité, pour les sources qui n'en portent pas (story 0).
-- Clé `unique_id_sinp` : le résultat survit à un réimport. `cd_nomenclature` en texte, NULL si et
-- seulement si l'origine est `defaut`.
CREATE TABLE IF NOT EXISTS sensi.niveau_calcule (
  unique_id_sinp uuid NOT NULL PRIMARY KEY,
  cd_nomenclature text NULL,
  origine text NOT NULL,
  ref_version text NOT NULL,
  moteur_version text NOT NULL,
  calcule_le timestamptz NOT NULL
);
ALTER TABLE sensi.niveau_calcule DROP CONSTRAINT IF EXISTS niveau_calcule_origine_check;
ALTER TABLE sensi.niveau_calcule ADD CONSTRAINT niveau_calcule_origine_check
  CHECK (origine IN ('referentiel', 'referentiel_prudent', 'non_sensible', 'defaut'));
ALTER TABLE sensi.niveau_calcule DROP CONSTRAINT IF EXISTS niveau_calcule_defaut_check;
ALTER TABLE sensi.niveau_calcule ADD CONSTRAINT niveau_calcule_defaut_check
  CHECK ((origine = 'defaut') = (cd_nomenclature IS NULL));

-- Floutage déjà fait par la source (cadrage §9.1) : plancher de la combinaison. Vide sur une
-- base GeoNature ; rempli par un connecteur qui reçoit des données déjà généralisées.
CREATE TABLE IF NOT EXISTS sensi.grain_declare_source (
  id_synthese integer NOT NULL PRIMARY KEY,
  grain text NOT NULL
);
ALTER TABLE sensi.grain_declare_source DROP CONSTRAINT IF EXISTS grain_declare_source_grain_check;
ALTER TABLE sensi.grain_declare_source ADD CONSTRAINT grain_declare_source_grain_check
  CHECK (sensi.rang_grain(grain) IS NOT NULL);

-- ── Réglages de l'adaptateur : unités et zones ──────────────────────────────────────────────
-- Type de zone qui porte l'unité de chaque grain dilué ou contenu, et plus petite grille où une
-- observation de ce grain peut apparaître (D-R15b : jamais dans une grille plus fine que son
-- grain ; NULL = aucune grille).
CREATE TABLE IF NOT EXISTS sensi.grain_unite (
  grain text NOT NULL PRIMARY KEY CHECK (grain IN ('commune', 'maille5', 'maille10', 'departement')),
  type_code text NOT NULL,
  cote_min_grille_m integer NULL
);
INSERT INTO sensi.grain_unite (grain, type_code, cote_min_grille_m) VALUES
  ('commune', 'COM', 5000),
  ('maille5', 'M5', 5000),
  ('maille10', 'M10', 10000),
  ('departement', 'DEP', NULL)
ON CONFLICT (grain) DO NOTHING;

-- Grilles régulières de `ref_geo` (côté en mètres).
CREATE TABLE IF NOT EXISTS sensi.grille (
  type_code text NOT NULL PRIMARY KEY,
  cote_m integer NOT NULL CHECK (cote_m > 0)
);
INSERT INTO sensi.grille (type_code, cote_m) VALUES
  ('M1', 1000), ('M2', 2000), ('M5', 5000), ('M10', 10000), ('M20', 20000), ('M50', 50000)
ON CONFLICT (type_code) DO NOTHING;

-- Types de zone où une observation peut apparaître (rattachement exact ou dilué).
CREATE TABLE IF NOT EXISTS sensi.type_zone_publie (
  type_code text NOT NULL PRIMARY KEY
);
INSERT INTO sensi.type_zone_publie (type_code) VALUES
  ('COM'), ('EPCI'), ('ZNIEFF1'), ('ENS'), ('PNR'), ('RNN'), ('DEP'), ('REG'), ('SCOT'), ('SCEN'),
  ('M1'), ('M2'), ('M5'), ('M10'), ('M20'), ('M50')
ON CONFLICT (type_code) DO NOTHING;

-- Résumé de chaque construction (déclarations, comptes par origine et par grain), lisible par
-- l'admin. Hors de la clé `provenance`, publique et réécrite en entier par l'opérateur.
CREATE TABLE IF NOT EXISTS diffusion.resume_couche (
  generation text NOT NULL PRIMARY KEY,
  calcule_le timestamptz NOT NULL,
  resume jsonb NOT NULL
);

-- ── Le cœur : construction en `_new`, assertions, bascule ───────────────────────────────────

CREATE OR REPLACE FUNCTION sensi.construire_couche(p_date_reference date, p_generation text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SET jit = off
AS $fn$
DECLARE
  v_generation text;
  v_version text := sensi.version_regles();
  v_n bigint;
  v_resume jsonb;
BEGIN
  IF p_date_reference IS NULL THEN
    RAISE EXCEPTION 'construire_couche : date de référence absente';
  END IF;
  -- Verrou consultatif des données (CLE_VERROU_DONNEES, scripts/concordance/verrou.ts) : la couche
  -- ne se construit jamais pendant un refresh des VMs ou une concordance.
  PERFORM pg_advisory_xact_lock(7202609290);
  -- Identifiant de génération : fourni par l'appelant, sinon la transaction (jamais l'horloge).
  v_generation := COALESCE(p_generation, 'txid-' || txid_current());

  DROP TABLE IF EXISTS pg_temp.couche_calcul;
  DROP TABLE IF EXISTS pg_temp.couche_unites;
  -- La vue d'abord : elle lit la table publiée (unités utilisées), dont elle dépend.
  DROP MATERIALIZED VIEW IF EXISTS diffusion.unite_zone_new;
  DROP TABLE IF EXISTS sensi.obs_sensibilite_new, sensi.obs_publique_new, sensi.obs_zone_exacte_new;

  -- 0. Les unités candidates de la recherche de l'unité, matérialisées une fois par construction
  -- (story backlog-territoires-9, D9-4 b) : leur bord en `geography` et leur aire sur l'ellipsoïde
  -- se calculent une fois par unité, pas pour chaque observation. Table temporaire de transaction :
  -- la vue matérialisée `unite_zone` ne peut pas la lire, elle relit `sensi.source_unites`. Le bloc
  -- est relu tel quel par le harnais F-diff (plan de la recherche, AC5).
  -- table-de-passe:debut
  CREATE TEMP TABLE couche_unites ON COMMIT DROP AS
  SELECT su.id_area, su.type_code, su.area_code, su.geom, gu.grain, sensi.rang_grain(gu.grain) AS rang,
         sensi.geographie(ST_Boundary(su.geom)) AS bord, sensi.aire_m2(su.geom) AS aire_m2
    FROM sensi.grain_unite gu
    JOIN sensi.source_unites su ON su.type_code = gu.type_code;
  CREATE INDEX couche_unites_geom_idx ON couche_unites USING gist (geom);
  ANALYZE couche_unites;
  -- table-de-passe:fin

  -- 1. Le calcul, en une passe : ce qui lit la source n'est lu qu'ici (D-R9). Table temporaire
  -- de transaction, d'où sortent la table du calcul et la table publiée.
  CREATE TEMP TABLE couche_calcul ON COMMIT DROP AS
  WITH corr AS (SELECT c.code, c.grain FROM sensi.correspondance() c),
  o AS (
    SELECT s.*,
           d.traitement,
           nc.unique_id_sinp IS NOT NULL AS a_niveau_calcule,
           nc.cd_nomenclature AS niveau_calcule,
           nc.origine AS origine_calcule,
           nc.ref_version,
           nc.moteur_version,
           gs.grain AS grain_declare_source,
           cs.grain AS grain_source,
           cc.grain AS grain_calcule
      FROM sensi.source_obs s
      LEFT JOIN sensi.declaration_source d ON d.id_source = s.id_source
      LEFT JOIN sensi.niveau_calcule nc
             ON d.traitement = 'niveau_calcule' AND nc.unique_id_sinp = s.unique_id_sinp
      LEFT JOIN sensi.grain_declare_source gs ON gs.id_synthese = s.id_synthese
      LEFT JOIN corr cs ON cs.code = s.niveau_source
      LEFT JOIN corr cc ON cc.code = nc.cd_nomenclature
  ),
  -- Grain du niveau et origine. L'ordre des branches est la règle ; la dernière est `defaut`.
  n AS (
    SELECT o.*,
      CASE
        WHEN o.traitement IS NULL THEN 'non_diffuse'
        WHEN o.niveau_source_renseigne AND o.grain_source IS NULL THEN 'non_diffuse'
        WHEN o.traitement = 'niveau_calcule' AND (NOT o.a_niveau_calcule OR o.niveau_calcule IS NULL) THEN 'non_diffuse'
        WHEN o.traitement = 'niveau_calcule' AND o.grain_calcule IS NULL THEN 'non_diffuse'
        WHEN o.traitement = 'niveau_calcule' THEN sensi.grain_le_plus_large(o.grain_source, o.grain_calcule)
        WHEN o.niveau_source_renseigne THEN o.grain_source
        WHEN o.traitement = 'ne_pas_diffuser' THEN 'non_diffuse'
        WHEN o.traitement IN ('diffuser_au_precis', 'publique_deja_diffusable') THEN 'precis'
        ELSE 'non_diffuse'
      END AS grain_niveau,
      CASE
        WHEN o.traitement IS NULL THEN 'non_declaree'
        WHEN o.niveau_source_renseigne AND o.grain_source IS NULL THEN 'code_inconnu'
        WHEN o.traitement = 'niveau_calcule' AND (NOT o.a_niveau_calcule OR o.niveau_calcule IS NULL) THEN 'defaut'
        WHEN o.traitement = 'niveau_calcule' AND o.grain_calcule IS NULL THEN 'code_inconnu'
        WHEN o.traitement = 'niveau_calcule'
             AND (o.grain_source IS NULL OR sensi.rang_grain(o.grain_calcule) >= sensi.rang_grain(o.grain_source))
             THEN o.origine_calcule
        WHEN o.traitement = 'niveau_calcule' THEN 'moteur_base'
        WHEN o.niveau_source_renseigne THEN 'moteur_base'
        WHEN o.traitement = 'ne_pas_diffuser' THEN 'declaration_ne_pas_diffuser'
        WHEN o.traitement = 'diffuser_au_precis' THEN 'declaration_diffuser_au_precis'
        WHEN o.traitement = 'publique_deja_diffusable' THEN 'declaration_publique_deja_diffusable'
        ELSE 'defaut'
      END AS origine_niveau
      FROM o
  ),
  -- Plancher : le floutage déjà fait par la source relève le grain, jamais ne l'abaisse. Un grain
  -- `non_diffuse` reste `non_diffuse`.
  p AS (
    SELECT n.*,
      CASE WHEN n.grain_niveau = 'non_diffuse' THEN 'non_diffuse'
           ELSE sensi.grain_le_plus_large(n.grain_niveau, n.grain_declare_source) END AS grain_plancher,
      CASE WHEN n.precision_m > 0 THEN n.precision_m ELSE 0 END AS prec,
      GeometryType(n.geom) = 'POINT' AS ponctuel
      FROM n
  ),
  -- Ce que la recherche de l'unité teste, calculé une fois par observation diluée ou contenue
  -- (D9-4 c) : pour un point, le point en `geography` ; sinon la géométrie élargie de sa précision
  -- (tampon sur l'ellipsoïde). `OFFSET 0` garde le calcul dans cette CTE : remontée dans la requête,
  -- son expression serait recopiée dans la recherche et recalculée pour chaque unité candidate.
  g AS (
    SELECT p.*,
      CASE WHEN p.grain_plancher IN ('commune', 'maille5', 'maille10', 'departement') AND p.ponctuel AND p.prec > 0
           THEN sensi.geographie(p.geom) END AS point_geog,
      CASE WHEN p.grain_plancher IN ('commune', 'maille5', 'maille10', 'departement') AND NOT p.ponctuel
           THEN CASE WHEN p.prec > 0 THEN sensi.tampon_m(p.geom, p.prec) ELSE p.geom END END AS geom_elargie
      FROM p
    OFFSET 0
  ),
  -- Unité : la plus petite cellule du premier grain ≥ plancher qui contient la géométrie
  -- élargie de sa précision. Un point se teste par la distance au bord (sans tampon), en mètres sur
  -- l'ellipsoïde ; un point sur une frontière n'est contenu par aucune des deux cellules et monte
  -- d'un grain. Le préfiltre de boîte n'a pas d'unité (D9-4 a) : une unité retenue contient la
  -- géométrie (le point, ou le tampon qui la contient), donc sa boîte contient celle de la
  -- géométrie. Ne jamais le resserrer sans preuve : un préfiltre trop étroit perd une unité sans
  -- bruit.
  -- Active ou non : `enable` borne l'emprise servie par l'instance, jamais la diffusion. Avec ce
  -- filtre, une observation sensible hors de l'emprise n'avait aucune unité et montait jusqu'à
  -- `non_diffuse` (90 % des sensibles SiRF de la démo, 2026-10-11) ; les liens exacts, eux,
  -- n'ont jamais lu `enable`.
  u AS (
    SELECT g.*, un.id_area AS unite_id_area, un.type_code AS unite_type_code,
           un.area_code AS unite_area_code, un.grain AS grain_unite
      FROM g
      LEFT JOIN LATERAL (
        -- recherche-unite:debut
        SELECT cu.id_area, cu.type_code, cu.area_code, cu.grain
          FROM pg_temp.couche_unites cu
         WHERE g.grain_plancher IN ('commune', 'maille5', 'maille10', 'departement')
           AND g.geom IS NOT NULL
           AND cu.rang >= sensi.rang_grain(g.grain_plancher)
           AND cu.geom ~ g.geom
           AND CASE
                 WHEN g.ponctuel THEN ST_Contains(cu.geom, g.geom)
                      AND (g.prec = 0 OR NOT sensi.a_moins_de_m(g.point_geog, cu.bord, g.prec))
                 ELSE ST_Covers(cu.geom, g.geom_elargie)
               END
         ORDER BY cu.rang, cu.aire_m2, cu.area_code
         LIMIT 1
        -- recherche-unite:fin
      ) un ON true
  ),
  f AS (
    SELECT u.*,
      CASE
        WHEN u.grain_plancher IN ('precis', 'non_diffuse') THEN u.grain_plancher
        WHEN u.grain_unite IS NOT NULL THEN u.grain_unite
        ELSE 'non_diffuse'
      END AS sensi_grain
      FROM u
  )
  SELECT f.id_synthese,
         f.unique_id_sinp,
         f.id_source,
         f.cd_nom,
         f.cd_ref,
         f.date_min,
         f.date_max,
         f.statut_observation,
         f.statut_validation,
         f.niveau_source,
         f.niveau_calcule,
         f.ref_version,
         f.moteur_version,
         f.grain_declare_source,
         f.traitement AS declaration,
         f.grain_niveau,
         f.grain_plancher,
         f.sensi_grain,
         CASE WHEN f.grain_plancher <> f.grain_niveau AND f.grain_plancher <> 'non_diffuse' THEN 'source'
              ELSE f.origine_niveau END AS sensi_origine,
         sensi.rang_grain(f.sensi_grain) > sensi.rang_grain(f.grain_plancher) AS escalade,
         CASE WHEN f.sensi_grain IN ('commune', 'maille5', 'maille10', 'departement') THEN f.unite_id_area END AS unite_id_area,
         CASE WHEN f.sensi_grain IN ('commune', 'maille5', 'maille10', 'departement') THEN f.unite_type_code END AS unite_type_code,
         CASE WHEN f.sensi_grain IN ('commune', 'maille5', 'maille10', 'departement') THEN f.unite_area_code END AS unite_area_code,
         -- Ce qui localise n'est gardé que pour le grain `precis` (D-R9, D-R15).
         CASE WHEN f.sensi_grain = 'precis' THEN f.geom END AS geom,
         CASE WHEN f.sensi_grain = 'precis' THEN f.geom_point END AS geom_point,
         CASE WHEN f.sensi_grain = 'precis' THEN f.unique_id_sinp END AS id_sinp_diffuse,
         CASE WHEN f.sensi_grain = 'precis' THEN f.id_obs_source END AS id_obs_source,
         CASE WHEN f.sensi_grain = 'precis' THEN f.lieu_dit END AS lieu_dit,
         CASE WHEN f.sensi_grain = 'precis' THEN f.altitude_min END AS altitude_min,
         CASE WHEN f.sensi_grain = 'precis' THEN f.altitude_max END AS altitude_max,
         CASE WHEN f.sensi_grain = 'precis' THEN f.commentaire END AS commentaire,
         v_version AS version_regles,
         p_date_reference AS date_reference,
         v_generation AS generation,
         now() AS calcule_le
    FROM f;

  -- 1a. Le calcul, toutes observations comprises, sans rien qui localise.
  CREATE TABLE sensi.obs_sensibilite_new AS
  SELECT id_synthese, unique_id_sinp, id_source, cd_nom, cd_ref, date_min, date_max,
         niveau_source, niveau_calcule, ref_version, moteur_version, grain_declare_source, declaration,
         grain_niveau, grain_plancher, sensi_grain, sensi_origine, escalade,
         unite_id_area, unite_type_code, unite_area_code,
         version_regles, date_reference, generation, calcule_le
    FROM couche_calcul;
  ALTER TABLE sensi.obs_sensibilite_new
    ALTER COLUMN sensi_grain SET NOT NULL,
    ALTER COLUMN sensi_origine SET NOT NULL,
    ALTER COLUMN escalade SET NOT NULL,
    ADD CONSTRAINT obs_sensibilite_new_pk PRIMARY KEY (id_synthese),
    ADD CONSTRAINT obs_sensibilite_new_grain_check CHECK (sensi.rang_grain(sensi_grain) IS NOT NULL),
    ADD CONSTRAINT obs_sensibilite_new_unite_check
      CHECK ((sensi_grain IN ('commune', 'maille5', 'maille10', 'departement')) = (unite_id_area IS NOT NULL));

  -- 1b. La table publiée : les seules observations diffusées, et ce qui localise pour le seul grain
  -- `precis`. Base de `diffusion.obs_diffusion`, vue sans filtre : le filtrage est fait ici, dans
  -- la table, et non dans une vue.
  CREATE TABLE sensi.obs_publique_new AS
  SELECT id_synthese, id_source, cd_nom, cd_ref, date_min, date_max, statut_observation, statut_validation,
         sensi_grain, unite_id_area, unite_type_code, unite_area_code,
         geom, geom_point, id_sinp_diffuse AS unique_id_sinp, id_obs_source, lieu_dit, altitude_min, altitude_max,
         commentaire, generation
    FROM couche_calcul
   WHERE sensi_grain <> 'non_diffuse';
  ALTER TABLE sensi.obs_publique_new
    ALTER COLUMN sensi_grain SET NOT NULL,
    ADD CONSTRAINT obs_publique_new_pk PRIMARY KEY (id_synthese),
    ADD CONSTRAINT obs_publique_new_grain_check CHECK (sensi_grain IN ('precis', 'commune', 'maille5', 'maille10', 'departement')),
    ADD CONSTRAINT obs_publique_new_localisant_check
      CHECK (sensi_grain = 'precis' OR (geom IS NULL AND geom_point IS NULL AND unique_id_sinp IS NULL
             AND id_obs_source IS NULL AND lieu_dit IS NULL AND altitude_min IS NULL AND altitude_max IS NULL
             AND commentaire IS NULL));
  CREATE INDEX obs_publique_new_geom_idx ON sensi.obs_publique_new USING gist (geom);
  CREATE INDEX obs_publique_new_geom_point_idx ON sensi.obs_publique_new USING gist (geom_point);
  CREATE INDEX obs_publique_new_unite_idx ON sensi.obs_publique_new (unite_id_area);
  CREATE INDEX obs_publique_new_cd_ref_idx ON sensi.obs_publique_new (cd_ref);

  -- 2. Les liens exacts du grain `precis`, figés dans la même passe.
  CREATE TABLE sensi.obs_zone_exacte_new AS
  SELECT z.id_synthese, z.id_area AS zone_id_area, z.type_code AS zone_type_code, z.area_code AS zone_area_code
    FROM sensi.source_obs_zone z
    JOIN sensi.obs_publique_new o ON o.id_synthese = z.id_synthese AND o.sensi_grain = 'precis'
    JOIN sensi.type_zone_publie tp ON tp.type_code = z.type_code;
  ALTER TABLE sensi.obs_zone_exacte_new ADD CONSTRAINT obs_zone_exacte_new_pk PRIMARY KEY (id_synthese, zone_id_area);
  CREATE INDEX obs_zone_exacte_new_zone_idx ON sensi.obs_zone_exacte_new (zone_id_area);

  -- 3. Unité × zone : dilution (surface commune au moins égale au seuil) pour les grains commune
  -- et mailles, contenance (`couvre`) pour le département. Une grille plus fine que le grain de
  -- l'unité n'est jamais atteinte (D-R15b).
  -- Unités et zones actives ou non, comme le choix de l'unité ; les zones sont celles du territoire
  -- de la source (au moins un rattachement), comme les liens exacts d'une observation précise.
  -- Seules les unités portées par une observation publiée sont croisées : tout lecteur joint
  -- `unite_zone` par l'unité d'une observation (`obs_zone_publique`, refresh des VMs). Toutes les
  -- unités d'un `ref_geo` national contre toutes ses zones ne finissaient pas en 2 h 12 (bilan
  -- n° 28 de docs/diffusion/couche.md) ; le prototype (mesure M9) ne croisait déjà que celles-ci.
  CREATE MATERIALIZED VIEW diffusion.unite_zone_new AS
    WITH unites AS (
      SELECT su.id_area, su.type_code, su.area_code, su.geom, gu.grain, gu.cote_min_grille_m
        FROM sensi.grain_unite gu
        JOIN sensi.source_unites su ON su.type_code = gu.type_code
       WHERE su.id_area IN (SELECT p.unite_id_area FROM sensi.obs_publique_new p WHERE p.unite_id_area IS NOT NULL)
    ),
    -- Zones de dilution hors grille (communes, EPCI, ZNIEFF, ENS, PNR, RNN, départements,
    -- région) : celles où la source a au moins un rattachement, c'est-à-dire son territoire tel
    -- qu'il est borné en base (l'ancienne `geom_simplified` ne publiait pas d'autres zones). Sans
    -- cette borne, une maille à cheval sur la limite régionale étalait ses observations sur les
    -- communes voisines : 400 communes hors des Hauts-de-France sur la démo, 2026-10-12.
    -- Une maille de grille n'est pas bornée : elle est la mère de l'unité ou une maille de la
    -- commune unité, donc elle touche toujours le territoire, et une maille vide du territoire
    -- reçoit sa dilution (CAS-02). `enable` n'y est pour rien (voir le choix de l'unité).
    zones AS (
      SELECT su.id_area, su.type_code, su.area_code, su.geom, g.cote_m
        FROM sensi.source_unites su
        JOIN sensi.type_zone_publie tp ON tp.type_code = su.type_code
        LEFT JOIN sensi.grille g ON g.type_code = su.type_code
       WHERE g.cote_m IS NOT NULL
          OR EXISTS (SELECT 1 FROM sensi.source_obs_zone soz WHERE soz.id_area = su.id_area)
    ),
    paires AS (
      SELECT u.id_area AS unite_id_area, u.grain AS grain_unite,
             z.id_area AS zone_id_area, z.type_code AS zone_type_code, z.area_code AS zone_area_code,
             ST_Covers(z.geom, u.geom) AS couvre,
             CASE WHEN u.grain = 'departement' THEN NULL ELSE sensi.aire_m2(ST_Intersection(z.geom, u.geom)) END AS surface_commune_m2
        FROM unites u
        JOIN zones z ON ST_Intersects(z.geom, u.geom) AND NOT ST_Touches(z.geom, u.geom)
       WHERE z.cote_m IS NULL OR (u.cote_min_grille_m IS NOT NULL AND z.cote_m >= u.cote_min_grille_m)
    )
    SELECT unite_id_area, grain_unite, zone_id_area, zone_type_code, zone_area_code, couvre, surface_commune_m2
      FROM paires
     WHERE CASE WHEN grain_unite = 'departement' THEN couvre
                ELSE couvre OR surface_commune_m2 >= sensi.seuil_unite_zone_m2() END;
  CREATE UNIQUE INDEX unite_zone_new_pk ON diffusion.unite_zone_new (unite_id_area, zone_id_area);
  CREATE INDEX unite_zone_new_zone_idx ON diffusion.unite_zone_new (zone_id_area);

  -- 4. Assertions : chacune arrête la bascule, l'ancienne couche reste servie.
  SELECT count(*) INTO v_n FROM sensi.obs_sensibilite_new WHERE sensi_grain IS NULL OR sensi_origine IS NULL;
  IF v_n > 0 THEN RAISE EXCEPTION 'bascule refusée : % observation(s) sans grain ou sans origine', v_n; END IF;
  SELECT count(*) INTO v_n FROM sensi.obs_publique_new p
    JOIN sensi.obs_sensibilite_new o USING (id_synthese) WHERE o.sensi_grain = 'non_diffuse' OR o.sensi_grain <> p.sensi_grain;
  IF v_n > 0 THEN RAISE EXCEPTION 'bascule refusée : % observation(s) non diffusée(s) dans la table publiée', v_n; END IF;
  SELECT count(*) INTO v_n FROM sensi.obs_sensibilite_new o
   WHERE o.sensi_grain <> 'non_diffuse' AND NOT EXISTS (SELECT 1 FROM sensi.obs_publique_new p WHERE p.id_synthese = o.id_synthese);
  IF v_n > 0 THEN RAISE EXCEPTION 'bascule refusée : % observation(s) diffusée(s) absente(s) de la table publiée', v_n; END IF;
  SELECT count(*) INTO v_n FROM sensi.obs_sensibilite_new
   WHERE sensi_grain IN ('commune', 'maille5', 'maille10', 'departement') AND unite_id_area IS NULL;
  IF v_n > 0 THEN RAISE EXCEPTION 'bascule refusée : % observation(s) diluée(s) sans unité', v_n; END IF;
  SELECT count(*) INTO v_n FROM sensi.obs_zone_exacte_new e
    JOIN sensi.obs_sensibilite_new o USING (id_synthese) WHERE o.sensi_grain <> 'precis';
  IF v_n > 0 THEN RAISE EXCEPTION 'bascule refusée : % lien(s) exact(s) hors du grain precis', v_n; END IF;

  -- 5. Bascule : les anciens objets passent en `_old`, les vues sont redéfinies sur les nouveaux
  -- (même OID de vue : les objets qui en dépendent, VMs de la story 4, survivent), puis les
  -- anciens objets sont supprimés et les index reprennent leur nom.
  IF to_regclass('sensi.obs_sensibilite') IS NOT NULL THEN
    ALTER TABLE sensi.obs_sensibilite RENAME TO obs_sensibilite_old;
  END IF;
  IF to_regclass('sensi.obs_publique') IS NOT NULL THEN
    ALTER TABLE sensi.obs_publique RENAME TO obs_publique_old;
  END IF;
  IF to_regclass('sensi.obs_zone_exacte') IS NOT NULL THEN
    ALTER TABLE sensi.obs_zone_exacte RENAME TO obs_zone_exacte_old;
  END IF;
  IF to_regclass('diffusion.unite_zone') IS NOT NULL THEN
    ALTER MATERIALIZED VIEW diffusion.unite_zone RENAME TO unite_zone_old;
  END IF;
  ALTER TABLE sensi.obs_sensibilite_new RENAME TO obs_sensibilite;
  ALTER TABLE sensi.obs_publique_new RENAME TO obs_publique;
  ALTER TABLE sensi.obs_zone_exacte_new RENAME TO obs_zone_exacte;
  ALTER MATERIALIZED VIEW diffusion.unite_zone_new RENAME TO unite_zone;

  -- La projection publique : liste blanche de colonnes (constante TS `COLONNES_OBS_DIFFUSION`),
  -- sans filtre ni expression : la table publiée ne porte que des observations diffusées, et rien
  -- qui localise hors du grain `precis` (contraintes de la table, assertions ci-dessus).
  -- `security_barrier = false`, explicite : il n'y a rien à protéger derrière la vue (le filtrage
  -- est fait dans les tables), et une vue barrière ne reçoit jamais un prédicat non « leakproof »,
  -- ce que sont les opérateurs PostGIS : toute requête bbox y lirait la table entière (AC8).
  CREATE OR REPLACE VIEW diffusion.obs_diffusion
    WITH (security_barrier = false, security_invoker = false) AS
  SELECT p.id_synthese, p.id_source, p.cd_nom, p.cd_ref, p.date_min, p.date_max,
         p.statut_observation, p.statut_validation, p.sensi_grain, p.unite_type_code, p.unite_area_code,
         p.geom, p.geom_point, p.unique_id_sinp, p.id_obs_source, p.lieu_dit, p.altitude_min, p.altitude_max,
         p.commentaire, p.generation
    FROM sensi.obs_publique p;

  -- L'appartenance publique : `exacte` par la géométrie propre (grain precis, liens figés),
  -- `diluee` par l'unité (dilution des grains commune et mailles, contenance du département).
  -- `unite_contenue` (story backlog-sensibilite-7) : pour une ligne `diluee`, la zone contient-elle
  -- l'unité entière (`unite_zone.couvre`) ? Vrai : l'observation est bien dans la zone, seulement
  -- pas localisée finement (grain `commune` sur sa commune ou son EPCI, `maille10` sur sa maille).
  -- Faux : l'unité déborde de la zone, l'observation y est « signalée ». NULL pour `exacte`.
  -- Colonne ajoutée EN FIN de vue : `CREATE OR REPLACE VIEW` n'accepte qu'un ajout en fin.
  CREATE OR REPLACE VIEW diffusion.obs_zone_publique
    WITH (security_barrier = false, security_invoker = false) AS
  SELECT p.id_synthese, p.id_source, p.cd_nom, p.cd_ref, p.date_min, p.date_max,
         p.statut_observation, p.statut_validation, p.sensi_grain,
         e.zone_id_area, e.zone_type_code, e.zone_area_code, 'exacte'::text AS appartenance,
         NULL::boolean AS unite_contenue
    FROM sensi.obs_publique p
    JOIN sensi.obs_zone_exacte e ON e.id_synthese = p.id_synthese
  UNION ALL
  SELECT p.id_synthese, p.id_source, p.cd_nom, p.cd_ref, p.date_min, p.date_max,
         p.statut_observation, p.statut_validation, p.sensi_grain,
         uz.zone_id_area, uz.zone_type_code, uz.zone_area_code, 'diluee'::text AS appartenance,
         uz.couvre AS unite_contenue
    FROM sensi.obs_publique p
    JOIN diffusion.unite_zone uz ON uz.unite_id_area = p.unite_id_area;

  -- La vue d'abord, sans CASCADE : elle dépend de `obs_publique_old`, qu'elle lisait.
  DROP MATERIALIZED VIEW IF EXISTS diffusion.unite_zone_old;
  DROP TABLE IF EXISTS sensi.obs_sensibilite_old, sensi.obs_publique_old, sensi.obs_zone_exacte_old;
  ALTER INDEX sensi.obs_sensibilite_new_pk RENAME TO obs_sensibilite_pk;
  ALTER INDEX sensi.obs_publique_new_pk RENAME TO obs_publique_pk;
  ALTER INDEX sensi.obs_publique_new_geom_idx RENAME TO obs_publique_geom_idx;
  ALTER INDEX sensi.obs_publique_new_geom_point_idx RENAME TO obs_publique_geom_point_idx;
  ALTER INDEX sensi.obs_publique_new_unite_idx RENAME TO obs_publique_unite_idx;
  ALTER INDEX sensi.obs_publique_new_cd_ref_idx RENAME TO obs_publique_cd_ref_idx;
  ALTER INDEX sensi.obs_zone_exacte_new_pk RENAME TO obs_zone_exacte_pk;
  ALTER INDEX sensi.obs_zone_exacte_new_zone_idx RENAME TO obs_zone_exacte_zone_idx;
  ALTER INDEX diffusion.unite_zone_new_pk RENAME TO unite_zone_pk;
  ALTER INDEX diffusion.unite_zone_new_zone_idx RENAME TO unite_zone_zone_idx;
  ANALYZE sensi.obs_sensibilite;
  ANALYZE sensi.obs_publique;
  ANALYZE sensi.obs_zone_exacte;
  ANALYZE diffusion.unite_zone;

  -- 6. Résumé : déclarations et comptes par origine et par grain, lisible par l'admin.
  SELECT jsonb_build_object(
    'generation', v_generation,
    'date_reference', p_date_reference,
    'version_regles', v_version,
    'observations', (SELECT count(*) FROM sensi.obs_sensibilite),
    'par_grain', (SELECT jsonb_object_agg(g, n) FROM (
        SELECT sensi_grain AS g, count(*) AS n FROM sensi.obs_sensibilite GROUP BY 1) x),
    'par_origine', (SELECT jsonb_object_agg(g, n) FROM (
        SELECT sensi_origine AS g, count(*) AS n FROM sensi.obs_sensibilite GROUP BY 1) x),
    'escalades', (SELECT count(*) FROM sensi.obs_sensibilite WHERE escalade),
    'declarations', (SELECT COALESCE(jsonb_object_agg(id_source::text, traitement), '{}'::jsonb) FROM sensi.declaration_source),
    -- Une source non inscrite au registre d'un adaptateur a `id_source` NULL (D8-3) : clé
    -- `non_inscrite`, jsonb_object_agg lève sur une clé NULL.
    'sources_non_declarees', (SELECT COALESCE(jsonb_object_agg(COALESCE(id_source::text, 'non_inscrite'), n), '{}'::jsonb) FROM (
        SELECT id_source, count(*) AS n FROM sensi.obs_sensibilite WHERE sensi_origine = 'non_declaree' GROUP BY 1) x)
  ) INTO v_resume;

  INSERT INTO diffusion.resume_couche (generation, calcule_le, resume)
  SELECT v_generation, now() AS calcule_le, v_resume
  ON CONFLICT (generation) DO UPDATE SET calcule_le = EXCLUDED.calcule_le, resume = EXCLUDED.resume;

  RETURN v_resume;
END
$fn$;
