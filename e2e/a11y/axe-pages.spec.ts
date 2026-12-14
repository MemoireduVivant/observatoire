// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Audit a11y industriel — story backlog-a11y-sweep-30-composants (2026-05-03,
 * étendu post-code-review 2026-05-03).
 *
 * Lance axe-core (l'engine sous-jacent à axe DevTools / Lighthouse) sur les
 * pages clés en navigateur réel via Playwright. Couvre :
 *   - calcul du contraste réel (impossible en jsdom)
 *   - validation runtime du DOM final post-hydratation React 19
 *   - règles axe complètes (pas le sous-ensemble jsdom-safe utilisé en
 *     vitest+axe via src/test/axe.ts)
 *   - audit POST-INTERACTION : modales ouvertes, dropdowns déployés (étendu
 *     post-DN6 review : couvre les composants "audit-only" qui ne se rendent
 *     que sur action utilisateur — ChartFullscreenDialog, ShareExportModal,
 *     CustomSelect, FilterBar collapse)
 *
 * **Prérequis pour lancer :**
 *   1. `.env.local` configuré avec accès DB GeoNature
 *   2. `npm run dev` tournant ou laisser webServer Playwright le lancer
 *   3. Site_access désactivé côté admin (sinon home + territoire skippent —
 *      contrat skipIfGated, voir SKIP POLICY ci-dessous)
 *
 * Lancement :
 *   npx playwright test e2e/a11y/axe-pages.spec.ts
 *
 * Cible AC4 : 0 violation critical/serious sur les pages scannées.
 * Score Lighthouse ≥ 90 = action user via Lighthouse extension Chrome
 * (impossible à exécuter programmatiquement sans chrome-launcher + lighthouse
 * en dépendance lourde, hors-scope v0.1.0).
 *
 * **SKIP POLICY (contrat skipIfGated)** :
 *   - skipIfGated=true  → skip silencieux + console.warn si gate active
 *     (page publique normalement accessible — opérateur doit désactiver gate
 *     pour tester pleinement)
 *   - skipIfGated=false → hard fail si gate redirect détectée
 *     (page admin/login devrait toujours répondre 200, pas redirect /acces)
 *
 * **Story 7-33 (2026-05-04, ajusté post-code-review) — Stratégie a11y baseline :**
 *   La baseline E2E pré-7-33 montrait 5 violations critical/serious. Causes-racines
 *   réelles dans `src/**` (garde « tests seulement » 7-33 stricte → pas de patch src dans cette story) :
 *     - `button-name` (CRITICAL) sur StatsToggle X close buttons (icône `<X>` sans aria-label)
 *     - `color-contrast` (SERIOUS) sur les couleurs accent #cd853f sur fond clair
 *       (ratio 2.99 < 4.5:1 WCAG AA)
 *     - `svg-img-alt` (SERIOUS) sur 14+ SVG `role="img"` Nivo sans `<title>` (déjà tracé
 *       en dette acceptée — `<svg role="img">` injecté par Nivo, contournement nécessite
 *       fork ou wrapper)
 *
 *   **Stratégie post-code-review** (regression de progression) :
 *     - Pages `home` + `territoire` page-level : `disableRules([button-name, color-contrast,
 *       svg-img-alt])` → la suite reste bloquante sur toute AUTRE règle WCAG (détecte
 *       l'introduction d'une 4e famille de violation).
 *     - 3 POST-INTERACTION (hamburger, FilterBar, ShareExportModal) : `test.skip` `[7-33 (c)]`
 *       car les composants ouverts héritent des mêmes 3 familles + complications viewport
 *       (hamburger) ou modal nested (ShareExportModal).
 *     - Plafond AC4 catégorie (c) : 3 skips (≤ 5 strict respecté, marge restaurée).
 *     - **Mise à jour 2026-05-04 (story `backlog-a11y-quinn-trous-v010`)** : FilterBar
 *       ré-activé → reste 2 POST-INTERACTION skips (hamburger, ShareExportModal). Voir
 *       le bloc dédié plus bas.
 *   Reprise complète post-v0.1.0 dans story Epic 8 a11y dédiée (cf. deferred-work.md
 *   "Deferred from: code review of 7-33-rebaseline-e2e-playwright").
 *
 * **Story `backlog-a11y-quinn-trous-v010` (2026-05-04) — Reprise partielle :**
 *   AC1 (button-name) + AC2 (color-contrast accent #cd853f → #a76528) résolus dans `src/**`.
 *   - `KNOWN_A11Y_RULES_TO_DISABLE` réduit à `['svg-img-alt']` (D3 reste dette acceptée Epic 8).
 *   - `territoire : FilterBar développé` ré-activé (StatsToggle X désormais accessible).
 *   - `home : menu hamburger` + `ShareExportModal` restaient skippés (repris ci-dessous).
 *
 * **Story `prep-postepic9-2-a11y` (2026-06-04) — Suite 7-33 VIDÉE :**
 *   - 2 derniers `test.skip` `[7-33 (c)]` LEVÉS → tests réels exécutés (`home : menu
 *     hamburger` en viewport mobile + `territoire : ShareExportModal` ouverte), scan
 *     avec `svg-img-alt` seul désactivé (comme page-level + FilterBar). Plus aucun skip
 *     `[7-33 (c)]` dans ce fichier.
 *   - `nested-interactive` RÉACTIVÉ sur la fiche taxon valide (EspeceMap restructuré en
 *     `role="region"` — voir `TAXON_FICHE_RULES_TO_DISABLE` plus bas).
 *   - `color-contrast` RÉACTIVÉ sur les 404 espèce + taxon (token accent au DEFAULT AA
 *     #a76528 ; bases avec valeur stale → scripts/migrate_accent_color_aa.sql).
 *   - Badges Liste Rouge (ListePatrimoniale) : texte accessible (≥ 4.5:1) au lieu de
 *     `text-white` — palette LR inchangée.
 *   `svg-img-alt` (Nivo `<svg role="img">` sans `<title>`, D3) reste l'unique dette
 *   acceptée page-level, distincte de 7-33 (c).
 */
import { test, expect, Page } from '@playwright/test'
import { auditerAxe, KNOWN_A11Y_RULES_TO_DISABLE } from '../helpers/axe'
import { handleGateRedirect, type GatedPageDef } from '../helpers/skip-helpers'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from '../fiches-especes/fixtures'

const PAGES: GatedPageDef[] = [
  { name: 'home', url: '/', skipIfGated: true },
  { name: 'territoire', url: '/territoire/com/80021', skipIfGated: true },
  { name: 'admin-login', url: '/admin/login', skipIfGated: false },
  { name: 'admin', url: '/admin', skipIfGated: true },
]

// Story 7-33 — Pages avec violations a11y connues dans src/**. On désactive les
// règles documentées plutôt que de skipper le test entier : couvre les autres règles
// WCAG (detect Nème famille de violation = vraie régression). Reprise progressive :
//   - 7-33 baseline : 3 règles désactivées (button-name + color-contrast + svg-img-alt)
//   - `backlog-a11y-quinn-trous-v010` (AC1+AC2) : button-name + color-contrast résolus,
//     `KNOWN_A11Y_RULES_TO_DISABLE` réduit à `['svg-img-alt']` seul (D3 = dette Epic 8).
//   - Story backlog-admin-21 (AC10) : balises WCAG, règles désactivées connues, filtre des
//     sévérités et rapport extraits dans `e2e/helpers/axe.ts`, partagés avec le bac à sable.
const PAGES_WITH_KNOWN_A11Y_VIOLATIONS = new Set(['home', 'territoire'])

/**
 * Stabilise la page après navigation. MapLibre / Nivo génèrent du trafic réseau
 * continu (tiles, sockets) qui ne laisse jamais networkidle se résoudre — on
 * attend explicitement un sélecteur stable (canvas MapLibre si présent, ou
 * `body` sinon) puis 500ms pour laisser le layout se stabiliser.
 */
async function waitForStableDOM(page: Page, hasMapCanvas: boolean): Promise<void> {
  if (hasMapCanvas) {
    await page.waitForSelector('canvas.maplibregl-canvas', { timeout: 10_000 }).catch(() => {
      // Pas grave si la carte ne charge pas (gate, pas de données) — on continue.
    })
  } else {
    await page.waitForSelector('body', { timeout: 5_000 })
  }
  await page.waitForTimeout(500) // stabilité layout post-hydratation
}

for (const def of PAGES) {
  test(`a11y axe-core — ${def.name} (${def.url}) — 0 violation critical/serious`, async ({ page }) => {
    const response = await page.goto(def.url)
    // Garantir que la redirect /acces côté middleware Next.js a eu le temps de basculer
    // l'URL avant le check `page.url().includes('/acces')` — sous charge ou avec dev-server
    // lent, page.goto peut résoudre sur la 1ère réponse et l'URL n'a pas encore basculé.
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, def)) return

    expect(response?.ok(), `${def.name} doit répondre 2xx`).toBe(true)

    const hasMapCanvas = def.name === 'home' || def.name === 'territoire'
    await waitForStableDOM(page, hasMapCanvas)

    const criticalSerious = await auditerAxe(page, def.name, {
      desactiver: PAGES_WITH_KNOWN_A11Y_VIOLATIONS.has(def.name) ? KNOWN_A11Y_RULES_TO_DISABLE : [],
    })

    expect(criticalSerious, `Aucune violation critical/serious attendue sur ${def.name}`).toEqual([])
  })
}

// ─── Audits POST-INTERACTION : composants "audit-only" qui ne se rendent que sur action ───
//
// Ces tests cliquent sur un trigger pour ouvrir un composant (modale, dropdown)
// puis scannent axe-core. Ils complètent le sweep statique vitest+jsdom et
// le sweep page-level ci-dessus (qui n'attrapent que le DOM rendu par défaut).
//
// Rationale (post-DN6 review) : les composants "audit-only" classés conformes
// dans docs/accessibility.md §7.4 (ChartFullscreenDialog, ShareExportModal,
// CustomSelect, FilterBar collapse, etc.) reposaient avant cette extension sur
// relecture du code. Cette section couvre runtime axe-core sur leur DOM réel.
//
// PinModal n'est PAS couvert ici : nécessite un share link avec ?pin= (token
// signé) impossible à scripter sans contexte serveur. Documenté dette acceptée
// post-v0.1.0 (cf. deferred-work.md §audit-only PinModal).

test.describe('a11y axe-core — POST-INTERACTION (composants déclenchés par action)', () => {
  test('home : menu hamburger mobile ouvert (Sidebar mobile + subHeader)', async ({ page }) => {
    // Story prep-postepic9-2-a11y AC2 — ex-skip [7-33 (c)] LEVÉ. Les violations
    // src/** qui motivaient le skip (color-contrast accent + button-name) sont
    // résolues (backlog-a11y-quinn-trous-v010 + cette story). On scanne réellement
    // le menu mobile ouvert, en désactivant seulement svg-img-alt (dette Nivo D3,
    // comme les tests page-level + FilterBar).
    await page.setViewportSize({ width: 390, height: 844 }) // viewport mobile (hamburger visible)
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'home', url: '/', skipIfGated: true })) return

    await waitForStableDOM(page, true)

    const hamburger = page.getByRole('button', { name: 'Menu de la page' })
    if (await hamburger.count() === 0) {
      test.skip(true, 'Hamburger non rendu (viewport/markup) — menu mobile non auditable')
      return
    }
    await hamburger.first().click()
    await page.waitForTimeout(300) // ouverture du panneau mobile plein écran

    const violations = await auditerAxe(page, 'home menu hamburger ouvert', { desactiver: KNOWN_A11Y_RULES_TO_DISABLE })

    expect(violations, 'home menu hamburger ouvert : 0 violation critical/serious').toEqual([])
  })

  test('territoire : FilterBar développé (CustomSelect + StatsToggle + SortableToggleList visibles)', async ({ page }) => {
    // Story `backlog-a11y-quinn-trous-v010` (AC4) : ré-activé après résolution AC1 (button-name
    // sur StatsToggle X) + AC2 (color-contrast accent #cd853f → #a76528). svg-img-alt reste
    // dette acceptée Epic 8 (Nivo SVG `role="img"` sans `<title>`).
    await page.goto('/territoire/com/80021')
    if (!handleGateRedirect(page, { name: 'territoire', url: '/territoire/com/80021', skipIfGated: true })) return

    await waitForStableDOM(page, true)

    // Sur desktop, FilterBar est déjà développée par défaut (useMobileInitialCollapse
    // ne replie qu'en mobile). On scanne directement le DOM rendu — StatsToggle X buttons,
    // CustomSelect listbox, SortableToggleList drag handles devraient tous être présents.

    const violations = await auditerAxe(page, 'territoire FilterBar développé', { desactiver: KNOWN_A11Y_RULES_TO_DISABLE })

    expect(violations, 'FilterBar développé : 0 violation critical/serious').toEqual([])
  })

  test('territoire : dropdown ChartExportButton ouvert (couverture ChartFullscreenDialog trigger + dropdown)', async ({ page }) => {
    await page.goto('/territoire/com/80021')
    if (!handleGateRedirect(page, { name: 'territoire', url: '/territoire/com/80021', skipIfGated: true })) return

    await waitForStableDOM(page, true)

    // Le dropdown ChartExportButton est sur chaque chart — cliquer le premier visible
    const dropdownTrigger = page.getByRole('button', { name: "Options d'export" }).first()
    if (await dropdownTrigger.count() === 0) {
      test.skip(true, 'Aucun ChartExportButton rendu (charts pas chargés ou data vide)')
      return
    }
    await dropdownTrigger.click()
    await page.waitForTimeout(200)

    const violations = await auditerAxe(page, 'Dropdown ChartExportButton ouvert')
    expect(violations, 'Dropdown ChartExportButton ouvert : 0 violation critical/serious').toEqual([])
  })

  test('territoire : ShareExportModal ouverte (couverture modal partage)', async ({ page }) => {
    // Story prep-postepic9-2-a11y AC2 — ex-skip [7-33 (c)] LEVÉ. Les violations
    // src/** sous-jacentes (color-contrast badges LR + accent) sont résolues par
    // cette story. On ouvre la modale Partager/Exporter et on scanne, svg-img-alt
    // seul désactivé (dette Nivo D3, comme les autres tests post-interaction).
    await page.goto('/territoire/com/80021')
    if (!handleGateRedirect(page, { name: 'territoire', url: '/territoire/com/80021', skipIfGated: true })) return

    await waitForStableDOM(page, true)

    const shareTrigger = page.getByRole('button', { name: 'Partager' })
    if (await shareTrigger.count() === 0) {
      test.skip(true, 'Bouton Partager non rendu (share désactivé admin) — modale non auditable')
      return
    }
    await shareTrigger.first().click()
    await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(200)

    const violations = await auditerAxe(page, 'territoire ShareExportModal ouverte', { desactiver: KNOWN_A11Y_RULES_TO_DISABLE })

    expect(violations, 'ShareExportModal ouverte : 0 violation critical/serious').toEqual([])
  })
})

