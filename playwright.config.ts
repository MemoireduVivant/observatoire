// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { defineConfig, devices } from '@playwright/test'

// Story 9-2 : secret de test pour le bypass fiche valide sans DB.
// En CI : injecter OBS_E2E_BYPASS_SECRET dans les secrets du workflow.
// En local : définir dans .env.local (non commité) ou laisser vide (specs bypass skippées).
// La même valeur doit être passée à Next.js (variable d'env du serveur de dev).
const E2E_BYPASS_SECRET = process.env.OBS_E2E_BYPASS_SECRET

// Source de vérité unique du baseURL E2E (serveur Next + baseURL Playwright + URL
// du cookie bypass dans fixtures.ts). Overridable via PLAYWRIGHT_BASE_URL pour
// couvrir un port non-standard (ex. 3001 en cas de conflit) sans échec silencieux
// d'`addCookies` ciblant une mauvaise origine.
export const E2E_BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000'

// Répertoires HORS de toute suite Playwright « ordinaire », nommés UNE SEULE FOIS
// (story 28-0.1, D1). Le jour où un quatrième serveur dédié apparaît, une liste recopiée
// en oublierait un et le projet concerné exécuterait des specs prévues pour un autre
// serveur : elles échoueraient, et l'échec ne nommerait pas la cause.
//
// `e2e/__meta__/**` héberge des tests VITEST (sentinelle @depends-on, backlog-realign-tree-e2e,
// garde des projets Playwright 28-0.1), pas des specs Playwright — on les ignore ici (ils
// tournent dans `npm run test`).
// `e2e/garde-mode/**` (story 12-1) tourne sur un serveur dédié `APP_MODE=territoire`
// (playwright.garde-mode.config.ts) : exclu de la suite bypass (mode `dual` = pas de
// redirection ⇒ ces specs y échoueraient).
// `e2e/halo/**` (story backlog-halo-labels-zoom-trois-moteurs) tourne sous une config DÉDIÉE aux
// trois moteurs (playwright.halo.config.ts) : Chromium, WebKit et Firefox, que la suite principale
// n'installe pas.
// `e2e/beta-on/**` (story 14-4) tourne sur un serveur dédié `BETA_PDF=1`
// (playwright.beta-on.config.ts) : exclu ici, où le défaut OFF s'applique ⇒ l'onglet PDF
// qu'ils attendent n'y est pas rendu. Le pendant « défaut OFF » vit dans
// `e2e/preview/beta-features-14-4.spec.ts` : il ouvre la modale Partager, qui exige une
// configuration d'instance (voir `e2e/preview/**` ci-dessous).
// `e2e/bas/**` (story backlog-admin-01-bas-e2e-smoke) tourne sur un serveur dédié
// `SANDBOX_ADMIN_ENABLED=true` (playwright.bas.config.ts) : exclu ici, où `/admin` redirige
// vers `/admin/login` faute de session ⇒ aucun de ses parcours anonymes n'y aboutirait.
// `e2e/preview/**` (story backlog-e2e-reprise-1-preview-inerte) tourne sur un serveur dédié
// `SANDBOX_ADMIN_ENABLED=true` (playwright.preview.config.ts) : ses specs allument partage,
// téléchargement et menus par `?preview=`, qui est INERTE ici depuis BAS-1. Ce serveur-ci n'est
// pas mis en bac à sable : il resterait sinon un tenant réel en apparence seulement.
const HORS_SUITE = [
  '**/__meta__/**',
  '**/garde-mode/**',
  '**/beta-on/**',
  '**/halo/**',
  '**/bas/**',
  '**/preview/**',
]

