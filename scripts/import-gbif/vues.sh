#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
# SPDX-License-Identifier: AGPL-3.0-only

# ════════════════════════════════════════════════════════════════════════════
# A4 — Rattachement des zones, puis construction des vues.
#
#   ./vues.sh instances/<nom>.env etat          # lecture seule : dit où on en est
#   ./vues.sh instances/<nom>.env all           # 10 → 60, dans l'ordre
#   ./vues.sh instances/<nom>.env zones         # une étape seule
#
# ⛔ AUCUN PÉRIMÈTRE ICI. Le profil de zones vient de `TYPES_ZONES`, dans le
# fichier d'instance. Une troisième instance se provisionne sans qu'une ligne de ce
# fichier bouge.
#
# ── LES VUES DU PRODUIT NE SONT PAS MODIFIÉES ─────────────────────────────
#
# Ce script JOUE `scripts/create_web_mv*.sql` et `scripts/refresh_all_web_mv.sql`
# tels quels. Il ne les récrit pas, il ne les adapte pas : les toucher affecterait
# les autres tenants. (Une évolution du produit les change pour tous les tenants à la
# fois, comme leur passage à la couche de diffusion ; jamais ce script, pour une instance.)
#
# ── LA COUCHE DE DIFFUSION AVANT LES VUES ──────────────────────────────────
#
# Les vues ne lisent plus gn_synthese : elles lisent la couche de diffusion, que
# l'étape « couche » construit (`scripts/sensibilite/`). ⛔ Une source sans
# déclaration de traitement n'est pas diffusée du tout : des vues construites ainsi
# sortiraient VIDES, sans dire pourquoi. L'étape s'arrête donc avant, en nommant les
# sources à déclarer (docs/gestionnaire/ce-qui-releve-de-vous.md). La date de
# référence du calcul vient de `DATE_REFERENCE` (fichier d'instance), sinon du jour.
#
# ── POURQUOI LES SIX VUES DE TERRITOIRE SONT CRÉÉES, MÊME HORS PROFIL ──────
#
# ⚠️ Découverte d'A4, que le cadrage n'avait pas : `home_global_stats` et
# `territoire_stats_summary` font une `UNION ALL` **EN DUR** sur les six
# `observatoire_*`. Sur une base où l'une manque, ces deux vues ne peuvent pas être
# créées — or elles sont les deux exceptions nommées d'INV-005, celles dont l'absence
# fait tomber l'accueil et `/api/territoires/stats` en **500 bruyant**.
#
# Trois contraintes, deux compatibles au plus : (a) pas de vue hors profil,
# (b) `home_global_stats` créée, (c) scripts du produit inchangés. On garde (b) et (c).
#
# ⇒ LA RESTRICTION DU PROFIL VIT DANS `cor_area_synthese`, ET NULLE PART AILLEURS.
#   Une vue hors profil est créée, et elle sort **VIDE** — non pas parce qu'on l'a
#   vidée, mais parce qu'aucune occurrence n'est rattachée à son type. Sa vacuité
#   n'est donc pas un effet de bord : c'est la PREUVE que le profil a tenu, et
#   l'étape 20 en fait une garde.
#
# ── EN SÉRIE, ET JAMAIS DEUX INSTANCES À LA FOIS ───────────────────────────
#
# `maintenance_work_mem` vaut 2 Go **par session**. Trois refresh concurrents en
# réclament 6, soit près de la moitié de la marge d'engagement du serveur (13,1 Go)
# — et sous `overcommit_memory=2` l'échec est SILENCIEUX : le processus est refusé,
# pas tué avec un message. ⛔ Le verrou ci-dessous est une MÉCANIQUE, pas une
# consigne écrite : une consigne se lit une fois et s'oublie à la deuxième
# instance, à deux heures du matin.
# ════════════════════════════════════════════════════════════════════════════

set -euo pipefail
. "$(cd "$(dirname "$0")" && pwd)/lib.sh"

