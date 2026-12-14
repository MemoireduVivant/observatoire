-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ════════════════════════════════════════════════════════════════════════════
-- A4 · étape 20 : le profil a-t-il tenu, et à quel prix ?
--
-- ⛔ LE RAPPORT LIENS / OCCURRENCES EST LE DÉTECTEUR, et c'est le seul chiffre du
-- lot qui puisse encore surprendre. Une base régionale de référence porte **15,3** zones par occurrence
-- (80 910 032 liens pour 5 272 640 occurrences, 6 121 Mo) parce qu'elle sert sept
-- types de territoires et plusieurs tailles de mailles, et que chaque point est
-- rattaché à toutes.
--
-- ⚠️ Ce n'est pas une fatalité, c'est un artefact de configuration. Une instance qui
-- rattache DEUX types paie environ deux liens par occurrence. Un rapport proche de
-- 15 ici signifierait que le profil n'a PAS été appliqué — et la seule trace de
-- cette panne serait le poids de la base, que personne ne regarde.
--
-- ── LES DEUX GARDES, ET POURQUOI LA SECONDE ────────────────────────────────
--
--   G1 · Aucun type HORS PROFIL ne porte de lien. C'est la règle du profil : « une tentative
--        est un échec bruyant, pas un silence ». Le cas réel n'est pas une faute de
--        frappe, c'est le déclencheur natif laissé actif — il rattache les 802 593
--        zones du `ref_geo` copié, dont 593 450 mailles d'un kilomètre.
--
--   G2 · Aucun type DU PROFIL n'est absent. ⚠️ Cette garde-ci est celle qu'on
--        oublie, et son échec est le plus silencieux des deux : un type déclaré mais
--        jamais rattaché donne une carte vide, des vues vides, et un site qui
--        fonctionne parfaitement en ne montrant rien. Rien ne distingue « ce
--        territoire n'a pas d'observation » de « ce territoire n'a jamais été
--        calculé » — sauf ce contrôle.
-- ════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;

-- Le profil de l'instance, tel que déclaré dans `instances/<slug>.env`.
-- ⛔ Il arrive en paramètre : aucun code de type de zone n'est écrit ici.
DROP TABLE IF EXISTS a4_profil;
CREATE TEMP TABLE a4_profil AS
SELECT trim(t) AS type_code
  FROM unnest(string_to_array(:'types_zones', ',')) AS t
 WHERE trim(t) <> '';

SELECT string_agg(type_code, ', ' ORDER BY type_code) AS "profil de l'instance"
  FROM a4_profil;

-- ── Ce qui est réellement rattaché, type par type ──────────────────────────
DROP TABLE IF EXISTS a4_liens;
CREATE TEMP TABLE a4_liens AS
SELECT bat.type_code,
       count(*)                                                   AS liens,
       count(DISTINCT cas.id_synthese)                            AS occurrences,
       count(DISTINCT cas.id_area)                                AS zones
  FROM gn_synthese.cor_area_synthese cas
  JOIN ref_geo.l_areas a           ON a.id_area = cas.id_area
  JOIN ref_geo.bib_areas_types bat ON bat.id_type = a.id_type
 GROUP BY bat.type_code;

SELECT l.type_code                                                AS type,
       CASE WHEN p.type_code IS NULL THEN '⛔ HORS PROFIL' ELSE 'profil' END AS statut,
       l.liens,
       l.occurrences,
       l.zones,
       round(l.liens::numeric / NULLIF(l.occurrences, 0), 3)      AS liens_par_occurrence
  FROM a4_liens l
  LEFT JOIN a4_profil p ON p.type_code = l.type_code
 ORDER BY l.liens DESC;

