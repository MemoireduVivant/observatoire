# Tests E2E Playwright de l'observatoire

Suite de tests end-to-end couvrant les flows utilisateur clés de l'observatoire :
home page, fiche territoire, comparaison, dashboards Epic 3, responsive mobile,
audit a11y axe-core, fiches espèce/taxon (Epic 8-9). La suite tourne **sans base
de données** (mocks `page.route` + bypass serveur signé) et est exécutée **en CI**
sur chaque push/PR du dépôt de travail (son flux E2E n'est pas publié).

## Lancer la suite

```bash
# Suite complète (chromium headless)
npx playwright test

# Spec unique
npx playwright test home.spec.ts

# Mode UI (debug visuel)
npx playwright test --ui

# Lister les tests sans les exécuter
npx playwright test --list

# Rapport HTML après run
npx playwright show-report
```

## Stratégie de mock

### Routes API mockées via `mockTerritoireAPIs(page, type, code)`

Helper colocalisé dans [helpers/mock-api.ts](helpers/mock-api.ts). Couvre :

| Route | Mock | Note |
|---|---|---|
| `/api/data/global-stats` | `MOCK_GLOBAL_STATS` (125 000 obs / 1 850 esp) | URL filter (ignore query) |
| `/api/communes/stats` | `[MOCK_COMMUNE]` | Abbeville 80001 |
| `/api/territoires/stats` | `MOCK_TERRITOIRE_STATS` | Marais de la Somme FR220080001 |
| `/api/territoires/synthese` | `MOCK_SYNTHESE` | 2 obs (Turdus + Passer) |
| `/api/territoires/pheno` | `MOCK_PHENO` | mai/juin |
| `/api/territoires/pheno-annuel` | `MOCK_PHENO_ANNUEL` | 2021-2023 |
| `/api/territoires/taxonomie` | `MOCK_TAXONOMIE` | 2 espèces Passereaux |
| `/api/territoires/statuts` | `MOCK_STATUTS` | LR Europe LC sur Turdus |
| `/api/territoires/{calendar,funnel,points,badge,choropleth,geodata,taxo-groups}` | réponses minimales (vide) | éviter 404/hang |
| `/api/territoires/bbox` | `MOCK_BBOX` (`{ minLng, minLat, maxLng, maxLat, point }`) | le contrat de la route (story `backlog-contours-4`, D4-11). Accueil et fiche territoire |
| `/api/territoires/tuiles/table` | `tableContoursMock(type, v)`. Sous `?code=`, le 404 `contours-absents` | Abbeville 80001, Warluzel 62879 `sans_obs` pour `com`, vide sinon (story `backlog-contours-4`). La table à un code rend toujours le 404 : page territoire et image d'export E2E sans contour (story `backlog-contours-7-retrait`, D7-4) |
| `/api/territoires/tuiles/{z}/{x}/{y}/` | 200, corps vide, `application/vnd.mapbox-vector-tile` | tout chemin sous `tuiles/` sauf la table. Une tuile sans feature |
| `*api.maptiler.com/*`, `*.pbf` | abort | pas de tuiles cartographiques |

**Carte d'accueil en tuiles** (story `backlog-contours-4`) : sans base, la page sert une version `null` et la
carte n'a **pas de contours** : aucune requête de table ni de tuile, aucune erreur de console (story
`backlog-contours-7-retrait`, D7-4. Le chemin GeoJSON et son mock `/api/communes/geojson` sont retirés).
Aucune spec ne lit une zone de la carte (relevé de la story 7) : la plupart tournent sans version. Pour
poser des contours en tuiles, appeler `withVersionTuiles(page)` avant `page.goto` : il pose le cookie signé du bypass (`obs_e2e_bypass`) et `obs_e2e_version_tuiles`, que
`versionTuilesE2E` (`src/lib/e2eBypass.ts`) ne lit que si la signature est valide. Il exige
`OBS_E2E_BYPASS_SECRET`, comme `withFicheBypass`. Spec : `e2e/accueil-contours-tuiles.spec.ts`.

**Données fixtures** : zone ZNIEFF `FR220080001` "Marais de la Somme", commune `80001` "Abbeville".
KPI globaux : `{ totalObs: 125_000, totalEsp: 1_850 }`.

**Multi-tenant Coolify** : les mocks sont indépendants de `DB_SCHEMA` (web/mdv) — la
suite Playwright tape les routes Next.js, pas la DB. Cf. `vm()` dans [src/lib/dbSchema.ts](../src/lib/dbSchema.ts).

### Override admin config server-side via `withCleanPreview()`

L'admin config (`stats_config`, `territories_config`, etc.) est chargé **server-side**
par `getAdminConfigCached()` dans `page.tsx` — `page.route()` Playwright ne peut PAS
intercepter cet appel (server-only).

Solution : passer `?preview=<base64>` à l'URL. Le pipeline `parsePreviewParam`
([src/lib/parsePreviewParam.ts](../src/lib/parsePreviewParam.ts)) décode → spread
sur `DEFAULT_ADMIN_CONFIG`. Avec `stats_config: []` + `territories_config: []`,
l'app retombe sur les defaults du registre.

```typescript
import { withCleanPreview } from './helpers/mock-api'
await page.goto(withCleanPreview('/territoire/znieff/FR220080001'))
// → /territoire/znieff/FR220080001?preview=<base64>
```

Indispensable pour les tests qui regardent les **stats inactives** ou la liste
des **types de territoire** disponibles (sinon le state DB de dev pollue les
assertions — admin peut avoir activé/désactivé certaines stats arbitrairement).

⛔ **Depuis BAS-1 (2026-09-03), `?preview=` est INERTE hors bac à sable** : le middleware ne le
transmet que si `SANDBOX_ADMIN_ENABLED` est posé, ce que le serveur de la suite principale ne fait
pas. Les specs qui comptaient sur `withCleanPreview` pour ACTIVER une fonction (partage,
téléchargement, comparaison, menus de graphiques) voient donc `DEFAULT_ADMIN_CONFIG`, où tout est
coupé. Remède retenu le 2026-10-05 (`backlog-e2e-reprise-1-preview-inerte`) : ces specs vivent dans
[preview/](preview/), sur un serveur dédié en bac à sable (voir plus bas). La suite principale, elle,
reste un tenant réel.

## Specs à configuration d'instance (serveur dédié `SANDBOX_ADMIN_ENABLED=true`)

Story `backlog-e2e-reprise-1-preview-inerte`. Les specs de [preview/](preview/) exercent des
fonctions activables (partage, téléchargement, menus de graphiques) que `DEFAULT_ADMIN_CONFIG`
coupe et les allument par `withCleanPreview`.

```bash
npm run test:e2e:preview   # = npx playwright test -c playwright.preview.config.ts
```

- **Serveur dédié** sur le port `3500` (`PREVIEW_PORT` pour un autre), en bac à sable, base
  injoignable et `distDir` à part (`.next-preview`). Raisons détaillées en tête de
  [playwright.preview.config.ts](../playwright.preview.config.ts).
- **Pourquoi pas la suite principale en bac à sable** : le bac à sable propage `?preview=` dans les
  liens et ouvre `/admin` sans authentification. Mesuré le 2026-10-05, `territoire.spec.ts` « le
  bouton retour » y rougit.
