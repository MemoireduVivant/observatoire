-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture F-calc, données (story backlog-sensibilite-0, AC1).
--
-- Joué après `schema_calc.sql` par `scripts/sensibilite/harnais_calcul.ts`, sur `sensi_fixture`.
-- Le référentiel n'est pas ici : il est dans `referentiel.json`, sous forme portable, et le
-- harnais le charge avec le vrai script d'installation. Chaque cas porte un en-tête `-- CAS-nn` ;
-- le catalogue (`catalogue-des-cas.md`) et les attendus (`attendus.json`) en ont une entrée.
--
-- Territoire jouet, Lambert 93 (EPSG:2154), coordonnées entières en mètres :
--
--   y=6920000 ┌──────────── J1 ────────────┬──────────── J2 ────────────┐
--             │                            │                            │
--             │   · P1b (610000 6915000)   │    · P2 (630000 6915000)   │
--   y=6910000 │                       ┌────●────┐                  ┌────┤
--             │                       │ polygone│  ● = point sur   │ COM│
--             │   · P1 (605000 6905000)│ à cheval│    la frontière  │ J1 │ (leurre)
--             │                       └─────────┘                  │ ·  │ P-leurre (635000 6905000)
--   y=6900000 └────────────────────────────┴───────────────────────┴────┘
--           x=600000                    x=620000                   x=640000
--
-- Pièges délibérés :
-- - `id_nomenclature` adverses : `1b` a le plus petit identifiant de SENSIBILITE ; les codes de
--   STATUT_BIO, OCC_COMPORTEMENT et METH_OBS recouvrent ceux des autres types (`0`, `1`…) ; trois
--   critères ont un identifiant égal à leur code (`METH_OBS` 8, `OCC_COMPORTEMENT` 9,
--   `STATUT_BIO` 1). Un identifiant écrit en dur, ou une jointure par code sans type, se trompe.
-- - Une commune leurre porte le code `J1`, comme le département de toutes les règles, mais dans
--   J2 : une zone résolue par son code sans son type appliquerait les règles au mauvais endroit
--   (CAS-27).
-- - Taxons fictifs, plage réservée à partir de 9 001 001 (TaxRef ne l'atteint pas, F-diff s'arrête
--   avant).

-- ── Paramètres ───────────────────────────────────────────────────────────────────────────────

-- Fenêtre des durées : la règle de 20 ans (CAS-04, CAS-05) rend 2020 sensible jusqu'en 2040 et
-- 1990 libre depuis 2011.
INSERT INTO fixture.parametres (annee_min, annee_max) VALUES (2026, 2040);

-- ── Nomenclatures ────────────────────────────────────────────────────────────────────────────

INSERT INTO ref_nomenclatures.bib_nomenclatures_types (id_type, mnemonique, label_default, label_fr) VALUES
  (7,   'SENSIBILITE', 'Niveaux de sensibilité', 'Niveaux de sensibilité'),
  (103, 'STATUT_BIO', 'Statut biologique', 'Statut biologique'),
  (55,  'OCC_COMPORTEMENT', 'Comportement', 'Comportement'),
  (21,  'METH_OBS', 'Méthode d''observation', 'Méthode d''observation');

INSERT INTO ref_nomenclatures.t_nomenclatures
  (id_nomenclature, id_type, cd_nomenclature, mnemonique, label_default, label_fr, statut, active) VALUES
  (71,   7,   '0',  'Non sensible', 'Non sensible - Diffusion précise', 'Non sensible - Diffusion précise', 'Validé', true),
  (69,   7,   '1',  'Commune', 'Sensible - Diffusion à la Commune ou Znieff', 'Sensible - Diffusion à la Commune ou Znieff', 'Validé', true),
  (3,    7,   '1b', 'Maille 5', 'Sensible - Diffusion à la maille 5km', 'Sensible - Diffusion à la maille 5km', 'Non validé', true),
  (68,   7,   '2',  'Maille 10', 'Sensible - Diffusion à la maille 10km', 'Sensible - Diffusion à la maille 10km', 'Validé', true),
  (1002, 7,   '3',  'Département', 'Sensible - Diffusion au département', 'Sensible - Diffusion au département', 'Validé', true),
  (67,   7,   '4',  'Aucune diffusion', 'Sensible - Aucune diffusion', 'Sensible - Aucune diffusion', 'Validé', true),
  (2,    103, '0',  'Inconnu', 'Inconnu', 'Inconnu', 'Validé', true),
  (1,    103, '1',  'Non renseigné', 'Non renseigné', 'Non renseigné', 'Validé', true),
  (4,    103, '2',  'Non Déterminé', 'Non Déterminé', 'Non Déterminé', 'Validé', true),
  (31,   103, '3',  'Reproduction', 'Reproduction', 'Reproduction', 'Validé', true),
  (30,   103, '4',  'Hibernation', 'Hibernation', 'Hibernation', 'Validé', true),
  (32,   103, '5',  'Estivation', 'Estivation', 'Estivation', 'Validé', true),
  (50,   55,  '1',  'Non renseigné', 'Non renseigné', 'Non renseigné', 'Validé', true),
  (9,    55,  '9',  'Hivernage', 'Hivernage', 'Hivernage', 'Validé', true),
  (7,    55,  '7',  'Swarming', 'Swarming', 'Swarming', 'Validé', true),
  (53,   55,  '3',  'Dortoir', 'Dortoir', 'Dortoir', 'Validé', true),
  (100,  21,  '0',  'Vu', 'Vu', 'Vu', 'Validé', true),
  (101,  21,  '1',  'Entendu', 'Entendu', 'Entendu', 'Validé', true),
  (8,    21,  '8',  'Nid/Gîte', 'Nid/Gîte', 'Nid/Gîte', 'Validé', true),
  (21,   21,  '21', 'Inconnu', 'Inconnu', 'Inconnu', 'Validé', true);