// ─── Fiche espèce — Story 8-9 AC9 ────────────────────────────────────────────
//
// Étend l'audit axe-core aux pages `/espece/[cd_ref]` (fiche valide) et
// `/espece/abc` (404 brandée). Cible AC4 : 0 violation critical/serious.
//
// La fiche valide est servie SANS DB, comme la fiche taxon plus bas : bypass de la garde
// serveur (`withFicheBypass`) et mocks des routes client (`mockEspeceClientAPIs`, avec la
// lignée de la fixture Lutra lutra). ⚠️ Jusqu'au 2026-10-05, ce test lisait le statut HTTP
// pour sauter l'audit sans DB : depuis les `loading.tsx` du 2026-09-30, le statut part à 200
// avec l'écran d'attente, et le test auditait la page d'ERREUR (sans `<title>`) en la croyant
// fiche (story backlog-e2e-reprise-3-a11y-axe). L'oracle est désormais le titre de la fiche.
//
// Règles désactivées sur la fiche valide :
//   - `svg-img-alt` : Nivo injecte des `<svg role="img">` sans `<title>` (dette
//     acceptée D3, identique à home/territoire).
//   - La carte MapLibre est exposée comme RÉGION labellisée (`<div role="region"
//     aria-label aria-describedby>`, story prep-postepic9-2-a11y AC1 — ex-`role="img"`
//     8-7 AC10) : l'alt reste fourni, sans imbriquer le canvas focusable dans une image
//     (`nested-interactive` n'est donc PAS désactivé ici).
const ESPECE_VALIDE = FIXTURES_ESPECES.lutraLutra // 60630
const ESPECE_VALIDE_URL = `/espece/${ESPECE_VALIDE.cdRef}`
const ESPECE_404_URL = '/espece/abc'

