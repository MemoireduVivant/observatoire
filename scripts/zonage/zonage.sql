-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Le contrat « zonage » : registre des types, liens, publication (story
-- backlog-territoires-1-contrat-zonage, décisions D-T1, D-T4, D-T5, D-T7, D-T14 du cadrage
-- `backlog-territoires-cadrage.md`). Documentation : `docs/zonage/contrat.md`.
--
-- Ordre de jeu (D1-2), par le compte de fabrication, trois fichiers dans cet ordre :
--   psql -v ON_ERROR_STOP=1 -X -f scripts/sensibilite/couche_diffusion.sql \
--        -f scripts/sensibilite/adaptateur_web.sql -f scripts/zonage/zonage.sql     # base GeoNature
--   psql -v ON_ERROR_STOP=1 -X -f scripts/sensibilite/couche_diffusion.sql \
--        -f scripts/sensibilite/adaptateur_mdv.sql -f scripts/zonage/zonage.sql     # base mdv-pipeline
-- L'adaptateur crée le schéma `zonage` et ses deux vues de source (`zonage.source_zone`,
-- `zonage.source_lien`) ; ce fichier pose le reste, dont `sensi.source_obs_zone`, que la couche
-- de diffusion lit : la couche lit ses liens par le contrat zonage. Une vue ne se crée pas sur une
-- relation absente, d'où l'ordre. La publication se lance par `construire_couche.sql`, dans la même
-- transaction que la couche (D1-7).
--
-- Ce fichier DÉFINIT le zonage ; il ne le publie pas. Idempotent : le rejouer ne change ni le
-- registre (les types déjà inscrits ne sont pas réécrits) ni ce qui est publié. Il ne nomme aucune
-- source (ni GeoNature, ni `mdv`, ni `id_area` hors de l'alias que la couche attend) et ne lit pas
-- l'horloge (garde vitest `src/lib/zonage/__tests__/contratZonage.test.ts`).
--
-- Décisions (story 1) :
--   D1-1  deux schémas à noms fixes : `zonage` (fabrication seule, comme `sensi`) et, pour ce que
--         l'application lira, `diffusion` (`zonage_type`, `zonage_zone`).
--   D1-2  ordre de jeu : cœur de la couche, adaptateur, ce fichier.
--   D1-3  l'identité d'une zone est (code source du type, code) ; `id_zone` n'est qu'une clé de
--         jointure, valable dans une génération.
--   D1-4  `enable` (GeoNature) hors du contrat : ignoré, jamais affiché (D-T4). Seul l'adaptateur
--         `web` le rend encore à `sensi.source_unites`, dont le contrat est inchangé.
--   D1-5  les zones publiées d'un type sont celles qui portent au moins un lien public (exact ou
--         dilué), jamais celles des liens de la source : une zone qui ne porte que des
--         observations non diffusées ne se publie pas.
--   D1-6  le registre porte les 7 types historiques (bloc `types-historiques`, égal à
--         `src/lib/territoireConfig.ts`) ; le TS reste la source des libellés des historiques, le
--         registre publié celle des types de la base (story backlog-territoires-5).
--   D1-7  publication dans la transaction de la construction de la couche : `_new`, assertions,
--         `RENAME`. Un échec laisse la couche et le zonage précédents servis.
--   D1-8  `surface_m2` et `part_emprise` : noms réservés en fin de `diffusion.zonage_zone` ;
--         `part_emprise` posée par la story 6 (D6-8, D6-9 ci-dessous), `surface_m2` réservée pour la
--         story 9 (surfaces en geography).
--   D1-9  `geom_cadrage` égale `geom` (ce que la route `bbox` calcule aujourd'hui).
--
-- Décisions (story backlog-territoires-2, rattachement par la fabrication) :
--   D2-1  les liens calculés vivent dans la fabrication (`zonage.lien_calcule`, une partition par
--         type), jamais dans la source ; `zonage.lien` réunit les deux provenances.
--   D2-3  les types servis sont ceux du profil (`zonage.profil_rattachement`), rempli par l'opérateur.
--   D2-4  une provenance par type, exclusive, fixée au premier passage de `calculer_liens.sql` ; un
--         changement ensuite refuse la construction (`zonage.verifier_rattachement()`).
--   D2-5  la couverture de chaque type du profil est publiée telle quelle, sans seuil
--         (`diffusion.zonage_couverture`).
--   D2-7  garde de fraîcheur : un type calculé sur d'autres observations, ou sur d'autres zones,
--         refuse la construction (revue du 2026-10-14 : les zones sont dans l'empreinte).
-- Le calcul lui-même est `scripts/zonage/calculer_liens.sql`, joué par type (D2-2, D2-6).
--
-- Décisions (story backlog-territoires-3, emprise de l'instance) :
--   D3-1  l'emprise est l'unique zone (`INSTANCE`) du type `emprise` / `EMPRISE`, famille
--         `instance`, provenance `declaree` ; le type n'est inscrit que par la déclaration, jamais
--         par le bloc `types-historiques` (publier() refuserait sinon toute construction).
--   D3-2  les zones déclarées vivent dans `zonage.zone_declaree` (identifiants négatifs), créée
--         par l'adaptateur et réunie par lui à `zonage.source_zone` ; ce fichier pose sa clé
--         étrangère vers le registre.
--   D3-3  la déclaration est un geste de fabrication (`scripts/zonage/declarer_emprise.sql`),
--         depuis des zones de la source nommées par type et codes ; les fonctions ci-dessous en
--         portent la logique, le script leur passe l'horloge.
--
-- Décision (story backlog-territoires-4, VM générique) :
--   D4-12 le zonage publié est trois VUES de `diffusion` sur des tables de la fabrication
--         (`zonage.publie_*`), redéfinies au même OID à chaque publication, comme
--         `diffusion.obs_diffusion` : la VM générique les lit, et une table renommée puis
--         supprimée ferait échouer toute publication suivante. D1-7 tient : `_new`, assertions,
--         `RENAME`, dans la transaction de la couche.
--
-- Décisions (story backlog-territoires-6, seuil et exceptions) :
--   D6-8  seule `part_emprise` est posée, en fin de `diffusion.zonage_zone` ; `surface_m2` n'a pas
--         de lecteur et reste réservée pour la story 9.
--   D6-9  la part se calcule dans `publier()`, à chaque construction de la couche, pour toutes les
--         zones publiées : surface commune avec l'emprise publiée, divisée par la surface de la
--         zone, en mètres Lambert-93. Un contact par une arête vaut 0. Sans emprise publiée : NULL.
--
-- Décision (story backlog-zones-vides-2-communes, zones sans observation) :
--   DZV-1 l'accueil peut montrer les zones sans observation (`zones_affichees = referentiel`), et
--         avec une emprise il ne les montre que si leur part le dit. Une telle zone n'a pas de
--         ligne dans `diffusion.zonage_zone` (la liste vient des rattachements, D1-5) : sa part
--         se calcule ici, à côté, dans `diffusion.zonage_part_hors_liens`, pour les zones de la
--         source sans lien public dont la boîte rencontre celle de l'emprise. Une zone sans ligne
--         est hors de l'emprise. Sans emprise publiée, la vue est vide.
--
-- Décision (story backlog-territoires-8, types administratifs) :
--   D8-1  quatre types du catalogue (DEP, REG, SCOT, SCEN) s'inscrivent seuls au registre quand la
--         source porte au moins deux zones du code ; la construction reste un geste d'opérateur.
--         SCOT et SCEN entrent dans `sensi.type_zone_publie` : sans eux, `publier()` refuse.

CREATE SCHEMA IF NOT EXISTS zonage;

-- ── Registre des types (D1-6) ───────────────────────────────────────────────────────────────
-- `id_type` est l'identifiant produit (celui des URL), `code_source` le code du type dans la
-- source. Familles et provenances s'étendent par les stories suivantes (3 : emprise de
-- l'instance ; 10 : pays), d'où des contraintes nommées, reposées à chaque passage.

CREATE TABLE IF NOT EXISTS zonage.type (
  id_type text NOT NULL PRIMARY KEY,
  code_source text NOT NULL UNIQUE,
  libelle text NOT NULL,
  libelle_singulier text NOT NULL,
  famille text NOT NULL,
  provenance text NOT NULL
);
ALTER TABLE zonage.type DROP CONSTRAINT IF EXISTS type_id_type_check;
ALTER TABLE zonage.type ADD CONSTRAINT type_id_type_check CHECK (id_type ~ '^[a-z][a-z0-9_]*$');
ALTER TABLE zonage.type DROP CONSTRAINT IF EXISTS type_famille_check;
ALTER TABLE zonage.type ADD CONSTRAINT type_famille_check
  CHECK (famille IN ('administratif', 'espaces_naturels', 'grille', 'instance'));
ALTER TABLE zonage.type DROP CONSTRAINT IF EXISTS type_provenance_check;
ALTER TABLE zonage.type ADD CONSTRAINT type_provenance_check CHECK (provenance IN ('source', 'declaree'));

-- Les zones déclarées par la fabrication (story backlog-territoires-3, D3-2) : la table naît dans
-- l'adaptateur, avant le registre ; sa clé étrangère se pose ici, reposée à chaque passage.
ALTER TABLE zonage.zone_declaree DROP CONSTRAINT IF EXISTS zone_declaree_code_source_fkey;
ALTER TABLE zonage.zone_declaree ADD CONSTRAINT zone_declaree_code_source_fkey
  FOREIGN KEY (code_source) REFERENCES zonage.type (code_source);

-- Le bloc égale `TYPES_HISTORIQUES` (`src/lib/zonage/contratZonage.ts`) tuple pour tuple (test AC7).
INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance) VALUES
  -- types-historiques:debut
  ('com', 'COM', 'Communes', 'Commune', 'administratif', 'source'),
  ('znieff', 'ZNIEFF1', 'ZNIEFF Type I', 'ZNIEFF Type I', 'espaces_naturels', 'source'),
  ('ens', 'ENS', 'Espaces naturels sensibles', 'Espace naturel sensible', 'espaces_naturels', 'source'),
  ('pnr', 'PNR', 'Parcs naturels régionaux', 'Parc naturel régional', 'espaces_naturels', 'source'),
  ('rnn', 'RNN', 'Réserves naturelles nationales', 'Réserve naturelle nationale', 'espaces_naturels', 'source'),
  ('epci', 'EPCI', 'Intercommunalités', 'Intercommunalité', 'administratif', 'source'),
  ('mailles', 'M10', 'Mailles 10×10 km', 'Maille 10×10 km', 'grille', 'source')
  -- types-historiques:fin
ON CONFLICT DO NOTHING;

-- Les grilles autres que la grille servie (story backlog-territoires-7, D7-2) : chaque taille de
-- maille est un type distinct (D-T8). Inscrite seulement si la source porte au moins deux zones du
-- code (une grille à une zone ne serait jamais proposée, D-T10), lue par la vue de l'adaptateur.
-- Inscrite, une grille est « à construire » dans l'admin : seul l'opérateur la construit, en la
-- mettant au profil (D-T2). `ON CONFLICT DO NOTHING` sans cible : une grille déjà inscrite, même
-- sous un autre identifiant (code_source UNIQUE), garde sa ligne. Le bloc égale `TYPES_GRILLES`
-- (`src/lib/zonage/contratZonage.ts`, dérivé de `src/lib/grilleMailles.ts`) tuple pour tuple.
INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance)
SELECT g.id_type, g.code_source, g.libelle, g.libelle_singulier, g.famille, g.provenance
  FROM (VALUES
  -- types-grilles:debut
  ('m1', 'M1', 'Mailles 1×1 km', 'Maille 1×1 km', 'grille', 'source'),
  ('m2', 'M2', 'Mailles 2×2 km', 'Maille 2×2 km', 'grille', 'source'),
  ('m5', 'M5', 'Mailles 5×5 km', 'Maille 5×5 km', 'grille', 'source'),
  ('m20', 'M20', 'Mailles 20×20 km', 'Maille 20×20 km', 'grille', 'source'),
  ('m50', 'M50', 'Mailles 50×50 km', 'Maille 50×50 km', 'grille', 'source')
  -- types-grilles:fin
  ) AS g (id_type, code_source, libelle, libelle_singulier, famille, provenance)
 WHERE (SELECT count(*) FROM (SELECT 1 FROM zonage.source_zone s WHERE s.code_source = g.code_source LIMIT 2) deux) >= 2
ON CONFLICT DO NOTHING;

-- Les types administratifs et les sites de conservation (story backlog-territoires-8, D8T-1) :
-- départements, régions, schémas de cohérence territoriale, sites des Conservatoires d'espaces
-- naturels. Inscrits seulement si la source porte au moins deux zones du code (un type à une zone
-- ne serait jamais proposé, D-T10), lue par la vue de l'adaptateur. Inscrit, un type est « à
-- construire » dans l'admin : seul l'opérateur le construit, en le mettant au profil (D-T2).
-- `ON CONFLICT DO NOTHING` sans cible : un type déjà inscrit, même sous un autre identifiant
-- (code_source UNIQUE), garde sa ligne. Aucun type propre à un tenant (D-T17) : un autre code
-- s'inscrit à la main (runbook 12) et doit entrer dans `sensi.type_zone_publie`. Le bloc égale
-- `TYPES_CATALOGUE` (`src/lib/zonage/contratZonage.ts`) tuple pour tuple.
INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance)
SELECT c.id_type, c.code_source, c.libelle, c.libelle_singulier, c.famille, c.provenance
  FROM (VALUES
  -- types-catalogue:debut
  ('dep', 'DEP', 'Départements', 'Département', 'administratif', 'source'),
  ('reg', 'REG', 'Régions', 'Région', 'administratif', 'source'),
  ('scot', 'SCOT', 'Schémas de cohérence territoriale', 'Schéma de cohérence territoriale', 'administratif', 'source'),
  ('scen', 'SCEN', 'Sites des Conservatoires d’espaces naturels', 'Site d’un Conservatoire d’espaces naturels', 'espaces_naturels', 'source')
  -- types-catalogue:fin
  ) AS c (id_type, code_source, libelle, libelle_singulier, famille, provenance)
 WHERE (SELECT count(*) FROM (SELECT 1 FROM zonage.source_zone s WHERE s.code_source = c.code_source LIMIT 2) deux) >= 2
