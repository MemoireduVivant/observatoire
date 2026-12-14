-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- Rafraîchissement de toutes les vues matérialisées web.*, PAR BASCULE
-- (story backlog-sensibilite-4, arbitrage A1 ; doc : docs/diffusion/couche.md, runbook 12).
--
-- Ce fichier est le SEUL point d'entrée du rafraîchissement. Il ne rafraîchit plus rien en place :
--   1. il vérifie que la couche de diffusion existe, et ouvre une ligne de journal
--      (`web.journal_bascule_vms`, lue par /api/health, jamais comptée dans son score) ;
--   2. il construit chaque VM en `<vm>_new` depuis son script de création (bloc GÉNÉRÉ entre les
--      deux lignes-marqueurs « bascule:debut » et « bascule:fin »), chaque `_new` lisant
--      les `_new` de ses sources, et toutes lisant la couche de diffusion, jamais gn_synthese ;
--   3. il SONDE les `_new` (G7 du cadrage) : un contrôle en échec refuse la bascule, et les VMs
--      servies restent servies, intactes ;
--   4. il bascule TOUTES les VMs en UNE transaction de `RENAME`, puis supprime les anciennes.
-- Un arrêt au milieu ne laisse jamais des générations mêlées : soit tout est basculé, soit rien.
--
-- ⚠️ La couche se construit AVANT, et à part : `scripts/sensibilite/construire_couche.sql`
-- (runbook 12). Ce fichier refuse une couche absente ou vide, et ne la reconstruit jamais.
--
-- Lancement, DÉTACHÉ sur le serveur (le tube SSH coupe après ~25 min, et la bascule complète dure
-- plus que l'ancien refresh : elle double l'espace des VMs le temps de la construction) :
--   nohup psql -X -v ON_ERROR_STOP=1 -d <base> -f scripts/refresh_all_web_mv.sql \
--     > refresh.log 2>&1; echo "exit=$?" >> refresh.log
-- ou par l'entrée standard (runbook 11) : ce fichier n'utilise aucun `\ir`.
--
-- Option opérateur (cadrage §9.5, point 3) : `-v accepter_defaut_sources=<id_source,…>` accepte
-- la non-diffusion des observations en `defaut` des sources nommées. Sens prudent : elles ne sont
-- pas diffusées. Tracé au journal. Sans elle, une seule observation en `defaut` refuse la bascule.
-- ============================================================
\set ON_ERROR_STOP on

-- ⛔ `statement_timeout = 0` — NON DÉCORATIF, ET SON ABSENCE EST SILENCIEUSE.
-- Mesuré le 2026-09-21 : une base réelle impose un `statement_timeout` hérité de **1 min**,
-- et PLUSIEURS des constructions ci-dessous le dépassent largement (`observatoire_espece_temporel`
-- ~140 s, `observatoire_taxon_temporel_distinct` ~210 s, `home_global_stats` ~180 s).
-- Sans cette ligne, la première meurt sur `canceling statement due to statement timeout`, et
-- `ON_ERROR_STOP on` arrête tout le reste : l'observatoire continue de servir les données de la
-- veille, sans qu'aucune page ne casse. Portée SESSION : ne change aucune politique serveur.
SET statement_timeout = 0;

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse
-- le seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé (`jit=off`
-- posé à la connexion), LES SCRIPTS NE LE SONT PAS.
SET jit = off;

-- ⛔ VERROU CONSULTATIF DES DONNÉES (story backlog-concordance-0-harnais, D-C0-6).
-- Source unique de la clé : `CLE_VERROU_DONNEES`, scripts/concordance/verrou.ts. Ce littéral en
-- est une COPIE, tenue égale à la source par scripts/concordance/__tests__/verrou.test.ts.
-- ⚠️ Pas de `\ir` vers un fichier commun : sur les instances, ce script est passé par l'entrée
-- standard (runbook 11), et un `\ir` s'y résoudrait par rapport au répertoire courant.
-- On l'ATTEND : la sonde de concordance, qui la prend en `try`, se déclare alors
-- INDÉTERMINÉE au lieu de mesurer un état transitoire. Et la couche de diffusion ne peut pas se
-- reconstruire pendant la bascule : `sensi.construire_couche` prend le même verrou (A5).
-- ⚠️ Un refresh n'est pas terminé tant que `npm run concordance` n'est pas vert (runbook 02).
-- Verrou de SESSION, tenu du début à la fin du script.
SELECT pg_advisory_lock(7202609290);

