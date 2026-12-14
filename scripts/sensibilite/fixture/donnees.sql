-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture F-diff, données (story backlog-sensibilite-2, AC3).
--
-- Joué après `schema_min.sql` par `scripts/sensibilite/harnais_fixture.ts`, sur `sensi_fixture`.
-- Chaque cas porte un en-tête `-- CAS-nn` ; le catalogue (`catalogue-des-cas.md`) en a une ligne
-- par cas, les attendus (`attendus.json`) une entrée par observation. Un test vérifie que les
-- trois listes de cas sont égales.
--
-- Territoire jouet, Lambert 93 (EPSG:2154), coordonnées entières en mètres. Origine
-- (600000, 6900000) ; ci-dessous, « (x, y) km » veut dire (600000 + x·1000, 6900000 + y·1000).
--
--   y=20 ┌──────────────── C ───────────────┬──────── D ────────┬ - - - - ┐
--        │                                  │                   │  aucune │
--   y=12 ├───────── A ───┬────── B ─────────┤                   │ commune │
--        │               │  ZNIEFF (6..10,  │                   │         │
--        │               │   4..8) à cheval │                   │         │
--   y=0  └───────────────┴──────────────────┴───────────────────┴ - - - - ┘
--       x=0             x=8               x=20                x=32      x=40
--        └──────── département J1 ──────────┴──── département J2 ────────┘
--
-- - Communes A (0..8, 0..12), B (8..20, 0..12), C (0..20, 12..20), D (20..32, 0..20) ;
--   aucune commune sur x de 32 à 40 (mer, étranger).
-- - EPCI = A ∪ B. ZNIEFF de type 1 à cheval sur A et B.
-- - Mailles 10 km : 8 cellules alignées sur la grille INPN, x de 0 à 40, y de 0 à 20.
-- - Mailles 5 km : 16 cellules, emboîtées dans les M10, SUR LE SEUL DÉPARTEMENT J1. Le
--   département J2 n'a pas de M5 : c'est la variante « sans M5 » (une instance qui n'a pas
--   chargé cette grille).
-- - Au nord-est, loin de toute unité de diffusion des cas 01 à 27 (story 4) : un ENS dans D
--   (21..24, 17..19), un PNR (28..38, 11..19) à cheval sur D et la bande sans commune, et une
--   RNN (30..34, 12..16) dans le PNR.
-- - Grilles M1, M2, M20 et M50 (story backlog-sensibilite-5b), seulement les cellules qu'il faut
--   pour éprouver la règle de grille (D-R15b : une observation n'apparaît jamais dans une grille
--   plus fine que son grain) : une M1 (3..4, 3..4) et une M2 (2..4, 2..4) qui contiennent le point
--   du cas 01 dans A, une M1 (12..13, 1..2) et une M2 (12..14, 0..2) dans B et dans la maille 5 km
--   du cas 03 ; deux M20 (J1 et J2) et une M50 qui couvrent tout le territoire.
--
-- Pièges délibérés :
-- - `id_nomenclature` adverses : chaque code de sensibilité a un identifiant différent de la
--   base de démo, et pris parmi ceux de la démo pour un AUTRE code (`0` porte ici l'id du `4`
--   de la démo, `4` celui du `0`). `1b` a le plus petit id, plus petit que celui de `0`. Un
--   `= 67` en dur diffuserait un niveau 4 au point.
-- - Un autre type de nomenclature (`STATUT_BIO`) réutilise les codes `0`, `1`, `2` : une jointure
--   par `cd_nomenclature` sans filtre de type double les lignes.
-- - Un code `5`, inventé, que la correspondance ne connaît pas.
-- - Les statuts d'observation et de validation (story 4) ont eux aussi des identifiants sans
--   ordre lisible ; les VMs les lisent par leur code, la couche aussi.
-- - Zones nommées par `(type_code, area_code)` dans les attendus ; les `id_area` ne sont que des
--   clés internes, sans ordre lisible.
-- - Taxons fictifs, plage réservée à partir de 9 000 001 (TaxRef ne l'atteint pas). Le synonyme
--   9 000 013 n'a ni règne ni groupe, comme un synonyme pur de TaxRef.
-- - Les champs qui localisent (lieu-dit, altitude, commentaire, observateurs, identifiant de la
--   source) sont TOUS remplis : la couche doit les vider hors du grain `precis`.

-- ── Paramètres ───────────────────────────────────────────────────────────────────────────────

INSERT INTO fixture.parametres (date_reference) VALUES ('2026-06-15');

-- ── Nomenclatures ────────────────────────────────────────────────────────────────────────────

INSERT INTO ref_nomenclatures.bib_nomenclatures_types (id_type, mnemonique, label_default, label_fr) VALUES
  (16, 'SENSIBILITE', 'Niveaux de sensibilité', 'Niveaux de sensibilité'),
  (13, 'STATUT_BIO', 'Statut biologique', 'Statut biologique'),
  (18, 'STATUT_OBS', 'Statut d''observation', 'Statut d''observation'),
  (101, 'STATUT_VALID', 'Statut de validation', 'Statut de validation');

INSERT INTO ref_nomenclatures.t_nomenclatures
  (id_nomenclature, id_type, cd_nomenclature, mnemonique, label_default, label_fr, statut, active) VALUES
  (71,   16, '0',  'Non sensible', 'Non sensible - Diffusion précise', 'Non sensible - Diffusion précise', 'Validé', true),
  (69,   16, '1',  'Commune', 'Sensible - Diffusion à la Commune ou Znieff', 'Sensible - Diffusion à la Commune ou Znieff', 'Validé', true),
  (3,    16, '1b', 'Maille 5', 'Sensible - Diffusion à la maille 5km', 'Sensible - Diffusion à la maille 5km', 'Non validé', true),
  (68,   16, '2',  'Maille 10', 'Sensible - Diffusion à la maille 10km', 'Sensible - Diffusion à la maille 10km', 'Validé', true),
  (1002, 16, '3',  'Département', 'Sensible - Diffusion au département', 'Sensible - Diffusion au département', 'Validé', true),
  (67,   16, '4',  'Aucune diffusion', 'Sensible - Aucune diffusion', 'Sensible - Aucune diffusion', 'Validé', true),
  (70,   16, '5',  'Inventé', 'Niveau inventé par la fixture', 'Niveau inventé par la fixture', 'Non validé', true),
  (2,    13, '0',  'Inconnu', 'Inconnu', 'Inconnu', 'Validé', true),
  (1,    13, '1',  'Non renseigné', 'Non renseigné', 'Non renseigné', 'Validé', true),
  (4,    13, '2',  'Non Déterminé', 'Non Déterminé', 'Non Déterminé', 'Validé', true),
  (91,   18, 'Pr', 'Présent', 'Présent', 'Présent', 'Validé', true),
  (90,   18, 'No', 'Non observé', 'Non observé', 'Non observé', 'Validé', true),
  (93,   101, '1', 'Certain - très probable', 'Certain - très probable', 'Certain - très probable', 'Validé', true),
  (92,   101, '4', 'Invalide', 'Invalide', 'Invalide', 'Validé', true);

-- ── Taxons fictifs ───────────────────────────────────────────────────────────────────────────

-- Rangs et `nom_complet` : lus par les VMs (story 4). `cd_sup` vide : chaque espèce est son propre
-- représentant dans `web.taxref_species_map`. 9 000 006 est une plante : le périmètre de règnes
-- s'applique à la lecture, jamais à la fabrication des VMs.
INSERT INTO taxonomie.taxref
  (cd_nom, id_rang, regne, phylum, classe, ordre, famille, cd_taxsup, cd_sup, cd_ref, lb_nom, nom_complet, nom_valide, nom_vern, group1_inpn, group2_inpn) VALUES
  (9000001, 'ES', 'Animalia', 'Chordata', 'Mammalia', 'Jouetiformes', 'Jouetidae', NULL, NULL, 9000001, 'Jouetus unus', 'Jouetus unus Fixture, 2026', 'Jouetus unus', 'Taxon jouet un', 'Chordés', 'Mammifères'),
  (9000002, 'ES', 'Animalia', 'Chordata', 'Mammalia', 'Jouetiformes', 'Jouetidae', NULL, NULL, 9000002, 'Jouetus duo', 'Jouetus duo Fixture, 2026', 'Jouetus duo', 'Taxon jouet deux', 'Chordés', 'Mammifères'),
  (9000003, 'ES', 'Animalia', 'Chordata', 'Aves', 'Avijouetiformes', 'Avijouetidae', NULL, NULL, 9000003, 'Jouetus tres', 'Jouetus tres Fixture, 2026', 'Jouetus tres', 'Taxon jouet trois', 'Chordés', 'Oiseaux'),
  (9000013, 'ES', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 9000003, 'Jouetus tertius', NULL, 'Jouetus tres', NULL, NULL, NULL),
  (9000004, 'ES', 'Animalia', 'Chordata', 'Mammalia', 'Jouetiformes', 'Jouetidae', NULL, NULL, 9000004, 'Jouetus quattuor', 'Jouetus quattuor Fixture, 2026', 'Jouetus quattuor', 'Taxon jouet quatre', 'Chordés', 'Mammifères'),
  (9000005, 'ES', 'Animalia', 'Chordata', 'Mammalia', 'Jouetiformes', 'Jouetidae', NULL, NULL, 9000005, 'Jouetus quinque', 'Jouetus quinque Fixture, 2026', 'Jouetus quinque', 'Taxon jouet cinq', 'Chordés', 'Mammifères'),
  (9000006, 'ES', 'Plantae', 'Tracheophyta', 'Magnoliopsida', 'Jouetales', 'Jouetaceae', NULL, NULL, 9000006, 'Plantula jouetensis', 'Plantula jouetensis Fixture, 2026', 'Plantula jouetensis', 'Plante jouet', 'Trachéophytes', 'Angiospermes');

-- ── Territoire ───────────────────────────────────────────────────────────────────────────────

INSERT INTO ref_geo.bib_areas_types (id_type, type_name, type_code) VALUES
  (25, 'Communes', 'COM'),
  (26, 'Départements', 'DEP'),
  (27, 'Etablissements de coopération inter-communale', 'EPCI'),
  (28, 'ZNIEFF1', 'ZNIEFF1'),
  (29, 'Mailles 5*5', 'M5'),
  (30, 'Mailles 10*10', 'M10'),
  (31, 'Espaces naturels sensibles', 'ENS'),
  (32, 'Parcs naturels régionaux', 'PNR'),
  (33, 'Réserves naturelles nationales', 'RNN'),
  (34, 'Mailles 1*1', 'M1'),
  (35, 'Mailles 2*2', 'M2'),
  (36, 'Mailles 20*20', 'M20'),
  (37, 'Mailles 50*50', 'M50');

INSERT INTO ref_geo.l_areas (id_area, id_type, area_name, area_code, geom, enable) VALUES
  (101, 26, 'Département jouet Ouest', 'J1', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,620000 6900000,620000 6920000,600000 6920000,600000 6900000)))', 2154), true),
  (102, 26, 'Département jouet Est', 'J2', ST_GeomFromText('MULTIPOLYGON(((620000 6900000,640000 6900000,640000 6920000,620000 6920000,620000 6900000)))', 2154), true),
  (201, 25, 'Commune A', 'J0001', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,608000 6900000,608000 6912000,600000 6912000,600000 6900000)))', 2154), true),
  (202, 25, 'Commune B', 'J0002', ST_GeomFromText('MULTIPOLYGON(((608000 6900000,620000 6900000,620000 6912000,608000 6912000,608000 6900000)))', 2154), true),
  (203, 25, 'Commune C', 'J0003', ST_GeomFromText('MULTIPOLYGON(((600000 6912000,620000 6912000,620000 6920000,600000 6920000,600000 6912000)))', 2154), true),
  (204, 25, 'Commune D', 'J0004', ST_GeomFromText('MULTIPOLYGON(((620000 6900000,632000 6900000,632000 6920000,620000 6920000,620000 6900000)))', 2154), true),
  (211, 27, 'EPCI jouet', 'J-EPCI-1', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,620000 6900000,620000 6912000,600000 6912000,600000 6900000)))', 2154), true),
  (221, 28, 'ZNIEFF jouet à cheval', 'J-ZN-1', ST_GeomFromText('MULTIPOLYGON(((606000 6904000,610000 6904000,610000 6908000,606000 6908000,606000 6904000)))', 2154), true),
  (231, 31, 'ENS jouet', 'J-ENS-1', ST_GeomFromText('MULTIPOLYGON(((621000 6917000,624000 6917000,624000 6919000,621000 6919000,621000 6917000)))', 2154), true),
  (241, 32, 'PNR jouet', 'J-PNR-1', ST_GeomFromText('MULTIPOLYGON(((628000 6911000,638000 6911000,638000 6919000,628000 6919000,628000 6911000)))', 2154), true),
  (251, 33, 'RNN jouet', 'J-RNN-1', ST_GeomFromText('MULTIPOLYGON(((630000 6912000,634000 6912000,634000 6916000,630000 6916000,630000 6912000)))', 2154), true),
  (401, 30, 'Maille 10 km 60-690', '10kmL93E060N690', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,610000 6900000,610000 6910000,600000 6910000,600000 6900000)))', 2154), true),
  (402, 30, 'Maille 10 km 61-690', '10kmL93E061N690', ST_GeomFromText('MULTIPOLYGON(((610000 6900000,620000 6900000,620000 6910000,610000 6910000,610000 6900000)))', 2154), true),
  (403, 30, 'Maille 10 km 62-690', '10kmL93E062N690', ST_GeomFromText('MULTIPOLYGON(((620000 6900000,630000 6900000,630000 6910000,620000 6910000,620000 6900000)))', 2154), true),
  (404, 30, 'Maille 10 km 63-690', '10kmL93E063N690', ST_GeomFromText('MULTIPOLYGON(((630000 6900000,640000 6900000,640000 6910000,630000 6910000,630000 6900000)))', 2154), true),
  (405, 30, 'Maille 10 km 60-691', '10kmL93E060N691', ST_GeomFromText('MULTIPOLYGON(((600000 6910000,610000 6910000,610000 6920000,600000 6920000,600000 6910000)))', 2154), true),
  (406, 30, 'Maille 10 km 61-691', '10kmL93E061N691', ST_GeomFromText('MULTIPOLYGON(((610000 6910000,620000 6910000,620000 6920000,610000 6920000,610000 6910000)))', 2154), true),
  (407, 30, 'Maille 10 km 62-691', '10kmL93E062N691', ST_GeomFromText('MULTIPOLYGON(((620000 6910000,630000 6910000,630000 6920000,620000 6920000,620000 6910000)))', 2154), true),
  (408, 30, 'Maille 10 km 63-691', '10kmL93E063N691', ST_GeomFromText('MULTIPOLYGON(((630000 6910000,640000 6910000,640000 6920000,630000 6920000,630000 6910000)))', 2154), true),
  (301, 29, 'Maille 5 km 600-6900', '5kmL93E0600N6900', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,605000 6900000,605000 6905000,600000 6905000,600000 6900000)))', 2154), true),
  (302, 29, 'Maille 5 km 605-6900', '5kmL93E0605N6900', ST_GeomFromText('MULTIPOLYGON(((605000 6900000,610000 6900000,610000 6905000,605000 6905000,605000 6900000)))', 2154), true),
  (303, 29, 'Maille 5 km 610-6900', '5kmL93E0610N6900', ST_GeomFromText('MULTIPOLYGON(((610000 6900000,615000 6900000,615000 6905000,610000 6905000,610000 6900000)))', 2154), true),
  (304, 29, 'Maille 5 km 615-6900', '5kmL93E0615N6900', ST_GeomFromText('MULTIPOLYGON(((615000 6900000,620000 6900000,620000 6905000,615000 6905000,615000 6900000)))', 2154), true),
  (305, 29, 'Maille 5 km 600-6905', '5kmL93E0600N6905', ST_GeomFromText('MULTIPOLYGON(((600000 6905000,605000 6905000,605000 6910000,600000 6910000,600000 6905000)))', 2154), true),
  (306, 29, 'Maille 5 km 605-6905', '5kmL93E0605N6905', ST_GeomFromText('MULTIPOLYGON(((605000 6905000,610000 6905000,610000 6910000,605000 6910000,605000 6905000)))', 2154), true),
  (307, 29, 'Maille 5 km 610-6905', '5kmL93E0610N6905', ST_GeomFromText('MULTIPOLYGON(((610000 6905000,615000 6905000,615000 6910000,610000 6910000,610000 6905000)))', 2154), true),
  (308, 29, 'Maille 5 km 615-6905', '5kmL93E0615N6905', ST_GeomFromText('MULTIPOLYGON(((615000 6905000,620000 6905000,620000 6910000,615000 6910000,615000 6905000)))', 2154), true),
  (309, 29, 'Maille 5 km 600-6910', '5kmL93E0600N6910', ST_GeomFromText('MULTIPOLYGON(((600000 6910000,605000 6910000,605000 6915000,600000 6915000,600000 6910000)))', 2154), true),
  (310, 29, 'Maille 5 km 605-6910', '5kmL93E0605N6910', ST_GeomFromText('MULTIPOLYGON(((605000 6910000,610000 6910000,610000 6915000,605000 6915000,605000 6910000)))', 2154), true),
  (311, 29, 'Maille 5 km 610-6910', '5kmL93E0610N6910', ST_GeomFromText('MULTIPOLYGON(((610000 6910000,615000 6910000,615000 6915000,610000 6915000,610000 6910000)))', 2154), true),
  (312, 29, 'Maille 5 km 615-6910', '5kmL93E0615N6910', ST_GeomFromText('MULTIPOLYGON(((615000 6910000,620000 6910000,620000 6915000,615000 6915000,615000 6910000)))', 2154), true),
  (313, 29, 'Maille 5 km 600-6915', '5kmL93E0600N6915', ST_GeomFromText('MULTIPOLYGON(((600000 6915000,605000 6915000,605000 6920000,600000 6920000,600000 6915000)))', 2154), true),
  (314, 29, 'Maille 5 km 605-6915', '5kmL93E0605N6915', ST_GeomFromText('MULTIPOLYGON(((605000 6915000,610000 6915000,610000 6920000,605000 6920000,605000 6915000)))', 2154), true),
  (315, 29, 'Maille 5 km 610-6915', '5kmL93E0610N6915', ST_GeomFromText('MULTIPOLYGON(((610000 6915000,615000 6915000,615000 6920000,610000 6920000,610000 6915000)))', 2154), true),
  (316, 29, 'Maille 5 km 615-6915', '5kmL93E0615N6915', ST_GeomFromText('MULTIPOLYGON(((615000 6915000,620000 6915000,620000 6920000,615000 6920000,615000 6915000)))', 2154), true),
  (501, 34, 'Maille 1 km 603-6903', '1kmL93E0603N6903', ST_GeomFromText('MULTIPOLYGON(((603000 6903000,604000 6903000,604000 6904000,603000 6904000,603000 6903000)))', 2154), true),
  (502, 34, 'Maille 1 km 612-6901', '1kmL93E0612N6901', ST_GeomFromText('MULTIPOLYGON(((612000 6901000,613000 6901000,613000 6902000,612000 6902000,612000 6901000)))', 2154), true),
  (511, 35, 'Maille 2 km 602-6902', '2kmL93E0602N6902', ST_GeomFromText('MULTIPOLYGON(((602000 6902000,604000 6902000,604000 6904000,602000 6904000,602000 6902000)))', 2154), true),
  (512, 35, 'Maille 2 km 612-6900', '2kmL93E0612N6900', ST_GeomFromText('MULTIPOLYGON(((612000 6900000,614000 6900000,614000 6902000,612000 6902000,612000 6900000)))', 2154), true),
  (521, 36, 'Maille 20 km 60-690', '20kmL93E060N690', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,620000 6900000,620000 6920000,600000 6920000,600000 6900000)))', 2154), true),
  (522, 36, 'Maille 20 km 62-690', '20kmL93E062N690', ST_GeomFromText('MULTIPOLYGON(((620000 6900000,640000 6900000,640000 6920000,620000 6920000,620000 6900000)))', 2154), true),
  (531, 37, 'Maille 50 km 60-690', '50kmL93E060N690', ST_GeomFromText('MULTIPOLYGON(((600000 6900000,650000 6900000,650000 6950000,600000 6950000,600000 6900000)))', 2154), true);

