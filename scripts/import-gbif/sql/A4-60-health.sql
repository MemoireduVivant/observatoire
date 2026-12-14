-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ════════════════════════════════════════════════════════════════════════════
-- A4 · étape 60 : calculer `HEALTH_EXPECTED_VMS`, APRÈS coup.
--
-- ⛔ LE MODE DE PANNE QU'ON ÉVITE ICI COÛTE UNE DEMI-JOURNÉE À DIAGNOSTIQUER.
-- Une vue déclarée attendue mais absente renvoie `'error'` en permanence, et
-- **la plateforme qui suit la sonde de santé redémarre le conteneur en boucle**. Le symptôme, côté
-- humain, est « le site est parfois là, parfois pas » — c'est-à-dire le pire énoncé
-- possible pour partir en recherche, parce qu'il ne pointe vers rien.
--
-- ⇒ La variable est donc renseignée **APRÈS** que les vues existent, à partir de ce
--   qui existe RÉELLEMENT, jamais d'avance et jamais d'après une intention.
--
-- ── LA SÉMANTIQUE DU HEALTH-CHECK, ET CE QU'ELLE IMPLIQUE ──────────────────
--
-- `/api/health` teste la JOIGNABILITÉ, pas la fraîcheur : une vue existante mais
-- VIDE répond `'ok'` (c'est délibéré — sinon un déploiement dont les vues ne sont
-- pas encore peuplées ferait boucler la plateforme, exactement ce qu'on fuit). Une vue
-- déclarée n'est donc pas une vue dont on garantit les données ; c'est une vue dont
-- on garantit l'existence. Le contrôle ci-dessous ajoute la vérification que le
-- health-check NE FAIT PAS : la vue attendue porte-t-elle des lignes ?
--
-- ── CE QUI N'Y FIGURE JAMAIS ───────────────────────────────────────────────
--
-- Les vues d'agrégat à repli gracieux (`home_global_stats`, `home_commune_stats`,
-- `territoire_stats_summary`, `observatoire_taxon_*`, `calendrier_densite`,
-- `taxref_species_map`, `especes_catalogue`, `espece_temporel`) n'entrent JAMAIS
-- dans cette variable : elles retombent sur du live ou sur du vide, et les déclarer
-- provoquerait précisément la boucle qu'on veut éviter (INV-005).
-- ⛔ Cette exclusion n'a rien à vérifier côté forme : `HEALTH_EXPECTED_VMS` n'accepte
-- que les sept clés de type de territoire, et la route ignore tout le reste. Le
-- risque réel n'est pas d'y écrire une vue d'agrégat, c'est d'y écrire un TYPE que
-- l'instance ne provisionne pas. C'est ce que contrôle G1 ci-dessous.
-- ════════════════════════════════════════════════════════════════════════════

\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;

-- Le profil de l'instance, passé en paramètre (jamais écrit dans un script).
DROP TABLE IF EXISTS a4_profil_h;
CREATE TEMP TABLE a4_profil_h AS
SELECT trim(t) AS type_code
  FROM unnest(string_to_array(:'types_zones', ',')) AS t
 WHERE trim(t) <> '';

-- ── Correspondance type de zone → clé de health-check ──────────────────────
-- ⚠️ Ce n'est PAS un périmètre d'instance, c'est la nomenclature du PRODUIT
-- (`VmKey` de `src/app/api/health/route.ts`) : elle est la même pour tous les
-- tenants. `PNR` et `RNN` partagent `observatoire_protection`, discriminées par
-- `type_zone` — d'où deux clés pour une seule vue.
DROP TABLE IF EXISTS a4_vmkey;
CREATE TEMP TABLE a4_vmkey (type_code text, vm_key text, vue text, type_zone text);
INSERT INTO a4_vmkey VALUES
  ('COM',     'com',     'observatoire_commune',    NULL),
  ('ZNIEFF1', 'znieff',  'observatoire_znieff',     NULL),
  ('ENS',     'ens',     'observatoire_ens',        NULL),
  ('PNR',     'pnr',     'observatoire_protection', 'PNR'),
  ('RNN',     'rnn',     'observatoire_protection', 'RNN'),
  ('EPCI',    'epci',    'observatoire_epci',       NULL),
  ('M10',     'mailles', 'observatoire_mailles',    NULL);

-- ── État réel de chaque vue de territoire ──────────────────────────────────
DROP TABLE IF EXISTS a4_etat;
CREATE TEMP TABLE a4_etat AS
SELECT k.type_code,
       k.vm_key,
       k.vue,
       EXISTS (SELECT 1 FROM pg_matviews m
                WHERE m.schemaname = 'web' AND m.matviewname = k.vue) AS existe,
       (p.type_code IS NOT NULL)                                      AS dans_profil
  FROM a4_vmkey k
  LEFT JOIN a4_profil_h p ON p.type_code = k.type_code;

