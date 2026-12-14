-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture F-diff, schéma minimal (story backlog-sensibilite-2, AC3).
--
-- Le sous-ensemble des tables GeoNature que lit la couche de diffusion, avec les MÊMES noms de
-- schémas, de tables, de colonnes et les MÊMES types que la base de démo (contrôle de dérive :
-- AC6, `scripts/sensibilite/derive_schema_min.ts`). La couche se teste telle qu'écrite, noms de
-- schémas en dur.
--
-- Joué par `scripts/sensibilite/harnais_fixture.ts` sur la base `sensi_fixture`, jamais ailleurs :
-- il crée les schémas GeoNature, le harnais les supprime à la fin de chaque passage. PostGIS est
-- installé une fois pour toutes dans `public` à la création de la base.
--
-- Pas de `gn_synthese.t_sources` : la copie de démo n'en a pas (relevé le 2026-10-07). Une
-- source n'est qu'un `id_source`.

CREATE SCHEMA ref_nomenclatures;
CREATE SCHEMA taxonomie;
CREATE SCHEMA ref_geo;
CREATE SCHEMA gn_synthese;

CREATE TABLE ref_nomenclatures.bib_nomenclatures_types (
  id_type integer NOT NULL PRIMARY KEY,
  mnemonique character varying(255),
  label_default character varying(255) NOT NULL,
  label_fr character varying(255) NOT NULL
);

CREATE TABLE ref_nomenclatures.t_nomenclatures (
  id_nomenclature integer NOT NULL PRIMARY KEY,
  id_type integer NOT NULL REFERENCES ref_nomenclatures.bib_nomenclatures_types (id_type),
  cd_nomenclature character varying(255) NOT NULL,
  mnemonique character varying(255),
  label_default character varying(255) NOT NULL,
  label_fr character varying(255) NOT NULL,
  statut character varying(20),
  active boolean NOT NULL
);

CREATE TABLE taxonomie.taxref (
  cd_nom integer NOT NULL PRIMARY KEY,
  id_rang character varying(10),
  regne character varying(20),
  phylum character varying(50),
  classe character varying(50),
  ordre character varying(50),
  famille character varying(50),
  cd_taxsup integer,
  cd_sup integer,
  cd_ref integer,
  lb_nom character varying(250),
  nom_complet character varying(500),
  nom_valide character varying(500),
  nom_vern character varying(1000),
  group1_inpn character varying(50),
  group2_inpn character varying(50)
);

CREATE TABLE ref_geo.bib_areas_types (
  id_type integer NOT NULL PRIMARY KEY,
  type_name character varying(200) NOT NULL,
  type_code character varying(25) NOT NULL
);

CREATE TABLE ref_geo.l_areas (
  id_area integer NOT NULL PRIMARY KEY,
  id_type integer NOT NULL REFERENCES ref_geo.bib_areas_types (id_type),
  area_name character varying(250),
  area_code character varying(25),
  geom geometry(MultiPolygon, 2154),
  enable boolean NOT NULL
);

CREATE TABLE gn_synthese.synthese (
  id_synthese integer NOT NULL PRIMARY KEY,
  unique_id_sinp uuid,
  id_source integer NOT NULL,
  entity_source_pk_value character varying,
  id_nomenclature_sensitivity integer REFERENCES ref_nomenclatures.t_nomenclatures (id_nomenclature),
  id_nomenclature_observation_status integer REFERENCES ref_nomenclatures.t_nomenclatures (id_nomenclature),
  id_nomenclature_valid_status integer REFERENCES ref_nomenclatures.t_nomenclatures (id_nomenclature),
  cd_nom integer REFERENCES taxonomie.taxref (cd_nom),
  nom_cite character varying(1000) NOT NULL,
  altitude_min integer,
  altitude_max integer,
  place_name character varying(500),
  the_geom_4326 geometry(Geometry, 4326),
  the_geom_point geometry(Point, 4326),
  the_geom_local geometry(Geometry, 2154),
  "precision" integer,
  date_min timestamp without time zone NOT NULL,
  date_max timestamp without time zone NOT NULL,
  observers character varying(1000),
  comment_context text,
  comment_description text
);

-- Ce que les scripts de VM lisent en plus des tables (story backlog-sensibilite-4) : la fonction
-- de GeoNature qui résout un identifiant de nomenclature (lue par les VMs d'avant la couche, que
-- le harnais des VMs rejoue pour prouver leur rouge), et la vue des statuts, vide : la fixture
-- ne porte aucun statut, le catalogue doit seulement pouvoir se construire.
CREATE FUNCTION ref_nomenclatures.get_id_nomenclature(mytype character varying, mycdnomenclature character varying)
RETURNS integer
LANGUAGE sql STABLE AS $$
    SELECT n.id_nomenclature
      FROM ref_nomenclatures.t_nomenclatures n
      JOIN ref_nomenclatures.bib_nomenclatures_types t ON t.id_type = n.id_type
     WHERE t.mnemonique = mytype AND n.cd_nomenclature = mycdnomenclature
$$;

CREATE VIEW taxonomie.v_bdc_status AS
SELECT NULL::integer AS cd_nom,
       NULL::integer AS cd_ref,
       NULL::character varying(50) AS cd_type_statut,
       NULL::character varying(255) AS regroupement_type,
       NULL::character varying(50) AS cd_sig,
       NULL::character varying(50) AS code_statut,
       NULL::character varying(1000) AS label_statut,
       NULL::text AS rq_statut,
       NULL::integer AS cd_doc
 WHERE false;

CREATE TABLE gn_synthese.cor_area_synthese (
  id_synthese integer NOT NULL REFERENCES gn_synthese.synthese (id_synthese),
  id_area integer NOT NULL REFERENCES ref_geo.l_areas (id_area),
  PRIMARY KEY (id_synthese, id_area)
);

-- Hors GeoNature : ce que le gestionnaire et le connecteur fournissent à la couche, et que
-- GeoNature ne porte pas. Le contrôle de dérive (AC6) ignore ce schéma.
--   - declaration_source : la déclaration de traitement d'une sensibilité vide, par source
--     (D-R5) ; la couche la lit dans `sensi.declaration_source` (story 3), le harnais l'y copie ;
--   - niveau_calcule : le niveau calculé par le moteur (story 0), lu dans `sensi.niveau_calcule`.
--   - grain_declare_source : le floutage déjà fait par la source (cadrage §9.1), plancher de la
--     combinaison ; l'adaptateur `web` le laisse vide en production.
--   - parametres : la date de référence figée du calcul.
CREATE SCHEMA fixture;

CREATE TABLE fixture.declaration_source (
  id_source integer NOT NULL PRIMARY KEY,
  traitement text NOT NULL
    CHECK (traitement IN ('ne_pas_diffuser', 'diffuser_au_precis', 'publique_deja_diffusable', 'niveau_calcule'))
);

-- Niveau calculé par le moteur de sensibilité pour une source qui n'en porte pas (story 0) ; la
-- couche le lit dans `sensi.niveau_calcule`, le harnais l'y copie.
CREATE TABLE fixture.niveau_calcule (
  unique_id_sinp uuid NOT NULL PRIMARY KEY,
  cd_nomenclature text NULL,
  origine text NOT NULL
);

CREATE TABLE fixture.grain_declare_source (
  id_synthese integer NOT NULL PRIMARY KEY REFERENCES gn_synthese.synthese (id_synthese),
  grain text NOT NULL
    CHECK (grain IN ('precis', 'commune', 'maille5', 'maille10', 'departement', 'non_diffuse'))
);

CREATE TABLE fixture.parametres (
  date_reference date NOT NULL
);