-- ── Taxons fictifs ───────────────────────────────────────────────────────────────────────────

INSERT INTO taxonomie.taxref (cd_nom, id_rang, cd_taxsup, cd_ref, lb_nom) VALUES
  (9001001, 'ES', NULL,    9001001, 'Hibernus saisonnalis'),
  (9001002, 'ES', NULL,    9001002, 'Hibernus perannus'),
  (9001003, 'ES', NULL,    9001003, 'Duratus viginti'),
  (9001010, 'GN', NULL,    9001010, 'Parentus'),
  (9001011, 'ES', 9001010, 9001011, 'Parentus filius'),
  (9001020, 'ES', NULL,    9001020, 'Synonymus verus'),
  (9001021, 'ES', NULL,    9001020, 'Synonymus falsus'),
  (9001030, 'ES', NULL,    9001030, 'Limes duplex'),
  (9001040, 'ES', NULL,    9001040, 'Maximus unus'),
  (9001041, 'ES', NULL,    9001041, 'Maximus alter'),
  (9001050, 'ES', NULL,    9001050, 'Criterius hibernans'),
  (9001060, 'ES', NULL,    9001060, 'Gitus methodicus'),
  (9001070, 'ES', NULL,    9001070, 'Comportus hiemalis'),
  (9001080, 'ES', NULL,    9001080, 'Prudens gradus'),
  (9001090, 'ES', NULL,    9001090, 'Sinelex nullus');

-- ── Territoire ───────────────────────────────────────────────────────────────────────────────

INSERT INTO ref_geo.bib_areas_types (id_type, type_name, type_code) VALUES
  (26, 'Départements', 'DEP'),
  (25, 'Communes', 'COM'),
  (27, 'Mailles 10*10', 'M10');

INSERT INTO ref_geo.l_areas (id_area, id_type, area_name, area_code, geom, enable) VALUES
  (507, 26, 'Département J1', 'J1',
   ST_GeomFromText('MULTIPOLYGON(((600000 6900000, 620000 6900000, 620000 6920000, 600000 6920000, 600000 6900000)))', 2154), true),
  (12,  26, 'Département J2', 'J2',
   ST_GeomFromText('MULTIPOLYGON(((620000 6900000, 640000 6900000, 640000 6920000, 620000 6920000, 620000 6900000)))', 2154), true),
  (900, 25, 'Commune leurre J1', 'J1',
   ST_GeomFromText('MULTIPOLYGON(((630000 6900000, 640000 6900000, 640000 6910000, 630000 6910000, 630000 6900000)))', 2154), true);

