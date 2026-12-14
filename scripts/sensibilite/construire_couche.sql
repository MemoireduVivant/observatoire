-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Construction de la couche de diffusion (story backlog-sensibilite-3, AC9) et publication du
-- zonage (story backlog-territoires-1, D1-7), dans une seule transaction.
--
-- À jouer par le compte de fabrication, APRÈS les trois fichiers qui définissent la couche et le
-- zonage (`couche_diffusion.sql`, son adaptateur, `scripts/zonage/zonage.sql` : `adaptateur_web.sql`
-- sur une base GeoNature, `adaptateur_mdv.sql` sur une base `mdv`), et après avoir déclaré chaque
-- source (`sensi.declaration_source`) : une source sans déclaration n'est pas diffusée.
--
--   psql -v ON_ERROR_STOP=1 -X -v date_reference=2026-11-05 \
--        -f scripts/sensibilite/couche_diffusion.sql -f scripts/sensibilite/adaptateur_web.sql \
--        -f scripts/zonage/zonage.sql -f scripts/sensibilite/construire_couche.sql
--
-- Sur une instance distante, lancer DÉTACHÉ sur le serveur (un tube SSH se coupe au-delà de ~25 min) :
--   nohup psql … -f construire_couche.sql > construire_couche.log 2>&1; echo "exit=$?" >> construire_couche.log &
--
-- La date de référence est obligatoire (aucune lecture de l'horloge dans la couche, AC7). La
-- couche prend le verrou consultatif des données, construit en `_new`, vérifie, puis bascule ; le
-- zonage se publie ensuite de même (`zonage.publier()`, `diffusion.zonage_type`,
-- `diffusion.zonage_zone` et `diffusion.zonage_couverture`), sur la génération qui vient d'être
-- construite. Une assertion en échec, de l'une ou de l'autre, annule la transaction : la couche et
-- le zonage précédents restent servis.
--
-- En tête, `zonage.verifier_rattachement()` (story backlog-territoires-2, D2-4 et D2-7) refuse la
-- construction quand un type du profil de rattachement n'a jamais été rattaché, quand un type
-- calculé porte des liens de source, ou quand les observations ont changé depuis son calcul : le
-- message nomme le type et dit de rejouer `scripts/zonage/calculer_liens.sql`. Profil vide : rien
-- ne change.

\set ON_ERROR_STOP on
SET jit = off;
SET statement_timeout = 0;
\timing on
BEGIN;
SELECT jsonb_pretty(zonage.verifier_rattachement()) AS rattachement;
SELECT jsonb_pretty(sensi.construire_couche(:'date_reference'::date)) AS resume;
SELECT jsonb_pretty(zonage.publier()) AS zonage;
COMMIT;