ON CONFLICT DO NOTHING;

-- ── Le rattachement par la fabrication (story backlog-territoires-2) ────────────────────────
-- Le profil (D2-3) : les types que l'instance sert, `COM` compris même quand les communes ne sont
-- pas affichées (huit vues du monde espèce en dépendent). Inscrit par l'opérateur (runbook 12,
-- « Rattachement des zones ») ; la story 5 y reliera le choix de l'admin. Aucune valeur par défaut
-- pour `ajoute_le` : ce fichier ne lit pas l'horloge.
CREATE TABLE IF NOT EXISTS zonage.profil_rattachement (
  code_source text NOT NULL PRIMARY KEY REFERENCES zonage.type (code_source),
  ajoute_le timestamptz NOT NULL,
  ajoute_par text NOT NULL
);

-- Les liens calculés (D2-1) : la table mère reste vide, chaque type du profil en provenance
-- `fabrication` y a sa partition, posée par `calculer_liens.sql` (D2-6), clé primaire
-- `(id_synthese, id_zone)` sur la partition.
CREATE TABLE IF NOT EXISTS zonage.lien_calcule (
  id_synthese integer NOT NULL,
  id_zone integer NOT NULL,
  code_source text NOT NULL,
  code text
) PARTITION BY LIST (code_source);