test.describe('a11y axe-core — fiche espèce (Story 8-9 AC9)', () => {
  test(`fiche valide (${ESPECE_VALIDE_URL}) — 0 violation critical/serious`, async ({ page }) => {
    await page.route('**/api.maptiler.com/**', (r) => r.abort())
    await page.route('**/*.pbf', (r) => r.abort())
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESPECE_VALIDE.cdRef, { stats: { nbObs: 1500 }, espece: ESPECE_VALIDE })
    await page.goto(ESPECE_VALIDE_URL)
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'espece', url: ESPECE_VALIDE_URL, skipIfGated: true })) return

    // Oracle de rendu : la fiche, pas la page d'erreur ni l'écran d'attente.
    await expect(page.getByRole('heading', { level: 1, name: ESPECE_VALIDE.nomVern })).toBeVisible({ timeout: 30_000 })
    await waitForStableDOM(page, true)

    const violations = await auditerAxe(page, `fiche espèce ${ESPECE_VALIDE_URL}`, { desactiver: KNOWN_A11Y_RULES_TO_DISABLE }) // svg-img-alt (Nivo) — cf. en-tête de bloc

    expect(violations, `Aucune violation critical/serious attendue sur ${ESPECE_VALIDE_URL}`).toEqual([])
  })

  test(`404 brandée (${ESPECE_404_URL}) — 0 violation critical/serious`, async ({ page }) => {
    const response = await page.goto(ESPECE_404_URL)
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'espece-404', url: ESPECE_404_URL, skipIfGated: true })) return

    expect(response?.status(), '/espece/abc doit répondre 404').toBe(404)
    await waitForStableDOM(page, false)

    // Story prep-postepic9-2-a11y AC2 — `color-contrast` N'EST PLUS désactivé.
    // Le bouton « Retour » utilise `var(--color-accent)` qui résout désormais au
    // DEFAULT accessible #a76528 (ratio ≥ 4.5:1, WCAG AA). Règle :
    // conserver le token accent, garantir la valeur AA par défaut. Les instances
    // ayant une valeur STALE #cd853f en DB doivent exécuter
    // scripts/migrate_accent_color_aa.sql (correction de précédence au niveau donnée).
    const violations = await auditerAxe(page, `fiche 404 ${ESPECE_404_URL}`)

    expect(violations, `Aucune violation critical/serious attendue sur ${ESPECE_404_URL}`).toEqual([])
  })
})