-- Option opérateur `-v accepter_defaut_sources=…` (voir l'en-tête), lue par la sonde.
\if :{?accepter_defaut_sources}
SELECT set_config('bascule.accepter_defaut_sources', :'accepter_defaut_sources', false);
\endif

-- ── 1. La couche de diffusion existe ────────────────────────────────────────────────────────
DO $couche$
BEGIN
  IF to_regclass('diffusion.obs_diffusion') IS NULL
     OR to_regclass('diffusion.obs_zone_publique') IS NULL
     OR to_regclass('diffusion.resume_couche') IS NULL THEN
    RAISE EXCEPTION 'Couche de diffusion absente : déclarer les sources (docs/gestionnaire/ce-qui-releve-de-vous.md), jouer scripts/sensibilite/couche_diffusion.sql, son adaptateur (adaptateur_web.sql ou adaptateur_mdv.sql) puis scripts/sensibilite/construire_couche.sql (docs/installation.md, étapes 13 et 14). Les VMs servies restent en place.';
  END IF;
  -- Story backlog-sensibilite-7 : les VMs zonales lisent `unite_contenue`. Une couche construite
  -- avant porte une vue sans la colonne ; la nommer ici plutôt que de laisser tomber la construction
  -- de la première `_new` sur un « column does not exist » anonyme.
  IF NOT EXISTS (SELECT 1 FROM pg_attribute
                  WHERE attrelid = 'diffusion.obs_zone_publique'::regclass AND attname = 'unite_contenue'
                    AND attnum > 0 AND NOT attisdropped) THEN
    RAISE EXCEPTION 'Couche de diffusion trop ancienne (colonne unite_contenue absente de diffusion.obs_zone_publique) : rejouer scripts/sensibilite/couche_diffusion.sql, son adaptateur (adaptateur_web.sql ou adaptateur_mdv.sql) puis scripts/sensibilite/construire_couche.sql (docs/installation.md, étapes 13 et 14). Les VMs servies restent en place.';
  END IF;
  -- Story backlog-territoires-4 : la VM générique et ses satellites lisent le zonage publié. Une
  -- couche construite avant la story backlog-territoires-1 ne le porte pas : la nommer ici, avant
  -- toute construction, plutôt que de laisser tomber la première `_new` sur un « relation does not
  -- exist » au milieu du passage.
  IF to_regclass('diffusion.zonage_type') IS NULL
     OR to_regclass('diffusion.zonage_zone') IS NULL
     OR to_regclass('diffusion.zonage_couverture') IS NULL THEN
    RAISE EXCEPTION 'Zonage publié absent (%) : couche construite par une version antérieure au zonage. Jouer scripts/zonage/zonage.sql après la couche et son adaptateur, puis reconstruire la couche avec scripts/sensibilite/construire_couche.sql (docs/installation.md, étapes 13 et 14). Les VMs servies restent en place.',
      concat_ws(', ',
        CASE WHEN to_regclass('diffusion.zonage_type') IS NULL THEN 'diffusion.zonage_type' END,
        CASE WHEN to_regclass('diffusion.zonage_zone') IS NULL THEN 'diffusion.zonage_zone' END,
        CASE WHEN to_regclass('diffusion.zonage_couverture') IS NULL THEN 'diffusion.zonage_couverture' END);
  END IF;
END
$couche$;

-- ── 2. Le journal des bascules ──────────────────────────────────────────────────────────────
-- Une ligne par passage. `verdict` NULL et `fin` NULL : passage en cours, ou interrompu avant la
-- sonde (construction d'une `_new` en échec : lire le log). Lu par /api/health (champ informatif
-- `bascule_vms`, jamais dans le score, INV-005) ; droits du compte application :
-- scripts/roles/matrice_privileges.json. Ne contient aucune observation.
CREATE TABLE IF NOT EXISTS web.journal_bascule_vms (
  id bigserial PRIMARY KEY,
  generation text NULL,
  debut timestamptz NOT NULL,
  fin timestamptz NULL,
  verdict text NULL CHECK (verdict IN ('ok', 'refusee', 'inconclusive')),
  controles jsonb NOT NULL DEFAULT '{}'::jsonb
);
COMMENT ON TABLE web.journal_bascule_vms IS
  'Une ligne par passage de scripts/refresh_all_web_mv.sql : génération de la couche lue, début, '
  'fin, verdict de la sonde de bascule et contrôles (story backlog-sensibilite-4).';

-- ── 3. Ouverture du passage ─────────────────────────────────────────────────────────────────
CREATE TEMP TABLE bascule_passage (id bigint NOT NULL);

-- Arrête le script si la ligne du passage porte le verdict `refusee`. Toujours appelée dans une
-- instruction À PART : chaque instruction est validée seule (psql), le verdict écrit au journal
-- survit donc à l'erreur qui suit.
CREATE FUNCTION pg_temp.arreter_si_refusee() RETURNS void LANGUAGE plpgsql AS $arret$
DECLARE
  v_verdict text;
  v_echecs text;
BEGIN
  SELECT j.verdict,
         (SELECT string_agg(e.key || coalesce(' : ' || (e.value->>'detail'), ''), ' ; ' ORDER BY e.key)
            FROM jsonb_each(j.controles) e WHERE e.value->>'etat' = 'echec')
    INTO v_verdict, v_echecs
    FROM web.journal_bascule_vms j
   WHERE j.id = (SELECT id FROM pg_temp.bascule_passage);
  IF v_verdict = 'refusee' THEN
    RAISE EXCEPTION 'Bascule refusée, les VMs servies restent en place. Contrôle(s) en échec : %', v_echecs;
  END IF;
END
$arret$;

-- La génération de la couche, lue au début : une seule valeur, sinon refus (A5). Elle est relue
-- juste avant le renommage.
DO $ouverture$
DECLARE
  v_id bigint;
  v_gens text[];
BEGIN
  SELECT array_agg(DISTINCT generation ORDER BY generation) INTO v_gens FROM diffusion.obs_diffusion;
  INSERT INTO web.journal_bascule_vms (generation, debut, controles)
  VALUES (
    CASE WHEN cardinality(v_gens) = 1 THEN v_gens[1] END,
    clock_timestamp(),
    jsonb_build_object('generation_au_debut', jsonb_build_object(
      'etat', CASE WHEN coalesce(cardinality(v_gens), 0) = 1 THEN 'ok' ELSE 'echec' END,
      'generations', to_jsonb(coalesce(v_gens, '{}'::text[])),
      'detail', CASE WHEN v_gens IS NULL THEN 'couche vide : aucune observation diffusée (déclarations des sources ?)'
                     WHEN cardinality(v_gens) > 1 THEN 'plusieurs générations dans obs_diffusion' END)))
  RETURNING id INTO v_id;
  INSERT INTO pg_temp.bascule_passage (id) VALUES (v_id);
  IF coalesce(cardinality(v_gens), 0) <> 1 THEN
    UPDATE web.journal_bascule_vms SET verdict = 'refusee', fin = clock_timestamp() WHERE id = v_id;
  END IF;
END
$ouverture$;
SELECT pg_temp.arreter_si_refusee();

-- ── 4. Construction des `_new` ──────────────────────────────────────────────────────────────
-- bascule:debut
-- ⛔ BLOC GÉNÉRÉ : ne pas éditer à la main. Source : les scripts de création cités en tête de
-- chaque section ; générateur : `npx tsx scripts/vms/bascule.ts --ecrire` ; garde :
-- src/lib/__tests__/basculeVmsCablage.test.ts. Commentaires retirés : ils vivent dans les scripts.

-- Les VMs basculées, dans l'ordre de leurs dépendances (`ENSEMBLE_BASCULE`). Lue par la sonde,
-- le renommage, la suppression des anciennes et le contrôle des droits.
CREATE TEMP TABLE bascule_vms (ordre integer PRIMARY KEY, vm text NOT NULL UNIQUE);
INSERT INTO pg_temp.bascule_vms (ordre, vm) VALUES
  (1, 'taxref_species_map'),
  (2, 'observatoire_commune'),
  (3, 'observatoire_znieff'),
  (4, 'observatoire_ens'),
  (5, 'observatoire_protection'),
  (6, 'observatoire_epci'),
  (7, 'observatoire_mailles'),
  (8, 'observatoire_zonage'),
  (9, 'geom_simplified'),
  (10, 'contours_paliers'),
  (11, 'home_global_stats'),
  (12, 'territoire_stats_summary'),
  (13, 'home_emprise'),
  (14, 'home_commune_stats'),
  (15, 'observatoire_espece_temporel'),
  (16, 'observatoire_taxon_temporel_distinct'),
  (17, 'observatoire_taxon_rangs'),
  (18, 'observatoire_taxon_especes'),
  (19, 'observatoire_calendrier_densite'),
  (20, 'observatoire_especes_catalogue');

-- Restes d'un passage interrompu : `_new` jamais basculées, `_old` jamais supprimées. Dépendantes
-- d'abord ; une VM servie n'est jamais touchée ici.
DO $restes$
DECLARE
  v_vm text;
BEGIN
  FOR v_vm IN SELECT vm FROM pg_temp.bascule_vms ORDER BY ordre DESC LOOP
    EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS web.%I', v_vm || '_new');
    EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS web.%I', v_vm || '_old');
  END LOOP;
END
$restes$;

-- ── taxref_species_map_new ← scripts/create_web_taxref_species_map.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.taxref_species_map_new;

CREATE MATERIALIZED VIEW web.taxref_species_map_new AS
WITH RECURSIVE anc AS (
    SELECT
        t.cd_ref  AS cd_ref,   -- clé : le taxon d'origine dont on cherche l'espèce
        t.cd_nom  AS node_cd,  -- nœud courant remonté dans l'arbre (toujours valide)
        t.cd_sup  AS cd_sup,
        t.id_rang AS id_rang,
        1         AS depth     -- garde-fou anti-boucle (cf. clause WHERE de la récursion)
    FROM   taxonomie.taxref t
    WHERE  t.cd_nom = t.cd_ref

    UNION ALL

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
SELECT
    anc.cd_ref              AS cd_ref,
    anc.node_cd             AS cd_ref_sp
FROM   anc
WHERE  anc.id_rang IN ('ES', 'AGES');

CREATE UNIQUE INDEX idx_taxref_species_map_cd_ref_new
    ON web.taxref_species_map_new (cd_ref);

COMMENT ON MATERIALIZED VIEW web.taxref_species_map_new IS
    'Repli infra-spécifique → espèce (cd_ref → cd_ref_sp) via CTE récursive sur '
    'taxonomie.taxref.cd_sup jusqu''au rang ES. Générique (aucun objet custom '
    'Picardie), story 20-1 / ADR-20-04. Reconstruite en tête de la bascule de '
    'scripts/refresh_all_web_mv.sql. Hors HEALTH_EXPECTED_VMS.';

-- ── observatoire_commune_new ← scripts/create_web_mv.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_commune_new;

CREATE MATERIALIZED VIEW web.observatoire_commune_new AS
SELECT
    a.area_code                                                            AS insee,
    a.area_name                                                            AS nom_commune,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.zone_type_code = 'COM'

    AND z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    a.area_code,
    a.area_name,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_oc_pk_new
    ON web.observatoire_commune_new (insee, an_obs, mois_obs, cd_ref);

CREATE INDEX idx_oc_insee_new
    ON web.observatoire_commune_new (insee);

CREATE INDEX idx_oc_cd_ref_new
    ON web.observatoire_commune_new (cd_ref);

CREATE INDEX idx_oc_an_obs_new
    ON web.observatoire_commune_new (an_obs);

CREATE INDEX idx_oc_mois_obs_new
    ON web.observatoire_commune_new (mois_obs);

CREATE INDEX idx_oc_group1_inpn_new
    ON web.observatoire_commune_new (group1_inpn);

CREATE INDEX idx_oc_insee_an_obs_new
    ON web.observatoire_commune_new (insee, an_obs);

CREATE INDEX idx_oc_insee_mois_obs_new
    ON web.observatoire_commune_new (insee, mois_obs);

CREATE INDEX idx_oc_phylum_new  ON web.observatoire_commune_new (phylum);
CREATE INDEX idx_oc_classe_new  ON web.observatoire_commune_new (classe);
CREATE INDEX idx_oc_ordre_new   ON web.observatoire_commune_new (ordre);
CREATE INDEX idx_oc_famille_new ON web.observatoire_commune_new (famille);

COMMENT ON MATERIALIZED VIEW web.observatoire_commune_new IS
    'Agrégation des observations par commune / année / mois / taxon (cd_ref). '
    'Taxonomie dénormalisée. '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_commune_new;

-- ── observatoire_znieff_new ← scripts/create_web_mv_znieff.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_znieff_new;

CREATE MATERIALIZED VIEW web.observatoire_znieff_new AS
SELECT
    a.area_code                                                            AS code_zone,
    a.area_name                                                            AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.zone_type_code = 'ZNIEFF1'

    AND z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    a.area_code,
    a.area_name,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_oz_pk_new
    ON web.observatoire_znieff_new (code_zone, an_obs, mois_obs, cd_ref);

CREATE INDEX idx_oz_code_zone_new
    ON web.observatoire_znieff_new (code_zone);

CREATE INDEX idx_oz_cd_ref_new
    ON web.observatoire_znieff_new (cd_ref);

CREATE INDEX idx_oz_an_obs_new
    ON web.observatoire_znieff_new (an_obs);

CREATE INDEX idx_oz_mois_obs_new
    ON web.observatoire_znieff_new (mois_obs);

CREATE INDEX idx_oz_group1_inpn_new
    ON web.observatoire_znieff_new (group1_inpn);

CREATE INDEX idx_oz_phylum_new  ON web.observatoire_znieff_new (phylum);
CREATE INDEX idx_oz_classe_new  ON web.observatoire_znieff_new (classe);
CREATE INDEX idx_oz_ordre_new   ON web.observatoire_znieff_new (ordre);
CREATE INDEX idx_oz_famille_new ON web.observatoire_znieff_new (famille);

COMMENT ON MATERIALIZED VIEW web.observatoire_znieff_new IS
    'Agrégation des observations par ZNIEFF Type I / année / mois / taxon (cd_ref). '
    'Taxonomie dénormalisée. '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_znieff_new;

-- ── observatoire_ens_new ← scripts/create_web_mv_ens.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_ens_new;

CREATE MATERIALIZED VIEW web.observatoire_ens_new AS
SELECT
    a.area_code                                                            AS code_zone,
    a.area_name                                                            AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.zone_type_code = 'ENS'

    AND z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    a.area_code,
    a.area_name,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_oe_pk_new
    ON web.observatoire_ens_new (code_zone, an_obs, mois_obs, cd_ref);

CREATE INDEX idx_oe_code_zone_new
    ON web.observatoire_ens_new (code_zone);

CREATE INDEX idx_oe_cd_ref_new
    ON web.observatoire_ens_new (cd_ref);

CREATE INDEX idx_oe_an_obs_new
    ON web.observatoire_ens_new (an_obs);

CREATE INDEX idx_oe_mois_obs_new
    ON web.observatoire_ens_new (mois_obs);

CREATE INDEX idx_oe_group1_inpn_new
    ON web.observatoire_ens_new (group1_inpn);

CREATE INDEX idx_oe_phylum_new  ON web.observatoire_ens_new (phylum);
CREATE INDEX idx_oe_classe_new  ON web.observatoire_ens_new (classe);
CREATE INDEX idx_oe_ordre_new   ON web.observatoire_ens_new (ordre);
CREATE INDEX idx_oe_famille_new ON web.observatoire_ens_new (famille);

COMMENT ON MATERIALIZED VIEW web.observatoire_ens_new IS
    'Agrégation des observations par ENS (Espaces naturels sensibles) / année / mois / taxon (cd_ref). '
    'Taxonomie dénormalisée. '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_ens_new;

-- ── observatoire_protection_new ← scripts/create_web_mv_protection.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_protection_new;

CREATE MATERIALIZED VIEW web.observatoire_protection_new AS
SELECT
    a.area_code                                                            AS code_zone,
    a.area_name                                                            AS nom_zone,
    z.zone_type_code                                                       AS type_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.zone_type_code IN ('PNR', 'RNN')

    AND z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    a.area_code,
    a.area_name,
    z.zone_type_code,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_op_pk_new
    ON web.observatoire_protection_new (code_zone, type_zone, an_obs, mois_obs, cd_ref);

CREATE INDEX idx_op_type_zone_new ON web.observatoire_protection_new (type_zone);
CREATE INDEX idx_op_code_zone_new ON web.observatoire_protection_new (code_zone);
CREATE INDEX idx_op_cd_ref_new    ON web.observatoire_protection_new (cd_ref);
CREATE INDEX idx_op_an_obs_new    ON web.observatoire_protection_new (an_obs);
CREATE INDEX idx_op_mois_obs_new  ON web.observatoire_protection_new (mois_obs);
CREATE INDEX idx_op_group1_new    ON web.observatoire_protection_new (group1_inpn);

CREATE INDEX idx_op_phylum_new  ON web.observatoire_protection_new (phylum);
CREATE INDEX idx_op_classe_new  ON web.observatoire_protection_new (classe);
CREATE INDEX idx_op_ordre_new   ON web.observatoire_protection_new (ordre);
CREATE INDEX idx_op_famille_new ON web.observatoire_protection_new (famille);

COMMENT ON MATERIALIZED VIEW web.observatoire_protection_new IS
    'Agrégation des observations par zone protégée (PNR, RNN) / type / année / mois / taxon (cd_ref). '
    'Colonne type_zone discrimine PNR vs RNN. '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_protection_new;

-- ── observatoire_epci_new ← scripts/create_web_mv_epci.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_epci_new;

CREATE MATERIALIZED VIEW web.observatoire_epci_new AS
SELECT
    a.area_code                                                            AS code_zone,
    a.area_name                                                            AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.zone_type_code = 'EPCI'

    AND z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    a.area_code,
    a.area_name,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_epci_pk_new
    ON web.observatoire_epci_new (code_zone, an_obs, mois_obs, cd_ref);

CREATE INDEX idx_epci_code_zone_new
    ON web.observatoire_epci_new (code_zone);

CREATE INDEX idx_epci_cd_ref_new
    ON web.observatoire_epci_new (cd_ref);

CREATE INDEX idx_epci_an_obs_new
    ON web.observatoire_epci_new (an_obs);

CREATE INDEX idx_epci_mois_obs_new
    ON web.observatoire_epci_new (mois_obs);

CREATE INDEX idx_epci_group1_inpn_new
    ON web.observatoire_epci_new (group1_inpn);

CREATE INDEX idx_epci_phylum_new  ON web.observatoire_epci_new (phylum);
CREATE INDEX idx_epci_classe_new  ON web.observatoire_epci_new (classe);
CREATE INDEX idx_epci_ordre_new   ON web.observatoire_epci_new (ordre);
CREATE INDEX idx_epci_famille_new ON web.observatoire_epci_new (famille);

COMMENT ON MATERIALIZED VIEW web.observatoire_epci_new IS
    'Agrégation des observations par intercommunalité (EPCI) / année / mois / taxon (cd_ref). '
    'Taxonomie dénormalisée. '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_epci_new;

-- ── observatoire_mailles_new ← scripts/create_web_mv_mailles.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_mailles_new;

CREATE MATERIALIZED VIEW web.observatoire_mailles_new AS
SELECT
    a.area_code                                                            AS code_zone,
    a.area_code                                                            AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.zone_type_code = 'M10'

    AND z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    a.area_code,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_mailles_pk_new
    ON web.observatoire_mailles_new (code_zone, an_obs, mois_obs, cd_ref);

CREATE INDEX idx_mailles_code_zone_new ON web.observatoire_mailles_new (code_zone);
CREATE INDEX idx_mailles_cd_ref_new    ON web.observatoire_mailles_new (cd_ref);
CREATE INDEX idx_mailles_an_obs_new    ON web.observatoire_mailles_new (an_obs);

CREATE INDEX idx_mailles_phylum_new ON web.observatoire_mailles_new (phylum);
CREATE INDEX idx_mailles_classe_new ON web.observatoire_mailles_new (classe);
CREATE INDEX idx_mailles_ordre_new  ON web.observatoire_mailles_new (ordre);
CREATE INDEX idx_mailles_famille_zone_obs_new ON web.observatoire_mailles_new (famille, code_zone, nb_obs);

COMMENT ON MATERIALIZED VIEW web.observatoire_mailles_new IS
    'Agrégation des observations par maille 10×10 km (M10) / année / mois / taxon (cd_ref). '
    'nom_zone = area_code (le code est le nom pour les mailles). '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_mailles_new;

-- ── observatoire_zonage_new ← scripts/create_web_mv_zonage.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET statement_timeout = 0;

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_zonage_new;

CREATE MATERIALIZED VIEW web.observatoire_zonage_new AS
WITH types_construits AS (
    SELECT t.id_type, t.code_source
      FROM diffusion.zonage_couverture c
      JOIN diffusion.zonage_type t
          ON  t.code_source = c.code_source
     WHERE t.famille <> 'instance'
       AND t.id_type NOT IN (
           'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'
       )
)
SELECT
    tc.id_type                                                             AS type_zone,
    zz.code                                                                AS code_zone,
    zz.libelle                                                             AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    tref.cd_nom                                                            AS cd_ref,

    m.cd_ref_sp                                                            AS cd_ref_sp,

    tref.lb_nom                                                            AS nom_valide,
    COALESCE(tref.nom_complet, tref.lb_nom)                                AS nom_complet,
    COALESCE(tref.nom_vern,    '')                                         AS nom_vern,
    COALESCE(tref.group1_inpn, '')                                         AS group1_inpn,
    COALESCE(tref.group2_inpn, '')                                         AS group2_inpn,
    COALESCE(tref.ordre,       '')                                         AS ordre,
    COALESCE(tref.famille,     '')                                         AS famille,
    COALESCE(tref.classe,      '')                                         AS classe,
    COALESCE(tref.phylum,      '')                                         AS phylum,
    COALESCE(tref.regne,       '')                                         AS regne,

    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

FROM diffusion.obs_zone_publique z

JOIN types_construits tc
    ON  tc.code_source = z.zone_type_code

JOIN diffusion.zonage_zone zz
    ON  zz.id_zone = z.zone_id_area

JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

LEFT JOIN web.taxref_species_map_new m
    ON  m.cd_ref = tref.cd_nom

WHERE
    z.sensi_grain <> 'departement'

    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

GROUP BY
    tc.id_type,
    zz.code,
    zz.libelle,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    m.cd_ref_sp

WITH DATA;

CREATE UNIQUE INDEX idx_ozg_pk_new
    ON web.observatoire_zonage_new (type_zone, code_zone, an_obs, mois_obs, cd_ref);
CREATE INDEX idx_ozg_type_cd_ref_new ON web.observatoire_zonage_new (type_zone, cd_ref);
CREATE INDEX idx_ozg_type_group1_new ON web.observatoire_zonage_new (type_zone, group1_inpn);

COMMENT ON MATERIALIZED VIEW web.observatoire_zonage_new IS
    'VM générique des types de territoire nouveaux (story backlog-territoires-4) : une ligne par '
    'type (id_type) / zone / année / mois / taxon (cd_ref), pour les types du profil publiés hors '
    'des 7 historiques. Lit la couche de diffusion et le zonage publié. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

ANALYZE web.observatoire_zonage_new;

-- ── geom_simplified_new ← scripts/create_web_mv_geom_simplified.sql
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.geom_simplified_new;

CREATE MATERIALIZED VIEW web.geom_simplified_new AS
SELECT
    bat.type_code                                                         AS area_type_code,
    a.area_code                                                           AS area_code,
    a.area_name                                                           AS area_name,
    ST_AsGeoJSON(
        ST_SimplifyPreserveTopology(ST_Transform(a.geom, 4326), 0.002)
    )::json                                                               AS geometry_json
FROM ref_geo.l_areas a
JOIN ref_geo.bib_areas_types bat ON a.id_type = bat.id_type
WHERE bat.type_code IN ('COM', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'EPCI', 'M10')
  AND CASE bat.type_code
        WHEN 'COM'     THEN EXISTS (SELECT 1 FROM web.observatoire_commune_new v WHERE v.insee = a.area_code)
        WHEN 'ZNIEFF1' THEN EXISTS (SELECT 1 FROM web.observatoire_znieff_new v WHERE v.code_zone = a.area_code)
        WHEN 'ENS'     THEN EXISTS (SELECT 1 FROM web.observatoire_ens_new v WHERE v.code_zone = a.area_code)
        WHEN 'EPCI'    THEN EXISTS (SELECT 1 FROM web.observatoire_epci_new v WHERE v.code_zone = a.area_code)
        WHEN 'M10'     THEN EXISTS (SELECT 1 FROM web.observatoire_mailles_new v WHERE v.code_zone = a.area_code)
        ELSE                EXISTS (SELECT 1 FROM web.observatoire_protection_new v
                                     WHERE v.code_zone = a.area_code AND v.type_zone = bat.type_code)
      END

UNION ALL

SELECT
    zz.code_source                                                        AS area_type_code,
    zz.code                                                               AS area_code,
    zz.libelle                                                            AS area_name,
    ST_AsGeoJSON(
        ST_SimplifyPreserveTopology(ST_Transform(zz.geom, 4326), 0.002)
    )::json                                                               AS geometry_json
FROM diffusion.zonage_zone zz
JOIN diffusion.zonage_type t ON t.code_source = zz.code_source
WHERE EXISTS (SELECT 1 FROM web.observatoire_zonage_new v
               WHERE v.type_zone = t.id_type AND v.code_zone = zz.code)

ORDER BY area_type_code, area_name;

CREATE UNIQUE INDEX idx_geom_simplified_type_code_new
    ON web.geom_simplified_new (area_type_code, area_code);

-- ── contours_paliers_new ← scripts/create_web_mv_contours_paliers.sql
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.contours_paliers_new;

CREATE MATERIALIZED VIEW web.contours_paliers_new AS
WITH
paliers AS (
  SELECT z::smallint AS palier, 0.3 * 78271.517 / 2 ^ z AS tolerance
    FROM generate_series(3, 12) AS z
),
servis AS (
  SELECT type_code FROM (VALUES
    ('COM', EXISTS (SELECT 1 FROM web.observatoire_commune_new)),
    ('ZNIEFF1', EXISTS (SELECT 1 FROM web.observatoire_znieff_new)),
    ('ENS', EXISTS (SELECT 1 FROM web.observatoire_ens_new)),
    ('PNR', EXISTS (SELECT 1 FROM web.observatoire_protection_new WHERE type_zone = 'PNR')),
    ('RNN', EXISTS (SELECT 1 FROM web.observatoire_protection_new WHERE type_zone = 'RNN')),
    ('EPCI', EXISTS (SELECT 1 FROM web.observatoire_epci_new)),
    ('M10', EXISTS (SELECT 1 FROM web.observatoire_mailles_new))
  ) AS h (type_code, servi)
   WHERE servi
),
source AS (
  SELECT b.type_code AS area_type_code, a.area_code, ST_Transform(a.geom, 3857) AS geom
    FROM ref_geo.l_areas a
    JOIN ref_geo.bib_areas_types b ON b.id_type = a.id_type
   WHERE b.type_code IN (SELECT type_code FROM servis)
  UNION ALL
  SELECT zz.code_source, zz.code, ST_Transform(zz.geom, 3857)
    FROM diffusion.zonage_zone zz
    JOIN diffusion.zonage_type t ON t.code_source = zz.code_source
   WHERE EXISTS (SELECT 1 FROM web.observatoire_zonage_new v WHERE v.type_zone = t.id_type)
),
rangees AS (
  SELECT area_type_code, area_code, geom,
         dense_rank() OVER (PARTITION BY area_type_code ORDER BY area_code COLLATE "C")::integer AS id_tuile,
         ST_CoverageInvalidEdges(geom, 1) OVER (PARTITION BY area_type_code) IS NOT NULL AS fautive
    FROM source
),
methodes AS (
  SELECT area_type_code, avg(fautive::integer) AS part_fautive
    FROM rangees
   GROUP BY area_type_code
),
zones AS (
  SELECT r.area_type_code, r.area_code, r.id_tuile, r.geom, r.fautive,
         CASE WHEN m.part_fautive <= 0.01 THEN 'couverture' ELSE 'polygone' END AS methode
    FROM rangees r
    JOIN methodes m ON m.area_type_code = r.area_type_code
),
couverture AS (
  SELECT z.area_type_code, z.area_code, p.palier, z.id_tuile, z.methode, z.fautive,
         ST_SetSRID(ST_CoverageSimplify(z.geom, p.tolerance) OVER (
           PARTITION BY z.area_type_code, p.palier ORDER BY z.area_code COLLATE "C"
           ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING), 3857) AS geom
    FROM zones z CROSS JOIN paliers p
   WHERE z.methode = 'couverture'
),
controlee AS (
  SELECT c.*, ST_CoverageInvalidEdges(c.geom, 1) OVER (PARTITION BY c.area_type_code, c.palier) IS NOT NULL AS fautive_sortie
    FROM couverture c
)
SELECT area_type_code, area_code, palier, id_tuile, methode, geom::geometry(MultiPolygon, 3857) AS geom
  FROM (
    SELECT c.area_type_code, c.area_code, c.palier, c.id_tuile, c.methode,
           ST_Multi(CASE WHEN c.fautive_sortie AND NOT c.fautive
                         THEN coalesce(ST_Snap(c.geom, (SELECT ST_Collect(v.geom) FROM couverture v
                                                         WHERE v.area_type_code = c.area_type_code AND v.palier = c.palier
                                                           AND v.area_code <> c.area_code AND v.geom && ST_Expand(c.geom, 1)), 1),
                                       c.geom)
                         ELSE c.geom END) AS geom
      FROM controlee c
    UNION ALL
    SELECT z.area_type_code, z.area_code, p.palier, z.id_tuile, z.methode,
           CASE WHEN ST_IsValid(s.g) AND NOT ST_IsEmpty(s.g) THEN s.g
                ELSE coalesce(
                  (SELECT r.g FROM (SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(s.g, 'method=structure'), 3)) AS g) r
                    WHERE ST_IsValid(r.g) AND NOT ST_IsEmpty(r.g)),
                  ST_Multi(ST_CollectionExtract(ST_MakeValid(z.geom, 'method=structure'), 3)))
           END
      FROM zones z CROSS JOIN paliers p
      CROSS JOIN LATERAL (SELECT ST_Multi(ST_SimplifyPreserveTopology(z.geom, p.tolerance)) AS g OFFSET 0) s
     WHERE z.methode = 'polygone'
  ) AS simplifiees
 ORDER BY area_type_code, palier, area_code;