export default defineConfig({
  testDir: './e2e',
  // Filet de niveau CONFIG : il vaut pour tout projet qui ne déclare pas le sien — donc
  // pour `mobile` ci-dessous, et pour tout projet futur qui oublierait un répertoire.
  testIgnore: HORS_SUITE,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  // Story backlog-ci-e2e-suite-verte (AC4) — en CI, une casse MASSIVE (fixture partagée, mock
  // aveugle…) arrête le job EN ROUGE au 10ᵉ échec, au lieu de le laisser couper par son
  // `timeout-minutes` : un job coupé sort `cancelled`, sans rapport ni nom de test, et c'est ainsi
  // que la CI a menti de juin à octobre 2026. Les 10 premiers rouges suffisent à nommer la cause.
  // En local, 0 = aucune limite : on veut l'inventaire complet.
  maxFailures: process.env.CI ? 10 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'html',
  use: {
    baseURL: E2E_BASE_URL,
    // ⛔ PAS de `reducedMotion` ici (story backlog-publication-3b-playwright-e2e, décision D3,
    // mesurée les 2026-11-30 et 2026-12-01). Une clé `reducedMotion: 'reduce'` a été posée ici le
    // 2026-06-07 et présentée comme « indispensable au drill-escalier » de l'arbre `/especes` ; jusqu'à
    // Playwright 1.62 elle était INERTE (ignorée sans un mot) : la suite principale a donc toujours
    // tourné sans mouvement réduit. Playwright 1.63 l'a rendue effective. Mesurée sur la suite complète
    // sous 1.65.1, elle fait échouer deux tests qui passent sans elle, joués seuls trois fois de chaque
    // côté : `especes/representation-switch.spec.ts` (« cliquer « Parcourir »… ») et
    // `mobile/partager-plein-ecran-backlog-smartphone-3.spec.ts` (fiche espèce, paysage 844 × 390).
    // Elle est donc retirée et la suite garde le comportement qu'elle a toujours eu. La rallumer est
    // l'objet de l'item `E2E-REDUCED-MOTION-INERTE` de `deferred-work.md`, qui porte la mesure. Un
    // test qui a besoin du mouvement réduit le pose lui-même : `page.emulateMedia({ reducedMotion:
    // 'reduce' })`, qui a toujours fonctionné (mesuré par l'item `28-1.1-D`), ou
    // `test.use({ reducedMotion: 'reduce' })`, effectif seulement depuis Playwright 1.63.
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // Évite les erreurs WebGL sur headless
    launchOptions: { args: ['--disable-gpu'] },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // ⚠️ Un `testIgnore` de PROJET **REMPLACE** celui de la config, il ne s'y ajoute pas
      // (types de Playwright, relus en 1.65.1 le 2026-12-01 : « Use `testConfig.testIgnore` to change
      // this option for all projects »). La liste posée ici doit donc être COMPLÈTE : `HORS_SUITE`
      // **plus** `'**/mobile/**'`. Écrire `testIgnore: ['**/mobile/**']` seul compile, s'exécute, et
      // réintroduit silencieusement `__meta__` / `garde-mode` / `beta-on` dans la suite
      // principale. Témoin d'une erreur ici : `--project=chromium --list` ne dit plus
      // « Total: 474 tests in 119 files » (relevé le 2026-12-01 sous Playwright 1.65.1 ; la
      // collecte grandit avec la suite, l'écart se lit fichier par fichier, pas au total).
      //
      // ⛔ Le motif est `'**/mobile/**'`, un SEGMENT DE CHEMIN, jamais `'**/*mobile*'` : le
      // dépôt porte déjà des specs dont le NOM contient « mobile » (responsive-mobile,
      // fil-ariane-mobile, especes-mobile-drawer) et qui doivent rester ici. La forme `**/`
      // est aussi ce qui garantit la morsure, la correspondance se faisant sur le chemin absolu.
      testIgnore: [...HORS_SUITE, '**/mobile/**'],
    },
    {
      // Story 28-0.1 — le seul projet qui porte le DOIGT. Tout ce qui vit sous `e2e/mobile/`
      // hérite du tactile, de 390 px et de `(pointer: coarse)` ; rien d'autre n'y entre.
      // Corollaire exécutable de la règle R7 de l'Epic 28 (`/admin/*` hors doctrine mobile) :
      // `e2e/admin/**` ne peut pas entrer dans ce projet, aujourd'hui ni après un ajout, et
      // aucune liste noire n'est à maintenir pour cela.
      //
      // ⚠️ 390 × 844 est une valeur de CONFIGURATION, pas une vérité d'appareil. Toute autre
      // largeur (768, 412, 360, 664…) est un PARAMÈTRE DE TEST : `test.use({ viewport })` ou
      // `setViewportSize()` dans la spec qui en a besoin, jamais un second projet.
      // ⚠️ `deviceScaleFactor: 2` alors que l'iPhone 13 réel est à 3 : la valeur n'entre que
      // dans le rendu des captures et l'Epic n'a aucun AC de capture automatisée. Presque
      // inerte, notée pour qu'on ne la « corrige » pas en croyant réparer quelque chose.
      // ⚠️ `devices['iPhone 13']` n'est PAS utilisé : son `defaultBrowserType` est `webkit`,
      // que la CI n'installe pas (`playwright install --with-deps chromium`) — le job
      // échouerait au lancement du navigateur, pas au premier assert.
      //
      // ⚠️ Séparateurs `/` dans le `testMatch` : ne mordrait pas sous Windows. Le dépôt est
      // macOS + Ubuntu (CI) — limite assumée et nommée, pas un oubli.
      //
      // ⛔ ANGLE MORT NOMMÉ (revue adverse du 2026-09-04) : le `userAgent` reste celui de
      // `devices['Desktop Chrome']`. Ce projet a le DOIGT et la LARGEUR, il n'a pas l'IDENTITÉ
      // d'un téléphone. C'est sans effet sur l'Epic 28, dont tous les AC portent sur la mise en
      // page (media queries, `(pointer: coarse)`, débordement) — et c'est délibéré : poser un UA
      // mobile ferait basculer toute logique tierce qui renifle l'UA, sans qu'aucun AC ne le
      // demande. ⚠️ Mais un futur AC qui dépendrait de l'UA passerait ici pour de MAUVAISES
      // raisons : le poser alors, en le mesurant, jamais « pour faire propre ».
      name: 'mobile',
      testMatch: /e2e\/mobile\/.*\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: E2E_BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Transmet le secret au serveur Next.js pour que resolveFicheBypass puisse valider le cookie.
    // Story backlog-visites-1-moteur (AC9) : `VISITES_INSTANCE=__test__` ouvre le parcours de test
    // du moteur de visite (valeur réservée, sans effet hors `next dev`). Sans visite en cours,
    // l'amorce ne charge rien : les autres specs ne voient aucune différence, et la spec
    // `e2e/visites/moteur.spec.ts` le vérifie sur la liste des requêtes.
    env: {
      VISITES_INSTANCE: '__test__',
      ...(E2E_BYPASS_SECRET ? { OBS_E2E_BYPASS_SECRET: E2E_BYPASS_SECRET } : {}),
    },
  },
})