-- Une ligne par type du profil, écrite par la dernière passe de `calculer_liens.sql` : la
-- provenance (D2-4), la couverture (D2-5), l'empreinte des observations et celle des zones du type
-- (D2-7). Un type retiré du profil perd sa ligne, et ses liens calculés ne sont plus lus.
CREATE TABLE IF NOT EXISTS zonage.rattachement (
  code_source text NOT NULL PRIMARY KEY REFERENCES zonage.profil_rattachement (code_source) ON DELETE CASCADE,
  provenance text NOT NULL,
  nb_obs bigint NOT NULL,
  nb_obs_liees bigint NOT NULL,
  nb_obs_sans_lien bigint NOT NULL,
  nb_obs_manquantes bigint NOT NULL,
  nb_liens bigint NOT NULL,
  nb_zones bigint NOT NULL,
  empreinte_obs text NOT NULL,
  empreinte_zones text NOT NULL,
  duree_s numeric NOT NULL,
  calcule_le timestamptz NOT NULL
);
ALTER TABLE zonage.rattachement DROP CONSTRAINT IF EXISTS rattachement_provenance_check;
ALTER TABLE zonage.rattachement ADD CONSTRAINT rattachement_provenance_check
  CHECK (provenance IN ('source', 'fabrication'));

-- ── Les liens observation × zone ────────────────────────────────────────────────────────────
-- Les liens de la source pour tout type qui n'est pas calculé, plus les liens calculés des types
-- en provenance `fabrication` (D2-1, D2-4) : jamais les deux pour un même type. Colonnes
-- inchangées depuis la story 1.

CREATE OR REPLACE VIEW zonage.lien AS
SELECT l.id_synthese, l.id_zone, l.code_source, l.code, 'source'::text AS provenance
  FROM zonage.source_lien l
 WHERE NOT EXISTS (SELECT 1 FROM zonage.rattachement r
                    WHERE r.code_source = l.code_source AND r.provenance = 'fabrication')
UNION ALL
SELECT c.id_synthese, c.id_zone, c.code_source, c.code, 'fabrication'::text AS provenance
  FROM zonage.lien_calcule c
 WHERE EXISTS (SELECT 1 FROM zonage.rattachement r
                WHERE r.code_source = c.code_source AND r.provenance = 'fabrication');

-- La vue de contrat que la couche lit (`CONTRAT_ADAPTATEUR.source_obs_zone`,
-- `src/lib/sensibilite/coucheDiffusion.ts`) : `zonage.lien` aux noms de la couche. Colonnes, types
-- et ordre inchangés, sinon `CREATE OR REPLACE VIEW` refuse sur une base déjà posée.
CREATE OR REPLACE VIEW sensi.source_obs_zone AS
SELECT l.id_synthese, l.id_zone AS id_area, l.code_source AS type_code, l.code AS area_code
  FROM zonage.lien l;

-- ── Garde du rattachement (D2-4, D2-7) ──────────────────────────────────────────────────────
-- L'empreinte des observations du contrat : compte, minimum, maximum et somme des identifiants.
-- Relevée par chaque passe de `calculer_liens.sql`, comparée ici avant la construction. Un réimport
-- `mdv` renumérote les identifiants (`TRUNCATE … CASCADE`) : l'empreinte change, la construction
-- refuse au lieu de servir des liens qui rattachent des observations à des zones qui ne sont pas
-- les leurs.

CREATE OR REPLACE FUNCTION zonage.empreinte_obs()
RETURNS text
LANGUAGE sql
STABLE
SET jit = off
AS $fn$
  SELECT count(*) || ':' || coalesce(min(o.id_synthese)::text, '-') || ':' || coalesce(max(o.id_synthese)::text, '-')
         || ':' || coalesce(sum(o.id_synthese::bigint)::text, '-')
    FROM zonage.source_obs_geom o
$fn$;

-- L'empreinte des zones d'un type : clé de jointure, code et géométrie de chaque zone. Une zone
-- ajoutée, retirée, redessinée ou renumérotée la change ; un type calculé sur d'autres zones sert
-- sinon des liens vers des zones qui ne sont plus les siennes. Le déplacement d'une observation à
-- identifiant constant reste hors de la garde (limite documentée, `docs/zonage/contrat.md`).
CREATE OR REPLACE FUNCTION zonage.empreinte_zones(p_code_source text)
RETURNS text
LANGUAGE sql
STABLE
SET jit = off
AS $fn$
  SELECT count(*) || ':' || coalesce(md5(string_agg(z.id_zone || ' ' || coalesce(z.code, '') || ' ' || md5(ST_AsBinary(z.geom)),
                                                    ',' ORDER BY z.id_zone)), '-')
    FROM zonage.source_zone z
   WHERE z.code_source = p_code_source
$fn$;

-- Appelée en tête de la transaction de `construire_couche.sql`, avant la couche : un refus annule
-- tout, la couche et le zonage précédents restent servis. Un profil vide ne change rien.
CREATE OR REPLACE FUNCTION zonage.verifier_rattachement()
RETURNS jsonb
LANGUAGE plpgsql
SET jit = off
AS $fn$
DECLARE
  v_liste text;
  v_empreinte text;
  v_r record;
  v_n bigint;
