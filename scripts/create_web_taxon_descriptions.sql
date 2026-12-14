-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- TABLE : web.taxon_descriptions
-- Référentiel de descriptions textuelles de taxons (espèces + rangs supra),
-- alimenté par ingestion Wikidata/Wikipédia. Story prep-postepic10-11.
--
-- ⚠️⚠️⚠️ CE N'EST **PAS** UNE VUE MATÉRIALISÉE ⚠️⚠️⚠️
--   Contrairement aux `create_web_mv_*.sql` (VMs recalculables par REFRESH), cette
--   table contient des **données enrichies une seule fois** par un script
--   d'ingestion réseau (long, sous VPN). Un DROP perdrait le seed.
--   → DDL = `CREATE TABLE IF NOT EXISTS` (JAMAIS DROP) ; mises à jour = upsert
--     `INSERT … ON CONFLICT (cd_ref, rang) DO UPDATE` (cf. scripts/ingest_taxon_descriptions.ts).
--   → ABSENTE de scripts/refresh_all_web_mv.sql (rien à rafraîchir côté SQL).
--
-- Grain : 1 ligne par (cd_ref, rang). `rang` ∈ {espece, regne, phylum, classe,
-- ordre, famille} (whitelist src/lib/taxonRang.ts — `genre` exclu, non routable).
--   - espèces  : cd_ref = TaxRef ID (Wikidata P3186), rang = 'espece'
--   - supra    : cd_ref résolu À L'INGESTION (taxref lb_nom + id_rang) depuis le
--                nom scientifique (Wikidata P225), rang = nom du rang
--
-- Couverture PARTIELLE assumée (go-ciblé, mesuré par SPARQL sur une base réelle, 2026-06-07) :
-- espèces ~34 % article FR (trou structurel insectes, irrécupérable), supra
-- 85-100 %. Les taxons sans article ne sont PAS insérés → la route renvoie
-- `{ description: null }` → l'UI dégrade (panneau Description, story 10-12).
--
-- date_geo_* (Wikidata P523) : exploitable seulement classe et au-dessus →
-- colonnes NULLABLES, peuplées pour les rangs supra uniquement.
--
-- Provenance / licence (CC-BY-SA Wikidata/Wikipédia) : `source` + `source_url`
-- stockés par ligne → l'attribution est exposable côté UI (10-12). Obligation
-- d'attribution à acter par instance en contexte multi-tenant revendu.
--
-- ⚠️ MULTI-TENANT : table créée DANS CHAQUE base (`web` ou `mdv`,
-- `mdv`) — pas de table physique partagée (bases PostgreSQL distinctes). La
-- « mutualisation » est LOGIQUE : même source Wikidata, même script d'ingestion
-- exécuté par instance. Côté app, l'accès passe par `vm('taxon_descriptions')`
-- (src/lib/dbSchema.ts) → jamais `web.taxon_descriptions` hardcodé.
-- NON ajoutée à HEALTH_EXPECTED_VMS : la route a un fallback gracieux (42P01 →
-- `{ description: null }`) ⇒ aucun risque de restart-loop Coolify sur une
-- instance non encore seedée (même logique que home_global_stats).
-- Pour les instances mdv : DDL équivalent via mdv-pipeline.
--
-- Schéma `web` (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️ EXÉCUTION : sûr à (ré)exécuter à tout moment, sur toute instance.
--   `CREATE TABLE IF NOT EXISTS` est un no-op si la table existe → AUCUNE perte
--   de données. C'est précisément pourquoi on n'utilise PAS DROP ici.
--   Le seed/refresh des LIGNES passe par scripts/ingest_taxon_descriptions.ts.
-- ============================================================

CREATE TABLE IF NOT EXISTS web.taxon_descriptions (
    cd_ref           integer     NOT NULL,
    rang             text        NOT NULL,
    description      text,
    source           text,
    source_url       text,
    nom_scientifique text,
    wikidata_qid     text,
    date_geo_ma      numeric,
    date_geo_label   text,
    derniere_maj     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (cd_ref, rang)
);

-- Colonne borne RÉCENTE de la date géologique (story prep-postepic10-16) : `date_geo_ma`
-- (10-11) porte la borne ANCIENNE/début ; `date_geo_ma_end` porte la borne RÉCENTE/fin →
-- ensemble = plage chiffrée « -N à -M millions d'années ». ALTER idempotent (ADD COLUMN
-- IF NOT EXISTS) — JAMAIS DROP (table enrichie, pas une VM). Peuplée au seed via lookupGeoMa
-- (référence ICS scripts/data/geo_timescale.ts). Reste HORS refresh_all_web_mv.sql.
ALTER TABLE web.taxon_descriptions
    ADD COLUMN IF NOT EXISTS date_geo_ma_end numeric;

-- Lookup secondaire par QID (re-run incrémental post-update Wikidata, D4).
CREATE INDEX IF NOT EXISTS idx_taxon_descriptions_wikidata_qid
    ON web.taxon_descriptions (wikidata_qid);

COMMENT ON TABLE web.taxon_descriptions IS
  'Descriptions de taxons (espèces + supra) ingérées de Wikidata/Wikipédia (CC-BY-SA). NE PAS DROP : données enrichies, upsert only. Story prep-postepic10-11.';