-- ── Sources et déclarations ──────────────────────────────────────────────────────────────────
-- 11 : source dont chaque observation porte un niveau (un moteur a tourné en amont).
-- 12, 13, 14 : sources sans aucun niveau, une par valeur de déclaration.
-- 15 : source sans aucune déclaration ; elle n'est pas diffusée du tout (D-R5).
-- 16 : source sans aucun niveau, déclarée `niveau_calcule` : le niveau vient du moteur (story 0).

INSERT INTO fixture.declaration_source (id_source, traitement) VALUES
  (11, 'ne_pas_diffuser'),
  (12, 'ne_pas_diffuser'),
  (13, 'diffuser_au_precis'),
  (14, 'publique_deja_diffusable'),
  (16, 'niveau_calcule');

-- ── Observations ─────────────────────────────────────────────────────────────────────────────
-- Colonnes de la liste : id_synthese, id_source, code de sensibilité (NULL = colonne vide),
-- cd_nom saisi, géométrie locale, précision en mètres, jour d'observation.
-- Le code est traduit en `id_nomenclature` par jointure sur le type SENSIBILITE, comme le ferait
-- un import réel : la fixture n'écrit aucun identifiant de nomenclature à la main.

INSERT INTO gn_synthese.synthese
  (id_synthese, unique_id_sinp, id_source, entity_source_pk_value, id_nomenclature_sensitivity,
   cd_nom, nom_cite, altitude_min, altitude_max, place_name,
   the_geom_4326, the_geom_point, the_geom_local, "precision",
   date_min, date_max, observers, comment_context, comment_description)
