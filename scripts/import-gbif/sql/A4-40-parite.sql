-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ════════════════════════════════════════════════════════════════════════════
-- A4 · étape 40 : parité vue ≡ live, et chasse au SUM cross-zones.
--
-- ⚠️ CE QUE CETTE ÉTAPE ATTRAPE, ET POURQUOI RIEN D'AUTRE NE L'ATTRAPERAIT.
-- Une vue d'agrégat dont les chiffres divergent du calcul en direct **ne casse rien
-- de visible** : elle sert des statistiques fausses, cohérentes entre elles, sur
-- toutes les pages à la fois. Aucune page ne rougit, aucun log ne le dit, et le
-- lecteur n'a aucun moyen de s'en apercevoir — c'est la définition même du mensonge
-- coûteux. D'où un contrôle qui recalcule, au lieu d'un contrôle qui regarde.
--
-- ── TROIS STATUTS, ET LE TROISIÈME EST LE PLUS IMPORTANT ───────────────────
--
--   VERT   — recalculé, identique.
--   ROUGE  — recalculé, différent. L'étape échoue.
--   VIDE   — la source est vide : le contrôle est TRIVIALEMENT vrai et ne prouve
--            RIEN. ⛔ Il n'est PAS compté comme vert. Sur ce lot, une vue hors
--            profil est vide par construction (son type n'est pas rattaché) : la
--            confondre avec une vue vérifiée rendrait la suite entière verte sur
--            une instance où rien n'a été calculé.
--
-- ── LE RÈGNE CONTRÔLÉ EST CALCULÉ, JAMAIS DÉCLARÉ ──────────────────────────
--
-- Le PNR doit être contrôlé sur **Plantae**, son règne dominant (65,6 % de
-- ses taxons), et non sur « un règne de confort ». Un règne déclaré dans un fichier
-- serait un règne CHOISI, et le jour où il devient marginal le contrôle passe au vert
-- sur les deux tiers manquants. Celui-ci est donc **mesuré à l'exécution** : c'est le
-- règne qui porte le plus d'observations dans l'instance. On ne peut pas le choisir.
--
-- ── CE QUE `SUM(nb_obs)` COMPTE VRAIMENT ───────────────────────────────────
--
-- ⛔ `nb_obs` d'une vue de zone compte des **RATTACHEMENTS**, pas des observations.
-- `cor_area_synthese` rattache une observation à TOUTES les zones que sa géométrie
-- intersecte, et c'est le comportement CORRECT de GeoNature : une observation dont
-- le polygone couvre trois communes est légitimement liée aux trois. Le défaut n'est
-- pas de compter les liens, c'est de les APPELER observations.
--
-- Le contrôle est donc en deux temps, et le second n'est pas une alerte :
--   1. `SUM(nb_obs)` ≡ le compte de PAIRES (observation × zone) du même périmètre.
--      Un écart ici est un vrai défaut : la vue a multiplié ou perdu des lignes.
--   2. `SUM(nb_obs)` contre `COUNT(DISTINCT id_synthese)` : leur rapport MESURE le
--      cross-zones. Il est affiché, jamais jugé — sur des points GBIF il vaut ~1,000
--      et sur des polygones il vaut davantage, sans que rien ne soit faux.
-- ════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;
SET work_mem = '256MB';

DROP TABLE IF EXISTS a4_parite;
CREATE TEMP TABLE a4_parite (
  ordre    int,
  controle text,
  attendu  numeric,
  obtenu   numeric,
  statut   text
);

-- ── Le règne dominant, mesuré ──────────────────────────────────────────────
DROP TABLE IF EXISTS a4_regne;
CREATE TEMP TABLE a4_regne AS
SELECT COALESCE(tref.regne, '(non renseigné)') AS regne,
       count(*)                                AS nb
  FROM gn_synthese.synthese s
  JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
  JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
 GROUP BY 1
 ORDER BY 2 DESC
 LIMIT 1;

SELECT regne AS "règne dominant (calculé, non déclaré)", nb AS observations FROM a4_regne;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. home_global_stats ≡ recalcul depuis les vues de zone
--
-- ⚠️ Ce contrôle n'attrape pas une erreur de formule (la vue et le recalcul ont la
-- même), il attrape une vue **PÉRIMÉE** : un refresh interrompu, ou joué avant le
-- rattachement. C'est le mode de panne réel d'une chaîne de vues en cascade.
-- ════════════════════════════════════════════════════════════════════════════
WITH live AS (
  SELECT 'com'::text AS area_type, COALESCE(SUM(nb_obs),0)::numeric AS obs,
         COUNT(DISTINCT cd_ref_sp)::numeric AS esp FROM web.observatoire_commune
  UNION ALL
  SELECT 'mailles', COALESCE(SUM(nb_obs),0), COUNT(DISTINCT cd_ref_sp) FROM web.observatoire_mailles
  UNION ALL
  SELECT 'pnr', COALESCE(SUM(nb_obs),0), COUNT(DISTINCT cd_ref_sp)
    FROM web.observatoire_protection WHERE type_zone = 'PNR'
)
INSERT INTO a4_parite
SELECT 10,
       'home_global_stats · ' || live.area_type || ' · total_obs',
       live.obs, h.total_obs::numeric,
       CASE WHEN live.obs = 0 THEN 'VIDE'
            WHEN live.obs = h.total_obs THEN 'VERT' ELSE 'ROUGE' END
  FROM live JOIN web.home_global_stats h USING (area_type);

