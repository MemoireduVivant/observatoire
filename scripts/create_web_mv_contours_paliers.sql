-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.contours_paliers, les contours des zones pré-généralisés par palier de zoom
-- (story backlog-contours-1-fabrication-paliers, décisions D1-1 à D1-12 ; cadrage
-- backlog-contours-cadrage.md, D-C1 à D-C6).
-- Grain : (area_type_code, area_code, palier). Géométrie en EPSG:3857, l'unité des tuiles.
--
-- Un jeu de contours par zoom entier (les paliers), pour la route de tuiles vectorielles de la
-- story backlog-contours-3 : à chaque zoom, un dessin juste au pixel près, sans interstice entre
-- deux voisines, sans calcul à la volée (`ST_AsMVTGeom` ne généralise pas, il aligne sur la grille
-- de la tuile). Rien ne lit cette VM avant la story 3 ; `geom_simplified` reste (routes GeoJSON,
-- mailles des fiches).
--
-- LES PALIERS. Au zoom MapLibre z, un pixel CSS vaut 78271.517 / 2^z unités EPSG:3857, quelle que
-- soit la latitude (tuiles de 512 px) ; un pixel physique retina en vaut la moitié. La tolérance du
-- palier z est k × 78271.517 / 2^z. Le critère (D-C1) porte sur l'écart MESURÉ, jamais sur ce
-- paramètre : l'écart p95 entre contour brut et contour servi reste sous un pixel physique retina,
-- 0,5 × 78271.517 / 2^z, pour chaque palier et chaque type ; mesuré zone par zone (Hausdorff) pour
-- les petites zones, sommet par sommet pour les grandes (décision du 2026-10-20, voir l'assertion).
-- k et les bornes sont calibrés sur herpéto (mesures/2026-10-20-contours-paliers-herpeto) et ÉCRITS
-- UNE SEULE FOIS, dans la CTE `paliers` ci-dessous ; l'assertion de fin les relit dans la VM.
--
-- LA MÉTHODE, décidée par la donnée à chaque fabrication (D-C5) : un type dont au plus 1 % des
-- zones ont un bord fautif (`ST_CoverageInvalidEdges`, tolérance 1 unité 3857) forme un pavage et
-- se simplifie en couverture (`ST_CoverageSimplify` sur le type entier : deux voisines gardent le
-- même bord, aucun fil blanc) ; sinon (ENS, ZNIEFF, SCOT qui se chevauchent), zone par zone
-- (`ST_SimplifyPreserveTopology`, même tolérance). La valeur est écrite dans `methode`.
--
-- ⛔ TOUTES LES ZONES DES TYPES SERVIS, PAS SEULEMENT CELLES QUI PORTENT DES DONNÉES (D1-2).
--   Un pavage se simplifie ENTIER : simplifier les seules zones observées changerait le tracé d'une
--   frontière selon le réglage `zones_affichees`, et le mode `referentiel` montre les zones vides.
--   Un type historique est servi si sa VM zonale (`_new` pendant la bascule) a au moins une ligne ;
--   un type générique, s'il a des lignes dans `observatoire_zonage`. Le filtrage (présence,
--   emprise, zones vides) vit dans la route. ⚠️ `ST_CoverageSimplify` est une fonction fenêtre :
--   le `WHERE` s'applique AVANT elle, et un filtre sur les zones changerait le pavage simplifié.
--   Seul le filtre sur la méthode, qui retient ou écarte un type entier, la précède.
--
-- ⛔ SRID 0. `ST_CoverageSimplify` et `ST_CoverageInvalidEdges` rendent un SRID 0 (mesuré) :
--   `ST_SetSRID(…, 3857)` les suit toujours. Ordre (D1-6) : transformation, simplification, SRID,
--   `ST_Multi`. Ni GeoJSON ni arrondi : la route encode en MVT.
--
-- `id_tuile` (D1-12, verdict du spike backlog-contours-2) : un entier unique par zone dans son type,
-- le même à tous les paliers, rang dense du code. MapLibre peint par identifiant numérique : deux
-- codes texte de même image (`'01001'` et `'1001'`) se repeindraient l'un l'autre en silence. Le
-- rang ne dépend que des codes (collation "C") ; il peut changer d'une bascule à l'autre si
-- l'ensemble des codes change, d'où la table code ↔ entier servie sous la version des tuiles (D-C8).
--
-- L'assertion de fin (D1-8) REFUSE la VM : complétude, géométries, id_tuile, aucun défaut nouveau
-- dans un pavage, écart au pixel sur un échantillon déterministe. Dans la bascule
-- (`scripts/refresh_all_web_mv.sql`), elle lit la `_new` et arrête le passage avant tout renommage :
-- les VMs servies restent en place. ⛔ Seul, ce script se joue sous `psql -1 -v ON_ERROR_STOP=1`,
-- sinon le `DROP` et le `CREATE` sont validés avant que l'assertion ne lève.
--
-- Construite en `_new` par la bascule (après `geom_simplified`, car le choix des types lit les VMs
-- zonales et la VM générique), jamais rafraîchie en place. Droits : scripts/roles/matrice_privileges.json.
-- ⛔ Jamais dans HEALTH_EXPECTED_VMS (INV-005) : son absence fait retomber la route de la story 3
-- sur le chemin GeoJSON (D-C11).
-- Schéma web (applicatif) : ne modifie ni ref_geo.* ni diffusion.*
-- ============================================================

