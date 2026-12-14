-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Table de configuration des rampes de couleur pour le choroplèthe de la page d'accueil
-- Idempotent : peut être rejoué sans perte de données existantes

CREATE TABLE IF NOT EXISTS web.choropleth_config (
  metric        TEXT        PRIMARY KEY,  -- 'obs' | 'species'
  color_start   TEXT        NOT NULL DEFAULT '#edf8e9',
  color_end     TEXT        NOT NULL DEFAULT '#006d2c',
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO web.choropleth_config (metric, color_start, color_end) VALUES
  ('obs',     '#edf8e9', '#006d2c'),
  ('species', '#eff3ff', '#084594')
ON CONFLICT (metric) DO NOTHING;

-- ─── Story backlog-choropleth-e — style par analyse (E2/E4/E5) ────────────────
-- Migration idempotente (ADD COLUMN IF NOT EXISTS) : rejouable, appliquable par
-- tenant indépendamment. ⚠️ AC7 : une colonne ABSENTE n'a PAS de fallback gracieux
-- (c'est un 42703, pas un 42P01 — ≠ VM) → cette migration est un AC de déploiement
-- DUR, pas différable. Mirror obligatoire dans mdv-pipeline/sql/ (AuRA).
--
--  - ramp                : rampe multi-stop = SOURCE DE VÉRITÉ (E2). color_start/end
--                          restent des dérivés legacy (ramp[0]/ramp[last]), jamais DROP.
--                          Backfill des 2 lignes existantes via scripts/backfill_choropleth_ramp.ts
--                          (les hex ne s'interpolent pas proprement en SQL pur).
--  - fill_opacity        : opacité de base 0..1 (E4). MapLibre la consomme brute.
--  - outline_color_light : contour custom sur fond clair — NULL = suivre theme.polygon_color_light.
--  - outline_color_dark  : contour custom sur fond sombre/satellite — NULL = suivre theme.polygon_color_dark.
-- Bornes d'opacité laissées à Zod (400 bruyant) — `ADD CONSTRAINT IF NOT EXISTS`
-- non supporté par PG (dette assumée, deferred-work).
ALTER TABLE web.choropleth_config ADD COLUMN IF NOT EXISTS ramp                jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE web.choropleth_config ADD COLUMN IF NOT EXISTS fill_opacity        real  NOT NULL DEFAULT 1;
ALTER TABLE web.choropleth_config ADD COLUMN IF NOT EXISTS outline_color_light text;  -- NULL = suivre le contour global (theme)
ALTER TABLE web.choropleth_config ADD COLUMN IF NOT EXISTS outline_color_dark  text;  -- idem
