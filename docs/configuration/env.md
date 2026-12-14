# Variables d'environnement

> Le reclassement de fond de cette page (découpage, vérité des affirmations) relève de stories dédiées, jamais d'une retouche isolée.

Variables d'environnement requises (`.env.local`) — voir `.env.example` pour le template exécutable. Les commentaires placés sur la même ligne sont **indicatifs**. Pour `.env.local` réel, mettre les commentaires sur la ligne au-dessus de chaque variable (certains parsers dotenv capturent `# …` dans la valeur quand elle est vide ou non quotée).

## `DB_HOST`

```
DB_HOST=
```

## `DB_PORT`

```
DB_PORT=
```

## `DB_NAME`

```
DB_NAME=geonature2db
```

## `DB_USER`

```
DB_USER=
```

Le compte de **l'application**, jamais celui de la fabrication. La règle est le compte application `{base}_app` (story `backlog-sensibilite-6a`), qui ne lit pas `gn_synthese` : l'application ne lit plus la source, toutes ses lectures d'observations passent par la couche de diffusion (story `backlog-sensibilite-5b`, INV-012). Une instance qui garde un compte unique fonctionne, mais sa barrière est `rompue` : un `console.error` à chaque démarrage le dit (`src/instrumentation.ts`). Création du compte : [guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication). Une installation existante bascule sur lui en changeant `DB_USER` et `DB_PASSWORD`, puis en redémarrant et revient en arrière de la même façon. Les identifiants du compte de fabrication (propriétaire des objets, il lit la source et rafraîchit les VMs) vivent dans `.env.fabrique.local`, lu seulement par les scripts sur `--fabrique` (`scripts/roles/appliquer_roles.ts`). Next.js ne charge jamais ce fichier et ces scripts refusent `.env.local`. État de la barrière : `barriere_source` de `/api/health`. Procédure : [guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication).

## `DB_PASSWORD`

```
DB_PASSWORD=
```

## `PGSSLMODE`

```
PGSSLMODE=
```

Chiffrement de la connexion à la base. Ce n'est pas une variable du produit : la bibliothèque `pg` la lit elle-même et `src/lib/db.ts` ne règle rien d'autre. **Absente, la connexion est en clair** : requêtes, résultats et échange d'authentification passent lisibles sur le réseau.

- **Base sur la même machine ou sur un réseau privé** (Coolify : la base est jointe par le pont Docker local) : la laisser vide.
- **Base jointe par un réseau qui n'est pas le vôtre** (Netlify, toute fonction hébergée loin de la base) : poser `verify-full`, avec un certificat que la machine de l'application reconnaît. `require`, `prefer` et `verify-ca` valent pour `pg` la même chose que `verify-full` (connexion chiffrée, certificat vérifié). `no-verify` chiffre sans vérifier le certificat : un tiers placé sur le chemin peut encore se faire passer pour la base.

Sur Netlify, la poser pour les fonctions et pour les fonctions de périphérie. Côté serveur de base, n'accepter que des connexions chiffrées depuis l'extérieur (`hostssl` dans `pg_hba.conf`).

## `DB_SCHEMA`

```
DB_SCHEMA=web                   # Schéma applicatif (multi-tenant) — `web` (base GeoNature) ou `mdv` (base alimentée par `mdv-pipeline`). Préfixe pour observatoire_*, geom_simplified, admin_config, stat_info_overrides, choropleth_config.
```

## `USE_GEOM_SIMPLIFIED`

```
USE_GEOM_SIMPLIFIED=true        # Si `false`, déclare que `${DB_SCHEMA}.geom_simplified` n'existe pas : les cinq routes qui la lisent (mailles et gpkg) rendent 501 au lieu d'une erreur SQL
```

`false` déclare que la VM `${DB_SCHEMA}.geom_simplified` n'existe pas sur l'instance. Les cinq routes qui la lisent rendent alors un 501 explicite (« indisponible (USE_GEOM_SIMPLIFIED=false) ») au lieu d'une erreur SQL :

