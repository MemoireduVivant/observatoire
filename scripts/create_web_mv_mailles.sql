-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- Migration : création de la VM observatoire_mailles
-- Grain : (code_zone, an_obs, mois_obs, cd_ref)
-- Filtre : z.zone_type_code = 'M10' (Mailles 10×10 km) (couche de diffusion)
-- Note : les mailles n'ont pas de nom lisible — area_code = nom_zone
--
-- v2 (2026-04-10) — correctifs suite retour Paul :
--   1. Suppression WHERE date_min IS NOT NULL (contrainte NOT NULL en base)
--   2. Filtre observations mono-mois (exclut les obs historiques "à l'année")
--   3. Exclusion absences + observations invalides/douteuses
--   4. Double jointure taxref → colonnes taxonomiques toujours renseignées
--      même quand seul un synonyme (cd_nom ≠ cd_ref) est observé
--   5. GROUP BY sur clef primaire tref.cd_nom (simplification écriture)
--
-- ⛔ LA GRILLE DE MAILLES EST DÉCIDÉE AILLEURS, ET CE FICHIER NE PEUT PAS LA LIRE
--   Source unique : `src/lib/grilleMailles.ts` (`GRILLE_MAILLE_SERVIE`), story B13'
--   `backlog-perf-choix-taille-maille`, décision D7. Ce script n'est pas du TypeScript :
--   la valeur y est forcément recopiée. Changer la grille impose donc de changer LES DEUX,
--   plus `create_web_mv_geom_simplified.sql`.
--   ⚠️ Une divergence entre ce script et le module ne casse RIEN de visible : la carte de
--   fiche rend `200 { features: [] }`, sans erreur et sans log.
--
-- v3 (2026-10-10, story backlog-sensibilite-4) : lit la couche de diffusion
--   (`diffusion.obs_zone_publique`, docs/diffusion/couche.md), plus jamais gn_synthese :
--   une observation sensible compte dans chaque zone de son unité de diffusion (`diluee`),
--   une observation non diffusée nulle part. Grain inchangé ; colonne nb_obs_diluees.
--   Statuts lus par leur code (plus de CTE nomenc). Construite en `_new` par la bascule de
--   scripts/refresh_all_web_mv.sql, jamais rafraîchie en place.
-- ============================================================

SET max_parallel_workers_per_gather = 0;
SET work_mem = '64MB';

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non.
SET jit = off;

CREATE SCHEMA IF NOT EXISTS web;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_mailles;

CREATE MATERIALIZED VIEW web.observatoire_mailles AS
SELECT
    a.area_code                                                            AS code_zone,
    a.area_code                                                            AS nom_zone,
    EXTRACT(YEAR  FROM z.date_min)::smallint                               AS an_obs,
    EXTRACT(MONTH FROM z.date_min)::smallint                               AS mois_obs,

    -- cd_ref issu de tref (taxon de référence garanti)
    tref.cd_nom                                                            AS cd_ref,

    -- [20-2 / ADR-20-04] Espèce comptable. ⚠️ PAS DE COALESCE : NULL veut dire « pas une
    -- espèce » (taxon au-dessus de l'espèce, absent de web.taxref_species_map), et c'est ce
    -- qui rend juste tout COUNT(DISTINCT cd_ref_sp) en aval (INV-004). Les observations, elles,
    -- ne bougent pas : un taxon au genre garde ses observations et sa ligne.
    m.cd_ref_sp                                                            AS cd_ref_sp,

    -- Colonnes taxonomiques lues directement sur tref (renseignées même pour un synonyme saisi)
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

    -- Une observation compte UNE fois par zone, qu'elle y soit rattachée par sa géométrie
    -- (`exacte`) ou par son unité de diffusion (`diluee`) : « comptée là où elle est listée ».
    COUNT(DISTINCT z.id_synthese)::integer                                 AS nb_obs,
    -- Dont diluées : la part de nb_obs que la zone ne connaît qu'à l'échelle de l'unité de
    -- diffusion (commune, maille). Toujours ≤ nb_obs. Servie par `territoires/synthese` (story
    -- backlog-sensibilite-7 : compteur sous les KPI, mois tramés, mention).
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees,
    -- Dont signalées (story backlog-sensibilite-7) : la part diluée dont l'unité DÉBORDE de la zone
    -- (`unite_contenue` faux). Une unité contenue dans la zone (grain `commune` sur sa commune ou
    -- son EPCI, `maille10` sur sa maille) dit une observation bien faite ici, seulement pas
    -- localisée finement : elle n'est pas signalée. Toujours ≤ nb_obs_diluees. `IS NOT TRUE`, jamais
    -- un `NOT` nu : un NULL ne doit pas faire disparaître une observation diluée du compte.
    (COUNT(DISTINCT z.id_synthese) FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE))::integer AS nb_obs_signalees,
    -- Le grain le plus fin des observations diluées de la ligne (`commune` < `maille5` <
    -- `maille10`), NULL sans dilution : l'étiquette de la liste le cite, l'export le porte.
    (ARRAY['commune', 'maille5', 'maille10'])[
      MIN(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 3 END)
        FILTER (WHERE z.appartenance = 'diluee')
    ]                                                                      AS grain_dilue,
    -- Les grains des observations SIGNALÉES de la ligne (story backlog-diffusion-etiquette-compte),
    -- en masque de bits : `commune` = 1, `maille5` = 2, `maille10` = 4, 0 sans signalée. L'étiquette
    -- de la liste cite le grain réel (« maille 5 ou 10 km ») que `grain_dilue`, le plus fin de
    -- TOUTES les diluées contenues comprises, ne dit pas. Même filtre que nb_obs_signalees (`IS NOT
    -- TRUE`, jamais un `NOT` nu). Un `bit_or` le relit sans perte sur un `GROUP BY` de la route.
    COALESCE(bit_or(CASE z.sensi_grain WHEN 'commune' THEN 1 WHEN 'maille5' THEN 2 WHEN 'maille10' THEN 4 END)
      FILTER (WHERE z.appartenance = 'diluee' AND z.unite_contenue IS NOT TRUE), 0)::smallint AS grains_signales