SELECT
  v.id_synthese,
  md5('fixture-f-diff-' || v.id_synthese)::uuid,
  v.id_source,
  'obs-jouet-' || v.id_synthese,
  n.id_nomenclature,
  v.cd_nom,
  t.lb_nom,
  100 + v.id_synthese,
  110 + v.id_synthese,
  'Lieu-dit jouet ' || v.id_synthese,
  ST_Transform(ST_GeomFromText(v.wkt, 2154), 4326),
  ST_Transform(ST_PointOnSurface(ST_GeomFromText(v.wkt, 2154)), 4326),
  ST_GeomFromText(v.wkt, 2154),
  v.precision_m,
  v.jour::timestamp,
  v.jour::timestamp + interval '2 hours',
  'Observateur jouet ' || v.id_synthese,
  'Contexte qui localise ' || v.id_synthese,
  'Au pied du grand chêne, observation ' || v.id_synthese
FROM (VALUES
  -- CAS-01
  (1,  11, '0',  9000001, 'POINT(603000 6903000)', 10, '2024-03-10'),
  -- CAS-02
  (2,  11, '1',  9000002, 'POINT(614000 6903000)', 10, '2024-03-11'),
  -- CAS-03
  (3,  11, '1b', 9000002, 'POINT(612000 6902000)', 10, '2024-03-12'),
  -- CAS-04
  (4,  11, '2',  9000002, 'POINT(602000 6908000)', 10, '2024-03-13'),
  -- CAS-05
  (5,  11, '3',  9000002, 'POINT(604000 6916000)', 10, '2024-03-14'),
  -- CAS-06
  (6,  11, '4',  9000004, 'POINT(613000 6916000)', 10, '2024-03-15'),
  -- CAS-07
  (7,  11, '1b', 9000002, 'POINT(604000 6901000)', 10, '2024-03-16'),
  -- CAS-08
  (8,  13, NULL, 9000002, 'POINT(604000 6902000)', 10, '2024-03-17'),
  -- CAS-09
  (9,  11, '0',  9000005, 'POINT(616000 6904000)', 10, '2024-01-18'),
  (10, 11, '2',  9000005, 'POINT(617000 6906000)', 10, '2024-01-19'),
  -- CAS-10
  (11, 11, '1',  9000001, 'POINT(607000 6906000)', 10, '2024-03-20'),
  -- CAS-11
  (12, 11, '2',  9000002, 'POLYGON((609500 6903000,610500 6903000,610500 6904000,609500 6904000,609500 6903000))', NULL, '2024-03-21'),
  -- CAS-12
  (13, 11, '1b', 9000002, 'POLYGON((604800 6901000,605200 6901000,605200 6902000,604800 6902000,604800 6901000))', NULL, '2024-03-22'),
  -- CAS-13
  (14, 11, '1',  9000002, 'POINT(608000 6902000)', 10, '2024-03-23'),
  -- CAS-14
  (15, 11, '3',  9000002, 'POLYGON((619500 6915000,620500 6915000,620500 6916000,619500 6916000,619500 6915000))', NULL, '2024-03-24'),
  -- CAS-15
  (16, 11, '1',  9000002, 'POINT(636000 6905000)', 10, '2024-03-25'),
  -- CAS-16
  (17, 11, '1b', 9000002, 'POINT(625000 6905000)', 10, '2024-03-26'),
  -- CAS-17
  (18, 11, '0',  9000013, 'POINT(625000 6915000)', 10, '2024-03-27'),
  (19, 11, '0',  9000003, 'POINT(626000 6916000)', 10, '2024-03-28'),
  -- CAS-18
  (20, 11, '0',  9000001, 'POINT(603000 6913000)', 10, '2024-03-29'),
  -- CAS-19
  (21, 12, NULL, 9000001, 'POINT(604000 6904000)', 10, '2024-04-01'),
  -- CAS-20
  (22, 13, NULL, 9000001, 'POINT(614000 6908000)', 10, '2024-04-02'),
  -- CAS-21
  (23, 14, NULL, 9000001, 'POINT(616000 6914000)', 10, '2024-04-03'),
  -- CAS-22
  (24, 15, NULL, 9000001, 'POINT(603000 6917000)', 10, '2024-04-04'),
  -- CAS-23
  (25, 15, '0',  9000001, 'POINT(607000 6918000)', 10, '2024-04-05'),
  -- CAS-24
  (26, 11, '5',  9000001, 'POINT(617000 6917000)', 10, '2024-04-06'),
  -- CAS-25
  (27, 16, NULL, 9000002, 'POINT(604000 6918000)', 10, '2024-04-07'),
  -- CAS-26
  (28, 16, NULL, 9000002, 'POINT(612000 6914000)', 10, '2024-04-08'),
  -- CAS-27
  (29, 16, NULL, 9000002, 'POINT(615000 6913000)', 10, '2024-04-09'),
  -- CAS-28
  (30, 11, '0',  9000001, 'POINT(631000 6914000)', 10, '2024-05-02'),
  -- CAS-29
  (31, 11, '0',  9000003, 'POINT(622000 6918000)', 10, '2024-05-03'),
  -- CAS-30
  (32, 11, '1b', 9000005, 'POINT(606000 6909000)', 10, '2024-05-04'),
  -- CAS-31
  (33, 11, '0',  9000006, 'POINT(603000 6919000)', 10, '2024-05-05'),
  -- CAS-32
  (34, 11, '0',  9000001, 'POINT(624000 6912000)', 10, '2024-05-06'),
  -- CAS-33
  (35, 11, '0',  9000001, 'POINT(623000 6913000)', 10, '2024-05-07'),
  -- CAS-34
  (36, 11, '3',  9000002, 'POINT(607000 6905000)', 10, '2024-03-30'),
  (37, 11, '3',  9000002, 'POLYGON((629000 6913000,631000 6913000,631000 6915000,629000 6915000,629000 6913000))', NULL, '2024-03-31'),
  -- CAS-35
  (38, 11, '1',  9000006, 'POINT(607989.999 6911900)', 10, '2024-05-08')
) AS v (id_synthese, id_source, code_sensi, cd_nom, wkt, precision_m, jour)
JOIN taxonomie.taxref t ON t.cd_nom = v.cd_nom
LEFT JOIN (
  SELECT tn.id_nomenclature, tn.cd_nomenclature
    FROM ref_nomenclatures.t_nomenclatures tn
    JOIN ref_nomenclatures.bib_nomenclatures_types bt ON bt.id_type = tn.id_type
   WHERE bt.mnemonique = 'SENSIBILITE'
) n ON n.cd_nomenclature = v.code_sensi;