CREATE UNIQUE INDEX idx_contours_paliers_grain_new
    ON web.contours_paliers_new (area_type_code, area_code, palier);
CREATE INDEX idx_contours_paliers_geom_new
    ON web.contours_paliers_new USING gist (geom);

DO $assertion_contours$
DECLARE
  v_n bigint;
  v_det text;
  v_palier smallint;
BEGIN
  CREATE TEMP TABLE contours_source ON COMMIT DROP AS
  SELECT b.type_code AS area_type_code, a.area_code, ST_Transform(a.geom, 3857) AS geom
    FROM ref_geo.l_areas a
    JOIN ref_geo.bib_areas_types b ON b.id_type = a.id_type
   WHERE (b.type_code = 'COM' AND EXISTS (SELECT 1 FROM web.observatoire_commune_new))
      OR (b.type_code = 'ZNIEFF1' AND EXISTS (SELECT 1 FROM web.observatoire_znieff_new))
      OR (b.type_code = 'ENS' AND EXISTS (SELECT 1 FROM web.observatoire_ens_new))
      OR (b.type_code IN ('PNR', 'RNN') AND EXISTS (SELECT 1 FROM web.observatoire_protection_new v WHERE v.type_zone = b.type_code))
      OR (b.type_code = 'EPCI' AND EXISTS (SELECT 1 FROM web.observatoire_epci_new))
      OR (b.type_code = 'M10' AND EXISTS (SELECT 1 FROM web.observatoire_mailles_new))
  UNION ALL
  SELECT zz.code_source, zz.code, ST_Transform(zz.geom, 3857)
    FROM diffusion.zonage_zone zz
    JOIN diffusion.zonage_type t ON t.code_source = zz.code_source
   WHERE EXISTS (SELECT 1 FROM web.observatoire_zonage_new v WHERE v.type_zone = t.id_type);

  SELECT count(*), string_agg(x.area_type_code || ' ' || coalesce(x.palier::text, '?') || ' : ' || x.manque_completude, ', ')
    INTO v_n, v_det
    FROM (
      SELECT s.area_type_code, p.palier, count(*) - count(c.area_code) || ' zone(s) absente(s)' AS manque_completude
        FROM contours_source s
        CROSS JOIN (SELECT DISTINCT palier FROM web.contours_paliers_new) p
        LEFT JOIN web.contours_paliers_new c ON c.area_type_code = s.area_type_code AND c.area_code = s.area_code AND c.palier = p.palier
       GROUP BY s.area_type_code, p.palier
      HAVING count(c.area_code) < count(*)
      UNION ALL
      SELECT c.area_type_code, NULL, count(*) || ' ligne(s) hors des zones source'
        FROM web.contours_paliers_new c
       WHERE NOT EXISTS (SELECT 1 FROM contours_source s WHERE s.area_type_code = c.area_type_code AND s.area_code = c.area_code)
       GROUP BY c.area_type_code
      UNION ALL
      SELECT 'tous types', NULL, 'aucun palier alors que ' || count(*) || ' zone(s) source'
        FROM contours_source
      HAVING count(*) > 0 AND NOT EXISTS (SELECT 1 FROM web.contours_paliers_new)
    ) x;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, complétude : %.', v_det;
  END IF;

  SELECT count(*), string_agg(DISTINCT area_type_code || ' z' || palier, ', ')
    INTO v_n, v_det
    FROM web.contours_paliers_new
   WHERE geom IS NULL OR ST_IsEmpty(geom) OR NOT ST_IsValid(geom);
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, géométrie : % contour(s) vide(s) ou invalide(s) (%).', v_n, v_det;
  END IF;
  SELECT count(*), string_agg(area_type_code, ', ') INTO v_n, v_det
    FROM (SELECT area_type_code FROM web.contours_paliers_new GROUP BY 1 HAVING count(DISTINCT methode) > 1) x;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, géométrie : plusieurs méthodes pour un même type (%).', v_det;
  END IF;

  SELECT count(*), string_agg(area_type_code || ':' || cle, ', ') INTO v_n, v_det
    FROM (
      SELECT area_type_code, id_tuile::text AS cle FROM web.contours_paliers_new GROUP BY 1, id_tuile HAVING count(DISTINCT area_code) > 1
      UNION ALL
      SELECT area_type_code, area_code FROM web.contours_paliers_new GROUP BY 1, area_code HAVING count(DISTINCT id_tuile) > 1
    ) x;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, id_tuile : % collision(s) (%).', v_n, left(v_det, 500);
  END IF;

  CREATE TEMP TABLE contours_fautes ON COMMIT DROP AS
  SELECT area_type_code, area_code,
         ST_CoverageInvalidEdges(geom, 1) OVER (PARTITION BY area_type_code) IS NOT NULL AS fautive
    FROM contours_source;
  SELECT count(*), string_agg(x.area_type_code || ' z' || x.palier || ' : ' || x.fautives_sortie || ' fautive(s) contre ' || x.fautives_entree || ' en entrée', ', ')
    INTO v_n, v_det
    FROM (
      SELECT o.area_type_code, o.palier, count(*) FILTER (WHERE o.fautive) AS fautives_sortie,
             (SELECT count(*) FROM contours_fautes f WHERE f.area_type_code = o.area_type_code AND f.fautive) AS fautives_entree
        FROM (SELECT area_type_code, palier,
                     ST_CoverageInvalidEdges(geom, 1) OVER (PARTITION BY area_type_code, palier) IS NOT NULL AS fautive
                FROM web.contours_paliers_new WHERE methode = 'couverture') o
       GROUP BY o.area_type_code, o.palier
    ) x
   WHERE x.fautives_sortie > x.fautives_entree;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, défauts nouveaux : % (D1-5 : recoller les zones fautives à leurs voisines, ou à trancher avec le mainteneur de l''instance).', v_det;
  END IF;

  CREATE TEMP TABLE contours_echantillon ON COMMIT DROP AS
  SELECT y.area_type_code, y.area_code, y.geom, NOT (y.petite AND y.petites_du_type >= 20) AS au_sommet
    FROM (SELECT x.*, count(*) FILTER (WHERE x.petite) OVER (PARTITION BY x.area_type_code) AS petites_du_type
    FROM (SELECT s.area_type_code, s.area_code, s.geom, ST_NPoints(s.geom) <= 2000 AS petite
            FROM contours_source s
            JOIN contours_fautes f ON f.area_type_code = s.area_type_code AND f.area_code = s.area_code
           WHERE f.fautive OR abs(hashtext(s.area_type_code || s.area_code)::bigint) % 20 = 0) x) y;
  CREATE TEMP TABLE contours_ecarts ON COMMIT DROP AS
  SELECT c.area_type_code, c.palier, 'zone'::text AS mesure, count(*) AS nb_echantillon,
         percentile_cont(0.95) WITHIN GROUP (ORDER BY ST_HausdorffDistance(e.geom, c.geom)) AS p95
    FROM contours_echantillon e
    JOIN web.contours_paliers_new c ON c.area_type_code = e.area_type_code AND c.area_code = e.area_code
   WHERE NOT e.au_sommet
   GROUP BY c.area_type_code, c.palier;
  FOR v_palier IN SELECT DISTINCT palier FROM web.contours_paliers_new WHERE EXISTS (SELECT 1 FROM contours_echantillon WHERE au_sommet) LOOP
    CREATE TEMP TABLE contours_segments ON COMMIT DROP AS
    SELECT c.area_type_code, c.area_code, (ST_DumpSegments(ST_Boundary(c.geom))).geom AS g
      FROM contours_echantillon e
      JOIN web.contours_paliers_new c ON c.area_type_code = e.area_type_code AND c.area_code = e.area_code
     WHERE e.au_sommet AND c.palier = v_palier;
    CREATE INDEX contours_segments_g_new ON contours_segments USING gist (g);
    ANALYZE contours_segments;
    INSERT INTO contours_ecarts
    SELECT v.area_type_code, v_palier, 'sommet', count(*),
           percentile_cont(0.95) WITHIN GROUP (ORDER BY (
             SELECT ST_Distance(v.geom, sg.g) FROM contours_segments sg
              WHERE sg.area_type_code = v.area_type_code AND sg.area_code = v.area_code
              ORDER BY sg.g <-> v.geom LIMIT 1))
      FROM (SELECT e.area_type_code, e.area_code, (ST_DumpPoints(e.geom)).geom FROM contours_echantillon e WHERE e.au_sommet) v
     GROUP BY v.area_type_code;
    DROP TABLE contours_segments;
  END LOOP;
  SELECT count(*), string_agg(x.area_type_code || ' z' || x.palier || ' : p95 par ' || x.mesure || ' ' || round(x.p95::numeric, 1)
                              || ' > ' || round(x.cible::numeric, 1) || ' (' || x.nb_echantillon || ' ' || x.mesure || 's)', ', ')
    INTO v_n, v_det
    FROM (SELECT e.*, 0.5 * 78271.517 / 2 ^ e.palier AS cible FROM contours_ecarts e) x
   WHERE x.p95 > x.cible;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, écart au pixel : % (k trop grand, en tête du script).', v_det;
  END IF;