-- ⛔ LA COUCHE DE DIFFUSION, JAMAIS gn_synthese (story backlog-sensibilite-4, garde
-- scriptsVmDiffusion.test.ts). Une ligne par (observation × zone) où le public peut la voir :
-- par sa géométrie au grain `precis`, sinon diluée à toutes les zones qui partagent une surface
-- avec son unité de diffusion. Une observation non diffusée n'y est pas. docs/diffusion/couche.md.
FROM diffusion.obs_zone_publique z

-- Le nom de la zone : la couche ne porte que son identifiant et son code.
JOIN ref_geo.l_areas a
    ON  a.id_area = z.zone_id_area

-- Double jointure taxref (`docs/sql-geonature.md`), sur le cd_nom SAISI que la couche garde :
--   t    : résout le cd_nom saisi (peut être un synonyme)
--   tref : remonte au taxon de référence (cd_nom = cd_ref), toujours renseigné
JOIN taxonomie.taxref t
    ON  t.cd_nom = z.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

-- [20-2 / ADR-20-04] Repli infra-spécifique → espèce. LEFT JOIN 1:1 (index UNIQUE cd_ref) :
-- un taxon au-dessus de l'espèce garde sa ligne, cd_ref_sp à NULL.
LEFT JOIN web.taxref_species_map m
    ON  m.cd_ref = tref.cd_nom

WHERE
    -- ⛔ 'M10' : la grille servie, recopiée de src/lib/grilleMailles.ts (voir l'en-tête).
    z.zone_type_code = 'M10'

    -- Grain `departement` (contenance) : diffusé au département et à ce qui le contient, jamais
    -- à une zone de cette VM (mesure M2 du 2026-10-07 : aucune ne contient un département).
    -- Une garantie, pas un changement de chiffre ; la sonde de bascule la vérifie.
    AND z.sensi_grain <> 'departement'

    -- Filtre mono-mois : exclut les obs dont la période chevauche plusieurs mois
    -- (ex : obs historiques date_min=01/01, date_max=31/12), sans mois calendaire fiable
    AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

    -- Absences (statut d'observation `No`) et observations douteuses, invalides ou non
    -- évaluables (validation 3, 4, 5), lues par leur CODE : la couche porte les statuts en
    -- texte, plus aucun identifiant de nomenclature n'est résolu ici.
    -- ⚠️ PORTABILITÉ MULTI-TENANT : le test DOIT tolérer un statut NON RENSEIGNÉ. `NULL <> 'No'`
    -- vaut NULL, donc un `<>` nu EXCLUT toute ligne dont la colonne est NULL, et la VM se
    -- construit VIDE, sans erreur ni log (tenant INTERREG, 2026-09-08 : 47 000 observations à
    -- statut NULL, 0 ligne dans les 6 VMs). Un statut non renseigné n'est pas une absence : on
    -- le CONSERVE.
    AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
    AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))

-- Grain : une ligne par (zone × année × mois × taxon_ref)
GROUP BY
    a.area_code,
    EXTRACT(YEAR  FROM z.date_min)::smallint,
    EXTRACT(MONTH FROM z.date_min)::smallint,
    tref.cd_nom,
    -- cd_ref_sp 1:1 avec tref.cd_nom : cardinalité inchangée
    m.cd_ref_sp

WITH DATA;

-- Index unique (requis pour REFRESH CONCURRENTLY)
CREATE UNIQUE INDEX idx_mailles_pk
    ON web.observatoire_mailles (code_zone, an_obs, mois_obs, cd_ref);

-- Index simples
CREATE INDEX idx_mailles_code_zone ON web.observatoire_mailles (code_zone);
CREATE INDEX idx_mailles_cd_ref    ON web.observatoire_mailles (cd_ref);
CREATE INDEX idx_mailles_an_obs    ON web.observatoire_mailles (an_obs);

