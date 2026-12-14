#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
# SPDX-License-Identifier: AGPL-3.0-only

# Fonctions communes du kit d'import GBIF. Sourcé par `run.sh`, jamais lancé seul.
#
# ⛔ Aucun périmètre, aucun nom de base, aucun type de zone ici : tout vient
# du fichier d'instance passé en premier argument de `run.sh`.

set -euo pipefail

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TRAVAIL="${TRAVAIL:-$KIT/data}"

rouge()  { printf '\033[31m%s\033[0m\n' "$*" >&2; }
vert()   { printf '\033[32m%s\033[0m\n' "$*"; }
titre()  { printf '\n\033[1m══ %s\033[0m\n' "$*"; }
info()   { printf '   %s\n' "$*"; }

mourir() { rouge "⛔ $*"; exit 1; }

# ── Chargement de l'instance ────────────────────────────────────────────────
charger_instance() {
  local fichier="$1"
  [ -f "$fichier" ] || mourir "fichier d'instance introuvable : $fichier"
  # shellcheck disable=SC1090
  set -a; . "$fichier"; set +a

  : "${INSTANCE:?INSTANCE manquant dans le fichier de configuration}"
  : "${DB_NAME:?DB_NAME manquant}"
  : "${DB_SCHEMA:?DB_SCHEMA manquant}"
  : "${PREDICAT:?PREDICAT manquant}"
  : "${SOURCE_CODE:?SOURCE_CODE manquant}"
  : "${SOURCE_NOM:?SOURCE_NOM manquant}"
  : "${VOLUME_ATTENDU:?VOLUME_ATTENDU manquant}"
  : "${PLANCHER_EFFECTIF:?PLANCHER_EFFECTIF manquant}"

  # `PREDICAT=aucun` : instance dont les occurrences ne viennent pas de GBIF (export de
  # synthèse GeoNature, `scripts/import-geonature-export/`), qui n'emprunte au kit que
  # le rattachement et les vues (`vues.sh`). Le dire, plutôt que pointer un faux fichier.
  if [ "$PREDICAT" != "aucun" ]; then
    [ -f "$KIT/$PREDICAT" ] || mourir "prédicat introuvable : $KIT/$PREDICAT"
  fi
  mkdir -p "$TRAVAIL/$INSTANCE"
}

# ── psql ────────────────────────────────────────────────────────────────────
# Connexion par le RÔLE de l'instance, lu dans le fichier d'identifiants `DB_CREDENTIALS`
# (lignes `role=` et `password=`, `chmod 600`), écrit à l'étape 4 de docs/installation.md ;
# sans `DB_CREDENTIALS`, le chemin du guide (`~/.observatoire/<base>_credentials.txt`), puis
# `~/<base>_credentials.txt`, l'ancien emplacement.
#
# ⛔ PAS DE `sudo -u postgres`, et la raison est pratique, pas doctrinale : le
# compte `postgres` ne peut lire ni un dossier personnel, ni écrire les exports `\copy`
# du kit. Un `-f` échoue alors sur « Permission denied » et les preuves de l'import ne
# sortent jamais. Le rôle de l'instance n'a aucun de ces deux problèmes.
#
# ⚠️ Le mot de passe n'est ni affiché, ni passé en ligne de commande (il
# apparaîtrait dans `ps`) : il transite par `PGPASSWORD`, le temps de l'appel.
psql_cible() {
  local mdp=""
  local fichier="${DB_CREDENTIALS:-}"
  if [ -z "$fichier" ]; then
    fichier="${HOME:-}/.observatoire/${DB_NAME}_credentials.txt"
    [ -r "$fichier" ] || fichier="${HOME:-}/${DB_NAME}_credentials.txt"
  fi
  if [ -r "$fichier" ]; then
    mdp="$(sed -n 's/^password=//p' "$fichier")"
    : "${DB_ROLE:=$(sed -n 's/^role=//p' "$fichier")}"
  fi
  PGPASSWORD="${mdp:-${PGPASSWORD:-}}" \
    psql -v ON_ERROR_STOP=1 \
         -h "${DB_HOST:-127.0.0.1}" -p "${DB_PORT:-5432}" \
         -U "${DB_ROLE:-$(id -un)}" -d "$DB_NAME" "$@"
}

# Une valeur scalaire, sans en-tête ni décor.
psql_valeur() { psql_cible -Atc "$1"; }

# Un script SQL, avec la variable `schema` déjà posée.
psql_fichier() { psql_cible -v "schema=$DB_SCHEMA" -v "instance=$INSTANCE" -f "$1"; }

# ── Journal ─────────────────────────────────────────────────────────────────
# Toute étape écrit sa sortie dans data/<instance>/, qui n'est PAS versionné :
# ce sont des centaines de mégaoctets de données, pas des sources.
journal() { echo "$TRAVAIL/$INSTANCE/$1"; }
