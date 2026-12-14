-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Rattacher les observations à UN type de zone, dans la fabrication (story
-- backlog-territoires-2-rattachement-fabrication). Documentation : `docs/zonage/contrat.md`,
-- § « Rattachement » ; procédure : runbook 12, « Rattachement des zones ».
--
-- Une passe par type du profil de rattachement (`zonage.profil_rattachement`), par le compte de
-- fabrication, après les trois fichiers qui définissent la couche et le zonage (ordre de jeu D1-2) :
--   psql -v ON_ERROR_STOP=1 -X -v code_source=M10 < scripts/zonage/calculer_liens.sql
--
-- Sur une instance distante, lancer DÉTACHÉ sur le serveur (un tube SSH se coupe au-delà de ~25 min), le
-- script passé par l'entrée standard (`postgres` ne lit pas `/root`) :
--   nohup sh -c 'psql -X -v ON_ERROR_STOP=1 -v code_source=M10 < /root/produit-sql/zonage/calculer_liens.sql; echo "exit=$?"' \
--     > calculer_liens_M10.log 2>&1 < /dev/null &
-- puis attendre la ligne `exit=` du journal. Plusieurs types d'une traite : runbook 12,
-- « Rattachement des zones ». Une instance à la fois (même serveur, même disque).
-- La passe tient le verrou des données : `refresh_all_web_mv.sql` et `construire_couche.sql`
-- attendent qu'elle finisse, et inversement. Après le dernier type, construire la couche
-- (`construire_couche.sql`), qui vérifie le rattachement et publie la couverture.
--
-- Durées de référence (une base de 1,6 million d'observations) : le calcul seul, mesuré le 2026-10-14
-- en lecture seule, COM 25 s à froid, M5 2,8 s ; la même règle écrite par le kit GBIF (A4-10,
-- `INSERT` dans une table indexée compris) : COM 67 s, M10 43 s. Une passe complète (table, clé
-- primaire, couverture, bascule) se situe entre les deux, non mesurée sur le parc. Sur une base régionale, le
-- contrôle des manquantes d'un type qui couvre peu le territoire peut durer bien plus longtemps
-- (mesure du 2026-10-14 : jusqu'à 21 min sans index).
--
-- Décisions :
--   D2-1  les liens calculés vivent dans la fabrication, partition `zonage.lien_calcule_<type>` de
--         `zonage.lien_calcule` ; la source n'est jamais écrite.
--   D2-2  la règle du déclencheur GeoNature : intersection, et une géométrie non ponctuelle qui ne
--         fait que toucher la zone n'est pas rattachée. Sans `enable` (D-T4). Sans la contenance
--         des observations floutées du kit GBIF : leurs liens exacts ne sont jamais publiés. SRID
--         métrique du contrat des deux côtés, aucune reprojection à la volée.
--   D2-3  le type doit être au profil ; ajouter un type ne recalcule pas les autres.
--   D2-4  provenance fixée au premier passage : `source` si la source porte au moins un lien du
--         type (alors mesurée, jamais complétée), `fabrication` sinon (alors calculée). Ensuite,
--         relue et contrôlée : un changement refuse la passe, en nommant le type.
--   D2-5  couverture : observations, liées, sans lien, manquantes (sans lien du type, mais dont la
--         géométrie rencontre une zone du type selon D2-2), liens, zones. Relevée, jamais jugée.
--   D2-6  `CREATE TABLE … AS` au niveau supérieur de psql (jamais dans une fonction, jamais
--         `INSERT … SELECT` : seul le premier obtient un plan parallèle), puis bascule de la
--         partition par `DETACH` / `ATTACH` dans une transaction courte.
--   D2-7  empreintes des observations et des zones du type, relevées au début de la passe : la
--         construction de la couche refuse un type calculé dont l'une a changé depuis.
--
-- Ne nomme aucune source : le contrat zonage (`zonage.source_zone`, `zonage.source_lien`,
-- `zonage.source_obs_geom`) suffit, sur une base GeoNature comme sur une base `mdv`. Rejouable :
-- deux passes de suite rendent les mêmes liens et la même couverture.

\set ON_ERROR_STOP on

\if :{?code_source}
\else
DO $absent$ BEGIN
  RAISE EXCEPTION 'calculer_liens.sql : -v code_source=<type> obligatoire (un code de zonage.profil_rattachement)';
END $absent$;
\endif

-- ⛔ Une base peut imposer un `statement_timeout` hérité ; la passe le dépasse. Sans cette ligne
-- elle est tuée en cours de route, et le rattachement reste partiel sans bruit.
SET statement_timeout = 0;
-- ⛔ Là où le code compilé de PostGIS est cassé, un plan au coût élevé fait tomber la session en FATAL.
SET jit = off;
-- Un tri spatial de plusieurs millions de lignes : sinon le nœud passe sur disque.
SET work_mem = '256MB';

-- Verrou consultatif des données (CLE_VERROU_DONNEES, scripts/concordance/verrou.ts), de session :
-- tenu de la première lecture à la bascule, rendu à la fin de psql.
SELECT pg_advisory_lock(7202609290);

-- ── Contexte ─────────────────────────────────────────────────────────────────────────────────
-- psql n'interpole pas ses variables dans un `$$ … $$` : les gardes lisent le type dans une table
-- temporaire. L'empreinte se relève avant le calcul : une observation importée pendant la passe la
-- rend périmée, et la construction refuse (D2-7).
DROP TABLE IF EXISTS pg_temp.zonage_ctx;
CREATE TEMP TABLE zonage_ctx AS
SELECT :'code_source'::text AS code_source,
       'lien_calcule_' || lower(:'code_source'::text) AS nom_partition,
       clock_timestamp() AS debut,
       zonage.empreinte_obs() AS empreinte_obs,
       zonage.empreinte_zones(:'code_source'::text) AS empreinte_zones;

-- ── Gardes d'entrée, toutes bruyantes ──────────────────────────────────────────────────────────
DO $gardes$
DECLARE
  c record;
  v_nz bigint;
BEGIN
  SELECT * INTO c FROM zonage_ctx;
  IF NOT EXISTS (SELECT 1 FROM zonage.profil_rattachement p WHERE p.code_source = c.code_source) THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : le type « % » n''est pas dans le profil de rattachement (zonage.profil_rattachement) ; l''y inscrire d''abord (docs/installation.md, « Servir un type de zone de plus »)', c.code_source;
  END IF;
  SELECT count(*) INTO v_nz FROM zonage.source_zone z WHERE z.code_source = c.code_source;
  IF v_nz = 0 THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : le type « % » n''a aucune zone dans zonage.source_zone ; un type sans zone rattacherait zéro lien sans erreur, et sa carte serait vide sans que rien ne le dise', c.code_source;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM zonage.source_obs_geom) THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : aucune observation dans zonage.source_obs_geom, le type « % » se rattache après l''import, jamais avant', c.code_source;
  END IF;
  -- Le nom de la partition dérive du code : caractères sûrs, et assez court pour que le plus long
  -- nom dérivé (`<partition>_code_source_check`, 18 caractères de plus) tienne dans les 63 octets
  -- d'un identifiant ; sinon deux noms tronqués se confondraient, et la table `_new` supprimée en
  -- tête de passe serait la partition servie.
  IF c.nom_partition !~ '^[a-z0-9_]+$' OR length(c.nom_partition) > 45 THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : le code « % » ne donne pas un nom de partition sûr (lettres, chiffres, _, 32 caractères au plus)', c.code_source;
  END IF;
  IF EXISTS (SELECT 1 FROM zonage.type t WHERE lower(t.code_source) = lower(c.code_source) AND t.code_source <> c.code_source) THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : le code « % » ne se distingue d''un autre code du registre que par la casse ; leurs partitions se confondraient', c.code_source;
  END IF;
  RAISE NOTICE 'calculer_liens · type % : % zones, empreinte des observations %', c.code_source, v_nz, c.empreinte_obs;
END
$gardes$;

-- ── Provenance (D2-4) ──────────────────────────────────────────────────────────────────────────
DROP TABLE IF EXISTS pg_temp.zonage_provenance;
CREATE TEMP TABLE zonage_provenance AS
SELECT c.code_source,
       (SELECT r.provenance FROM zonage.rattachement r WHERE r.code_source = c.code_source) AS enregistree,
       CASE WHEN EXISTS (SELECT 1 FROM zonage.source_lien l WHERE l.code_source = c.code_source)
            THEN 'source' ELSE 'fabrication' END AS observee
  FROM zonage_ctx c;

DO $provenance$
DECLARE
  p record;
BEGIN
  SELECT * INTO p FROM zonage_provenance;
  IF p.enregistree = 'fabrication' AND p.observee = 'source' THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : le type « % », rattaché par la fabrication, porte désormais des liens dans la source (une zone ajoutée sur une base GeoNature en écrit par déclencheur) ; retirer ces liens de la source. Retirer le type du profil puis l''y réinscrire le ferait passer en provenance source, et ses autres zones perdraient leurs liens calculés', p.code_source;
  ELSIF p.enregistree = 'source' AND p.observee = 'fabrication' THEN
    RAISE EXCEPTION 'calculer_liens.sql refusé : le type « % », rattaché par la source, n''y porte plus aucun lien ; vérifier l''import, ou retirer le type du profil, l''y réinscrire et rejouer cette passe (il passera en provenance fabrication)', p.code_source;
  END IF;
  RAISE NOTICE 'calculer_liens · type % : provenance % (%)', p.code_source, p.observee,
    CASE WHEN p.enregistree IS NULL THEN 'premier passage' ELSE 'inchangée' END;
END
$provenance$;

SELECT c.nom_partition AS partition,
       c.nom_partition || '_new' AS partition_new,
       c.nom_partition || '_pk' AS partition_pk,
       c.nom_partition || '_new_pk' AS partition_new_pk,
       c.nom_partition || '_code_source_check' AS partition_check,
       (p.observee = 'fabrication') AS fabrication,
       EXISTS (SELECT 1 FROM pg_inherits i
                WHERE i.inhrelid = to_regclass('zonage.' || c.nom_partition)
                  AND i.inhparent = 'zonage.lien_calcule'::regclass) AS partition_attachee
  FROM zonage_ctx c CROSS JOIN zonage_provenance p
\gset

-- ── Le calcul (provenance `fabrication`) ───────────────────────────────────────────────────────
-- Plan attendu : boucle imbriquée sur les zones du type, parcours d'index GiST sur les
-- observations, sans reprojection. Le bloc entre `passe:debut` et `passe:fin` est relu tel quel
-- par le harnais (EXPLAIN, règle sans `enable`).
-- Une table `_new` laissée par une passe interrompue est supprimée, quelle que soit la provenance.
DROP TABLE IF EXISTS zonage.:"partition_new";
\if :fabrication
-- passe:debut
CREATE TABLE zonage.:"partition_new" AS
SELECT o.id_synthese, z.id_zone, z.code_source, z.code
  FROM zonage.source_zone z
  JOIN zonage.source_obs_geom o ON ST_Intersects(o.geom, z.geom)
 WHERE z.code_source = :'code_source'
   AND (ST_GeometryType(o.geom) = 'ST_Point' OR NOT ST_Touches(o.geom, z.geom));
-- passe:fin

-- La contrainte `CHECK` équivalente à la borne de la partition, posée AVANT `ATTACH` : sans elle,
-- le rattachement relirait toute la table sous verrou exclusif.
ALTER TABLE zonage.:"partition_new"
  ALTER COLUMN id_synthese SET NOT NULL,
  ALTER COLUMN id_zone SET NOT NULL,
  ALTER COLUMN code_source SET NOT NULL,
  ADD CONSTRAINT :"partition_new_pk" PRIMARY KEY (id_synthese, id_zone),
  ADD CONSTRAINT :"partition_check" CHECK (code_source = :'code_source');
ANALYZE zonage.:"partition_new";

DROP VIEW IF EXISTS pg_temp.zonage_liens_type;
CREATE TEMP VIEW zonage_liens_type AS
SELECT l.id_synthese, l.id_zone FROM zonage.:"partition_new" l;
\else
DROP VIEW IF EXISTS pg_temp.zonage_liens_type;
CREATE TEMP VIEW zonage_liens_type AS
SELECT l.id_synthese, l.id_zone FROM zonage.source_lien l WHERE l.code_source = :'code_source';
\endif

-- ── Couverture (D2-5) ──────────────────────────────────────────────────────────────────────────
-- Les observations sans lien du type d'abord (anti-jointure), puis le test spatial sur elles
-- seules : une manquante est une observation que la règle rattacherait et que la source ne relie
-- pas. Le hors-territoire n'en est pas une.
DROP TABLE IF EXISTS pg_temp.zonage_par_obs;
CREATE TEMP TABLE zonage_par_obs AS
SELECT l.id_synthese, count(*) AS n FROM zonage_liens_type l GROUP BY l.id_synthese;
ANALYZE zonage_par_obs;

DROP TABLE IF EXISTS pg_temp.zonage_sans_lien;
CREATE TEMP TABLE zonage_sans_lien AS
SELECT o.id_synthese, o.geom
  FROM zonage.source_obs_geom o
 WHERE NOT EXISTS (SELECT 1 FROM zonage_par_obs p WHERE p.id_synthese = o.id_synthese);
CREATE INDEX zonage_sans_lien_geom_idx ON zonage_sans_lien USING gist (geom);
ANALYZE zonage_sans_lien;

DROP TABLE IF EXISTS pg_temp.zonage_couverture_passe;
CREATE TEMP TABLE zonage_couverture_passe AS
SELECT c.code_source,
       p.observee AS provenance,
       (SELECT count(*) FROM zonage.source_obs_geom) AS nb_obs,
       (SELECT count(*) FROM zonage_par_obs) AS nb_obs_liees,
       (SELECT count(*) FROM zonage_sans_lien) AS nb_obs_sans_lien,
       (SELECT count(DISTINCT s.id_synthese)
          FROM zonage.source_zone z
          JOIN zonage_sans_lien s ON ST_Intersects(s.geom, z.geom)
         WHERE z.code_source = c.code_source
           AND (ST_GeometryType(s.geom) = 'ST_Point' OR NOT ST_Touches(s.geom, z.geom))) AS nb_obs_manquantes,
       (SELECT coalesce(sum(n), 0)::bigint FROM zonage_par_obs) AS nb_liens,
       (SELECT count(DISTINCT l.id_zone) FROM zonage_liens_type l) AS nb_zones,
       (SELECT max(n) FROM zonage_par_obs) AS max_liens_par_obs,
       (SELECT count(*) FROM zonage_par_obs WHERE n > 25) AS obs_a_plus_de_25_zones,
       c.empreinte_obs,
       c.empreinte_zones,
       c.debut
  FROM zonage_ctx c CROSS JOIN zonage_provenance p;

-- ── Bascule et couverture, dans une transaction courte (D2-6) ─────────────────────────────────
-- Provenance `source` : une partition laissée par une provenance antérieure est retirée, pour que
-- `zonage.lien_calcule` ne porte que les types calculés.
BEGIN;
\if :partition_attachee
ALTER TABLE zonage.lien_calcule DETACH PARTITION zonage.:"partition";
\endif
DROP TABLE IF EXISTS zonage.:"partition";
\if :fabrication
ALTER TABLE zonage.:"partition_new" RENAME TO :"partition";
ALTER INDEX zonage.:"partition_new_pk" RENAME TO :"partition_pk";
ALTER TABLE zonage.lien_calcule ATTACH PARTITION zonage.:"partition" FOR VALUES IN (:'code_source');
\endif
INSERT INTO zonage.rattachement (code_source, provenance, nb_obs, nb_obs_liees, nb_obs_sans_lien, nb_obs_manquantes,
                                 nb_liens, nb_zones, empreinte_obs, empreinte_zones, duree_s, calcule_le)
SELECT x.code_source, x.provenance, x.nb_obs, x.nb_obs_liees, x.nb_obs_sans_lien, x.nb_obs_manquantes,
       x.nb_liens, x.nb_zones, x.empreinte_obs, x.empreinte_zones,
       round(extract(epoch FROM clock_timestamp() - x.debut)::numeric, 1), clock_timestamp()
  FROM zonage_couverture_passe x
ON CONFLICT (code_source) DO UPDATE SET
  provenance = EXCLUDED.provenance, nb_obs = EXCLUDED.nb_obs, nb_obs_liees = EXCLUDED.nb_obs_liees,
  nb_obs_sans_lien = EXCLUDED.nb_obs_sans_lien, nb_obs_manquantes = EXCLUDED.nb_obs_manquantes,
  nb_liens = EXCLUDED.nb_liens, nb_zones = EXCLUDED.nb_zones, empreinte_obs = EXCLUDED.empreinte_obs,
  empreinte_zones = EXCLUDED.empreinte_zones, duree_s = EXCLUDED.duree_s, calcule_le = EXCLUDED.calcule_le;
COMMIT;

-- ── Ce que la passe a relevé ───────────────────────────────────────────────────────────────────
-- ⚠️ Un compte de liens sans le compte d'observations liées ne se lit pas : c'est le second qui dit
-- combien d'observations restent hors de toute zone du type. Les manquantes, elles, sont un défaut
-- de la source (provenance `source`) ; en provenance `fabrication`, elles valent 0 par construction.
-- Une observation floutée par son producteur se rattache à toutes les petites zones qu'elle touche
-- (`obs_a_plus_de_25_zones`) : sans effet sur ce qui est servi, ses liens exacts ne sont jamais
-- publiés.
SELECT x.code_source AS type, x.provenance, x.nb_obs, x.nb_obs_liees, x.nb_obs_sans_lien, x.nb_obs_manquantes,
       x.nb_liens, x.nb_zones,
       round(x.nb_liens::numeric / NULLIF(x.nb_obs_liees, 0), 3) AS liens_par_obs,
       x.max_liens_par_obs, x.obs_a_plus_de_25_zones,
       r.duree_s
  FROM zonage_couverture_passe x
  JOIN zonage.rattachement r ON r.code_source = x.code_source;