- **N'y entre qu'une spec qui a besoin d'une configuration.** Une spec qui passe sans `?preview=`
  reste dans la suite principale, seule à représenter un tenant réel : c'est pourquoi le test fiche
  de la modale Partager vit à part (`partage-modale-fiche-14-3.spec.ts`).
- `e2e/beta-on/` a besoin de la même configuration : son serveur porte aussi
  `SANDBOX_ADMIN_ENABLED`.

## Helpers de gating local

Dans [helpers/skip-helpers.ts](helpers/skip-helpers.ts) :

- **`skipIfAccessGateActive(page)`** : skip silencieux si la page est sur `/acces`
  (gate `site_access` admin actif). Utilisé par `responsive-mobile.spec.ts`.
- **`handleGateRedirect(page, def)`** : skip ou hard-fail selon `skipIfGated` du
  `GatedPageDef`. `true` → skip, `false` → hard fail (page admin/login devrait
  toujours répondre 200, pas redirect /acces). Utilisé par `axe-pages.spec.ts`.

Les deux helpers couvrent la même réalité — quand le gate `site_access` admin est
activé localement (cookie `obs_access` requis), les pages publiques redirigent
vers `/acces` et les assertions tombent en faux-négatif. **Pré-merge** : l'opérateur
doit désactiver le gate via `/admin/securite` ou tester en mode `ACCESS_GATE=0`.

> **En CI, le gate est ouvert automatiquement** : sans service Postgres,
> `getAdminConfig()` fail-open vers `DEFAULT_ADMIN_CONFIG` (`site_access.enabled: false`,
> cf. [src/lib/adminConfig.ts](../src/lib/adminConfig.ts)). Aucune action requise.

## Bac à sable admin (serveur dédié `SANDBOX_ADMIN_ENABLED=true`)