-- ════════════════════════════════════════════════════════════════════════════
-- 2. territoire_stats_summary ≡ recalcul, zone par zone
--
-- Comparé sur le TOTAL et sur le NOMBRE DE ZONES : un total juste avec un nombre de
-- zones faux est le symptôme d'un `GROUP BY` qui a perdu des territoires, et le
-- total seul ne le voit pas.
-- ════════════════════════════════════════════════════════════════════════════
INSERT INTO a4_parite
SELECT 20,
       'territoire_stats_summary · com · zones',
       (SELECT count(DISTINCT insee)::numeric FROM web.observatoire_commune),
       (SELECT count(*)::numeric FROM web.territoire_stats_summary WHERE area_type = 'com'),
       CASE WHEN (SELECT count(*) FROM web.observatoire_commune) = 0 THEN 'VIDE'
            WHEN (SELECT count(DISTINCT insee) FROM web.observatoire_commune)
               = (SELECT count(*) FROM web.territoire_stats_summary WHERE area_type = 'com')
            THEN 'VERT' ELSE 'ROUGE' END;

-- `mailles` est PORTÉ par `territoire_stats_summary` depuis la story
-- backlog-choropleth-mailles-sans-filtre (2026-10-11). Le contrôle exigeait avant
-- l'ABSENTE, sur la prémisse que personne ne lisait ces lignes : elle était fausse. La
-- carte choroplèthe SANS filtre lit `/api/territoires/stats` pour tout type, et sur
-- une instance dont `mailles` est le SEUL type exposé, la carte restait vide (`200 []`).
--
-- Le client garde son court-circuit (`useTerritoireData.ts`, `Sidebar.tsx`) : les mailles
-- n'ont ni nom propre ni liste latérale. Ce n'est plus une raison de les retirer de la vue.
-- Même contrôle que le 20 : une ligne par maille peuplée de la source.
INSERT INTO a4_parite
SELECT 21,
       'territoire_stats_summary · mailles · zones',
       (SELECT count(DISTINCT code_zone)::numeric FROM web.observatoire_mailles),
       (SELECT count(*)::numeric FROM web.territoire_stats_summary WHERE area_type = 'mailles'),
       CASE WHEN (SELECT count(*) FROM web.observatoire_mailles) = 0 THEN 'VIDE'
            WHEN (SELECT count(DISTINCT code_zone) FROM web.observatoire_mailles)
               = (SELECT count(*) FROM web.territoire_stats_summary WHERE area_type = 'mailles')
            THEN 'VERT' ELSE 'ROUGE' END;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. SUM(nb_obs) ≡ les PAIRES (observation × zone) du même périmètre.
