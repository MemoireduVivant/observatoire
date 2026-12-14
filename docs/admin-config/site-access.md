# Mot de passe du site (`site_access`)

Clé `admin_config['site_access'] = { enabled: boolean, hash: string, version: number }`, réglée depuis l'écran Sécurité de l'admin (`/admin/securite`, action `saveSiteAccess`). Aucune autre écriture : la clé est absente d'`ALLOWED_API_KEYS`, de la réinitialisation admin et du preview (`CLES_JAMAIS_PREVISUALISABLES`). Les méta-patrons communs sont dans [l'anatomie d'une clé](README.md). Cette page dit ce que la clé a de propre.

Depuis la story `backlog-acces-instance-privee-1` (2026-10-06), c'est une **barrière d'accès aux données**, plus une porte commerciale. Elle est le seul contrôle entre Internet et une instance qui sert des localisations précises (démonstration complète, tenant en préparation). Énoncé canonique : INV-011 du [registre des invariants](../invariants/README.md).

**Décider qu'une instance est privée et quand elle devient publique, revient au gestionnaire de données.** Cette page décrit le moyen. La responsabilité est écrite une fois, dans [ce qui relève de vous](../gestionnaire/ce-qui-releve-de-vous.md#la-barrière-daccès).

## Ce qu'elle protège

Barrière activée, aucune réponse ne sort sans credential valide :

| Surface | Sans credential | Point d'application |
|---|---|---|
| Pages | 307 vers `/acces?from=<chemin>` | le proxy (`src/proxy.ts`, `barrierePage`), **avant** tout rendu. Le RootLayout (`src/app/layout.tsx`) reprend le même verdict |
| Routes `/api/**` (65 handlers au 2026-10-12) | 401 JSON `{"error":"site_access_required"}`, ou `site_access_stale` pour un cookie d'une ancienne version | `withSiteAccess` (`src/lib/siteAccess.ts`), verdict **avant** le handler : aucune requête de donnée n'est jouée |
| `/embed/**` | « Contenu réservé », aucune API appelée | RootLayout et la page embed |
| `og:image` | aucune image (celle du tenant pourrait être une carte). La route qui la sert, `/api/og-image`, répond 401 | le helper `urlImagePartage` (`src/lib/ogImage.ts`), appelé par `generateMetadata` du RootLayout et de `/especes` |

Pourquoi le proxy et pas le RootLayout seul : une mise en page n'est pas une porte. Quand le navigateur demande un rendu partiel en disant tenir déjà la mise en page, Next ne l'exécute pas et la page se rendrait sans verdict. Le proxy, lui, passe avant toute requête de page. Il ne garde pas `/acces` (il se renverrait vers lui-même), `/embed` (ligne du tableau), `/api` (chaque route a son verdict) ni les fichiers de `public/`, reconnus à l'extension du dernier segment du chemin (images, polices, `.txt`, `.xml`, `.json`, `.md`, `.lottie`…). Un fichier de `public/` d'une autre extension (`.pdf`, `.csv`) est renvoyé vers `/acces` comme une page. Une page dont le dernier segment finirait par l'une de ces extensions échapperait au verdict du proxy (aucune ne sert de donnée par ce chemin, voir le différé `PROXY-BARRIERE-EXTENSION-DE-SEGMENT`).

Sur `/embed/**`, un site autorisé par `embed_config` affiche lui aussi « Contenu réservé » : la barrière prime sur les sites partenaires ([embed-config.md](embed-config.md)).

Une seule logique pour tous : le noyau pur `src/lib/siteAccessCore.ts` (Web Crypto). Sa table de vérité complète est le test `src/lib/__tests__/siteAccessCore.test.ts`.