Story `backlog-admin-01-bas-e2e-smoke`. Les specs de [bas/](bas/) parcourent le back-office comme un
visiteur anonyme de l'instance de démonstration : pages ouvertes et fermées (S1), refus d'écriture
capturé dans le lien (S2), « Voir le résultat » jusqu'à la page publique (S3), non-régression de
`features.fiche` (S4, marqué `test.fail()` jusqu'à `backlog-admin-02-bas-features-chemin.md`).

```bash
npm run test:e2e:bas   # = npx playwright test -c playwright.bas.config.ts
```

- **Serveur dédié** sur le port `3400` (`BAS_PORT` pour un autre), base injoignable
  (`DB_HOST=127.0.0.1`, `DB_PORT=9`) et `distDir` à part (`.next-bas`) : la suite tourne sans base
  en local comme en CI. Raisons détaillées en tête de
  [playwright.bas.config.ts](../playwright.bas.config.ts).
- **Exclu de la suite principale** par `HORS_SUITE` (`playwright.config.ts`).
- **Lectures admin simulées** : `GET /api/admin/config` et `stat-info` rendent 500 sans base
  (`choropleth-config` n'est plus lue depuis la story `backlog-admin-05`) ; `simulerLecturesAdmin` ([bas/basHelpers.ts](bas/basHelpers.ts)) sert les défauts.
  Les écritures ne sont jamais simulées : le 403 `sandbox_lecture_seule` est ce que la suite observe.
- **Gate** : toute story qui touche l'admin cite le résultat de cette commande (AC-BAS-5). En CI,
  le job `e2e-bas` du flux E2E la double, il ne la remplace pas.
- ⚠️ En local, un serveur déjà lancé sur `3400` est réutilisé avec ses propres variables
  (`reuseExistingServer`) : l'arrêter si le doute existe.

## Ajouter un E2E de fiche avec bypass serveur

Les fiches **valides** (`/espece/[cd_ref]`, `/taxon/[rang]/[id]` qui répondent `200`)
sont des Server Components dont la garde SSR (`getEspeceIdentite` / `getTaxonIdentite`)
interroge la DB **avant** le rendu et renvoie `notFound()` si le taxon est absent.
`page.route()` n'intercepte que le trafic **navigateur** — il ne peut pas mocker cet
appel serveur. Le **bypass serveur signé** (`obs_e2e_bypass`, Story 9-2) rend ces
fiches sans DB en CI.

### Les deux couches de mock (toujours combinées)

| Couche | Helper | Ce qu'elle débloque |
|---|---|---|
| Garde **SSR** (identité) | `withFicheBypass(page)` | `getEspeceIdentite` / `getTaxonIdentite` → fiche `200` (au lieu de `404`) sans DB |
| Routes **client** `/api/*` | `mockEspeceClientAPIs` / `mockTaxonClientAPIs` | `/stats`, `/observations`/`/especes`, `/mailles`, `/identite` (mockables par `page.route`) |

> ⚠️ **Côté espèce**, le SSR-hint identité n'est **pas** sérialisé vers le client
> ([EspecePageClient.tsx](../src/app/espece/[cd_ref]/EspecePageClient.tsx)) : l'en-tête
> (h1) et le fil d'Ariane sont alimentés par la route **client** `/api/especes/{cd}/identite`.
> Il faut donc passer l'option `espece` à `mockEspeceClientAPIs` pour mocker `/identite`,
> sinon le h1 reste en skeleton sans DB. (Côté taxon supra, l'identité SSR `initialIdentite`
> alimente le fil — `withFicheBypass` porte aussi la lignée ancêtre `FicheBypassAncetres`.)

### Recette

```ts
import { FIXTURES_ESPECES, mockEspeceClientAPIs, withFicheBypass } from './fixtures'

const ESP = FIXTURES_ESPECES.lutraLutra

test('fiche valide rendue sans DB', async ({ page }) => {
  await withFicheBypass(page)                         // 1) AVANT tout goto/clic /espece
  await mockEspeceClientAPIs(page, ESP.cdRef, {       // 2) routes client + /identite (en-tête + fil)
    stats: { nbObs: 800 },
    espece: ESP,
  })
  await page.goto(`/espece/${ESP.cdRef}`)             // 3) la garde SSR sert la fixture → 200
  await expect(page.getByRole('heading', { level: 1, name: ESP.nomVern })).toBeVisible()
})
```

> ⚠️ **Ordre impératif** : `withFicheBypass(page)` pose un cookie HMAC sur le **contexte
> navigateur**. Il DOIT être appelé **avant** le `page.goto`/clic qui atteint la fiche
> (la première requête SSR partie sans cookie retomberait sur la garde DB → `404`). Dans
> les parcours table/comparaison, le `goto` initial vise `/territoire` (pas besoin de
> cookie), mais le cookie doit déjà être posé pour le clic qui navigue vers la fiche →
> poser `withFicheBypass` **en tête** du parcours.

### Mock du catalogue `/especes` (Story 10-10)

La home espèce (`/especes`) est un **Server Component** qui fail-open sans DB (pas
de garde fiche). Son catalogue est chargé **client-side** via `/api/especes/catalogue`
(`page.route`-mockable). Pour les E2E dual-axis, [`fiches-especes/catalogueFixtures.ts`](fiches-especes/catalogueFixtures.ts)
fournit :

- **`mockCatalogueEspeces(page, fixture?, { delayMs })`** — mocke `GET /api/especes/catalogue`
  (tableau JSON direct). À poser **avant** `page.goto('/especes')`. L'option `delayMs`
  exerce les skeletons de chargement.
- **`CATALOGUE_FIXTURE`** — fixture déterministe (2 règnes ⇒ pas d'auto-drill,
  famille riche, espèce vern-absente, nœud sans cd_ref) ; tous les `cd_ref_{rang}`
  Animalia + les `cd_ref` espèces pointent vers des fixtures du **bypass** ⇒ « Ouvrir
  la fiche » navigue vers un `/taxon`/`/espece` réellement servi sans DB.
- **`treeNodeTestId(...path)`** — préfixe `data-testid` d'un nœud Nivo
  (`node.<chemin>`, uid = noms joints par `.`).

> ⚠️ **Deux arbres dans le DOM** : le layout `/especes` rend l'arbre desktop ET un
> arbre mobile masqué. Scoper les clics/comptes de nœuds aux éléments **visibles**
> (`:visible`) au viewport desktop. Le mesh voronoï Nivo intercepte les clics →
> cliquer en `force: true` (la position du centre du cercle ciblé est mappée au bon
> nœud par le voronoï).

Recette (parcours arbre → fiche taxon) :

```ts
await withFicheBypass(page)                       // 1) AVANT le goto (nav future vers /taxon)
await mockTaxonClientAPIs(page, 'famille', 186214) // 2) routes client de la fiche cible
await mockCatalogueEspeces(page)                   // 3) catalogue /especes
await page.goto('/especes')
await page.locator(`[data-testid="${treeNodeTestId('Animalia','Chordata','Mammalia','Carnivora','Canidae')}"]:visible`).click({ force: true })
await page.getByRole('link', { name: 'Ouvrir la fiche de Canidés' }).click()  // → /taxon/famille/186214
```

### Mock des routes d'enrichissement Epic 13 (`repartition` / `media`)

Le bloc « En quelques mots » (`EnQuelquesMots`, story 13-5) charge la carte de
répartition mondiale (13-4) et le carrousel de photos (13-3) via deux routes
**client** non couvertes par `mockEspeceClientAPIs` / `mockTaxonClientAPIs` :
`…/repartition` et `…/media` (espèce **et** taxon supra). Le helper
[`fiches-especes/enrichissementFixtures.ts`](fiches-especes/enrichissementFixtures.ts)
les complète :

- **`mockEnrichissementAPIs(page, { repartition, media })`** — mocke les deux routes
  des deux surfaces (match sur le suffixe `pathname` `…/repartition` / `…/media`).
  `repartition` omis/`[]` ⇒ `{ pays: [], nb_pays: 0 }` ; `media` omis/`[]` ⇒
  `{ photos: [] }` — c'est-à-dire le **fallback `42P01`** (instance non seedée). Le
  comportement serveur `42P01→[]` est testé en **unitaire** (13-2/13-3) ; l'E2E
  vérifie le **rendu** dégradé. À poser **après** `mockEspece/TaxonClientAPIs`, avant
  le `goto`.
- **`svgDataUri(fill)`** — image data-URI chargeable **sans réseau** : les `<img>` du
  carrousel pointent normalement vers S3 iNat ; en E2E on les remplace pour qu'elles
  ne lèvent jamais `onError` (sinon la slide est retirée → faux état sans-photo).
- **`killImage(page, url)`** + **`DEAD_PHOTO_URL`** — coupe une URL d'image (abort)
  pour exercer l'`onError` du carrousel (AC3-bis, l'état dégradé le plus probable en
  prod : hotlink iNat mort).
- Jeux prêts à l'emploi : `REPARTITION_NOMINAL` / `REPARTITION_VIDE`,
  `PHOTOS_NOMINAL` (2 photos, attribution distincte) / `PHOTOS_VIDE` /
  `PHOTOS_UNE_MORTE`.

Recette (bloc nominal sur fiche espèce) :

```ts
import { withFicheBypass, mockEspeceClientAPIs, FIXTURES_ESPECES } from './fixtures'
import { mockEnrichissementAPIs, REPARTITION_NOMINAL, PHOTOS_NOMINAL } from './enrichissementFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
await withFicheBypass(page)                                   // 1) garde SSR sans DB
await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP }) // 2) routes fiche
await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_NOMINAL }) // 3) enrichissement
await page.goto(`/espece/${ESP.cdRef}`)
// Depuis 16-10 le bloc « En quelques mots » est SCINDÉ en 2 stats demi-écran.
const carte = page.getByRole('region', { name: 'Section Répartition mondiale' })
await expect(carte.getByText(/observée dans 3 pays/i)).toBeVisible()
const galerie = page.getByRole('region', { name: 'Section En images' })
await expect(galerie.locator('img').first()).toBeVisible()
```

> ⚠️ **Marqueurs DOM verrouillés** par la sentinelle [`__meta__/depends-on.guard.test.ts`](__meta__/depends-on.guard.test.ts)
> (étendue story 13-6, 15-11, puis **16-10** — scission du bloc) : `data-section-key="repartition-monde"`,
> `data-section-key="galerie-photos"`,
> `data-testid="repartition-monde-map"`, `aria-label="Photo suivante"`, l'`aria-label`
> de l'état sans-photo, **+ (15-11)** `data-testid="fiche-etat-vide"`,
> `data-testid="fiche-filtres"`, `data-testid="fiche-trop-large"`. (Les libellés
> `ariaLabel="Phénologie mensuelle des observations"` et `"Classement des territoires les plus
> observés"` sont toujours surveillés mais n'existent plus dans `src/` : leurs graphes,
> `EspecePhenoMois` et `TopTerritoiresBar`, ont quitté la fiche avec 16-11, `8ed5feb1`.) Si tu changes l'un d'eux
> dans `src/`, relance d'abord les specs concernées vertes (`en-quelques-mots` /
> `enrichissement-etats-degrades` / `cross-filtering` / `donnees-limitees-dynamique`),
> **puis** régénère `lineage-contract.json`.

### Mock de la matière territoriale (cross-filtering / `donneesLimitees`, Epic 15)

Les fiches **explorables** (15-10a espèce / 15-10b supra) dérivent le cross-filtering (CS1)
et la bascule `donneesLimitees` **dynamique** (CS4) d'une route **client** non couverte par
`mockEspece/TaxonClientAPIs` : `/api/especes/[cd_ref]/territoires` et
`/api/taxons/[rang]/[cd_ref]/territoires` (story 15-9). Le helper
[`fiches-especes/ficheFiltresFixtures.ts`](fiches-especes/ficheFiltresFixtures.ts) la mocke :

- **`mockFicheTerritoires(page, rows)`** — sert `{ rows }` (forme `TerritoireBreakdownRow[]` :
  `{ type_territoire, code_zone, nom_zone, an_obs, mois_obs, nb_obs }`). Le match porte sur le
  suffixe `pathname` `…/territoires`, donc le **même helper couvre espèce ET taxon supra**. À
  poser **après** `mockEspece/TaxonClientAPIs`, **avant** le `goto`.
