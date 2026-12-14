-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Fixture F-calc, schéma minimal (story backlog-sensibilite-0, AC1).
--
-- Le sous-ensemble des tables GeoNature que lisent le moteur de sensibilité et le calcul
-- (`scripts/sensibilite/moteur/calculNiveau.ts`), avec les MÊMES noms et les MÊMES types que la
-- base de démo (contrôle de dérive : `derive_schema_min.ts --schema fixture-calc/schema_calc.sql`).
-- Une colonne par ligne : le contrôle de dérive lit ce fichier.
--
-- Lot B : la même fixture sert la preuve de bout en bout (calcul, écriture du niveau, construction
-- de la couche de diffusion) ; d'où les colonnes de fin de `synthese` et `cor_area_synthese`.
--
-- Joué par `scripts/sensibilite/harnais_calcul.ts` sur la base `sensi_fixture`, jamais ailleurs ;
-- le harnais supprime tout à la fin de chaque passage. Le moteur (`gn_sensitivity`) n'est PAS
-- créé ici : le harnais l'installe avec le script d'installation réel (`installer_moteur.ts`),
-- depuis le référentiel portable `referentiel.json`.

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
  cd_taxsup integer,
  cd_ref integer,
  lb_nom character varying(250)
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

-- Pas de clé étrangère vers taxref sur `cd_nom` : le cas CAS-25 saisit un taxon absent de TaxRef.
-- Les douze premières colonnes sont celles du calcul ; les suivantes, ajoutées EN FIN de table
-- pour que les INSERT positionnels de `donnees.sql` restent justes, sont celles que lit
-- l'adaptateur `web` de la couche de diffusion (`sensi.source_obs`, story 3), pour la preuve de
-- bout en bout du lot B. Elles restent vides.
CREATE TABLE gn_synthese.synthese (
  id_synthese integer NOT NULL PRIMARY KEY,
  unique_id_sinp uuid,
  id_source integer NOT NULL,
  id_nomenclature_sensitivity integer,
  id_nomenclature_bio_status integer,
  id_nomenclature_behaviour integer,
  id_nomenclature_obs_technique integer,
  cd_nom integer,
  nom_cite character varying(1000) NOT NULL,
  the_geom_local geometry(Geometry, 2154),
  date_min timestamp without time zone NOT NULL,
  date_max timestamp without time zone NOT NULL,
  entity_source_pk_value character varying,
  id_nomenclature_observation_status integer,
  id_nomenclature_valid_status integer,
  the_geom_point geometry(Point, 4326),
  "precision" integer,
  place_name character varying(500),
  altitude_min integer,
  altitude_max integer,
  comment_description text
);

-- Lue par la couche (rattachements exacts du grain `precis`) ; vide dans F-calc.
CREATE TABLE gn_synthese.cor_area_synthese (
  id_synthese integer NOT NULL REFERENCES gn_synthese.synthese (id_synthese),
  id_area integer NOT NULL REFERENCES ref_geo.l_areas (id_area),
  PRIMARY KEY (id_synthese, id_area)
);

-- Les deux fonctions de nomenclature que le moteur appelle, mêmes signatures et même sens que
-- GeoNature (relues sur la base de démo le 2026-10-07).
CREATE FUNCTION ref_nomenclatures.get_id_nomenclature_type(mytype character varying)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT id_type FROM ref_nomenclatures.bib_nomenclatures_types WHERE mnemonique = mytype
$function$;

CREATE FUNCTION ref_nomenclatures.get_id_nomenclature(mytype character varying, mycdnomenclature character varying)
 RETURNS integer
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE theidnomenclature integer;
  BEGIN SELECT INTO theidnomenclature id_nomenclature FROM ref_nomenclatures.t_nomenclatures n
    WHERE n.id_type = ref_nomenclatures.get_id_nomenclature_type(mytype) AND mycdnomenclature = n.cd_nomenclature;
    return theidnomenclature; END;
$function$;

-- Hors GeoNature. `parametres` est aussi le marqueur que le harnais reconnaît.
--   annee_min, annee_max : la fenêtre d'années civiles dans laquelle les attendus des durées sont
--   vrais. Le moteur lit `CURRENT_TIMESTAMP` ; on ne peut pas figer sa date, on fige la fenêtre,
--   et le harnais refuse de jouer en dehors.
CREATE SCHEMA fixture;

CREATE TABLE fixture.parametres (
  annee_min integer NOT NULL,
  annee_max integer NOT NULL
);