BEGIN
  -- Verrou consultatif des données (CLE_VERROU_DONNEES, scripts/concordance/verrou.ts) : une passe
  -- de `calculer_liens.sql` ne bascule pas ses liens entre cette vérification et la couche.
  PERFORM pg_advisory_xact_lock(7202609290);

  IF NOT EXISTS (SELECT 1 FROM zonage.profil_rattachement) THEN
    RETURN jsonb_build_object('profil', '{}'::jsonb, 'empreinte_obs', NULL);
  END IF;

  -- Un type du profil jamais rattaché serait servi par la source seule, peut-être vide, sans un mot.
  SELECT string_agg(p.code_source, ', ' ORDER BY p.code_source) INTO v_liste
    FROM zonage.profil_rattachement p
   WHERE NOT EXISTS (SELECT 1 FROM zonage.rattachement r WHERE r.code_source = p.code_source);
  IF v_liste IS NOT NULL THEN
    RAISE EXCEPTION 'construction refusée : type(s) du profil de rattachement jamais rattaché(s) : % ; jouer scripts/zonage/calculer_liens.sql -v code_source=<type> pour chacun', v_liste;
  END IF;

  -- D2-4 : un type calculé qui reçoit des liens de source (une zone ajoutée sur une base GeoNature
  -- en écrit par déclencheur) mêlerait les deux provenances. Un type de la source qui n'y porte
  -- plus aucun lien (un réimport sans l'étape des zones, une purge) sortirait vide.
  FOR v_r IN SELECT r.code_source, r.provenance, r.nb_liens FROM zonage.rattachement r ORDER BY r.code_source LOOP
    IF v_r.provenance = 'fabrication' THEN
      SELECT count(*) INTO v_n FROM zonage.source_lien l WHERE l.code_source = v_r.code_source;
      IF v_n > 0 THEN
        RAISE EXCEPTION 'construction refusée : le type %, rattaché par la fabrication, porte % lien(s) dans la source ; la provenance d''un type est fixée au premier passage : retirer ces liens de la source. Retirer le type du profil puis l''y réinscrire le ferait passer en provenance source, et ses autres zones perdraient leurs liens calculés (forcer la provenance : question 1 de la story backlog-territoires-2)',
          v_r.code_source, v_n;
      END IF;
      -- Une partition détachée, supprimée ou tronquée à la main viderait le type sans un mot.
      SELECT count(*) INTO v_n FROM zonage.lien_calcule c WHERE c.code_source = v_r.code_source;
      IF v_n IS DISTINCT FROM v_r.nb_liens THEN
        RAISE EXCEPTION 'construction refusée : le type %, rattaché par la fabrication, a % lien(s) calculé(s) dans zonage.lien_calcule pour % relevé(s) par sa dernière passe (partition détachée ou supprimée ?) ; rejouer scripts/zonage/calculer_liens.sql -v code_source=%',
          v_r.code_source, v_n, v_r.nb_liens, v_r.code_source;
      END IF;
    ELSIF NOT EXISTS (SELECT 1 FROM zonage.source_lien l WHERE l.code_source = v_r.code_source) THEN
      RAISE EXCEPTION 'construction refusée : le type %, rattaché par la source, n''y porte plus aucun lien ; vérifier l''import, ou retirer le type du profil, l''y réinscrire et rejouer scripts/zonage/calculer_liens.sql -v code_source=% (il passera en provenance fabrication)',
        v_r.code_source, v_r.code_source;
    END IF;
  END LOOP;

  -- D2-7 : des liens calculés sur d'autres observations, ou sur d'autres zones.
  v_empreinte := zonage.empreinte_obs();
  SELECT string_agg(r.code_source, ', ' ORDER BY r.code_source) INTO v_liste
    FROM zonage.rattachement r
   WHERE r.provenance = 'fabrication' AND r.empreinte_obs IS DISTINCT FROM v_empreinte;
  IF v_liste IS NOT NULL THEN
    RAISE EXCEPTION 'construction refusée : les observations ont changé depuis le rattachement calculé de % ; rejouer scripts/zonage/calculer_liens.sql -v code_source=<type> pour chacun', v_liste;
  END IF;
  SELECT string_agg(r.code_source, ', ' ORDER BY r.code_source) INTO v_liste
    FROM zonage.rattachement r
   WHERE r.provenance = 'fabrication' AND r.empreinte_zones IS DISTINCT FROM zonage.empreinte_zones(r.code_source);
  IF v_liste IS NOT NULL THEN
    RAISE EXCEPTION 'construction refusée : les zones ont changé depuis le rattachement calculé de % ; rejouer scripts/zonage/calculer_liens.sql -v code_source=<type> pour chacun', v_liste;
  END IF;

  RETURN jsonb_build_object(
    'profil', (SELECT jsonb_object_agg(r.code_source, r.provenance ORDER BY r.code_source) FROM zonage.rattachement r),
    'empreinte_obs', v_empreinte
  );
END
$fn$;

-- ── L'emprise de l'instance (story backlog-territoires-3, D3-1 à D3-4) ──────────────────────
-- La logique de `scripts/zonage/declarer_emprise.sql`, ici pour que le harnais la prouve sur les
-- deux adaptateurs. Les zones désignées sont des zones de la source (`zonage.source_zone`, hors
-- zones déclarées), nommées `TYPE:code[,code…]`, plusieurs types séparés par `;`. Aucune lecture
-- de l'horloge : le script passe la date de la déclaration.

-- Les zones désignées, ou un refus qui nomme la cause (entrée mal formée, type inconnu, codes
-- introuvables, emprise désignée par elle-même). Les noms de colonnes rendues diffèrent de ceux
-- des vues lues, pour qu'aucune référence ne soit ambiguë en plpgsql.
CREATE OR REPLACE FUNCTION zonage.designation_emprise(p_zones text)
RETURNS TABLE (type_designe text, code_designe text, id_zone_designee integer, geom_designee geometry)
LANGUAGE plpgsql
STABLE
SET jit = off
AS $fn$
DECLARE
  v_entree text;
  v_type text;
  v_codes text[];
  v_manquants text;
BEGIN
  IF p_zones IS NULL OR btrim(p_zones) = '' THEN
    RAISE EXCEPTION 'emprise refusée : -v zones=''TYPE:code[,code…][;TYPE:code…]'' obligatoire (par exemple DEP:02,59,60,62,80)';
  END IF;
  FOREACH v_entree IN ARRAY string_to_array(p_zones, ';') LOOP
    v_entree := btrim(v_entree);
    IF v_entree !~ '^[A-Za-z0-9_]+[[:space:]]*:[^:;]*[^:;,[:space:]][^:;]*$' THEN
      RAISE EXCEPTION 'emprise refusée : entrée « % » mal formée, attendu TYPE:code[,code…]', v_entree;
    END IF;
    v_type := btrim(split_part(v_entree, ':', 1));
    IF upper(v_type) = 'EMPRISE' THEN
      RAISE EXCEPTION 'emprise refusée : l''emprise ne se désigne pas par elle-même (EMPRISE)';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM zonage.source_zone z WHERE z.code_source = v_type AND z.provenance <> 'declaree') THEN
      RAISE EXCEPTION 'emprise refusée : type « % » sans zone dans zonage.source_zone', v_type;
    END IF;
    v_codes := ARRAY(SELECT DISTINCT btrim(c) FROM unnest(string_to_array(split_part(v_entree, ':', 2), ',')) c
                      WHERE btrim(c) <> '');
    SELECT string_agg(c, ', ' ORDER BY c) INTO v_manquants
      FROM unnest(v_codes) c
     WHERE NOT EXISTS (SELECT 1 FROM zonage.source_zone z
                        WHERE z.code_source = v_type AND z.code = c AND z.provenance <> 'declaree');
    IF v_manquants IS NOT NULL THEN
      RAISE EXCEPTION 'emprise refusée : code(s) introuvable(s) pour le type % : %', v_type, v_manquants;
    END IF;
    RETURN QUERY
      SELECT z.code_source, z.code, z.id_zone, z.geom
        FROM zonage.source_zone z
       WHERE z.code_source = v_type AND z.code = ANY (v_codes) AND z.provenance <> 'declaree';
  END LOOP;
