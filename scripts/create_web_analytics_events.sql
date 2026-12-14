-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- TABLE : web.analytics_events
-- Ingestion d'events d'usage COOKIELESS de l'observatoire (page_view, fiche_view,
-- share_click, filter_apply, stat_toggle). Alimentée en fire-and-forget par la route
-- pixel POST /api/track. Story analytics-1 (backlog-analytics-cookieless §S1).
--
-- ⚠️⚠️⚠️ CE N'EST **PAS** UNE VUE MATÉRIALISÉE ⚠️⚠️⚠️
--   Contrairement aux `create_web_mv_*.sql` (VMs recalculables par REFRESH), cette
--   table est une **table d'ingestion** : ses lignes sont les DONNÉES brutes émises par
--   les visiteurs, jamais recalculables. Un DROP perdrait tout l'historique de mesure.
--   → DDL = `CREATE TABLE IF NOT EXISTS` (JAMAIS DROP) ; sûr à (ré)exécuter (no-op si
--     la table existe → aucune perte).
--   → ABSENTE de scripts/refresh_all_web_mv.sql (rien à rafraîchir côté SQL — le rollup
--     quotidien qui l'agrège est livré en analytics-3, table séparée `analytics_daily`).
--   → HORS `HEALTH_EXPECTED_VMS` : la route /api/track a un fallback gracieux (42P01 →
--     204, INSERT avalé) ⇒ une instance non seedée ne casse pas et Coolify ne boucle
--     PAS en restart. L'y ajouter provoquerait exactement ce restart-loop (INV-005).
--
-- ⚠️ RGPD / COOKIELESS — choix d'ARCHI, pas un réglage :
--   AUCUN cookie, AUCUNE IP en clair, AUCUN identifiant nominatif ne sont stockés ici.
--   `visitor_hash` = SHA-256(ip + user-agent + jour-ISO + sel), calculé SERVEUR
--   (src/lib/analytics/hash.ts) et NON réversible. Il sert UNIQUEMENT à dédupliquer un
--   visiteur DANS LA JOURNÉE ; le sel tournant par jour rend la ré-identification
--   cross-jour impossible par construction. On mesure des uniques/JOUR, pas /mois exact
--   — corollaire assumé du cookieless propre (exemption CNIL de mesure d'audience).
--   `device` = 'mobile' | 'desktop' | 'bot' (dérivé du UA, JAMAIS le UA brut).
--   `target` / `meta` = extension libre NON nominative (cd_ref, clé de filtre, type de
--   partage…) — jamais d'identifiant de personne.
--
-- ⚠️ MULTI-TENANT : table créée DANS CHAQUE base (`web` ou `mdv`) —
--   pas de table physique partagée (bases PostgreSQL distinctes). Le `web.` littéral
--   ci-dessous est la convention des scripts SQL (comme create_web_taxon_media.sql) ;
--   côté application, l'accès passe TOUJOURS par `vm('analytics_events')`
--   (src/lib/dbSchema.ts) → jamais `web.analytics_events` hardcodé (INV-003).
--   Pour les instances mdv : DDL équivalent via mdv-pipeline.
--
-- ⚠️ RÉTENTION : PAS DE PURGE (décision PO 2026-07-24 « pas de limite ») — le brut est
--   conservé sans borne. Dette assumée, réversible à froid (un simple `DELETE WHERE ts <
--   …` pourra être ajouté plus tard sans rien re-livrer, car le rollup à vie d'analytics-3
--   rend la LECTURE insensible au volume brut). Surveiller la taille en exploitation.
--
-- Schéma `web` (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️ EXÉCUTION : sûr à (ré)exécuter à tout moment, sur toute instance.
--   `CREATE TABLE IF NOT EXISTS` est un no-op si la table existe → AUCUNE perte de
--   données. C'est précisément pourquoi on n'utilise PAS DROP ici.
-- ============================================================

CREATE TABLE IF NOT EXISTS web.analytics_events (
    id           bigserial   PRIMARY KEY,
    ts           timestamptz NOT NULL DEFAULT now(),
    event_type   text        NOT NULL,   -- 'page_view' | 'fiche_view' | 'share_click' | 'filter_apply' | 'stat_toggle'
    target       text,                   -- cd_ref, clé de filtre, type de partage… (jamais nominatif)
    meta         jsonb,                  -- extension libre (non nominatif)
    visitor_hash text        NOT NULL,   -- cookieless, non réversible, non nominatif
    device       text                    -- 'mobile' | 'desktop' | 'bot' (dérivé du UA, jamais le UA brut)
);

-- Lecture du rollup quotidien (analytics-3) : balayage par fenêtre temporelle et par
-- type d'event. Les deux index restent IF NOT EXISTS (sûrs à ré-exécuter).
CREATE INDEX IF NOT EXISTS idx_analytics_events_ts
    ON web.analytics_events (ts);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type_ts
    ON web.analytics_events (event_type, ts);

COMMENT ON TABLE web.analytics_events IS
  'Ingestion d''events d''usage cookieless (page_view/fiche_view/share_click/filter_apply/stat_toggle) via POST /api/track. visitor_hash = SHA-256 non réversible (aucune IP/UA/nominatif stocké), déduplication intra-jour seulement. NE PAS DROP : table d''ingestion, données brutes non recalculables. Hors refresh_all_web_mv.sql + hors HEALTH_EXPECTED_VMS (fallback 42P01 → 204). Pas de purge (décision PO, dette réversible à froid). Multi-tenant via vm(). Story analytics-1.';