Le refus d'API porte `Cache-Control: no-store` et `Vary: Cookie, Authorization` : un 401 n'est jamais mis en cache. Le 503 de l'état inconnu (tableau plus bas) ne porte pas `no-store` : un 503 n'est pas cacheable par heuristique et Chromium ne termine jamais une réponse `no-store` dont la page ne lit pas le corps. Une réponse autorisée derrière la barrière est réécrite en cache **privé** (`public` devient `private`, `s-maxage` retiré, `max-age` conservé) et les trois en-têtes des caches partagés sont posés à `no-store`. Le 401 et le 503 les portent aussi ([détail](#ce-que-la-barrière-dit-aux-caches)).

**Barrière désactivée : statu quo à l'octet près**, en-têtes compris. Le wrapper appelle le handler sans toucher à la requête.

## Ce qu'elle ne protège pas

- **Les fichiers de `public/`.** Ils ne passent par aucun handler et sont servis sans mot de passe sur toute instance. Aucun n'y porte de donnée d'un tenant et la garde `src/lib/__tests__/publicSansDonneesTenant.test.ts` y refuse tout CSV. N'y remettre aucun fichier de données.
- **Les exemptions**, figées dans `src/lib/__tests__/siteAccessCablage.test.ts` : `/api/health` (sonde Coolify, aucune donnée), `/api/auth/*` (NextAuth), `/api/admin/*` (gardé par NextAuth dans `src/proxy.ts` ; sur une instance qui pose `SANDBOX_ADMIN_ENABLED`, l'anonyme du bac à sable reçoit le verdict de la barrière, sur les lectures par `refusLectureAdmin` et sur les pages par le proxy, que le layout de l'admin reprend, story `backlog-revue-demo`), `/api/site-info` (identité et thème de la page `/acces`), `/api/track` (écriture seule).
- **Les observations elles-mêmes.** La barrière ne floute rien : derrière le mot de passe, tout est servi tel quel. Le floutage relève de la couche de diffusion (série `backlog-sensibilite`).
- **Une session admin ne vaut pas mot de passe du site.** L'écran admin appelle `/api/choropleth-ui` et `/api/especes/catalogue`, qui sont gardées : un administrateur sans cookie de site est renvoyé vers `/acces` sur ces écrans.

## Les deux credentials

**Le cookie humain** `obs_access`, posé par `/acces` après le mot de passe : `v2.<version>.<expiration>.<signature>`. La signature HMAC-SHA256 (`AUTH_SECRET`) couvre l'identité de l'instance (`DB_HOST:DB_PORT/DB_NAME/DB_SCHEMA`, la base qui porte le mot de passe), la version et l'expiration (30 jours). `HttpOnly`, `SameSite=Lax`, `Secure` en production. Deux instances qui partagent seulement un `AUTH_SECRET` ne se reconnaissent pas. Deux déploiements sur la même base partagent le mot de passe, donc le cookie. Sans `AUTH_SECRET`, aucun cookie n'est signé ni reconnu (pas de secret de repli).

**Le badge des robots** : `Authorization: Bearer <SITE_ACCESS_SERVICE_TOKEN>` ([variable d'environnement](../configuration/env.md#site_access_service_token), 32 caractères au moins, comparaison à temps constant). Il ne dépend pas de la version : changer le mot de passe ne casse aucun robot. Le portent les outils qui interrogent une installation sans navigateur (préchauffage des pages, sondes de comparaison des chiffres, essais par HTTP). Sur un 401 de la barrière, ils sortent en code non nul avec « barrière d'accès active : poser SITE_ACCESS_SERVICE_TOKEN ». Le badge ne s'écrit jamais dans un journal ni sur une ligne de commande : un outil le passe à `curl` par un fichier d'en-tête en mode 600.

## Dans le doute, elle ferme

L'état est lu par `src/lib/siteAccessEtat.ts` : une lecture au plus par 30 s et par processus, dédoublonnée en vol, invalidée par `saveSiteAccess`. Jamais `unstable_cache`, qui figerait un repli de coupure (barrière ouverte jusqu'à la sauvegarde suivante).

| La base dit | Pages | Données |
|---|---|---|
| aucune ligne, table absente (`42P01`), `enabled: false` | ouvertes | ouvertes |
| `enabled: true`, `version` entière | barrière | barrière |
| ligne illisible (`enabled` non booléen, `version` non entière) | barrière, aucun cookie valide | 401 |
| coupure après une première lecture | dernier état connu (retentée sous 5 s) | dernier état connu |
| coupure juste après un changement d'état (enregistrement de l'écran Sécurité, connexion sur `/acces` qui constate un retard) | l'état que l'écran vient d'écrire, ou que `/acces` vient de relire : jamais celui d'avant | même règle : l'état d'avant est su périmé, le servir retarderait l'activation ou la révocation tant que la base échoue |
| coupure sans aucune lecture réussie depuis le démarrage | ouvertes : une page ne porte aucune donnée fine et fermer enfermerait `/acces` dans une boucle | 503 `site_access_unavailable` : sans base, rien à servir et ce n'est pas un défaut de credential (le garde client ne renvoie pas vers `/acces`) |

En-tête `x-pathname` absent (middleware court-circuité) : le formulaire d'accès se rend à la place du contenu. Une redirection reviendrait sur `/acces`, elle aussi sans en-tête, en boucle.

## Activer la barrière, changer le mot de passe

1. Poser `SITE_ACCESS_SERVICE_TOKEN` dans l'environnement de l'instance (Coolify), redéployer. `warmup.sh` le relit dans le conteneur à chaque cycle.
2. Écran Sécurité : cocher « Protection activée », saisir le mot de passe (8 caractères au moins).
3. **Vider tout cache partagé placé devant l'instance**, juste après l'activation : le CDN de Netlify, une règle de cache Cloudflare, tout relais qui garde des réponses. Les réponses publiques servies avant l'activation y restent lisibles sans mot de passe (jusqu'à 8 jours pour les données avec `stale-while-revalidate`, jusqu'à un an pour les tuiles de contours) : l'application ne peut pas vider un cache qu'elle ne tient pas. L'écran Sécurité le rappelle au moment de l'activation.
4. Vérifier (section suivante).

L'écran Sécurité relit la ligne avant de l'écrire. Si cette lecture échoue, il n'écrit rien et affiche une erreur : repartir du défaut ramènerait `version` à zéro et des cookies révoqués redeviendraient valides.

Changer le mot de passe incrémente `version` : chaque cookie existant devient `site_access_stale` et son porteur repasse par `/acces`. « Forcer la re-saisie » fait de même sans changer le mot de passe. Les robots ne sont pas touchés.

⚠️ **Coût sur une instance à barrière activée** : plus aucune réponse n'est servie par un cache partagé. Coût de performance accepté.

### Ce que la barrière dit aux caches

Barrière activée, toute réponse de donnée qui dépend d'un credential sort avec `Cache-Control: private` (sans `s-maxage`), `Vary: Cookie, Authorization` et les trois en-têtes que seuls les caches partagés lisent, posés à `no-store` : `CDN-Cache-Control`, `Cloudflare-CDN-Cache-Control`, `Netlify-CDN-Cache-Control`. Le refus (401) et l'état inconnu (503) les portent aussi. Les pages : le proxy pose les trois en-têtes et le `Vary` sur la page accordée et sur le renvoi vers `/acces` (ce dernier en `no-store`). Le `Cache-Control` d'une page reste celui de Next, privé et sans stockage pour une page dynamique. Les réponses de `/admin/*` et de `/api/admin/*` sortent toujours avec `Cache-Control: private, no-store` et les trois mêmes en-têtes, barrière activée ou non : le proxy les pose.

Deux limites, que le code ne lève pas :

- une règle de cache qui ignore les en-têtes de l'origine (durée forcée, « tout mettre en cache ») garde quand même la réponse. Sur une instance à barrière, exclure `/api/` et `/admin` de toute règle de ce genre, ou la faire dépendre de l'absence de cookie ;
- barrière désactivée, les réponses sont publiques et entrent dans les caches, c'est voulu. Elles n'en sortent qu'à l'expiration ou par la purge de l'étape 3.

⚠️ Portée process-local : sur plusieurs conteneurs, un changement met au plus 30 s à atteindre les autres. Une connexion sur `/acces` qui constate un état en retard l'invalide sur place.

## Essais du mot de passe

Le formulaire `/acces` admet dix essais par source et par fenêtre de quinze minutes. Au-delà, il répond « Trop d'essais » sans comparer le mot de passe. Un bon mot de passe remet le compteur de la source à zéro. Le compteur vit dans la ligne `acces_attempts` de `admin_config`, à côté de celui de la connexion admin (`login_attempts`), sous des clés qui ne sont jamais des adresses en clair.

- **Par source, sans fusible global.** Un plafond commun à toutes les sources fermerait `/acces` à tous les visiteurs sur les essais d'un seul. La force brute répartie sur beaucoup de sources n'est donc bornée que par le coût du haché : choisir un mot de passe long.
- **La source est celle du limiteur de connexion** ([adresse source des connexions](../configuration/env.md#adresse-source-des-connexions)). Derrière un relais, poser `SOURCE_ADDRESS_HEADER`, sinon tous les visiteurs du relais partagent une borne. Sans aucun en-tête d'adresse (poste de développement, hébergeur inconnu), aucune borne n'est appliquée.

## Vérifier

```bash
# Sans credential : 401, sans cache
curl -sI https://<instance>/api/especes/<cd_ref>/points/ | grep -iE '^HTTP|cache-control'
# Avec le badge (lu sans l'écrire dans l'historique du shell)
read -rs BADGE && curl -sI -H @<(printf 'Authorization: Bearer %s\n' "$BADGE") https://<instance>/api/especes/<cd_ref>/points/ | grep -iE '^HTTP|cache-control'
# La sonde reste ouverte
curl -sI https://<instance>/api/health/ | head -1
```

Attendu : 401 et `no-store`. 200 et `private` sans `s-maxage`. 200.