END
$assertion_contours$;

ANALYZE web.contours_paliers_new;

-- ── home_global_stats_new, territoire_stats_summary_new, home_emprise_new ← scripts/create_web_mv_home_aggregates.sql
SET statement_timeout = 0;

SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.home_global_stats_new;

CREATE MATERIALIZED VIEW web.home_global_stats_new AS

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

par_type AS (
SELECT 'com'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT insee)::int AS nb_zones FROM web.observatoire_commune_new
UNION ALL
SELECT 'znieff'::text  AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_znieff_new
UNION ALL
SELECT 'ens'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_ens_new
UNION ALL
SELECT 'pnr'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_protection_new WHERE type_zone = 'PNR'
UNION ALL
SELECT 'rnn'::text     AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_protection_new WHERE type_zone = 'RNN'
UNION ALL
SELECT 'epci'::text    AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_epci_new
UNION ALL
SELECT 'mailles'::text AS area_type, COALESCE(SUM(nb_obs), 0)::bigint AS total_obs, COUNT(DISTINCT cd_ref_sp)::int AS total_esp, COUNT(DISTINCT code_zone)::int AS nb_zones FROM web.observatoire_mailles_new
)

, types_construits AS (
SELECT t.id_type, t.code_source
  FROM diffusion.zonage_couverture c
  JOIN diffusion.zonage_type t ON t.code_source = c.code_source
 WHERE t.famille <> 'instance'
   AND t.id_type NOT IN (
       'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'
   )
),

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

par_type_zonage AS (
SELECT tc.id_type                          AS area_type,
       COALESCE(SUM(o.nb_obs), 0)::bigint  AS total_obs,
       COUNT(DISTINCT o.cd_ref_sp)::int    AS total_esp,
       COUNT(DISTINCT o.code_zone)::int    AS nb_zones
  FROM types_construits tc
  LEFT JOIN web.observatoire_zonage_new o ON o.type_zone = tc.id_type
 GROUP BY tc.id_type
)

SELECT
    p.area_type,

    p.total_obs,

    COALESCE(d.total_obs_distinct, p.total_obs)::bigint AS total_obs_distinct,

    p.total_esp,

    p.nb_zones

  FROM par_type p
  LEFT JOIN obs_distinctes d ON d.area_type = p.area_type

UNION ALL

SELECT g.area_type,
       g.total_obs,
       COALESCE(dz.total_obs_distinct, 0)::bigint AS total_obs_distinct,
       g.total_esp,
       g.nb_zones
  FROM par_type_zonage g
  LEFT JOIN obs_distinctes_zonage dz ON dz.area_type = g.area_type;

CREATE UNIQUE INDEX idx_home_global_stats_type_new
    ON web.home_global_stats_new (area_type);

DROP MATERIALIZED VIEW IF EXISTS web.territoire_stats_summary_new;

CREATE MATERIALIZED VIEW web.territoire_stats_summary_new AS
SELECT 'com'::text    AS area_type, insee     AS code, MAX(nom_commune) AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_commune_new    GROUP BY insee
UNION ALL
SELECT 'znieff'::text AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_znieff_new     GROUP BY code_zone
UNION ALL
SELECT 'ens'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_ens_new        GROUP BY code_zone
UNION ALL
SELECT 'pnr'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_protection_new WHERE type_zone = 'PNR' GROUP BY code_zone
UNION ALL
SELECT 'rnn'::text    AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_protection_new WHERE type_zone = 'RNN' GROUP BY code_zone
UNION ALL
SELECT 'epci'::text   AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_epci_new        GROUP BY code_zone
UNION ALL
SELECT 'mailles'::text AS area_type, code_zone AS code, MAX(nom_zone)  AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_mailles_new     GROUP BY code_zone
UNION ALL
SELECT type_zone      AS area_type, code_zone AS code, MAX(nom_zone)    AS nom, COALESCE(SUM(nb_obs), 0)::int AS nb_obs, COUNT(DISTINCT cd_ref_sp)::int AS nb_esp FROM web.observatoire_zonage_new     GROUP BY type_zone, code_zone;

CREATE UNIQUE INDEX idx_territoire_stats_summary_type_code_new
    ON web.territoire_stats_summary_new (area_type, code);

DROP MATERIALIZED VIEW IF EXISTS web.home_emprise_new;

CREATE MATERIALIZED VIEW web.home_emprise_new AS
SELECT z.zone_type_code::text                AS code_source,
       COUNT(DISTINCT z.id_synthese)::bigint AS total_obs_distinct,
       COUNT(DISTINCT m.cd_ref_sp)::int AS total_esp
  FROM diffusion.obs_zone_publique z
  JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom
  JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
  LEFT JOIN web.taxref_species_map_new m ON m.cd_ref = tref.cd_nom
 WHERE z.zone_type_code = 'EMPRISE'
   AND z.sensi_grain <> 'departement'
   AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
   AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
   AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))
 GROUP BY z.zone_type_code;

CREATE UNIQUE INDEX idx_home_emprise_code_new
    ON web.home_emprise_new (code_source);

-- ── home_commune_stats_new ← scripts/create_web_mv_home_commune_stats.sql
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.home_commune_stats_new;

CREATE MATERIALIZED VIEW web.home_commune_stats_new AS
SELECT
  insee,
  MAX(nom_commune)                AS nom_commune,
  COALESCE(SUM(nb_obs), 0)::bigint AS nb_obs,
  COUNT(DISTINCT cd_ref_sp)::int   AS nb_especes
FROM web.observatoire_commune_new
GROUP BY insee;

CREATE UNIQUE INDEX idx_home_commune_stats_insee_new
    ON web.home_commune_stats_new (insee);

-- ── observatoire_espece_temporel_new ← scripts/create_web_mv_espece_temporel.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET statement_timeout = 0;

SET jit = off;

SET enable_nestloop = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_espece_temporel_new;

CREATE MATERIALIZED VIEW web.observatoire_espece_temporel_new AS
SELECT
    tref.cd_nom                                        AS cd_ref,
    EXTRACT(YEAR  FROM d.date_min)::smallint           AS an_obs,
    EXTRACT(MONTH FROM d.date_min)::smallint           AS mois_obs,

    COUNT(DISTINCT d.id_synthese)::integer             AS nb_obs_distinct

FROM diffusion.obs_zone_publique d

JOIN taxonomie.taxref t
    ON  t.cd_nom = d.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

WHERE
    date_trunc('month', d.date_min) = date_trunc('month', d.date_max)

    AND (d.statut_observation IS NULL OR d.statut_observation <> 'No')
    AND (d.statut_validation IS NULL OR d.statut_validation NOT IN ('3', '4', '5'))

    AND d.zone_type_code = 'COM'

GROUP BY
    tref.cd_nom,
    EXTRACT(YEAR  FROM d.date_min)::smallint,
    EXTRACT(MONTH FROM d.date_min)::smallint

WITH DATA;

CREATE UNIQUE INDEX idx_oet_pk_new
    ON web.observatoire_espece_temporel_new (cd_ref, an_obs, mois_obs);

CREATE INDEX idx_oet_cd_ref_new
    ON web.observatoire_espece_temporel_new (cd_ref);

RESET enable_nestloop;

-- ── observatoire_taxon_temporel_distinct_new ← scripts/create_web_mv_taxon_temporel_distinct.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET statement_timeout = 0;

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_taxon_temporel_distinct_new;

