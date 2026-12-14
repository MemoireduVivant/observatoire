-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- TABLE : web.taxon_repartition
-- Répartition mondiale des taxons (pays d'observation + nb d'occurrences),
-- alimentée par ingestion batch GBIF. Story 13-2 (Epic 13 — enrichissement externe).
--
-- ⚠️⚠️⚠️ CE N'EST **PAS** UNE VUE MATÉRIALISÉE ⚠️⚠️⚠️
--   Contrairement aux `create_web_mv_*.sql` (VMs recalculables par REFRESH), cette
--   table contient des **données enrichies une seule fois** par un script
--   d'ingestion réseau (scripts/ingest_taxon_repartition.ts → api.gbif.org). Un DROP
--   perdrait le seed.
--   → DDL = `CREATE TABLE IF NOT EXISTS` (JAMAIS DROP) ; mises à jour = upsert
--     `INSERT … ON CONFLICT (cd_ref, country_code) DO UPDATE` (cf. le script).
--   → ABSENTE de scripts/refresh_all_web_mv.sql (rien à rafraîchir côté SQL).
--
-- Grain : 1 ligne par (cd_ref, country_code). `cd_ref` = la **clé d'entrée** de
-- l'ingestion (catalogue {cd_ref, nom} — JAMAIS le `usageKey` GBIF, qui est
-- transient). `country_code` = code pays **ISO-2** natif GBIF (ex. `FR`), clé de
-- jointure du GeoJSON monde (carte 13-4). `nb_occ` = nb d'occurrences GBIF dans ce
-- pays (facette `country`). Aucun seuil au stockage (tous les pays `nb_occ ≥ 1`) ;
-- un éventuel filtrage « bruit » est une décision UI (13-4), pas data.
--
-- Couverture PARTIELLE assumée (mesurée spike 13-1, échantillon 300 dont 150
-- insectes) : mapping GBIF EXACT ~89 %, `nb_pays > 0` ~89 %. Les taxons non mappés
-- (matchType HIGHERRANK/NONE, exclus à l'ingestion car l'usageKey pointerait un
-- parent → pays de la mauvaise granularité) n'ont PAS de ligne → la route renvoie
-- `{ pays: [], nb_pays: 0 }` → l'UI dégrade (carte 13-4 / bloc 13-5).
--
-- `source` : provenance (`'gbif'`, ou `'gbif:fuzzy'` si le match GBIF était FUZZY).
-- Donnée FACTUELLE non-protégeable : aucune licence à arbitrer, aucun champ
-- d'attribution requis (≠ photos iNaturalist, story 13-3).
--
-- ⚠️ MULTI-TENANT : table créée DANS CHAQUE base (`web` ou `mdv`,
-- `mdv`) — pas de table physique partagée (bases PostgreSQL distinctes). La
-- « mutualisation » est LOGIQUE : même source GBIF, même script d'ingestion exécuté
-- par instance. Côté app, l'accès passe par `vm('taxon_repartition')`
-- (src/lib/dbSchema.ts) → jamais `web.taxon_repartition` hardcodé.
-- NON ajoutée à HEALTH_EXPECTED_VMS : les routes ont un fallback gracieux (42P01 →
-- `{ pays: [], nb_pays: 0 }`) ⇒ aucun risque de restart-loop Coolify sur une
-- instance non encore seedée (même logique que home_global_stats / taxon_descriptions).
-- Cible AuRA (mdv) seedée en priorité ; une instance `web` est seedable par le même script,
-- sans être visée en premier. Pour les instances mdv : DDL équivalent via mdv-pipeline.
--
-- Schéma `web` (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️ EXÉCUTION : sûr à (ré)exécuter à tout moment, sur toute instance.
--   `CREATE TABLE IF NOT EXISTS` est un no-op si la table existe → AUCUNE perte
--   de données. C'est précisément pourquoi on n'utilise PAS DROP ici.
--   Le seed/refresh des LIGNES passe par scripts/ingest_taxon_repartition.ts.
-- ============================================================

CREATE TABLE IF NOT EXISTS web.taxon_repartition (
    cd_ref       integer     NOT NULL,
    country_code text        NOT NULL,   -- ISO-2 (GBIF natif, ex. 'FR') — clé GeoJSON 13-4
    nb_occ       integer     NOT NULL,   -- nb d'occurrences GBIF dans ce pays (facette country)
    source       text,                   -- 'gbif' ou 'gbif:fuzzy' (traçabilité, pas de licence)
    derniere_maj timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (cd_ref, country_code)
);

-- Lookup par cd_ref (route espèce : WHERE cd_ref = $1 ; jointure agrégée taxon supra).
-- La PK (cd_ref, country_code) couvre déjà ce préfixe, mais un index dédié documente
-- l'intention et reste IF NOT EXISTS (no-op si la PK suffit au planner).
CREATE INDEX IF NOT EXISTS idx_taxon_repartition_cd_ref
    ON web.taxon_repartition (cd_ref);

COMMENT ON TABLE web.taxon_repartition IS
  'Répartition mondiale des taxons (pays ISO-2 + nb_occ) ingérée de GBIF (donnée factuelle, pas de licence). NE PAS DROP : données enrichies, upsert only. Hors refresh_all_web_mv.sql + HEALTH_EXPECTED_VMS. Story 13-2.';