--
-- Le recalcul reproduit les filtres de la vue : mono-mois, absences et statuts de
-- validation écartés. ⚠️ Les deux prédicats sont écrits `(col IS NULL OR col <> …)`
-- comme dans les scripts du produit : un `<>` nu vaut NULL sur une colonne NULL et
-- EXCLUT la ligne, ce qui a vidé six vues en silence sur une instance en service.
-- ════════════════════════════════════════════════════════════════════════════
WITH nomenc AS (
  SELECT COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_OBS',   'No'), -1) AS id_no,
         COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '3'),  -1) AS id_v3,
         COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '4'),  -1) AS id_v4,
         COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '5'),  -1) AS id_v5
),
paires AS (
  SELECT bat.type_code,
         count(*)                        AS nb_paires,
         count(DISTINCT s.id_synthese)   AS nb_obs_distinctes
    FROM gn_synthese.synthese s
    JOIN gn_synthese.cor_area_synthese cas ON cas.id_synthese = s.id_synthese
    JOIN ref_geo.l_areas a                 ON a.id_area = cas.id_area
    JOIN ref_geo.bib_areas_types bat       ON bat.id_type = a.id_type
    JOIN taxonomie.taxref t                ON t.cd_nom = s.cd_nom
    JOIN taxonomie.taxref tref             ON tref.cd_nom = t.cd_ref
   CROSS JOIN nomenc n
   WHERE date_trunc('month', s.date_min) = date_trunc('month', s.date_max)
     AND (s.id_nomenclature_observation_status IS NULL
          OR s.id_nomenclature_observation_status <> n.id_no)
     AND (s.id_nomenclature_valid_status IS NULL
          OR s.id_nomenclature_valid_status <> ALL (ARRAY[n.id_v3, n.id_v4, n.id_v5]))
   GROUP BY bat.type_code
)
INSERT INTO a4_parite
SELECT 30,
       'paires · ' || v.vue || ' · SUM(nb_obs) ≡ paires (obs × zone)',
       p.nb_paires::numeric, v.somme,
       CASE WHEN v.somme = 0 THEN 'VIDE'
            WHEN v.somme = p.nb_paires THEN 'VERT' ELSE 'ROUGE' END
  FROM (
    SELECT 'observatoire_commune'   AS vue, 'COM' AS type_code,
           COALESCE(SUM(nb_obs),0)::numeric AS somme FROM web.observatoire_commune
    UNION ALL
    SELECT 'observatoire_mailles', 'M10', COALESCE(SUM(nb_obs),0) FROM web.observatoire_mailles
    UNION ALL
    SELECT 'observatoire_protection · PNR', 'PNR', COALESCE(SUM(nb_obs),0)
      FROM web.observatoire_protection WHERE type_zone = 'PNR'
  ) v
  JOIN paires p ON p.type_code = v.type_code;

-- ── Le gonflement cross-zones, MESURÉ et non jugé ──────────────────────────
-- ⚠️ Ce tableau n'est pas une alerte. Un rapport supérieur à 1 est le comportement
-- correct de GeoNature sur des géométries étendues. Il est ici parce que c'est le
-- chiffre qu'il faut avoir sous les yeux AVANT de lire un total de fiche : il dit de
-- combien un `SUM` cross-zones s'écarterait du nombre réel d'observations.
WITH nomenc AS (
  SELECT COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_OBS',   'No'), -1) AS id_no,
         COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '3'),  -1) AS id_v3,
         COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '4'),  -1) AS id_v4,
         COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '5'),  -1) AS id_v5
)
SELECT bat.type_code                                            AS type,
       count(*)                                                 AS paires,
       count(DISTINCT s.id_synthese)                            AS observations,
       round(count(*)::numeric
             / NULLIF(count(DISTINCT s.id_synthese), 0), 4)     AS gonflement
  FROM gn_synthese.synthese s
  JOIN gn_synthese.cor_area_synthese cas ON cas.id_synthese = s.id_synthese
  JOIN ref_geo.l_areas a                 ON a.id_area = cas.id_area
  JOIN ref_geo.bib_areas_types bat       ON bat.id_type = a.id_type
 CROSS JOIN nomenc n
 WHERE date_trunc('month', s.date_min) = date_trunc('month', s.date_max)
   AND (s.id_nomenclature_observation_status IS NULL
        OR s.id_nomenclature_observation_status <> n.id_no)
   AND (s.id_nomenclature_valid_status IS NULL
        OR s.id_nomenclature_valid_status <> ALL (ARRAY[n.id_v3, n.id_v4, n.id_v5]))
 GROUP BY bat.type_code
 ORDER BY 2 DESC;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. Le règne dominant, sur la vue de zone ET sur le catalogue d'espèces.
