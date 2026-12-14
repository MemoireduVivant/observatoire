-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- TABLE : web.taxon_facts
-- Corpus des « Capsules Savoir » (« Le saviez-vous ») affichées sur les fiches
-- espèce et taxon supra. Story backlog-capsule-savoir-mvp.
--
-- ⚠️⚠️⚠️ CE N'EST **PAS** UNE VUE MATÉRIALISÉE ⚠️⚠️⚠️
--   Contrairement aux `create_web_mv_*.sql` (VMs recalculables par REFRESH), cette
--   table contient des **faits rédigés à la main**, validés un par un contre la
--   charte éditoriale (docs/charte-capsules-savoir.md). Un DROP perdrait le corpus.
--   → DDL = `CREATE TABLE IF NOT EXISTS` (JAMAIS DROP).
--   → SEED = script SQL manuel (scripts/seed_taxon_facts.sql), pas un REFRESH.
--   → ABSENTE de scripts/refresh_all_web_mv.sql (rien à rafraîchir côté SQL).
--   → NON ajoutée à HEALTH_EXPECTED_VMS : la route a un fallback gracieux (42P01 →
--     `{ fait: null }`) ⇒ aucun risque de restart-loop Coolify sur une instance non
--     encore seedée (même logique que taxon_descriptions / home_global_stats).
--
-- Grain : 1 ligne par (cd_ref, fact_rank). Le `cd_ref` est le TaxRef ID du **nœud
-- porteur** du fait — espèce emblématique OU groupe structurant (rang supra). Le
-- MVP ne sert QUE `fact_rank = 0` (le fait « principal ») ; la colonne `fact_rank`
-- existe pour permettre une rotation multi-faits ultérieure SANS migration (elle
-- n'est pas exploitée par le MVP).
--
-- Fallback d'ascendance : résolu **à la lecture** côté serving (src/lib/taxonFacts.ts) —
-- une fiche espèce sans fait propre sert le fait de son espèce parente (repli
-- infra-spécifique via taxref_species_map) puis de son groupe (famille…règne via les
-- colonnes cd_ref_{rang} du catalogue). AUCUN pré-calcul en base : la table ne porte
-- que les faits rédigés, pas leur propagation.
--
-- validated_by_human : gate du **bloc permanent** (surface publique). Le serving
-- strict ne sert QUE les lignes `validated_by_human = true`. Défaut `false` : une
-- ligne fraîchement insérée n'atteint le public qu'après validation explicite.
--
-- Provenance / licence (CC-BY-SA quand la matière vient de Wikipédia) : `source` +
-- `source_url` stockés par ligne → attribution exposée par l'UI (obligation CC-BY-SA,
-- cf. docs/charte-capsules-savoir.md § Note juridique).
--
-- ⚠️ MULTI-TENANT : table créée DANS CHAQUE base (`web` ou `mdv`)
--   — pas de table physique partagée. Côté app, l'accès passe par `vm('taxon_facts')`
--   (src/lib/dbSchema.ts) → jamais `web.taxon_facts` hardcodé (INV-003). Le seed n'est
--   PAS re-joué automatiquement sur les instances mdv : peupler AuRA =
--   exploitation ultérieure (script SQL manuel sur le schéma courant).
--
-- Schéma `web` (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️ EXÉCUTION : sûr à (ré)exécuter à tout moment, sur toute instance.
--   `CREATE TABLE IF NOT EXISTS` est un no-op si la table existe → AUCUNE perte de
--   données. C'est précisément pourquoi on n'utilise PAS DROP ici. Le seed des LIGNES
--   passe par scripts/seed_taxon_facts.sql (INSERT … ON CONFLICT DO NOTHING).
-- ============================================================

CREATE TABLE IF NOT EXISTS web.taxon_facts (
    id                 bigserial   PRIMARY KEY,
    cd_ref             integer     NOT NULL,
    fact_rank          smallint    NOT NULL DEFAULT 0,
    titre              text        NOT NULL,
    texte              text        NOT NULL,
    source             text,
    source_url         text,
    lang               text        NOT NULL DEFAULT 'fr',
    validated_by_human boolean     NOT NULL DEFAULT false,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now()
);

-- Index de lecture : le serving résout le fait par `cd_ref` (fiche + chaîne
-- d'ascendance via `WHERE cd_ref = ANY($1::int[])`). Index simple sur `cd_ref`.
CREATE INDEX IF NOT EXISTS idx_taxon_facts_cd_ref
    ON web.taxon_facts (cd_ref);

-- Contrainte d'unicité (cd_ref, fact_rank) : un rang de fait par nœud. Permet au
-- seed d'être idempotent (`ON CONFLICT (cd_ref, fact_rank) DO NOTHING`) sans
-- dupliquer une ligne déjà présente à une ré-exécution du script.
CREATE UNIQUE INDEX IF NOT EXISTS uq_taxon_facts_cd_ref_rank
    ON web.taxon_facts (cd_ref, fact_rank);

COMMENT ON TABLE web.taxon_facts IS
  'Capsules Savoir (« Le saviez-vous ») rédigées à la main (charte docs/charte-capsules-savoir.md). NE PAS DROP : corpus éditorial, pas une VM. Seed via scripts/seed_taxon_facts.sql. Hors refresh_all_web_mv.sql + HEALTH_EXPECTED_VMS. Story backlog-capsule-savoir-mvp.';
