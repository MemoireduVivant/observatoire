-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- add_indexes.sql
-- Index de performance pour l'observatoire Mémoire du Vivant (base GeoNature)
--
-- Application : se connecter à la base GeoNature et exécuter ce script
--   psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f scripts/add_indexes.sql
--
-- Note : CREATE INDEX CONCURRENTLY ne bloque pas les lectures/écritures pendant
-- la création mais ne peut pas s'exécuter dans une transaction (BEGIN/COMMIT).
-- Exécuter ce script hors transaction.

-- ⛔ VERROU CONSULTATIF DES DONNÉES (story backlog-concordance-0-harnais, D-C0-6).
-- Source unique de la clé : `CLE_VERROU_DONNEES`, scripts/concordance/verrou.ts. Ce littéral en
-- est une COPIE, tenue égale à la source par scripts/concordance/__tests__/verrou.test.ts.
-- ⚠️ Pas de `\ir` vers un fichier commun : sur les instances, ce script est passé par l'entrée
-- standard (runbook 11), et un `\ir` s'y résoudrait par rapport au répertoire courant.
-- On l'ATTEND : `CREATE INDEX CONCURRENTLY` est en conflit avec lui-même et avec le
-- REFRESH, et la sonde de concordance se déclare INDÉTERMINÉE tant qu'il est tenu.
-- Verrou de SESSION, libéré à la fin du script. Aucune écriture.
-- ⚠️ L'ATTENTE échappe au `statement_timeout` de la base (1 min sur une instance en service) : sans le `SET`,
-- une attente plus longue serait annulée et, ce script n'ayant pas `ON_ERROR_STOP`, les
-- `CREATE INDEX CONCURRENTLY` partiraient SANS le verrou. Le `RESET` rend aux index la valeur
-- de la session, comme avant ; `ON_ERROR_STOP` n'encadre que la prise du verrou.
\set ON_ERROR_STOP on
SET statement_timeout = 0;
SELECT pg_advisory_lock(7202609290);
RESET statement_timeout;
\set ON_ERROR_STOP off

