-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.geom_simplified
-- Géométries précalculées pour les routes /api/*/geojson (detail=low)
-- Grain : (area_type_code, area_code) — une ligne par zone qui porte des données
-- Niveau : tolérance 0.002° (~220m) — couche overview (vue dézoomée accueil).
--          Détail fin (contours nets Cap Biodiversité) servi AU ZOOM par la couche
--          precise (PRECISE_TOLERANCE 0.0001°, story 20-7) — pas payé en charge fixe
--          à chaque atterrissage (story backlog-perf-accueil-payload : payload −60%).
-- High detail (tolérance 0) reste calculé à la volée (usage rare, export)
--
-- Types couverts : COM, ZNIEFF1, ENS, PNR, RNN, EPCI, M10, plus les types génériques de
-- `observatoire_zonage` (story backlog-territoires-4), par leur code source.
--
-- ⛔ LA GRILLE DE MAILLES EST DÉCIDÉE AILLEURS, ET CE FICHIER NE PEUT PAS LA LIRE
--   Source unique : `src/lib/grilleMailles.ts` (`GRILLE_MAILLE_SERVIE`), story B13'
--   `backlog-perf-choix-taille-maille`, décision D7. Ce script n'est pas du TypeScript :
--   la valeur y est forcément recopiée. Changer la grille impose donc de changer LES DEUX,
--   plus `create_web_mv_mailles.sql`.
--   ⚠️ Une divergence entre ce script et le module ne casse RIEN de visible : la carte de
--   fiche rend `200 { features: [] }`, sans erreur et sans log.
--   ⚠️ **La branche historique ne porte que la grille servie** (M10, celle des fiches, qui
--   filtrent par `sqlGrilleMailleServie`) : une bascule de la grille des fiches n'est pas un
--   changement de constante mais une bascule de vue matérialisée (runbook 01, deux instances,
--   miroir `mdv-pipeline`). §F5 de B13'. Les autres grilles (M1, M2, M5, M20, M50) n'entrent
--   ici que comme TYPES DE TERRITOIRE construits, par la branche générique (story
--   backlog-territoires-7), sous leur code source : les fiches ne les lisent jamais.
--   La tolérance de 0.002° (~220 m) est UNIQUE, et sans effet sur une maille : mesuré sur
--   herpéto le 2026-10-15 (mesures/2026-10-15-grilles-herpeto/contours.out), les 767 568
--   mailles des six grilles de ref_geo sont des carrés à 5 sommets, et la simplification n'en
--   change aucune (écart de surface nul sur 100 mailles M1 et 100 M2). Le côté de la plus
--   petite (M1, ~0.009° en latitude) dépasse la tolérance : aucun sommet n'est retiré.
-- ⛔ LES ZONES QUI PORTENT DES DONNÉES, LUES DANS LES VMs ZONALES (story backlog-sensibilite-4,
--   reprise le 2026-10-12). Cette VM ne lit aucune observation : elle filtrait par un EXISTS sur
--   cor_area_synthese, c'est-à-dire sur la source, et publiait comme « ayant des données » une
--   zone qui ne portait que des observations sensibles, des absences ou des invalides. Elle a
--   été un temps pur ref_geo, le filtre passant à la lecture (routes `geojson`, jointure sur la
--   VM zonale par `getTerritoireConfig`) : mais un code qui lit cette VM seule (celui d'avant la
--   story, servi sur biodivhdf le 2026-10-12) affichait alors toutes les communes du référentiel,
--   hors du territoire compris. Le filtre vit donc ICI, sur la VM zonale de chaque type
--   (construite avant elle dans la bascule) ; la jointure des routes reste, redondante.
-- Schéma web (applicatif) — ne modifie pas ref_geo.*
-- ============================================================

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non.
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.geom_simplified;

CREATE MATERIALIZED VIEW web.geom_simplified AS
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
        WHEN 'COM'     THEN EXISTS (SELECT 1 FROM web.observatoire_commune v WHERE v.insee = a.area_code)
        WHEN 'ZNIEFF1' THEN EXISTS (SELECT 1 FROM web.observatoire_znieff v WHERE v.code_zone = a.area_code)
        WHEN 'ENS'     THEN EXISTS (SELECT 1 FROM web.observatoire_ens v WHERE v.code_zone = a.area_code)
        WHEN 'EPCI'    THEN EXISTS (SELECT 1 FROM web.observatoire_epci v WHERE v.code_zone = a.area_code)
        WHEN 'M10'     THEN EXISTS (SELECT 1 FROM web.observatoire_mailles v WHERE v.code_zone = a.area_code)
        ELSE                EXISTS (SELECT 1 FROM web.observatoire_protection v
                                     WHERE v.code_zone = a.area_code AND v.type_zone = bat.type_code)
      END

UNION ALL

-- Les types génériques (story backlog-territoires-4, D4-7), servis par `observatoire_zonage` :
-- une branche À PART, jamais dans le `CASE` ci-dessus (sa branche `ELSE` lirait
-- `observatoire_protection`, et un code générique y prendrait la présence d'un PNR). Les zones
-- viennent du zonage publié (`diffusion.zonage_zone`, géométrie 2154 du contrat), filtrées sur la
-- VM générique par leur `id_type` ; `area_type_code` porte le CODE SOURCE, comme les branches
-- historiques : les routes le lisent par `areaTypeCode` (`resolveTerritoireConfig`). Seuls les
-- types construits ont des lignes dans la VM : ni les historiques ni l'emprise n'entrent ici.
-- Tolérance unique 0.002° (D4-10) : sans effet sur une grille (carrés à 5 sommets, mesure de la
-- story backlog-territoires-7, D7-5) ; aucune tolérance par type n'est donc nécessaire.
SELECT
    zz.code_source                                                        AS area_type_code,
    zz.code                                                               AS area_code,
    zz.libelle                                                            AS area_name,
    ST_AsGeoJSON(
        ST_SimplifyPreserveTopology(ST_Transform(zz.geom, 4326), 0.002)
    )::json                                                               AS geometry_json
FROM diffusion.zonage_zone zz
JOIN diffusion.zonage_type t ON t.code_source = zz.code_source
WHERE EXISTS (SELECT 1 FROM web.observatoire_zonage v
               WHERE v.type_zone = t.id_type AND v.code_zone = zz.code)

ORDER BY area_type_code, area_name;

CREATE UNIQUE INDEX idx_geom_simplified_type_code
    ON web.geom_simplified (area_type_code, area_code);