--
-- ⛔ Ce contrôle est celui qui mord sur un observatoire flore. Sur le PNR le règne
-- dominant est Plantae, et c'est **89 % de ses taxons qui n'ont pas de phylum dans
-- TaxRef** : un contrôle qui porterait sur Animalia y serait vert en ne regardant
-- qu'un tiers de l'instance.
-- ════════════════════════════════════════════════════════════════════════════
-- ⛔ DEUX PIÈGES DE GRAIN, ET LES DEUX RENDRAIENT CE CONTRÔLE FAUX EN PERMANENCE.
-- Relevés en relecture le 2026-09-22, avant toute exécution.
--
--   (a) `observatoire_especes_catalogue` est au grain **`cd_ref`**, pas `cd_ref_sp` :
--       il porte « 1 ligne/cd_ref INCLUANT les sous-espèces ». Le comparer à un
--       `COUNT(DISTINCT cd_ref_sp)` oppose deux grandeurs de NATURE différente — le
--       second replie la sous-espèce sur son espèce (INV-004), le premier non. L'écart
--       serait **légitime**, et le contrôle rouge à chaque passage. ⚠️ Un contrôle rouge
--       sans raison est pire qu'un contrôle absent : on finit par l'ignorer, ou par
--       « corriger » le produit pour lui donner raison.
--
--   (b) Le catalogue dérive de **`observatoire_commune` SEULE**, pas de l'union des
--       vues de zone. Une occurrence rattachée à une maille mais à aucune commune
--       (hors territoire) existe dans l'une et pas dans l'autre.
--
-- ⇒ On compare donc le catalogue à SA source, et sur les DEUX grains, chacun contre
--   son homologue. Le second contrôle est celui qui porte INV-004 : il rougit si le
--   repli infra-spécifique diverge entre la vue de zone et le catalogue.
-- ⛔ LE `VIDE` TESTE LE PÉRIMÈTRE COMPARÉ, PAS LA TABLE ENTIÈRE. Tester la vacuité de
-- TOUTE `observatoire_especes_catalogue` laisserait passer un `0 = 0` trivial pour le
-- règne mesuré si son sous-ensemble est vide alors que d'autres règnes ne le sont pas
-- (base multi-règnes partiellement peuplée) — un vert qui ne prouverait rien, sur le
-- contrôle même que ce lot construit pour ne jamais en laisser passer. La source
-- comparée (`observatoire_commune`, filtrée sur `r.regne`) est le périmètre exact
-- qu'il faut voir non-vide pour que la comparaison prouve quelque chose.
INSERT INTO a4_parite
SELECT 40,
       'règne dominant « ' || r.regne || ' » · catalogue ≡ observatoire_commune (grain cd_ref)',
       (SELECT count(DISTINCT cd_ref)::numeric FROM web.observatoire_commune o
         WHERE o.regne = r.regne),
       (SELECT count(*)::numeric FROM web.observatoire_especes_catalogue c
         WHERE c.regne = r.regne),
       CASE
         WHEN (SELECT count(*) FROM web.observatoire_commune o WHERE o.regne = r.regne) = 0 THEN 'VIDE'
         WHEN (SELECT count(DISTINCT cd_ref) FROM web.observatoire_commune o WHERE o.regne = r.regne)
            = (SELECT count(*) FROM web.observatoire_especes_catalogue c WHERE c.regne = r.regne)
         THEN 'VERT' ELSE 'ROUGE' END
  FROM a4_regne r;

