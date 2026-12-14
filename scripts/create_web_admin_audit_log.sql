-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Table d'audit des actions administratives sensibles (login opérateur, reset
-- password admin par opérateur, modifications de config admin par opérateur).
--
-- À exécuter une fois lors du déploiement (PRÉREQUIS Story backlog-operator-reset-password) :
--   psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f scripts/create_web_admin_audit_log.sql
--
-- Multi-tenant : le préfixe `web.` ci-dessous est codé en dur conformément à la
-- convention scripts/. Pour une instance mdv (AuRA…) répliquer ce
-- script avec le schéma cible. Côté code TypeScript, l'accès passe par
-- `vm('admin_audit_log')` (`src/lib/dbSchema.ts`).
--
-- RGPD : la colonne `ip_hash` stocke un SHA-256 hex de l'IP, jamais l'IP en clair.

CREATE TABLE IF NOT EXISTS web.admin_audit_log (
  id          BIGSERIAL PRIMARY KEY,
  ts          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor       TEXT NOT NULL CHECK (actor IN ('operator', 'admin')),
  action      TEXT NOT NULL,
  details     JSONB,
  ip_hash     TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_ts
  ON web.admin_audit_log (ts DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_log_actor_action
  ON web.admin_audit_log (actor, action);
