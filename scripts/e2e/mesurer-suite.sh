#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
# SPDX-License-Identifier: AGPL-3.0-only

# Mesure d'UNE cible de la suite E2E dans les conditions de la CI, sans base
# (story backlog-publication-3b-playwright-e2e, D2, D6, AC-2, AC-11).
#
# Pourquoi un outil enregistré : les stories 3b (Playwright), 5 (MapLibre 6) et 6 (Next 16)
# rejouent la même mesure avant et après leur montée. Réécrite à la main, elle changerait de
# conditions d'une fois sur l'autre, et la comparaison test par test perdrait son sens.
#
# Usage :
#   OBS_E2E_BYPASS_SECRET=<secret jetable> scripts/e2e/mesurer-suite.sh <cible> <dossier-de-sortie> [--list]
#
#   cibles : chromium, mobile, releves, garde-mode, beta-on, bas, preview, halo
#   écrit  : <sortie>/<cible>.json (rapport JSON), <cible>.log (journal), <cible>-resultats/ (--output)
#            avec --list : <cible>.liste.json et <cible>.liste.log, sans serveur
#   Pendant le passage, rapport et journal s'appellent <cible>.en-cours.json et .en-cours.log : ils ne
#   prennent leur nom définitif qu'au verdict. Un .en-cours resté veut dire que l'outil a été tué
#   avant de juger (kill -9) : ne jamais le comparer, il peut porter le secret.
#   sort   : avec le code de Playwright (0 ou 1) quand le passage est valide : <cible>.json ;
#            2 = REFUS avant tout lancement (rien n'est écrit dans la sortie) ;
#            3 = passage INVALIDE (serveur d'un autre dossier, code modifié pendant le passage, port
#                tenu par un processus étranger, processus Next de ce dépôt resté, veille du Mac,
#                batterie ou économie d'énergie, contrôle impossible, rapport absent ou illisible,
#                code de Playwright inattendu) : il ne compte pas, quel que soit son résultat ;
#                fichiers <cible>.invalide.json (s'il a été écrit) et <cible>.invalide.log ;
#            4 = AUCUN SERVEUR n'a écouté : le serveur de ce dépôt ne démarre pas (régression
#                possible, à lire dans le journal) ; <cible>.sans-serveur.json et .log. Une
#                configuration qui ne se charge pas ne laisse aucun rapport : elle sort en 3 ;
#            130 = INTERROMPU (Ctrl-C ou Ctrl-\, kill du script, fermeture du terminal, ou
#                Playwright interrompu) : <cible>.interrompu.json (s'il a été écrit) et
#                .interrompu.log ; rien n'est écrit si l'interruption tombe pendant la préparation,
#                avant le journal.
#            Seul un <cible>.json au nom normal est une mesure valide ; le rapport porte aussi son
#            verdict et sa sélection (champ `mesure`), que le comparateur relit.
#   Puis : npx tsx scripts/e2e/comparerRapports.ts <avant>/<cible>.json <apres>/<cible>.json
#
# Interrompre : Ctrl-C (ou Ctrl-\) dans le terminal, ou `kill <pid du script>`, pid affiché au
# lancement et écrit au journal (TERM, relayé à Playwright, qui s'arrête proprement et écrit son
# rapport) ; un `pkill -f mesurer-suite` revient au même. L'outil fait alors son ménage : port,
# verrou, secret. Fermer le terminal arrête Playwright sans rapport (signal reçu par tout le
# groupe) : le ménage a lieu de même, le serveur resté sur le port compris (30 s d'attente au
# plus). Une fois Playwright fini et le port libre, les dernières secondes (secret, verdict,
# nommage) ignorent les signaux : le passage est joué, il est rangé jusqu'au bout.
#
# Ce qu'il REFUSE (code 2, message qui nomme la cause) : une cible inconnue ; une configuration
# absente ; un Node dont la majeure n'est pas celle de `.nvmrc` ; un `node_modules` qui ne
# correspond pas au verrou (`npm ls`, puis chaque paquet du verrou relu dans `node_modules`) ; un
# secret absent ou de forme libre ; un autre passage en cours sur cette machine (verrou) ; un port
# pris, le 3000, ou hors de 1024 à 65535 ; un serveur de CE dépôt qui écoute déjà, ou un processus
# Next de ce dépôt (un `next build`, un `next dev`) : il partagerait `.next` ; une sortie dans le
# dépôt, avec `..`, non inscriptible, ou qui contient déjà les fichiers de cette cible ;
# MESURE_CONFIG hors des cibles de la suite principale ; MESURE_GREP hors d'un rejeu ou d'un
# `--list` ; une charge au-dessus de MESURE_CHARGE_MAX (30) ; un Mac sur batterie ou en économie
# d'énergie ; un rejeu dont le motif ne retient aucun test, ou plusieurs par projet ; une ligne de
# `e2e.yml` qu'un shell lirait autrement que ce script.
#
# Conditions posées à chaque passage, et pourquoi :
#  - DB_HOST=127.0.0.1 DB_PORT=9 : base injoignable, comme la CI (qui n'en fournit aucune). Sans
#    elles, le serveur lirait `.env.local` et la vraie base, dont la barrière renvoie vers /acces.
#    ⚠️ Next remplit depuis `.env*` toute variable absente : ce que `env -u` retire, `.env.local`
#    peut le reposer. Le journal consigne donc les fichiers `.env*` que `next dev` charge (noms des
#    variables et empreinte, jamais les valeurs), et leur empreinte fait partie de l'état du code.
#  - AUTH_SECRET : la valeur factice et publique de `e2e.yml`.
#  - OBS_E2E_BYPASS_SECRET : exigé à l'entrée, transmis aux seules cibles dont le job de la CI le
#    reçoit (chromium, mobile ; releves, qui tourne dans le projet mobile). Retiré ailleurs. Retiré
#    aussi du rapport JSON, qui recopie `config.webServer.env`, et du journal.
#  - CI retiré : `CI=true` arrêterait la suite au 10e échec (`maxFailures`) et l'inventaire des
#    échecs serait incomplet. Les relances de la CI sont reprises par `--retries=2` (sauf halo et
#    releves, deux instruments qui gardent 0 pour ne pas masquer un écart, et les rejeux).
#  - Les URL de serveur externe (PLAYWRIGHT_BASE_URL, BAS_BASE_URL, PREVIEW_BASE_URL,
#    HALO_BASE_URL), les réglages de serveur hérités du shell, PWDEBUG et DEBUG sont retirés : un
#    serveur trouvé sur le port serait réutilisé tel quel (`reuseExistingServer` vaut true hors CI).
#    Le processus qui écoute pendant le passage doit avoir ce dépôt pour dossier courant.
#  - Le dossier de construction de la cible est supprimé avant (compilation à froid, comme la CI,
#    qui ne cache pas `.next`). Seuls quatre noms écrits ici, jamais un chemin calculé.
#  - chromium : le `--grep-invert` de la CI est LU dans `e2e.yml` au lancement, jamais recopié.
#  - Machine : `caffeinate` retient la veille par inactivité ; la veille du capot fermé, elle, se
#    lit après coup dans `pmset -g log` ; l'alimentation et le mode économie d'énergie sont relevés
#    toutes les 20 s.
#  - Une mesure à la fois sur la machine (verrou dans /tmp, tous dépôts et worktrees confondus) :
#    deux mesures se disputeraient le processeur et fausseraient les délais. Les autres commandes
#    lourdes (`npm run test`, `lint`) restent à la discipline de qui mesure.
#  - Le journal porte Node, Playwright, les navigateurs (ceux du `playwright-core` que la suite
#    charge), `next`, `react`, `maplibre-gl`, le commit et l'état du code. L'état du code (HEAD,
#    diff suivi, noms ET contenus des fichiers non suivis, `.env*`, `node_modules`) doit être le
#    même avant et après, et aucun processus Next de ce dépôt ne doit rester après le passage.
#
# Variables : E2E_PORT (chromium, mobile, releves ; 3600), GARDE_MODE_PORT (3100), BETA_ON_PORT
# (3200), HALO_PORT (3300), BAS_PORT (3400), PREVIEW_PORT (3500) ; MESURE_CONFIG (configuration à
# la racine qui remplace `playwright.config.ts` pour chromium, mobile et releves, hors du motif
# `playwright.<nom>.config.ts`) ; MESURE_CHARGE_MAX.
#
# Rejeu d'un test dont le statut a changé (AC-6 de la story 3b) : MESURE_GREP (motif ajouté par
# `--grep`, sur le chemin des titres du test joint par des espaces) ET MESURE_REPETITIONS=N
# (`--repeat-each=N --retries=0` : chaque répétition compte, aucune relance ne masque un échec).
# L'outil vérifie lui-même que le motif ne retient qu'un test par projet. MESURE_GREP seul ne sert
# qu'avec `--list`, pour voir ce que le motif retient. Une sortie par rejeu.
#
# ⛔ Jamais `kill $(lsof -ti:<port>)` : sur une machine partagée, le port peut être celui d'une
#    autre session. Ce script n'arrête qu'un processus dont le dossier courant est ce dépôt.
# Prévu pour macOS (`pmset`, `caffeinate`, `lsof`) ; compatible avec son bash 3.2. Ailleurs, la
# veille, l'alimentation et l'économie d'énergie ne sont pas contrôlées, et le journal le dit.