-- INV-004 — le repli infra-spécifique ne diverge pas entre la vue de zone et le
-- catalogue. ⚠️ C'est le comptage que l'observatoire AFFICHE comme « nombre
-- d'espèces » : une divergence ici est un mensonge de compteur, cohérent d'une page
-- à l'autre et donc invisible.
INSERT INTO a4_parite
SELECT 41,
       'INV-004 · règne « ' || r.regne || ' » · espèces comptables (grain cd_ref_sp)',
       (SELECT count(DISTINCT cd_ref_sp)::numeric FROM web.observatoire_commune o
         WHERE o.regne = r.regne),
       (SELECT count(DISTINCT cd_ref_sp)::numeric FROM web.observatoire_especes_catalogue c
         WHERE c.regne = r.regne),
       CASE
         WHEN (SELECT count(*) FROM web.observatoire_commune o WHERE o.regne = r.regne) = 0 THEN 'VIDE'
         WHEN (SELECT count(DISTINCT cd_ref_sp) FROM web.observatoire_commune o WHERE o.regne = r.regne)
            = (SELECT count(DISTINCT cd_ref_sp) FROM web.observatoire_especes_catalogue c WHERE c.regne = r.regne)
         THEN 'VERT' ELSE 'ROUGE' END
  FROM a4_regne r;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. INV-004 : le contrat de `cd_ref_sp`, formulé EN NÉGATIF.
--
-- ⛔ LE PIÈGE EST ICI, ET IL EST EXACTEMENT INVERSE DE L'INTUITION. Un contrôle
-- « cd_ref_sp IS NOT NULL partout » serait VERT sur une base fautive et
-- certifierait le sur-comptage : `NULL` veut dire « ce taxon n'est PAS une espèce »
-- (genre, famille, ordre…), et le `COALESCE(…, cd_ref)` qui le remplissait avait
-- baptisé espèce tout ce qui n'en est pas une : **+18,4 %** sur une base régionale de
-- référence, 9 381 affichés pour 7 921 réelles.
--
-- Le contrôle exige donc le contraire : tout taxon de rang NON TERMINAL doit être
-- ABSENT de la carte des espèces, et tout taxon de rang terminal (ES, AGES) doit
-- y être.
-- ════════════════════════════════════════════════════════════════════════════
-- ⛔ DEUX ÉNONCÉS VOISINS, UN SEUL EST VRAI — et le faux rougirait sur 16 056 lignes
-- parfaitement correctes. Relevé en relecture le 2026-09-22, avant exécution.
--
--   FAUX  : « tout membre de la carte est de rang ES ou AGES ». La carte contient
--           aussi les rangs **infra-espèce** (`SSES`, `VAR`, `FO`, `CAR`, `FOES`,
--           `SSFO`, `RACE`, `MO`) — c'est même sa raison d'être : les replier sur leur
--           espèce parente. Mesuré sur la même base : 228 039 lignes, dont **16 056
--           repliées** (~7 %).
--   VRAI  : « tout membre de la carte POINTE un taxon de rang terminal », et « aucun
--           rang SUPRA-espèce n'y figure ».
--
-- Le second énoncé est celui qui porte le défaut mesuré : le `COALESCE(…, cd_ref)`
-- d'origine faisait entrer les rangs supra et **baptisait espèce tout ce qui n'en est
-- pas une** (+18,4 % sur la même base, 9 381 affichés pour 7 921 réelles, dont **1 062
-- genres** sur les 1 460 taxons sur-comptés).
--
-- ⛔ Et le contrôle naïf en sens inverse — « `cd_ref_sp IS NOT NULL` partout » — serait
-- VERT sur une base fautive et **certifierait** le sur-comptage. C'est pourquoi les
-- deux contrôles ci-dessous sont écrits en NÉGATIF, attendu 0.
INSERT INTO a4_parite
SELECT 50,
       'carte des espèces · la carte pointe TOUJOURS un rang terminal ES/AGES (attendu 0 écart)',
       0::numeric,
       (SELECT count(*)::numeric
          FROM web.taxref_species_map m
          JOIN taxonomie.taxref t ON t.cd_nom = m.cd_ref_sp
         WHERE t.id_rang NOT IN ('ES', 'AGES')),
       CASE WHEN (SELECT count(*) FROM web.taxref_species_map) = 0 THEN 'VIDE'
            WHEN (SELECT count(*)
                    FROM web.taxref_species_map m
                    JOIN taxonomie.taxref t ON t.cd_nom = m.cd_ref_sp
                   WHERE t.id_rang NOT IN ('ES', 'AGES')) = 0
            THEN 'VERT' ELSE 'ROUGE' END;

