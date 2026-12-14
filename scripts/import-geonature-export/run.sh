#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
# SPDX-License-Identifier: AGPL-3.0-only

# Import d'un export de synthèse GeoNature (GeoPackage) dans une base d'instance.
#
#   ./run.sh <fichier-instance> charger <export.csv.gz>   # table de travail (COPY, en flux)
#   ./run.sh <fichier-instance> preparer                  # typage, taxon, sensibilité, écarts motivés
#   ./run.sh <fichier-instance> importer                  # insertion dans gn_synthese.synthese
#   ./run.sh <fichier-instance> g2                        # G2 du kit GBIF, BLOQUANTE avant tout REFRESH
#
# Le CSV se produit sur le poste par `extraire.sh`. Le fichier d'instance est celui du kit
# GBIF (`scripts/import-gbif/instances/<slug>.env`, `PREDICAT=aucun`), dont `vues.sh`
# construit ensuite le rattachement et les vues.
#
# ⛔ Comme au guide d'installation (étape 9) : lancer sous `nohup`, jamais par un tube SSH.
set -euo pipefail

ICI="$(cd "$(dirname "$0")" && pwd)"
# Le kit GBIF fournit la connexion (`psql_cible`, rôle de l'instance) et G2.
KIT_GBIF="${KIT_GBIF:-$ICI/../import-gbif}"
. "$KIT_GBIF/lib.sh"

[ $# -ge 2 ] || { sed -n '2,8p' "$0"; exit 1; }
FICHIER="$1"; ETAPE="$2"
charger_instance "$FICHIER"
: "${SOURCE_URL:?SOURCE_URL manquant dans $FICHIER}"
BBOX="${BBOX:--180,-90,180,90}"

case "$ETAPE" in
  charger)
    CSV="${3:?chemin du CSV produit par extraire.sh}"
    titre "10 · table de travail"
    psql_cible -q -f "$ICI/sql/10-staging.sql"
    gzip -dc "$CSV" | psql_cible -c "\\copy public.gnexp_brut FROM STDIN WITH (FORMAT csv, HEADER true)"
    info "$(psql_valeur 'SELECT count(*) FROM public.gnexp_brut') lignes chargées, $VOLUME_ATTENDU attendues"
    ;;
  preparer)
    titre "20 · préparation"
    psql_cible -v "lignes_attendues=$VOLUME_ATTENDU" -v "source_url=$SOURCE_URL" -v "bbox=$BBOX" -f "$ICI/sql/20-preparer.sql"
    ;;
  importer)
    titre "40 · insertion dans gn_synthese.synthese"
    psql_cible -v "source_code=$SOURCE_CODE" -v "source_nom=$SOURCE_NOM" -v "source_url=$SOURCE_URL" \
               -f "$ICI/sql/40-import.sql"
    ;;
  g2)
    titre "50 · G2 (BLOQUANTE, avant tout REFRESH)"
    psql_fichier "$KIT_GBIF/sql/50-g2-nomenclatures.sql"
    vert "   G2 verte."
    ;;
  *) mourir "étape inconnue : $ETAPE" ;;
esac
