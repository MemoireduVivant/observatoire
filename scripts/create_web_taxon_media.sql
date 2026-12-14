-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- TABLE : web.taxon_media
-- Photos d'illustration des taxons (URL S3 iNaturalist + licence + attribution),
-- alimentée par ingestion batch iNaturalist. Story 13-3 (Epic 13 — enrichissement
-- externe). Sert le carrousel du bloc « En quelques mots » (story 13-5).
--
-- ⚠️⚠️⚠️ CE N'EST **PAS** UNE VUE MATÉRIALISÉE ⚠️⚠️⚠️
--   Contrairement aux `create_web_mv_*.sql` (VMs recalculables par REFRESH), cette
--   table contient des **données enrichies une seule fois** par un script
--   d'ingestion réseau (scripts/ingest_taxon_media.ts → api.inaturalist.org). Un
--   DROP perdrait le seed.
--   → DDL = `CREATE TABLE IF NOT EXISTS` (JAMAIS DROP) ; mises à jour = upsert
--     `INSERT … ON CONFLICT (cd_ref, url) DO UPDATE` (cf. le script). À la
--     ré-ingestion, le script fait d'abord `DELETE WHERE cd_ref = $1` (D9) pour
--     ne pas accumuler d'URLs S3 mortes (hotlink → 404).
--   → ABSENTE de scripts/refresh_all_web_mv.sql (rien à rafraîchir côté SQL).
--
-- Grain : 1 ligne par (cd_ref, url). `cd_ref` = la **clé d'entrée** de l'ingestion
-- (catalogue {cd_ref, nom} — JAMAIS le `taxon_id` iNat, qui est transient). `url`
-- = URL **S3 iNaturalist** (`inaturalist-open-data`, hotlink toléré, PAS de
-- ré-hébergement, A.2) en taille `medium` ; EXCEPTION licences `*-nd` (no
-- derivatives) → URL `original` (un redimensionnement serait un dérivé, D6).
-- `rang` = ordre d'affichage du carrousel (0 = default_photo iNat, 1..N =
-- taxon_photos dans l'ordre iNat, D5).
--
-- ⚠️ LICENCE — filtre en DEUX TEMPS :
--   (1) à l'ingestion : on rejette `all-rights-reserved` et `null` (jamais
--       utilisables) ; on stocke cc0 / cc-by / cc-by-sa / cc-by-nc / cc-by-nc-sa /
--       cc-by-nc-nd (D1). Chaque ligne porte `license` + `attribution` + `author`
--       + `source_url` (page iNat) → attribution exposable par l'UI (13-5, CC-BY*).
--   (2) au serving : la route filtre les licences NC selon le flag tenant
--       `admin_config['enrichment_config'].photos_nc_allowed` (défaut true = AuRA
--       libre ; false = future instance payante masque le NC). La MÊME base seedée
--       sert les deux cas sans re-seed.
--   Licences « commerciales » (= exposées quand NC masqué, D2) : cc0, cc-by,
--   cc-by-sa. Le reste des licences stockées est NC.
--
-- `source` : provenance (`'inaturalist'`). `source_url` : page iNat de la photo
-- (attribution / lien retour exigé par CC-BY*).
--
-- ⚠️ MULTI-TENANT : table créée DANS CHAQUE base (`web` ou `mdv`,
-- `mdv`) — pas de table physique partagée (bases PostgreSQL distinctes). La
-- « mutualisation » est LOGIQUE : même source iNat, même script d'ingestion exécuté
-- par instance. Côté app, l'accès passe par `vm('taxon_media')` (src/lib/dbSchema.ts)
-- → jamais `web.taxon_media` hardcodé.
-- NON ajoutée à HEALTH_EXPECTED_VMS : les routes ont un fallback gracieux (42P01 →
-- `{ photos: [] }`) ⇒ aucun risque de restart-loop Coolify sur une instance non
-- encore seedée (même logique que home_global_stats / taxon_descriptions /
-- taxon_repartition). Cible AuRA (mdv) seedée en priorité. Pour les instances mdv :
-- DDL équivalent via mdv-pipeline.
--
-- Schéma `web` (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️ EXÉCUTION : sûr à (ré)exécuter à tout moment, sur toute instance.
--   `CREATE TABLE IF NOT EXISTS` est un no-op si la table existe → AUCUNE perte
--   de données. C'est précisément pourquoi on n'utilise PAS DROP ici.
--   Le seed/refresh des LIGNES passe par scripts/ingest_taxon_media.ts.
-- ============================================================

CREATE TABLE IF NOT EXISTS web.taxon_media (
    cd_ref       integer     NOT NULL,
    url          text        NOT NULL,   -- URL S3 iNat (medium ; original si licence *-nd, D6)
    license      text,                   -- code licence iNat (cc0 / cc-by / cc-by-sa / cc-by-nc / cc-by-nc-sa / cc-by-nc-nd)
    attribution  text,                   -- chaîne d'attribution iNat (CC-BY* — exposée par l'UI 13-5)
    author       text,                   -- auteur de la photo (dérivé de l'attribution iNat)
    source       text,                   -- provenance ('inaturalist')
    source_url   text,                   -- page iNat de la photo (lien retour CC-BY*)
    rang         integer     NOT NULL DEFAULT 0,  -- ordre carrousel (0 = default_photo, 1..N = taxon_photos, D5)
    derniere_maj timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (cd_ref, url)
);

-- Lookup par cd_ref (route espèce : WHERE cd_ref = $1 ORDER BY rang ; jointure
-- depuis l'espèce représentative côté taxon supra). La PK (cd_ref, url) couvre déjà
-- ce préfixe, mais un index dédié documente l'intention et reste IF NOT EXISTS.
CREATE INDEX IF NOT EXISTS idx_taxon_media_cd_ref
    ON web.taxon_media (cd_ref);

COMMENT ON TABLE web.taxon_media IS
  'Photos taxons (URL S3 iNat medium/original-nd + licence + attribution + author + source_url) ingérées d''iNaturalist. Filtre licence 2 temps : rejet ARR/null à l''ingestion, masquage NC au serving selon admin_config enrichment_config.photos_nc_allowed. NE PAS DROP : données enrichies, upsert only (DELETE+reinsert par cd_ref à la ré-ingestion). Hors refresh_all_web_mv.sql + HEALTH_EXPECTED_VMS. Story 13-3.';