-- Index 1 : Filtrage par commune dans la vue matérialisée
-- Utilisé par les routes /api/territoires/*?type=com qui filtrent par commune
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_obs_commune_insee_cdref
  ON web.observatoire_commune(insee, cd_ref);

-- Index 2 : Jointure sur area_code dans la route /api/commune/[code_insee]/points
-- Utilisé par la requête sur ref_geo.l_areas pour récupérer les observations géolocalisées
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_l_areas_area_code
  ON ref_geo.l_areas(area_code);

-- Index 3 : Statuts BDC par cd_ref (vue taxonomie.v_bdc_status)
-- Story prep-postepic9-1 (AC1). Schéma source GeoNature `taxonomie` (standard,
-- partagé entre instances — PAS une VM applicative, donc pas de préfixe vm()).
-- Consommé par /api/especes/[cd_ref]/identite (Promise.all → domine le P95),
-- /api/taxons/[rang]/[cd_ref]/especes, /api/territoires/statuts.
-- Problème : `bdc_statut_taxons` (456k lignes, 46 Mo) n'avait qu'un index sur
-- id_value_text → le planner attaquait v_bdc_status par le côté texte (399 boucles,
-- ~8900 buffers, Seq Scan-like) puis filtrait cd_ref. Cold = ~778 ms (spike 8-1).
-- Avec cet index composite, le planner part de cd_ref (Index Only Scan, Heap
-- Fetches: 0) : buffers 9037 → ~512 (−94 %), exec 25-38 ms → ~1-5 ms warm,
-- worst-case (cd_ref à 134 statuts) ~1 ms. Cold path supprimé (mesuré sur une base réelle, 2026-06-04).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bst_cd_ref_id_value_text
  ON taxonomie.bdc_statut_taxons(cd_ref, id_value_text);

-- Index 4 : Carte mailles d'un taxon supra — index COUVRANT (famille, code_zone, nb_obs)
-- Story prep-postepic9-1 (AC2). VM applicative `web.observatoire_mailles`
-- (419 Mo / 1,5M lignes). ⚠️ Schéma `web` hardcodé : ce script DDL one-shot est
-- réservé aux instances `web` ; pour les instances mdv (AuRA), l'index équivalent est
-- créé via le repo `mdv-pipeline` (cf. mdv-pipeline/sql/).
-- Consommé par /api/taxons/[rang]/[cd_ref]/mailles (sous-requête agrégée
-- `WHERE famille = $1 GROUP BY code_zone SUM(nb_obs)`, cf. buildTaxonMaillesSql).
-- Problème : `WHERE famille = $1` faisait un Parallel Seq Scan de toute la VM
-- (~41 900 buffers, ~328 Mo) → cold 5,44 s au 1er hit après refresh nocturne
-- (spike 9-1 W1-S2). L'index couvrant transforme ça en Index Only Scan
-- (Heap Fetches: 0) : buffers 41 937 → ~112 (−99,7 %), exec 190-209 ms → ~12 ms
-- (worst-case Anatidae 76k lignes). Cold path supprimé (mesuré sur une base réelle, 2026-06-04).
-- Index ~17 Mo. Les colonnes `code_zone` + `nb_obs` rendent le scan index-only.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_mailles_famille_zone_obs
  ON web.observatoire_mailles(famille, code_zone, nb_obs);

-- Index 5 : Zoom fluide sur la carte territoire — index d'EXPRESSION GIST
-- Story backlog-perf-zoom-precise-index. Schéma source
-- GeoNature `ref_geo` (standard, partagé — PAS une VM applicative, pas de préfixe vm()).
-- Consommé par /api/territoires/geojson/precise (re-query à chaque moveend/zoomend
-- zoom ≥ 11 via usePreciseGeojson).
-- Problème : le prédicat bbox est ST_Intersects(ST_Transform(a.geom, 4326), envelope).
-- Le filtre porte sur une EXPRESSION (ST_Transform à la volée), donc l'index GIST natif
-- de ref_geo.l_areas.geom (SRID source Lambert) est INUTILISABLE : Postgres reprojette
-- les ~6 831 géométries communales à CHAQUE requête avant de tester l'enveloppe, puis en
-- jette 6 691 (Rows Removed by Filter). Scan quasi-complet déguisé en Index Scan → 3336 ms
-- (EXPLAIN ANALYZE réel bbox zoom ~11, base réelle, 2026-07-14).
-- Cet index matérialise exactement ST_Transform(geom, 4326) que le prédicat cherche : la
-- reprojection est payée une fois à la construction (+ maintenance négligeable, les contours
-- communaux ne bougent quasi jamais) au lieu d'à chaque moveend → le filtre bbox redevient
-- sargable (Index Scan sur idx_l_areas_geom_4326_gist, Rows Removed by Filter ~0).
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_l_areas_geom_4326_gist
  ON ref_geo.l_areas USING gist (ST_Transform(geom, 4326));

-- Index 6 : Fiche taxon supra — un index de RANG par VM `observatoire_*`
-- Story B0 (`backlog-perf-index-rang-vms`, lot B). VMs applicatives du schéma `web`.
-- ⚠️ Schéma `web` hardcodé, comme les index 1 et 4 : ce script DDL d'exploitation
-- est réservé aux instances `web` ; les instances mdv (AuRA) et le tenant INTERREG sont
-- servies par un miroir dans `mdv-pipeline/sql/` (décision D5, item ouvert dans
-- `deferred-work.md`). ⛔ INV-003 (`vm()` multi-tenant) porte sur `src/**`, pas ici.
--
-- Consommé par `/api/taxons/[rang]/[cd_ref]/territoires/` — l'UNION cross-VM de
-- `buildTerritoiresAggQuery`, dont CHAQUE branche filtre `WHERE {rang} = $1`
-- (`RANG_COL`) — et par tout ce qui partage ce périmètre : `observations-filtrables`
-- (le feed, ≈ 60 % des octets de la page) et les replis FILTRÉS de
-- `stats`/`structure`/`statuts`/`especes`.
--
-- Problème : aucune colonne de rang n'était indexée sur AUCUNE des 6 VMs (sauf
-- `famille` sur `observatoire_mailles`), alors que `code_zone`, `cd_ref`, `an_obs`,
-- `mois_obs` et `group1_inpn` le sont partout. Le jeu d'index avait été posé pour
-- l'axe territoire et pour l'axe espèce, jamais pour l'axe taxon supra, né plus tard
-- (Epic 9). Chaque branche balayait donc la VM entière : mesuré sur
-- `observatoire_commune` le 2026-09-15, **102 740 buffers** quelle que soit la valeur
-- cherchée — y compris pour une famille de **onze observations**.
--
-- Après (mêmes requêtes, mêmes valeurs, `jit=off`, statistiques fraîches) :
--   famille/Carcinidae (11 obs)   102 740 → **14** buffers      (7 338×), 0,16 ms
--   famille/Scraptiidae (200 lignes) 102 740 → **192** buffers  (535×),   0,76 ms
--   phylum/Mollusca (0,44 %)      102 740 → **9 961** buffers   (10,3×),  110 ms
--   ordre/Polyxenida (médiane)    102 740 → **139** buffers     (739×),   3,6 ms
--   classe/Equisetopsida (médiane) 102 740 → **12** buffers     (8 562×), 0,58 ms
-- ⚠️ « lignes » = lignes de la VM (grain zone × an × mois × cd_ref), PAS observations :
--    Scraptiidae pèse 200 lignes pour 239 observations (F2 la compte en obs, M4 en
--    lignes, d'où l'écart apparent). C'est la LIGNE que l'index évite de lire.
--
-- ⛔ Index SIMPLES à une colonne, jamais couvrants (décision D4) : mesuré, le simple
-- capture 99,7 % du gain pour 11 % du coût d'espace. La forme couvrante
-- `idx_mailles_famille_zone_obs` (index 4) n'est PAS le modèle à suivre ici : elle a
-- été posée pour une requête agrégée mono-VM, pas pour sept branches d'UNION.
--
-- ⛔ AUCUN index sur `regne` (AC02). ⚠️ **La raison n'est PAS la cardinalité**,
-- contrairement à ce qui était écrit ici d'abord (« `n_distinct` = 2 et dominante
-- 0,99998 ⇒ Seq Scan »). Mesuré le 2026-09-15 : `regne` porte **TROIS** valeurs sur
-- 4 des 6 VMs (Animalia 99,99967 %, Plantae, Fungi) là où `pg_stats` en voit 2 —
-- même après l'`ANALYZE` de D3, exactement comme `phylum`, estimé à 6 pour 16
-- valeurs réelles (F7). Un index SERAIT donc choisi pour `Plantae` (0,00026 %).
-- ⇒ **La vraie raison** : les deux règnes minoritaires SONT les 15 observations non
-- animales que `perimetre_regnes` existe pour retirer (voir
-- `docs/admin-config/perimetre-regnes.md`). Un index sur `regne` ne servirait que des fiches que cet
-- observatoire ne veut pas servir.
-- ⛔ Cette raison-là, contrairement à la cardinalité, ne tient PAS sur une instance
-- FLORE multi-règne : rouvrir alors dans le script de VM partagé, pas par tenant
-- (item `B0-3` de `deferred-work.md`). Preuve : M11 de la story, et le mode
-- `--cloture` de `scripts/spike_perf_b0_index_rang.ts`, qui la rejoue.
--
-- ⛔ Ce que ces index ne font PAS gagner, et il faut le savoir : la TÊTE de chaque
-- distribution. `Aves` (64,5 % des lignes) retombe au `Seq Scan`, `Arthropoda`
-- (28,2 %) gagne 1,17×, `Passeriformes` 1,06×. Le seuil de bascule est ~0,45 % des
-- lignes, et il vaut pour les quatre colonnes indifféremment.
--
-- Taille MESURÉE (2026-09-15) : 26 Mo par index sur `observatoire_commune`, 2,5 à 18 Mo
-- sur les autres, 303 Mo au total pour les 23. ⚠️ La fourchette « 2,4 à 22 Mo » écrite
-- ici d'abord était l'ESTIMATION de F6 recopiée : aucun index ne pèse 22 Mo (les bornes
-- réelles sont `idx_op_classe` à 2,5 Mo et `idx_mailles_ordre` à 18 Mo). Relevé en revue
-- de code le 2026-09-15.
-- ⚠️ Le coût permanent n'est pas le disque, c'est la MAINTENANCE de ces index.
-- ⛔ Corrigé en revue de code le 2026-09-15 : `REFRESH ... CONCURRENTLY` ne
-- « reconstruit » PAS les index (c'est la forme NON concurrente qui réécrit le tas
-- et les rebâtit). Il matérialise un diff dans une table temporaire puis applique
-- des INSERT/UPDATE/DELETE, et les index sont MAINTENUS par ce DML : le coût est
-- proportionnel au DELTA, pas au volume de la vue. ⚠️ La formulation d'origine
-- orientait vers le mauvais remède (« droper les index avant le refresh ») et était
-- déjà contredite par la mesure de la story : 220 255 → 208 988 ms après la pose de
-- 104 Mo d'index, soit aucune dégradation détectable. Ce qui reste vrai : chaque
-- index coûte à chaque refresh, et il est reconstruit INTÉGRALEMENT par le
-- `DROP + CREATE` du `create_web_mv*.sql` de sa VM.
--
-- ⛔ LES MÊMES INDEX, SOUS LES MÊMES NOMS, SONT DÉCLARÉS DANS LES `create_web_mv*.sql`
-- (décision D2). Un index présent ici seulement disparaît au prochain `DROP + CREATE`
-- de sa VM, **en silence** — c'est le défaut qui vivait déjà en production pour les
-- index 1 et 4. Garde : `src/lib/fiches/__tests__/indexRangCablage.test.ts`.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oc_phylum  ON web.observatoire_commune (phylum);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oc_classe  ON web.observatoire_commune (classe);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oc_ordre   ON web.observatoire_commune (ordre);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oc_famille ON web.observatoire_commune (famille);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oz_phylum  ON web.observatoire_znieff (phylum);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oz_classe  ON web.observatoire_znieff (classe);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oz_ordre   ON web.observatoire_znieff (ordre);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oz_famille ON web.observatoire_znieff (famille);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oe_phylum  ON web.observatoire_ens (phylum);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oe_classe  ON web.observatoire_ens (classe);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oe_ordre   ON web.observatoire_ens (ordre);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_oe_famille ON web.observatoire_ens (famille);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_op_phylum  ON web.observatoire_protection (phylum);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_op_classe  ON web.observatoire_protection (classe);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_op_ordre   ON web.observatoire_protection (ordre);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_op_famille ON web.observatoire_protection (famille);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_epci_phylum  ON web.observatoire_epci (phylum);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_epci_classe  ON web.observatoire_epci (classe);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_epci_ordre   ON web.observatoire_epci (ordre);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_epci_famille ON web.observatoire_epci (famille);

-- ⛔ PAS de `idx_mailles_famille` (AC06) : `idx_mailles_famille_zone_obs` (index 4)
-- porte déjà `famille` en colonne de TÊTE et sert la même clause. Un second index sur
-- la même tête serait du poids mort dans chaque `REFRESH`.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_mailles_phylum ON web.observatoire_mailles (phylum);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_mailles_classe ON web.observatoire_mailles (classe);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_mailles_ordre  ON web.observatoire_mailles (ordre);