// ─── Fiche taxon supra — Story 9-9 AC10 ──────────────────────────────────────
//
// Étend l'audit axe-core à `/taxon/famille/{cd_ref valide}` (fiche taxon servie
// SANS DB via le bypass + mocks `/api/taxons/*`) et à la 404 taxon brandée.
// Cible AC4 : 0 violation critical/serious. Checklist UX §12 (nav landmark,
// aria-current, role=img barre statuts agrégés, th scope, aria-expanded déplier)
// couverte par le DOM réel scanné.
//
// Règles désactivées, calquées sur la fiche espèce :
//   - fiche valide : `svg-img-alt` uniquement (Nivo `<svg role="img">` sans
//     `<title>`, dette D3 partagée home/territoire/espèce).
//
// Story prep-postepic9-2-a11y AC1 — `nested-interactive` N'EST PLUS désactivé :
// EspeceMap a été restructuré (le conteneur MapLibre porte désormais `role="region"`
// + aria-label + aria-describedby au lieu d'un wrapper `role="img"` imbriquant le
// canvas focusable + le radiogroup + le bouton toast — cf. src/components/fiche-taxon/
// sections/EspeceMap.tsx). La règle redevient donc BLOQUANTE sur la fiche taxon valide,
// comme sur la fiche espèce.
const TAXON_FICHE_RULES_TO_DISABLE = [...KNOWN_A11Y_RULES_TO_DISABLE]
const TAXON_VALIDE = FIXTURES_TAXONS_SUPRA.canidae // 186214 = Canidae (rang FM)
const TAXON_VALIDE_URL = `/taxon/${TAXON_VALIDE.rang}/${TAXON_VALIDE.cdRef}`
const TAXON_404_URL = '/taxon/genre/1' // rang hors whitelist → 404 brandée sans DB