-- Le peuplement, lu vue par vue. ⚠️ Un `EXECUTE` par ligne plutôt qu'un `UNION` en
-- dur : une vue absente ferait échouer le `UNION` entier en `42P01`, et l'étape
-- s'arrêterait avant d'avoir pu DIRE laquelle manque.
ALTER TABLE a4_etat ADD COLUMN lignes bigint;

DO $ctl$
DECLARE r record; n bigint;
BEGIN
  FOR r IN SELECT type_code, vue, existe FROM a4_etat LOOP
    IF r.existe THEN
      EXECUTE format(
        'SELECT count(*) FROM web.%I %s',
        r.vue,
        CASE WHEN r.type_code IN ('PNR', 'RNN')
             THEN format('WHERE type_zone = %L', r.type_code) ELSE '' END
      ) INTO n;
    ELSE
      n := NULL;
    END IF;
    UPDATE a4_etat SET lignes = n WHERE type_code = r.type_code;
  END LOOP;
END
$ctl$;

\echo ''
\echo '── État des vues de territoire ───────────────────────────────────────'

SELECT type_code                                         AS type,
       vm_key                                            AS cle_health,
       CASE WHEN dans_profil THEN 'oui' ELSE '—' END     AS profil,
       CASE WHEN existe THEN 'oui' ELSE '⛔ ABSENTE' END AS vue_existe,
       COALESCE(lignes::text, '—')                       AS lignes
  FROM a4_etat
 ORDER BY dans_profil DESC, type_code;

-- ── La valeur à poser ──────────────────────────────────────────────────────
\echo ''
\echo '── Valeur à poser dans l''environnement de l''instance ─────────────────'

SELECT 'HEALTH_EXPECTED_VMS=' ||
       COALESCE(string_agg(vm_key, ',' ORDER BY vm_key), '')  AS "à recopier tel quel"
  FROM a4_etat
 WHERE dans_profil AND existe AND COALESCE(lignes, 0) > 0;

-- ── G1, G2, G3 ─────────────────────────────────────────────────────────────
DO $ctl$
DECLARE
  absentes text;
  vides    text;
  retenu   text;
BEGIN
  -- G1 · un type du profil dont la vue n'existe pas : la déclarer ferait boucler
  --      la plateforme. Ne pas la déclarer laisserait le territoire muet. Les deux sont
  --      mauvais : c'est la CRÉATION qui manque, pas la déclaration.
  SELECT string_agg(type_code || ' → web.' || vue, ', ' ORDER BY type_code)
    INTO absentes FROM a4_etat WHERE dans_profil AND NOT existe;

  IF absentes IS NOT NULL THEN
    RAISE EXCEPTION
      'A4-60 ROUGE (G1) — le profil déclare des types dont la vue N''EXISTE PAS : %. '
      '⛔ Ne PAS les inscrire dans HEALTH_EXPECTED_VMS pour « faire passer » : une vue '
      'attendue et absente renvoie error en permanence et fait REDÉMARRER le conteneur '
      'toutes les 90 secondes, avec pour seul symptôme « le site est parfois là, '
      'parfois pas ». Créer les vues (étape 30) d''abord.', absentes;
  END IF;

  -- G2 · une vue du profil existante mais VIDE. Le health-check la dira `ok`
  --      (il teste la joignabilité), et c'est précisément pour ça que le contrôle
  --      est ici : personne d'autre ne le verra.
  SELECT string_agg(type_code, ', ' ORDER BY type_code)
    INTO vides FROM a4_etat WHERE dans_profil AND existe AND COALESCE(lignes, 0) = 0;

  IF vides IS NOT NULL THEN
    RAISE EXCEPTION
      'A4-60 ROUGE (G2) — des types du profil ont une vue VIDE : %. /api/health la '
      'dira « ok » (il teste la joignabilité, pas la fraîcheur) et le site servira un '
      'territoire sans données, sans qu''aucun signal ne le dise. Causes habituelles : '
      'rattachement non joué pour ce type (étape 10), ou refresh antérieur au '
      'rattachement (étape 30).', vides;
  END IF;

  -- G3 · rien à déclarer du tout : l'instance n'a aucun territoire servi.
  SELECT string_agg(vm_key, ',' ORDER BY vm_key) INTO retenu
    FROM a4_etat WHERE dans_profil AND existe AND COALESCE(lignes, 0) > 0;

  IF retenu IS NULL THEN
    RAISE EXCEPTION
      'A4-60 ROUGE (G3) — aucune vue de territoire peuplée : il n''y a rien à '
      'déclarer, et rien à servir. Reprendre au rattachement (étape 10).';
  END IF;

  RAISE NOTICE 'A4-60 · HEALTH_EXPECTED_VMS=% — % type(s) servis, vues peuplées.',
               retenu, array_length(string_to_array(retenu, ','), 1);
END
$ctl$;
