-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Création de la table web.admin_config pour l'interface d'administration
-- Story 4.0 — Infrastructure admin
--
-- Usage :
--   psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f scripts/create_admin_config.sql

CREATE TABLE IF NOT EXISTS web.admin_config (
  key        TEXT        PRIMARY KEY,
  value      JSONB       NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Commentaires de documentation
COMMENT ON TABLE  web.admin_config            IS 'Configuration de l''interface d''administration de l''observatoire';
COMMENT ON COLUMN web.admin_config.key        IS 'Clé de configuration (admin_auth, theme, seo, …)';
COMMENT ON COLUMN web.admin_config.value      IS 'Valeur JSONB — structure spécifique par clé';
COMMENT ON COLUMN web.admin_config.updated_at IS 'Horodatage de la dernière modification';