END
$fn$;

-- L'union des zones désignées, multipolygone valide, ou un refus si elle n'a aucune surface.
CREATE OR REPLACE FUNCTION zonage.union_emprise(p_zones text)
RETURNS geometry
LANGUAGE plpgsql
STABLE
SET jit = off
AS $fn$
DECLARE
  v_geom geometry;
BEGIN
  SELECT ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_Union(ST_MakeValid(d.geom_designee))), 3)) INTO v_geom
    FROM (SELECT DISTINCT ON (x.id_zone_designee) x.geom_designee
            FROM zonage.designation_emprise(p_zones) x
           ORDER BY x.id_zone_designee) d;
  IF v_geom IS NULL OR ST_IsEmpty(v_geom) OR sensi.aire_m2(v_geom) <= 0 THEN
    RAISE EXCEPTION 'emprise refusée : l''union des zones désignées (%) n''a aucune surface', p_zones;
  END IF;
  RETURN v_geom;
END
$fn$;

-- Déclarer (D3-3) : le type, sa publication dans la couche (D-T14), la zone, le profil de
-- rattachement, dans la transaction de l'appelant et sous le verrou des données. Rejouée avec les
-- mêmes zones, la géométrie n'est pas réécrite (égalité spatiale) : l'empreinte des zones ne
-- change pas, la construction suivante passe sans nouvelle passe de calcul. Avec d'autres zones,
-- la zone est remplacée, et la construction refuse tant que la passe `EMPRISE` n'est pas rejouée
-- (garde D2-7).
CREATE OR REPLACE FUNCTION zonage.declarer_emprise(p_zones text, p_libelle text, p_le timestamptz, p_par text)
RETURNS jsonb
LANGUAGE plpgsql
SET jit = off
AS $fn$
DECLARE
  v_geom geometry;
  v_avant geometry;
  v_libelle text := coalesce(nullif(btrim(p_libelle), ''), 'Territoire de l’observatoire');
  v_etat text;
BEGIN
  PERFORM pg_advisory_xact_lock(7202609290);
  IF p_le IS NULL OR p_par IS NULL THEN
    RAISE EXCEPTION 'emprise refusée : date et auteur de la déclaration obligatoires';
  END IF;
  v_geom := zonage.union_emprise(p_zones);

  INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance)
  VALUES ('emprise', 'EMPRISE', 'Territoire de l’observatoire', 'Territoire de l’observatoire', 'instance', 'declaree')
  ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM zonage.type t
                  WHERE t.id_type = 'emprise' AND t.code_source = 'EMPRISE' AND t.famille = 'instance' AND t.provenance = 'declaree') THEN
    RAISE EXCEPTION 'emprise refusée : le registre porte déjà un type « emprise » ou « EMPRISE » qui n''est pas l''emprise de l''instance';
  END IF;
  INSERT INTO sensi.type_zone_publie (type_code) VALUES ('EMPRISE') ON CONFLICT DO NOTHING;

  SELECT d.geom INTO v_avant FROM zonage.zone_declaree d WHERE d.code_source = 'EMPRISE' AND d.code = 'INSTANCE';
  IF NOT FOUND THEN
    INSERT INTO zonage.zone_declaree (id_zone, code_source, code, libelle, geom, declaree_depuis, declaree_le, declaree_par)
    VALUES (-1, 'EMPRISE', 'INSTANCE', v_libelle, v_geom, p_zones, p_le, p_par);
    v_etat := 'declaree';
  ELSIF ST_Equals(v_avant, v_geom) THEN
    UPDATE zonage.zone_declaree d SET libelle = v_libelle, declaree_depuis = p_zones
     WHERE d.code_source = 'EMPRISE' AND d.code = 'INSTANCE';
    v_etat := 'inchangee';
  ELSE
    UPDATE zonage.zone_declaree d SET libelle = v_libelle, geom = v_geom, declaree_depuis = p_zones,
                                      declaree_le = p_le, declaree_par = p_par
     WHERE d.code_source = 'EMPRISE' AND d.code = 'INSTANCE';
    v_etat := 'remplacee';
  END IF;

  INSERT INTO zonage.profil_rattachement (code_source, ajoute_le, ajoute_par)
  VALUES ('EMPRISE', p_le, p_par)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('etat', v_etat, 'zones', p_zones, 'surface_km2', round((sensi.aire_m2(v_geom) / 1e6)::numeric, 1));
END
$fn$;

-- Retirer (D3-3) : tout ce que la déclaration a posé, et les liens calculés de l'emprise. La
-- construction suivante redonne la couche d'avant la déclaration.
CREATE OR REPLACE FUNCTION zonage.retirer_emprise()
RETURNS jsonb
LANGUAGE plpgsql
SET jit = off
AS $fn$
DECLARE
  v_zones bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(7202609290);
  -- Le profil d'abord : `zonage.rattachement` suit par cascade, et le type n'est plus servi.
  DELETE FROM zonage.profil_rattachement p WHERE p.code_source = 'EMPRISE';
  IF to_regclass('zonage.lien_calcule_emprise') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM pg_inherits i WHERE i.inhrelid = to_regclass('zonage.lien_calcule_emprise')) THEN
      ALTER TABLE zonage.lien_calcule DETACH PARTITION zonage.lien_calcule_emprise;
    END IF;
    DROP TABLE zonage.lien_calcule_emprise;
  END IF;
  DELETE FROM zonage.zone_declaree d WHERE d.code_source = 'EMPRISE';
  GET DIAGNOSTICS v_zones = ROW_COUNT;
  DELETE FROM sensi.type_zone_publie p WHERE p.type_code = 'EMPRISE';
  DELETE FROM zonage.type t WHERE t.id_type = 'emprise';
  RETURN jsonb_build_object('etat', CASE WHEN v_zones > 0 THEN 'retiree' ELSE 'absente' END);
END
$fn$;