-- Statuts d'observation et de validation, posés par leur code comme le niveau (story 4). Toutes
-- les autres observations les ont vides : un statut non renseigné n'exclut rien (un `<>` nu
-- viderait les VMs, tenant INTERREG du 2026-09-08).
UPDATE gn_synthese.synthese s
   SET id_nomenclature_observation_status = (
         SELECT n.id_nomenclature FROM ref_nomenclatures.t_nomenclatures n
           JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type
          WHERE b.mnemonique = 'STATUT_OBS' AND n.cd_nomenclature = v.statut_obs),
       id_nomenclature_valid_status = (
         SELECT n.id_nomenclature FROM ref_nomenclatures.t_nomenclatures n
           JOIN ref_nomenclatures.bib_nomenclatures_types b ON b.id_type = n.id_type
          WHERE b.mnemonique = 'STATUT_VALID' AND n.cd_nomenclature = v.statut_valid)
  FROM (VALUES
    (31, 'Pr', '1'),
    (34, 'No', NULL),
    (35, NULL, '4'),
    (38, NULL, '4')
  ) AS v (id_synthese, statut_obs, statut_valid)
 WHERE s.id_synthese = v.id_synthese;

-- Niveaux calculés par le moteur pour la source 16 (cas 25 et 26) ; l'observation 29 (cas 27)
-- n'a pas de ligne : le calcul ne l'a pas vue. Même identifiant SINP que l'observation.
INSERT INTO fixture.niveau_calcule (unique_id_sinp, cd_nomenclature, origine) VALUES
  (md5('fixture-f-diff-27')::uuid, '2', 'referentiel_prudent'),
  (md5('fixture-f-diff-28')::uuid, NULL, 'defaut');

-- Floutage déjà fait par la source (cas 07, 08, 18).
INSERT INTO fixture.grain_declare_source (id_synthese, grain) VALUES
  (7, 'maille10'),
  (8, 'maille10'),
  (20, 'maille10');

-- ── Rattachement aux zones, à la façon de GeoNature ──────────────────────────────────────────
-- Même règle que le déclencheur `gn_synthese.fct_trig_insert_in_cor_area_synthese_on_each_statement`
-- (GeoNature 2.17.5, `backend/geonature/migrations/data/core/synthese.sql:546-560`) : intersection
-- avec toute zone active, sauf un simple contact de bord, admis pour un point. Un point posé sur
-- la frontière de deux communes est donc rattaché aux deux.

INSERT INTO gn_synthese.cor_area_synthese (id_synthese, id_area)
SELECT s.id_synthese, a.id_area
  FROM gn_synthese.synthese s
  JOIN ref_geo.l_areas a ON ST_Intersects(s.the_geom_local, a.geom)
 WHERE a.enable IS TRUE
   AND (ST_GeometryType(s.the_geom_local) = 'ST_Point' OR NOT ST_Touches(s.the_geom_local, a.geom));