-- Lot B (preuve de bout en bout) : les unités de diffusion que cherche la couche. Une commune C1
-- autour de P1, et une grille de mailles 10 km, 4 colonnes × 2 rangées, alignée sur les
-- départements. Aucune maille 5 km : un niveau `1b` monte à la maille 10 km (escalade). Le moteur
-- ne lit que les départements : ces zones ne changent aucun niveau.
INSERT INTO ref_geo.l_areas (id_area, id_type, area_name, area_code, geom, enable) VALUES
  (901, 25, 'Commune C1', 'C1',
   ST_GeomFromText('MULTIPOLYGON(((600000 6900000, 610000 6900000, 610000 6910000, 600000 6910000, 600000 6900000)))', 2154), true),
  (2001, 27, 'Maille 10 km E60 N690', 'E60N690',
   ST_GeomFromText('MULTIPOLYGON(((600000 6900000, 610000 6900000, 610000 6910000, 600000 6910000, 600000 6900000)))', 2154), true),
  (2002, 27, 'Maille 10 km E61 N690', 'E61N690',
   ST_GeomFromText('MULTIPOLYGON(((610000 6900000, 620000 6900000, 620000 6910000, 610000 6910000, 610000 6900000)))', 2154), true),
  (2003, 27, 'Maille 10 km E62 N690', 'E62N690',
   ST_GeomFromText('MULTIPOLYGON(((620000 6900000, 630000 6900000, 630000 6910000, 620000 6910000, 620000 6900000)))', 2154), true),
  (2004, 27, 'Maille 10 km E63 N690', 'E63N690',
   ST_GeomFromText('MULTIPOLYGON(((630000 6900000, 640000 6900000, 640000 6910000, 630000 6910000, 630000 6900000)))', 2154), true),
  (2005, 27, 'Maille 10 km E60 N691', 'E60N691',
   ST_GeomFromText('MULTIPOLYGON(((600000 6910000, 610000 6910000, 610000 6920000, 600000 6920000, 600000 6910000)))', 2154), true),
  (2006, 27, 'Maille 10 km E61 N691', 'E61N691',
   ST_GeomFromText('MULTIPOLYGON(((610000 6910000, 620000 6910000, 620000 6920000, 610000 6920000, 610000 6910000)))', 2154), true),
  (2007, 27, 'Maille 10 km E62 N691', 'E62N691',
   ST_GeomFromText('MULTIPOLYGON(((620000 6910000, 630000 6910000, 630000 6920000, 620000 6920000, 620000 6910000)))', 2154), true),
  (2008, 27, 'Maille 10 km E63 N691', 'E63N691',
   ST_GeomFromText('MULTIPOLYGON(((630000 6910000, 640000 6910000, 640000 6920000, 630000 6920000, 630000 6910000)))', 2154), true);