CREATE MATERIALIZED VIEW web.observatoire_taxon_temporel_distinct_new AS
WITH obs AS (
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
        AND (d.statut_observation IS NULL OR d.statut_observation <> 'No')
        AND (d.statut_validation IS NULL OR d.statut_validation NOT IN ('3', '4', '5'))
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

CREATE UNIQUE INDEX idx_ottd_pk_new
    ON web.observatoire_taxon_temporel_distinct_new (rang, nom_taxon, an_obs, mois_obs);

-- ── observatoire_taxon_rangs_new ← scripts/create_web_mv_taxon_rangs.sql
SET statement_timeout = 0;
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_taxon_rangs_new;

CREATE MATERIALIZED VIEW web.observatoire_taxon_rangs_new AS
WITH cle_taxon AS (
  SELECT cd_ref,
         MAX(regne)   AS regne,
         MAX(phylum)  AS phylum,
         MAX(classe)  AS classe,
         MAX(ordre)   AS ordre,
         MAX(famille) AS famille
    FROM web.observatoire_commune_new
   GROUP BY cd_ref
),
lignes AS (
  SELECT k.regne, k.phylum, k.classe, k.ordre, k.famille,
         c.cd_ref_sp, c.insee, c.an_obs, c.nb_obs
    FROM web.observatoire_commune_new c
    JOIN cle_taxon k ON k.cd_ref = c.cd_ref
),
obs_cd_ref AS (
  SELECT cd_ref, SUM(nb_obs_distinct)::bigint AS nb_obs_distinct
    FROM web.observatoire_espece_temporel_new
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

CREATE UNIQUE INDEX idx_observatoire_taxon_rangs_rang_nom_new
    ON web.observatoire_taxon_rangs_new (rang, nom_taxon);

DO $assertion$
DECLARE
  n_null    bigint;
  n_orphelins bigint;
BEGIN
  SELECT count(*) INTO n_null FROM web.observatoire_taxon_rangs_new WHERE nb_obs_distinct IS NULL;
  SELECT count(*) INTO n_orphelins FROM (SELECT DISTINCT cd_ref FROM web.observatoire_commune_new) c
   WHERE NOT EXISTS (SELECT 1 FROM web.observatoire_espece_temporel_new o WHERE o.cd_ref = c.cd_ref);
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_rangs.nb_obs_distinct : % ligne(s) NULL (D11). Vérifier la CTE de clé et observatoire_espece_temporel.', n_null;
  END IF;
  IF n_orphelins > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_rangs.nb_obs_distinct : % cd_ref de observatoire_commune absent(s) de observatoire_espece_temporel, leurs taxons seraient sous-comptés. Rafraîchir la VM temporelle AVANT.', n_orphelins;
  END IF;
END
$assertion$;

-- ── observatoire_taxon_especes_new ← scripts/create_web_mv_taxon_especes.sql
SET statement_timeout = 0;
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_taxon_especes_new;

CREATE MATERIALIZED VIEW web.observatoire_taxon_especes_new AS
WITH repr AS (
  SELECT
    d.cd_ref_sp,
    (array_agg(d.cd_ref      ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_cd_ref,
    (array_agg(d.nom_vern    ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_nom_vern,
    (array_agg(d.nom_valide  ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_nom_valide,
    (array_agg(d.group2_inpn ORDER BY (d.cd_ref = d.cd_ref_sp) DESC, d.cd_ref ASC))[1] AS repr_group2_inpn
  FROM (
    SELECT DISTINCT cd_ref, cd_ref_sp, nom_vern, nom_valide, group2_inpn
    FROM web.observatoire_commune_new
    WHERE cd_ref_sp IS NOT NULL
  ) d
  GROUP BY d.cd_ref_sp
),
base AS (
  SELECT 'regne'::text   AS rang, regne   AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide) AS nom_valide, MAX(nom_vern) AS nom_vern, MAX(group2_inpn) AS group2_inpn,
         MAX(famille) AS famille, MAX(ordre) AS ordre, MAX(classe) AS classe, MAX(phylum) AS phylum, MAX(regne) AS regne,
         SUM(nb_obs)::bigint AS nb_obs
    FROM web.observatoire_commune_new WHERE regne   IS NOT NULL GROUP BY regne,   cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'phylum'::text  AS rang, phylum  AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune_new WHERE phylum  IS NOT NULL GROUP BY phylum,  cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'classe'::text  AS rang, classe  AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune_new WHERE classe  IS NOT NULL GROUP BY classe,  cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'ordre'::text   AS rang, ordre   AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune_new WHERE ordre   IS NOT NULL GROUP BY ordre,   cd_ref, cd_ref_sp, an_obs
  UNION ALL
  SELECT 'famille'::text AS rang, famille AS nom_taxon, cd_ref, cd_ref_sp, an_obs,
         MAX(nom_valide), MAX(nom_vern), MAX(group2_inpn),
         MAX(famille), MAX(ordre), MAX(classe), MAX(phylum), MAX(regne),
         SUM(nb_obs)::bigint
    FROM web.observatoire_commune_new WHERE famille IS NOT NULL GROUP BY famille, cd_ref, cd_ref_sp, an_obs
),
obs_an AS (
  SELECT cd_ref, an_obs, SUM(nb_obs_distinct)::bigint AS nb_obs_distinct
    FROM web.observatoire_espece_temporel_new
   GROUP BY cd_ref, an_obs
)
SELECT
  b.rang,
  b.nom_taxon,
  b.cd_ref,
  b.cd_ref_sp,
  r.repr_cd_ref,
  r.repr_nom_vern,
  r.repr_nom_valide,
  r.repr_group2_inpn,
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

CREATE UNIQUE INDEX idx_observatoire_taxon_especes_pk_new
    ON web.observatoire_taxon_especes_new (rang, nom_taxon, cd_ref, an_obs);

DO $assertion$
DECLARE
  n_null bigint;
BEGIN
  SELECT count(*) INTO n_null FROM web.observatoire_taxon_especes_new WHERE nb_obs_distinct IS NULL;
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_especes.nb_obs_distinct : % ligne(s) NULL. observatoire_espece_temporel est absente de la jointure ou en retard : la rafraîchir AVANT ce script.', n_null;
  END IF;
END
$assertion$;

-- ── observatoire_calendrier_densite_new ← scripts/create_web_mv_calendrier_densite.sql
SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_calendrier_densite_new;

CREATE MATERIALIZED VIEW web.observatoire_calendrier_densite_new AS
SELECT
    tref.cd_ref::int                      AS cd_ref,
    tref.regne                            AS regne,
    tref.phylum                           AS phylum,
    tref.classe                           AS classe,
    tref.ordre                            AS ordre,
    tref.famille                          AS famille,
    to_char(d.date_min, 'YYYY-MM-DD')     AS date_iso,
    COUNT(*)::bigint                      AS nb_obs
FROM diffusion.obs_diffusion d
JOIN taxonomie.taxref t    ON t.cd_nom    = d.cd_nom
JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
WHERE d.date_min IS NOT NULL
GROUP BY 1, 2, 3, 4, 5, 6, 7
WITH DATA;

CREATE UNIQUE INDEX idx_ocd_pk_new
    ON web.observatoire_calendrier_densite_new (cd_ref, date_iso);

CREATE INDEX idx_ocd_famille_new ON web.observatoire_calendrier_densite_new (famille, date_iso);
CREATE INDEX idx_ocd_ordre_new   ON web.observatoire_calendrier_densite_new (ordre,   date_iso);
CREATE INDEX idx_ocd_classe_new  ON web.observatoire_calendrier_densite_new (classe,  date_iso);
CREATE INDEX idx_ocd_phylum_new  ON web.observatoire_calendrier_densite_new (phylum,  date_iso);
CREATE INDEX idx_ocd_regne_new   ON web.observatoire_calendrier_densite_new (regne,   date_iso);

COMMENT ON MATERIALIZED VIEW web.observatoire_calendrier_densite_new IS
    'Densité d''observations au grain (cd_ref × jour) pour le calendrier des fiches '
    'espèce/taxon (story 17-4). Agrégation BYTE-IDENTIQUE à buildJournalierSql '
    '(date_min IS NOT NULL seul, COUNT(*), double-jointure taxref). Divergence assumée '
    'vs sémantique mensuelle observatoire_* (pas de mono-mois ni exclusions). '
    'Fallback live gracieux si absente. Hors HEALTH_EXPECTED_VMS. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new).';

-- ── observatoire_especes_catalogue_new ← scripts/create_web_mv_especes_catalogue.sql
SET statement_timeout = 0;
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_especes_catalogue_new;

CREATE MATERIALIZED VIEW web.observatoire_especes_catalogue_new AS
WITH base AS (
  SELECT
      cd_ref,
      MAX(cd_ref_sp)   AS cd_ref_sp,
      MAX(nom_valide)  AS nom_valide,
      MAX(nom_complet) AS nom_complet,
      MAX(nom_vern)    AS nom_vern,
      MAX(group1_inpn) AS group1_inpn,
      MAX(group2_inpn) AS group2_inpn,
      MAX(regne)       AS regne,
      MAX(phylum)      AS phylum,
      MAX(classe)      AS classe,
      MAX(ordre)       AS ordre,
      MAX(famille)     AS famille,
      SUM(nb_obs)::int           AS nb_obs,
      COUNT(DISTINCT insee)::int AS nb_communes, -- C5 : COUNT(DISTINCT insee), PAS nb_territoires
      MIN(an_obs)::int           AS premiere_annee,
      MAX(an_obs)::int           AS derniere_annee
  FROM web.observatoire_commune_new
  GROUP BY cd_ref
),
obs_distinctes AS (
  SELECT cd_ref, SUM(nb_obs_distinct)::bigint AS nb_obs_distinct
    FROM web.observatoire_espece_temporel_new
   GROUP BY cd_ref
),
repli AS (
  SELECT b.cd_ref_sp,
         (array_agg(b.cd_ref ORDER BY (b.cd_ref = b.cd_ref_sp) DESC, b.cd_ref ASC))[1] AS repr_cd_ref,
         SUM(o.nb_obs_distinct)::bigint AS nb_obs_sp,
         MIN(b.premiere_annee)           AS premiere_annee_sp,
         MAX(b.derniere_annee)           AS derniere_annee_sp
    FROM base b
    LEFT JOIN obs_distinctes o ON o.cd_ref = b.cd_ref
   WHERE b.cd_ref_sp IS NOT NULL
   GROUP BY b.cd_ref_sp
),
communes_repli AS (
  SELECT cd_ref_sp, COUNT(DISTINCT insee)::int AS nb_communes_sp
    FROM web.observatoire_commune_new
   WHERE cd_ref_sp IS NOT NULL
   GROUP BY cd_ref_sp
)
SELECT
    b.cd_ref,
    b.cd_ref_sp,          -- [20-2b] repli sous-espèce → espèce parente (compteur /enfants)
    b.nom_valide, b.nom_complet, b.nom_vern,
    b.group1_inpn, b.group2_inpn,
    b.regne, b.phylum, b.classe, b.ordre, b.famille,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.regne,'')   AND t.cd_nom = t.cd_ref AND t.id_rang = 'KD') AS cd_ref_regne,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.phylum,'')  AND t.cd_nom = t.cd_ref AND t.id_rang = 'PH') AS cd_ref_phylum,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.classe,'')  AND t.cd_nom = t.cd_ref AND t.id_rang = 'CL') AS cd_ref_classe,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.ordre,'')   AND t.cd_nom = t.cd_ref AND t.id_rang = 'OR') AS cd_ref_ordre,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.famille,'') AND t.cd_nom = t.cd_ref AND t.id_rang = 'FM') AS cd_ref_famille,
    b.nb_obs,
    b.nb_communes,
    (SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.regroupement_type, v.cd_sig, v.code_statut, v.rq_statut, v.cd_doc
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = b.cd_ref
                AND (upper(v.cd_type_statut) LIKE 'LR%' OR v.regroupement_type ILIKE '%rouge%')) x)
      AS lr_statuts,
    (SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.label_statut
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = b.cd_ref
                AND v.cd_type_statut NOT LIKE 'LR%'
                AND (v.regroupement_type IS NULL OR v.regroupement_type NOT ILIKE '%rouge%')) x)
      AS regl_statuts,
    o.nb_obs_distinct,
    CASE WHEN b.cd_ref_sp IS NULL THEN o.nb_obs_distinct ELSE r.nb_obs_sp END             AS nb_obs_sp,
    CASE WHEN b.cd_ref_sp IS NULL THEN b.nb_communes ELSE cr.nb_communes_sp END           AS nb_communes_sp,
    (b.cd_ref_sp IS NULL OR (b.cd_ref = r.repr_cd_ref) IS TRUE)                           AS est_repr,
    b.premiere_annee,
    b.derniere_annee,
    CASE WHEN b.cd_ref_sp IS NULL THEN b.premiere_annee ELSE r.premiere_annee_sp END      AS premiere_annee_sp,
    CASE WHEN b.cd_ref_sp IS NULL THEN b.derniere_annee ELSE r.derniere_annee_sp END      AS derniere_annee_sp
FROM base b
LEFT JOIN obs_distinctes o  ON o.cd_ref     = b.cd_ref
LEFT JOIN repli r           ON r.cd_ref_sp  = b.cd_ref_sp
LEFT JOIN communes_repli cr ON cr.cd_ref_sp = b.cd_ref_sp;

CREATE UNIQUE INDEX idx_observatoire_especes_catalogue_cd_ref_new
    ON web.observatoire_especes_catalogue_new (cd_ref);

DO $assertion$
DECLARE
  n_null    bigint;
  n_nonesp  bigint;
  n_groupes bigint;
BEGIN
  SELECT count(*) FILTER (WHERE nb_obs_distinct IS NULL),
         count(*) FILTER (WHERE cd_ref_sp IS NULL AND NOT est_repr)
    INTO n_null, n_nonesp
    FROM web.observatoire_especes_catalogue_new;
  SELECT count(*) INTO n_groupes FROM (
    SELECT cd_ref_sp FROM web.observatoire_especes_catalogue_new
     WHERE cd_ref_sp IS NOT NULL
     GROUP BY cd_ref_sp
    HAVING count(*) FILTER (WHERE est_repr) <> 1) g;
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue.nb_obs_distinct : % ligne(s) NULL. observatoire_espece_temporel est absente de la jointure ou en retard : la rafraîchir AVANT ce script.', n_null;
  END IF;
  IF n_nonesp > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue.est_repr : % non-espèce(s) à false, elles disparaîtraient de la liste (T-c).', n_nonesp;
  END IF;
  IF n_groupes > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue.est_repr : % groupe(s) sans représentant unique (D2).', n_groupes;
  END IF;
END
$assertion$;

-- bascule:fin

-- ── 5. Sonde de bascule (G7, AC5) ───────────────────────────────────────────────────────────
-- Jouée sous le compte de fabrication, sur les `_new`, avant tout renommage. Chaque contrôle écrit
-- son état (`ok`, `echec`, `inconclusive`, `sans_objet`) au journal ; un seul `echec` refuse la
-- bascule, un `inconclusive` la laisse passer et se lit au journal. Détail : docs/diffusion/couche.md.
DO $sonde$
DECLARE
  v_id bigint := (SELECT id FROM pg_temp.bascule_passage);
  v_gen text;
  v_c jsonb := '{}'::jsonb;
  v_det jsonb;
  v_lignes jsonb;
  v_n bigint;
  v_m bigint;
  v_k bigint;
  v_etat text;
  v_accepte integer[];
  v_role_app text := current_database() || '_app';
  v_z record;
  v_t record;
  v_g text;
  v_obs bigint;
  v_unite integer;
  v_pub integer[];
  v_att integer[];
  v_exacte boolean;
  v_diluee boolean;
  v_d record;
