-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ═══════════════════════════════════════════════════════════════════════════
-- Étape 10 — table de travail d'un export de synthèse GeoNature.
--
-- Les colonnes sont celles qu'écrit `extraire.sh`, dans le même ordre, toutes en
-- texte : le typage se fait à l'étape 20, où une valeur illisible se COMPTE au lieu
-- de faire échouer le chargement de près d'un million de lignes sur la première.
--
-- ⛔ Aucune colonne de personne (observateurs, déterminateur, validateur) : elles ne
-- sont pas extraites, la table ne les prévoit pas.
-- ═══════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on
SET statement_timeout = 0;
SET jit = off;

DROP TABLE IF EXISTS public.gnexp_brut;
CREATE TABLE public.gnexp_brut (
  id_synthese        text,
  id_perm_sinp       text,
  id_source          text,
  date_debut         text,
  date_fin           text,
  cd_nom             text,
  cd_ref             text,
  nom_cite           text,
  nombre_min         text,
  nombre_max         text,
  altitude_min       text,
  altitude_max       text,
  jdd_uuid           text,
  jdd_nom            text,
  nom_lieu           text,
  "precision"        text,
  nature_objet_geo   text,
  niveau_sensibilite text,
  statut_observation text,
  wkb                text
);