- **`mockFicheTerritoiresTooLarge(page, count)`** — sert `{ rows: [], tooLarge: true, count }`
  (cas dégradé **taxon géant**, AC4bis) : cross-filtering désactivé (filtres collapsés) +
  message éditorial « taxon trop large », SANS basculer `donneesLimitees` (garde 15-9).
- Jeux prêts à l'emploi : **`TERRITOIRES_CROSS`** (2 communes sur 2 mois distincts → cliquer un
  mois re-dérive le KPI de 500 à 200, preuve CS1) + `PHENO_CROSS`/`TOP_ITEMS_CROSS`/`KPI_NB_OBS_CROSS`
  (vérité-terrain `/stats` cohérente) ; **`TERRITOIRES_SUB5`** (idem + un territoire **sub-5 obs**
  `Petit-Village` pour piloter la transition `donneesLimitees` — risque E2E n°1, B.3).

> ⚠️ **Cliquer un mois de la phénologie** (cross-filtering) : la phéno de fiche est une courbe
> (`PhenoLine`, maillage Nivo) depuis 16-11, sans nom accessible par mois. Cibler le N-ième
> `svg circle` de `getByTestId('fiche-chart-phenologie')` (mai = `nth(4)`) et cliquer son centre
> réel (`boundingBox()` + `page.mouse.click`) : le maillage rattache le clic au point le plus
> proche. L'oracle CS1 = le **KPI des observations** re-dérivé (500 → 200) et le re-clic le
> rétablit (toggle ⇒ `applyFilterEvent`, jamais `setFilter`).
>
> ⚠️ **Sur la fiche TAXON, le KPI se re-dérive du grain-ligne** (`/observations-filtrables`), pas
> de la matière territoriale : servir aussi `mockFicheObsFiltrables(page,
> grainDepuisTerritoires(TERRITOIRES_X))`, calque cohérent de la matière territoriale.
> Les bornes « Depuis / Jusque l'année » ne s'appliquent qu'au **blur ou à Entrée** (18-62) :
> `fill('2015')` puis `press('Enter')`.

### Mocks par défaut des fiches (reprise du 2026-10-05)

- **`withFicheBypass(page)`** sert aussi les trois cubes lazy de la fiche taxon (`/statuts`,
  `/structure`, `/journalier`) **vides**, en priorité la plus basse : `useFicheTaxonData` les charge
  en `Promise.all` et un seul cube parti au serveur sans base (500) annulait les autres. Une spec
  qui sert un cube l'enregistre quand elle veut, avant ou après `mockTaxonClientAPIs` : elle gagne.
- **`mockTaxonClientAPIs`** sert `/obs-distinctes` en `{ indisponible: true }` (repli documenté sur
  les lignes de commune) : sinon le grain-ligne n'est posé qu'après la réponse 500 du serveur.
- **`mockCubeStatutsSentinelle(page, rang, cdRef)`** : cube de statuts au-dessus de la porte de
  masse (5 espèces à statut), pour les specs qui attendent une carte de statuts par défaut comme
  sentinelle de la composition finale. Sous le seuil, ces cartes sont absentes (statuts-c3).
- **`chipsEntonnoir(scope)`** : les chips entonnoir. La classe lue est **`lucide-funnel`**, celle du
  nom canonique (`Filter` en est un alias). Sous lucide 1, `svg.lucide-filter` existe aussi ; en
  0.511 il ne correspondait à rien et quatre specs passaient à vide.

Recette (cross-filtering espèce) :

```ts
import { withFicheBypass, mockEspeceClientAPIs, FIXTURES_ESPECES } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS, TOP_ITEMS_CROSS, KPI_NB_OBS_CROSS } from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
await withFicheBypass(page)
await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS, topType: 'com', topItems: TOP_ITEMS_CROSS }, espece: ESP })
await mockFicheTerritoires(page, TERRITOIRES_CROSS)         // après les mocks fiche, avant le goto
await page.goto(`/espece/${ESP.cdRef}`)
```

### Ajouter une nouvelle fixture

1. **Valider le `cd_ref` sur une base réelle d'abord** (`SELECT cd_ref, lb_nom, id_rang FROM
   taxonomie.taxref WHERE cd_nom = cd_ref AND lb_nom = '…'`). Leçon rétro Epic 9 §3 : les
   placeholders 9-2 (`Aves 183788`, `Paridae 200123`) étaient faux et ont coûté un
   rattrapage en 9-9. **Ne jamais inventer un cd_ref.**
2. Ajouter l'entrée dans `BYPASS_FIXTURES` ([src/lib/e2eBypass.ts](../src/lib/e2eBypass.ts))
   — `kind:'espece'` et/ou `kind:'taxon'` (+ `ancetres` pour le fil taxon).
3. Ajouter le miroir Playwright dans `FIXTURES_ESPECES` / `FIXTURES_TAXONS_SUPRA`
   ([fiches-especes/fixtures.ts](fiches-especes/fixtures.ts)).

### Le secret `OBS_E2E_BYPASS_SECRET`

- **Local** (optionnel) : `openssl rand -hex 32` dans `.env.local` pour lancer les specs
  bypass ; sans lui, `withFicheBypass` **lève une erreur explicite** (pas de skip silencieux).
- **CI** : injecté depuis les secrets GitHub Actions du flux E2E.
- **🔒 JAMAIS en prod** (Netlify/Coolify) : le poser activerait `resolveFicheBypass` et
  servirait des identités fixture sur le site public. Le bypass est inerte sans le secret.
- **Sans DB** : la suite tourne intégralement sans Postgres en CI (le bypass + les mocks
  `page.route` suffisent ; les rares specs 404/absence skippent proprement — voir ci-dessous).

### Périmètre 404/absence (non couvrable par le bypass)

Le bypass ne sert que les identités **présentes** dans `BYPASS_FIXTURES`. Un `cd_ref`
**inconnu** retombe sur `pool.query` → sans DB, la page lève (pas un `404` propre). Les
specs qui confirment une **absence** restent donc en skip « DB indisponible » hors d'un
environnement DB : `fiche-cd-ref-invalide.spec.ts` (`/espece/9999999`),
`fiche-taxon-not-found.spec.ts`. C'est **attendu** (skip ≠ fail), pas une régression.

## Procédure pré-merge (workflow du projet)

> **Depuis Story prep-postepic9-3, le CI automatise le filet E2E** :
> le flux E2E de la CI exécute la suite complète
> **sans DB** (bypass + mocks) sur chaque push/PR de `fiche-espece` et `main`. La passe
> manuelle ci-dessous reste utile pour un audit **avec DB réelle** (parcours 404/absence
> qui skippent en CI), mais n'est plus l'**unique** filet — le CI capte désormais les
> dérives (ex. les 3 violations axe accumulées en silence faute de CI, Story 8-9).

```bash
# 1. Choisir un port LIBRE plutôt que libérer 3000 : sur une machine partagée, le serveur qui
#    l'occupe peut être celui d'une autre session, et il ne s'arrête jamais à sa place. La suite
#    réutiliserait d'ailleurs tel quel tout serveur trouvé sur son port (`reuseExistingServer`).
#    `PORT` fait démarrer le serveur sur ce port, `PLAYWRIGHT_BASE_URL` y envoie la suite : posés
#    sur la seule commande de l'étape 3, jamais exportés (laissée dans le shell,
#    `PLAYWRIGHT_BASE_URL` ferait réutiliser ce serveur à `garde-mode` et `beta-on`).
#    Si la commande suivante affiche une ligne, le port est pris : en choisir un autre.
lsof -nP -iTCP:3600 -sTCP:LISTEN