-- ── Part d'une zone dans l'emprise (story backlog-territoires-6, D6-9) ──────────────────────
-- Appelée par `publier()` pour chaque zone publiée dont la boîte rencontre celle de l'emprise.
-- Somme des surfaces communes avec les morceaux de l'emprise subdivisée
-- (`pg_temp.zonage_emprise_morceaux`, posée par `publier()` dans sa transaction), divisée par la
-- surface de la zone, toutes deux sur l'ellipsoïde (`sensi.aire_m2`, story backlog-territoires-9) :
-- l'intersection en `geometry`, puis son aire (D9-3) ; la surface de la zone se mesure sur la même
-- découpe (part commune plus reste hors des morceaux). Les morceaux de `ST_Subdivide` ne se
-- recouvrent pas : la somme est la surface commune, une zone contenue vaut 1, une zone qui ne touche
-- que par une arête vaut 0. Bruit numérique
-- de la somme : une part à moins de 1e-9 de 0 ou de 1 est arrondie à la borne (un contenu ne doit pas
-- manquer un seuil de 100 %). Une géométrie que GEOS refuse est reprise par `ST_MakeValid` ; si elle
-- échoue encore, la part est NULL (inconnue, la zone reste montrée) plutôt que d'annuler la
-- construction de la couche.
CREATE OR REPLACE FUNCTION zonage.part_emprise_zone(p_geom geometry)
RETURNS double precision
LANGUAGE plpgsql
VOLATILE
SET jit = off
AS $fn$
DECLARE
  v_geom geometry := p_geom;
  v_surface double precision;
  v_commune double precision;
  v_morceaux geometry;
  v_part double precision;
BEGIN
  FOR v_essai IN 1..2 LOOP
    BEGIN
      IF v_essai = 2 THEN
        v_geom := ST_CollectionExtract(ST_MakeValid(p_geom), 3);
      END IF;
      SELECT coalesce(sum(sensi.aire_m2(ST_Intersection(v_geom, m.geom))), 0), ST_Union(m.geom)
        INTO v_commune, v_morceaux
        FROM pg_temp.zonage_emprise_morceaux m
       WHERE m.geom && v_geom;
      -- La surface de la zone, mesurée sur la même découpe que sa part commune : la part commune,
      -- plus ce qui reste de la zone hors des morceaux qu'elle rencontre (story
      -- backlog-territoires-9). Sur l'ellipsoïde, une arête est une géodésique : l'aire d'un
      -- polygone dépend de ses sommets alignés, et celle de la zone entière diffère de la somme de
      -- ses morceaux de 1e-6 à 1e-5 (l'EPCI de la fixture, contenu dans l'emprise, sortait à
      -- 0,99999938). Sur sa découpe, une zone contenue vaut 1 et une zone qui déborde moins de 1.
      v_surface := v_commune + coalesce(sensi.aire_m2(ST_Difference(v_geom, v_morceaux)), sensi.aire_m2(v_geom));
      IF v_surface IS NULL OR v_surface <= 0 THEN
        RETURN NULL;
      END IF;
      v_part := v_commune / v_surface;
      RETURN CASE WHEN v_part >= 1 - 1e-9 THEN 1 WHEN v_part <= 1e-9 THEN 0 ELSE v_part END;
    EXCEPTION WHEN OTHERS THEN
      IF v_essai = 2 THEN
        RAISE WARNING 'part_emprise_zone : part inconnue (zone montrée) : % (%)', SQLERRM, SQLSTATE;
        RETURN NULL;
      END IF;
    END;
  END LOOP;
  RETURN NULL;
END
$fn$;

-- ── Publication (D1-5, D1-7) ────────────────────────────────────────────────────────────────
-- Appelée par `construire_couche.sql` juste après `sensi.construire_couche`, dans la même
-- transaction. Rejoue la garde du rattachement (`zonage.verifier_rattachement()`) : un appel direct
-- de la couche puis de la publication, sans `construire_couche.sql`, ne la contourne pas. Lit la couche qui vient d'être construite ; écrit
-- `zonage.publie_type`, `zonage.publie_zone` et `zonage.publie_couverture` (story 2), en `_new`,
-- vérifiées, puis basculées sous les trois vues que lisent l'application et les VMs :
-- `diffusion.zonage_type`, `diffusion.zonage_zone`, `diffusion.zonage_couverture` (story 4).

CREATE OR REPLACE FUNCTION zonage.publier()
RETURNS jsonb
LANGUAGE plpgsql
SET jit = off
AS $fn$
DECLARE
  v_generation text;
  v_derniere text;
  v_n bigint;
  v_liste text;
  v_rattachement jsonb;
  v_emprise geometry;
