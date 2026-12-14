-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ═══════════════════════════════════════════════════════════════════════════
-- Étape 50 — G2, BLOQUANTE, et jouée AVANT tout `REFRESH` de vue matérialisée.
--
-- ⛔ CE QU'ELLE EXISTE POUR TUER. Le motif `s.id_nomenclature_x <> n.id_y` vaut
-- `NULL` dès que la colonne est nulle, et un `WHERE` à `NULL` EXCLUT la ligne.
-- Sur une instance en service, 47 000 lignes sur 47 000 portaient
-- `id_nomenclature_observation_status` à `NULL` : les six VMs se sont
-- reconstruites VIDES, en quelques secondes, sans une erreur et sans un log.
-- Symptômes, tous issus de cette seule cause : 500 sur `/api/territoires/synthese`,
-- KPI d'accueil à 0, catalogue vide, `/api/especes/catalogue` en dépassement de
-- délai. Trois heures pour remonter à la cause.
--
-- ⚠️ ET UNE HONNÊTETÉ QUI COMPTE : les six `create_web_mv*.sql` ont été DURCIS le
-- 2026-09-13 en `(col IS NULL OR col <> …)`. Le trou d'origine est donc refermé
-- côté scripts, et la rédaction « sinon six VMs se vident » n'est plus exacte au
-- 2026-09-22. G2 reste un SECOND rideau, et elle garde tout son sens : elle ne
-- dépend d'aucun fichier que quelqu'un pourrait reprendre, et le §3 ci-dessous ne
-- teste pas une colonne, il teste CE QUE LES VUES VERRONT.
--
-- ⛔ Si elle est rouge, la story est bloquée. Pas contournée.
-- ═══════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on

-- ⛔ `statement_timeout = 0` — la base impose 1 min et ce kit travaille sur des millions
-- de lignes. Invisible sur un échantillon, fatal au volume (cf. 40-import.sql).
SET statement_timeout = 0;

\echo ''
\echo '══ G2 — §1 : aucune nomenclature nulle ═══════════════════════════════'
SELECT
  count(*)                                                          AS lignes,
  count(*) FILTER (WHERE id_nomenclature_observation_status IS NULL) AS obs_status_NULL,
  count(*) FILTER (WHERE id_nomenclature_valid_status IS NULL)       AS valid_status_NULL
FROM gn_synthese.synthese;

\echo ''
\echo '══ G2 — §2 : les valeurs posées sont bien celles attendues ═══════════'
SELECT
  ref_nomenclatures.get_cd_nomenclature(id_nomenclature_observation_status) AS statut_obs,
  ref_nomenclatures.get_cd_nomenclature(id_nomenclature_valid_status)       AS statut_valid,
  count(*)                                                                  AS lignes
FROM gn_synthese.synthese
GROUP BY 1, 2 ORDER BY lignes DESC;

\echo ''
\echo '══ G2 — §3 : CE QUE LES SIX VUES VERRONT (le seul test qui compte) ═══'
\echo '   ⛔ Les deux prédicats des `create_web_mv*.sql` sont rejoués ICI, à'
\echo '   l identique. Tester « la colonne n est pas nulle » ne prouve rien sur'
\echo '   le comportement d un `<>` ; rejouer le prédicat le prouve.'
WITH nomenc AS (
  SELECT
    COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_OBS',   'No'), -1) AS id_no,
    COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '3'),  -1) AS id_v3,
    COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '4'),  -1) AS id_v4,
    COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '5'),  -1) AS id_v5
)
SELECT
  count(*)                                                       AS lignes_totales,
  count(*) FILTER (
    WHERE (s.id_nomenclature_observation_status IS NULL
           OR s.id_nomenclature_observation_status <> n.id_no)
      AND (s.id_nomenclature_valid_status IS NULL
           OR s.id_nomenclature_valid_status <> ALL (ARRAY[n.id_v3, n.id_v4, n.id_v5]))
  )                                                              AS survivent_au_filtre,
  count(*) FILTER (WHERE date_trunc('month', s.date_min) = date_trunc('month', s.date_max))
                                                                 AS mono_mois,
  count(*) FILTER (WHERE date_trunc('month', s.date_min) <> date_trunc('month', s.date_max))
                                                                 AS ecartees_multi_mois
FROM gn_synthese.synthese s, nomenc n;

\echo ''
\echo '══ G2 — VERDICT ══════════════════════════════════════════════════════'
DO $$
DECLARE
  v_nulls  bigint;
  v_survie bigint;
  v_total  bigint;
BEGIN
  SELECT count(*) FILTER (WHERE id_nomenclature_observation_status IS NULL
                             OR id_nomenclature_valid_status IS NULL),
         count(*)
    INTO v_nulls, v_total
    FROM gn_synthese.synthese;

  IF v_total = 0 THEN
    RAISE EXCEPTION 'G2 ROUGE — `gn_synthese.synthese` est VIDE. Rien à vérifier, donc rien de vert.';
  END IF;

  IF v_nulls > 0 THEN
    RAISE EXCEPTION
      'G2 ROUGE — % ligne(s) sur % portent une nomenclature NULLE. '
      'Ne pas lancer de REFRESH : corriger les nomenclatures d''abord, jamais contourner.',
      v_nulls, v_total;
  END IF;

  SELECT count(*) INTO v_survie
  FROM gn_synthese.synthese s,
       (SELECT COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_OBS',  'No'), -1) AS id_no,
               COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID','3'),  -1) AS id_v3,
               COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID','4'),  -1) AS id_v4,
               COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID','5'),  -1) AS id_v5) n
  WHERE (s.id_nomenclature_observation_status IS NULL
         OR s.id_nomenclature_observation_status <> n.id_no)
    AND (s.id_nomenclature_valid_status IS NULL
         OR s.id_nomenclature_valid_status <> ALL (ARRAY[n.id_v3, n.id_v4, n.id_v5]));

  IF v_survie = 0 THEN
    RAISE EXCEPTION
      'G2 ROUGE — les prédicats des VMs ne laissent passer AUCUNE des % lignes. '
      'Les six vues se construiraient vides, en silence.', v_total;
  END IF;

  RAISE NOTICE 'G2 VERTE — % lignes, 0 nomenclature nulle, % survivent aux prédicats des VMs.',
    v_total, v_survie;
END $$;