BEGIN
  SELECT generation INTO v_gen FROM web.journal_bascule_vms WHERE id = v_id;

  -- Toutes les `_new` sont construites.
  SELECT coalesce(jsonb_agg(vm ORDER BY ordre), '[]'::jsonb) INTO v_det
    FROM pg_temp.bascule_vms WHERE to_regclass('web.' || vm || '_new') IS NULL;
  v_c := v_c || jsonb_build_object('construction', jsonb_build_object(
    'etat', CASE WHEN jsonb_array_length(v_det) = 0 THEN 'ok' ELSE 'echec' END,
    'absentes', v_det,
    'detail', CASE WHEN jsonb_array_length(v_det) > 0 THEN 'VM(s) _new absente(s)' END));

  -- `defaut` dans la génération (A6) : refus, sauf sources acceptées par l'opérateur.
  SELECT coalesce((r.resume->'par_origine'->>'defaut')::bigint, 0) INTO v_n
    FROM diffusion.resume_couche r WHERE r.generation = v_gen;
  IF NOT FOUND THEN
    v_c := v_c || jsonb_build_object('defaut', jsonb_build_object('etat', 'echec',
      'detail', 'résumé de la génération absent de diffusion.resume_couche'));
  ELSE
    v_accepte := coalesce(string_to_array(nullif(current_setting('bascule.accepter_defaut_sources', true), ''), ',')::integer[], '{}');
    SELECT coalesce(jsonb_object_agg(x.id_source::text, x.n), '{}'::jsonb),
           count(*) FILTER (WHERE NOT (x.id_source = ANY (v_accepte)))
      INTO v_det, v_k
      FROM (SELECT o.id_source, count(*) AS n FROM sensi.obs_sensibilite o
             WHERE o.sensi_origine = 'defaut' GROUP BY o.id_source) x;
    v_c := v_c || jsonb_build_object('defaut', jsonb_build_object(
      'etat', CASE WHEN v_n = 0 OR v_k = 0 THEN 'ok' ELSE 'echec' END,
      'observations', v_n,
      'par_source', v_det,
      'sources_acceptees', to_jsonb(v_accepte),
      'detail', CASE WHEN v_n > 0 AND v_k > 0
                     THEN v_k || ' source(s) portent des observations en defaut : corriger le calcul, ou -v accepter_defaut_sources=<id,…> (non diffusées, tracé)' END));
  END IF;

  -- Dépendances (AC1), requête sur `pg_depend` / `pg_rewrite` : aucune VM du schéma (les `_new`,
  -- et toute VM résiduelle hors de la bascule) ne lit gn_synthese, ref_nomenclatures ni sensi ;
  -- dans `diffusion`, seules obs_diffusion et obs_zone_publique, plus le zonage publié, nommé table
  -- par table (story backlog-territoires-4, AC4 : la VM générique, les contours et l'accueil lisent
  -- `zonage_type`, `zonage_zone` et `zonage_couverture` ; jamais tout le schéma, jamais `unite_zone`).
  -- Les VMs servies, remplacées par cette bascule, ne comptent pas.
  SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('vm', x.vm, 'lit', x.lit)), '[]'::jsonb) INTO v_det
    FROM (
      SELECT c.relname AS vm, rn.nspname || '.' || rc.relname AS lit, rn.nspname AS sch, rc.relname AS rel
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'web'
        JOIN pg_rewrite rw ON rw.ev_class = c.oid
        JOIN pg_depend dp ON dp.classid = 'pg_rewrite'::regclass AND dp.objid = rw.oid AND dp.refclassid = 'pg_class'::regclass
        JOIN pg_class rc ON rc.oid = dp.refobjid
        JOIN pg_namespace rn ON rn.oid = rc.relnamespace
       WHERE c.relkind = 'm' AND rc.oid <> c.oid
         AND c.relname NOT IN (SELECT vm FROM pg_temp.bascule_vms)
      UNION
      SELECT c.relname, pn.nspname || '.' || p.proname || '()', pn.nspname, p.proname
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'web'
        JOIN pg_rewrite rw ON rw.ev_class = c.oid
        JOIN pg_depend dp ON dp.classid = 'pg_rewrite'::regclass AND dp.objid = rw.oid AND dp.refclassid = 'pg_proc'::regclass
        JOIN pg_proc p ON p.oid = dp.refobjid
        JOIN pg_namespace pn ON pn.oid = p.pronamespace
       WHERE c.relkind = 'm'
         AND c.relname NOT IN (SELECT vm FROM pg_temp.bascule_vms)
    ) x
   WHERE x.sch IN ('gn_synthese', 'ref_nomenclatures', 'sensi')
      OR (x.sch = 'diffusion' AND x.rel NOT IN ('obs_diffusion', 'obs_zone_publique')
          AND x.rel NOT IN ('zonage_type', 'zonage_zone', 'zonage_couverture'));
  v_c := v_c || jsonb_build_object('dependances', jsonb_build_object(
    'etat', CASE WHEN jsonb_array_length(v_det) = 0 THEN 'ok' ELSE 'echec' END,
    'interdites', v_det,
    'detail', CASE WHEN jsonb_array_length(v_det) > 0
                   THEN 'VM(s) qui lisent la source ou la fabrication : une VM résiduelle se supprime (DROP MATERIALIZED VIEW), une VM de la bascule se corrige dans son script' END));

  -- Droits du compte application sur les `_new` (A8). Rôle absent (base à compte unique) :
  -- inconclusive. Son accès à la source est consigné, jamais bloquant avant la story 5b.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role_app) THEN
    v_c := v_c || jsonb_build_object('droits', jsonb_build_object('etat', 'inconclusive',
      'detail', 'rôle ' || v_role_app || ' absent : base à compte unique, droits non vérifiés'));
  ELSE
    SELECT coalesce(jsonb_agg(b.vm || '_new' ORDER BY b.ordre), '[]'::jsonb) INTO v_det
      FROM pg_temp.bascule_vms b
     WHERE to_regclass('web.' || b.vm || '_new') IS NOT NULL
       AND NOT has_table_privilege(v_role_app, 'web.' || b.vm || '_new', 'SELECT');
    v_c := v_c || jsonb_build_object('droits', jsonb_build_object(
      'etat', CASE WHEN jsonb_array_length(v_det) = 0 THEN 'ok' ELSE 'echec' END,
      'illisibles', v_det,
      'compte_application_lit_la_source',
        CASE WHEN EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'gn_synthese')
             THEN has_schema_privilege(v_role_app, 'gn_synthese', 'USAGE') ELSE false END,
      'detail', CASE WHEN jsonb_array_length(v_det) > 0
                     THEN 'VM(s) illisible(s) par ' || v_role_app || ' : droits par défaut du compte de fabrication (docs/installation.md, étape 12)' END));
  END IF;

  -- Structure des VMs zonales : unicité du grain, nb_obs_signalees ≤ nb_obs_diluees ≤ nb_obs,
  -- grain_dilue renseigné si et seulement si la ligne porte une observation diluée (story 7),
  -- grains_signales non nul si et seulement si elle porte une signalée, jamais hors des trois bits
  -- (story backlog-diffusion-etiquette-compte).
  v_lignes := '{}'::jsonb;
  v_etat := 'ok';
  FOR v_z IN
    SELECT * FROM (VALUES
      ('observatoire_commune', 'insee', NULL::text),
      ('observatoire_znieff', 'code_zone', NULL),
      ('observatoire_ens', 'code_zone', NULL),
      ('observatoire_protection', 'code_zone', 'type_zone'),
      ('observatoire_epci', 'code_zone', NULL),
      ('observatoire_mailles', 'code_zone', NULL),
      ('observatoire_zonage', 'code_zone', 'type_zone')
    ) AS z (vm, code, discr)
  LOOP
    EXECUTE format(
      'SELECT count(*) - count(DISTINCT (%I, %s an_obs, mois_obs, cd_ref)),
              count(*) FILTER (WHERE nb_obs_diluees > nb_obs OR nb_obs_diluees < 0
                                  OR nb_obs_signalees > nb_obs_diluees OR nb_obs_signalees < 0
                                  OR (grain_dilue IS NULL) <> (nb_obs_diluees = 0)
                                  OR (grains_signales = 0) <> (nb_obs_signalees = 0)
                                  OR grains_signales NOT BETWEEN 0 AND 7)
         FROM web.%I',
      v_z.code, CASE WHEN v_z.discr IS NOT NULL THEN quote_ident(v_z.discr) || ',' ELSE '' END, v_z.vm || '_new')
      INTO v_n, v_m;
    IF v_n > 0 OR v_m > 0 THEN v_etat := 'echec'; END IF;
    v_lignes := v_lignes || jsonb_build_object(v_z.vm, jsonb_build_object('doublons_de_grain', v_n, 'diluees_au_dela', v_m));
  END LOOP;
  v_c := v_c || jsonb_build_object('structure_zonales', v_lignes || jsonb_build_object('etat', v_etat,
    'detail', CASE WHEN v_etat = 'echec' THEN 'doublon de (zone, an, mois, cd_ref), nb_obs_diluees > nb_obs, nb_obs_signalees > nb_obs_diluees, grain_dilue incohérent avec nb_obs_diluees, ou grains_signales incohérent avec nb_obs_signalees' END));

  -- Contours par palier (story backlog-contours-1, D1-8) : INFORMATIF, toujours `ok`. Le refus vit
  -- dans l'assertion de fabrication du script, qui arrête le passage avant la sonde ; ce contrôle
  -- trace la méthode choisie par la donnée pour chaque type (D-C5) et les lignes par palier.
  IF to_regclass('web.contours_paliers_new') IS NOT NULL THEN
    v_c := v_c || jsonb_build_object('contours_paliers', jsonb_build_object('etat', 'ok',
      'methodes', (SELECT coalesce(jsonb_object_agg(m.area_type_code, m.methode), '{}'::jsonb)
                     FROM (SELECT DISTINCT area_type_code, methode FROM web.contours_paliers_new) m),
      'lignes_par_palier', (SELECT coalesce(jsonb_object_agg(l.palier::text, l.n), '{}'::jsonb)
                              FROM (SELECT palier, count(*) AS n FROM web.contours_paliers_new GROUP BY palier) l)));
  END IF;

  -- Réconciliation par type de zone, en UNE passe sur la couche : couples (observation, zone)
  -- uniques ; SUM(nb_obs) de la VM = nombre de couples aux mêmes filtres, sans le grain
  -- `departement` (qu'aucune VM zonale ne compte) ; observations distinctes = total_obs_distinct
  -- de l'accueil. Le brouillon comparait SUM(nb_obs) à un COUNT(DISTINCT) : faux dès qu'une
  -- observation est diluée dans plusieurs zones.
  v_lignes := '{}'::jsonb;
  v_etat := 'ok';
  FOR v_t IN
    SELECT t.type_code, t.vm, t.area_type, t.discr,
           coalesce(q.couples_total, 0) AS couples_total,
           coalesce(q.couples_distincts, 0) AS couples_distincts,
           coalesce(q.couples, 0) AS couples,
           coalesce(q.couples_departement, 0) AS couples_departement,
           coalesce(q.obs_distinctes, 0) AS obs_distinctes
      FROM (VALUES
        ('COM', 'observatoire_commune', 'com', NULL::text),
        ('ZNIEFF1', 'observatoire_znieff', 'znieff', NULL),
        ('ENS', 'observatoire_ens', 'ens', NULL),
        ('PNR', 'observatoire_protection', 'pnr', 'PNR'),
        ('RNN', 'observatoire_protection', 'rnn', 'RNN'),
        ('EPCI', 'observatoire_epci', 'epci', NULL),
        ('M10', 'observatoire_mailles', 'mailles', NULL)
      ) AS t (type_code, vm, area_type, discr)
      LEFT JOIN (
        SELECT z.zone_type_code,
               count(*) AS couples_total,
               count(DISTINCT (z.id_synthese, z.zone_id_area)) AS couples_distincts,
               count(*) FILTER (WHERE z.sensi_grain <> 'departement' AND f.retenue) AS couples,
               count(*) FILTER (WHERE z.sensi_grain = 'departement') AS couples_departement,
               count(DISTINCT z.id_synthese) FILTER (WHERE z.sensi_grain <> 'departement' AND f.retenue) AS obs_distinctes
          FROM diffusion.obs_zone_publique z
          CROSS JOIN LATERAL (SELECT
              date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
              AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
              AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5')) AS retenue) f
         WHERE z.zone_type_code IN ('COM', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'EPCI', 'M10')
         GROUP BY z.zone_type_code
      ) q ON q.zone_type_code = t.type_code
  LOOP
    EXECUTE format('SELECT coalesce(sum(nb_obs), 0) FROM web.%I %s', v_t.vm || '_new',
                   CASE WHEN v_t.discr IS NOT NULL THEN 'WHERE type_zone = ' || quote_literal(v_t.discr) ELSE '' END)
      INTO v_n;
    SELECT h.total_obs_distinct INTO v_m FROM web.home_global_stats_new h WHERE h.area_type = v_t.area_type;
    IF v_t.couples_total <> v_t.couples_distincts OR v_n <> v_t.couples OR v_m IS DISTINCT FROM v_t.obs_distinctes THEN
      v_etat := 'echec';
    END IF;
    v_lignes := v_lignes || jsonb_build_object(v_t.type_code, jsonb_build_object(
      'couples_doublons', v_t.couples_total - v_t.couples_distincts,
      'couples', v_t.couples,
      'somme_nb_obs_vm', v_n,
      'couples_departement_non_comptes', v_t.couples_departement,
      'obs_distinctes', v_t.obs_distinctes,
      'total_obs_distinct_accueil', v_m));
  END LOOP;
  -- Les types construits par la VM générique (story backlog-territoires-4, D4-2), même
  -- réconciliation : couples de la couche par code source, SUM(nb_obs) de la VM par `id_type`,
  -- `total_obs_distinct` de l'accueil par `id_type`. Liste lue dans le zonage publié, jamais dans
  -- la VM qu'on vérifie : un type construit absent de la VM ou de l'accueil échoue ici.
  FOR v_t IN
    SELECT t.id_type, t.code_source,
           coalesce(q.couples_total, 0) AS couples_total,
           coalesce(q.couples_distincts, 0) AS couples_distincts,
           coalesce(q.couples, 0) AS couples,
           coalesce(q.couples_departement, 0) AS couples_departement,
           coalesce(q.obs_distinctes, 0) AS obs_distinctes
      FROM diffusion.zonage_couverture c
      JOIN diffusion.zonage_type t ON t.code_source = c.code_source
      LEFT JOIN (
        SELECT z.zone_type_code,
               count(*) AS couples_total,
               count(DISTINCT (z.id_synthese, z.zone_id_area)) AS couples_distincts,
               count(*) FILTER (WHERE z.sensi_grain <> 'departement' AND f.retenue) AS couples,
               count(*) FILTER (WHERE z.sensi_grain = 'departement') AS couples_departement,
               count(DISTINCT z.id_synthese) FILTER (WHERE z.sensi_grain <> 'departement' AND f.retenue) AS obs_distinctes
          FROM diffusion.obs_zone_publique z
          CROSS JOIN LATERAL (SELECT
              date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
              AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
              AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5')) AS retenue) f
         WHERE z.zone_type_code IN (SELECT code_source FROM diffusion.zonage_couverture)
         GROUP BY z.zone_type_code
      ) q ON q.zone_type_code = t.code_source
     WHERE t.famille <> 'instance'
       AND t.id_type NOT IN (
           -- zonage-historiques:debut
           'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'
           -- zonage-historiques:fin
       )
     ORDER BY t.id_type
  LOOP
    SELECT coalesce(sum(nb_obs), 0) INTO v_n FROM web.observatoire_zonage_new WHERE type_zone = v_t.id_type;
    SELECT h.total_obs_distinct INTO v_m FROM web.home_global_stats_new h WHERE h.area_type = v_t.id_type;
    IF v_t.couples_total <> v_t.couples_distincts OR v_n <> v_t.couples OR v_m IS DISTINCT FROM v_t.obs_distinctes THEN
      v_etat := 'echec';
    END IF;
    v_lignes := v_lignes || jsonb_build_object(v_t.code_source, jsonb_build_object(
      'id_type', v_t.id_type,
      'couples_doublons', v_t.couples_total - v_t.couples_distincts,
      'couples', v_t.couples,
      'somme_nb_obs_vm', v_n,
      'couples_departement_non_comptes', v_t.couples_departement,
      'obs_distinctes', v_t.obs_distinctes,
      'total_obs_distinct_accueil', v_m));
  END LOOP;
  -- Une ligne de la VM générique hors des types construits (type historique, emprise, type retiré
  -- du profil) : servie sous une clé que rien d'autre ne réconcilie.
  SELECT coalesce(jsonb_agg(DISTINCT o.type_zone), '[]'::jsonb) INTO v_det
    FROM web.observatoire_zonage_new o
   WHERE NOT EXISTS (
     SELECT 1 FROM diffusion.zonage_couverture c
       JOIN diffusion.zonage_type t ON t.code_source = c.code_source
      WHERE t.id_type = o.type_zone AND t.famille <> 'instance'
        AND t.id_type NOT IN (
            -- zonage-historiques:debut
            'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'
            -- zonage-historiques:fin
        ));
  IF jsonb_array_length(v_det) > 0 THEN v_etat := 'echec'; END IF;
  v_lignes := v_lignes || jsonb_build_object('observatoire_zonage_types_non_construits', v_det);
  v_c := v_c || jsonb_build_object('reconciliation_par_type', v_lignes || jsonb_build_object('etat', v_etat,
    'detail', CASE WHEN v_etat = 'echec' THEN 'une VM zonale, la VM générique ou l''accueil ne compte pas ce que la couche rattache (doublon de couple, ligne en trop ou en moins, grain departement compté, type non construit servi)' END));

  -- Le zonage publié lu par la VM générique, les contours et l'accueil est celui de la génération
  -- de la bascule (story backlog-territoires-4, D4-3). `zonage.publier()` le publie dans la
  -- transaction de la couche : un écart dit un zonage republié à part, ou une couche d'avant.
  SELECT coalesce(jsonb_agg(DISTINCT g ORDER BY g), '[]'::jsonb) INTO v_det
    FROM (SELECT generation AS g FROM diffusion.zonage_type
          UNION SELECT generation FROM diffusion.zonage_zone
          UNION SELECT generation FROM diffusion.zonage_couverture) x;
  v_c := v_c || jsonb_build_object('zonage_generation', jsonb_build_object(
    'etat', CASE WHEN v_det = jsonb_build_array(v_gen) THEN 'ok' ELSE 'echec' END,
    'generations', v_det,
    'detail', CASE WHEN v_det IS DISTINCT FROM jsonb_build_array(v_gen)
                   THEN 'zonage publié d''une autre génération que la couche (' || coalesce(v_gen, '?') || ') : reconstruire la couche avec scripts/sensibilite/construire_couche.sql' END));

  -- Conservation : observations diffusées + non diffusées = lignes du calcul de la génération.
  SELECT count(*) INTO v_n FROM diffusion.obs_diffusion;
  SELECT count(*), count(*) FILTER (WHERE sensi_grain = 'non_diffuse') INTO v_m, v_k FROM sensi.obs_sensibilite;
  v_c := v_c || jsonb_build_object('observations', jsonb_build_object(
    'etat', CASE WHEN v_n + v_k = v_m THEN 'ok' ELSE 'echec' END,
    'diffusees', v_n, 'non_diffusees', v_k, 'calculees', v_m,
    'detail', CASE WHEN v_n + v_k <> v_m THEN 'diffusées + non diffusées ≠ observations calculées' END));

  -- Sentinelles tirées des données : la plus petite observation de chaque grain. Grain absent de
  -- la source : inconclusive. Présente en source, absente de la couche : échec. Ses zones
  -- publiques égalent ses liens exacts (precis) ou les zones de son unité (les autres grains),
  -- avec la bonne appartenance ; si elle passe les filtres des VMs, chacune de ses communes a sa
  -- ligne dans observatoire_commune_new.
  v_lignes := '{}'::jsonb;
  v_etat := 'ok';
  FOREACH v_g IN ARRAY ARRAY['precis', 'commune', 'maille5', 'maille10', 'departement', 'non_diffuse'] LOOP
    SELECT min(o.id_synthese) INTO v_obs FROM sensi.obs_sensibilite o WHERE o.sensi_grain = v_g;
    IF v_obs IS NULL THEN
      v_det := jsonb_build_object('etat', 'inconclusive', 'detail', 'grain absent de la source');
    ELSIF v_g = 'non_diffuse' THEN
      v_det := jsonb_build_object('id_synthese', v_obs, 'etat',
        CASE WHEN EXISTS (SELECT 1 FROM diffusion.obs_diffusion WHERE id_synthese = v_obs)
               OR EXISTS (SELECT 1 FROM diffusion.obs_zone_publique WHERE id_synthese = v_obs)
             THEN 'echec' ELSE 'ok' END);
    ELSE
      SELECT d.cd_ref, EXTRACT(YEAR FROM d.date_min)::smallint AS an, EXTRACT(MONTH FROM d.date_min)::smallint AS mois,
             (date_trunc('month', d.date_min) = date_trunc('month', d.date_max)
              AND (d.statut_observation IS NULL OR d.statut_observation <> 'No')
              AND (d.statut_validation IS NULL OR d.statut_validation NOT IN ('3', '4', '5'))) AS retenue
        INTO v_d FROM diffusion.obs_diffusion d WHERE d.id_synthese = v_obs;
      IF NOT FOUND THEN
        v_det := jsonb_build_object('id_synthese', v_obs, 'etat', 'echec', 'detail', 'présente en source, absente de la couche');
      ELSE
        SELECT array_agg(z.zone_id_area ORDER BY z.zone_id_area), bool_or(z.appartenance = 'exacte'), bool_or(z.appartenance = 'diluee')
          INTO v_pub, v_exacte, v_diluee
          FROM diffusion.obs_zone_publique z WHERE z.id_synthese = v_obs;
        IF v_g = 'precis' THEN
          SELECT array_agg(e.zone_id_area ORDER BY e.zone_id_area) INTO v_att FROM sensi.obs_zone_exacte e WHERE e.id_synthese = v_obs;
        ELSE
          SELECT o.unite_id_area INTO v_unite FROM sensi.obs_sensibilite o WHERE o.id_synthese = v_obs;
          SELECT array_agg(u.zone_id_area ORDER BY u.zone_id_area) INTO v_att FROM diffusion.unite_zone u WHERE u.unite_id_area = v_unite;
        END IF;
        -- Ses communes publiques absentes de observatoire_commune_new (0 si elle n'y entre pas).
        SELECT count(*) INTO v_k
          FROM diffusion.obs_zone_publique z
         WHERE z.id_synthese = v_obs AND z.zone_type_code = 'COM' AND v_d.retenue AND v_g <> 'departement'
           AND NOT EXISTS (SELECT 1 FROM web.observatoire_commune_new c
                            WHERE c.insee = z.zone_area_code AND c.an_obs = v_d.an AND c.mois_obs = v_d.mois
                              AND c.cd_ref = v_d.cd_ref AND (v_g = 'precis' OR c.nb_obs_diluees >= 1));
        v_det := jsonb_build_object('id_synthese', v_obs,
          'zones_publiques', coalesce(cardinality(v_pub), 0),
          'zones_attendues', coalesce(cardinality(v_att), 0),
          'communes_absentes_de_la_vm', v_k,
          'etat', CASE WHEN coalesce(v_pub, '{}') IS DISTINCT FROM coalesce(v_att, '{}') THEN 'echec'
                       WHEN v_g = 'precis' AND coalesce(v_diluee, false) THEN 'echec'
                       WHEN v_g <> 'precis' AND coalesce(v_exacte, false) THEN 'echec'
                       WHEN v_k > 0 THEN 'echec'
                       ELSE 'ok' END);
      END IF;
    END IF;
    IF v_det->>'etat' = 'echec' THEN v_etat := 'echec';
    ELSIF v_det->>'etat' = 'inconclusive' AND v_etat = 'ok' THEN v_etat := 'inconclusive';
    END IF;
    v_lignes := v_lignes || jsonb_build_object(v_g, v_det);
  END LOOP;
  v_c := v_c || jsonb_build_object('sentinelles', v_lignes || jsonb_build_object('etat', v_etat,
    'detail', CASE WHEN v_etat = 'echec' THEN 'une sentinelle n''apparaît pas là où son grain l''impose'
                   WHEN v_etat = 'inconclusive' THEN 'au moins un grain absent de la source' END));

  -- Première bascule vers la couche (AC2, AC3) : tant que la VM servie a été construite depuis la
  -- source (sans nb_obs_diluees), toute zone dont les lignes diffèrent entre la VM servie et la
  -- `_new` doit être touchée par une observation non servie au précis (ses zones d'origine, lues
  -- par `sensi.source_obs_zone` sous le compte de fabrication, liens calculés par le zonage
  -- compris, story backlog-territoires-2, et ses zones de dilution). ⚠️ Un type calculé dont la VM
  -- servie, construite depuis la source, n'avait aucun lien diffère par toutes ses zones et fait
  -- refuser la première bascule (différé PREMIERE-BASCULE-TYPE-CALCULE). Une seule
  -- zone hors de cet ensemble refuse la bascule. ⚠️ La VM servie doit être fraîche : une
  -- observation importée depuis son dernier refresh ferait différer une zone non touchée.
  IF to_regclass('web.observatoire_commune') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'web.observatoire_commune'::regclass
                      AND attname = 'nb_obs_diluees' AND attnum > 0 AND NOT attisdropped) THEN
    CREATE TEMP TABLE bascule_zones_touchees ON COMMIT DROP AS
      SELECT soz.id_area AS id_area
        FROM sensi.obs_sensibilite o
        JOIN sensi.source_obs_zone soz ON soz.id_synthese = o.id_synthese
       WHERE o.sensi_grain <> 'precis'
      UNION
      SELECT u.zone_id_area
        FROM sensi.obs_sensibilite o
        JOIN diffusion.unite_zone u ON u.unite_id_area = o.unite_id_area
       WHERE o.sensi_grain <> 'precis';
    v_lignes := '{}'::jsonb;
    v_etat := 'ok';
    FOR v_z IN
      SELECT * FROM (VALUES
        ('observatoire_commune', 'insee', NULL::text, 'COM'),
        ('observatoire_znieff', 'code_zone', NULL, 'ZNIEFF1'),
        ('observatoire_ens', 'code_zone', NULL, 'ENS'),
        ('observatoire_protection', 'code_zone', 'type_zone', NULL),
        ('observatoire_epci', 'code_zone', NULL, 'EPCI'),
        ('observatoire_mailles', 'code_zone', NULL, 'M10')
      ) AS z (vm, code, discr, type_code)
    LOOP
      IF to_regclass('web.' || v_z.vm) IS NULL THEN
        v_lignes := v_lignes || jsonb_build_object(v_z.vm, jsonb_build_object('servie', false));
        CONTINUE;
      END IF;
      EXECUTE format($q$
        WITH ecart AS (
          (SELECT %1$I AS code, %2$s AS type_code, an_obs, mois_obs, cd_ref, nb_obs FROM web.%3$I
           EXCEPT SELECT %1$I, %2$s, an_obs, mois_obs, cd_ref, nb_obs FROM web.%4$I)
          UNION
          (SELECT %1$I, %2$s, an_obs, mois_obs, cd_ref, nb_obs FROM web.%4$I
           EXCEPT SELECT %1$I, %2$s, an_obs, mois_obs, cd_ref, nb_obs FROM web.%3$I)
        ),
        zones AS (SELECT DISTINCT code, type_code FROM ecart)
        SELECT count(*),
               count(*) FILTER (WHERE NOT EXISTS (
                 SELECT 1 FROM ref_geo.l_areas a
                   JOIN ref_geo.bib_areas_types bt ON bt.id_type = a.id_type
                   JOIN pg_temp.bascule_zones_touchees t ON t.id_area = a.id_area
                  WHERE a.area_code = zones.code AND bt.type_code = zones.type_code)),
               coalesce(jsonb_agg(zones.type_code || ':' || zones.code) FILTER (WHERE NOT EXISTS (
                 SELECT 1 FROM ref_geo.l_areas a
                   JOIN ref_geo.bib_areas_types bt ON bt.id_type = a.id_type
                   JOIN pg_temp.bascule_zones_touchees t ON t.id_area = a.id_area
                  WHERE a.area_code = zones.code AND bt.type_code = zones.type_code)), '[]'::jsonb)
          FROM zones $q$,
        v_z.code,
        CASE WHEN v_z.discr IS NOT NULL THEN quote_ident(v_z.discr) ELSE quote_literal(v_z.type_code) END,
        v_z.vm, v_z.vm || '_new')
        INTO v_n, v_m, v_det;
      IF v_m > 0 THEN v_etat := 'echec'; END IF;
      v_lignes := v_lignes || jsonb_build_object(v_z.vm, jsonb_build_object(
        'zones_differentes', v_n, 'hors_zones_touchees', v_m,
        'exemples', (SELECT coalesce(jsonb_agg(e), '[]'::jsonb) FROM (SELECT e FROM jsonb_array_elements(v_det) e LIMIT 10) x)));
    END LOOP;
    v_c := v_c || jsonb_build_object('premiere_bascule', v_lignes || jsonb_build_object('etat', v_etat,
      'detail', CASE WHEN v_etat = 'echec' THEN 'une zone qu''aucune observation non servie au précis ne touche a changé' END));
  ELSE
    v_c := v_c || jsonb_build_object('premiere_bascule', jsonb_build_object('etat', 'sans_objet',
      'detail', 'VMs servies absentes, ou déjà construites sur la couche'));
  END IF;

  UPDATE web.journal_bascule_vms j
     SET controles = j.controles || v_c,
         verdict = CASE
           WHEN EXISTS (SELECT 1 FROM jsonb_each(j.controles || v_c) e WHERE e.value->>'etat' = 'echec') THEN 'refusee'
           WHEN EXISTS (SELECT 1 FROM jsonb_each(j.controles || v_c) e WHERE e.value->>'etat' = 'inconclusive') THEN 'inconclusive'
           ELSE 'ok' END,
         fin = CASE WHEN EXISTS (SELECT 1 FROM jsonb_each(j.controles || v_c) e WHERE e.value->>'etat' = 'echec')
                    THEN clock_timestamp() END
   WHERE j.id = v_id;
END
$sonde$;
SELECT pg_temp.arreter_si_refusee();

-- ── 6. La génération, relue juste avant le renommage (A5) ───────────────────────────────────
-- bascule:generation-avant-renommage
DO $generation$
DECLARE
  v_id bigint := (SELECT id FROM pg_temp.bascule_passage);
  v_gens text[];
  v_gen text;
BEGIN
  SELECT generation INTO v_gen FROM web.journal_bascule_vms WHERE id = v_id;
  SELECT array_agg(DISTINCT generation ORDER BY generation) INTO v_gens FROM diffusion.obs_diffusion;
  UPDATE web.journal_bascule_vms
     SET controles = controles || jsonb_build_object('generation_avant_renommage', jsonb_build_object(
           'etat', CASE WHEN v_gens = ARRAY[v_gen] THEN 'ok' ELSE 'echec' END,
           'generations', to_jsonb(coalesce(v_gens, '{}'::text[])),
           'detail', CASE WHEN v_gens IS DISTINCT FROM ARRAY[v_gen]
                          THEN 'la couche a changé depuis le début du passage (' || coalesce(v_gen, '?') || ')' END)),
         verdict = CASE WHEN v_gens = ARRAY[v_gen] THEN verdict ELSE 'refusee' END,
         fin = CASE WHEN v_gens = ARRAY[v_gen] THEN fin ELSE clock_timestamp() END
   WHERE id = v_id;
END
$generation$;
SELECT pg_temp.arreter_si_refusee();

-- ── 7. Le renommage, en UNE transaction ─────────────────────────────────────────────────────
-- ⚠️ `lock_timeout` : un `RENAME` prend un ACCESS EXCLUSIVE. Derrière une lecture longue, il
-- attendrait sans fin, et toutes les lectures s'empileraient derrière lui. Borné à 5 s, trois
-- essais, puis arrêt : les `_new` restent construites, rejouer le script les reconstruit.
-- Les index des VMs servies passent en `_old`, ceux des `_new` reprennent leur nom.
DO $renommage$
DECLARE
  v_essais integer := 0;
  v_fait boolean := false;
  v_vm text;
  v_idx text;
  v_t0 timestamptz := clock_timestamp();
BEGIN
  -- La variable d'une boucle FOR entière n'existe que dans la boucle : le compte d'essais vit à part.
  FOR v_essai IN 1..3 LOOP
    v_essais := v_essai;
    BEGIN
      PERFORM set_config('lock_timeout', '5s', true);
      FOR v_vm IN SELECT vm FROM pg_temp.bascule_vms ORDER BY ordre LOOP
        IF to_regclass('web.' || v_vm) IS NOT NULL THEN
          EXECUTE format('ALTER MATERIALIZED VIEW web.%I RENAME TO %I', v_vm, v_vm || '_old');
          FOR v_idx IN SELECT ci.relname FROM pg_index x JOIN pg_class ci ON ci.oid = x.indexrelid
                        WHERE x.indrelid = to_regclass('web.' || v_vm || '_old') LOOP
            EXECUTE format('ALTER INDEX web.%I RENAME TO %I', v_idx, left(v_idx, 59) || '_old');
          END LOOP;
        END IF;
        EXECUTE format('ALTER MATERIALIZED VIEW web.%I RENAME TO %I', v_vm || '_new', v_vm);
        FOR v_idx IN SELECT ci.relname FROM pg_index x JOIN pg_class ci ON ci.oid = x.indexrelid
                      WHERE x.indrelid = to_regclass('web.' || v_vm) AND ci.relname LIKE '%\_new' LOOP
          EXECUTE format('ALTER INDEX web.%I RENAME TO %I', v_idx, left(v_idx, length(v_idx) - 4));
        END LOOP;
      END LOOP;
      v_fait := true;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      RAISE WARNING 'Renommage, essai %/3 : verrou indisponible (%).', v_essai, SQLERRM;
      PERFORM pg_sleep(2);
    END;
  END LOOP;
  IF NOT v_fait THEN
    RAISE EXCEPTION 'Renommage impossible (verrou) : les VMs servies restent en place, les _new restent construites. Rejouer le script.';
  END IF;
  UPDATE web.journal_bascule_vms
     SET controles = controles || jsonb_build_object('renommage', jsonb_build_object(
           'etat', 'ok', 'essais', v_essais,
           'duree_ms', round(EXTRACT(EPOCH FROM clock_timestamp() - v_t0) * 1000)))
   WHERE id = (SELECT id FROM pg_temp.bascule_passage);
END
$renommage$;

-- ── 8. Les anciennes VMs, supprimées ────────────────────────────────────────────────────────
-- Dépendantes d'abord. Une `_old` qu'un objet hors de la bascule lit encore (VM résiduelle) reste,
-- avec un avertissement et une ligne au journal : la bascule, elle, est faite.
DO $anciennes$
DECLARE
  v_vm text;
  v_restes text[] := '{}';
BEGIN
  FOR v_vm IN SELECT vm FROM pg_temp.bascule_vms ORDER BY ordre DESC LOOP
    BEGIN
      EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS web.%I', v_vm || '_old');
    EXCEPTION WHEN dependent_objects_still_exist THEN
      v_restes := v_restes || (v_vm || '_old');
      RAISE WARNING 'web.%_old reste : un objet hors de la bascule la lit (%). La supprimer à la main.', v_vm, SQLERRM;
    END;
  END LOOP;
  UPDATE web.journal_bascule_vms
     SET controles = controles || jsonb_build_object('anciennes', jsonb_build_object(
           'etat', CASE WHEN cardinality(v_restes) = 0 THEN 'ok' ELSE 'restes' END,
           'restes', to_jsonb(v_restes)))
   WHERE id = (SELECT id FROM pg_temp.bascule_passage);
END
$anciennes$;

-- ⚠️ Après la bascule, invalider le cache serveur du catalogue (sinon staleness jusqu'à 24 h,
-- tag `especes-catalogue`), et purger le cache CDN si les chiffres ont bougé :
--   curl -X POST https://<host>/api/admin/revalidate-catalogue \
--        -H 'X-Requested-With: XMLHttpRequest' --cookie '<session admin>'
-- Voir src/app/api/admin/revalidate-catalogue/route.ts (story backlog-robustesse-fallback-catalogue T2).
--
-- LIEU DES AVERTISSEMENTS DE SCHÉMA (D-A10) : tout prérequis
-- de schéma s'écrit ICI, au plus près du code. Depuis la bascule (story
-- backlog-sensibilite-4), chaque passage RECONSTRUIT les VMs depuis leurs scripts : un changement
-- de colonnes (C2, lot comptage, nb_obs_diluees) arrive avec le passage suivant, sans rejouer de
-- DDL à la main. La vérification ci-dessous reste le filet : elle NOMME les colonnes manquantes.
-- ⛔ `pg_attribute`, jamais `information_schema.columns` : ce dernier ne liste PAS les colonnes
-- d'une vue matérialisée (0 ligne mesurée sur une base réelle), il déclarerait tout manquant.

-- ============================================================
-- ⛔ ASSERTION FINALE (lot comptage, AC22, D11), APRÈS la bascule, sur les VMs servies.
--   Le schéma (colonnes manquantes NOMMÉES) puis la donnée (NULL de comptage, non-espèce masquée).
--   Échoue BRUYAMMENT : `ON_ERROR_STOP` fait sortir `psql` en erreur, le cron le voit. Un refresh
--   n'est pas terminé tant que cette assertion et `scripts/golden_lot_comptage.ts` ne sont pas verts.
-- ============================================================
DO $assertion$
DECLARE
  manquantes text;
  n_null     bigint;
  n_nonesp   bigint;
  n_orphelins bigint;
  n_sans_repr bigint;
BEGIN
  SELECT string_agg(v.vm || '.' || v.col, ', ') INTO manquantes
    FROM (VALUES ('observatoire_especes_catalogue', 'lr_statuts'),
                 ('observatoire_especes_catalogue', 'nb_obs_distinct'),
                 ('observatoire_especes_catalogue', 'nb_obs_sp'),
                 ('observatoire_especes_catalogue', 'nb_communes_sp'),
                 ('observatoire_especes_catalogue', 'est_repr'),
                 ('observatoire_especes_catalogue', 'regl_statuts'),
                 ('observatoire_especes_catalogue', 'premiere_annee'),
                 ('observatoire_especes_catalogue', 'derniere_annee'),
                 ('observatoire_especes_catalogue', 'premiere_annee_sp'),
                 ('observatoire_especes_catalogue', 'derniere_annee_sp'),
                 ('observatoire_taxon_rangs',       'nb_obs_distinct'),
                 ('observatoire_taxon_especes',     'nb_obs_distinct'),
                 ('observatoire_commune',           'nb_obs_diluees'),
                 ('observatoire_znieff',            'nb_obs_diluees'),
                 ('observatoire_ens',               'nb_obs_diluees'),
                 ('observatoire_protection',        'nb_obs_diluees'),
                 ('observatoire_epci',              'nb_obs_diluees'),
                 ('observatoire_mailles',           'nb_obs_diluees'),
                 ('observatoire_commune',           'nb_obs_signalees'),
                 ('observatoire_znieff',            'nb_obs_signalees'),
                 ('observatoire_ens',               'nb_obs_signalees'),
                 ('observatoire_protection',        'nb_obs_signalees'),
                 ('observatoire_epci',              'nb_obs_signalees'),
                 ('observatoire_mailles',           'nb_obs_signalees'),
                 ('observatoire_commune',           'grain_dilue'),
                 ('observatoire_znieff',            'grain_dilue'),
                 ('observatoire_ens',               'grain_dilue'),
                 ('observatoire_protection',        'grain_dilue'),
                 ('observatoire_epci',              'grain_dilue'),
                 ('observatoire_mailles',           'grain_dilue'),
                 ('observatoire_commune',           'grains_signales'),
                 ('observatoire_znieff',            'grains_signales'),
                 ('observatoire_ens',               'grains_signales'),
                 ('observatoire_protection',        'grains_signales'),
                 ('observatoire_epci',              'grains_signales'),
                 ('observatoire_mailles',           'grains_signales')) v(vm, col)
   WHERE NOT EXISTS (
     SELECT 1 FROM pg_attribute a
      WHERE a.attrelid = to_regclass('web.' || v.vm) AND a.attname = v.col
        AND a.attnum > 0 AND NOT a.attisdropped);
  IF manquantes IS NOT NULL THEN
    RAISE EXCEPTION 'Schéma de VM en retard sur le code, colonnes manquantes : %. La bascule reconstruit les VMs depuis leurs scripts : vérifier le bloc généré (npx tsx scripts/vms/bascule.ts).', manquantes;
  END IF;
  SELECT count(*) FILTER (WHERE nb_obs_distinct IS NULL), count(*) FILTER (WHERE cd_ref_sp IS NULL AND NOT est_repr)
    INTO n_null, n_nonesp FROM web.observatoire_especes_catalogue;
  IF n_null > 0 OR n_nonesp > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue : % NULL de comptage, % non-espèce(s) masquée(s). Ordre des constructions : rejouer.', n_null, n_nonesp;
  END IF;
  -- Un `cd_ref` absent de la VM temporelle SOUS-COMPTE son taxon sans le rendre NULL (`SUM`
  -- ignore le NULL), et un groupe sans représentant unique fait servir le catalogue non replié (F3).
  SELECT count(*) INTO n_sans_repr FROM (
    SELECT cd_ref_sp FROM web.observatoire_especes_catalogue
     WHERE cd_ref_sp IS NOT NULL GROUP BY cd_ref_sp
    HAVING count(*) FILTER (WHERE est_repr) <> 1) g;
  IF n_sans_repr > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue : % groupe(s) d''espèce sans représentant unique (F3), la liste serait servie non repliée.', n_sans_repr;
  END IF;
  SELECT count(*) INTO n_null FROM web.observatoire_taxon_rangs WHERE nb_obs_distinct IS NULL;
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_rangs : % ligne(s) à nb_obs_distinct NULL.', n_null;
  END IF;
  SELECT count(*) INTO n_orphelins FROM (SELECT DISTINCT cd_ref FROM web.observatoire_commune) c
   WHERE NOT EXISTS (SELECT 1 FROM web.observatoire_espece_temporel o WHERE o.cd_ref = c.cd_ref);
  IF n_orphelins > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_rangs : % cd_ref de observatoire_commune absent(s) de observatoire_espece_temporel, leurs taxons sont sous-comptés. Rejouer.', n_orphelins;
  END IF;
  SELECT count(*) INTO n_null FROM web.observatoire_taxon_especes WHERE nb_obs_distinct IS NULL;
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_taxon_especes : % ligne(s) à nb_obs_distinct NULL.', n_null;
  END IF;
END
$assertion$;

-- ============================================================
-- ⛔ DROITS DU COMPTE APPLICATION, APRÈS la bascule.
-- Sur une base à deux comptes (fabrication et application `{base}_app`), une VM recréée ne reçoit
-- les droits de lecture du compte application que si le compte de fabrication l'a créée (droits
-- par défaut). Recréée par un autre rôle (`postgres`, par exemple), elle naît illisible et la route
-- casse en 42501. Ce bloc le dit ici, au lieu de le laisser découvrir par un visiteur.
-- Rôle absent (base à compte unique) : avis, rien n'est vérifié. Liste : les VMs de la bascule
-- (`pg_temp.bascule_vms`), plus le journal. Gestes : docs/installation.md, étape 12.
-- ============================================================
DO $droits_app$
DECLARE
  role_app   text := current_database() || '_app';
  illisibles text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_app) THEN
    RAISE NOTICE 'Rôle % absent : droits du compte application non vérifiés (base à compte unique).', role_app;
    RETURN;
  END IF;
  SELECT string_agg(v.vm, ', ') INTO illisibles
    FROM (SELECT vm FROM pg_temp.bascule_vms UNION ALL SELECT 'journal_bascule_vms') v(vm)
   WHERE to_regclass('web.' || v.vm) IS NOT NULL
     AND NOT has_table_privilege(role_app, 'web.' || v.vm, 'SELECT');
  IF illisibles IS NOT NULL THEN
    RAISE EXCEPTION 'Le compte application % ne lit plus : %. VM recréée hors du compte de fabrication, ou droits par défaut absents (docs/installation.md, étape 12).', role_app, illisibles;
  END IF;
END
$droits_app$;

-- ── Fin du passage ──────────────────────────────────────────────────────────────────────────
UPDATE web.journal_bascule_vms SET fin = clock_timestamp() WHERE id = (SELECT id FROM pg_temp.bascule_passage);