-- Aucun rang SUPRA-espèce dans la carte. Le genre est nommé en premier parce qu'il est
-- le cas MESURÉ du sur-comptage, et parce qu'il est invisible aux gardes de FORME de
-- l'arbre du vivant : un genre porte une famille renseignée, donc il ne crée ni feuille
-- auto-référente ni bucket « Inconnu » — il gonfle seulement le compte de sa famille.
INSERT INTO a4_parite
SELECT 52,
       'carte des espèces · aucun rang supra-espèce (GN, FM, OR, CL, PH, KD) dans la carte (attendu 0)',
       0::numeric,
       (SELECT count(*)::numeric
          FROM web.taxref_species_map m
          JOIN taxonomie.taxref t ON t.cd_nom = m.cd_ref
         WHERE t.id_rang IN ('GN', 'FM', 'OR', 'CL', 'PH', 'KD')),
       CASE WHEN (SELECT count(*) FROM web.taxref_species_map) = 0 THEN 'VIDE'
            WHEN (SELECT count(*)
                    FROM web.taxref_species_map m
                    JOIN taxonomie.taxref t ON t.cd_nom = m.cd_ref
                   WHERE t.id_rang IN ('GN', 'FM', 'OR', 'CL', 'PH', 'KD')) = 0
            THEN 'VERT' ELSE 'ROUGE' END;

-- Et le pendant POSITIF, sur les seuls taxons réellement observés : une carte vide
-- passerait le contrôle négatif ci-dessus sans rien prouver.
INSERT INTO a4_parite
SELECT 51,
       'carte des espèces · espèces observées (rang ES/AGES) présentes dans la carte',
       (SELECT count(DISTINCT tref.cd_nom)::numeric
          FROM gn_synthese.synthese s
          JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
          JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
         WHERE tref.id_rang IN ('ES', 'AGES')),
       (SELECT count(DISTINCT tref.cd_nom)::numeric
          FROM gn_synthese.synthese s
          JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
          JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
          JOIN web.taxref_species_map m ON m.cd_ref = tref.cd_nom
         WHERE tref.id_rang IN ('ES', 'AGES')),
       CASE
         WHEN (SELECT count(*) FROM gn_synthese.synthese) = 0 THEN 'VIDE'
         WHEN (SELECT count(DISTINCT tref.cd_nom)
                 FROM gn_synthese.synthese s
                 JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
                 JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
                WHERE tref.id_rang IN ('ES', 'AGES'))
            = (SELECT count(DISTINCT tref.cd_nom)
                 FROM gn_synthese.synthese s
                 JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
                 JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
                 JOIN web.taxref_species_map m ON m.cd_ref = tref.cd_nom
                WHERE tref.id_rang IN ('ES', 'AGES'))
         THEN 'VERT' ELSE 'ROUGE' END;

-- ── Verdict ────────────────────────────────────────────────────────────────
SELECT controle, attendu, obtenu,
       CASE WHEN attendu IS DISTINCT FROM obtenu
            THEN round(obtenu - attendu, 3)::text ELSE '' END AS ecart,
       statut
  FROM a4_parite ORDER BY ordre, controle;

DO $ctl$
DECLARE r int; v int; g int;
BEGIN
  SELECT count(*) FILTER (WHERE statut = 'ROUGE'),
         count(*) FILTER (WHERE statut = 'VIDE'),
         count(*) FILTER (WHERE statut = 'VERT')
    INTO r, v, g FROM a4_parite;

  RAISE NOTICE 'A4-40 · % vert(s), % vide(s), % rouge(s)', g, v, r;

  -- ⚠️ Les VIDE ne sont pas une erreur (une vue hors profil est vide par
  -- construction), mais ils ne sont PAS DES PREUVES : ils sont nommés à part pour
  -- qu'on ne lise jamais « suite verte » là où rien n'a été vérifié.
  IF v > 0 THEN
    RAISE WARNING 'A4-40 · % contrôle(s) NON PROUVÉ(S) (source vide) — ne pas les '
                  'lire comme verts. Attendu pour un type hors profil.', v;
  END IF;

  IF r > 0 THEN
    RAISE EXCEPTION
      'A4-40 ROUGE — % contrôle(s) de parité en écart. Une vue qui diverge du calcul '
      'en direct ne casse RIEN de visible : elle sert des chiffres faux, cohérents '
      'entre eux, sur toutes les pages. Relire le tableau ci-dessus AVANT de '
      'rafraîchir quoi que ce soit.', r;
  END IF;
END
$ctl$;
