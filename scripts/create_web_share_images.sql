-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Table de stockage temporaire des images d'en-tête des liens enrichis.
-- TTL = 30 jours (nettoyage piggyback sur chaque INSERT).
-- À exécuter une seule fois avant déploiement.

CREATE TABLE IF NOT EXISTS web.share_images (
  id          UUID        PRIMARY KEY,
  data        TEXT        NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_share_images_created_at
  ON web.share_images (created_at);
