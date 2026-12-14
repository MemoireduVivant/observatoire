-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ════════════════════════════════════════════════════════════════════════════
-- A4 · étape 10 — Rattacher les occurrences à UN type de zone.
--
-- Appelé UNE FOIS PAR TYPE du profil de l'instance (`TYPES_ZONES` du fichier
-- `instances/<slug>.env`). Le type arrive en `:type_code` ; ⛔ aucun code de type
-- n'est écrit ici, et une garde de dépôt l'interdit
-- (`scripts/__tests__/gbifRattachementBorne.test.ts`).
--
-- ── POURQUOI UNE PASSE PAR TYPE, ET PAS LE DÉCLENCHEUR NATIF ────────────────
--
-- `gn_synthese.synthese` porte `tri_insert_cor_area_synthese`, qui croise chaque lot
-- inséré avec **toutes** les zones de `ref_geo.l_areas` — **802 593** sur ces bases,
-- dont **593 450 mailles d'un kilomètre**. Le kit d'import (A2) le désactive pour
-- cette raison, et `cor_area_synthese` sort de l'import VIDE, volontairement.
--
-- Le chiffre qui commande : une base régionale de référence porte **80 910 032** liens
-- pour 5 272 640 occurrences, soit **15,3 zones par occurrence**, **6 121 Mo**. Ce n'est pas une
-- fatalité, c'est un artefact de configuration : une instance qui ne rattache qu'un
-- type paie environ **un** lien par occurrence.
--
-- ── PARITÉ GEONATURE — LES DEUX PRÉDICATS QU'ON NE RÉINVENTE PAS ───────────
--
-- Cette requête est la requête du déclencheur natif, relevée sur une base GeoNature en
-- service (`fct_trig_insert_in_cor_area_synthese_on_each_statement`),
-- à la restriction de type près. Deux prédicats doivent en être repris tels quels :
--
--   · `a.enable IS TRUE` — GeoNature ne rattache pas une zone désactivée ;
--   · `ST_GeometryType(…) = 'ST_Point' OR NOT ST_Touches(…)` — ⛔ une géométrie NON
--     PONCTUELLE qui ne fait qu'EFFLEURER une zone (frontière commune, aucune aire
--     partagée) n'est PAS rattachée. L'oublier crée des liens que le produit ne
--     créerait pas, c'est-à-dire des observations comptées dans une commune qu'elles
--     touchent sans y être. Le lot SiRF a mesuré **41,9 %** de géométries non
--     ponctuelles sur un import réel : le cas n'est pas théorique, il est majoritaire
--     dès qu'une source livre autre chose que des points.
--
-- ⚠️ SRID — `l_areas.geom` et `synthese.the_geom_local` sont tous deux en **2154**
-- (vérifié sur les deux bases). Aucune reprojection : un `ST_Transform` à la volée
-- interdirait l'index GIST et rendrait la passe inexploitable.
--
-- ── REJOUABLE ──────────────────────────────────────────────────────────────
--
-- `ON CONFLICT DO NOTHING` sur la clé primaire `(id_synthese, id_area)` : la passe
-- se relance sans produire de doublon ni d'erreur. C'est ce qui permet d'ajouter un
-- type au profil plus tard sans tout recalculer.
-- ════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on

-- ⛔ La base impose un `statement_timeout` hérité ; cette passe le dépasse largement.
-- Sans cette ligne elle est TUÉE en cours de route, et l'échec est DISCRET : le
-- rattachement reste partiel, les vues se construisent quand même, et l'instance sert
-- des chiffres trop petits. Portée SESSION.
SET statement_timeout = 0;

-- ⛔ Sur un serveur dont le bitcode PostGIS est cassé, un plan au coût élevé fait tomber
-- la session en FATAL. Le pool applicatif est protégé, LES SCRIPTS NE LE SONT PAS.
SET jit = off;

-- Un tri spatial de plusieurs millions de lignes : la mémoire de travail par défaut
-- ferait passer le nœud sur disque.
SET work_mem = '256MB';

-- ── Contexte, pour que les gardes puissent NOMMER le type ───────────────────
-- ⚠️ psql n'interpole PAS ses variables à l'intérieur d'un `$$ … $$` : un `:'type_code'`
-- écrit dans le bloc `DO` ci-dessous arriverait au serveur tel quel et lèverait une
-- erreur de syntaxe illisible. Le passage par une table temporaire est ce qui permet
-- aux gardes de dire QUEL type a échoué.
DROP TABLE IF EXISTS a4_ctx;
CREATE TEMP TABLE a4_ctx AS SELECT :'type_code'::text AS type_code;

-- ── Gardes d'entrée — toutes BRUYANTES ─────────────────────────────────────
DO $ctl$
DECLARE
  tc   text;
  nobs bigint;
  nz   bigint;
