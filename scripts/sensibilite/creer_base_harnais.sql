-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- Création, une fois, de la base et du rôle du harnais de la fixture F-diff
-- (story backlog-sensibilite-2, décision D-R18 du cadrage).
--
-- À jouer par superutilisateur, sur le serveur, mot de passe passé par l'entrée standard (jamais
-- dans la ligne de commande) :
--
--   { printf "\\set mdp '%s'\n" "$SENSI_HARNAIS_PASSWORD"; cat scripts/sensibilite/creer_base_harnais.sql; } \
--     | ssh root@<serveur> 'sudo -u postgres psql -v ON_ERROR_STOP=1 -X'
--
-- Le rôle a le droit de créer des rôles (les stories 6a et suivantes testent les comptes de
-- fabrication et d'application dans cette base), pas celui de créer des bases. Depuis
-- PostgreSQL 16, un rôle CREATEROLE n'administre que les rôles qu'il a créés. La base lui
-- appartient : il y crée et supprime les schémas GeoNature de la fixture à chaque passage.
-- PostGIS est installé ici, une fois, parce que son installation demande un superutilisateur.
--
-- Le compte de l'application ne change pas. Restreindre la connexion du rôle à cette seule base
-- se fait dans pg_hba.conf (voir docs/diffusion/harnais-fixture.md), avant la ligne générique
-- « host all all 127.0.0.1/32 ».

CREATE ROLE sensi_harnais LOGIN CREATEROLE NOCREATEDB NOSUPERUSER PASSWORD :'mdp';
CREATE DATABASE sensi_fixture OWNER sensi_harnais;
REVOKE ALL ON DATABASE sensi_fixture FROM PUBLIC;
ALTER DATABASE sensi_fixture SET jit = off;
\connect sensi_fixture
CREATE EXTENSION postgis;
SELECT current_database(), postgis_lib_version();