usage() {
  cat <<'TXT'
Usage : ./vues.sh <fichier-instance> <étape>

  etat      état du rattachement et des vues — LECTURE SEULE
  zones     rattache cor_area_synthese, une passe par type du profil
  ratio     rapport liens/occurrence, et les deux gardes de profil
  couche    joue la couche de diffusion puis la construit ; s'arrête si une
            source n'a pas de déclaration de traitement
  creer     crée les vues du produit, scripts INCHANGÉS, en série
  refresh   rejoue scripts/refresh_all_web_mv.sql, en série
  parite    parité vue ≡ live, contrat cd_ref_sp
  poids     poids réel de la base et du GeoJSON servi
  health    calcule HEALTH_EXPECTED_VMS et vérifie l'inclusion
  all       zones → ratio → couche → creer → parite → poids → health

⛔ `all` s'arrête à la PREMIÈRE étape rouge, et l'ordre n'est pas négociable :
   le rattachement AVANT les vues (une vue construite sur un rattachement
   incomplet est juste et fausse), et `health` APRÈS tout le reste (une VM
   déclarée attendue mais absente fait redémarrer l'application en boucle,
   sur une plateforme qui suit la sonde de santé).
TXT
}

[ $# -ge 2 ] || { usage; exit 1; }
FICHIER="$1"; ETAPE="$2"
charger_instance "$FICHIER"

: "${TYPES_ZONES:?TYPES_ZONES manquant dans $FICHIER (profil de rattachement)}"

# Répertoire des scripts du PRODUIT (`scripts/*.sql`). Par défaut le parent du kit,
# ce qui est vrai quand le dépôt entier est déployé ; surchargeable pour un kit
# déployé seul.
PRODUIT="${PRODUIT_SQL:-$(cd "$KIT/.." && pwd)}"

MESURES="$KIT/preuves"
mkdir -p "$MESURES"

# ── Réglages de session imposés à TOUTE connexion de cet orchestrateur ────────
#
# ⛔ LES SCRIPTS DU PRODUIT NE PEUVENT PAS LES POSER EUX-MÊMES, et c'est la raison
# d'être de ces deux lignes. `scripts/create_web_mv*.sql` est partagé par tous les
# tenants : y écrire `SET statement_timeout = 0` changerait le comportement de
# toutes les autres instances, ce que la règle des scripts inchangés interdit. Le
# réglage appartient donc à la SESSION qui les joue, pas aux fichiers joués.
#
# `PGOPTIONS` est lu par libpq et appliqué à la connexion : aucun script n'est touché,
# et la portée meurt avec le processus.
#
# ⚠️ Mesuré sur le PNR : `create_web_mv_especes_catalogue.sql` est mort sur
# `canceling statement due to statement timeout` (la base impose 1 min) avec
# **9 223 espèces**, là où une instance de 95 espèces le construisait en **12 s**. ⛔ Le défaut est
# donc PROPORTIONNEL AU CONTENU de l'instance : il ne se déclenche pas sur la petite, et
# il tombe à la toute DERNIÈRE vue de la chaîne sur la grande — après six minutes de
# construction, et sans que rien n'indique que le problème est un réglage de session.
#
# `jit=off` pour la même raison, et le même angle mort : le bitcode PostGIS de ce
# serveur est cassé, et le seuil d'activation du JIT ne se franchit qu'au volume.
export PGOPTIONS="${PGOPTIONS:+$PGOPTIONS }-c statement_timeout=0 -c jit=off"

# ── Verrou global — INTER-INSTANCES, pas seulement intra ───────────────────
# ⛔ Le verrou porte sur le SERVEUR, pas sur la base : c'est la mémoire de la
# machine qu'on protège, et elle est partagée par les deux instances.
#
# ⛔ TENU POUR TOUTE LA DURÉE DU PROCESSUS, PAS RÉ-ACQUIS À CHAQUE ÉTAPE. `all`
# appelle cette fonction depuis plusieurs étapes (`zones`, `creer`, `refresh`) : un
# `exec 9>"$VERROU"` À CHAQUE APPEL fermerait le descripteur précédent — ce qui
# RELÂCHE le flock qu'il portait — avant d'en rouvrir un et de le reprendre. Entre
# deux étapes de la MÊME instance s'ouvrirait alors une fenêtre où une seconde
# instance pourrait s'insérer, ce qui viderait le verrou de la garantie mécanique
# que la construction en série lui demande. `VERROU_TENU` fait que le descripteur n'est ouvert
# qu'une fois par processus, et reste tenu jusqu'à la fin de `all`.
VERROU=/tmp/obs-mdv-vues.lock
VERROU_TENU=0
avec_verrou() {
  [ "$VERROU_TENU" = "1" ] && return 0
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$VERROU"
    if ! flock -n 9; then
      mourir "une construction de vues tourne DÉJÀ sur ce serveur (verrou $VERROU).
   ⛔ Deux refresh simultanés réclament 4 Go de maintenance_work_mem d'un coup, et
   sous overcommit_memory=2 l'échec est SILENCIEUX. Attendre la fin de l'autre."
    fi
    VERROU_TENU=1
  else
    rouge "⚠️ flock absent : le verrou inter-instances est INOPÉRANT."
    rouge "   Vérifier À LA MAIN qu'aucune construction ne tourne sur l'autre base."
  fi
}

# Chronomètre une commande et écrit sa durée.
chrono() {
  local libelle="$1"; shift
  local debut fin duree
  debut=$(date +%s)
  "$@"
  fin=$(date +%s); duree=$(( fin - debut ))
  printf '%s\t%s\t%s\n' "$INSTANCE" "$libelle" "$duree" >> "$MESURES/durees-$INSTANCE.tsv"
  info "⏱  $libelle : ${duree}s"
}

# ── Étapes ─────────────────────────────────────────────────────────────────

etape_etat() {
  titre "A4 · état — $INSTANCE (lecture seule)"
  info "profil déclaré : $TYPES_ZONES"
  psql_cible -v "types_zones=$TYPES_ZONES" <<'SQL'
SELECT 'occurrences' AS objet, count(*)::text AS valeur FROM gn_synthese.synthese
UNION ALL SELECT 'liens cor_area', count(*)::text FROM gn_synthese.cor_area_synthese
UNION ALL SELECT 'vues web.*', count(*)::text FROM pg_matviews WHERE schemaname='web'
UNION ALL SELECT 'poids base', pg_size_pretty(pg_database_size(current_database()));

SELECT bat.type_code AS type, count(*) AS liens, count(DISTINCT cas.id_synthese) AS occurrences
  FROM gn_synthese.cor_area_synthese cas
  JOIN ref_geo.l_areas a ON a.id_area = cas.id_area
  JOIN ref_geo.bib_areas_types bat ON bat.id_type = a.id_type
 GROUP BY 1 ORDER BY 2 DESC;

SELECT matviewname AS vue, ispopulated AS peuplee,
       pg_size_pretty(pg_total_relation_size(('web.'||matviewname)::regclass)) AS poids
  FROM pg_matviews WHERE schemaname='web' ORDER BY 1;
SQL
}

# ── 10 · rattachement, une passe par type du profil ────────────────────────
etape_zones() {
  titre "A4-10 · rattachement cor_area_synthese (profil : $TYPES_ZONES)"
  avec_verrou
  local IFS=,
  for type in $TYPES_ZONES; do
    type="$(echo "$type" | tr -d '[:space:]')"
    [ -n "$type" ] || continue
    info "── type $type"
    chrono "zones:$type" psql_cible -v "type_code=$type" -f "$KIT/sql/A4-10-rattachement.sql"
  done
  vert "   Rattachement terminé. L'étape « ratio » dit s'il a tenu."
}

etape_ratio() {
  titre "A4-20 · rapport liens/occurrence et gardes de profil"
  psql_cible -v "types_zones=$TYPES_ZONES" -f "$KIT/sql/A4-20-profil-et-ratio.sql"
}

# ── 25 · la couche de diffusion, AVANT les vues (story backlog-sensibilite-4) ─
etape_couche() {
  titre "A4-25 · couche de diffusion (les vues ne lisent qu'elle)"
  avec_verrou
  local dossier="$PRODUIT/sensibilite"
  local zonage="$PRODUIT/zonage/zonage.sql"
  [ -f "$dossier/couche_diffusion.sql" ] && [ -f "$dossier/adaptateur_web.sql" ] && [ -f "$dossier/construire_couche.sql" ] \
    && [ -f "$zonage" ] \
    || mourir "couche de diffusion introuvable : $dossier/couche_diffusion.sql, adaptateur_web.sql, construire_couche.sql, $zonage"
  # Le cœur, l'adaptateur de la base (ces bases sont GeoNature, story backlog-sensibilite-8), puis
  # le contrat zonage, que la couche lit (story backlog-territoires-1, ordre de jeu D1-2).
  chrono "couche:definition" psql_cible -f "$dossier/couche_diffusion.sql" -f "$dossier/adaptateur_web.sql" -f "$zonage"

  # ⛔ Une source sans déclaration n'est pas diffusée (D-R5) : refuser AVANT de
  # construire, plutôt que de livrer des vues vides qui ne disent pas pourquoi.
  local sans
  sans="$(psql_valeur "SELECT string_agg(DISTINCT s.id_source::text, ', ' ORDER BY s.id_source::text)
                         FROM gn_synthese.synthese s
                        WHERE NOT EXISTS (SELECT 1 FROM sensi.declaration_source d WHERE d.id_source = s.id_source)")"
  [ -z "$sans" ] || mourir "source(s) sans déclaration de traitement : $sans.
   Une source non déclarée n'est pas diffusée : les vues se construiraient VIDES.
   Déclarer chaque source dans sensi.declaration_source (docs/gestionnaire/ce-qui-releve-de-vous.md),
   puis rejouer cette étape."

  chrono "couche:construction" psql_cible -v "date_reference=${DATE_REFERENCE:-$(date +%F)}" \
    -f "$dossier/construire_couche.sql"
}

# ── 30 · création des vues, scripts du produit INCHANGÉS ───────────────────
# ⛔ L'ORDRE EST UNE DÉPENDANCE, PAS UNE PRÉFÉRENCE. Les six vues de territoire
# d'abord (elles ne dépendent que de la synthèse et du rattachement), puis les vues
# qui les AGRÈGENT. Une dérivée construite avant sa source est juste au moment du
# CREATE et fausse une heure plus tard, sans un mot.
VUES_PRODUIT=(
  "create_web_mv.sql                        observatoire_commune"
  "create_web_mv_znieff.sql                 observatoire_znieff"
  "create_web_mv_ens.sql                    observatoire_ens"
  "create_web_mv_protection.sql             observatoire_protection"
  "create_web_mv_epci.sql                   observatoire_epci"
  "create_web_mv_mailles.sql                observatoire_mailles"
  # La VM générique des types nouveaux (story backlog-territoires-4), AVANT les contours et
  # l'accueil, qui la lisent : sans elle, leur création échoue en `42P01`. Vide tant que le
  # profil ne porte aucun type hors des sept historiques.
  "create_web_mv_zonage.sql                 observatoire_zonage"
  "create_web_mv_geom_simplified.sql        geom_simplified"
  "create_web_mv_home_aggregates.sql        home_global_stats+territoire_stats_summary"
  "create_web_mv_home_commune_stats.sql     home_commune_stats"
  # ⛔ Les deux VMs de comptage distinct AVANT taxon_rangs, taxon_especes et le catalogue :
  # ces trois-là se construisent par jointure sur `observatoire_espece_temporel`
  # (lot comptage, D1). Dans l'autre ordre, la création échoue en `42P01`.
  # `observatoire_taxon_temporel` n'existe plus (D9).
  "create_web_mv_espece_temporel.sql        observatoire_espece_temporel"
  "create_web_mv_taxon_temporel_distinct.sql observatoire_taxon_temporel_distinct"
  "create_web_mv_taxon_rangs.sql            observatoire_taxon_rangs"
  "create_web_mv_taxon_especes.sql          observatoire_taxon_especes"
  "create_web_mv_calendrier_densite.sql     observatoire_calendrier_densite"
  "create_web_mv_especes_catalogue.sql      observatoire_especes_catalogue"
)

etape_creer() {
  titre "A4-30 · création des vues (scripts du produit, INCHANGÉS)"
  avec_verrou

  # ⛔ Garde d'entrée : construire les vues sur un rattachement absent donnerait des
  # vues VIDES qui ne disent pas pourquoi. Le coût d'une reconstruction est en
  # minutes ; celui d'un diagnostic « pourquoi le site est-il vide » est en heures.
  local liens
  liens="$(psql_valeur 'SELECT count(*) FROM gn_synthese.cor_area_synthese')"
  [ "$liens" -gt 0 ] || mourir "cor_area_synthese est VIDE — jouer l'étape « zones » d'abord.
   Les vues se construiraient sans erreur, et l'instance servirait des territoires vides."
  # Même garde pour la couche : les vues ne lisent qu'elle (story backlog-sensibilite-4).
  local diffusees
  diffusees="$(psql_valeur "SELECT CASE WHEN to_regclass('diffusion.obs_diffusion') IS NULL THEN -1
                                        ELSE (SELECT count(*) FROM diffusion.obs_diffusion) END")"
  [ "$diffusees" -gt 0 ] || mourir "couche de diffusion absente ou vide : jouer l'étape « couche » d'abord.
   Les vues se construiraient sans erreur, et l'instance servirait des territoires vides."

  for entree in "${VUES_PRODUIT[@]}"; do
    local fichier nom deja
    fichier="$(echo "$entree" | awk '{print $1}')"
    nom="$(echo "$entree" | awk '{print $2}')"
    [ -f "$PRODUIT/$fichier" ] || mourir "script produit introuvable : $PRODUIT/$fichier
   (surchargeable par PRODUIT_SQL=<répertoire des scripts/*.sql>)"

    # ⛔ `creer` EST UN PROVISIONNEMENT, ET IL DOIT ÊTRE REJOUABLE — sans quoi un échec
    # sur la DERNIÈRE vue de la chaîne oblige à tout reprendre, et le reprendre ÉCHOUE.
    # Les scripts du produit font `DROP MATERIALIZED VIEW IF EXISTS` **sans CASCADE**
    # (protection légitime) : rejouer `create_web_mv.sql` quand les sept vues dérivées
    # existent déjà lève `… depends on materialized view web.observatoire_commune`.
    # Mesuré le 2026-09-22 sur le PNR, juste après l'échec du catalogue (découverte 11).
    #
    # ⚠️ On SAUTE donc une vue déjà en place et PEUPLÉE. Corollaire assumé : `creer` ne
    # reconstruit JAMAIS une vue existante — c'est un provisionnement, pas un refresh.
    # Pour reconstruire après un changement de définition, `DROP … CASCADE` à la main
    # puis rejouer (en production : une bascule atomique, vue `_new` puis renommage, jamais DROP+CREATE).
    #
    # ⛔ TOUTES LES VUES DU `nom` SONT TESTÉES, PAS SEULEMENT LA PREMIÈRE. Un `nom` en
    # `a+b` (`home_global_stats+territoire_stats_summary`) est produit par UN SEUL
    # script : s'il échoue après avoir créé `a` mais avant `b` (timeout, erreur), un
    # `%%+*` qui ne teste que `a` sauterait tout le script au rejeu et laisserait `b`
    # absente pour toujours, sans qu'aucune garde ne le voie — exactement le mode de
    # panne que ce script attrape par ailleurs.
    local toutes_peuplees=1
    local sous_nom
    IFS='+' read -ra _noms <<< "$nom"
    for sous_nom in "${_noms[@]}"; do
      deja="$(psql_valeur "SELECT count(*) FROM pg_matviews
                            WHERE schemaname = '$DB_SCHEMA' AND matviewname = '$sous_nom'
                              AND ispopulated")"
      if [ "$deja" != "1" ]; then
        toutes_peuplees=0
        break
      fi
    done
    if [ "$toutes_peuplees" = "1" ]; then
      info "── $nom — déjà en place et peuplée(s), SAUTÉE (creer = provisionnement)"
      continue
    fi

    # ⛔ Les trois scripts à ASSERTION DE BUILD (lot comptage, D11) tournent en UNE transaction
    # (`-1`) : sous un `psql` nu, le `DROP` et le `CREATE` sont déjà validés quand l'assertion
    # lève, la vue fautive reste PEUPLÉE, et le rejeu ci-dessus la SAUTERAIT (revue adverse,
    # 2026-09-29). Pas pour les autres : rien ne garantit qu'ils tolèrent une transaction.
    local une_tx=()
    case "$fichier" in
      create_web_mv_taxon_rangs.sql|create_web_mv_taxon_especes.sql|create_web_mv_especes_catalogue.sql) une_tx=(-1) ;;
    esac
    info "── $nom"
    chrono "creer:$nom" psql_cible ${une_tx[@]+"${une_tx[@]}"} -f "$PRODUIT/$fichier"
  done

  vert "   Vues créées. ⚠️ Celles des types HORS PROFIL sont VIDES, et c'est la preuve"
  vert "   que le rattachement a tenu — pas un oubli (cf. étape « ratio »)."
}

etape_refresh() {
  titre "A4-30bis · refresh_all_web_mv.sql (en série, script du produit)"
  avec_verrou
  [ -f "$PRODUIT/refresh_all_web_mv.sql" ] \
    || mourir "introuvable : $PRODUIT/refresh_all_web_mv.sql"
  chrono "refresh:all" psql_cible -f "$PRODUIT/refresh_all_web_mv.sql"
}

# ── Compilation à sec des blocs PL/pgSQL ──────────────────────────────────
# ⛔ POURQUOI CETTE ÉTAPE EXISTE. Une erreur de FORMAT dans un `RAISE` est une erreur
# de **COMPILATION** : elle fait tomber le bloc entier avant qu'une seule de ses
# gardes ait pu s'exécuter, quel que soit l'état de la base. Mesuré le 2026-09-22 :
# un `%%` (pourcent littéral, qui ne consomme aucun paramètre) suivi de deux arguments
# tuait toute l'étape 20 en `too many parameters specified for RAISE` — et l'aurait
# tuée APRÈS le rattachement, c'est-à-dire après des dizaines de minutes de calcul.
#
# ⚠️ Un bloc dont la seule erreur est « relation does not exist » a COMPILÉ : c'est
# une erreur d'exécution, attendue tant que les vues n'existent pas. La distinction
# est tout l'intérêt du contrôle — sans elle il serait rouge en permanence et donc
# ignoré.
etape_lint() {
  titre "A4 · lint — compilation à sec des blocs PL/pgSQL (n'écrit RIEN)"
  local souci=0
  for fichier in "$KIT"/sql/A4-*.sql; do
    local blocs
    blocs="$(awk '/^DO \$ctl\$/{f=1} f{print} /^\$ctl\$;/{if(f){print "---BLOC---"; f=0}}' "$fichier")"
    [ -n "$blocs" ] || continue
    local n=0
    while IFS= read -r -d '' bloc; do
      n=$((n + 1))
      local sortie
      if sortie="$(printf 'BEGIN; %s ROLLBACK;' "$bloc" | psql_cible -qAt -v ON_ERROR_STOP=1 -f - 2>&1)"; then
        info "$(basename "$fichier") bloc $n — compile"
      elif printf '%s' "$sortie" | grep -q 'does not exist'; then
        info "$(basename "$fichier") bloc $n — compile (objet absent à l'exécution)"
      else
        rouge "⛔ $(basename "$fichier") bloc $n — $(printf '%s' "$sortie" | head -2 | tr '\n' ' ')"
        souci=1
      fi
    done < <(printf '%s\n' "$blocs" | awk 'BEGIN{RS="---BLOC---\n"; ORS="\0"} NF{print}')
  done
  [ "$souci" -eq 0 ] || mourir "un bloc ne compile pas — il tomberait APRÈS le calcul, pas avant."
  vert "   Tous les blocs compilent."
}

etape_parite() { titre "A4-40 · parité vue ≡ live"; psql_cible -f "$KIT/sql/A4-40-parite.sql"; }
etape_poids()  { titre "A4-50 · poids réel"; psql_cible -f "$KIT/sql/A4-50-poids.sql"; }

etape_health() {
  titre "A4-60 · calcul de HEALTH_EXPECTED_VMS, APRÈS coup"
  psql_cible -v "types_zones=$TYPES_ZONES" -f "$KIT/sql/A4-60-health.sql"
}

case "$ETAPE" in
  etat|zones|ratio|couche|creer|refresh|parite|poids|health) "etape_$ETAPE" ;;
  all)
    for e in zones ratio couche creer parite poids health; do "etape_$e"; done
    vert ""
    vert "✔ A4 terminé pour $INSTANCE."
    info "Durées : $MESURES/durees-$INSTANCE.tsv."
    info "Reste : poser HEALTH_EXPECTED_VMS dans l'environnement, puis /api/health."
    ;;
  *) usage; exit 1 ;;
esac