set -u

refuser() {
  echo "mesurer-suite.sh : REFUS : $*" >&2
  exit 2
}

minuscules() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }

if [ $# -lt 2 ] || [ $# -gt 3 ]; then
  echo "Usage : OBS_E2E_BYPASS_SECRET=<secret> scripts/e2e/mesurer-suite.sh <cible> <dossier-de-sortie> [--list]" >&2
  exit 2
fi
cible=$1
sortie_brute=$2
mode=${3:-}
case "$mode" in
  '' | --list) ;;
  *) refuser "troisième argument « $mode » inconnu (seul --list est admis)" ;;
esac
command -v lsof >/dev/null 2>&1 || refuser "lsof introuvable : ni le port ni le serveur ne pourraient être vérifiés"

# Chemin absolu et physique de la sortie (liens symboliques résolus sur la partie qui existe),
# calculé AVANT tout changement de dossier et sans rien créer. Un `..` est refusé : sur la partie
# qui n'existe pas encore, il ne serait pas résolu, et contournerait le refus « dans le dépôt ».
case "/$sortie_brute/" in
  */../*) refuser "dossier de sortie « $sortie_brute » : « .. » refusé, donner un chemin direct" ;;
esac
physique() {
  local chemin=$1 reste=''
  while [ ! -d "$chemin" ]; do
    reste="/$(basename "$chemin")$reste"
    chemin=$(dirname "$chemin")
  done
  printf '%s%s' "$(cd "$chemin" && pwd -P)" "$reste"
}
case "$sortie_brute" in
  /*) sortie=$(physique "$sortie_brute") ;;
  *) sortie=$(physique "$PWD/$sortie_brute") ;;
esac

cd "$(dirname "$0")/../.." || refuser "racine du dépôt introuvable"
# La casse réelle du dossier : `pwd -P` garde celle qu'on a tapée (APFS ne distingue pas les
# majuscules), `lsof` rend celle du disque, qui est aussi celle qu'il rendra pour le serveur.
racine=$(lsof -a -p $$ -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
[ -n "$racine" ] || racine=$(pwd -P)
dossier_de() { lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p'; }
est_du_depot() { [ "$(minuscules "$(dossier_de "$1")")" = "$(minuscules "$racine")" ]; }

# ── Cible ─────────────────────────────────────────────────────────────────────
principale=non   # suite principale : playwright.config.ts (ou MESURE_CONFIG)
secret_transmis=non
retries=2
selection=()
case "$cible" in
  chromium)
    principale=oui; secret_transmis=oui; var_port=E2E_PORT; port_defaut=3600; dist=.next
    ligne=$(grep -E -- '--project=chromium .*--grep-invert "' .github/workflows/e2e.yml)
    nb=$(printf '%s' "$ligne" | grep -c '^')
    [ "$nb" = 1 ] || refuser "e2e.yml porte $nb lignes de lancement « --project=chromium … --grep-invert » (une attendue) : le filtre de la CI n'est pas lisible sans ambiguïté"
    # Un guillemet échappé couperait l'extraction ci-dessous sur une barre oblique inverse : refusé
    # sur la ligne brute, avant toute extraction.
    # shellcheck disable=SC1003 # barre oblique inverse voulue : on cherche « \" » tel quel
    case "$ligne" in
      *'\"'*) refuser "e2e.yml : guillemet échappé (\\\") dans la ligne de lancement : le motif --grep-invert ne se lit pas sans ambiguïté ; à relire à la main" ;;
    esac
    motif=$(printf '%s\n' "$ligne" | sed -E 's/.*--grep-invert "([^"]*)".*/\1/')
    { [ -n "$motif" ] && [ "$motif" != "$ligne" ]; } || refuser "e2e.yml : motif --grep-invert illisible"
    # Entre guillemets doubles, le shell de la CI interprète `$`, l'accent grave et `\\` : ce
    # script, qui lit le texte brut, lirait alors un autre motif que la CI.
    # shellcheck disable=SC1003 # barres obliques inverses voulues : on cherche « \\ » tel quel
    case "$motif" in
      *'$'* | *'`'* | *'\\'*) refuser "e2e.yml : motif --grep-invert avec \$, accent grave ou \\\\ : le shell de la CI le lirait autrement ; à relire à la main" ;;
    esac
    selection=(--project=chromium --grep-invert "$motif")
    ;;
  mobile)
    principale=oui; secret_transmis=oui; var_port=E2E_PORT; port_defaut=3600; dist=.next
    selection=(--project=mobile)
    ;;
  releves)
    principale=oui; secret_transmis=oui; var_port=E2E_PORT; port_defaut=3600; dist=.next; retries=0
    selection=(--project=mobile e2e/mobile/releves-smartphone-0.spec.ts)
    ;;
  garde-mode)
    config=playwright.garde-mode.config.ts; var_port=GARDE_MODE_PORT; port_defaut=3100; dist=.next ;;
  beta-on)
    config=playwright.beta-on.config.ts; var_port=BETA_ON_PORT; port_defaut=3200; dist=.next ;;
  bas)
    config=playwright.bas.config.ts; var_port=BAS_PORT; port_defaut=3400; dist=.next-bas ;;
  preview)
    config=playwright.preview.config.ts; var_port=PREVIEW_PORT; port_defaut=3500; dist=.next-preview ;;
  halo)
    config=playwright.halo.config.ts; var_port=HALO_PORT; port_defaut=3300; dist=.next-halo; retries=0 ;;
  *)
    refuser "cible « $cible » inconnue (chromium, mobile, releves, garde-mode, beta-on, bas, preview, halo)" ;;
