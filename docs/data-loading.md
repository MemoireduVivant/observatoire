# Chargement des données de l'observatoire

Guide de référence interne. Uniquement des patterns tirés du code existant.

---

## Architecture générale

```
Composant React
  └─ useTerritoireData(type, code)  ←  orchestrateur principal
       └─ Promise.all([...])
            ├─ loadTerritoireSynthese()    →  /api/territoires/synthese
            ├─ loadTerritoirePheno()       →  /api/territoires/pheno
            ├─ loadTerritoireTaxonomie()   →  /api/territoires/taxonomie
            ├─ loadTerritoireStatuts()     →  /api/territoires/statuts
            └─ loadTerritoireStats()       →  /api/territoires/stats
```

> Les endpoints `calendar`, `funnel`, `pheno-annuel`, `points`, `badge`, `og` existent également mais sont appelés hors de ce `Promise.all` (composants avec chargement indépendant ou routes serveur). Voir le tableau complet ci-dessous.

Les composants ne font jamais de `fetch()` directement — ils passent toujours par les fonctions de `src/utils/csvLoader.ts`. Les composants avec chargement indépendant (`CalendarObservations`, `FunnelFraicheur`, etc.) appellent les fonctions loader depuis un `useEffect` local — ils ne font pas de `fetch()` brut.

---

## Tableau complet — endpoint → loader → hook → données

### Endpoints `/api/territoires/*` (pages territoire)