-- Index de RANG — fiche taxon supra (story B0, `backlog-perf-index-rang-vms`).
-- ⛔ LES MÊMES INDEX, SOUS LES MÊMES NOMS, VIVENT DANS `scripts/add_indexes.sql`
-- (décision D2), qui les applique À CHAUD sur une instance servie. Ils sont ICI
-- parce que ce script fait `DROP + CREATE` : un index déclaré dans le seul
-- `add_indexes.sql` DISPARAÎT au prochain recreate, **en silence**, et la fiche
-- taxon redevient lente sans qu'une ligne de log le dise. C'est le défaut qui
-- vivait déjà en production pour `idx_obs_commune_insee_cdref` et
-- `idx_mailles_famille_zone_obs`. Garde : `src/lib/fiches/__tests__/indexRangCablage.test.ts`.
--
-- Consommé par `/api/taxons/[rang]/[cd_ref]/territoires/` (UNION cross-VM, chaque
-- branche filtre `WHERE {rang} = $1`) et par les routes qui partagent ce périmètre.
-- Mesuré sur `observatoire_commune` le 2026-09-15 : 102 740 buffers → 14 sur une
-- famille de onze observations (7 338×), 9 961 sur le phylum Mollusca (10,3×).
--
-- ⛔ AUCUN index sur `regne`. ⚠️ **La raison n'est PAS la cardinalité**, contrairement
-- à ce qui était écrit ici d'abord (« n_distinct = 2 ⇒ Seq Scan ») : mesuré le
-- 2026-09-15, `regne` porte TROIS valeurs sur 4 des 6 VMs (Animalia 99,99967 %,
-- Plantae, Fungi) quand `pg_stats` en voit 2 — et un index SERAIT choisi pour
-- `Plantae` (0,00026 %). La vraie raison : les deux règnes minoritaires SONT les
-- 15 observations non animales que `perimetre_regnes` existe pour retirer
-- (`docs/admin-config/perimetre-regnes.md`). Un index sur `regne` ne servirait que des
-- fiches que cet observatoire ne veut pas servir. ⛔ Cette raison-là, elle, ne tient
-- PAS sur une instance FLORE : rouvrir alors ici, et non par tenant (item `B0-3`).
--
-- ⛔ PAS de `idx_mailles_famille` : `idx_mailles_famille_zone_obs` ci-dessous porte
-- déjà `famille` en colonne de TÊTE et sert la même clause. Un second index sur la
-- même tête serait du poids mort dans chaque `REFRESH`.
-- ⚠️ CET INDEX COUVRANT VIVAIT EN BASE ET DANS `add_indexes.sql` (index 4), MAIS PAS
-- ICI : posé par `prep-postepic9-1`, il aurait été perdu au premier recreate de cette
-- VM. Rapatrié par B0 — c'est la moitié du drift F1 qui tombe dans son périmètre
-- (l'autre, `idx_obs_commune_insee_cdref`, n'est pas un index de rang et reste son
-- propre item de `deferred-work.md`).
CREATE INDEX idx_mailles_phylum ON web.observatoire_mailles (phylum);
CREATE INDEX idx_mailles_classe ON web.observatoire_mailles (classe);
CREATE INDEX idx_mailles_ordre  ON web.observatoire_mailles (ordre);
CREATE INDEX idx_mailles_famille_zone_obs ON web.observatoire_mailles (famille, code_zone, nb_obs);

COMMENT ON MATERIALIZED VIEW web.observatoire_mailles IS
    'Agrégation des observations par maille 10×10 km (M10) / année / mois / taxon (cd_ref). '
    'nom_zone = area_code (le code est le nom pour les mailles). '
    'v4 : lit la couche de diffusion (obs_zone_publique), nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales ; double jointure taxref, filtre mono-mois, '
    'exclusion absences et statuts invalides/douteux. '
    'Rafraîchir : scripts/refresh_all_web_mv.sql (bascule en _new, jamais en place).';

-- ⛔ STATISTIQUES — SANS ELLES, LES INDEX CI-DESSUS EXISTENT ET NE SONT PAS CHOISIS.
-- Story B0 (`backlog-perf-index-rang-vms`, décision D3), ajouté en revue de code le
-- 2026-09-15. `refresh_all_web_mv.sql` porte le même `ANALYZE` pour le chemin du
-- REFRESH ; il manquait ICI, sur le chemin du `DROP + CREATE`, qui est le PIRE des
-- deux : un `CREATE MATERIALIZED VIEW ... WITH DATA` laisse la relation avec AUCUNE
-- statistique, là où un `REFRESH` en laisse au moins des périmées. Les 4 index
-- viennent d'être posés et le planner les ignore jusqu'au prochain passage de
-- l'autovacuum — dont cette même story a mesuré l'irrégularité (`last_analyze` NULL
-- sur 5 VMs sur 6 le 2026-09-15). ⛔ Et l'échec est MUET : la vue est correcte, les
-- index sont là, `pg_indexes` les montre, seule la fiche taxon est lente.
-- ⚠️ Ce chemin est réellement emprunté : `scripts/rebuild_vms_cd_ref_sp.ts` rejoue ce
-- fichier verbatim (tenant INTERREG, `scripts/import-cap-biodiversite/vms.sh`).
ANALYZE web.observatoire_mailles;
