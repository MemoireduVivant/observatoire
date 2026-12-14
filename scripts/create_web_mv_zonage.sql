-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_zonage, la VM générique des types de territoire nouveaux
-- (story backlog-territoires-4-vm-generique, décisions D4-1 à D4-10 ; cadrage D-T7, D-T5).
-- Grain : (type_zone, code_zone, an_obs, mois_obs, cd_ref)
--
-- Les 7 types historiques gardent leur VM (D-T7). Un type que la base porte déjà (départements,
-- SCOT, mailles de 5 km…) se sert sans VM, sans script ni entrée de registre par type : l'opérateur
-- l'inscrit au registre et au profil de rattachement (runbook 12, « Inscrire un type nouveau »), la
-- fabrication le rattache et le publie, et cette VM le construit au passage suivant.
--
-- Les types construits (D4-2) : les types du profil publiés par la couche
-- (`diffusion.zonage_couverture`, une ligne par type du profil) joints au registre publié
-- (`diffusion.zonage_type`), moins les 7 historiques (bloc borné `zonage-historiques`, égal à
-- `TERRITOIRE_ORDER`, garde `scriptsVmDiffusion.test.ts`) et moins la famille `instance` (l'emprise
-- de l'instance, story backlog-territoires-3, D3-1). Profil vide : VM vide.
--
-- `type_zone` porte l'`id_type` (identifiant produit, celui des URL : `m5`, `dep`), jamais le code
-- source (`M5`, `DEP`) : un code GeoNature n'entre pas au cœur du produit. Le libellé de zone vient
-- du contrat (`diffusion.zonage_zone`, D4-4, par sa clé `id_zone`) : ce script ne nomme pas `ref_geo`.
--
-- Mêmes expressions, mêmes filtres que `create_web_mv_protection.sql` (couche de diffusion, grain
-- `departement` exclu, mono-mois, statuts lus par leur code avec `IS NULL OR`, double jointure
-- TaxRef, `cd_ref_sp` sans `COALESCE`). Construite en `_new` par la bascule de
-- `scripts/refresh_all_web_mv.sql`, jamais rafraîchie en place. Lue par les routes
-- `/api/territoires/*` à travers `resolveTerritoireConfig` (`src/lib/territoireConfigServeur.ts`).
-- ============================================================

SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

-- ⛔ `statement_timeout = 0` : le script se joue aussi seul (provisioning, runbook 12), et une base
-- qui impose un délai hérité d'une minute (mesuré sur une instance en service le 2026-09-21) l'arrêterait sur un type
-- de grille fine (M5 : 3,4 millions de lignes estimées, story backlog-territoires-0). Portée SESSION.
SET statement_timeout = 0;

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non.
SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_zonage;

CREATE MATERIALIZED VIEW web.observatoire_zonage AS
WITH types_construits AS (
    SELECT t.id_type, t.code_source
      FROM diffusion.zonage_couverture c
      JOIN diffusion.zonage_type t
          ON  t.code_source = c.code_source
     -- L'emprise de l'instance (famille `instance`) n'est jamais un type servi (D3-1).
     WHERE t.famille <> 'instance'
       -- Les 7 types historiques ont leur VM (D-T7). Bloc égal à `TERRITOIRE_ORDER`.
       AND t.id_type NOT IN (
           -- zonage-historiques:debut
           'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'
           -- zonage-historiques:fin
       )
)
SELECT
    -- Discriminant : l'identifiant produit du type. Une observation dans deux types fait deux lignes.
    tc.id_type                                                             AS type_zone,
    zz.code                                                                AS code_zone,
    zz.libelle                                                             AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    -- cd_ref issu de tref (taxon de référence garanti)
    tref.cd_nom                                                            AS cd_ref,

    -- [20-2 / ADR-20-04] Espèce comptable. ⚠️ PAS DE COALESCE : NULL veut dire « pas une
    -- espèce » (INV-004). Les observations ne bougent pas : un taxon au genre garde sa ligne.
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

    -- Une observation compte UNE fois par zone, exacte ou diluée (même règle que les six zonales).
    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    -- `IS NOT TRUE`, jamais un `NOT` nu : un NULL ne doit pas faire disparaître une diluée du compte.
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

-- ⛔ LA COUCHE DE DIFFUSION, JAMAIS gn_synthese (garde scriptsVmDiffusion.test.ts).
FROM diffusion.obs_zone_publique z

JOIN types_construits tc
    ON  tc.code_source = z.zone_type_code

-- Le libellé et le code de la zone, lus dans le contrat par sa clé : `id_zone` vaut `zone_id_area`
-- dans une génération (D1-3), et la sonde vérifie que le zonage publié est celui de la couche
-- (`zonage_generation`). Une zone publiée porte au moins un lien public (D1-5) : chaque lien trouve
-- sa zone, un lien perdu se voit à `reconciliation_par_type`.
-- ⛔ JAMAIS par `(code_source, code)` seuls : le planificateur estime mal le nombre de liens d'un
-- type venu d'une jointure, et joint alors les zones par un « merge » sur le seul code source, le
-- code en filtre. Mesuré sur herpéto le 2026-10-15 avec M5 (1,6 million de liens, 22 000 mailles) :
-- plus de 25 minutes de bascule, contre 26 s par la clé, comme les VMs historiques joignent
-- `l_areas` par `id_area`. Ne pas ajouter non plus l'égalité des codes à cette jointure : le
-- planificateur en déduit `zz.code_source = t.code_source` et revient au même plan.
JOIN diffusion.zonage_zone zz
    ON  zz.id_zone = z.zone_id_area

-- Double jointure taxref (`docs/sql-geonature.md`), sur le cd_nom SAISI que la couche garde.
JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

-- [20-2 / ADR-20-04] Repli infra-spécifique → espèce, LEFT JOIN 1:1.
LEFT JOIN web.taxref_species_map m
    ON  m.cd_ref = tref.cd_nom

WHERE
    -- Grain `departement` (contenance) exclu, comme les six zonales (D4-9). L'inclure pour DEP et
    -- REG demande d'étendre grain_dilue, grains_signales, la sonde et l'étiquette des listes :
    -- question 2 de la story backlog-territoires-8.
    z.sensi_grain <> 'departement'

    -- Filtre mono-mois : une observation sans mois calendaire fiable n'entre pas.
    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    -- ⚠️ `IS NULL OR`, jamais un `<>` nu : un statut NULL viderait la VM en silence (tenant
    -- INTERREG, 2026-09-08). Un statut non renseigné n'est pas une absence : on le CONSERVE.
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

-- Index (D4-10). ⚠️ Préfixe `idx_ozg_`, pas `idx_oz_` : ce dernier est celui de
-- `observatoire_znieff`, et un nom d'index est unique dans le schéma. Les routes lisent toujours
-- un type (`type_zone = $N`) : le type vient en tête de chaque index. Pas d'index de rang : aucune
-- fiche ne lit cette VM (`indexRangCablage.test.ts` itère sur `TERRITOIRE_ORDER`).
CREATE UNIQUE INDEX idx_ozg_pk
    ON web.observatoire_zonage (type_zone, code_zone, an_obs, mois_obs, cd_ref);
CREATE INDEX idx_ozg_type_cd_ref ON web.observatoire_zonage (type_zone, cd_ref);
CREATE INDEX idx_ozg_type_group1 ON web.observatoire_zonage (type_zone, group1_inpn);

COMMENT ON MATERIALIZED VIEW web.observatoire_zonage IS
    'VM générique des types de territoire nouveaux (story backlog-territoires-4) : une ligne par '
    'type (id_type) / zone / année / mois / taxon (cd_ref), pour les types du profil publiés hors '
    'des 7 historiques. Lit la couche de diffusion et le zonage publié. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

-- ⛔ STATISTIQUES : `CREATE … WITH DATA` laisse la relation sans aucune statistique, et le
-- planner ignore les index jusqu'au prochain autovacuum (story B0, `backlog-perf-index-rang-vms`).
ANALYZE web.observatoire_zonage;