-- ⛔ `jit = off` : sur un serveur où le code compilé de PostGIS est cassé, un plan dont le coût dépasse le
-- seuil JIT fait tomber la session en FATAL. Le pool applicatif est protégé, les scripts non.
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.contours_paliers;

CREATE MATERIALIZED VIEW web.contours_paliers AS
WITH
-- ⛔ LES PALIERS ET k : ICI, ET NULLE PART AILLEURS (D1-3). Tolérance du palier z, en unités 3857 :
-- k × 78271.517 / 2^z, k pixel CSS au zoom z. Calibré sur herpéto le 2026-10-20 :
--   k = 0.3 : le p95 par zone des communes atteint au pire 0,95 de la cible (palier 7), celui par
--     sommet des départements et régions 0,39 ; aucun défaut nouveau. k = 0.25 en créait deux au
--     palier 6 (44010, 44049) : plus petit n'est pas plus sûr.
--   paliers 3 à 12 : au-delà, MapLibre surzoome la tuile 12, qui doit donc rester le contour brut
--     (99,9 % des sommets des communes gardés, p95 nul) ; la tuile 11 (p95 9,0) dépasserait déjà la
--     cible du zoom 13 (4,8).
paliers AS (
  SELECT z::smallint AS palier, 0.3 * 78271.517 / 2 ^ z AS tolerance
    FROM generate_series(3, 12) AS z
),
-- Les types historiques servis : ceux dont la VM zonale porte au moins une ligne.
servis AS (
  SELECT type_code FROM (VALUES
    ('COM', EXISTS (SELECT 1 FROM web.observatoire_commune)),
    ('ZNIEFF1', EXISTS (SELECT 1 FROM web.observatoire_znieff)),
    ('ENS', EXISTS (SELECT 1 FROM web.observatoire_ens)),
    ('PNR', EXISTS (SELECT 1 FROM web.observatoire_protection WHERE type_zone = 'PNR')),
    ('RNN', EXISTS (SELECT 1 FROM web.observatoire_protection WHERE type_zone = 'RNN')),
    ('EPCI', EXISTS (SELECT 1 FROM web.observatoire_epci)),
    ('M10', EXISTS (SELECT 1 FROM web.observatoire_mailles))
  ) AS h (type_code, servi)
   WHERE servi
),
-- Toutes les zones des types servis, en 3857. Les types génériques viennent du zonage publié
-- (`diffusion.zonage_zone`, géométrie du contrat), sous leur code source, comme `geom_simplified`.
source AS (
  SELECT b.type_code AS area_type_code, a.area_code, ST_Transform(a.geom, 3857) AS geom
    FROM ref_geo.l_areas a
    JOIN ref_geo.bib_areas_types b ON b.id_type = a.id_type
   WHERE b.type_code IN (SELECT type_code FROM servis)
  UNION ALL
  SELECT zz.code_source, zz.code, ST_Transform(zz.geom, 3857)
    FROM diffusion.zonage_zone zz
    JOIN diffusion.zonage_type t ON t.code_source = zz.code_source
   WHERE EXISTS (SELECT 1 FROM web.observatoire_zonage v WHERE v.type_zone = t.id_type)
),
-- Le rang de chaque zone dans son type (D1-12), et ses bords fautifs dans le type entier (D1-4).
rangees AS (
  SELECT area_type_code, area_code, geom,
         dense_rank() OVER (PARTITION BY area_type_code ORDER BY area_code COLLATE "C")::integer AS id_tuile,
         ST_CoverageInvalidEdges(geom, 1) OVER (PARTITION BY area_type_code) IS NOT NULL AS fautive
    FROM source
),
-- La part des zones fautives du type ; la méthode en découle dans `zones`. ⚠️ Pas de `count(…) AS`
-- ici ni dans l'assertion : la concordance (scripts/concordance/anneau1.ts) prend tout alias d'un
-- agrégat de comptage d'un `create_web_mv*.sql` pour une colonne servie, et accuserait à tort les
-- routes qui écrivent ce mot (`methode`, que la route de tuiles lira ; `n`, que l'admin écrit).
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
-- ⛔ L'ORDRE DES LIGNES CHANGE LE RÉSULTAT. `ST_CoverageSimplify` ne trie pas son entrée : sur
-- herpéto, au palier 6, l'ordre du parcours créait un bord non apparié à l'isthme du Croisic (44010,
-- 44049), l'ordre inverse non (2026-10-20). Fixé par le code, il rend la fabrication reproductible
-- (deux passes identiques sur les 10 paliers) ; le cadre couvre toute la partition.
couverture AS (
  SELECT z.area_type_code, z.area_code, p.palier, z.id_tuile, z.methode, z.fautive,
         ST_SetSRID(ST_CoverageSimplify(z.geom, p.tolerance) OVER (
           PARTITION BY z.area_type_code, p.palier ORDER BY z.area_code COLLATE "C"
           ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING), 3857) AS geom
    FROM zones z CROSS JOIN paliers p
   WHERE z.methode = 'couverture'
),
-- Les bords fautifs du pavage simplifié (D1-5). Une zone saine en entrée et fautive en sortie est
-- recollée à ses voisines (`ST_Snap` à 1 unité 3857) : décision du 2026-10-20, la branche
-- (b) de D1-5 étendue aux défauts que la simplification crée (le Croisic : un segment non apparié,
-- d'aire et d'écart nuls, réparé ainsi). Une zone déjà fautive en entrée (Crespin, 59160) n'est pas
-- touchée. L'assertion revérifie : un défaut qui resterait refuse la VM.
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
    -- ⛔ ZONE PAR ZONE, LA SIMPLIFICATION PEUT CASSER UN CONTOUR VALIDE (story backlog-contours-6,
    -- décision du 2026-10-21). `ST_SimplifyPreserveTopology` garde chaque anneau valide,
    -- pas leur relation : sur une base réelle, 317 contours d'ENS, ZNIEFF1 et SCEN sortaient avec un trou hors
    -- de son contour ou des parties emboîtées, et un ENS de 76 m² (ens62_1447) sortait vide jusqu'au
    -- palier 11. Un contour cassé est réparé (`method=structure`) : tracé identique au simplifié
    -- (Hausdorff nul au p95), seule la règle de remplissage se fixe. Réparé mais vide (zone plus petite
    -- que la tolérance) : la géométrie source, réparée elle aussi, invisible à ce zoom et légère.
    -- Un contour valide n'est jamais touché. L'assertion revérifie validité et non-vacuité.
    -- ⛔ `OFFSET 0` : UNE SEULE ÉVALUATION de la simplification par zone et par palier. Elle n'est pas
    -- déterministe (S59167, une SCEN mesurée : deux résultats en cinq appels identiques, l'un valide,
    -- l'autre non ; mesuré le 2026-10-21). Sans lui, le planificateur déplie le LATERAL et le CASE
    -- recalcule : il testait une variante valide et servait l'autre. Corollaire : deux fabrications
    -- peuvent différer sur une zone `polygone` ; chacune passe l'assertion. Les pavages ne sont pas
    -- concernés (empreinte d'herpéto identique).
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

CREATE UNIQUE INDEX idx_contours_paliers_grain
    ON web.contours_paliers (area_type_code, area_code, palier);
CREATE INDEX idx_contours_paliers_geom
    ON web.contours_paliers USING gist (geom);

-- ─── ⛔ Assertion de fabrication (D1-8), BRUYANTE, jamais un avertissement ─────────────────
-- Cinq mensonges que la VM pourrait servir sans erreur SQL : une zone absente d'un palier (un trou
-- dans la carte), une géométrie vide, invalide ou hors 3857, deux zones sous le même id_tuile (elles
-- se repeindraient l'une l'autre), un fil blanc né de la simplification d'un pavage, un écart au
-- contour brut visible à l'écran. Le script échoue ; dans la bascule, les VMs servies restent.
-- Les zones source sont relues ici par la règle de D1-2, réécrite : la complétude compare la VM à
-- une seconde lecture, pas à elle-même.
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
   WHERE (b.type_code = 'COM' AND EXISTS (SELECT 1 FROM web.observatoire_commune))
      OR (b.type_code = 'ZNIEFF1' AND EXISTS (SELECT 1 FROM web.observatoire_znieff))
      OR (b.type_code = 'ENS' AND EXISTS (SELECT 1 FROM web.observatoire_ens))
      OR (b.type_code IN ('PNR', 'RNN') AND EXISTS (SELECT 1 FROM web.observatoire_protection v WHERE v.type_zone = b.type_code))
      OR (b.type_code = 'EPCI' AND EXISTS (SELECT 1 FROM web.observatoire_epci))
      OR (b.type_code = 'M10' AND EXISTS (SELECT 1 FROM web.observatoire_mailles))
  UNION ALL
  SELECT zz.code_source, zz.code, ST_Transform(zz.geom, 3857)
    FROM diffusion.zonage_zone zz
    JOIN diffusion.zonage_type t ON t.code_source = zz.code_source
   WHERE EXISTS (SELECT 1 FROM web.observatoire_zonage v WHERE v.type_zone = t.id_type);

  -- 1. Complétude : chaque zone source à chaque palier, et rien d'autre.
  SELECT count(*), string_agg(x.area_type_code || ' ' || coalesce(x.palier::text, '?') || ' : ' || x.manque_completude, ', ')
    INTO v_n, v_det
    FROM (
      SELECT s.area_type_code, p.palier, count(*) - count(c.area_code) || ' zone(s) absente(s)' AS manque_completude
        FROM contours_source s
        CROSS JOIN (SELECT DISTINCT palier FROM web.contours_paliers) p
        LEFT JOIN web.contours_paliers c ON c.area_type_code = s.area_type_code AND c.area_code = s.area_code AND c.palier = p.palier
       GROUP BY s.area_type_code, p.palier
      HAVING count(c.area_code) < count(*)
      UNION ALL
      SELECT c.area_type_code, NULL, count(*) || ' ligne(s) hors des zones source'
        FROM web.contours_paliers c
       WHERE NOT EXISTS (SELECT 1 FROM contours_source s WHERE s.area_type_code = c.area_type_code AND s.area_code = c.area_code)
       GROUP BY c.area_type_code
      UNION ALL
      SELECT 'tous types', NULL, 'aucun palier alors que ' || count(*) || ' zone(s) source'
        FROM contours_source
      HAVING count(*) > 0 AND NOT EXISTS (SELECT 1 FROM web.contours_paliers)
    ) x;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, complétude : %.', v_det;
  END IF;

  -- 2. Géométries : non vides, valides, une seule méthode par type.
  SELECT count(*), string_agg(DISTINCT area_type_code || ' z' || palier, ', ')
    INTO v_n, v_det
    FROM web.contours_paliers
   WHERE geom IS NULL OR ST_IsEmpty(geom) OR NOT ST_IsValid(geom);
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, géométrie : % contour(s) vide(s) ou invalide(s) (%).', v_n, v_det;
  END IF;
  SELECT count(*), string_agg(area_type_code, ', ') INTO v_n, v_det
    FROM (SELECT area_type_code FROM web.contours_paliers GROUP BY 1 HAVING count(DISTINCT methode) > 1) x;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, géométrie : plusieurs méthodes pour un même type (%).', v_det;
  END IF;

  -- 3. id_tuile (D1-12) : un couple (type, id_tuile) ne désigne qu'une zone, une zone n'a qu'un id_tuile.
  SELECT count(*), string_agg(area_type_code || ':' || cle, ', ') INTO v_n, v_det
    FROM (
      SELECT area_type_code, id_tuile::text AS cle FROM web.contours_paliers GROUP BY 1, id_tuile HAVING count(DISTINCT area_code) > 1
      UNION ALL
      SELECT area_type_code, area_code FROM web.contours_paliers GROUP BY 1, area_code HAVING count(DISTINCT id_tuile) > 1
    ) x;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, id_tuile : % collision(s) (%).', v_n, left(v_det, 500);
  END IF;

  -- 4. Aucun défaut nouveau dans un pavage (D1-5) : pour chaque type en couverture et chaque
  -- palier, zones fautives en sortie ≤ zones fautives en entrée.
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
                FROM web.contours_paliers WHERE methode = 'couverture') o
       GROUP BY o.area_type_code, o.palier
    ) x
   WHERE x.fautives_sortie > x.fautives_entree;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'contours_paliers, défauts nouveaux : % (D1-5 : recoller les zones fautives à leurs voisines, ou à trancher avec le mainteneur de l''instance).', v_det;
  END IF;

  -- 5. Écart au pixel (D-C1, D1-9) : p95 ≤ 0,5 × 78271.517 / 2^z, par type et palier, sur les zones
  -- fautives en entrée et celles dont le hachage du code tombe à 0 modulo 20. Le p95, jamais le max :
  -- une pointe d'aire nulle coupée (chenal de l'Aa) donne un maximum trompeur.
  -- ⛔ DEUX MESURES, décision du 2026-10-20 (critère « hybride ») :
  --   • zone par zone : le p95 des distances de Hausdorff des zones, pour les zones de 2 000 sommets
  --     au plus, quand le type en compte au moins 20 dans l'échantillon (communes, mailles) ;
  --   • sommet par sommet : le p95 des distances de chaque sommet brut à son contour simplifié, pour
  --     toutes les autres (départements, régions, grands parcs). Le Hausdorff d'une région de 130 000
  --     sommets est un maximum : sur herpéto, à k = 0,3, DEP et REG y dépassaient la cible de 1,2 à
  --     7,5 fois à cause de digues et de chaussées coupées (Passage du Gois, digue de Cherbourg, port
  --     d'Antifer : 0,6 à 2 px² d'écart), quand 99 % de leurs sommets restaient sous la cible. Moins
  --     de 20 zones, un p95 « par zone » n'est plus qu'un maximum : leurs sommets rejoignent l'autre mesure.
  -- ⚠️ Le Hausdorff discret de GEOS est quadratique : 48 s pour le seul département 29 au palier 12,
  -- une heure et demie estimée pour la Bretagne (421 118 sommets ; mesure du 2026-10-20). La distance
  -- d'un sommet se cherche donc par index spatial des segments (KNN), coût linéaire ; sa valeur est
  -- celle de GEOS, les sommets simplifiés étant un sous-ensemble des sommets bruts.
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
    JOIN web.contours_paliers c ON c.area_type_code = e.area_type_code AND c.area_code = e.area_code
   WHERE NOT e.au_sommet
   GROUP BY c.area_type_code, c.palier;
  FOR v_palier IN SELECT DISTINCT palier FROM web.contours_paliers WHERE EXISTS (SELECT 1 FROM contours_echantillon WHERE au_sommet) LOOP
    CREATE TEMP TABLE contours_segments ON COMMIT DROP AS
    SELECT c.area_type_code, c.area_code, (ST_DumpSegments(ST_Boundary(c.geom))).geom AS g
      FROM contours_echantillon e
      JOIN web.contours_paliers c ON c.area_type_code = e.area_type_code AND c.area_code = e.area_code
     WHERE e.au_sommet AND c.palier = v_palier;
    -- Index NOMMÉ : la bascule (scripts/vms/bascule.ts) lit le mot qui suit `CREATE INDEX` comme un nom.
    CREATE INDEX contours_segments_g ON contours_segments USING gist (g);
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

ANALYZE web.contours_paliers;