# 2. **CRITIQUE** — Désactiver le gate site_access dans /admin/securite si actif.
#    Le gate est évalué dans src/app/layout.tsx:72-84 et n'est PAS overridable par
#    `withCleanPreview()` (le ?preview= n'est lu que dans les pages, pas le layout).
#    Si actif, toutes les pages publiques redirigent vers /acces et la suite E2E
#    affiche ~44 fails uniformes (snapshot d'erreur = page d'accès / textbox mot de passe).

# 3. Lancer la suite
PORT=3600 PLAYWRIGHT_BASE_URL=http://localhost:3600 npx playwright test

# 4. Vérifier le résultat attendu (Story 7-33 baseline post-merge) :
#    - 0 fail strict
#    - skipped catégorie (c) ≤ 5 (plafond AC4 Story 7-33 — actuellement 3/5 post-code-review 2026-05-04)
#    - skipped runtime conditionnels en plus possibles (AC4 modal partage onglets <3 + AC6 choroplèthe + dropdown ChartExportButton sans data)
#    - passed ≥ 60

# 5. Vérifier baseline non-E2E préservée
npm run test                  # vitest ≥ 1611p
npm run lint                  # 0 err / 0 warn
npm run build:prod            # ✅ 104 kB First Load JS

# 6. Vérifier que seuls les tests ont changé (Story 7-33)
git diff --stat src/          # doit être vide