test.describe('a11y axe-core — fiche taxon supra (Story 9-9 AC10)', () => {
  test(`fiche taxon valide (${TAXON_VALIDE_URL}) — 0 violation critical/serious`, async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAXON_VALIDE.rang, TAXON_VALIDE.cdRef, {
      stats: { nbObs: 4200, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 1200 },
        { cdRef: 60630, nomVern: "Loutre d'Europe", nomValide: 'Lutra lutra', group2: 'Mammifères', nbObs: 90, lrCode: 'VU', protege: true },
      ],
    })
    const response = await page.goto(TAXON_VALIDE_URL)
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'taxon', url: TAXON_VALIDE_URL, skipIfGated: true })) return

    if (response?.status() !== 200) {
      test.skip(true, 'Bypass E2E indisponible (OBS_E2E_BYPASS_SECRET absent) : fiche 404 — audit non applicable')
      return
    }

    // ⛔ Story backlog-sommaire-2 : la carte de la fiche taxon n'est montée qu'à l'APPROCHE du
    // lecteur. Sans ce défilement, axe auditerait le placeholder, et `nested-interactive`,
    // réactivée ci-dessus précisément pour la structure d'`EspeceMap`, ne mordrait plus, en silence.
    const carte = page.getByRole('region', { name: 'Section Carte de répartition' })
    await carte.scrollIntoViewIfNeeded()
    await expect(carte.locator('[data-montage="fait"]')).toHaveCount(1, { timeout: 10_000 })
    await waitForStableDOM(page, true)

    const violations = await auditerAxe(page, `fiche taxon ${TAXON_VALIDE_URL}`, { desactiver: TAXON_FICHE_RULES_TO_DISABLE }) // svg-img-alt (Nivo D3) seul — nested-interactive réactivé (prep-postepic9-2-a11y AC1)

    expect(violations, `Aucune violation critical/serious attendue sur ${TAXON_VALIDE_URL}`).toEqual([])
  })

  test(`404 taxon brandée (${TAXON_404_URL}) — 0 violation critical/serious`, async ({ page }) => {
    const response = await page.goto(TAXON_404_URL)
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'taxon-404', url: TAXON_404_URL, skipIfGated: true })) return

    expect(response?.status(), '/taxon/genre/1 doit répondre 404').toBe(404)
    await waitForStableDOM(page, false)

    // Story prep-postepic9-2-a11y AC2 — `color-contrast` N'EST PLUS désactivé :
    // bouton accent résolu au DEFAULT accessible #a76528 (cf. test 404 espèce +
    // scripts/migrate_accent_color_aa.sql pour les bases avec valeur stale #cd853f).
    const violations = await auditerAxe(page, `404 taxon ${TAXON_404_URL}`)

    expect(violations, `Aucune violation critical/serious attendue sur ${TAXON_404_URL}`).toEqual([])
  })
})