-- ── Observations ─────────────────────────────────────────────────────────────────────────────
-- Colonnes : id, uuid, source, sensibilité (toujours NULL : c'est le lot sans niveau), statut bio,
-- comportement, méthode, cd_nom, nom cité, géométrie, date.

-- CAS-01 saisonnalité, l'hiver
INSERT INTO gn_synthese.synthese VALUES (1, '00000000-0000-0000-0000-000000000001', 9001, NULL, NULL, NULL, NULL,
  9001001, 'Hibernus saisonnalis', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-02-15', '2020-02-15');
-- CAS-02 saisonnalité, l'été, même lieu
INSERT INTO gn_synthese.synthese VALUES (2, '00000000-0000-0000-0000-000000000002', 9001, NULL, NULL, NULL, NULL,
  9001001, 'Hibernus saisonnalis', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-07-15', '2020-07-15');
-- CAS-03 période de novembre à février, scindée au 31 décembre : décembre, puis janvier
INSERT INTO gn_synthese.synthese VALUES (3, '00000000-0000-0000-0000-000000000003', 9001, NULL, NULL, NULL, NULL,
  9001002, 'Hibernus perannus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-12-15', '2020-12-15');
INSERT INTO gn_synthese.synthese VALUES (4, '00000000-0000-0000-0000-000000000004', 9001, NULL, NULL, NULL, NULL,
  9001002, 'Hibernus perannus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2021-01-15', '2021-01-15');
-- CAS-04 durée expirée
INSERT INTO gn_synthese.synthese VALUES (5, '00000000-0000-0000-0000-000000000005', 9001, NULL, NULL, NULL, NULL,
  9001003, 'Duratus viginti', ST_GeomFromText('POINT(605000 6905000)', 2154), '1990-06-01', '1990-06-01');
-- CAS-05 durée en cours
INSERT INTO gn_synthese.synthese VALUES (6, '00000000-0000-0000-0000-000000000006', 9001, NULL, NULL, NULL, NULL,
  9001003, 'Duratus viginti', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-06 règle sur le genre, observation au genre
INSERT INTO gn_synthese.synthese VALUES (7, '00000000-0000-0000-0000-000000000007', 9001, NULL, NULL, NULL, NULL,
  9001010, 'Parentus sp.', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-07 règle sur le genre, observation à l'espèce
INSERT INTO gn_synthese.synthese VALUES (8, '00000000-0000-0000-0000-000000000008', 9001, NULL, NULL, NULL, NULL,
  9001011, 'Parentus filius', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-08 règle sur un synonyme, observation sous le nom valide
INSERT INTO gn_synthese.synthese VALUES (9, '00000000-0000-0000-0000-000000000009', 9001, NULL, NULL, NULL, NULL,
  9001020, 'Synonymus verus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-09 observation saisie sous le synonyme
INSERT INTO gn_synthese.synthese VALUES (10, '00000000-0000-0000-0000-000000000010', 9001, NULL, NULL, NULL, NULL,
  9001021, 'Synonymus falsus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-10 polygone à cheval sur J1 et J2
INSERT INTO gn_synthese.synthese VALUES (11, '00000000-0000-0000-0000-000000000011', 9001, NULL, NULL, NULL, NULL,
  9001030, 'Limes duplex', ST_GeomFromText('POLYGON((618000 6908000, 622000 6908000, 622000 6912000, 618000 6912000, 618000 6908000))', 2154), '2020-06-01', '2020-06-01');
-- CAS-11 hors du département de la règle
INSERT INTO gn_synthese.synthese VALUES (12, '00000000-0000-0000-0000-000000000012', 9001, NULL, NULL, NULL, NULL,
  9001030, 'Limes duplex', ST_GeomFromText('POINT(630000 6915000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-12 point sur la frontière J1 / J2
INSERT INTO gn_synthese.synthese VALUES (13, '00000000-0000-0000-0000-000000000013', 9001, NULL, NULL, NULL, NULL,
  9001030, 'Limes duplex', ST_GeomFromText('POINT(620000 6910000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-13 deux règles, 1 et 1b
INSERT INTO gn_synthese.synthese VALUES (14, '00000000-0000-0000-0000-000000000014', 9001, NULL, NULL, NULL, NULL,
  9001040, 'Maximus unus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-14 deux règles, 1b et 2
INSERT INTO gn_synthese.synthese VALUES (15, '00000000-0000-0000-0000-000000000015', 9001, NULL, NULL, NULL, NULL,
  9001041, 'Maximus alter', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-15 statut biologique manquant
INSERT INTO gn_synthese.synthese VALUES (16, '00000000-0000-0000-0000-000000000016', 9001, NULL, NULL, NULL, NULL,
  9001050, 'Criterius hibernans', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-16 statut biologique « Hibernation »
INSERT INTO gn_synthese.synthese VALUES (17, '00000000-0000-0000-0000-000000000017', 9001, NULL, 30, NULL, NULL,
  9001050, 'Criterius hibernans', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-17 statut biologique « Reproduction »
INSERT INTO gn_synthese.synthese VALUES (18, '00000000-0000-0000-0000-000000000018', 9001, NULL, 31, NULL, NULL,
  9001050, 'Criterius hibernans', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-18 statut biologique « Non renseigné », listé par la règle
INSERT INTO gn_synthese.synthese VALUES (19, '00000000-0000-0000-0000-000000000019', 9001, NULL, 1, NULL, NULL,
  9001050, 'Criterius hibernans', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-19 méthode d'observation manquante
INSERT INTO gn_synthese.synthese VALUES (20, '00000000-0000-0000-0000-000000000020', 9001, NULL, NULL, NULL, NULL,
  9001060, 'Gitus methodicus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-20 méthode « Entendu »
INSERT INTO gn_synthese.synthese VALUES (21, '00000000-0000-0000-0000-000000000021', 9001, NULL, NULL, NULL, 101,
  9001060, 'Gitus methodicus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-21 méthode « Nid/Gîte »
INSERT INTO gn_synthese.synthese VALUES (22, '00000000-0000-0000-0000-000000000022', 9001, NULL, NULL, NULL, 8,
  9001060, 'Gitus methodicus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-22 statut biologique renseigné, comportement manquant
INSERT INTO gn_synthese.synthese VALUES (23, '00000000-0000-0000-0000-000000000023', 9001, NULL, 31, NULL, NULL,
  9001070, 'Comportus hiemalis', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-23 une règle sans critère (1), une règle à critère manquant (3)
INSERT INTO gn_synthese.synthese VALUES (24, '00000000-0000-0000-0000-000000000024', 9001, NULL, NULL, NULL, NULL,
  9001080, 'Prudens gradus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-24 taxon sans règle
INSERT INTO gn_synthese.synthese VALUES (25, '00000000-0000-0000-0000-000000000025', 9001, NULL, NULL, NULL, NULL,
  9001090, 'Sinelex nullus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-25 taxon absent de TaxRef
INSERT INTO gn_synthese.synthese VALUES (26, '00000000-0000-0000-0000-000000000026', 9001, NULL, NULL, NULL, NULL,
  9009999, 'Ignotus ignotus', ST_GeomFromText('POINT(605000 6905000)', 2154), '2020-06-01', '2020-06-01');
-- CAS-26 géométrie absente
INSERT INTO gn_synthese.synthese VALUES (27, '00000000-0000-0000-0000-000000000027', 9001, NULL, NULL, NULL, NULL,
  9001050, 'Criterius hibernans', NULL, '2020-06-01', '2020-06-01');
-- CAS-27 dans la commune leurre de code J1
INSERT INTO gn_synthese.synthese VALUES (28, '00000000-0000-0000-0000-000000000028', 9001, NULL, NULL, NULL, NULL,
  9001030, 'Limes duplex', ST_GeomFromText('POINT(635000 6905000)', 2154), '2020-06-01', '2020-06-01');
