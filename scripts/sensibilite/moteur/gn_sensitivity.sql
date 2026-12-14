-- Moteur de sensibilité GeoNature, version de Picardie Nature (story backlog-sensibilite-0, AC0).
--
-- Joué par `installer_moteur.ts` sur une base GeoNature qui n'a pas le module de sensibilité, et
-- par `harnais_calcul.ts` sur la base de fixture. Le calcul l'appelle comme une bibliothèque
-- (`calculNiveau.ts`), jamais par déclencheur : aucun déclencheur n'est posé ici, la synthèse
-- n'est jamais modifiée.
--
-- Provenance : base GeoNature de Picardie Nature (dump installé chez le GON), lue le 2026-10-07.
-- Code d'origine : GeoNature (PnX-SI, licence GPLv3), adapté par Picardie Nature. Le produit
-- l'appelle pour un calcul ponctuel ; la question de la licence d'un appel embarqué reste ouverte
-- (cadrage `backlog-diffusion-especes-sensibles.md` §15, point 4).
--
-- Ce qui est À L'IDENTIQUE de la base de Picardie Nature :
--   - le corps de `get_id_nomenclature_sensitivity` (octet pour octet : son empreinte SHA-256 est
--     figée dans `moteurVersion.ts` et vérifiée par test et par l'installation) ;
--   - la définition de la vue matérialisée `t_sensitivity_rules_cd_ref` : SANS descente aux taxons
--     fils (GeoNature 2.17.5 descend par `cd_taxsup`) ; Picardie Nature porte donc des règles
--     explicites sur les genres, familles et ordres (`Myotis`, `Rhinolophidae`, `Chiroptera`…) ;
--   - les colonnes, types, clés et index des quatre tables.
-- Ce qui diffère :
--   - le CHECK `check_t_sensitivity_rules_niv_precis` (NOT VALID chez Picardie Nature) n'est pas
--     posé : il appelle une fonction de nomenclature que la fixture n'a pas ; l'installation lit
--     les niveaux par `cd_nomenclature` du type SENSIBILITE, ce qui donne la même garantie ;
--   - ajout maison : un index sur `t_sensitivity_rules_cd_ref (cd_ref)` (performance seule, le
--     résultat ne change pas) et la table `mdv_installation`, qui trace les versions.
--
-- Ce que le moteur de Picardie Nature fait, et que le calcul doit savoir (lu sur sa base) :
--   - critères : ses déclencheurs passent STATUT_BIO, OCC_COMPORTEMENT et METH_OBS ;
--   - un critère NULL ne déclenche aucune règle à critère (le moteur est permissif) ;
--   - la durée lit `CURRENT_TIMESTAMP` : le niveau change au 1er janvier ;
--   - la période se compare en MMDD sur la seule date de début ; une période à cheval sur le
--     31 décembre ne correspond jamais ;
--   - le maximum se prend par tri de TEXTE sur `cd_nomenclature` (`1b` entre `1` et `2`) ;
--   - aucune règle : niveau `0`.

CREATE SCHEMA gn_sensitivity;

CREATE TABLE gn_sensitivity.t_sensitivity_rules (
  id_sensitivity serial NOT NULL,
  cd_nom integer NOT NULL,
  nom_cite character varying(1000),
  id_nomenclature_sensitivity integer NOT NULL,
  sensitivity_duration integer NOT NULL,
  sensitivity_territory character varying(1000),
  id_territory character varying(50),
  date_min date,
  date_max date,
  source character varying(250),
  active boolean DEFAULT true,
  comments character varying(500),
  meta_create_date timestamp without time zone DEFAULT now(),
  meta_update_date timestamp without time zone,
  CONSTRAINT t_sensitivity_rules_pkey PRIMARY KEY (id_sensitivity),
  CONSTRAINT fk_t_sensitivity_rules_cd_nom FOREIGN KEY (cd_nom)
    REFERENCES taxonomie.taxref (cd_nom) ON UPDATE CASCADE,
  CONSTRAINT fk_t_sensitivity_rules_id_nomenclature_sensitivity FOREIGN KEY (id_nomenclature_sensitivity)
    REFERENCES ref_nomenclatures.t_nomenclatures (id_nomenclature) ON UPDATE CASCADE
);

CREATE TABLE gn_sensitivity.cor_sensitivity_area (
  id_sensitivity integer,
  id_area integer,
  CONSTRAINT fk_cor_sensitivity_area_id_area_fkey FOREIGN KEY (id_area)
    REFERENCES ref_geo.l_areas (id_area),
  CONSTRAINT fk_cor_sensitivity_area_id_sensitivity_fkey FOREIGN KEY (id_sensitivity)
    REFERENCES gn_sensitivity.t_sensitivity_rules (id_sensitivity) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX cor_sensitivity_area_id_sensitivity_idx ON gn_sensitivity.cor_sensitivity_area USING btree (id_sensitivity);

CREATE TABLE gn_sensitivity.cor_sensitivity_criteria (
  id_sensitivity integer,
  id_criteria integer,
  id_type_nomenclature integer,
  CONSTRAINT criteria_id_criteria_fkey FOREIGN KEY (id_criteria)
    REFERENCES ref_nomenclatures.t_nomenclatures (id_nomenclature) ON UPDATE CASCADE,
  CONSTRAINT criteria_id_sensitivity_fkey FOREIGN KEY (id_sensitivity)
    REFERENCES gn_sensitivity.t_sensitivity_rules (id_sensitivity) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT criteria_id_type_nomenclature_fkey FOREIGN KEY (id_type_nomenclature)
    REFERENCES ref_nomenclatures.bib_nomenclatures_types (id_type) ON UPDATE CASCADE
);
CREATE INDEX cor_sensitivity_criteria_id_sensitivity_idx ON gn_sensitivity.cor_sensitivity_criteria USING btree (id_sensitivity);

CREATE TABLE gn_sensitivity.cor_sensitivity_area_type (
  id_nomenclature_sensitivity integer,
  id_area_type integer,
  CONSTRAINT cor_sensitivity_area_type_id_area_type_fkey FOREIGN KEY (id_area_type)
    REFERENCES ref_geo.bib_areas_types (id_type),
  CONSTRAINT cor_sensitivity_area_type_id_nomenclature_sensitivity_fkey FOREIGN KEY (id_nomenclature_sensitivity)
    REFERENCES ref_nomenclatures.t_nomenclatures (id_nomenclature) ON UPDATE CASCADE
);

-- Définition relue par pg_get_viewdef sur la base de Picardie Nature, recopiée telle quelle.
CREATE MATERIALIZED VIEW gn_sensitivity.t_sensitivity_rules_cd_ref AS
SELECT t.cd_ref,
    r.id_sensitivity,
    r.cd_nom,
    r.nom_cite,
    r.id_nomenclature_sensitivity,
    r.sensitivity_duration,
    r.sensitivity_territory,
    r.id_territory,
    COALESCE(r.date_min, '1900-01-01'::date) AS date_min,
    COALESCE(r.date_max, '1900-12-31'::date) AS date_max,
    r.active,
    r.comments,
    r.meta_create_date,
    r.meta_update_date
   FROM (gn_sensitivity.t_sensitivity_rules r
     JOIN taxonomie.taxref t USING (cd_nom))
  WHERE (r.active IS TRUE)
WITH NO DATA;

-- Ajout maison (performance) : le moteur filtre sur cd_ref à chaque appel.
CREATE INDEX t_sensitivity_rules_cd_ref_cd_ref_idx ON gn_sensitivity.t_sensitivity_rules_cd_ref USING btree (cd_ref);

-- Ajout maison : une ligne par installation, versions du moteur et du référentiel.
CREATE TABLE gn_sensitivity.mdv_installation (
  installe_le timestamptz NOT NULL DEFAULT now(),
  moteur_version text NOT NULL,
  ref_version text NOT NULL,
  ref_empreinte text NOT NULL,
  nb_regles integer NOT NULL,
  nb_zones integer NOT NULL,
  nb_criteres integer NOT NULL
);

-- Corps recopié octet pour octet (pg_proc.prosrc) : ne pas reformater, l'empreinte le verrait.
CREATE FUNCTION gn_sensitivity.get_id_nomenclature_sensitivity(my_date_obs date, my_cd_ref integer, my_geom geometry, my_criterias jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
        DECLARE
            sensitivity integer;
        BEGIN
            -- Paramètres durée, zone géographique, période de l'observation et critères biologique
            SELECT INTO sensitivity r.id_nomenclature_sensitivity
            FROM gn_sensitivity.t_sensitivity_rules_cd_ref r
            JOIN ref_nomenclatures.t_nomenclatures n ON n.id_nomenclature = r.id_nomenclature_sensitivity
            LEFT OUTER JOIN gn_sensitivity.cor_sensitivity_area USING(id_sensitivity)
            LEFT OUTER JOIN ref_geo.l_areas a USING(id_area)
            LEFT OUTER JOIN gn_sensitivity.cor_sensitivity_criteria c USING(id_sensitivity)
            WHERE
                ( -- taxon
                    my_cd_ref = r.cd_ref
                ) AND ( -- zone géographique de validité
                    a.geom IS NULL -- pas de restriction géographique à la validité de la règle
                    OR
                    st_intersects(my_geom, a.geom)
                ) AND ( -- période de validité
                    to_char(my_date_obs, 'MMDD') between to_char(r.date_min, 'MMDD') and to_char(r.date_max, 'MMDD')
                ) AND ( -- durée de validité
                    (date_part('year', CURRENT_TIMESTAMP) - r.sensitivity_duration) <= date_part('year', my_date_obs)
                ) AND ( -- critère
                    c.id_criteria IS NULL -- règle sans restriction de critère
                    OR
                    -- Note: no need to check criteria type, as we use id_nomenclature which can not conflict
                    c.id_criteria IN (SELECT value::int FROM jsonb_each_text(my_criterias))
                )
            ORDER BY n.cd_nomenclature DESC;

            IF sensitivity IS NULL THEN
                sensitivity := (SELECT ref_nomenclatures.get_id_nomenclature('SENSIBILITE'::text, '0'::text));
            END IF;

            return sensitivity;
        END;
        $function$;