esac

if [ "$principale" = oui ]; then
  config=${MESURE_CONFIG:-playwright.config.ts}
  case "$config" in
    */*) refuser "MESURE_CONFIG « $config » : un nom de fichier à la racine du dépôt est attendu" ;;
  esac
  if [ -n "${MESURE_CONFIG:-}" ]; then
    case "$config" in
      playwright.*.config.ts) refuser "MESURE_CONFIG « $config » suit le motif playwright.<nom>.config.ts : la garde des projets lui réclamerait un job (rideau R8)" ;;
    esac
  fi
elif [ -n "${MESURE_CONFIG:-}" ]; then
  refuser "MESURE_CONFIG ne vaut que pour chromium, mobile et releves (cible : $cible)"
fi
[ -f "$config" ] || refuser "configuration « $config » introuvable à la racine du dépôt"

# ── Rejeu ─────────────────────────────────────────────────────────────────────
repetitions=${MESURE_REPETITIONS:-}
if [ -n "$repetitions" ]; then
  case "$repetitions" in
    *[!0-9]* | 0*) refuser "MESURE_REPETITIONS « $repetitions » : un entier d'au moins 1 est attendu" ;;
  esac
  [ -n "${MESURE_GREP:-}" ] || refuser "MESURE_REPETITIONS sans MESURE_GREP : un rejeu vise un test, jamais une cible entière"
  [ "$mode" != --list ] || refuser "MESURE_REPETITIONS avec --list : vérifier la sélection par MESURE_GREP seul"
  retries=0
elif [ -n "${MESURE_GREP:-}" ] && [ "$mode" != --list ]; then
  # Resté exporté après un rejeu, il donnerait un passage partiel, non vérifié, à relances 2, sous
  # le nom d'une mesure complète.
  refuser "MESURE_GREP sans MESURE_REPETITIONS : un rejeu se lance avec les deux, et MESURE_GREP seul ne sert qu'avec --list. Pour une mesure complète, retirer MESURE_GREP de l'environnement."
fi

# ── Ménage, verrou ────────────────────────────────────────────────────────────
# Tout ce qui suit peut écrire (le verrou d'abord, avant tout contrôle qui charge la machine) : le
# piège de sortie rend le verrou, retire les fichiers temporaires, et si le passage a commencé,
# arrête Playwright et les aides, libère le port, retire le secret et renomme les fichiers en
# .interrompu.

verrou=''
reprise=''
essai_liste=''
etape=preparation
enfant=''
alim=''
alim_pid=''
verif=''
veilleur=''
interrompu=non
relaye=non
signal_pendant_wait=non
invalide=''
base=''
rapport=''
journal=''
port=''

# Descendants d'un processus, profondeur d'abord (`pgrep -P`).
# shellcheck disable=SC2329 # appelée par relayer_int, elle-même appelée par les pièges
descendants() {
  local p
  for p in $(pgrep -P "$1" 2>/dev/null); do
    echo "$p"
    descendants "$p"
  done
}

# SIGINT aux seuls processus du passage : Playwright s'arrête alors proprement et écrit son
# rapport, comme sous un Ctrl-C. Jamais au groupe entier, qui peut contenir le shell appelant.
# shellcheck disable=SC2329 # appelée par les pièges (sur_signal, fin_anormale)
relayer_int() {
  local p
  [ -n "$enfant" ] || return 0
  for p in $(descendants "$enfant"); do kill -INT "$p" 2>/dev/null; done
}

# Un Ctrl-C atteint déjà tout le groupe du terminal, Playwright compris : rien à relayer (un second
# SIGINT le ferait sortir sans rapport). Les autres (TERM, HUP, QUIT) visent souvent le seul
# script : relayés (sans effet sur un Playwright qui les a déjà reçus du terminal).
# shellcheck disable=SC2329 # appelée par les pièges INT, TERM, HUP et QUIT
sur_signal() {
  interrompu=oui
  signal_pendant_wait=oui
  if [ "$1" != INT ] && [ "$relaye" = non ]; then
    relaye=oui
    relayer_int
  fi
}

# shellcheck disable=SC2329 # appelée par le piège EXIT
liberer() {
  if [ -n "$verrou" ] && [ "$(readlink "$verrou" 2>/dev/null)" = "$$" ]; then rm -f "$verrou"; fi
  verrou=''
  # Le second verrou d'une reprise coupée par un signal : sinon, le prochain verrou périmé ne se
  # reprendrait plus de lui-même.
  if [ -n "$reprise" ]; then rmdir "$reprise" 2>/dev/null; fi
  reprise=''
}

# Pause des aides en arrière-plan : leur piège TERM arrête aussi le `sleep` en cours, qui sinon
# survivrait à son aide jusqu'à 20 s, orphelin.
pause_pid=''
pause_aide() {
  sleep "$1" &
  pause_pid=$!
  wait "$pause_pid"
  pause_pid=''
}
# shellcheck disable=SC2329 # appelée par le piège TERM des aides
fin_aide() {
  [ -n "$pause_pid" ] && kill "$pause_pid" 2>/dev/null
  exit 0
}

# Le relevé d'alimentation et le veilleur sont arrêtés une seule fois, puis oubliés, et seulement
# si leur numéro désigne encore une aide de cet outil : une aide déjà morte (un HUP du terminal, un
# `pkill`) peut avoir laissé son numéro à un autre programme.
arreter_aides() {
  [ -n "$alim" ] && rm -f "$alim.actif"
  if [ -n "$alim_pid" ]; then
    vivant_mesure "$alim_pid" && kill "$alim_pid" 2>/dev/null
    wait "$alim_pid" 2>/dev/null
    alim_pid=''
  fi
  if [ -n "$veilleur" ]; then
    if [ ! -e "$verif.fini" ] && vivant_mesure "$veilleur"; then kill "$veilleur" 2>/dev/null; fi
    wait "$veilleur" 2>/dev/null
    veilleur=''
  fi
}

# Port libéré ? On attend 30 s, puis on n'arrête que ce qui appartient à ce dépôt, revérifié avant
# le `kill -9`.
liberer_port() {
  local i=0 p d
  [ -n "$port" ] || return 0
  while [ $i -lt 15 ] && lsof -nP -tiTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; do
    sleep 2
    i=$((i + 1))
  done
  for p in $(lsof -nP -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null | sort -u); do
    d=$(dossier_de "$p")
    if [ "$(minuscules "$d")" = "$(minuscules "$racine")" ]; then
      echo "processus resté sur le port $port : pid $p, dossier du dépôt, arrêté" >> "$journal"
      kill "$p" 2>/dev/null
      sleep 3
      if lsof -nP -a -p "$p" -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1 && est_du_depot "$p"; then
        kill -9 "$p" 2>/dev/null
      fi
    else
      invalide="$invalide port $port encore tenu par le pid $p (dossier « $d »), laissé tel quel ;"
    fi
  done
}

# Processus Next dont le dossier courant est ce dépôt (un `next build`, un `next dev`, son
# `next-server`) : ils partagent le dossier de construction. Les crochets empêchent l'expression
# de se reconnaître elle-même dans la ligne de commande d'awk.
processus_next() {
  ps -axo pid=,command= 2>/dev/null \
    | awk '/[n]ext-server|\/[n]ext\/dist\/|\/\.bin\/[n]ext( |$)|(^| )[n]ext (build|dev|start)( |$)/ { print $1 }' \
    | while read -r p; do
        [ "$p" = "$$" ] && continue
        est_du_depot "$p" && printf '%s ' "$p"
      done
}

# Retire le secret d'un fichier (rapport ou journal). `sed` et non Node : appelé pendant le ménage,
# où les signaux sont ignorés, il garde cette ignorance, quand Node remet les siens par défaut au
# démarrage et mourrait d'un Ctrl-C. Écrit à côté, puis renommé : un fichier n'est jamais tronqué.
# Le secret n'a que des lettres, des chiffres, « _ » et « - » (forme imposée) : rien à échapper.
retirer_secret() {
  local f=$1
  [ -f "$f" ] || return 0
  LC_ALL=C grep -q -- "$OBS_E2E_BYPASS_SECRET" "$f"
  case $? in
    0) ;;
    1) return 0 ;;
    *) return 1 ;;
  esac
  LC_ALL=C sed "s/$OBS_E2E_BYPASS_SECRET/<secret retiré par mesurer-suite.sh>/g" "$f" > "$f.sans-secret" \
    && mv -f "$f.sans-secret" "$f" \
    && ! LC_ALL=C grep -q -- "$OBS_E2E_BYPASS_SECRET" "$f"
}

# Jamais le secret laissé : retiré, ou le fichier supprimé (et la raison écrite au verdict).
purger_secret() {
  retirer_secret "$1" && return 0
  rm -f "$1" "$1.sans-secret"
  invalide="$invalide secret impossible à retirer de $(basename "$1") : fichier supprimé ;"
  return 1
}

# Node remet ses signaux par défaut au démarrage : pendant le ménage final, il mourrait d'un Ctrl-C,
# et un Ctrl-C maintenu se répète plus vite que Node ne démarre (essai : 17 ménages sur 20 manqués
# sous un Ctrl-C toutes les 20 ms, malgré des relances). Les deux appels du ménage qui le lancent
# le mettent donc dans son propre groupe de processus (`set -m` dans un sous-shell), que les
# signaux du clavier et du terminal n'atteignent pas ; il n'écrit que par renommage.
node_menage() { ( set -m; node "$@" </dev/null & wait "$!" ); }
rapport_lisible() { FICHIER="$1" node_menage -e 'JSON.parse(require("fs").readFileSync(process.env.FICHIER, "utf8"))' 2>/dev/null; }

# Rapport et journal prennent leur nom définitif : <base>.json, ou <base>.<suffixe>.json.
nommer() {
  local suffixe=$1
  [ -f "$rapport" ] && mv -f "$rapport" "$base${suffixe:+.$suffixe}.json"
  [ -f "$journal" ] && mv -f "$journal" "$base${suffixe:+.$suffixe}.log"
}

# shellcheck disable=SC2329 # appelée par le piège EXIT
fin_anormale() {
  # Plus aucun signal ne coupe le ménage (un second Ctrl-C laisserait le secret et le verrou).
  trap '' INT TERM HUP QUIT
  # Listage de contrôle d'un rejeu coupé : il recopie la configuration, secret compris.
  if [ -n "$essai_liste" ]; then rm -f "$essai_liste" "$essai_liste.err"; fi
  essai_liste=''
  if [ "$etape" = mesure ]; then
    if [ -n "$enfant" ] && kill -0 "$enfant" 2>/dev/null; then
      relayer_int
      local i=0
      while [ "$i" -lt 15 ] && kill -0 "$enfant" 2>/dev/null; do sleep 2; i=$((i + 1)); done
    fi
    arreter_aides
    [ -n "$alim" ] && rm -f "$alim" "$alim.actif"
    [ -n "$verif" ] && rm -f "$verif" "$verif.fini"
    liberer_port
    purger_secret "$rapport"
    purger_secret "$journal"
    echo "PASSAGE INTERROMPU ($(date '+%F %T %z')) : sortie du script avant son verdict${invalide:+ (et :$invalide)}" >> "$journal"
    nommer interrompu
  fi
  liberer
}
trap fin_anormale EXIT
# QUIT (Ctrl-\) compris : sans piège, il tuerait le script sans ménage, comme un `kill -9`.
trap 'exit 130' INT TERM HUP QUIT

# Une mesure à la fois sur la machine. Lien symbolique créé d'un seul geste, dont la cible est le
# pid : jamais de verrou sans propriétaire lisible. Un verrou périmé (processus disparu, ou numéro
# repris par un autre programme) n'est retiré que sous un second verrou et après relecture.
vivant_mesure() {
  case "$(ps -o command= -p "$1" 2>/dev/null)" in
    *mesurer-suite*) return 0 ;;
  esac
  return 1
}
prendre_verrou() {
  local v autre
  v="/tmp/mesurer-suite-$(id -u).verrou"
  for _ in 1 2 3 4 5; do
    if ln -s "$$" "$v" 2>/dev/null; then
      verrou=$v
      return 0
    fi
    autre=$(readlink "$v" 2>/dev/null) || continue
    vivant_mesure "$autre" && refuser "une autre mesure tourne sur cette machine (pid $autre : $(ps -o command= -p "$autre" 2>/dev/null | cut -c1-100)) ; verrou $v"
    if mkdir "$v.reprise" 2>/dev/null; then
      reprise="$v.reprise"
      autre=$(readlink "$v" 2>/dev/null)
      if [ -n "$autre" ] && ! vivant_mesure "$autre"; then rm -f "$v"; fi
      rmdir "$v.reprise"
      reprise=''
    else
      sleep 1
    fi
  done
  refuser "verrou $v impossible à prendre (si aucune mesure ne tourne, retirer à la main $v et $v.reprise)"
}
[ "$mode" = --list ] || prendre_verrou

# ── Node et dépendances ───────────────────────────────────────────────────────
[ -f .nvmrc ] || refuser ".nvmrc absent"
attendu=$(tr -d ' v\n\r' < .nvmrc | cut -d. -f1)
command -v node >/dev/null 2>&1 || refuser "node introuvable dans le PATH"
majeure=$(node -p 'process.versions.node.split(".")[0]')
[ "$majeure" = "$attendu" ] || refuser "Node $(node -v) ($(command -v node)) : la majeure attendue par .nvmrc est $attendu. Mettre le bon Node en tête du PATH."
# Un « après » mesuré sur l'ancien `node_modules` passerait pour la mesure de la montée. `npm ls`
# ne compare les dépendances directes qu'aux plages de package.json : chaque paquet du verrou est
# donc aussi relu dans node_modules, version exacte (un paquet facultatif d'une autre plateforme
# peut manquer).
npm ls --depth=0 >/dev/null 2>&1 || refuser "node_modules ne correspond pas à package.json (npm ls --depth=0 en erreur) : lancer npm ci"
ecarts=$(node -e '
  const fs = require("fs"), path = require("path")
  const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"))
  const ecarts = []
  for (const [cle, e] of Object.entries(lock.packages || {})) {
    if (!cle.startsWith("node_modules/") || e.link || !e.version) continue
    let v
    try { v = JSON.parse(fs.readFileSync(path.join(cle, "package.json"), "utf8")).version } catch { v = undefined }
    if (v === undefined) {
      if (!(e.optional || e.devOptional || e.os || e.cpu)) ecarts.push(cle + " absent (verrou " + e.version + ")")
    } else if (v !== e.version) ecarts.push(cle + " " + v + " (verrou " + e.version + ")")
  }
  if (ecarts.length) console.log(ecarts.length + " écart(s) : " + ecarts.slice(0, 5).join(" ; "))
' 2>&1) || refuser "verrou illisible : $ecarts"
[ -z "$ecarts" ] || refuser "node_modules ne correspond pas à package-lock.json ($ecarts) : lancer npm ci"

# ── Secret de contournement ───────────────────────────────────────────────────
[ -n "${OBS_E2E_BYPASS_SECRET:-}" ] || refuser "OBS_E2E_BYPASS_SECRET absent : withFicheBypass lèverait une erreur et les fiches seraient refusées. Poser un secret jetable (openssl rand -hex 32), régénéré à chaque série : l'outil le transmet lui-même à Playwright et au serveur."
# Forme imposée : un secret court ou banal remplacerait des morceaux de titres au retrait, et un
# guillemet ou une barre oblique inverse, échappés dans le JSON, échapperaient au retrait.
case "$OBS_E2E_BYPASS_SECRET" in
  *[!A-Za-z0-9_-]*) refuser "OBS_E2E_BYPASS_SECRET : lettres, chiffres, « _ » et « - » seulement (openssl rand -hex 32)" ;;
esac
[ ${#OBS_E2E_BYPASS_SECRET} -ge 32 ] || refuser "OBS_E2E_BYPASS_SECRET : au moins 32 caractères (openssl rand -hex 32)"

# ── Port ──────────────────────────────────────────────────────────────────────
port_choisi=$(printenv "$var_port" || true)
[ -n "$port_choisi" ] || port_choisi=$port_defaut
case "$port_choisi" in
  '' | *[!0-9]* | 0*) refuser "$var_port « $port_choisi » : un numéro de port sans zéro initial est attendu" ;;
esac
{ [ "$port_choisi" -ge 1024 ] && [ "$port_choisi" -le 65535 ]; } || refuser "$var_port « $port_choisi » : hors de 1024 à 65535"
[ "$port_choisi" != 3000 ] || refuser "port 3000 : celui du serveur de développement habituel, jamais pour une mesure"
pids=$(lsof -nP -tiTCP:"$port_choisi" -sTCP:LISTEN 2>/dev/null | sort -u)
if [ -n "$pids" ]; then
  qui=''
  for p in $pids; do
    qui="$qui pid $p ($(ps -o command= -p "$p" 2>/dev/null | cut -c1-80)), dossier $(dossier_de "$p") ;"
  done
  refuser "port $port_choisi pris :$qui la suite réutiliserait ce serveur tel quel. Choisir un port libre par $var_port."
fi

# ── Machine ───────────────────────────────────────────────────────────────────
# Sur batterie, macOS peut brider le processeur (mode économie d'énergie, actif sur batterie sur le
# Mac des mesures, relevé le 2026-11-30) et `caffeinate -s` ne retient plus la veille : les délais
# des tests ne se comparent plus à un passage fait sur secteur. Le mode économie d'énergie peut
# aussi être réglé sur secteur. `--list` n'est pas concerné : il ne lance ni serveur ni test.
pmset_present=non
command -v pmset >/dev/null 2>&1 && pmset_present=oui
secteur() {
  [ "$pmset_present" = non ] || pmset -g batt 2>/dev/null | head -1 | grep -q "AC Power"
}
# 0 : économie d'énergie active ; 1 : inactive ; 2 : illisible. Selon le Mac, `pmset -g` porte
# `lowpowermode` (0 ou 1) ou `powermode` (0 automatique, 1 économie, 2 haute performance).
economie() {
  local g v
  g=$(pmset -g 2>/dev/null)
  v=$(printf '%s\n' "$g" | awk '$1 == "lowpowermode" { print $2; exit }')
  [ -n "$v" ] || v=$(printf '%s\n' "$g" | awk '$1 == "powermode" { print ($2 == 1 ? 1 : 0); exit }')
  case "$v" in
    1) return 0 ;;
    0) return 1 ;;
    *) return 2 ;;
  esac
}
economie_lisible=non
if [ "$mode" != --list ] && [ "$pmset_present" = oui ]; then
  secteur || refuser "Mac sur batterie : le processeur peut y être bridé et la veille n'est plus retenue. Brancher le secteur, capot ouvert."
  economie
  case $? in
    0) refuser "mode économie d'énergie actif (pmset) : le processeur est bridé. Le couper dans les réglages de la batterie." ;;
    1) economie_lisible=oui ;;
  esac
fi
charge=$(sysctl -n vm.loadavg 2>/dev/null | awk '{print $2}')
[ -n "$charge" ] || charge=$(cut -d' ' -f1 /proc/loadavg 2>/dev/null)
charge_max=${MESURE_CHARGE_MAX:-30}
case "$charge_max" in
  '' | *[!0-9]*) refuser "MESURE_CHARGE_MAX « $charge_max » : un entier est attendu" ;;
esac
if [ -n "$charge" ] && [ "${charge%%.*}" -ge "$charge_max" ]; then
  refuser "charge de la machine à $charge (plafond $charge_max) : des fichiers ne démarreraient pas à temps. Attendre qu'elle retombe."
fi

# ── Ce dépôt ne fait rien d'autre ─────────────────────────────────────────────
# Un serveur de ce dépôt (un `next dev` sur le 3000, par exemple), ou un `next build` en cours,
# partagent `.next` : le `rm -rf` du passage les casserait, et le passage se déclarerait valide.
# Le verrou est déjà pris : ce n'est donc pas une mesure de cet outil.
if [ "$mode" != --list ]; then
  r=$(minuscules "$racine")
  for p in $(lsof -nP -iTCP -sTCP:LISTEN -t 2>/dev/null | sort -u); do
    if [ "$(minuscules "$(dossier_de "$p")")" = "$r" ]; then
      refuser "un serveur de ce dépôt écoute déjà (pid $p, $(lsof -nP -a -p "$p" -iTCP -sTCP:LISTEN 2>/dev/null | awk 'NR > 1 { print $9 }' | sort -u | tr '\n' ' ')) : il partagerait le dossier de construction. Aucune mesure ne tourne : l'arrêter d'abord."
    fi
  done
  pn=$(processus_next)
  [ -z "$pn" ] || refuser "un processus Next de ce dépôt tourne (pid $pn) : il partagerait le dossier de construction. L'arrêter d'abord."
fi

# ── Sortie ────────────────────────────────────────────────────────────────────
case "$(minuscules "$sortie/")" in
  "$(minuscules "$racine")"/*) refuser "dossier de sortie « $sortie » dans le dépôt : rapports, journaux et relevés vont hors dépôt" ;;
esac
if [ "$mode" = --list ]; then base="$sortie/$cible.liste"; else base="$sortie/$cible"; fi
rapport="$base.en-cours.json"
journal="$base.en-cours.log"
for s in '' .en-cours .invalide .sans-serveur .interrompu; do
  for e in json log; do
    f="$base$s.$e"
    { [ ! -e "$f" ] && [ ! -L "$f" ]; } || refuser "$f existe déjà : une mesure ne s'écrit jamais sur une autre. Une autre sortie, ou déplacer les fichiers de cette cible."
  done
done

# ── Commande ──────────────────────────────────────────────────────────────────
# Le port que le ménage libère : aucun pour une collecte. `--list` ne lance aucun serveur et ne
# prend pas le verrou : le serveur qu'il trouverait sur ce port serait celui d'une vraie mesure.
[ "$mode" = --list ] || port=$port_choisi
base_env=(
  -u CI -u PLAYWRIGHT_BASE_URL -u BAS_BASE_URL -u PREVIEW_BASE_URL -u HALO_BASE_URL
  -u PORT -u NEXT_DIST_DIR -u APP_MODE -u APP_DEFAULT_WORLD -u SANDBOX_ADMIN_ENABLED
  -u BETA_PDF -u BETA_FICHE_SYNTHESE -u BETA_PRESENTATION -u E2E_ACCESS_TOKEN
  -u RELEVES_SMARTPHONE -u RELEVES_SORTIE -u RELEVES_BASE -u RELEVES_AVEC_BASE -u RELEVES_SERVEUR
  -u GARDE_MODE_PORT -u BETA_ON_PORT -u HALO_PORT -u BAS_PORT -u PREVIEW_PORT -u E2E_PORT
  -u PLAYWRIGHT_JSON_OUTPUT_FILE -u PWDEBUG -u DEBUG
)
[ "$secret_transmis" = oui ] || base_env+=(-u OBS_E2E_BYPASS_SECRET)
vars=(
  DB_HOST=127.0.0.1 DB_PORT=9
  AUTH_SECRET=ci-e2e-dummy-auth-secret-no-prod-no-db
  PLAYWRIGHT_JSON_OUTPUT_FILE="$rapport"
)
if [ "$principale" = oui ]; then
  vars+=(PORT="$port_choisi" PLAYWRIGHT_BASE_URL="http://localhost:$port_choisi")
else
  vars+=("$var_port=$port_choisi")
fi
if [ "$cible" = releves ]; then
  vars+=(RELEVES_SMARTPHONE=1 RELEVES_SORTIE="$sortie/releves" "RELEVES_BASE=aucune (DB_PORT=9)"
    "RELEVES_SERVEUR=npm run dev sur le port $port_choisi, lancé par mesurer-suite.sh")
fi

args=(test --config "$config")
[ ${#selection[@]} -gt 0 ] && args+=("${selection[@]}")
[ -n "${MESURE_GREP:-}" ] && args+=(--grep "$MESURE_GREP")

# Ce que le comparateur relit pour dire si deux rapports se comparent (champ `mesure.selection`).
selection_texte=''
[ ${#selection[@]} -gt 0 ] && selection_texte="${selection[*]}"
selection_mesure="$cible ; configuration $config ; ${selection_texte:-sélection complète} ; grep ${MESURE_GREP:-aucun} ; relances $retries${repetitions:+ ; répétitions $repetitions}"

# Rejeu : la sélection est vérifiée ici, sans serveur, au lieu de compter sur un `--list` préalable.
# Un listage qui échoue (configuration qui ne se charge pas, motif invalide) le dit tel quel.
if [ -n "$repetitions" ]; then
  # Le fichier recopie la configuration, secret compris : le piège de sortie le retire aussi.
  essai_liste=$(mktemp "${TMPDIR:-/tmp}/mesurer-suite-selection.XXXXXX") || refuser "mktemp impossible"
  env "${base_env[@]}" "${vars[@]}" PLAYWRIGHT_JSON_OUTPUT_FILE="$essai_liste" \
    npx playwright "${args[@]}" --list --reporter=json >/dev/null 2>"$essai_liste.err"
  code_liste=$?
  compte=$(ESSAI="$essai_liste" node -e '
    let r
    try { r = JSON.parse(require("fs").readFileSync(process.env.ESSAI, "utf8")) } catch (e) { console.log("illisible"); process.exit(0) }
    const erreurs = (r.errors || []).map((e) => String(e.message || e.value || "").split("\n")[0]).filter(Boolean)
    if (erreurs.some((m) => /No tests found/i.test(m))) { console.log("aucun"); process.exit(0) }
    if (erreurs.length) { console.log("erreurs:" + erreurs[0]); process.exit(0) }
    const n = {}
    const walk = (s) => { for (const sp of s.specs || []) for (const t of sp.tests) n[t.projectName] = (n[t.projectName] || 0) + 1; (s.suites || []).forEach(walk) }
    ;(r.suites || []).forEach(walk)
    const v = Object.values(n)
    console.log(v.length === 0 ? "aucun" : Math.max(...v) > 1 ? "plusieurs:" + JSON.stringify(n) : "un:" + JSON.stringify(n))
  ' 2>/dev/null)
  detail=$(grep -v '^[[:space:]]*$' "$essai_liste.err" 2>/dev/null | head -3 | tr '\n' ' ' | cut -c1-200)
  rm -f "$essai_liste" "$essai_liste.err"
  essai_liste=''
  case "$compte" in
    un:*) ;;
    aucun) refuser "MESURE_GREP ne retient aucun test : vérifier l'échappement du motif" ;;
    plusieurs:*) refuser "MESURE_GREP retient plus d'un test par projet (${compte#plusieurs:}) : un rejeu vise un seul test" ;;
    erreurs:*) refuser "le listage de contrôle du rejeu signale une erreur : ${compte#erreurs:}" ;;
    *) refuser "le listage de contrôle du rejeu a échoué (code $code_liste ; ${detail:-aucun message}) : configuration ou motif à vérifier" ;;
  esac
fi

if [ "$mode" = --list ]; then
  args+=(--list --reporter=json)
else
  args+=(--retries="$retries" "--reporter=list,json" --output="$sortie/$cible-resultats")
  [ -n "$repetitions" ] && args+=(--repeat-each="$repetitions")
fi

case "$dist" in
  .next | .next-bas | .next-preview | .next-halo) ;;
  *) refuser "dossier de construction « $dist » hors des quatre noms admis" ;;
esac

# ── À partir d'ici, on écrit dans la sortie ───────────────────────────────────
mkdir -p "$sortie" 2>/dev/null || refuser "impossible de créer $sortie"
( : > "$sortie/.ecriture.$$" ) 2>/dev/null || refuser "$sortie n'est pas inscriptible"
rm -f "$sortie/.ecriture.$$"

# Le passage commence ici, dès la sortie vérifiée et avant le journal : toute interruption qui suit
# laisse un journal `.interrompu.log`, jamais un `.en-cours.log` (réservé au `kill -9`). Plus aucun
# refus (code 2) après cette ligne.
etape=mesure

# HEAD, diff suivi, noms ET contenus des fichiers non suivis (une configuration d'essai de
# MESURE_CONFIG en est un), fichiers `.env*` que `next dev` recharge à chaud, `node_modules`.
etat_code() {
  local f envs='' nm=absent
  for f in .env .env.local .env.development .env.development.local; do
    [ -f "$f" ] && envs="$envs $f $(shasum "$f" | cut -c1-12)"
  done
  [ -f node_modules/.package-lock.json ] && nm=$(shasum node_modules/.package-lock.json | cut -c1-16)
  printf 'HEAD %s ; diff suivi %s ; non suivis %s ;%s ; node_modules %s' \
    "$(git rev-parse HEAD)" \
    "$(git diff HEAD --binary | shasum | cut -c1-16)" \
    "$(git ls-files --others --exclude-standard -z | xargs -0 shasum 2>/dev/null | shasum | cut -c1-16)" \
    "${envs:- aucun .env}" "$nm"
}

version_de() { node -p "require('./node_modules/$1/package.json').version" 2>/dev/null || echo absent; }
# Les navigateurs du `playwright-core` que charge `playwright`, pas celui de la racine : avec deux
# cœurs dans l'arbre (R2 de la story 3b), celui de la racine peut être un autre.
navigateurs=$(node -e '
  const path = require("path")
  const pw = path.dirname(require.resolve("playwright/package.json"))
  const core = path.dirname(require.resolve("playwright-core/package.json", { paths: [pw] }))
  const b = require(path.join(core, "browsers.json")).browsers
  console.log(b.filter((x) => ["chromium", "firefox", "webkit"].includes(x.name)).map((x) => x.name + " " + x.browserVersion + " (" + x.revision + ")").join(" ; "))
' 2>/dev/null)
dependances="next $(version_de next) ; react $(version_de react) ; maplibre-gl $(version_de maplibre-gl) ; @playwright/test $(version_de @playwright/test) ; verrou $(shasum package-lock.json | cut -c1-16)"

etat_avant=$(etat_code)
{
  echo "== mesurer-suite.sh $cible${mode:+ $mode}"
  echo "début : $(date '+%F %T %z')"
  echo "node : $(node -v) ($(command -v node))"
  echo "playwright : $(npx playwright --version)"
  echo "navigateurs : $navigateurs"
  echo "dépendances : $dependances (node_modules conforme au verrou)"
  echo "commit : $(git rev-parse HEAD) sur $(git rev-parse --abbrev-ref HEAD)"
  echo "état du code : $etat_avant"
  echo "charge : $(uptime)"
  echo "dépôt : $racine ; pid du script : $$"
  echo "configuration : $config ; port : $port_choisi ; relances : $retries${repetitions:+ (rejeu, $repetitions répétitions)} ; secret transmis au serveur : $secret_transmis"
  echo "sélection : $selection_mesure"
  for f in .env .env.local .env.development .env.development.local; do
    [ -f "$f" ] && echo "$f : empreinte $(shasum "$f" | cut -c1-16) ; variables : $(grep -E '^[[:space:]]*(export[[:space:]]+)?[A-Za-z_][A-Za-z0-9_]*=' "$f" | sed -E 's/^[[:space:]]*(export[[:space:]]+)?//' | cut -d= -f1 | tr '\n' ' ')"
  done
  [ -n "${NODE_OPTIONS:-}" ] && echo "NODE_OPTIONS : $NODE_OPTIONS"
  if [ "$pmset_present" = non ]; then
    echo "pmset absent : veille, alimentation et économie d'énergie NON contrôlées"
  elif [ "$mode" != --list ] && [ "$economie_lisible" = non ]; then
    echo "mode économie d'énergie : illisible dans pmset (ni lowpowermode ni powermode), NON contrôlé"
  fi
  echo "commande : npx playwright ${args[*]}"
  echo "git status --porcelain avant :"
  git status --porcelain
  echo "=="
} > "$journal"

sans_serveur=non

if [ "$mode" != --list ]; then
  # Seuls quatre noms, vérifiés avant d'écrire quoi que ce soit.
  case "$dist" in
    .next | .next-bas | .next-preview | .next-halo) rm -rf -- "${racine:?}/$dist" ;;
  esac
  echo "dossier de construction supprimé : $dist" >> "$journal"

  # Veilleur : relève le processus qui écoute le port pendant le passage et son dossier courant ;
  # il laisse un marqueur en sortant, et s'arrête de lui-même si le script a disparu.
  verif="$sortie/.$cible.serveur"
  rm -f "$verif" "$verif.fini"
  : > "$verif"
  (
    trap fin_aide TERM
    i=0
    while [ $i -lt 450 ] && kill -0 $$ 2>/dev/null; do
      ps=$(lsof -nP -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null | sort -u)
      if [ -n "$ps" ]; then
        for p in $ps; do printf '%s|%s\n' "$p" "$(dossier_de "$p")" >> "$verif"; done
        break
      fi
      pause_aide 2
      i=$((i + 1))
    done
    : > "$verif.fini"
  ) &
  veilleur=$!

  # Alimentation et économie d'énergie relevées pendant tout le passage (un débranchement puis un
  # rebranchement échapperait à un contrôle aux seules bornes).
  if [ "$pmset_present" = oui ]; then
    alim="$sortie/.$cible.alimentation"
    rm -f "$alim" "$alim.actif"
    : > "$alim"
    : > "$alim.actif"
    (
      trap fin_aide TERM
      while [ -e "$alim.actif" ] && kill -0 $$ 2>/dev/null; do
        secteur || echo "batterie $(date '+%T')" >> "$alim"
        if [ "$economie_lisible" = oui ]; then
          economie && echo "économie d'énergie $(date '+%T')" >> "$alim"
        fi
        pause_aide 20
      done
    ) &
    alim_pid=$!
  fi
fi

# Veille du Mac : `caffeinate` empêche la mise en veille par inactivité pendant le passage. Il
# n'empêche PAS celle du capot fermé sans écran externe (mesuré le 2026-11-27 : deux passages
# coupés par « Clamshell Sleep », des dizaines de délais dépassés, rien d'autre ne le signalait).
# D'où le contrôle après coup, plus bas, qui invalide tout passage traversé par une veille.
garde_veille=()
command -v caffeinate >/dev/null 2>&1 && garde_veille=(caffeinate -i -s)

# Playwright tourne en arrière-plan et le script l'attend par `wait`, que tout signal piégé
# interrompt aussitôt : un `kill` du script est relayé au lieu d'attendre la fin de la suite.
trap 'sur_signal INT' INT
trap 'sur_signal TERM' TERM
trap 'sur_signal HUP' HUP
trap 'sur_signal QUIT' QUIT
debut=$(date +%s)
code=''
if [ "$interrompu" = non ]; then
  [ "$mode" = --list ] || echo "mesurer-suite.sh : passage $cible, pid $$ (pour l'interrompre : Ctrl-C, ou kill $$)"
  (
    # Ce sous-shell, `caffeinate`, `env` et `tee` ignorent TERM et HUP : un `kill` ou un
    # `pkill -f mesurer-suite` qui les toucherait couperait l'arbre du passage, et Playwright,
    # orphelin, ne recevrait plus le SIGINT relayé. Playwright, comme tout Node, remet ses signaux
    # par défaut au démarrage : il reçoit ce relais, et le HUP d'un terminal fermé.
    trap '' TERM HUP
    # `tee -i` : un Ctrl-C ne coupe pas le journal avant le bilan d'interruption de Playwright.
    ${garde_veille[@]+"${garde_veille[@]}"} env "${base_env[@]}" "${vars[@]}" npx playwright "${args[@]}" 2>&1 | tee -i -a "$journal"
    exit "${PIPESTATUS[0]}"
  ) &
  enfant=$!
  precedent=''
  while [ -z "$code" ]; do
    signal_pendant_wait=non
    wait "$enfant"
    c=$?
    # Déjà recueilli par une attente coupée juste avant : son code est le précédent.
    if [ "$c" = 127 ] && [ -n "$precedent" ]; then code=$precedent; break; fi
    if [ "$signal_pendant_wait" = oui ] && [ "$c" -gt 128 ]; then precedent=$c; continue; fi
    code=$c
  done
else
  code=130
fi
fin=$(date +%s)

# ── Contrôles après le passage ────────────────────────────────────────────────
# Un signal reçu à partir d'ici ne coupe plus le script : il fait compter le passage comme
# interrompu (et peut couper la commande de contrôle en cours, ce qui ne change plus le verdict).

if [ "$mode" != --list ]; then
  arreter_aides
  if [ -n "$alim" ]; then
    [ -s "$alim" ] && invalide="$invalide Mac sur batterie ou en économie d'énergie pendant le passage (premier relevé : $(head -1 "$alim")) ;"
    rm -f "$alim" "$alim.actif"
  fi
  secteur || invalide="$invalide Mac sur batterie à la fin du passage ;"

  if [ "$pmset_present" = oui ]; then
    debut_txt=$(env -u TZ date -r "$debut" '+%Y-%m-%d %H:%M:%S')
    fin_txt=$(env -u TZ date -r "$fin" '+%Y-%m-%d %H:%M:%S')
    # `LC_ALL=C` : le journal de pmset porte des noms d'applications qui ne sont pas de l'UTF-8
    # valide, et le `awk` de macOS s'arrête dessus sans rien imprimer (mesuré le 2026-12-01). Un
    # journal vide ou un comptage illisible n'est jamais lu comme « aucune veille ».
    journal_pmset=$(pmset -g log 2>/dev/null)
    if [ -z "$journal_pmset" ]; then
      veilles=''
    else
      veilles=$(printf '%s\n' "$journal_pmset" | LC_ALL=C awk -v d="$debut_txt" -v f="$fin_txt" '
        /Entering Sleep state/ { t = $1 " " $2; if (t >= d && t <= f) n++ }
        END { print n + 0 }')
    fi
    case "$veilles" in
      0) ;;
      '' | *[!0-9]*) invalide="$invalide contrôle de veille impossible (pmset -g log vide ou illisible : « $veilles ») ;" ;;
      *) invalide="$invalide le Mac s'est mis en veille $veilles fois pendant le passage (pmset -g log) ;" ;;
    esac
  fi

  if [ ! -s "$verif" ]; then
    sans_serveur=oui
  else
    while IFS='|' read -r p d; do
      if [ "$(minuscules "$d")" = "$(minuscules "$racine")" ]; then
        echo "serveur du passage : pid $p, dossier $d : conforme" >> "$journal"
      else
        invalide="$invalide le serveur sur le port $port (pid $p) a pour dossier « $d », pas ce dépôt ;"
      fi
    done < "$verif"
  fi
  rm -f "$verif" "$verif.fini"

  liberer_port

  # Aucun processus Next de ce dépôt ne doit survivre au passage (le serveur de Playwright est
  # arrêté avec lui) : un `next build` ou un `next dev` lancé pendant le passage partageait `.next`.
  i=0
  pn=$(processus_next)
  while [ -n "$pn" ] && [ $i -lt 5 ]; do
    sleep 2
    i=$((i + 1))
    pn=$(processus_next)
  done
  [ -z "$pn" ] || invalide="$invalide processus Next de ce dépôt encore actif après le passage (pid $pn), laissé tel quel ;"
fi

# ── Ménage final ──────────────────────────────────────────────────────────────
# Playwright a fini et le port est libre : le passage est joué. Le ménage (secret, verdict,
# nommage) va au bout, aucun signal ne le coupe plus : ils sont ignorés jusqu'à la sortie, et les
# commandes lancées d'ici héritent de cette ignorance (Node, qui remet les siens par défaut, tourne
# hors du groupe du terminal : `node_menage`). Un signal reçu ici est sans effet : ces dernières
# secondes ne font que ranger.
trap '' INT TERM HUP QUIT

# Le rapport JSON de Playwright recopie la configuration du serveur de test, variables comprises
# (`config.webServer.env`) : le secret de contournement y était en clair pour chromium, mobile et
# releves (relevé le 2026-12-02 sur 50 rapports). Retiré du rapport et du journal, ou le fichier
# supprimé.
purger_secret "$rapport"
purger_secret "$journal"
if [ ! -f "$rapport" ]; then
  invalide="$invalide rapport absent ;"
elif ! rapport_lisible "$rapport"; then
  invalide="$invalide rapport illisible (JSON tronqué ou mal formé) ;"
fi

# L'état du code doit être le même avant et après.
etat_apres=$(etat_code)
if [ "$etat_apres" != "$etat_avant" ]; then
  invalide="$invalide l'état du code a changé pendant le passage ;"
  {
    echo "état du code après : $etat_apres"
    echo "git status --porcelain après :"
    git status --porcelain
  } >> "$journal"
fi

case "$code" in
  0 | 1 | 130) ;;
  *) invalide="$invalide code de Playwright $code inattendu (ni 0, ni 1, ni 130) ;" ;;
esac

if [ "$interrompu" = oui ] || [ "$code" = 130 ]; then
  verdict=130; mot=interrompu
  message="PASSAGE INTERROMPU${invalide:+ (et :$invalide)}"
elif [ -n "$invalide" ]; then
  verdict=3; mot=invalide; message="PASSAGE INVALIDE :$invalide"
elif [ "$sans_serveur" = oui ]; then
  verdict=4; mot=sans-serveur
  message="AUCUN SERVEUR n'a écouté sur le port $port : le serveur de ce dépôt ne démarre pas (régression possible : lire ce journal)"
else
  verdict=$code; mot=valide; message="passage valide"
fi

# Le verdict et la sélection vont dans le rapport (champ `mesure`), que le comparateur relit : un
# rapport renommé à la main ne passe donc pas pour une mesure valide.
inscrire_mesure() {
  VERDICT="$1" CODE="$code" SEL="$selection_mesure" CMD="npx playwright ${args[*]}" NAV="$navigateurs" DEP="$dependances" FICHIER="$rapport" node_menage -e '
    const fs = require("fs")
    const f = process.env.FICHIER
    const r = JSON.parse(fs.readFileSync(f, "utf8"))
    r.mesure = {
      outil: "scripts/e2e/mesurer-suite.sh",
      verdict: process.env.VERDICT,
      code: Number(process.env.CODE),
      selection: process.env.SEL,
      commande: process.env.CMD,
      navigateurs: process.env.NAV,
      dependances: process.env.DEP,
    }
    fs.writeFileSync(f + ".mesure", JSON.stringify(r, null, 2))
    fs.renameSync(f + ".mesure", f)
  ' 2>/dev/null || { rm -f "$rapport.mesure"; return 1; }
}
if [ -f "$rapport" ] && rapport_lisible "$rapport"; then
  if ! inscrire_mesure "$mot" && [ "$mot" = valide ]; then
    verdict=3; mot=invalide; message="PASSAGE INVALIDE : champ mesure non écrit dans le rapport ;"
  fi
fi

etape=verdict
{
  echo "=="
  echo "fin : $(date '+%F %T %z') ; durée : $((fin - debut)) s ; code de Playwright : $code"
  echo "charge : $(uptime)"
  echo "$message"
} >> "$journal"
if [ "$mot" = valide ]; then nommer ''; else nommer "$mot"; fi
if [ "$mot" = valide ]; then
  echo "$message : $base.json"
else
  echo "$message"
  echo "fichiers : $base.$mot.json (s'il a été écrit), $base.$mot.log"
fi
exit "$verdict"