# 7. Commit + push direct sur epic7 (pas de PR)
git add e2e/
git commit -m "fix(e2e): rebaseline Playwright suite (story 7-33)"
git push origin epic7
```

## Mesurer la suite en local (avant et après une montée)

Le protocole des montées de dépendances (story `backlog-publication-3b-playwright-e2e`, à rejouer
par les stories 5, MapLibre 6 et 6, Next 16) : chiffrer la suite **sans base, dans les conditions
de la CI**, avant et après, puis comparer **test par test**. Les comptes globaux ne suffisent pas :
un vert qui rougit et un rouge qui verdit laissent le total inchangé.

```bash
# Node de .nvmrc en tête du PATH ; secret jetable, régénéré à chaque série (openssl rand -hex 32),
# dans un fichier hors dépôt (droits 600) ; sorties hors dépôt. Le sous-shell garde le secret hors
# du shell courant. Une mesure à la fois sur la machine : l'outil l'impose par un verrou (les
# autres commandes lourdes, `npm run test` ou `lint`, restent à la discipline de qui mesure).
(
  export PATH="$HOME/.nvm/versions/node/v24.22.3/bin:$PATH"
  export OBS_E2E_BYPASS_SECRET="$(cat /chemin/hors/depot/secret)"
  for c in garde-mode beta-on bas preview halo mobile releves chromium; do
    scripts/e2e/mesurer-suite.sh "$c" /chemin/hors/depot/avant      # puis …/apres
    code=$?
    case $code in 0 | 1) ;; *) echo "$c : code $code (voir le tableau ci-dessous), arrêt"; break ;; esac
  done
)
npx tsx scripts/e2e/comparerRapports.ts /chemin/hors/depot/avant/chromium.json /chemin/hors/depot/apres/chromium.json
```

Cibles : `chromium` (avec le `--grep-invert` de la CI, lu dans `e2e.yml`), `mobile`, `releves`
(l'instrument `mobile/releves-smartphone-0.spec.ts`, sortie dans `<sortie>/releves`, résumée par
`resumer.py` du dossier de mesures), `garde-mode`, `beta-on`, `bas`,
`preview`, `halo` (trois moteurs). `--list` en troisième argument : la collecte seule, sans serveur.

La boucle s'arrête au premier code autre que 0 ou 1. Pour reprendre, relancer à partir de la cible
arrêtée : une cible déjà mesurée dans ce dossier est refusée (une mesure ne s'écrit jamais sur une
autre) et la cible arrêtée aussi tant que ses fichiers `.invalide`, `.sans-serveur` ou
`.interrompu` y sont : les déplacer, ou mesurer dans un autre dossier.

Interrompre : Ctrl-C, ou `kill <pid>` (le pid s'affiche au lancement et figure au journal ;
`pkill -f mesurer-suite` revient au même). Playwright s'arrête proprement et écrit son rapport ;
l'outil libère le port et le verrou, retire le secret et nomme les fichiers `.interrompu`. Ctrl-\
ou la fermeture du terminal arrêtent Playwright sans rapport : même ménage, après jusqu'à 30 s
d'attente du port et seul le journal est nommé `.interrompu`. Une fois Playwright fini et le port
libre, les dernières secondes (retrait du secret, verdict, nommage) ignorent les signaux : un
Ctrl-C tombé là laisse le passage se ranger jusqu'au bout, compté selon son verdict. La boucle,
elle, s'arrête sous zsh (le shell de macOS) et continue sous bash (un second Ctrl-C l'arrête).
Interrompu pendant sa préparation, avant le journal, l'outil n'écrit rien. Un `kill -9` du script, lui, ne laisse rien juger : rapport et journal
restent `<cible>.en-cours.json` et `.en-cours.log`, à ne jamais comparer (le rapport peut porter le
secret).

Ce que l'outil garantit et pourquoi :

- **Une base injoignable** (`DB_HOST=127.0.0.1 DB_PORT=9`) et l'`AUTH_SECRET` factice de la CI :
  sans eux, le serveur lirait `.env.local` et la vraie base, dont la barrière renvoie vers `/acces`.
  Next remplit depuis `.env*` toute variable absente : le journal consigne donc les fichiers `.env*`
  que `next dev` charge (noms des variables et empreinte, jamais les valeurs) et leur empreinte
  fait partie de l'état du code.
- **Le secret de contournement aux seules cibles qui le reçoivent en CI** (`chromium`, `mobile`, et
  `releves`, qui tourne dans le projet `mobile`) ; retiré du rapport JSON (qui recopie
  `config.webServer.env`) et du journal. ⚠️ Les traces de `<cible>-resultats/` portent le cookie de
  contournement, calculé à partir du secret : ne jamais les transmettre et régénérer le secret à
  chaque série.
- **Jamais le port 3000, jamais un port pris, jamais deux mesures à la fois sur la machine** : un
  serveur trouvé sur le port serait testé tel quel et deux mesures se disputeraient le processeur.
  Aucun autre serveur ni processus Next de ce dépôt (un `next dev`, un `next build`) au départ ni à
  la fin : il partagerait `.next`. Le processus qui écoute pendant le passage doit avoir le dépôt
  pour dossier courant.
- **Le même code de bout en bout** : `node_modules` conforme au verrou (`npm ls`, puis chaque
  paquet de `package-lock.json` relu dans `node_modules`, version exacte), puis `HEAD`, contenu des
  fichiers suivis, noms et contenus des non suivis, fichiers `.env*` et `node_modules` identiques
  avant et après. Ne rien éditer dans le dépôt tant qu'un passage tourne. Le journal et le rapport
  (champ `mesure`) portent les versions des navigateurs (ceux du `playwright-core` que la suite
  charge), de `next`, `react`, `maplibre-gl` et de `@playwright/test`.
- **Les relances de la CI (`--retries=2`) sans son arrêt au 10e échec** : `CI` est retiré,
  l'inventaire des échecs est complet. Exceptions : `halo` et `releves`, deux instruments, gardent
  0 pour ne pas masquer un écart, comme les rejeux.
- **Le dossier de construction supprimé avant chaque passage** : compilation à froid, comme la CI.
- **Le Mac sur secteur, capot ouvert, sans mode économie d'énergie** : sur batterie le processeur
  peut être bridé et une veille (capot fermé) coupe le passage sans un message. L'outil refuse la
  batterie et l'économie d'énergie, les relève toutes les 20 s et invalide tout passage traversé
  par une veille (`pmset -g log`). Prévu pour macOS : ailleurs, ces contrôles manquent et le
  journal le dit.

Codes de sortie et ce qu'ils laissent. Pendant le passage, rapport et journal s'appellent
`<cible>.en-cours.json` et `.en-cours.log`. Ils prennent leur nom au verdict, qui est aussi écrit
dans le rapport (champ `mesure.verdict`).

| Code | Sens | Fichiers |
|---|---|---|
| celui de Playwright (0 ou 1) | passage **valide** | `<cible>.json` et `<cible>.log` : le seul nom qui se compare |
| `2` | refus avant lancement, rien d'écrit dans la sortie | aucun |
| `3` | passage **invalide** : veille, batterie ou économie d'énergie, code modifié, serveur d'un autre dossier, port tenu par un processus étranger, processus Next de ce dépôt resté, contrôle de veille impossible, secret non retiré, rapport absent ou illisible, code de Playwright inattendu. Une configuration qui ne se charge pas ne laisse aucun rapport et sort ici | `<cible>.invalide.json` s'il a été écrit, `<cible>.invalide.log` |
| `4` | **aucun serveur** n'a écouté : le serveur de ce dépôt ne démarre pas, régression possible, à lire dans le journal | `<cible>.sans-serveur.json` et `.log` |
| `130` | **interrompu** : Ctrl-C ou Ctrl-\, `kill` du script, fermeture du terminal, ou Playwright interrompu | `<cible>.interrompu.json` s'il a été écrit, `<cible>.interrompu.log`. Rien si l'interruption tombe pendant la préparation |

Un test dont le statut change se **rejoue seul**, trois fois, sans relance, avant d'être classé
(instable, changement réel rattaché à sa cause, cause non établie). L'outil vérifie lui-même que
le motif ne retient qu'un test par projet. `MESURE_GREP` seul ne sert qu'avec `--list`, pour voir ce
que le motif retient : sans `MESURE_REPETITIONS`, un passage est refusé.

```bash
MESURE_GREP='<chemin des titres du test, échappé>' scripts/e2e/mesurer-suite.sh chromium /hors/depot/rejeu/1 --list
MESURE_GREP='<…>' MESURE_REPETITIONS=3 scripts/e2e/mesurer-suite.sh chromium /hors/depot/rejeu/1
```

Le comparateur liste les tests au statut changé, les tests rouges des deux côtés dont la cause a
changé (première ligne d'erreur, chiffres neutralisés) et avertit quand les deux rapports ne se
comparent pas : rapport vide, collecte contre passage, relances ou répétitions différentes,
sélections différentes (motifs, configuration), passage que l'outil n'a pas jugé valide (champ
`mesure.verdict`), ou rapport sans champ `mesure` (écrit hors de l'outil, ou avant sa seconde revue
du 2026-12-02).

**Une montée se mesure contre elle-même** : son propre avant et son propre après, le même jour, sur
la même machine. Le point de départ de la story `backlog-publication-3b-playwright-e2e` (Playwright
1.65.1, 2026-12-01, table « Point de départ E2E ») sert de repère pour les comptes. Ses rapports,
secret retiré, sont archivés hors dépôt (`mdv-atelier/mesures/2026-12-e2e-playwright-3b/`) pour qui
veut comparer test par test : ceux de A et de B, avec les rejeux et ceux du départ pour `chromium`,
`mobile`, `releves` et `halo` seulement (les autres ont été effacés par la purge du dossier
temporaire). Le passage `chromium` de B, invalide pour l'outil, y porte le nom
`chromium.invalide.json`. Ces rapports n'ont pas de champ `mesure` : le comparateur le signale.
Durée : de l'ordre de 3 h 30 pour les huit cibles, dont 2 h pour `mobile`, dont chaque échec attend
jusqu'à 180 s et se joue trois fois.

## Tests skippés actuellement

### Catégorie (c) — Story 7-33 (plafond AC4 ≤ 5)

3 tests `a11y/axe-pages.spec.ts` skippés avec marqueur `[7-33 (c)]` — violations
a11y réelles dans `src/**` non-corrigeables sous la garde « tests seulement » de la story :

| # | Test | Cause-racine | Reprise |
|---|---|---|---|
| 1 | POST-INTERACTION home hamburger | button-name X close StatsToggle + color-contrast accent + svg-img-alt Nivo + complications viewport mobile | Epic 8 a11y story |
| 2 | POST-INTERACTION territoire FilterBar | Idem (composants partagés FilterBar) | Epic 8 |
| 3 | POST-INTERACTION territoire ShareExportModal | Idem (modal nested hérite des violations page) | Epic 8 |

Plafond AC4 Story 7-33 : **≤ 5 skips** — actuellement à 3/5 (marge restaurée
post-code-review 2026-05-04 — 2 page-level home/territoire réactivés via
`disableRules` plutôt que skip complet).

### Skips runtime conditionnels (orthogonaux au plafond AC4)

- `AC4 onglets de la modale Partager` : déplacé dans `e2e/beta-on/responsive-mobile-partage-7-32.spec.ts`, plus aucun skip (`n >= 3` onglets exigé, sur le serveur `BETA_PDF`).
- `AC6 choroplèthe non rendue` (responsive-mobile.spec.ts) — skipé si `choroplethConfig.enabled=false` côté admin.
- `dropdown ChartExportButton` (axe-pages.spec.ts) — skipé si aucun chart rendu (data vide / charts pas chargés).

Ces skips sont **conditionnels à l'environnement runtime** (admin DB, data) et ne
comptent pas dans le plafond AC4 (qui ne vise que les skips de classification (c)
liés à des refactors `src/**` différés).

### Tests `axe-core` actifs (couverture AC5 baseline)

- `axe-core home (/)` : actif via `disableRules([button-name, color-contrast, svg-img-alt])` — bloquant sur toute autre règle WCAG.
- `axe-core territoire` : idem.
- `axe-core admin-login` (skipIfGated=false → hard fail si redirect).
- `axe-core admin` (skipIfGated=true → skip si gate actif).
- `POST-INTERACTION territoire dropdown ChartExportButton`.

→ **4 page-level baseline + 1 post-interaction** = AC5 ligne 129 respecté
(post-code-review 2026-05-04).

## Configuration Playwright

- **Navigateur** : `chromium` headless uniquement (cf. [playwright.config.ts](../playwright.config.ts)).
  Firefox/WebKit hors scope v0.1.0. ⚠️ La CI n'installe que Chromium
  (`npx playwright install --with-deps chromium`) : un profil `devices[…]` dont le
  `defaultBrowserType` est `webkit` (c'est le cas d'`iPhone 13`) ferait échouer le job **au
  lancement du navigateur**, pas au premier assert.
- **Deux projets** (story 28-0.1) :

  | Projet | Ce qu'il exécute | Ce qu'il apporte |
  |---|---|---|
  | `chromium` | tout `e2e/**` **sauf** `e2e/mobile/**` (et sauf `__meta__` / `garde-mode` / `beta-on`) | `devices['Desktop Chrome']` |
  | `mobile` | **uniquement** `e2e/mobile/**` (`testMatch`) | 390 × 844, `isMobile`, `hasTouch`, `deviceScaleFactor: 2` |

  ⚠️ **Un `testIgnore` de PROJET remplace celui de la config, il ne s'y ajoute pas.** La liste
  posée sur `chromium` doit donc être complète : `HORS_SUITE` **plus** `'**/mobile/**'`. Écrire
  `testIgnore: ['**/mobile/**']` seul compile, s'exécute et réintroduit silencieusement
  `__meta__` / `garde-mode` / `beta-on` dans la suite principale. Témoin en une commande :
  `npx playwright test --project=chromium --list | tail -1` doit dire
  **`Total: 474 tests in 119 files`** (relevé le 2026-12-01 sous Playwright 1.65.1 ; la suite
  grandit et l'écart se lit fichier par fichier avec `scripts/e2e/comparerRapports.ts`).

  ⛔ **`390 × 844` est une valeur de configuration, jamais une vérité d'appareil.** Toute autre
  largeur (768, 412, 360, 664…) est un **paramètre de test** : `test.use({ viewport })` ou
  `setViewportSize()` **dans la spec qui en a besoin**, jamais un second projet. Rappel de
  l'appareil réel : sur iPhone 13, **844 est la hauteur d'écran** et **664 la hauteur visible**
  une fois les barres iOS déployées.

  ⛔ **Aucune spec existante n'a migré sous `e2e/mobile/`.** Les six specs qui fixent déjà un
  viewport étroit (`responsive-mobile`, `fil-ariane-mobile`, `especes-mobile-drawer`,
  `axe-pages:189`, `partage-scroll-14-9:98`, `panneau-description:214`) **fixent une largeur** et
  ne testent **pas** le doigt : les déplacer leur donnerait le tactile sans qu'aucune assertion
  ne l'exerce et retirerait de la suite principale des tests qui y tournent aujourd'hui. Le
  motif d'exclusion est d'ailleurs `'**/mobile/**'` — un **segment de chemin** — et non
  `'**/*mobile*'`, qui les aurait attrapées **par leur nom** et retirées de la CI sans un mot.