-- ── Le rapport global, contre les 15,3 de la base régionale de référence ──
-- ⚠️ Le dénominateur est le nombre d'occurrences de la SYNTHESE, pas celui des
-- occurrences rattachées : une observation hors de toute zone servie compte au
-- dénominateur et pas au numérateur, et c'est bien ce qu'on veut mesurer — le coût
-- de rattachement RAPPORTÉ au volume importé. Sur le PNR, dont le prédicat de
-- téléchargement est un rectangle englobant, une part notable des occurrences est
-- hors du parc : le rapport y sera donc INFÉRIEUR au nombre de types servis, et ce
-- n'est pas une anomalie.
SELECT (SELECT count(*) FROM gn_synthese.synthese)                        AS occurrences_importees,
       COALESCE(SUM(liens), 0)                                            AS liens_totaux,
       round(COALESCE(SUM(liens), 0)::numeric
             / NULLIF((SELECT count(*) FROM gn_synthese.synthese), 0), 3) AS "liens/occurrence",
       15.3                                                               AS "référence (base régionale)",
       round(100.0 * COALESCE(SUM(liens), 0)::numeric
             / NULLIF((SELECT count(*) FROM gn_synthese.synthese), 0)
             / 15.3, 1)                                                   AS "% du coût de référence",
       pg_size_pretty(pg_total_relation_size('gn_synthese.cor_area_synthese'))
                                                                          AS poids_cor_area
  FROM a4_liens;

-- ── G1 et G2 ───────────────────────────────────────────────────────────────
DO $ctl$
DECLARE
  hors  text;
  manq  text;
  ratio numeric;
BEGIN
  SELECT string_agg(l.type_code || ' (' || l.liens || ' liens)', ', ' ORDER BY l.liens DESC)
    INTO hors
    FROM a4_liens l LEFT JOIN a4_profil p ON p.type_code = l.type_code
   WHERE p.type_code IS NULL;

  IF hors IS NOT NULL THEN
    RAISE EXCEPTION
      'A4-20 ROUGE (G1) — des types HORS PROFIL portent des liens : %. '
      'La cause habituelle n''est pas une faute de frappe mais le déclencheur natif '
      '`tri_insert_cor_area_synthese` laissé actif : il croise chaque lot avec les '
      '802 593 zones du ref_geo copié, dont 593 450 mailles de 1 km, SANS ERREUR. '
      'Purger ces liens avant de poursuivre, ou repartir d''une base vide (aucun outil '
      'livré ne les purge) : les vues construites dessus serviraient des territoires '
      'que l''instance n''expose pas.', hors;
  END IF;

  SELECT string_agg(p.type_code, ', ' ORDER BY p.type_code)
    INTO manq
    FROM a4_profil p LEFT JOIN a4_liens l ON l.type_code = p.type_code
   WHERE l.type_code IS NULL;

  IF manq IS NOT NULL THEN
    RAISE EXCEPTION
      'A4-20 ROUGE (G2) — des types DU PROFIL ne portent AUCUN lien : %. '
      'Le site fonctionnerait parfaitement en ne montrant rien sur ces territoires, '
      'et rien ne distinguerait « pas d''observation » de « jamais calculé ». '
      'Rejouer l''étape 10 pour ces types.', manq;
  END IF;

  SELECT COALESCE(SUM(liens), 0)::numeric / NULLIF((SELECT count(*) FROM gn_synthese.synthese), 0)
    INTO ratio FROM a4_liens;

  -- ⚠️ SEUIL D'ALERTE, PAS D'ÉCHEC. Le chiffre légitime dépend du nombre de types du
  -- profil ; ce qui serait anormal, c'est de s'approcher du coût de la base de
  -- référence : un rapport proche de 15 bloque le lot jusqu'à explication.
  -- ⚠️ `%%` est un POURCENT LITTÉRAL en PL/pgSQL : il ne consomme aucun paramètre, et
  -- un argument de trop fait échouer le bloc **à la COMPILATION** — donc avant que G1
  -- et G2 aient pu s'exécuter, quel que soit l'état de la base. Mesuré le 2026-09-22 :
  -- l'étape entière tombait en `too many parameters specified for RAISE` sur une base
  -- vide, c'est-à-dire là où elle avait le moins de raisons d'échouer.
  IF ratio > 5 THEN
    RAISE WARNING
      'A4-20 · rapport liens/occurrence = %, soit % pour cent du coût d''une base régionale de référence (15,3). '
      'Au-delà de 5, vérifier le profil AVANT de rafraîchir : la projection de poids '
      'du lot repose sur ce chiffre.', round(ratio, 3), round(100 * ratio / 15.3, 1);
  END IF;

  RAISE NOTICE 'A4-20 · profil respecté, rapport liens/occurrence = %',
               COALESCE(round(ratio, 3)::text, '(aucune occurrence)');
END
$ctl$;