BEGIN
  SELECT type_code INTO tc FROM a4_ctx;

  SELECT count(*) INTO nobs FROM gn_synthese.synthese;
  IF nobs = 0 THEN
    RAISE EXCEPTION
      'A4-10 ROUGE — gn_synthese.synthese est VIDE. Le rattachement se calcule APRÈS '
      'l''import, jamais avant et jamais hérité : posé sur une base sans '
      'occurrences il rattache ZÉRO ligne, sans erreur, et le territoire s''affiche '
      'vide. Un rattachement incomplet coûte aussi : sur une base réelle, 38 espèces '
      'sont revenues après complétion d''un cor_area_synthese incomplet.';
  END IF;

  SELECT count(*) INTO nz
    FROM ref_geo.l_areas a
    JOIN ref_geo.bib_areas_types b ON b.id_type = a.id_type
   WHERE b.type_code = tc AND a.enable IS TRUE;

  IF nz = 0 THEN
    RAISE EXCEPTION
      'A4-10 ROUGE — le type de zone « % » ne porte AUCUNE zone activée dans ce '
      'ref_geo. Un profil qui nomme un type absent rattacherait zéro lien SANS '
      'ERREUR, et la carte de ce type serait vide sans que rien ne le dise. '
      'Corriger TYPES_ZONES dans instances/<slug>.env, ou poser la zone manquante '
      '(fetch-perimetre-osm.sh) AVANT cette étape.', tc;
  END IF;

  RAISE NOTICE 'A4-10 · type % — % zones activées, % occurrences à croiser', tc, nz, nobs;
END
$ctl$;

-- ── Résolution de l'identifiant de type ────────────────────────────────────
-- Résolu en amont plutôt qu'en sous-requête : le planner voit alors une constante et
-- choisit l'index GIST au lieu d'un croisement générique.
SELECT b.id_type AS id_type_cible
  FROM ref_geo.bib_areas_types b
 WHERE b.type_code = :'type_code'
\gset

-- ── La passe ───────────────────────────────────────────────────────────────
-- ── Observations floutées par leur producteur : rattachées par CONTENANCE ─────
-- Une observation de sensibilité `1` à `4` arrive déjà dégradée par son producteur
-- (une maille de 10 km, une commune, un département à la place du point). La rattacher
-- par intersection la compterait dans CHAQUE zone touchée : un carré de 10 km dans 5 à
-- 10 communes, un département dans des centaines. Elle ne se rattache donc qu'à une zone
-- qui la CONTIENT ; le contour est d'abord rétréci de 50 m, pour qu'une maille du
-- producteur égale à celle du référentiel, au millimètre de reprojection près, soit
-- reconnue comme contenue. Sans sensibilité (`NULL`, cas de tout import GBIF) ou de
-- niveau `0`, rien ne change : c'est la requête du déclencheur natif.
SELECT coalesce(ref_nomenclatures.get_id_nomenclature('SENSIBILITE', '0'), -1) AS id_sensi_0
\gset

INSERT INTO gn_synthese.cor_area_synthese (id_synthese, id_area)
SELECT s.id_synthese,
       a.id_area
  FROM gn_synthese.synthese s
  JOIN ref_geo.l_areas a
    ON a.id_type = :id_type_cible
   AND public.ST_Intersects(s.the_geom_local, a.geom)
 WHERE a.enable IS TRUE
   AND (public.ST_GeometryType(s.the_geom_local) = 'ST_Point'
        OR NOT public.ST_Touches(s.the_geom_local, a.geom))
   AND (s.id_nomenclature_sensitivity IS NULL
        OR s.id_nomenclature_sensitivity = :id_sensi_0
        OR public.ST_CoveredBy(public.ST_Buffer(s.the_geom_local, -50), a.geom))
ON CONFLICT (id_synthese, id_area) DO NOTHING;

-- ── Ce que cette passe a produit, pour ce type ─────────────────────────────
-- ⚠️ Un compte de liens SANS le compte d'occurrences DISTINCTES rattachées ne se lit
-- pas : c'est le second qui dit si des observations sont restées HORS de toute zone
-- de ce type (cas normal quand le prédicat de téléchargement est un rectangle
-- englobant, comme pour le PNR).
SELECT
  a4_ctx.type_code                                                AS type,
  count(*)                                                        AS liens,
  count(DISTINCT cas.id_synthese)                                 AS occurrences_rattachees,
  count(DISTINCT cas.id_area)                                     AS zones_touchees,
  round(count(*)::numeric
        / NULLIF(count(DISTINCT cas.id_synthese), 0), 3)          AS liens_par_occurrence
  FROM gn_synthese.cor_area_synthese cas
  JOIN ref_geo.l_areas a ON a.id_area = cas.id_area
  CROSS JOIN a4_ctx
 WHERE a.id_type = :id_type_cible
 GROUP BY a4_ctx.type_code;
