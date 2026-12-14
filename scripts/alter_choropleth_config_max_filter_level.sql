-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Story 7.12 — Ajout de la colonne max_filter_level à web.choropleth_config
-- À exécuter une seule fois sur la base GeoNature.
-- Valeurs possibles : 'group2' | 'ordre' | 'famille' | 'species' (défaut : 'species')
--
-- Idempotent : IF NOT EXISTS protège contre les exécutions répétées.

ALTER TABLE web.choropleth_config
  ADD COLUMN IF NOT EXISTS max_filter_level TEXT DEFAULT 'species';

-- Initialiser les lignes existantes si la colonne était NULL
UPDATE web.choropleth_config
  SET max_filter_level = 'species'
  WHERE max_filter_level IS NULL;
