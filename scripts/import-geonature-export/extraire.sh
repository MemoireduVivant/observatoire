#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
# SPDX-License-Identifier: AGPL-3.0-only

# Extrait un export de synthèse GeoNature (GeoPackage) en CSV compressé, prêt pour `\copy`.
#
#   ./extraire.sh <fichier.gpkg> <couche> <sortie.csv.gz>
#
# Se joue sur le POSTE : `sqlite3` suffit, aucun GDAL. Un GeoPackage est une base SQLite dont
# la colonne géométrique porte un en-tête GeoPackage (« GP », version, drapeaux, enveloppe)
# suivi du WKB standard. On retire l'en-tête ici, et PostGIS relit le WKB tel quel
# (`ST_GeomFromWKB`). La taille de l'enveloppe se lit dans les bits 1 à 3 de l'octet de
# drapeaux (norme OGC 12-128, §2.1.3) : 0 → 0 octet, 1 → 32, 2 ou 3 → 48, 4 → 64.
#
# ⛔ Les colonnes de personnes (`observateurs`, `determinateur`, `validateur`) ne sont PAS
# extraites : l'observatoire ne les affiche pas, et ce qui ne sert pas ne se copie pas.
#
# ⛔ Un en-tête « étendu » (bit 5) ou une géométrie vide (bit 4) arrête l'extraction : la
# découpe ci-dessous ne les sait pas lire, et une géométrie mal découpée serait muette.
set -euo pipefail

GPKG="${1:?fichier .gpkg attendu}"
COUCHE="${2:?nom de la couche attendu}"
SORTIE="${3:?fichier de sortie .csv.gz attendu}"

[ -f "$GPKG" ] || { echo "⛔ introuvable : $GPKG" >&2; exit 1; }
command -v sqlite3 >/dev/null || { echo "⛔ sqlite3 absent" >&2; exit 1; }

COL_GEOM="$(sqlite3 -readonly "$GPKG" "SELECT column_name FROM gpkg_geometry_columns WHERE table_name = '$COUCHE'")"
[ -n "$COL_GEOM" ] || { echo "⛔ couche sans géométrie déclarée : $COUCHE" >&2; exit 1; }
# Ce nom vient du fichier, pas de l'opérateur, et il est écrit plus bas dans du SQL : un
# identifiant simple, ou l'on s'arrête. Un guillemet y fermerait l'identifiant et ajouterait du
# SQL, que `sqlite3` exécute avec ses fonctions de fichier.
[[ "$COL_GEOM" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || { echo "⛔ nom de colonne géométrique inattendu dans le fichier : arrêt" >&2; exit 1; }

# Drapeaux hors de ce que la découpe sait lire : on s'arrête avant d'écrire. Les octets se
# comparent en hexadécimal : sous SQLite, un blob n'est jamais égal à un texte.
# Octet de drapeaux de 0x00 à 0x09 : enveloppe 0 à 4, ni vide (bit 4) ni étendu (bit 5).
HORS="$(sqlite3 -readonly "$GPKG" "
  SELECT count(*) FROM \"$COUCHE\"
  WHERE \"$COL_GEOM\" IS NULL
     OR hex(substr(\"$COL_GEOM\", 1, 2)) <> '4750'
     OR hex(substr(\"$COL_GEOM\", 4, 1)) NOT IN ('00','01','02','03','04','05','06','07','08','09')")"
[ "$HORS" = "0" ] || { echo "⛔ $HORS géométrie(s) nulle(s), vide(s) ou à en-tête étendu : découpe impossible" >&2; exit 1; }

sqlite3 -readonly -csv -header "$GPKG" "
  SELECT id_synthese, id_perm_sinp, id_source, date_debut, date_fin, cd_nom, cd_ref, nom_cite,
         nombre_min, nombre_max, altitude_min, altitude_max, jdd_uuid, jdd_nom, nom_lieu,
         \"precision\", nature_objet_geo, niveau_sensibilite, statut_observation,
         hex(substr(\"$COL_GEOM\",
                    9 + CASE hex(substr(\"$COL_GEOM\", 4, 1))
                          WHEN '00' THEN 0  WHEN '01' THEN 0  WHEN '02' THEN 32 WHEN '03' THEN 32
                          WHEN '08' THEN 64 WHEN '09' THEN 64 ELSE 48 END)) AS wkb
  FROM \"$COUCHE\"" | gzip -6 > "$SORTIE"

LIGNES_SOURCE="$(sqlite3 -readonly "$GPKG" "SELECT count(*) FROM \"$COUCHE\"")"
echo "source : $LIGNES_SOURCE lignes"
echo "sortie : $SORTIE ($(du -h "$SORTIE" | cut -f1))"