BEGIN
  -- Verrou consultatif des données (CLE_VERROU_DONNEES, scripts/concordance/verrou.ts) : déjà pris
  -- par `sensi.construire_couche` dans la même transaction ; repris ici pour un appel isolé.
  PERFORM pg_advisory_xact_lock(7202609290);

  -- La garde du rattachement (story backlog-territoires-2) : un refus annule aussi la couche.
  v_rattachement := zonage.verifier_rattachement();

  -- La génération publiée : celle de la dernière construction (`diffusion.resume_couche`), lue là
  -- et non dans `obs_diffusion`, que vide une couche sans observation diffusée. La couche ne porte
  -- que cette génération, ou aucune ligne.
  SELECT r.generation INTO v_generation FROM diffusion.resume_couche r ORDER BY r.calcule_le DESC, r.generation DESC LIMIT 1;
  IF v_generation IS NULL THEN
    RAISE EXCEPTION 'publication du zonage refusée : aucune construction de la couche (diffusion.resume_couche vide)';
  END IF;
  SELECT min(generation), max(generation) INTO v_derniere, v_liste FROM diffusion.obs_diffusion;
  IF v_derniere IS NOT NULL AND (v_derniere <> v_generation OR v_liste <> v_generation) THEN
    RAISE EXCEPTION 'publication du zonage refusée : la couche porte des lignes de génération % … %, la dernière construction est %',
      v_derniere, v_liste, v_generation;
  END IF;

  -- Un type du registre que la couche ne publie pas n'aurait aucune zone, sans un mot.
  SELECT string_agg(t.id_type || ' (' || t.code_source || ')', ', ' ORDER BY t.id_type) INTO v_liste
    FROM zonage.type t
   WHERE NOT EXISTS (SELECT 1 FROM sensi.type_zone_publie p WHERE p.type_code = t.code_source);
  IF v_liste IS NOT NULL THEN
    RAISE EXCEPTION 'publication du zonage refusée : type(s) du registre absent(s) de sensi.type_zone_publie : %', v_liste;
  END IF;

  DROP TABLE IF EXISTS pg_temp.zonage_publiees;
  DROP TABLE IF EXISTS zonage.publie_type_new, zonage.publie_zone_new, zonage.publie_couverture_new,
    zonage.publie_part_hors_liens_new;

  -- 1. Les zones qui portent au moins un lien public (D1-5) : celles des liens exacts, lues par un
  -- parcours lâche de l'index `obs_zone_exacte_zone_idx` (une descente par zone, pas un DISTINCT
  -- sur tous les liens), et celles de la dilution dont l'unité porte une observation publiée
  -- (index `obs_publique_unite_idx`). Égal au DISTINCT sur `diffusion.obs_zone_publique`
  -- (preuve : harnais F-diff, AC3).
  CREATE TEMP TABLE zonage_publiees ON COMMIT DROP AS
  WITH RECURSIVE exactes AS (
    (SELECT e.zone_id_area AS id_zone FROM sensi.obs_zone_exacte e ORDER BY e.zone_id_area LIMIT 1)
    UNION ALL
    SELECT (SELECT e.zone_id_area FROM sensi.obs_zone_exacte e
             WHERE e.zone_id_area > x.id_zone ORDER BY e.zone_id_area LIMIT 1)
      FROM exactes x
     WHERE x.id_zone IS NOT NULL
  )
  SELECT x.id_zone FROM exactes x WHERE x.id_zone IS NOT NULL
  UNION
  SELECT uz.zone_id_area FROM diffusion.unite_zone uz
   WHERE EXISTS (SELECT 1 FROM sensi.obs_publique p WHERE p.unite_id_area = uz.unite_id_area);

  -- Une zone publiée hors du contrat : un lien qui pointe ailleurs que vers une zone de la source.
  SELECT count(*), string_agg(p.id_zone::text, ', ' ORDER BY p.id_zone) INTO v_n, v_liste
    FROM zonage_publiees p
   WHERE NOT EXISTS (SELECT 1 FROM zonage.source_zone z WHERE z.id_zone = p.id_zone);
  IF v_n > 0 THEN
    RAISE EXCEPTION 'publication du zonage refusée : % zone(s) publiée(s) absente(s) de zonage.source_zone (%)', v_n, left(v_liste, 200);
  END IF;

  -- 2. La part de chaque zone publiée dans l'emprise (story backlog-territoires-6, D6-9). L'emprise
  -- est celle que la couche publie (la zone `INSTANCE`, liée comme les autres) : déclarée sans passe
  -- ni construction, elle ne compte pas, et aucune part n'est posée. La boîte de l'emprise écarte
  -- sans calcul les zones lointaines ; les autres passent par `zonage.part_emprise_zone`.
  DROP TABLE IF EXISTS pg_temp.zonage_emprise_morceaux, pg_temp.zonage_parts;
  SELECT z.geom INTO v_emprise
    FROM zonage_publiees p
    JOIN zonage.source_zone z ON z.id_zone = p.id_zone
   WHERE z.code_source = 'EMPRISE' AND z.code = 'INSTANCE'
     AND z.code_source IN (SELECT t.code_source FROM zonage.type t);
  CREATE TEMP TABLE zonage_emprise_morceaux ON COMMIT DROP AS
  SELECT ST_Subdivide(v_emprise, 256) AS geom WHERE v_emprise IS NOT NULL;
  CREATE INDEX ON zonage_emprise_morceaux USING gist (geom);
  ANALYZE zonage_emprise_morceaux;
  CREATE TEMP TABLE zonage_parts (id_zone integer PRIMARY KEY, part_emprise double precision) ON COMMIT DROP;
  IF v_emprise IS NOT NULL THEN
    INSERT INTO zonage_parts (id_zone, part_emprise)
    SELECT z.id_zone,
           CASE WHEN NOT (z.geom && v_emprise) THEN 0 ELSE zonage.part_emprise_zone(z.geom) END
      FROM zonage_publiees p
      JOIN zonage.source_zone z ON z.id_zone = p.id_zone
     WHERE z.code_source IN (SELECT t.code_source FROM zonage.type t);
  END IF;

  -- 2 bis. La part des zones SANS lien public (DZV-1) : celles de la source, hors emprise elle-même,
  -- que l'accueil montre en `zones_affichees = referentiel`. Seules les zones dont la boîte rencontre
  -- celle de l'emprise ont une ligne : une zone sans ligne est hors de l'emprise, et l'accueil ne la
  -- montre pas. Pas de clé primaire : un doublon de la source ne doit pas annuler la couche, le
  -- lecteur lit par `EXISTS`.
  CREATE TABLE zonage.publie_part_hors_liens_new (
    code_source text NOT NULL,
    code text NOT NULL,
    part_emprise double precision
  );
  IF v_emprise IS NOT NULL THEN
    INSERT INTO zonage.publie_part_hors_liens_new (code_source, code, part_emprise)
    SELECT z.code_source, z.code, zonage.part_emprise_zone(z.geom)
      FROM zonage.source_zone z
     WHERE z.code_source IN (SELECT t.code_source FROM zonage.type t)
       AND z.code_source <> 'EMPRISE'
       AND z.code IS NOT NULL
       AND z.geom && v_emprise
       AND NOT EXISTS (SELECT 1 FROM zonage_publiees p WHERE p.id_zone = z.id_zone);
  END IF;
  CREATE INDEX publie_part_hors_liens_new_identite ON zonage.publie_part_hors_liens_new (code_source, code);

  -- 3. Les zones publiées des types du registre, libellé et géométrie par le contrat ; la part dans
  -- l'emprise en fin (D6-8 : une colonne neuve s'ajoute en fin de la vue).
  CREATE TABLE zonage.publie_zone_new AS
  SELECT z.id_zone, z.code_source, z.code, z.libelle, z.geom, z.geom AS geom_cadrage, z.provenance,
         v_generation AS generation, pa.part_emprise
    FROM zonage_publiees p
    JOIN zonage.source_zone z ON z.id_zone = p.id_zone
    LEFT JOIN zonage_parts pa ON pa.id_zone = p.id_zone
   WHERE z.code_source IN (SELECT t.code_source FROM zonage.type t);

  -- L'identité d'une zone (D1-3) : un doublon (code_source, code) ferait servir deux zones sous
  -- le même lien.
  SELECT count(*), string_agg(d.code_source || ' ' || d.code, ', ' ORDER BY d.code_source, d.code) INTO v_n, v_liste
    FROM (SELECT code_source, code FROM zonage.publie_zone_new GROUP BY 1, 2 HAVING count(*) > 1) d;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'publication du zonage refusée : % doublon(s) (code_source, code) (%)', v_n, left(v_liste, 200);
  END IF;
  SELECT count(*) INTO v_n FROM zonage.publie_zone_new WHERE code IS NULL OR geom IS NULL;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'publication du zonage refusée : % zone(s) publiée(s) sans code ou sans géométrie', v_n;
  END IF;
  ALTER TABLE zonage.publie_zone_new
    ADD CONSTRAINT publie_zone_new_pk PRIMARY KEY (id_zone),
    ADD CONSTRAINT publie_zone_new_identite UNIQUE (code_source, code);

  -- 4. Le registre publié, avec le nombre de zones publiées de chaque type.
  CREATE TABLE zonage.publie_type_new AS
  SELECT t.id_type, t.code_source, t.libelle, t.libelle_singulier, t.famille, t.provenance,
         (SELECT count(*) FROM zonage.publie_zone_new z WHERE z.code_source = t.code_source)::integer AS nb_zones,
         v_generation AS generation
    FROM zonage.type t;
  ALTER TABLE zonage.publie_type_new
    ADD CONSTRAINT publie_type_new_pk PRIMARY KEY (id_type),
    ADD CONSTRAINT publie_type_new_code_source UNIQUE (code_source);

  -- 5. La couverture du rattachement (story backlog-territoires-2, D2-5), telle que la dernière
  -- passe de chaque type du profil l'a relevée, sans seuil ni jugement. Vide quand le profil l'est.
  -- Les empreintes restent dans la fabrication ; `a_jour` dit si la passe a vu les observations et
  -- les zones d'aujourd'hui (un type de la source n'est pas refusé quand elle est périmée).
  CREATE TABLE zonage.publie_couverture_new AS
  SELECT r.code_source, r.provenance, r.nb_obs, r.nb_obs_liees, r.nb_obs_sans_lien, r.nb_obs_manquantes,
         r.nb_liens, r.nb_zones, r.duree_s, r.calcule_le, v_generation AS generation,
         (r.empreinte_obs = (v_rattachement->>'empreinte_obs')
          AND r.empreinte_zones = zonage.empreinte_zones(r.code_source)) AS a_jour
    FROM zonage.rattachement r;
  ALTER TABLE zonage.publie_couverture_new ADD CONSTRAINT publie_couverture_new_pk PRIMARY KEY (code_source);

  -- 6. Bascule (story backlog-territoires-4). Les tables publiées vivent dans la fabrication
  -- (`zonage.publie_*`) ; l'application et les VMs les lisent par trois vues de `diffusion`,
  -- redéfinies ici sur les nouvelles tables au MÊME OID, comme `diffusion.obs_diffusion` dans la
  -- couche : une VM qui lit le zonage publié (la VM générique, ses contours, l'accueil) survit à
  -- chaque publication. ⛔ Des tables de `diffusion` basculées par `RENAME` puis `DROP` (story 1)
  -- feraient échouer ce `DROP` dès qu'une VM les lit, et avec lui toute reconstruction de la couche.
  IF to_regclass('zonage.publie_type') IS NOT NULL THEN
    ALTER TABLE zonage.publie_type RENAME TO publie_type_old;
  END IF;
  IF to_regclass('zonage.publie_zone') IS NOT NULL THEN
    ALTER TABLE zonage.publie_zone RENAME TO publie_zone_old;
  END IF;
  IF to_regclass('zonage.publie_couverture') IS NOT NULL THEN
    ALTER TABLE zonage.publie_couverture RENAME TO publie_couverture_old;
  END IF;
  IF to_regclass('zonage.publie_part_hors_liens') IS NOT NULL THEN
    ALTER TABLE zonage.publie_part_hors_liens RENAME TO publie_part_hors_liens_old;
  END IF;
  ALTER TABLE zonage.publie_type_new RENAME TO publie_type;
  ALTER TABLE zonage.publie_zone_new RENAME TO publie_zone;
  ALTER TABLE zonage.publie_couverture_new RENAME TO publie_couverture;
  ALTER TABLE zonage.publie_part_hors_liens_new RENAME TO publie_part_hors_liens;

  -- Passage depuis la story 1 : les objets publiés étaient des tables de `diffusion`, qu'aucune VM
  -- ne lisait. Supprimées sans CASCADE : un lecteur inattendu fait échouer ici, bruyamment.
  IF (SELECT c.relkind FROM pg_class c WHERE c.oid = to_regclass('diffusion.zonage_type')) = 'r' THEN
    DROP TABLE diffusion.zonage_type;
  END IF;
  IF (SELECT c.relkind FROM pg_class c WHERE c.oid = to_regclass('diffusion.zonage_zone')) = 'r' THEN
    DROP TABLE diffusion.zonage_zone;
  END IF;
  IF (SELECT c.relkind FROM pg_class c WHERE c.oid = to_regclass('diffusion.zonage_couverture')) = 'r' THEN
    DROP TABLE diffusion.zonage_couverture;
  END IF;

  -- Liste blanche de colonnes (`COLONNES_ZONAGE_TYPE`, `COLONNES_ZONAGE_ZONE`,
  -- `COLONNES_ZONAGE_COUVERTURE`), sans filtre. `security_barrier = false` et `security_invoker =
  -- false`, explicites (matrice des droits, vues de `diffusion`) : le compte application lit la vue
  -- avec les droits de son propriétaire, sans `USAGE` sur `zonage`. `CREATE OR REPLACE VIEW` refuse
  -- un changement de type ou d'ordre : une colonne neuve s'ajoute en fin (story 6).
  CREATE OR REPLACE VIEW diffusion.zonage_type
    WITH (security_barrier = false, security_invoker = false) AS
  SELECT t.id_type, t.code_source, t.libelle, t.libelle_singulier, t.famille, t.provenance, t.nb_zones, t.generation
    FROM zonage.publie_type t;
  CREATE OR REPLACE VIEW diffusion.zonage_zone
    WITH (security_barrier = false, security_invoker = false) AS
  SELECT z.id_zone, z.code_source, z.code, z.libelle, z.geom, z.geom_cadrage, z.provenance, z.generation,
         z.part_emprise
    FROM zonage.publie_zone z;
  CREATE OR REPLACE VIEW diffusion.zonage_couverture
    WITH (security_barrier = false, security_invoker = false) AS
  SELECT c.code_source, c.provenance, c.nb_obs, c.nb_obs_liees, c.nb_obs_sans_lien, c.nb_obs_manquantes,
         c.nb_liens, c.nb_zones, c.duree_s, c.calcule_le, c.generation, c.a_jour
    FROM zonage.publie_couverture c;
  -- DZV-1 : la part des zones sans lien public, liste blanche `COLONNES_ZONAGE_PART_HORS_LIENS`.
  CREATE OR REPLACE VIEW diffusion.zonage_part_hors_liens
    WITH (security_barrier = false, security_invoker = false) AS
  SELECT p.code_source, p.code, p.part_emprise
    FROM zonage.publie_part_hors_liens p;

  -- Les anciennes tables ne sont plus lues par aucune vue : supprimées, puis les index des
  -- nouvelles reprennent leur nom.
  DROP TABLE IF EXISTS zonage.publie_type_old, zonage.publie_zone_old, zonage.publie_couverture_old,
    zonage.publie_part_hors_liens_old;
  ALTER INDEX zonage.publie_type_new_pk RENAME TO publie_type_pk;
  ALTER INDEX zonage.publie_type_new_code_source RENAME TO publie_type_code_source;
  ALTER INDEX zonage.publie_zone_new_pk RENAME TO publie_zone_pk;
  ALTER INDEX zonage.publie_zone_new_identite RENAME TO publie_zone_identite;
  ALTER INDEX zonage.publie_couverture_new_pk RENAME TO publie_couverture_pk;
  ALTER INDEX zonage.publie_part_hors_liens_new_identite RENAME TO publie_part_hors_liens_identite;
  ANALYZE zonage.publie_type;
  ANALYZE zonage.publie_zone;
  ANALYZE zonage.publie_couverture;
  ANALYZE zonage.publie_part_hors_liens;

  RETURN jsonb_build_object(
    'generation', v_generation,
    'zones_par_type', (SELECT jsonb_object_agg(id_type, nb_zones ORDER BY id_type) FROM diffusion.zonage_type),
    'couverture', (SELECT jsonb_object_agg(code_source, provenance ORDER BY code_source) FROM diffusion.zonage_couverture)
  );
END
$fn$;