### Ajouter une spec mobile (recette)

1. **Où la poser** : `e2e/mobile/<sujet>.spec.ts`. C'est le `testMatch` du projet qui la
   ramasse — rien à déclarer nulle part et rien d'autre ne peut y entrer. C'est aussi la forme
   exécutable de la règle **R7** de l'Epic 28 (`/admin/*` hors doctrine mobile) : `e2e/admin/**`
   ne pourra jamais rejoindre ce projet, aujourd'hui ni après un ajout, sans liste noire à tenir.
2. **Elle hérite du tactile** sans rien écrire : `hasTouch`/`isMobile` viennent du projet. Un
   `page.tap()` y fonctionne ; sous `chromium` il lève une erreur.
3. **Le repère de largeur est `page.viewportSize()`, jamais `window.innerWidth`.** Mesuré le
   2026-09-04 : sur `about:blank`, sous `isMobile: true`, Chromium applique son viewport de mise
   en page par défaut et rend **980**. Après un `goto` sur l'application, `innerWidth` vaut bien
   390 (Next sert `<meta name="viewport" content="width=device-width">` par défaut), mais le
   repère fiable reste la **largeur demandée**.
4. **La preuve du tactile est `navigator.maxTouchPoints` et `(pointer: coarse)`**, jamais
   `'ontouchstart' in window` — mesuré **`false`** alors même que `hasTouch: true` est actif.
5. **Rien n'est typé ici** : `tsconfig.json` exclut nommément `playwright.config.ts` **et** tout
   `e2e` et Playwright ignore **en silence** une clé inconnue de `use`. La seule preuve est
   d'exécution : voir [`mobile/harnais.spec.ts`](mobile/harnais.spec.ts), qui garde la
   configuration elle-même et la garde Vitest
   [`__meta__/projets-playwright.guard.test.ts`](__meta__/projets-playwright.guard.test.ts).

### La CI E2E : un job par preuve (story `backlog-ci-e2e-suite-verte`)

Le flux E2E de la CI porte **six jobs indépendants**,
chacun avec son runner, son serveur Next et son `timeout-minutes` :

