-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ═══════════════════════════════════════════════════════════════════════════
-- Étape 20 — préparation : typage, géométrie, taxon, sensibilité, exclusions.
--
-- Variables psql : `lignes_attendues` (nombre de lignes de l'export), `source_url`, `bbox`
-- (« xmin,ymin,xmax,ymax » en degrés, emprise hors de laquelle une observation est
-- écartée ; `run.sh` passe le monde entier quand l'instance n'en déclare pas).
--
-- ⛔ CHAQUE LIGNE ÉCARTÉE L'EST AVEC SON MOTIF, ET LA SOMME SE VÉRIFIE. En fin de
-- script : chargées = gardées + somme des motifs, sinon l'étape lève. Une ligne qui
-- disparaît sans motif est la panne que ce script existe pour empêcher.
--
-- ⛔ LE `cd_nom` SAISI FAIT FOI, LE `cd_ref` DE L'EXPORT N'EST QU'UN REPLI. L'export mêle
-- les versions de TaxRef (v11 à v17) ; la base rattache le `cd_nom` à SON TaxRef. Un
-- `cd_nom` disparu de ce TaxRef est remplacé par le `cd_ref` que l'export lui donnait,
-- si ce taxon valide existe ici (taxon suivi `via_cd_ref`, compté) ; sinon la ligne est
-- écartée (motif `cd_nom_inconnu`) : la clé étrangère de la synthèse la refuserait.
--
-- ⚠️ UN IDENTIFIANT SINP ABSENT EST FABRIQUÉ, DE FAÇON DÉTERMINISTE (uuid v5 sur l'URL
-- de la source et l'`id_synthese` du producteur) : un ré-import redonne le même.
--
-- ⛔ LA SENSIBILITÉ SE LIT PAR SON LIBELLÉ, ET UN LIBELLÉ INCONNU ARRÊTE TOUT. L'export
-- écrit le libellé historique de la nomenclature SINP `SENSIBILITE` (« Maximale »,
-- « Département et maille 10 x 10 km »…), pas son code. La table de correspondance
-- ci-dessous est fermée : un libellé qu'elle ne connaît pas lève, il n'est jamais
-- traité comme « non sensible ».
-- ═══════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;
SET work_mem = '256MB';
\timing on

-- ⚠️ psql ne remplace pas ses variables dans un bloc `$$` : elles passent par un réglage
-- de session, relu par `current_setting`.
SELECT set_config('gnexp.lignes_attendues', :'lignes_attendues', false);

DO $$
DECLARE n bigint; attendu bigint := current_setting('gnexp.lignes_attendues')::bigint;
BEGIN
  SELECT count(*) INTO n FROM public.gnexp_brut;
  IF n <> attendu THEN
    RAISE EXCEPTION 'Chargement incomplet : % lignes en table de travail, % attendues.', n, attendu;
  END IF;
END $$;

DROP TABLE IF EXISTS public.gnexp_sensibilite;
CREATE TABLE public.gnexp_sensibilite (libelle text PRIMARY KEY, code text NOT NULL);
-- Deux familles de libellés : ceux d'un export publié en données ouvertes, et ceux de la
-- nomenclature SENSIBILITE d'un GeoNature actuel (docs/diffusion/correspondance-sinp.md).
-- Un code absent de ref_nomenclatures (1b sur une base ancienne) arrête l'import, en le nommant.
INSERT INTO public.gnexp_sensibilite VALUES
  ('Maximale',                                     '0'),
  ('Département, maille, espace, commune, ZNIEFF', '1'),
  ('Département et maille 10 x 10 km',             '2'),
  ('Département seulement',                        '3'),
  ('Aucune diffusion',                             '4'),
  ('Non sensible - Diffusion précise',             '0'),
  ('Sensible - Diffusion à la Commune ou Znieff',  '1'),
  ('Sensible - Diffusion à la maille 5km',         '1b'),
  ('Sensible - Diffusion à la maille 10km',        '2'),
  ('Sensible - Diffusion au département',          '3'),
  ('Sensible - Aucune diffusion',                  '4');

DO $$
DECLARE inconnus text;
BEGIN
  SELECT string_agg(DISTINCT coalesce(b.niveau_sensibilite, '(vide)'), ' | ') INTO inconnus
    FROM public.gnexp_brut b
    LEFT JOIN public.gnexp_sensibilite s ON s.libelle = b.niveau_sensibilite
   WHERE s.libelle IS NULL;
  IF inconnus IS NOT NULL THEN
    RAISE EXCEPTION 'Libellé(s) de sensibilité inconnu(s) : %. Compléter gnexp_sensibilite, ne jamais les lire comme « non sensible ».', inconnus;
  END IF;
END $$;

DROP TABLE IF EXISTS public.gnexp_pret;
CREATE TABLE public.gnexp_pret AS
WITH typee AS (
  SELECT
    b.id_synthese,
    coalesce(nullif(b.id_perm_sinp, '')::uuid,
             uuid_generate_v5(uuid_ns_url(), :'source_url' || '#' || b.id_synthese)) AS unique_id_sinp,
    nullif(b.id_perm_sinp, '') IS NULL                AS sinp_fabrique,
    b.id_source                                       AS id_source_producteur,
    b.date_debut::timestamp                           AS date_min,
    b.date_fin::timestamp                             AS date_max,
    CASE WHEN EXISTS (SELECT 1 FROM taxonomie.taxref x WHERE x.cd_nom = b.cd_nom::integer)
           THEN b.cd_nom::integer
         WHEN EXISTS (SELECT 1 FROM taxonomie.taxref x WHERE x.cd_nom = b.cd_ref::integer)
           THEN b.cd_ref::integer
    END                                               AS cd_nom,
    b.cd_nom::integer                                 AS cd_nom_export,
    NOT EXISTS (SELECT 1 FROM taxonomie.taxref x WHERE x.cd_nom = b.cd_nom::integer)
                                                      AS via_cd_ref,
    b.nom_cite,
    nullif(b.nombre_min::integer, -1)                 AS count_min,
    nullif(b.nombre_max::integer, -1)                 AS count_max,
    b.altitude_min::integer                           AS altitude_min,
    b.altitude_max::integer                           AS altitude_max,
    b.jdd_uuid,
    b.jdd_nom,
    b.nom_lieu,
    b."precision"::integer                            AS precision_m,
    b.nature_objet_geo,
    s.code                                            AS code_sensibilite,
    b.statut_observation,
    ST_SetSRID(ST_GeomFromWKB(decode(b.wkb, 'hex')), 4326) AS geom_brute
  FROM public.gnexp_brut b
  JOIN public.gnexp_sensibilite s ON s.libelle = b.niveau_sensibilite
)
SELECT t.*,
       CASE WHEN ST_IsValid(t.geom_brute) THEN t.geom_brute
            ELSE ST_CollectionExtract(ST_MakeValid(t.geom_brute), ST_Dimension(t.geom_brute) + 1) END AS geom_4326,
       CASE
         WHEN t.statut_observation IS DISTINCT FROM 'Présent'                     THEN 'absence'
         WHEN t.cd_nom IS NULL                                                    THEN 'cd_nom_inconnu'
         WHEN t.date_max < t.date_min                                             THEN 'dates_inversees'
         WHEN NOT ST_CoveredBy(t.geom_brute, ST_MakeEnvelope(
                split_part(:'bbox', ',', 1)::float8, split_part(:'bbox', ',', 2)::float8,
                split_part(:'bbox', ',', 3)::float8, split_part(:'bbox', ',', 4)::float8, 4326)) THEN 'hors_emprise'
         ELSE NULL
       END AS motif_ecart
FROM typee t;

\echo ''
\echo '── Écarts, par motif ──────────────────────────────────────────────────'
SELECT coalesce(motif_ecart, '(gardée)') AS motif, count(*) AS lignes
  FROM public.gnexp_pret GROUP BY 1 ORDER BY 2 DESC;

\echo ''
\echo '── Lignes gardées : sensibilité et géométries ─────────────────────────'
SELECT code_sensibilite, ST_GeometryType(geom_4326) AS type_geom, count(*) AS lignes,
       count(*) FILTER (WHERE NOT ST_IsValid(geom_brute)) AS reparees
  FROM public.gnexp_pret WHERE motif_ecart IS NULL GROUP BY 1, 2 ORDER BY 1, 2;

\echo ''
\echo '── cd_nom inconnus de ce TaxRef (les 20 plus fréquents) ───────────────'
SELECT cd_nom_export, min(nom_cite) AS exemple_nom_cite, count(*) AS lignes
  FROM public.gnexp_pret WHERE motif_ecart = 'cd_nom_inconnu'
 GROUP BY 1 ORDER BY 3 DESC LIMIT 20;

\echo ''
\echo '── Gardées par repli : cd_nom disparu, cd_ref de l export connu ici ────'
SELECT p.cd_nom_export, p.cd_nom AS cd_nom_retenu, x.lb_nom, count(*) AS lignes
  FROM public.gnexp_pret p JOIN taxonomie.taxref x ON x.cd_nom = p.cd_nom
 WHERE p.motif_ecart IS NULL AND p.via_cd_ref GROUP BY 1, 2, 3 ORDER BY 4 DESC;

\echo ''
SELECT count(*) FILTER (WHERE sinp_fabrique) AS identifiants_sinp_fabriques
  FROM public.gnexp_pret WHERE motif_ecart IS NULL;

DO $$
DECLARE total bigint; doublons bigint; vides bigint;
        attendu bigint := current_setting('gnexp.lignes_attendues')::bigint;
BEGIN
  SELECT count(*) INTO total FROM public.gnexp_pret;
  IF total <> attendu THEN
    RAISE EXCEPTION 'Bilan faux : % lignes préparées, % attendues.', total, attendu;
  END IF;
  SELECT count(*) - count(DISTINCT unique_id_sinp) INTO doublons FROM public.gnexp_pret WHERE motif_ecart IS NULL;
  IF doublons > 0 THEN
    RAISE EXCEPTION '% identifiant(s) SINP en double parmi les lignes gardées : la synthèse les refuserait.', doublons;
  END IF;
  SELECT count(*) INTO vides FROM public.gnexp_pret WHERE motif_ecart IS NULL AND (geom_4326 IS NULL OR ST_IsEmpty(geom_4326));
  IF vides > 0 THEN
    RAISE EXCEPTION '% géométrie(s) vide(s) après réparation parmi les lignes gardées.', vides;
  END IF;
END $$;