- `src/app/api/territoires/mailles/route.ts` (carte en mailles de la page territoire) ;
- `src/app/api/especes/[cd_ref]/mailles/route.ts` et `src/app/api/taxons/[rang]/[cd_ref]/mailles/route.ts` (cartes des fiches) ;
- `src/app/api/especes/[cd_ref]/gpkg/route.ts` et `src/app/api/taxons/[rang]/[cd_ref]/gpkg/route.ts` (exports GeoPackage).

À `false`, les fiches ouvrent leur carte sur les observations détaillées, sans bascule vers la répartition. La fiche d'un taxon supérieur annonce que la répartition n'est pas disponible. Même comportement sur une base sans grille de mailles servie, sans réglage (`grilleMailleServiePresente()`, [routing-fiches.md](../routing-fiches.md#flux-fiche-espèce)).

Défaut `true` (toute valeur autre que `false`, `src/lib/dbSchema.ts`). Les contours affichés ne la lisent plus : depuis la story `backlog-contours-7-retrait` (D7-3), ils viennent des tuiles (`/api/territoires/tuiles/`, VM `contours_paliers`) et les routes GeoJSON qui servaient la géométrie complète de `ref_geo` sous `false` (`/api/communes/geojson`, `/api/territoires/geojson`) n'existent plus. Une instance sans `contours_paliers` n'a pas de carte de zones, quelle que soit cette variable ([data-loading.md](../data-loading.md#tuiles-de-contours-apiterritoirestuiles)).

## `NEXT_PUBLIC_MAPTILER_KEY`

```
NEXT_PUBLIC_MAPTILER_KEY=
```

## `NEXT_PUBLIC_BASE_URL`

```
NEXT_PUBLIC_BASE_URL=           # URL publique (QR codes, partages, ExportFooter). N'est pas forcément posée : si absente, les call-sites de partage utilisateur replient sur l'URL générique du produit (`GENERIC_PRODUCT_URL`, `src/lib/productIdentity.ts`), jamais sur l'instance courante ; layout.tsx dérive de l'host header
```

Le repli de `src/utils/geojsonLoader.ts` sur `localhost:3000` est parti avec ce module (story `backlog-contours-7-retrait`).

## `AUTH_SECRET`

```
AUTH_SECRET=                    # NextAuth.js v5 — générer avec: npx auth secret
```

Signe les sessions de l'admin et le cookie du mot de passe du site. Sans `ANALYTICS_HASH_SALT`, le sel de la fréquentation en est dérivé (section plus bas) : changer `AUTH_SECRET` ferme alors toutes les sessions, invalide les cookies d'accès et change les empreintes des visiteurs.

## `SITE_ACCESS_SERVICE_TOKEN`

```
SITE_ACCESS_SERVICE_TOKEN=      # Badge des robots pour la barrière d'accès : `Authorization: Bearer <valeur>`, 32 caractères au moins (`openssl rand -hex 32`)
```

Lu par `src/lib/siteAccess.ts` à chaque requête, seulement quand le mot de passe du site est activé. Il ouvre les pages et les routes de données à un robot (préchauffage des pages, sondes de comparaison des chiffres, essais par HTTP), sans dépendre de la version du mot de passe. Absent ou trop court : aucun badge n'est valide, les robots prennent un 401 et le disent (« barrière d'accès active : poser SITE_ACCESS_SERVICE_TOKEN »). C'est un secret : ni journal, ni argument de ligne de commande. Détail : [le mot de passe du site](../admin-config/site-access.md#les-deux-credentials).

## `ADMIN_INITIAL_PASSWORD`

```
ADMIN_INITIAL_PASSWORD=         # Premier login admin uniquement
```

## `OPERATOR_PASSWORD_HASH`

```
OPERATOR_PASSWORD_HASH=         # Hash bcrypt opérateur Mémoire du Vivant (login support/debug — sans cette variable, le login opérateur est silencieusement désactivé)
```

Depuis la story `backlog-revue-demo` (2026-10-20), le mot de passe opérateur passe par le même limiteur de connexion que celui de l'admin (section « Adresse source des connexions » plus bas) : il n'est plus essayé avant lui.

Une session opérateur porte une empreinte courte de ce haché. Changer la variable, puis redémarrer, ferme toutes les sessions opérateur ouvertes : c'est le seul moyen de les fermer, le bouton « Déconnecter toutes les sessions » de l'écran Sécurité ne ferme que celles de l'administrateur. Détail : [la révocation des sessions](nextauth.md).

## `ANALYTICS_HASH_SALT`

```
ANALYTICS_HASH_SALT=
```

Sel de l'empreinte des visiteurs de la fréquentation (`/api/track`, `src/lib/analytics/hash.ts`). L'empreinte sert à compter des visiteurs uniques par jour, sans cookie. Ni l'adresse ni le navigateur ne sont stockés. Facultative : absente ou vide, le sel est dérivé d'`AUTH_SECRET` sous une étiquette propre à cet usage. Sans `AUTH_SECRET` non plus, il est tiré au hasard à chaque démarrage. Jamais une constante du code : le code est public et avec un sel connu l'empreinte d'une adresse se retrouve par énumération.

Changer cette variable, ou `AUTH_SECRET` quand elle est absente, change toutes les empreintes : un visiteur du jour est compté une seconde fois ce jour-là, rien d'autre.

## `HEALTH_EXPECTED_VMS`

```
HEALTH_EXPECTED_VMS=            # CSV des VMs `observatoire_*` attendues par /api/health (multi-tenant). Default vide = 7 VMs (schéma `web` complet). Détails, et le redémarrage en boucle d'une plateforme dont la sonde de santé échoue : ci-dessous.
```

Les clés sont les 7 types historiques (`com,znieff,ens,pnr,rnn,epci,mailles`). Un type de la base, servi par la VM générique (story `backlog-territoires-5`), n'est scoré que **nommé** `zonage:<id_type>` (`com,zonage:m5`) : sondé sur `observatoire_zonage`, sa valeur en paramètre. Une clé inconnue est ignorée et une liste vide après filtre rend les 7. ⚠️ Ne lister un type de la base que si la VM générique existe sur l'instance : absente, la sonde rend `error` en permanence et Coolify redémarre le conteneur toutes les 90 s. Les types **proposés** au visiteur sont une autre liste, résolue depuis la base et `territories_config` : [la doc de la clé](../admin-config/territories-config.md).

## `BETA_PDF`

```
BETA_PDF=                       # Override PAR FLAG des features beta (story 14-4) — dev/E2E uniquement. Cascade : env > admin_config['beta_features'] > défaut OFF. Le réglage normal est Fonctions et suivi › Fonctions en test (/admin/fonctions-en-test). `1|true|0|false` seuls (pas de coercition truthy). ⚠️ INERTES si NODE_ENV=production (garde `envBetaFlag`) ⇒ les poser en prod n'a aucun effet. Jamais NEXT_PUBLIC_. Voir §Features beta ci-dessous.
```

## `BETA_FICHE_SYNTHESE`

```
BETA_FICHE_SYNTHESE=            # idem — gouverne l'onglet `fiche_synthese` de `share_config.{surface}.tabs`
```

## `BETA_PRESENTATION`

```
BETA_PRESENTATION=              # idem — gouverne le toggle « Mode présentation » (option `presenter` — le nom du flag DIFFÈRE de celui de la clé, cf. mapping explicite) ; ce n'est PAS un onglet
```

## `SANDBOX_ADMIN_ENABLED`

Texte intégral : [bac à sable admin et preview](../admin-config/bac-a-sable-et-preview.md).

## `VISITES_INSTANCE`

```
VISITES_INSTANCE=
```

Ouvre les visites guidées de l'instance (série `backlog-visites`). Lue côté serveur, à l'exécution, par `src/lib/visites/instance.ts` : un changement prend effet au redémarrage, sans rebuild. La valeur est une clé du registre `src/content/visites/index.ts`, qui porte le contenu des visites, en TSX dans le dépôt.

- **Absente** (le cas de toute instance sans visite) : rien n'est monté, aucun octet de visite n'est servi et `/visite/<parcours>/` répond `404`.
- **Posée et connue** : `/visite/<parcours>/` pose un cookie de dix minutes et redirige vers la page de départ du parcours, où la visite démarre.
- **Posée mais inconnue** : aucune visite et une ligne `[visites] VISITES_INSTANCE="…" ne désigne aucune visite connue` dans les journaux au premier appel du process. C'est un `console.error` et pas un `console.warn`, parce que `npm run build:prod` retire les `console.warn` de `src/`.

Écrire une visite et ce que le moteur attend des composants : [docs/visites/README.md](../visites/README.md). Valeurs du registre : `pnr-livradois-forez` (visite `/visite/sonneur-elise/`) et `herpetologie` (visite `/visite/sonneur-france/`), chacune écrite pour la base d'une instance précise. Le contenu d'une instance nomme ses données (code de zone, `cd_ref`) par des liaisons : posée sur une autre base, la valeur ouvre des pages sans le parc ni l'espèce attendus. La garde `src/content/visites/__tests__/contenu.test.ts` rougit sur une étiquette de plus de 140 caractères, un chiffre écrit en dur, un tiret cadratin, une liaison non déclarée ou une adresse de bouton mal formée.

`__test__` est une valeur réservée au parcours de test du moteur (E2E) : le registre ne l'ouvre que hors production, elle est donc sans effet sur un build de production. Jamais `NEXT_PUBLIC_` : la valeur n'a rien à faire dans le bundle client.

Une visite désigne un élément d'écran par son attribut `data-tour` (et `data-tour-cle` quand l'élément se répète : une carte d'espèce, une option de menu). La seule liste de ces ancres est le catalogue `src/lib/visites/ancres.ts`. La garde `src/lib/__tests__/visitesAncresCablage.test.ts` rougit sur une ancre du catalogue que plus aucun composant ne pose, sur un `data-tour` hors catalogue et sur une étape qui nomme une ancre répétée sans sa clé. Sous 1024 px (gabarits petit et moyen), une étape peut nommer l'élément équivalent par `ancrePetit` : le bouton qui ouvre le tiroir ou la feuille où l'élément du bureau est rangé.

## `APP_MODE`

```
APP_MODE=                       # Override du PÉRIMÈTRE (`territoire|espece|dual`) — court-circuite `admin_config['app_mode']`. ⚠️ ACTIF EN PRODUCTION (aucune garde NODE_ENV, contrairement aux BETA_*).
```

Posée et valide, elle l'emporte aussi sur un `?preview=` du bac à sable et l'écran Général › Périmètre et accueil (`/admin/perimetre`) désactive les trois choix de la carte « Type d'application » en affichant « Verrouillé par l'environnement de l'instance » et le nom de la variable (stories `backlog-admin-04a` et `backlog-admin-15`, prédicat `appModeVerrouilleParEnv`). Valeur invalide : ignorée, aucun verrou.

## `APP_DEFAULT_WORLD`

```
APP_DEFAULT_WORLD=              # Override du monde servi par la racine `/` (`territoire|espece`) — court-circuite `admin_config['default_world']`. ⚠️ ACTIF EN PRODUCTION. Le poser REND LE RÉGLAGE ADMIN SANS EFFET : la valeur en base et le preview du bac à sable sont ignorés. Réserver au dev/E2E ou à une instance de démo volontairement figée. Valeur invalide ⇒ ignorée (repli DB).
```

Depuis la story `backlog-admin-04a`, l'admin le dit, sur Général › Périmètre et accueil (`/admin/perimetre`) : le choix « À l'ouverture » est désactivé et affiche « Verrouillé par l'environnement de l'instance » et, depuis la story `backlog-admin-15`, le nom de la variable (prédicat `defaultWorldVerrouilleParEnv`), au lieu d'accepter un clic sans effet.

## `APP_COMMIT_SHA`

```
APP_COMMIT_SHA=
```

SHA du commit servi, lu **à l'exécution** par le layout de l'admin (`src/lib/buildInfo.ts`) et affiché en pied de menu : `Version a1b2c3d · 2 oct. 2026` (story `backlog-admin-22`). 7 à 40 caractères hexadécimaux. Toute autre valeur est ignorée, sans erreur. Facultative : sans elle, la ligne lit `build-info.json`, écrit par `npm run build:prod` quand le dépôt git est visible au build, puis le SemVer de `package.json`, puis n'affiche rien.

⛔ Ne jamais la préfixer `NEXT_PUBLIC_` ni la déclarer dans la clé `env` de `next.config.js` : la valeur serait inlinée dans le bundle client servi à tous (garde `buildInfoCablage.test.ts`).

Les variables de plateforme ci-dessous sont **lues par la recette, jamais par le code** : l'application ne connaît que `APP_COMMIT_SHA`.

| Plateforme | Recette | Vérifiée |
|---|---|---|
| Coolify | `SOURCE_COMMIT` est injectée dans le conteneur à l'exécution (option « Include Source Commit in Build » désactivée par défaut) : déclarer `APP_COMMIT_SHA` en référençant `SOURCE_COMMIT` dans l'interface, ou laisser `build-info.json` faire si le contexte de build Nixpacks contient `.git`. | à l'AC12 de la story `backlog-admin-22` |
| Netlify | `COMMIT_REF` n'existe qu'au build. Le dépôt est cloné au build, `build-info.json` s'y écrit. Sa présence dans la fonction serveur dépend de l'empaquetage du plugin Next. | non |
| Vercel | `VERCEL_GIT_COMMIT_SHA`, exposée à l'exécution quand les variables système le sont : poser `APP_COMMIT_SHA` à sa valeur. | non |
| Autre hébergeur | Laisser `build-info.json` faire (construire avec `.git` présent), ou poser `APP_COMMIT_SHA` dans l'environnement d'exécution. | |

## `APP_BUILD_DATE`

```
APP_BUILD_DATE=
```

Date du build, ISO 8601 (`2026-10-02` ou `2026-10-02T10:00:00Z`), lue à l'exécution avec `APP_COMMIT_SHA`. Facultative : sans elle, la date vient de `build-info.json`, puis du mtime de `${NEXT_DIST_DIR:-.next}/BUILD_ID`. Une date invalide est ignorée. Aucune source, aucune date (jamais inventée). Affichée au fuseau `Europe/Paris`. Même recette que `APP_COMMIT_SHA`. Aucune plateforme du tableau n'en fournit une, le mtime de `BUILD_ID` suffit d'ordinaire.

## `APP_SOURCE_CODE_URL`

```
APP_SOURCE_CODE_URL=
```

Adresse du lien « Code source » de chaque page : dans le pied de page et sur une ligne au bas des graphiques intégrés (`/embed`). Facultative. Sans elle, le lien mène au dépôt public du produit, à l'étiquette de la version servie : `https://github.com/memoireduvivant/observatoire/tree/v0.2.0` pour une instance en 0.2.0. Cette version est celle de `package.json`, figée à la construction. Jamais le SHA ni la date, qui restent dans l'admin.

`{version}` est remplacé, partout où il figure, par cette version, sans le `v` que l'adresse porte elle-même : `https://forge.example/org/observatoire/-/tree/v{version}` sur GitLab, `https://forge.example/org/observatoire/src/tag/v{version}` sur Forgejo. Une adresse sans `{version}` est servie telle quelle.

Est acceptée une adresse absolue qui commence par `https://` (les deux barres : `https:forge.example` serait lu par le navigateur comme un chemin de l'instance), sans identifiants (`nom:mot-de-passe@`), sans espace, de 2 048 caractères au plus. Absente, vide ou refusée, la variable laisse place au défaut. Une valeur refusée écrit une ligne au journal du serveur, sans la recopier. Aucun repli ne mène à l'instance elle-même. Si la version de `package.json` n'est pas lisible, aucune étiquette n'est inventée : le défaut, comme une adresse qui attend `{version}`, mène à la racine du dépôt public.

Lue par le serveur à chaque page : posée ou changée, elle prend effet au redémarrage suivant, sans reconstruction. Ni préfixe `NEXT_PUBLIC_`, ni clé `env` de `next.config.js` (garde `lienCodeSourceCablage.test.ts`).

**Qui modifie le code doit la poser.** L'article 13 de la licence AGPLv3 demande qu'une version modifiée offre à chacun de ses utilisateurs, par le réseau, le code source de la version qu'elle sert. Le défaut mène au code publié, juste pour une installation qui n'a rien changé. Une installation modifiée pose l'adresse de son propre code, publié à la version qu'elle sert. C'est à la charge de l'exploitant : aucun verrou logiciel ne vérifie que l'adresse mène au bon code.

Limites :

- Le lien suppose que l'étiquette `v<version>` existe dans le dépôt visé. Une instance construite sur un code qui n'est pas une version publiée (entre deux versions, ou depuis une branche de travail) mène à la dernière version publiée sous le même numéro, ou à une page introuvable si cette étiquette n'existe pas encore.
- La version vient de `package.json` : un changement fait sans monter la version n'apparaît pas dans le lien.
- Sur Netlify, le lien n'a pas encore été vérifié sur une instance en ligne.

## Adresse source des connexions

Le limiteur de connexion de l'admin compte les tentatives par source (story `backlog-revue-demo`, `src/lib/adresseSource.ts`). La source est l'adresse que pose le proxy de l'hébergement, jamais un en-tête que le client peut écrire :

| Hébergement | Reconnu à | En-tête lu |
|---|---|---|
| Coolify | `COOLIFY_RESOURCE_UUID`, que Coolify injecte dans chaque conteneur : ne jamais la poser à la main | `X-Real-Ip`, réécrit par Traefik depuis l'adresse de connexion tant que `forwardedHeaders.trustedIPs` n'est pas réglé sur le proxy |
| Netlify | l'absence de `COOLIFY_RESOURCE_UUID` | `X-Nf-Client-Connection-Ip`, le seul en-tête d'adresse que Netlify garantit |

⚠️ Sur un autre hébergeur, ou si le proxy Traefik reçoit un jour `forwardedHeaders.insecure` ou des `trustedIPs` larges, l'en-tête lu n'est plus fiable : toutes les tentatives partagent alors une seule clé (aucun en-tête) ou un client choisit la sienne (en-tête recopié). Le fusible global borne la force brute dans les deux cas, mais pas le blocage : avec une clé partagée, trois mauvais mots de passe d'un passant ferment la connexion à tous pendant quinze minutes et il peut recommencer.

⚠️ **Derrière un relais** (Cloudflare en mode relais devant Traefik, par exemple), l'en-tête de l'hébergement porte l'adresse du relais, pas celle du visiteur : c'est le cas de la clé partagée. Poser alors [`SOURCE_ADDRESS_HEADER`](#source_address_header). Les mêmes clés servent à la borne d'essais de la page `/acces`.

## `SOURCE_ADDRESS_HEADER`

```
SOURCE_ADDRESS_HEADER=
```

Nom de l'en-tête qui porte l'adresse du visiteur, quand un relais est placé devant l'hébergement : `CF-Connecting-IP` pour Cloudflare. Facultative. Posée, elle passe avant l'en-tête de l'hébergement du tableau ci-dessus, sur tout hébergement. Une requête qui ne la porte pas est arrivée sans le relais : l'en-tête de l'hébergement est lu, il porte alors l'adresse du client. Un seul nom d'en-tête (lettres, chiffres, tirets). Une valeur illisible est ignorée, sans message. `X-Forwarded-For` et `Forwarded` sont refusés : ce sont des listes dont le client écrit le début, jamais une adresse unique posée par le relais.

⚠️ **Ne la poser que si l'instance n'est joignable que par ce relais** (origine fermée aux autres adresses, ou tunnel). Traefik laisse passer cet en-tête tel que le client l'écrit : sur une instance joignable en direct, un client qui contourne le relais choisit sa clé à chaque essai et atteint seul le fusible global, qui ferme la connexion à tous. Vérifier le mode de l'enregistrement DNS (relais ou DNS seul) avant de la poser et la retirer si le relais est retiré.

## Écarts avec `.env.example`

Relevés à la création de cette page, sans correction : la liste ci-dessus reprend mot pour mot un ancien bloc `.env.local` d'exemple.

- `APP_MODE` et `APP_DEFAULT_WORLD` sont documentés ici mais absents de `.env.example` : ce sont des overrides réservés au dev, à l'E2E ou à une instance de démonstration figée, qu'un gabarit n'a pas à proposer.

Commande de contrôle (rend exactement ces deux écarts) :

```bash
diff <(grep -oE '^## `[A-Z_]+`' docs/configuration/env.md | tr -d '#` ' | sort) \
     <(grep -oE '^#? ?[A-Z_]+=' .env.example | sed -E 's/^# ?//; s/=$//' | sort -u)
```