| Endpoint | Fonction loader | Hook consommateur | Type retourné |
|---|---|---|---|
| `GET /api/territoires/synthese?type=&code=` | `loadTerritoireSynthese(type, code, signal?)` | `useTerritoireData` | `SyntheseInsee[]` |
| `GET /api/territoires/pheno?type=&code=` | `loadTerritoirePheno(type, code, signal?)` | `useTerritoireData` | `PhenoMoisInsee[]` |
| `GET /api/territoires/taxonomie?type=&code=` | `loadTerritoireTaxonomie(type, code, signal?)` | `useTerritoireData` | `Taxonomie[]` |
| `GET /api/territoires/statuts?type=&code=` | `loadTerritoireStatuts(type, code, signal?)` | `useTerritoireData` | `{ listesRouges: ListeRouge[], statuts: Statut[] }` |
| `GET /api/territoires/stats?type=` | `loadTerritoireStats(type, signal?)` | `useTerritoireData` | `TerritoireStats[]` |
| `GET /api/territoires/calendar?type=&code=&metric=` | `loadTerritoireCalendar(type, code, metric?, signal?)` | `CalendarObservations` (useEffect local) | `CalendarDay[]` |
| `GET /api/territoires/funnel?type=&code=` | `loadTerritoireFunnel(type, code, signal?)` | `FunnelFraicheur` (useEffect local) | `FunnelData \| null` |
| `GET /api/territoires/pheno-annuel?type=&code=` | `loadTerritoirePhenoAnnuel(type, code, signal?)` | Composants phéno annuel | `{ an_obs, mois_obs, nb_obs }[]` |
| `GET /api/territoires/points?type=&code=` | — (fetch direct carte) | Composant carte | points GeoJSON |
| `GET /api/territoires/badge?type=&code=` | — (route serveur) | route Next.js image | PNG badge territoire |
| `GET /api/territoires/og?type=&code=` | — (route serveur) | route Next.js image | PNG OG image |
| `GET /api/territoires/tuiles/{z}/{x}/{y}/?type=&v=` (+ `accueil`, `se`, `zv`) | — (source vectorielle MapLibre, gabarit `gabaritTuiles`) | carte d'accueil (`Map.tsx`). Page territoire (`ObsMap`) et image d'export (`mapCapture`), sans `accueil` | tuile MVT, voir [Tuiles de contours](#tuiles-de-contours-apiterritoirestuiles) |
| `GET /api/territoires/tuiles/table/?type=&v=` | `chargerTableContours(type, v, signal?)` (`src/lib/data/tableContours.ts`) | carte d'accueil (`Map.tsx`) | `{ v, type, paliers: { min, max }, emprise: [o, s, e, n] \| null, zones: [{ id, code, nom, sans_obs? }] }` ; `null` sur le 404 `contours-absents`. Un nouvel essai sur toute autre erreur |
| `GET /api/territoires/tuiles/table/?type=&code=` | `chargerContourZone(type, code, signal?)` (`src/lib/data/tableContours.ts`) | page territoire (`ObsMap`), image d'export (`mapCapture`) | `{ v, type, paliers, zones: [zéro ou une entrée] }`, sans `emprise`. Rend `{ id, paliers, gabarit }` ou `null` (aucun contour) |
| `GET /api/territoires/bbox/?type=&code=` | — (fetch direct) | carte d'accueil (zoom et marqueur), page territoire (cadrage), `mapCapture` (exports) | `{ minLng, minLat, maxLng, maxLat, point? }`, voir [Tuiles de contours](#tuiles-de-contours-apiterritoirestuiles) |

### `code` obligatoire

Une route `/api/territoires/*` qui lit une zone (`synthese`, `pheno`, `pheno-annuel`, `statuts`, `taxonomie`) rend **400** sans `?code=` ou avec un code vide, avant toute requête. Son prédicat est `WHERE ${config.codeCol} = $1`, jamais `($1::text IS NULL OR …)` : sans code, ce prédicat lisait toute la VM du type, sous un cache public de 24 h (story `backlog-revue-demo`, constat B2-A-03). Tous les appelants passent la zone (`src/utils/csvLoader.ts`), page, comparaison, embed et PDF compris.

Le `netlify-vary` de `CACHE_AGGREGATES` ne liste que des paramètres lus par une route qui le porte : un paramètre listé sans être lu fabrique une clé CDN par valeur arbitraire. `limit` n'est lu que par `/api/especes/[cd_ref]/observations`, qui porte `CACHE_AGGREGATES_LIMITE`.

### Tuiles de contours (`/api/territoires/tuiles/*`)

Story `backlog-contours-3-route-tuiles` (cadrage `backlog-contours-cadrage.md`, D-C7, D-C8, D-C11). Deux routes lisent `vm('contours_paliers')` par `src/lib/tuilesContours.ts`.

⛔ **C'est le seul chemin des contours** depuis la story `backlog-contours-7-retrait` (D7-2) : la carte d'accueil, le contour de la page territoire et l'image d'export ne lisent que ces deux routes. Les routes GeoJSON d'affichage (`/api/communes/geojson`, `/api/territoires/geojson` et son `?detail=`, `/api/territoires/geojson/precise`), `src/utils/geojsonLoader.ts`, `usePreciseGeojson`, `geojsonDetail.ts`, `loadTerritoireGeoJSON` et les clés de store `communes`, `territoireGeoJSONCache` sont supprimés. Une instance sans la VM n'a **pas de contours** (voir « Sans la VM » ci-dessous). Le choroplèthe s'éteint toujours au zoom 11 (`CHOROPLETH_MAX_ZOOM`, D-C10).

- **La tuile** (`/tuiles/{z}/{x}/{y}/`) : couche `zones`, étendue 4 096, tampon 64, palier `z` de la VM. Elle ne porte que la géométrie et l'**identifiant entier** `id_tuile` (identifiant de feature MVT), aucune propriété : MapLibre peint un `feature-state` par identifiant numérique et deux codes texte de même image (`'01001'`, `'1001'`) se repeindraient (spike `backlog-contours-2`). Filtres de sélection des zones de l'accueil (présence, emprise `accueil`/`se`, zones vides `zv`), dans le `WHERE` ; ils étaient ceux de l'ancienne route `/api/territoires/geojson`, leurs tests vivent sur la tuile depuis la story 7 (D7-6). Le discriminant d'un type partagé (`pnr`, `rnn`) n'est envoyé que si la présence est dans le SQL : la tuile d'un PNR ou d'une RNN en zones vides sans emprise envoyait un paramètre non cité (`08P01`), corrigé par la story 7 (`sqlTuileContours`). Servie en clair : la compression est celle du proxy (Traefik, gzip activé par Coolify sur chaque application ; le CDN sur Netlify), jamais de la route. Depuis Next 15.5.16, une route ne peut plus poser `Content-Encoding` (incident du 2026-11-26, garde `aucuneCompressionParLesRoutes.test.ts`). Corps vide : aucune zone (ou `z` hors des paliers). `z`, `x`, `y` hors grille : 400 avant toute requête. Barre oblique finale, jamais `.pbf` (les E2E coupent `**/*.pbf`).
- **La table** (`/tuiles/table/`) : le dictionnaire `id` ↔ `code` ↔ `nom` (désambiguïsé comme l'était le GeoJSON) ↔ `sans_obs` de toutes les zones du type dans la VM, non filtré et les paliers de la VM (`minzoom`, `maxzoom` de la source). Le client la charge **avant** la première tuile. Servie en clair, comme la tuile : le proxy la compresse (table des communes d'une instance en service : 1,81 Mo brute, 420 Ko compressée). Une application sans compression au proxy la servirait brute.
- **La version `v`** : `versionTuiles()` (exportée pour la page, story 4) = dernière bascule servie (`ok` ou `inconclusive`) de `journal_bascule_vms` + `oid` de la VM, mémoïsée 60 s. À la version courante : `CACHE_TUILES` (`immutable`, un an). `v` absent ou périmé, aperçu, `se` en retard, `zv` en désaccord : l'état courant en `private, no-store`, jamais une erreur.
- **VM absente** (`42P01`, `42703`, ou type sans ligne) : **404** `{ reason: 'contours-absents' }`, `no-store` et `versionTuiles()` rend `null`, jamais un 500. Ce n'est plus un signal de repli (le chemin GeoJSON de D-C11 est retiré) : la carte n'a pas de contours.
- **`emprise`** (story `backlog-contours-4`, D4-12) : la boîte `[ouest, sud, est, nord]`, en degrés, des zones du type qui **portent des données** (`NOT sans_obs`), au palier min ; `null` si aucune. La carte d'accueil s'y cadre quand l'instance ne publie pas d'emprise (`cadrageEmprise ?? table.emprise`). Écart assumé avec l'ancien mode GeoJSON : en `zones_affichees = referentiel` sans emprise publiée, le cadre suit les zones observées, pas toutes les zones servies.

**Le consommateur : la carte d'accueil** (story `backlog-contours-4-carte-accueil-tuiles`, `src/components/Map.tsx`, module pur `src/lib/carte/contoursTuiles.ts`) :

- **Un seul chemin : des tuiles ou rien** (story `backlog-contours-7-retrait`, D7-4, D7-5). La page serveur (`src/app/territoires/page.tsx`) passe `versionTuiles` (dans un `try`, `null` sur toute erreur). Non nulle : la carte charge la table du type actif, puis pose les tuiles. Les tuiles sont demandées sous `table.v`, jamais sous la prop seule (une page servie avant une bascule).
- **Sans la VM** (D7-4) :
  - `versionTuiles = null` : aucune requête de table ni de tuile, carte sans contours (fond, points, sidebar, listes intacts), spinner éteint, **aucun `console.error` navigateur**. Le serveur de la page journalise par `signalerSansContours()` (`src/lib/tuilesContours.ts`) : « contours_paliers absente : carte d'accueil sans contours », au plus une fois par 60 s (fenêtre de mémoïsation de la version) ;
  - table en 404 `contours-absents` (VM disparue entre la page et la carte, ou type qu'elle ne sert pas) : carte sans contours pour ce type, en silence ;
  - table en autre erreur (503, réseau, forme illisible) : **un seul nouvel essai** après `DELAI_NOUVEL_ESSAI_TABLE_MS` (1 s, `src/lib/data/tableContours.ts`), annulé par le changement de type ou le démontage ; puis carte sans contours pour ce type et un `console.error` client nommé. L'échec n'entre pas dans le cache : le prochain changement de type ou montage redemande. Le 503 transitoire est le mode d'échec connu du pool à 5 ; le repli GeoJSON l'absorbait, le nouvel essai le remplace.
  - Dans les trois cas, le zoom minimal revient au réglage de l'admin (`min_zoom_accueil`).
- **Le gabarit** passe par `avecPreviewFetch` (le bac à sable voit son réglage d'emprise), puis reçoit l'origine de la page : MapLibre charge les tuiles dans son worker par `new Request(url)`, où un chemin relatif se résout contre l'adresse du worker, pas contre la page : une adresse `blob:`, où il lève, sous la 5 comme sous la 6 dès que le worker vient d'une autre origine (voir [Le worker de MapLibre](#le-worker-de-maplibre)).
- **Un seul écrivain de géométrie** (`poserContours`) et **une seule écriture d'états** (`reposerEtats` : choroplèthe `v`, sélection `selectionnee`, par l'identifiant entier de la table). Le protocole d'écriture du lot choroplèthe n'a plus de champ d'application : il ne valait qu'en mode GeoJSON, retiré.
- **Zoom et marqueur** d'une zone sélectionnée : `/api/territoires/bbox/`, une requête par sélection. Zoom minimal de la carte relevé au palier min de la table. Plus de géométrie précise au zoom (`usePreciseGeojson` retiré, story 7).
- **E2E sans base** : `withVersionTuiles(page)` (`e2e/README.md`).

**La table à un code** (story `backlog-contours-5-autres-surfaces`, D5-2) : `?code=` réduit la réponse à la zone de ce code, zéro ou une entrée, même forme **sans `emprise`** (non calculée : l'agrégat du type entier coûtait 150 ms sur une instance en service à chaque page et chaque image, pour un champ qu'aucune ne lit). Un code que la VM ne porte pas : `zones: []`, 200. Un type qu'elle ne sert pas : le 404 `contours-absents`. `code` en paramètre positionnel. `CACHE_TABLE_CONTOURS` (celle des tuiles, `code` en plus dans `netlify-vary`). Sans `code`, la table complète, inchangée.

**Les deux autres consommateurs : la page territoire et l'image d'export** (story `backlog-contours-5-autres-surfaces`), par le client `chargerContourZone` :

- **Demandée sans version** (D5-3) : la réponse, `no-store` et petite (~120 octets), porte la version courante, sous laquelle le gabarit est construit (`gabaritTuiles`, sans `accueil` : les zones qui portent des données publiques, le filtre de l'ancienne route `precise`). Les tuiles d'un type sont donc les mêmes URL pour toutes les pages et toutes les images, partagées en cache.
- **Sans contour** (D5-6, D7-4) : `chargerContourZone` rend `null`, jamais un repli. 404 `contours-absents` en silence (le cas des instances sans VM), `zones: []` ou zone `sans_obs` en silence ; toute autre erreur ou forme inattendue : `null` et un `console.error`. ⚠️ Le navigateur journalise lui-même le 404 dans ses outils de développement : ce n'est pas un `console.error` de l'application.
- **`ObsMap`** : pour tout type servi (D5-1), source vectorielle `zone-contours` et couches `zone-fill`, `zone-line` (identifiants et peinture de l'ancien chemin GeoJSON) filtrées sur `['id']`, sous les points, reposées sur chaque carte recréée par un changement de fond sans nouvelle requête (`poserContourZone`). Cadrage sur `/bbox/` pour tout type servi (D5-8), sauf si les points ou les mailles ont déjà cadré la carte. Sans contour : aucune couche de zone, la carte se cadre sur ses points (la source `zone-boundary` et son remplissage depuis le store sont retirés, story 7).
- **`mapCapture`** : source vectorielle `territoires`, trois couches aux identifiants et peintures d'avant, expressions sur `['id']`, ni bbox élargie ni route de géométrie. Une tuile en échec laisse un trou, l'image part ; toute autre erreur de carte fait échouer la capture, comme avant. Sans contour : l'image part sans couches de zone, cadrée sur la bbox (le repli `precise` est retiré, story 7).
- ⛔ **`maxzoom` de la source = palier max de la table** (D5-10) : MapLibre surzoome la tuile du palier max jusqu'au zoom 18 ; au-delà, il demanderait des tuiles vides et le contour disparaîtrait.
- **E2E sans base** : le mock de la table rend le 404 `contours-absents` sous `?code=` (`e2e/helpers/mock-api.ts`) : les pages territoire des E2E n'ont pas de contour (cadrage sur leurs points).

### Le worker de MapLibre

MapLibre lit les tuiles, les GeoJSON et les étiquettes dans un worker. Depuis la version 6, ce worker est un fichier à part (`maplibre-gl/dist/maplibre-gl-worker.mjs`), que MapLibre cherche à côté de son propre module, d'après `import.meta.url`. Le compilateur de Next remplace cette adresse par un chemin de fichier (`file://…`, le chemin de la machine de construction sous webpack, un chemin fabriqué `file:///ROOT/…` sous Turbopack depuis Next 16) : MapLibre renonce alors à son adresse par défaut et démarre le worker depuis une adresse vide, que le navigateur résout en l'adresse de la page. Le worker reçoit du HTML et n'exécute rien : la carte reste vide (fond uni, ni contours, ni points), sans autre signe que deux erreurs de la console, « Worker failed to load. Check that the worker URL is correct. » puis celle de l'écouteur `error` de la carte (relevées sur l'accueil sous `next dev`).

- **Le réglage** : `src/lib/carte/workerMaplibre.ts` appelle `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())` à son chargement. C'est la forme du guide de MapLibre, pour Turbopack (compilateur de Next 16) comme pour webpack : la construction émet le fichier dans `.next/static/media/maplibre-gl-worker.<empreinte>.mjs` et écrit ici son adresse servie. Une adresse calculée, un chemin relatif ou une variable ne seraient plus reconnus. Sous Turbopack, le fichier est émis tel quel (identique à l'octet au fichier du paquet) et le compilateur émet aussi les autres fichiers de `dist/` (`maplibre-gl.mjs`, les versions `-dev`, deux fichiers `-shared` vides, la feuille), environ 5 Mo, pour la table d'adresses du `new URL(…)` interne de MapLibre ; aucune page ne les demande (liste des requêtes de l'accueil sur la construction de production).
- **Qui l'importe** : tout fichier qui importe une valeur de `maplibre-gl`, juste après lui : `import '@/lib/carte/workerMaplibre'`. La porte de création des cartes (`src/lib/carte/creerCarte.ts`, voir [Une carte qui ne peut pas s'afficher](#une-carte-qui-ne-peut-pas-safficher)) en est, avec `Map.tsx`, `ObsMap.tsx`, `EspeceMap.tsx` et `ApercuFondCarte.tsx`, qui posent contrôles et marqueurs ; `RepartitionMondeMap.tsx` et `mapCapture.ts` n'en importent plus que des types. L'appel a lieu au chargement du module, donc avant la première carte, quelle que soit la page.
- **Ce qui le garde** : sans lui, rien ne rougit d'autre (la construction, le typage et les tests unitaires, qui simulent MapLibre, restent verts ; les autres specs ne regardent que le DOM, présent même sans worker). Sous Turbopack, une construction sans aucun import du module émet et cite quand même le worker (table d'adresses de MapLibre), mais la carte le démarre depuis l'adresse de la page : mesuré sur une copie d'essai, la sonde y rougit. Deux gardes et un contrôle. `src/lib/carte/__tests__/workerMaplibre.garde.test.ts` lit les fichiers de `src/` par l'arbre syntaxique de TypeScript : tout fichier qui importe une valeur de `maplibre-gl` importe aussi le module, aucun n'importe un sous-chemin JavaScript du paquet (une seconde copie de MapLibre, sans adresse de worker) et le module garde sa forme exacte. La sonde `e2e/carte-worker-maplibre.spec.ts`, dans Chromium sous `next dev`, sur l'accueil et sur une fiche espèce : un worker démarre depuis `/_next/static/media/maplibre-gl-worker.<empreinte>.mjs`, aucun depuis une autre adresse et le code de MapLibre y a tourné (il y pose `self.worker`). Les workers forment une réserve partagée par toutes les cartes d'une page : la sonde lit ceux de la page. Elle ne vérifie ni le dessin, ni les quatre autres constructeurs ; elle tourne aussi contre `next start` (Playwright réutilise un serveur qui écoute à `PLAYWRIGHT_BASE_URL`), ce qui a été fait à la main sur la construction de production de Next 16, jamais en CI (item `SONDE-WORKER-HORS-CONSTRUCTION-DE-PRODUCTION` du travail différé, fermé en partie). Le contrôle : `scripts/verifier-worker-construction.mjs`, dernière étape de `build:prod`, arrête la construction si `.next/static/media/` n'a pas de `maplibre-gl-worker.<empreinte>.mjs` ou si aucun morceau de `static/chunks/` ne le cite ; il ne voit pas un import oublié du module (voir ci-dessus), c'est le rôle de la garde statique.
- **Service et poids** : le fichier du worker est un fichier statique, servi hors de la barrière d'accès comme tout `_next/static`. Servi de la même origine que la page, il démarre depuis son adresse ; d'une autre origine (un préfixe d'actifs vers un autre domaine), MapLibre l'enveloppe dans une adresse `blob:`. Poids mesurés sur la construction de production de Next 16, compressés par `gzip` au niveau par défaut (l'hébergeur peut compresser autrement) : 159,9 Ko pour le worker, chargés à la première carte d'une page en plus des 297,0 Ko du morceau principal, soit 456,9 Ko (455,2 Ko sous Next 15 et webpack, qui réécrivait le worker ; 272,7 Ko sous MapLibre 5, qui embarquait son worker).
- **Simulations** : les tests qui simulent `maplibre-gl` rendent ses exports nommés et `setWorkerUrl` (la 6 n'a plus d'export par défaut ; le code l'importe en espace de noms, `import * as maplibregl`). Sous vitest, `new URL('maplibre-gl/…', import.meta.url)` se résout comme un chemin relatif : un test unitaire du module ne prouverait rien, la preuve est la construction et la sonde.
- **WebGL2** : la 6 l'exige ; sans lui, le constructeur de la carte lève `GPUInitializationError`. La porte de création l'attrape (section suivante).

### Une carte qui ne peut pas s'afficher

Un navigateur qui ne peut pas dessiner (WebGL coupé, appareil limité à WebGL1 sous la 6) fait lever le constructeur de MapLibre. Sans WebGL du tout, la 5 levait déjà. Avant la porte ci-dessous, la levée remplaçait toute la page par « Une erreur s'est produite » (accueil, fiche territoire, admin) ou faisait tomber la carte dans le repli des graphiques (fiche espèce).

- **La porte unique** : toute carte est créée par `creerCarte(options)` (`src/lib/carte/creerCarte.ts`), qui appelle le constructeur dans un `try` et rend `null` s'il lève, quelle que soit l'erreur, avec une ligne `console.error` (gardée par `remove-debug-logs.js`). Garde : `src/lib/carte/__tests__/creerCarte.garde.test.ts` lit `src/` par l'arbre syntaxique de TypeScript et refuse, hors de la porte, tout `new` d'un `Map` importé statiquement de `maplibre-gl` (espace de noms, import par défaut ou nommé, renommage compris). Un import dynamique, un `require`, une destructuration ou un ré-export lui échapperaient ; aucun n'existe dans `src/`.
- **Le message** : sans carte, la surface pose un état « indisponible » et rend `CarteIndisponible` (`src/components/carte/`) par-dessus son conteneur, qui reste monté (MapLibre le remet propre quand le dessin manque) et que le message décrit (`aria-describedby`). En panne, le cadre ne garde que le conteneur et le message : ni légende, ni voile, ni contrôles ; carte créée, rien n'est ajouté au DOM. Deux causes et leurs textes, dans un seul module (`carteIndisponibleTextes.ts`) : `navigateur` (« Cette carte ne peut pas s'afficher dans votre navigateur. Le relancer, ou en ouvrir un autre, règle souvent le problème. ») et `chargement` (« La carte n'a pas pu se charger. Rechargez la page. ») ; l'aperçu d'un fond dans l'admin a ses propres textes pour les deux, sans « rechargez la page », qui ferait perdre le fond en cours de saisie et son conteneur, qui est aussi son cadre, passe de `role="img"` à `role="group"` en panne (les enfants d'une image ne sont pas lus). Aucun bouton : relancer la page ne rend pas le dessin au navigateur. Sous la fiche espèce, le message prend le pas sur les panneaux d'erreur existants, qui gardent leurs autres causes. La carte des observations retente sa création au changement de fond ; seule une création réussie lève la cause `navigateur`. La capture de la carte vivante pour l'export rend `null` quand le cadre porte le message. L'export (`mapCapture.ts`) rejette sans minuterie armée ; ses appelants gardent leur avertissement.
- **L'échec du worker** : un fichier du worker introuvable (page restée ouverte pendant une mise à jour du site) fait émettre à la carte une erreur sans classe à elle, reconnue par son libellé, « Worker failed to load » (`estEchecDuWorker`, `src/lib/carte/echecDuWorker.ts`, sans import de MapLibre). `chargerStyleFond` la laisse passer, sans repli sur le style embarqué (qui dépend lui aussi du worker) ni marque de reprise ; les cinq cartes affichées posent `chargement`. La perte du contexte de dessin après la création n'est pas traitée (`CONTEXTE-PERDU-APRES-CREATION`). `echecDuWorker.test.ts` relit le libellé dans `dist/maplibre-gl.mjs`, le fichier servi : une montée qui le reformule le fait rougir. Limite, lue dans le code de MapLibre et non mesurée : la réserve de workers est partagée par la page et une carte créée après l'échec ne reçoit pas l'erreur déjà émise (item `WORKER-ECHEC-CARTES-SUIVANTES` du travail différé).
- **Preuves** : tests unitaires des cinq cartes, constructeur qui lève et worker qui échoue (`src/components/carte/__tests__/carteIndisponible.*.test.tsx`, simulation propre à ces fichiers) ; trois specs dans Chromium sous `next dev`, chacune vérifiant d'abord dans la page que l'option a mordu : `e2e/carte-sans-webgl.spec.ts` (`--disable-webgl` : accueil, fiche territoire, carte d'occurrence, répartition mondiale), `e2e/carte-webgl1-seulement.spec.ts` (`--disable-webgl2` : accueil), `e2e/carte-worker-refuse.spec.ts` (fichier du worker refusé : accueil). Trois fichiers parce que Playwright ne pose les options de lancement du navigateur qu'en tête de fichier, jamais dans un `describe`.

### La boîte d'une zone (`/api/territoires/bbox/`)

`{ minLng, minLat, maxLng, maxLat }` par `ST_Extent` en 4326, plus **`point: [lng, lat]`** (story `backlog-contours-4`, D4-11) : `ST_PointOnSurface` de l'union des géométries de la zone, calculé en 2154 puis transformé, toujours **dans** la zone même concave (la moyenne des sommets du premier anneau ne l'était pas). Un type historique lit `ref_geo.l_areas`. Un type **générique** lit le zonage publié (`diffusion.zonage_zone`, `code_source` = `areaTypeCode`), comme `geom_simplified`. 400 sans `code`, 404 zone introuvable, 503 coupure nommée, `withSiteAccess`. `CACHE_GEOMETRIES` (`src/lib/cacheHeaders.ts`) ne sert plus que cette route depuis le retrait des routes GeoJSON : `netlify-vary: query=type|code` (D7-8. Le constat du cadrage §6, « `CACHE_GEOMETRIES` ne porte pas `zv` », est clos).

### Endpoints `/api/communes/*` (page d'accueil uniquement)

Les contours de la carte d'accueil viennent des tuiles (voir ci-dessus). `/api/communes/geojson` est supprimée depuis la story `backlog-contours-7-retrait`.

| Endpoint | Fonction loader | Consommateur | Type retourné |
|---|---|---|---|
| `GET /api/communes/stats` | `loadCommunesStats(signal?)` | Page d'accueil | `CommuneStats[]` |

### Données héritage

Les chargeurs `loadSyntheseInsee`, `loadPhenoMoisInsee`, `loadTaxonomie`, `loadListesRouges` et `loadStatuts` et leurs routes `/api/data/{synthese,phenologie,taxonomie,statuts}`, n'avaient plus d'appelant : supprimés par la story `backlog-revue-demo` (2026-10-20, constat B2-A-02). Sans `?insee=`, chacune lisait toute la VM communale, sans limite ni cache. Les pages territoire, communes comprises, chargent par `/api/territoires/*?type=&code=`.

---

## Pattern `Promise.all` dans `useTerritoireData`

```ts
const [
  syntheseData,
  phenoData,
  taxonomieData,
  statutsPayload,
  statsData,
] = await Promise.all([
  loadTerritoireSynthese(type, code, signal),
  loadTerritoirePheno(type, code, signal),
  loadTerritoireTaxonomie(type, code, signal),
  loadTerritoireStatuts(type, code, signal),
  statsPromise,  // lancé en premier pour afficher le nom de zone au plus tôt
])
```

`statsPromise` est démarré avant le `Promise.all` pour afficher le nom de la zone dès que possible dans l'écran de chargement.

---

## Pattern `AbortController` — chargement annulable

Utilisé dans `useTerritoireData` et dans tout composant chargeant ses données indépendamment (ex: `CalendarObservations`).

```ts
const controller = new AbortController()
const { signal } = controller

// Lancer les requêtes avec le signal
const data = await loadTerritoireSynthese(type, code, signal)

// Guard : ignorer le résultat si la requête a été annulée
if (signal.aborted) return

// Cleanup au démontage du composant ou changement de deps
return () => { controller.abort() }
```

**Pour les composants avec état local** (AbortController via `useRef`) :

```ts
const abortRef = useRef<AbortController | null>(null)

useEffect(() => {
  abortRef.current?.abort()
  const controller = new AbortController()
  abortRef.current = controller
  setLoading(true)

  loadTerritoireCalendar(type, code, metric, controller.signal)
    .then(result => {
      if (!controller.signal.aborted) {
        setData(result)
        setLoading(false)
      }
    })
    .catch(err => {
      if (!controller.signal.aborted) {
        setData([])
        setLoading(false)
      }
    })

  return () => controller.abort()
}, [type, code, metric])
```

---

## Conventions de nommage des loaders

| Préfixe | Portée | Exemple |
|---|---|---|
| `loadTerritoire*` | Pages territoire (`?type=&code=`) | `loadTerritoireSynthese` |
| `loadCommunes*` | Page d'accueil (stats globales) | `loadCommunesStats` |
| `load*` sans préfixe | Données héritage CSV | `loadSyntheseInsee` |

---

## Règle `force-dynamic` — toutes les routes API

```ts
// En tête de chaque src/app/api/**/route.ts
export const dynamic = 'force-dynamic'
```

Obligatoire pour désactiver le cache statique Next.js et garantir une connexion PostgreSQL fraîche à chaque requête.

---

## État de processus : le pool et les caches en mémoire

Sous Next 16, un même processus serveur charge **plusieurs copies d'un même module** : une pour les routes API, une pour les pages et les actions serveur, une pour le proxy. Mesuré sur une construction de production servie par `next start` : une route, une page et le proxy qui importent le même module y lisent trois valeurs différentes d'une constante tirée au chargement. Sous l'ancien compilateur (webpack), routes et pages n'en avaient qu'une.

Une variable de module (`let cache = null`) existe donc une fois par copie. Deux effets, sans aucun test rouge ni message : un pool `pg` par copie (deux ou trois pools de `POOL_MAX` connexions là où `db.ts` en promet un) et une invalidation qui n'atteint que la copie qui l'appelle. Un réglage enregistré par `POST /api/admin/config` vidait le cache des routes, pas celui que lisent les pages. La barrière d'accès changée par une action serveur vidait le cache des pages, pas celui des routes.

**La règle** : tout état que le serveur garde en mémoire passe par `etatProcessus(cle, creer)` ([`src/lib/etatProcessus.ts`](../src/lib/etatProcessus.ts)), qui le range dans le processus et non dans le module. Une clé par module, écrite en texte littéral.

```ts
const memoire = etatProcessus('appMode', () => ({
  appModeCache: null as { value: AppMode; expiry: number } | null,
}))
// lecture et écriture par `memoire.appModeCache`, plus jamais par un `let`
```

- **Qui y est** : le pool, ses cumuls et son instrumentation (`db.ts`, posée par la seule copie qui crée le pool) et les caches à durée de vie des résolveurs serveur (`appMode`, `betaFeatures`, `siteAccessEtat`, `perimetreRegnes`, `seuilEmprise`, `zonesAfficheesServeur`, `territoireConfigServeur`, `analyticsConfig`, `grilleMaillesServeur`, `tuilesContours`, `embed/embedConfig`, la configuration des fiches dans `adminConfig`, le mémo de `analytics/rollupRunner`).
- **Ce que cela ne change pas** : entre deux processus (plusieurs conteneurs, fonctions Netlify), chacun garde son état et la borne reste la durée de vie du cache (30 s le plus souvent). `unstable_cache` et `revalidateTag` ne sont pas concernés (leur registre d'étiquettes est déjà commun), ni `cache()` de React (par requête), ni le code du navigateur.
- **Ce qui le garde** : `src/lib/__tests__/etatProcessus.garde.test.ts` refuse toute variable de module (`let`, `var`) dans un fichier qui importe `@/lib/db`, tout second `new Pool`, toute clé réemployée ; valve `etat-processus-exempt: <raison>` au-dessus de la déclaration. `src/lib/__tests__/etatProcessus.test.ts` charge deux copies d'un module et vérifie qu'elles partagent le pool et qu'une invalidation faite dans l'une atteint l'autre.
- **Dans les tests** : `vi.resetModules()` vide aussi cet état (`src/test/setup.ts`), comme quand il vivait dans le module. Pour deux copies vivantes d'un module, `rechargerLesModulesSeuls()` de `src/test/copiesDeModule.ts`.

---

## `Response.json` vs `NextResponse.json` — équivalents fonctionnels

Les deux helpers produisent un payload runtime identique avec l'App Router de Next.js : `NextResponse.json(...)` et `Response.json(...)` sont strictement équivalents pour les routes API serverless. Le repo accepte les deux indifféremment :

- ~25 routes `territoires/*` + `data/*` + `communes/*` utilisent `NextResponse.json` (pattern initial)
- ~7 routes `admin/*` utilisent `Response.json` (alignement standard Web Fetch API)

Décision R4 (2026-04-30) : pas d'unification massive. L'écart est cosmétique, le bénéfice perf/lisibilité est nul. Une story future post-v0.1.0 (R6 qualité technique conditionnelle ou hardening) pourra absorber l'unification si feedback opérateur justifie. Pour l'instant : utiliser indifféremment l'un ou l'autre lors de l'ajout de nouvelles routes.

---

## Couche `src/lib/data/*` (extraction R5 — 2026-04-30)

Depuis la story R5, les fetches inline des composants UI sont extraits dans une couche dédiée `src/lib/data/`. Le hub historique `src/utils/csvLoader.ts` reste en place (60+ imports, marqué `@deprecated` jsdoc — Option B AC8 statu quo). Les nouveaux modules sont organisés par domaine fonctionnel :

| Module | Rôle | Endpoints |
|---|---|---|
| `src/lib/data/_fetchApi.ts` | Helper interne `fetchApi<T>(path, signal?)` — fetch + status check + JSON parse + throw structuré. Privé module data/ (préfixe `_`). | — |
| `src/lib/data/admin.ts` | Loaders config admin auth-gated (CSRF X-Requested-With sur POST/PUT) | `/api/admin/config`, `/api/admin/stat-info`, `/api/admin/reset/` ; `loadStyleCartePublie` lit `/api/choropleth-ui/` NON décorée (rideau R4) |
| `src/lib/data/choropleth.ts` | Loaders cascade taxo + données choroplèthe (endpoint public + auth lectures) | `/api/choropleth-ui`, `/api/territoires/taxo-groups`, `/api/territoires/stats`, `/api/territoires/choropleth` |
| `src/lib/data/share.ts` | Loaders export/partage (silent-null sur !ok pour best-effort UI) | `/api/site-info`, `/api/share/image`, `/api/territoires/gpkg` |
| `src/lib/data/home.ts` | Loaders home page (KPIs globaux) | `/api/data/global-stats` |

### Pattern POST mutation admin (CSRF)

Les routes admin sont protégées par `requireCsrfHeader()` (cf. `src/lib/csrf.ts`, story 4-5-1) — header `X-Requested-With: XMLHttpRequest` **obligatoire** pour bypass. Le helper interne dans `admin.ts` factorise ce pattern :

```ts
async function postAdminMutation(path: string, body: unknown): Promise<void> {
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Erreur ${res.status}`)
}
```

`saveChoroplethAdminConfig` (un `PUT` par ligne vers `/api/admin/choropleth-config`) a été retirée par la story `backlog-admin-05` : le style de la carte est la clé `choropleth_style`, écrite par `useAdminConfig.save` ([choropleth-style.md](admin-config/choropleth-style.md)).

### Convention `signal` en dernier paramètre

Tous les loaders GET respectent la signature uniforme `loadX(...params, signal?: AbortSignal): Promise<T>`. Le composant consommateur gère le catch `if (err.name !== 'AbortError') ...`.

Les loaders POST mutation (saveStatInfo, saveChoroplethAdminConfig, uploadShareImage, resetAdminConfig) **n'acceptent pas** de signal — les mutations sont rarement annulables.

---

## Ajouter un nouvel endpoint — en 4 étapes

1. **Route** : créer `src/app/api/territoires/mon-endpoint/route.ts`
   - Déclarer `export const dynamic = 'force-dynamic'`
   - Résoudre la VM via `getTerritoireConfig(type)` (jamais interpoler `?type=`)
   - **Appliquer le périmètre taxonomique du tenant** dès que la requête touche des taxons : `getPerimetreRegnes(await getPerimetrePrevisualise())` + `sqlFiltreRegne(alias, $N, perimetre)` (ou `sqlPerimetreRegne` si la requête n'a pas déjà la double jointure TaxRef) — cf. [périmètre de règnes](#périmètre-de-règnes-perimetre_regnes) ci-dessous
   - **Une route qui lit des observations** (un point, une ligne de liste, granularité `fine` à la barrière d'accès ; ou un compte au jour, à la maille, story `backlog-sensibilite-5b`) les lit par l'accesseur `src/lib/sensibilite/lectureObservations.ts`, jamais par `gn_synthese` ni en nommant la couche elle-même : seul le grain `precis` s'y dessine et une couche absente rend un 503 nommé (garde `diffusionCablage.test.ts`, voir [la couche de diffusion](diffusion/couche.md#lecteurs-fins))
2. **Loader** : ajouter `export async function loadTerritoireMonEndpoint(type, code, signal?)` dans `src/utils/csvLoader.ts`
3. **Hook** : ajouter l'appel dans le `Promise.all` de `useTerritoireData.ts`
4. **Composant** : consommer la donnée depuis le store (via `useTerritoireData`) ou depuis un `useEffect` local (pattern chargement indépendant — voir section AbortController ci-dessus)

Pas de loader nécessaire pour les routes internes (badges, OG images, bbox).

## Périmètre de règnes (`perimetre_regnes`)

Une instance peut restreindre les **règnes** qu'elle expose (une instance faune et une instance flore sont servies par le même code). Le réglage vit dans `admin_config['perimetre_regnes']`, se fait depuis `/admin` et **par défaut ne filtre rien**.

Toute requête qui remonte des taxons doit l'appliquer, sinon elle sert des observations que le reste de l'application ignore — et cet écart ne casse rien de visible :

```typescript
import { getPerimetreRegnes, sqlFiltreRegne } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise } from '@/lib/adminConfigEffective'

// Jamais un appel nu : le périmètre est prévisualisable par le bac à sable (garde admin-04b).
const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
// $N = prochain paramètre positionnel libre chez l'appelant.
// Une VM porte `regne` (celui du taxon de référence) : l'alias est celui de la VM.
const { clause, params } = sqlFiltreRegne('v', 2, perimetre)

await pool.query(
  `SELECT v.group2_inpn, SUM(v.nb_obs)::bigint AS nb_obs
     FROM ${vm('observatoire_commune')} v
    WHERE v.insee = $1${clause}
    GROUP BY 1`,
  [insee, ...params],
)
```

Une route qui lit des observations (points, liste, calendrier, comptes de mailles, journalier) n'écrit pas ce SQL : l'accesseur de la couche (`lectureObservations.ts`) reçoit le même `perimetre` en argument et pose la clause lui-même. Aucune route ne lit la source (INV-012).

- Sur une requête qui joint TaxRef, le filtre porte **toujours** sur le taxon de RÉFÉRENCE (`tref`), jamais sur le `cd_nom` saisi : un synonyme pur n'a pas ses colonnes taxonomiques renseignées.
- Périmètre libre ⇒ `clause` et `params` **vides** ⇒ SQL byte-identique à avant, aucun plan d'exécution touché.
- Requête **sans** double jointure TaxRef ⇒ `sqlPerimetreRegne(N, perimetre)`, qui rend aussi le bloc `joins` (jointures 1:1, cardinalité inchangée).
- Les routes de données **taxon** n'ont rien à faire : `getTaxonLbNom` filtre déjà et `perimetreSupra` en dépend ⇒ un taxon hors périmètre rend `null` et la route sert son payload vide.
- Une garde statique (`src/lib/__tests__/perimetreRegnesCablage.test.ts`) refuse tout appel `diffusion('obs_diffusion' | 'obs_zone_publique')` dans un fichier qui n'applique aucun des deux helpers et toute lecture de `gn_synthese` (zéro site depuis la story `backlog-sensibilite-5b`, sans valve).

Contrat complet (défaut libre, fail-open sur le statu quo, `[]` = aucun filtre) : [docs/admin-config/perimetre-regnes.md](admin-config/perimetre-regnes.md).

## Périmètre de la fiche espèce (`sse=1`)

Story `backlog-fiche-espece-perimetre-sous-especes`. Sur une espèce qui a au moins une sous-espèce observée sur le territoire (l'identité le déclare : `perimetre_espece.nb_sous_especes`, lu sur le catalogue), le visiteur choisit « Espèce seule » (défaut, fiche inchangée) ou « Avec ses sous-espèces ». Le choix vit dans le store de fiche (axe `perimetreEspece`) et se comporte comme un filtre : pastille dans la barre, « Tout effacer », lien « Vue filtrée » (`sse=1`), absent du lien « Fiche complète ».

- **Il change la matière, il ne restreint rien.** `useFichePerimetreEspece`, monté sous le store dans `FicheEspeceCorps` (`FicheEspeceContent.tsx`), remplace D'UN BLOC `stats`, `territoires`, `journalier` et `observations` par leur version `sse=1` quand tous sont arrivés ; avant, la ronde 1 reste affichée. La carte et le re-fetch dégradé lisent le périmètre AFFICHÉ (`perimetreAffiche`), jamais le choix brut : aucun KPI du groupe sous une courbe de l'espèce. Verrou : `src/hooks/__tests__/useFichePerimetreEspece.test.tsx`.
- **Le bandeau « Vue filtrée » lit `vueSousEnsemble`**, pas `isFicheFilterUserEmpty` : le choix seul montre un ensemble plus grand, pas un sous-ensemble. La garde `donneesLimitees` se lit alors sur le KPI du périmètre actif.
- **Le groupe est résolu serveur** (`src/lib/fiches/groupeEspece.ts`, catalogue `cd_ref_sp`, périmètre de règnes appliqué), jamais reçu du client. Groupe de taille 1 (défaut, sous-espèce, espèce sans sous-espèce) ⇒ SQL byte-identique ; sinon `cd_ref = ANY($1::int[])` (`predicatPerimetre`), jamais `cd_ref_sp = $1` (non indexé, absent de deux VM).
- **Chaque route de `src/app/api/especes/[cd_ref]/` déclare si elle honore `sse`** (`honore` / `exempt` avec valve `perimetre-espece-exempt: <raison>`) : garde `src/lib/__tests__/perimetreEspeceCablage.test.ts`. `sse` figure dans `CACHE_AGGREGATES` et `VARY_FILTRES_FICHE` (garde `cacheVaryCablage.test.ts`).
- **Bloc « Observations »** : choix segmenté + une pastille par `cd_ref` du groupe, chiffres sous les filtres courants via la source de comptage (`pastillesPerimetreEspece`) ; flux `GET /api/especes/[cd_ref]/obs-distinctes/?sse=1` (observations distinctes sans lieu, somme de zone avec `lieu`/`type_lieu` : exacte sous un lieu, somme des zones sous plusieurs lieux d'un type, voir [docs/routing-fiches.md](routing-fiches.md#lieu-de-la-fiche--un-ou-plusieurs-lieux-dun-même-type)). En mode groupe, la matière distincte de la fiche est le repli de ce même flux : somme des pastilles = KPI.

## Surcouche de l'accueil Espèce (`POST /api/especes/surcouche`)

Story `backlog-filtres-especes-7-surcouche-observations`. Le catalogue de `/especes` n'a ni temps ni lieu : sous un filtre d'années, de mois ou de lieux, ses comptes seraient des totaux toutes périodes. La surcouche rend les comptes de l'état demandé et le client les substitue à ceux du catalogue.

- **Déclenchement** : les filtres d'observation vivent dans le store (`selectedObservationEspeces`) et dans l'adresse (`annee_min`, `annee_max`, `mois`, `type_lieu` + `lieu`). Sans aucun de ces axes, aucune requête ne part et l'accueil lit le catalogue comme avant. À l'arrivée, chaque axe n'est retenu que si l'admin active son entrée (`annees`, `mois`, `lieu` de `filters_config_arbre`).
- **Corps** `{ annee_min?, annee_max?, mois?[], type_lieu?, lieux?[] }`, normalisé côté client (`corpsSurcouche`, ordre des mois et des lieux indifférent) et validé côté serveur (`analyserCorpsSurcouche` : 400 hors domaine, 400 sans axe, 413 au-delà de 8 Ko). `type_lieu` passe par `getTerritoireConfig` ; codes, bornes, mois et `typeVal` en paramètres positionnels.
- **Forme du compte** (Q3, option A) : sans lieu, observations distinctes (`observatoire_espece_temporel` jointe au catalogue, exactes) ; un lieu, somme de la VM de zone (exacte) ; plusieurs lieux, somme des zones, signalée (`somme_lieux`) et mentionnée à l'écran. Builders au point de passage `src/lib/fiches/comptageObsDistinctes.ts` (INV-009). `nb_communes` n'existe que sous lieu communal (`COUNT(DISTINCT insee)`, par `cd_ref` et par groupe espèce + sous-espèces en un `GROUPING SETS`), `null` sinon.
- **Réponse** compacte : `{ lignes: [[cd_ref, cd_ref_sp, nb_obs, nb_communes]], groupes: [[cd_ref_sp, nb_communes]], somme_lieux }`, `Cache-Control: private, no-store`. Périmètre de règnes appliqué (`sqlFiltreRegne`).
- **Échec** : VM absente (`42P01`/`42703`) ⇒ 503 `indisponible` ; délai (plafond 5 s) ⇒ 503 `delai`. Pas de repli live : lire `observatoire_commune` sans lieu gonfle de 24 % en 1,2 à 7,9 s, dédoublonner depuis la synthèse coûte 44 à 92 s (story 0). Le client signale alors le filtre comme non appliqué.
- **Client** : `useSurcoucheObservations` (anti-rebond 300 ms, requête partagée entre les montages de la page, annulation de l'état quitté, cache de 8 états cloisonné par preview) et `useCatalogueObservations`, qui rend `catalogue` (domaines) et `catalogueObs` (comptes) côte à côte. ⛔ Tout compte affiché lit `catalogueObs` (INV-010, garde `surcoucheCablage.test.ts`). La jointure (`appliquerSurcouche`) retire les espèces absentes et remplace les comptes ; sur le catalogue replié, une ligne d'espèce reçoit le total de son groupe.
- **Mesuré sur une instance en service** (2026-10-01, `EXPLAIN ANALYZE`, périmètre Animalia) : 41 ms (mois = 5 sans lieu, 6 557 taxons, 732 409 observations, égal au compte exact de la story 0), 89 ms (années ≥ 2015 sans lieu), 14 ms (5 communes et mois = 5), 38 ms (2 EPCI), 39 ms (1 PNR).
