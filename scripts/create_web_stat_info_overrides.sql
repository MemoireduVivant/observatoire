-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Table des overrides de contenu du « cadre info » (Méthode / Intérêt / axes) des
-- visualisations, DISCRIMINÉE PAR MONDE (territoire vs fiche espèce/taxon).
--
-- Story 19-15 (décisions D2 / D4 / D5) — schéma `(world, stat_key)` :
--   * PK COMPOSITE `(world, stat_key)` : une même clé promue (`phenologie`, `groupes`…)
--     porte un texte DISTINCT selon le monde de rendu.
--   * `world TEXT` + CHECK `IN ('territoire','fiche')` (pas d'enum PG : multi-tenant).
--   * Les overrides sont des SURCHARGES : les défauts de contenu vivent dans le CODE
--     (registres `STATS_REGISTRY` / `FICHE_VISU_REGISTRY` / `FICHE_PLACEMENT`). Une table
--     vide = fallback gracieux sur ces défauts, jamais d'écran vide.
--
-- ⚠️ AUTO-SUFFISANT & IDEMPOTENT (D5) — JAMAIS `DROP TABLE` : la table porte des données
-- éditées par l'admin. Le script :
--   * sur base VIERGE : crée directement la forme cible (`CREATE TABLE IF NOT EXISTS`) ;
--   * sur base EXISTANTE (ancienne forme `stat_key PRIMARY KEY`, antérieure à 19-15) :
--     migre de façon ADDITIVE (ADD COLUMN world → backfill 'territoire' → NOT NULL → CHECK
--     → bascule PK), chaque étape gardée pour être ré-exécutable sans erreur.
--
-- Multi-tenant : le préfixe `web.` ci-dessous est codé en dur conformément à la convention
-- scripts/. Pour une instance mdv (AuRA…) répliquer ce script avec le schéma cible.
-- Côté code TypeScript, l'accès passe par `vm('stat_info_overrides')` (`src/lib/dbSchema.ts`).
--
-- À PASSER sur chaque instance, `web` comme `mdv` : cf. runbook docs/runbooks/06-bascule-multi-tenant.md.
--   psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f scripts/create_web_stat_info_overrides.sql

-- 1. Forme CIBLE (base vierge). IF NOT EXISTS ⇒ no-op si la table préexiste : la queue
--    de migration (§2) la met alors à niveau.
CREATE TABLE IF NOT EXISTS web.stat_info_overrides (
  world       TEXT        NOT NULL,
  stat_key    TEXT        NOT NULL,
  abscisse    TEXT,
  ordonnee    TEXT,
  methode     TEXT,
  interet     TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT stat_info_overrides_world_chk CHECK (world IN ('territoire', 'fiche')),
  PRIMARY KEY (world, stat_key)
);

-- 2. Migration ADDITIVE idempotente (base existante en forme ancienne `stat_key PRIMARY KEY`).
--    Sur une base déjà en forme cible, chaque étape est un no-op.

-- 2a. Colonne `world` nullable (puis backfill) — additive, ré-exécutable.
ALTER TABLE web.stat_info_overrides ADD COLUMN IF NOT EXISTS world TEXT;

-- 2b. Backfill : tout l'existant est du TERRITOIRE (la fiche n'avait pas de stockage avant 19-15).
UPDATE web.stat_info_overrides SET world = 'territoire' WHERE world IS NULL;

-- 2c. Verrou NOT NULL (idempotent : no-op si déjà NOT NULL).
ALTER TABLE web.stat_info_overrides ALTER COLUMN world SET NOT NULL;

-- 2d. CHECK `world ∈ {territoire, fiche}` — gardé par pg_constraint (ré-exécutable).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'stat_info_overrides_world_chk'
       AND conrelid = 'web.stat_info_overrides'::regclass
  ) THEN
    ALTER TABLE web.stat_info_overrides
      ADD CONSTRAINT stat_info_overrides_world_chk CHECK (world IN ('territoire', 'fiche'));
  END IF;
END $$;

-- 2e. Bascule PK `(stat_key)` → `(world, stat_key)` — gardée (drop name-agnostic + add).
DO $$
DECLARE
  pk_cols text;
  pk_name text;
BEGIN
  SELECT string_agg(a.attname, ',' ORDER BY array_position(c.conkey, a.attnum)), c.conname
    INTO pk_cols, pk_name
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
   WHERE c.conrelid = 'web.stat_info_overrides'::regclass
     AND c.contype = 'p'
   GROUP BY c.conname;

  -- Ne bascule que si la PK courante n'est PAS déjà `(world, stat_key)`.
  IF pk_cols IS DISTINCT FROM 'world,stat_key' THEN
    IF pk_name IS NOT NULL THEN
      EXECUTE 'ALTER TABLE web.stat_info_overrides DROP CONSTRAINT ' || quote_ident(pk_name);
    END IF;
    ALTER TABLE web.stat_info_overrides ADD PRIMARY KEY (world, stat_key);
  END IF;
END $$;