| Job | Ce qu'il exécute |
|---|---|
| `e2e` (3 lots, `--shard`) | projet `chromium` de la suite principale |
| `e2e-mobile` | projet `mobile`, avec son budget en secondes |
| `e2e-garde-mode` | `playwright.garde-mode.config.ts` |
| `e2e-beta-on` | `playwright.beta-on.config.ts` |
| `e2e-bas` | `playwright.bas.config.ts` (bac à sable admin) |
| `e2e-preview` | `playwright.preview.config.ts` (specs à configuration d'instance) |

⛔ **Aucun `needs:` entre eux.** Jusqu'au 2026-10-04, un job unique enchaînait ces preuves en
étapes sous un seul plafond de 30 min : la première qui débordait rendait les suivantes
`skipped` et de juin à octobre 2026 `garde-mode` et `beta-on` n'ont **jamais** tourné, sans un
rouge. Un `needs:` rouvrirait exactement cette panne. La garde
[`__meta__/projets-playwright.guard.test.ts`](__meta__/projets-playwright.guard.test.ts) l'interdit
(R7), vérifie que chaque config dédiée a son job (R8, auto-découverte, `halo` exemptée
nommément) et que les lots de la suite principale sont complets (R9).

⚠️ **Les plafonds sont provisoires** : posés sur une mesure locale le 2026-10-04, ils se
recalibrent sur trois runs CI consécutifs dès que les jobs démarreront à nouveau (facturation
GitHub bloquée, dépôt public en décembre 2026). Les trois leviers de lenteur (worker unique,
`npm run dev`, `retries: 2`) ont été mesurés et le choix retenu pour chacun est écrit en tête de
`jobs:` dans le workflow.

### Budget CI du job mobile

Le projet `mobile` tourne dans **son propre job**, avec un plafond dur `MOBILE_BUDGET_SECONDS`.
Le job publie sa durée dans son résumé et **échoue au-delà du seuil, même quand les tests
passent**. Le seuil a été posé à 90 s pour **une** spec (28-0.1). Le projet en compte 24 et il a
été recalibré le 2026-10-04 (D5 de 28-0.1 lui réservait ce seuil). La
valeur est provisoire, au même titre que les plafonds de jobs.

⚠️ **Le budget inclut le démarrage du serveur** (`npm run dev`, compilation à froid : le workflow
ne cache pas `.next`). En local le serveur existant est réutilisé : **le chiffre local n'est pas
le chiffre CI**.

⚠️ **Le job mobile n'hérite d'aucune exclusion `--grep-invert` de la suite principale.** Les
pages que celle-ci exclut (`home (/)`, `territoire (/territoire/com…`) ne passent **pas** sans
base. Une spec mobile qui les visite les mocke. On ne relève pas le seuil.

### Quarantaine motivée (`e2e/helpers/quarantaine.ts`)

Le 2026-10-04, la suite portait **144 rouges** accumulés depuis juin. Décision « cliquet
d'abord » : les causes communes bon marché ont été réparées, le reste est entré en **quarantaine
motivée**, grappe par grappe, chacune avec sa story de reprise. Le 2026-10-05, les cinq stories de
reprise (`backlog-e2e-reprise-1` à `-5`, la revue de la dernière en cours) vident les cinq grappes : la quarantaine est **vide**
(`PLAFOND_QUARANTAINE = 0`). Le mécanisme reste en place pour le prochain rouge qu'on ne sait pas
réparer le jour même : créer la grappe AVEC sa story, puis

```ts
test.fixme('titre', { annotation: QUARANTAINE.<grappe> }, async ({ page }) => { … })
```

- La forme déclarative n'exécute ni le corps ni les `beforeEach` : un test en quarantaine ne coûte
  rien.
- L'annotation (`type: 'quarantaine'`, motif, story) apparaît dans le rapport Playwright.
- La garde [`__meta__/quarantaine.guard.test.ts`](__meta__/quarantaine.guard.test.ts) refuse tout
  `fixme` sans grappe et tout `test.skip('titre', …)` déclaratif et tient le **compte exact** des
  sites en quarantaine (`PLAFOND_QUARANTAINE`) : il ne peut que baisser et chaque baisse s'écrit.

- **Worker** : 1 (séquentiel, `fullyParallel: false`). En CI, le parallélisme vient des lots.
- **Timeout** : 30s par test (10s pour expect).
- **Retry** : 0 en local, 2 en CI.
- **`maxFailures`** : 10 en CI, illimité en local. Une casse massive arrête le job **en rouge**
  au 10ᵉ échec au lieu de le laisser couper par son plafond (un job coupé sort `cancelled`, sans
  rapport ni nom de test).
- **WebServer** : `npm run dev` lancé automatiquement, `reuseExistingServer: !process.env.CI`.
- **Mouvement réduit : NON posé.** La suite principale (`chromium`, `mobile`), `garde-mode` et
  `beta-on` tournent sans `prefers-reduced-motion` : transitions et animations jouent et toute
  géométrie se lit après stabilisation, jamais après une durée. Une clé `reducedMotion: 'reduce'`
  figurait dans `playwright.config.ts` depuis juin 2026, présentée comme indispensable au
  drill-escalier de l'arbre `/especes` ; elle a été **inerte** jusqu'à Playwright 1.62, puis
  effective en 1.63. Mesurée sous 1.65.1 (story `backlog-publication-3b-playwright-e2e`, D3), elle
  fait échouer deux tests qui passent sans elle : elle est retirée. `bas` et `preview` le
  posent, eux, par `contextOptions` ; une spec qui en a besoin le pose elle-même (`test.use({ reducedMotion:
  'reduce' })` ou `page.emulateMedia`). La sonde est le champ `mouvementReduit` des relevés de
  `mobile/releves-smartphone-0.spec.ts`.

## Arbre focus-map `/especes` : drill-escalier + invariants (backlog-realign-tree-e2e)

L'arbre du vivant `/especes` (`TreeTaxonomique` mode espèce) est un **focus-map sous viewport
pan/zoom** : par défaut il ne rend l'arbre que jusqu'à la **classe** (depth-window
`pruneFocusAware`) et un clic de nœud **recentre** (reposition), il n'ouvre pas un drill-down
classique. Deux conséquences pour les E2E (helpers dans [fiches-especes/catalogueHelpers.ts](fiches-especes/catalogueHelpers.ts)) :

1. **Atteindre un nœud profond** (ordre/famille) : `focusTreeNode(page, ...path)` = **drill-escalier**
   en **clics RÉELS** (pas d'API impérative). Pour chaque ancêtre dont l'enfant n'est pas encore
   adressable, on clique l'ancêtre (vrai `setTaxoFocus`) puis on attend que le suivant devienne
   `:visible` (oracle de reveal **qualitatif** — la profondeur révélée est verrouillée en unitaire
   `pruneFocusAware`, jamais comptée en E2E).
2. **Cliquer un nœud** : `boundingBox()` (position réelle, transform CSS comprise) + `page.mouse.click`
   au centre → le mesh voronoï capte le clic. Un `locator.click({force:true})` viserait le repère
   **interne** du SVG → « Element is outside of the viewport ».

`C1` (« nb de nœuds visibles avant == après ») est **mort** en focus-map (un clic recentre) →
remplacé par les **invariants I1–I5** (effet/couplage observable, pas la forme de l'arbre) :
focus unique (1 chip), cards en **borne monotone**, toggle off, lignée `data-lineage="ancestor"`
== chemin focus→racine, purge focus A→B.

### En-tête `@depends-on` + sentinelle anti-orphelinage

Chaque spec ciblant des **marqueurs DOM** d'un composant porte, dans son JSDoc de tête, trois tags :

```
 * @story <slug-de-la-story>
 * @depends-on src/components/dashboards/TreeTaxonomique.tsx
 * @invariant data-testid="node.<uid>" (adressabilité) + data-lineage (lignée I4/I5)
```

La sentinelle Vitest [`__meta__/depends-on.guard.test.ts`](__meta__/depends-on.guard.test.ts)
(qui tourne dans `npm run test`, **pas** dans Playwright — exclue via `testIgnore: ['**/__meta__/**']`)
recalcule une **empreinte minimale** des marqueurs surveillés du fichier dépendu et la compare au
contrat figé [`__meta__/lineage-contract.json`](__meta__/lineage-contract.json). Si un marqueur
disparaît, elle **rougit dans `npm run test`** avec un message narratif — c'est le filet
anti-récidive d'un dépôt **solo sans branch protection** (le dev se réveille lui-même).

> Si tu changes volontairement un marqueur surveillé de `TreeTaxonomique` : (1) re-touche les specs
> `@depends-on` (vérifie que le drill-escalier + `data-lineage` fonctionnent, **relance-les vertes**),
> **puis** régénère `lineage-contract.json`. **Jamais** l'inverse (régénérer le contrat sur du rouge =
> rouvrir l'orphelinage).

## Références

- Multi-tenant : `vm()` dans [src/lib/dbSchema.ts](../src/lib/dbSchema.ts), garde `dbSchema.noHardcodedSchema.test.ts`
