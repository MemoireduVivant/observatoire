-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- TABLE : web.analytics_daily
-- Rollup QUOTIDIEN des events d'usage cookieless — source de lecture UNIQUE de l'écran
-- « Fréquentation » (/admin/analytics). Alimentée par upsert incrémental depuis
-- web.analytics_events (src/lib/analytics/rollup.ts). Story analytics-3
-- (backlog-analytics-cookieless §S3).
--
-- ⚠️⚠️⚠️ CE N'EST **PAS** UNE VUE MATÉRIALISÉE — ET C'EST UNE DÉCISION, PAS UN RACCOURCI.
--   La rétention du brut est SANS BORNE (décision PO 2026-07-24 « pas de purge »), donc
--   `analytics_events` croît indéfiniment. Une matview à REFRESH complet re-scannerait
--   TOUT l'historique CHAQUE JOUR : le coût du rollup croîtrait linéairement pour toujours.
--   Une TABLE upsertée jour par jour ne recalcule que les jours encore ouverts ⇒ coût
--   constant. C'est aussi la seule forme compatible avec le déclenchement PARESSEUX
--   (une matview ne se rafraîchit pas partiellement).
--   → DDL = `CREATE TABLE IF NOT EXISTS` (JAMAIS DROP) ; sûr à (ré)exécuter (no-op si la
--     table existe). Un DROP ne perdrait « que » des données recalculables, mais le
--     recalcul intégral est précisément ce que cette table existe pour éviter.
--   → ABSENTE de scripts/refresh_all_web_mv.sql (rien à REFRESH : l'alimentation est un
--     upsert applicatif déclenché à l'ouverture de l'écran, pas une commande SQL).
--   → HORS `HEALTH_EXPECTED_VMS` : la route GET /api/admin/analytics a un fallback gracieux
--     (42P01/42703 → 200 avec état vide) ⇒ une instance non seedée ne casse pas et Coolify
--     ne boucle PAS en restart. L'y ajouter provoquerait exactement ce restart-loop (INV-005).
--   → Accès applicatif TOUJOURS via `vm('analytics_daily')` (src/lib/dbSchema.ts) — jamais
--     `web.analytics_daily` hardcodé (INV-003). Le `web.` littéral ci-dessous est la
--     convention des scripts SQL (comme create_web_analytics_events.sql) ; pour les
--     instances mdv (AuRA), DDL équivalent via mdv-pipeline.
--
-- ⚠️ GRAIN TEMPOREL = JOURNÉE **EUROPE/PARIS**, PAS UTC.
--   `jour = (ts AT TIME ZONE 'Europe/Paris')::date`. Le sel de `visitor_hash` tourne au
--   MÊME instant (src/lib/analytics/jour.ts, consommé par POST /api/track). Désalignés, le
--   hash bascule à 02 h heure de Paris — au MILIEU d'une journée de rollup — et le même
--   visiteur est compté DEUX FOIS ce jour-là. Le chiffre reste plausible : rien ne rougit.
--
-- ⚠️ SENTINELLE `target = '*'` — ligne d'AGRÉGAT toutes cibles confondues.
--   Pour chaque (jour, event_type, device), une ligne supplémentaire agrège toutes les
--   cibles. Elle est la SEULE source honnête d'un décompte de visiteurs : `nb_visitors` est
--   un COUNT(DISTINCT visitor_hash), il NE SE SOMME PAS à travers les `target` (le même
--   visiteur consultant 5 pages compte 1 fois dans `'*'` et 1 fois dans chacune des 5
--   lignes de détail). Aucune collision possible : un chemin normalisé commence par `/`, un
--   cd_ref / canal de partage / clé de filtre est un token `[A-Za-z0-9_:.-]+` — aucun ne
--   vaut `'*'`. Un `target` brut NULL est mappé sur la chaîne vide `''` (la PK interdit NULL).
--
-- ✅ SOMMER `nb_visitors` À TRAVERS LES `device` EST **EXACT** — et c'est contre-intuitif,
--   d'où ce paragraphe. `visitor_hash = sha256(ip + user-agent + jour + sel)` et `device`
--   est DÉRIVÉ DU MÊME user-agent (src/lib/analytics/hash.ts). Un `visitor_hash` donné ne
--   peut donc apparaître que sur UN SEUL device : les ensembles sont disjoints par
--   construction, et la somme des COUNT(DISTINCT) par device égale le COUNT(DISTINCT)
--   global. Un futur développeur qui « corrigerait » cette somme (en la remplaçant par un max, ou
--   en la refusant) sous-compterait la fréquentation d'un tenant payant, silencieusement.
--   La somme à travers les JOURS, elle, sur-compte volontairement : c'est ce qui produit des
--   VISITES et non des personnes (le cookieless ne déduplique que dans la journée — corollaire
--   assumé de l'exemption CNIL). Le mot affiché est « visites », jamais « visiteurs ».
--   La somme à travers les `target` et à travers les `event_type` n'a AUCUN sens : ne
--   jamais la faire (utiliser la ligne `'*'`).
--
-- ⚠️ RGPD : cette table ne contient AUCUN `visitor_hash` — seulement son cardinal. Elle est
--   donc encore moins ré-identifiable que le brut (qui l'est déjà par construction).
--
-- Schéma `web` (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️ EXÉCUTION : sûr à (ré)exécuter à tout moment, sur toute instance.
--   `CREATE TABLE IF NOT EXISTS` est un no-op si la table existe → AUCUNE perte.
--   Le premier passage du rollup (à la première ouverture de /admin/analytics) reconstruit
--   tout l'historique disponible, puis n'entretient plus que les jours ouverts.
-- ============================================================

CREATE TABLE IF NOT EXISTS web.analytics_daily (
    jour         date    NOT NULL,
    event_type   text    NOT NULL,
    target       text    NOT NULL,   -- '*' = TOUTES cibles confondues (ligne d'agrégat) ; '' = target absent
    device       text    NOT NULL,   -- 'mobile' | 'desktop' | 'bot' | 'inconnu'
    nb_events    integer NOT NULL,
    nb_visitors  integer NOT NULL,   -- COUNT(DISTINCT visitor_hash) — NE SE SOMME PAS par target/event_type
    PRIMARY KEY (jour, event_type, target, device)
);

-- Lecture de l'écran : fenêtre temporelle (mois courant, 6 derniers mois).
CREATE INDEX IF NOT EXISTS idx_analytics_daily_jour
    ON web.analytics_daily (jour);

COMMENT ON TABLE web.analytics_daily IS
  'Rollup quotidien de analytics_events, grain (jour Europe/Paris, event_type, target, device). Sentinelle target=''*'' = agrégat toutes cibles (SEULE source honnête d''un décompte de visiteurs : nb_visitors est un COUNT(DISTINCT), il ne se somme pas par target/event_type ; il se somme EXACTEMENT par device — device est dérivé du même UA que visitor_hash, ensembles disjoints). TABLE incrémentale upsertée (PAS une matview : le brut croît sans borne, un REFRESH complet coûterait de plus en plus cher chaque jour). NE PAS DROP. Hors refresh_all_web_mv.sql + hors HEALTH_EXPECTED_VMS (fallback 42P01 → 200 vide). Multi-tenant via vm(). Story analytics-3.';
