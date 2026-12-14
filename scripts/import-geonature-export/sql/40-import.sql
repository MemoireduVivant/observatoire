-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ═══════════════════════════════════════════════════════════════════════════
-- Étape 40 — insertion d'un export de synthèse GeoNature dans `gn_synthese.synthese`.
--
-- Variables psql : `source_code`, `source_nom`, `source_url`.
--
-- Les gardes sont celles de l'étape 40 du kit GBIF (`scripts/import-gbif/sql/40-import.sql`),
-- dont l'en-tête dit pourquoi chacune existe : nomenclatures posées EXPLICITEMENT et
-- résolues par mnémonique (les valeurs par défaut sont vides sur une base neuve),
-- déclencheurs `tri_insert_cor_area_synthese` et `tri_insert_calculate_sensitivity`
-- coupés le temps de l'insertion, index GIST déposés puis reconstruits,
-- `statement_timeout = 0` et `jit = off` en session.
--
-- Ce qui diffère d'un import GBIF :
--   • `unique_id_sinp` est l'identifiant SINP PERMANENT du producteur, repris tel quel :
--     c'est lui qui rend l'observation retrouvable dans la base d'origine ;
--   • la SENSIBILITÉ est posée, au code que le producteur a publié (étape 20). Elle
--     commande le rattachement par contenance (`scripts/import-gbif/sql/A4-10-rattachement.sql`) ;
--   • `the_geom_point` d'une ligne ou d'un polygone est `ST_PointOnSurface`, un point
--     DANS la forme, jamais son centroïde, qui peut tomber dehors.
-- ═══════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;
\timing on

INSERT INTO gn_synthese.t_sources (id_source, name_source, desc_source, url_source)
SELECT coalesce((SELECT max(id_source) FROM gn_synthese.t_sources), 0) + 1,
       :'source_code', :'source_nom', :'source_url'
ON CONFLICT (name_source) DO NOTHING;

DO $$
DECLARE
  v_obs   integer := ref_nomenclatures.get_id_nomenclature('STATUT_OBS',   'Pr');
  v_valid integer := ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '0');
  manque  text;
BEGIN
  IF v_obs IS NULL OR v_valid IS NULL THEN
    RAISE EXCEPTION 'Nomenclature introuvable (STATUT_OBS/Pr = %, STATUT_VALID/0 = %).', v_obs, v_valid;
  END IF;
  SELECT string_agg(DISTINCT code_sensibilite, ', ') INTO manque
    FROM public.gnexp_pret
   WHERE motif_ecart IS NULL
     AND ref_nomenclatures.get_id_nomenclature('SENSIBILITE', code_sensibilite) IS NULL;
  IF manque IS NOT NULL THEN
    RAISE EXCEPTION 'Code(s) SENSIBILITE absent(s) de ref_nomenclatures : %.', manque;
  END IF;
END $$;

ALTER TABLE gn_synthese.synthese DISABLE TRIGGER tri_insert_cor_area_synthese;
ALTER TABLE gn_synthese.synthese DISABLE TRIGGER tri_insert_calculate_sensitivity;

DROP INDEX IF EXISTS gn_synthese.i_synthese_the_geom_4326;
DROP INDEX IF EXISTS gn_synthese.i_synthese_the_geom_local;
DROP INDEX IF EXISTS gn_synthese.i_synthese_the_geom_point;

-- Remplacement intégral borné à CETTE source : rejouer l'import n'empile rien.
DELETE FROM gn_synthese.synthese
WHERE id_source = (SELECT id_source FROM gn_synthese.t_sources WHERE name_source = :'source_code');

INSERT INTO gn_synthese.synthese (
  unique_id_sinp, id_source, entity_source_pk_value, cd_nom, nom_cite,
  id_nomenclature_observation_status, id_nomenclature_valid_status, id_nomenclature_sensitivity,
  date_min, date_max, count_min, count_max, altitude_min, altitude_max, place_name,
  the_geom_4326, the_geom_point, the_geom_local, "precision", additional_data
)
SELECT
  p.unique_id_sinp,
  src.id_source,
  p.id_synthese,
  p.cd_nom,
  coalesce(nullif(p.nom_cite, ''), '(non renseigné)'),
  ref_nomenclatures.get_id_nomenclature('STATUT_OBS',   'Pr'),
  ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '0'),
  ref_nomenclatures.get_id_nomenclature('SENSIBILITE',  p.code_sensibilite),
  p.date_min,
  p.date_max,
  p.count_min,
  p.count_max,
  p.altitude_min,
  p.altitude_max,
  nullif(p.nom_lieu, ''),
  p.geom_4326,
  CASE WHEN ST_GeometryType(p.geom_4326) = 'ST_Point' THEN p.geom_4326
       ELSE ST_PointOnSurface(p.geom_4326) END,
  ST_Transform(p.geom_4326, 2154),
  p.precision_m,
  jsonb_strip_nulls(jsonb_build_object(
    'export_id_synthese', p.id_synthese,
    'export_id_source',   p.id_source_producteur,
    -- le cd_nom saisi, quand il a disparu de ce TaxRef et que son cd_ref l'a remplacé
    'export_cd_nom',      CASE WHEN p.via_cd_ref THEN p.cd_nom_export END,
    'sinp_fabrique',      CASE WHEN p.sinp_fabrique THEN true END,
    'jdd_uuid',           p.jdd_uuid,
    'jdd_nom',            p.jdd_nom,
    'nature_objet_geo',   p.nature_objet_geo
  ))
FROM public.gnexp_pret p
CROSS JOIN (SELECT id_source FROM gn_synthese.t_sources WHERE name_source = :'source_code') src
WHERE p.motif_ecart IS NULL;

CREATE INDEX i_synthese_the_geom_4326 ON gn_synthese.synthese USING gist (the_geom_4326);
CREATE INDEX i_synthese_the_geom_local ON gn_synthese.synthese USING gist (the_geom_local);
CREATE INDEX i_synthese_the_geom_point ON gn_synthese.synthese USING gist (the_geom_point);

ALTER TABLE gn_synthese.synthese ENABLE TRIGGER tri_insert_cor_area_synthese;
ALTER TABLE gn_synthese.synthese ENABLE TRIGGER tri_insert_calculate_sensitivity;

ANALYZE gn_synthese.synthese;

\echo ''
\echo '── Insertion terminée : insérées = gardées à l étape 20, sinon l étape lève ──'
SELECT set_config('gnexp.source_code', :'source_code', false);
DO $$
DECLARE inserees bigint; gardees bigint;
BEGIN
  SELECT count(*) INTO inserees FROM gn_synthese.synthese
   WHERE id_source = (SELECT id_source FROM gn_synthese.t_sources
                       WHERE name_source = current_setting('gnexp.source_code'));
  SELECT count(*) INTO gardees FROM public.gnexp_pret WHERE motif_ecart IS NULL;
  IF inserees <> gardees THEN
    RAISE EXCEPTION 'Insérées % ≠ gardées % : l import n est pas fidèle.', inserees, gardees;
  END IF;
  RAISE NOTICE 'Insérées = gardées = %', inserees;
END $$;

SELECT count(*) AS lignes_en_base,
       min(date_min)::date AS plus_ancienne,
       max(date_max)::date AS plus_recente,
       count(DISTINCT cd_nom) AS cd_nom_distincts,
       ref_nomenclatures.get_cd_nomenclature(id_nomenclature_sensitivity) AS sensibilite
FROM gn_synthese.synthese
GROUP BY ROLLUP (ref_nomenclatures.get_cd_nomenclature(id_nomenclature_sensitivity))
ORDER BY 5 NULLS LAST;
