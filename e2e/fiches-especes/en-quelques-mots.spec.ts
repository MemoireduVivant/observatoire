// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — duo « En quelques mots » SCINDÉ (Epic 16, story 16-10) : parcours NOMINAL
 * sur les deux surfaces (fiche espèce + fiche taxon supra) + accessibilité du
 * carrousel + scan axe-core. L'ancien bloc unique (13-5) est désormais 2 stats
 * demi-écran indépendantes : « Répartition mondiale » (carte GBIF) + « En images »
 * (galerie iNat). Sans base de données : `withFicheBypass` (garde SSR Epic 9) +
 * `mockEspeceClientAPIs`/`mockTaxonClientAPIs` + `mockEnrichissementAPIs`.
 *
 * Couvre :
 *   - AC2/AC3 : 2 sections distinctes (titres dédiés « Répartition mondiale » /
 *               « En images »), carte « présente sur N pays », carrousel + attribution
 *               + lien `source_url` ; le NOM scientifique n'est PLUS rendu dans le bloc
 *               (il vit dans le header). Espèce ET taxon (miroir).
 *   - AC5     : carte + photo présentes → côte à côte (aucune en pleine largeur).
 *   - AC2(13) : carrousel — dots, attribution par slide, nav clavier (focus conservé).
 *   - axe-core : bloc nominal + carte seule — 0 nouveau critical/serious.
 *
 * @story 16-10-scinder-en-quelques-mots-demi-ecran
 * @depends-on src/components/especes/FicheEnQuelquesMotsDuo.tsx
 * @depends-on src/components/especes/PhotoCarousel.tsx
 * @depends-on src/components/especes/RepartitionMondeMap.tsx
 * @invariant region[aria-label="Section Répartition mondiale"] + data-section-key="repartition-monde"
 * @invariant region[aria-label="Section En images"] + data-section-key="galerie-photos"
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockEnrichissementAPIs,
  REPARTITION_NOMINAL,
  PHOTOS_NOMINAL,
  PHOTOS_VIDE,
  ENFANTS_NOMINAL,
  ENFANTS_TOTAL_NOMINAL,
} from './enrichissementFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae

/**
 * WCAG tags + règles exclues = dette Nivo STRUCTURELLE de la fiche (PAS introduite par 16-10) :
 *   - `svg-img-alt` : dette pré-existante (svg role=img sans <title>), cf. e2e/a11y/axe-pages.spec.ts.
 *   - `aria-prohibited-attr` : les barres `<rect>` du chart phéno rendues FOCUSABLES depuis 15-7
 *     (cross-filtering) portent un `aria-label` sans `role` → axe l'interdit. Inhérent aux
 *     composants Nivo `EspecePhenoMois`/`TopTerritoiresBar` (HORS périmètre 16-10), déjà exclue
 *     par e2e/fiches-especes/cross-filtering.spec.ts. On garde le scan STRICT sur le reste —
 *     le duo (carte MapLibre + carrousel `<img>`) n'introduit aucune nouvelle famille.
 */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const KNOWN_RULES_TO_DISABLE = ['svg-img-alt', 'aria-prohibited-attr']

/** Navigue et skippe proprement si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

/** Les 2 stats demi-écran issues de la scission. */
const mapSection = (page: Page): Locator =>
  page.getByRole('region', { name: 'Section Répartition mondiale' })
const gallerySection = (page: Page): Locator =>
  page.getByRole('region', { name: 'Section En images' })

test.describe('Duo « En quelques mots » scindé — parcours nominal (AC2/AC3/AC5)', () => {
  test('fiche espèce : carte « présente sur N pays » + galerie côte à côte, nom retiré', async ({
    page,
  }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_NOMINAL })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const m = mapSection(page)
    const g = gallerySection(page)
    await expect(m).toBeVisible({ timeout: 15_000 })
    await expect(g).toBeVisible()

    // Carte : héros rendu + présence chiffrée (3 pays mockés). « observée dans N pays » est banni
    // depuis `backlog-repartition-B` (`e78ff769`, 2026-07-24) : le compte vit dans le nom
    // accessible de la région carte (`formatPresencePays`).
    await expect(m.locator('[data-testid="repartition-monde-map"]')).toBeVisible()
    await expect(m.getByRole('region', { name: /présente sur 3 pays/i })).toBeVisible()

    // Galerie : ≥1 photo (alt = nom scientifique) + attribution + lien source_url iNat.
    const img = g.locator('img').first()
    await expect(img).toBeVisible()
    await expect(img).toHaveAttribute('alt', /Vulpes vulpes/i)
    await expect(g.getByText(/Alice/)).toBeVisible()
    const lien = g.getByRole('link', { name: 'iNaturalist' }).first()
    await expect(lien).toHaveAttribute('href', PHOTOS_NOMINAL[0].source_url!)

    // AC5 : 2 stats présentes → côte à côte (col-span-1, aucune en pleine largeur).
    await expect(m).toHaveClass(/col-span-1/)
    await expect(g).toHaveClass(/col-span-1/)
    await expect(m).not.toHaveClass(/lg:col-span-2/)
    await expect(g).not.toHaveClass(/lg:col-span-2/)

    // AC3 : le nom scientifique n'est plus rendu en clair dans le duo (il vit dans le header).
    // (On ne trouve « Vulpes vulpes » que comme attribut alt d'image, jamais en texte de section.)
    await expect(m.getByText('Vulpes vulpes', { exact: true })).toHaveCount(0)
  })

  test('fiche taxon supra : carte + galerie ESPÈCES FILLES (légende cliquable), titres dédiés', async ({
    page,
  }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, { stats: { nbObs: 4200 } })
    // Story 18-24 : côté TAXON, la moitié « En images » est la galerie d'espèces
    // filles (route `/enfants-media`), PAS l'espèce représentative (route `/media`).
    await mockEnrichissementAPIs(page, {
      repartition: REPARTITION_NOMINAL,
      enfants: ENFANTS_NOMINAL,
      enfantsTotal: ENFANTS_TOTAL_NOMINAL,
    })

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    const m = mapSection(page)
    const g = gallerySection(page)
    await expect(m).toBeVisible({ timeout: 15_000 })
    await expect(m.locator('[data-testid="repartition-monde-map"]')).toBeVisible()
    await expect(m.getByRole('region', { name: /présente sur 3 pays/i })).toBeVisible()

    // Galerie : 1ʳᵉ espèce fille illustrée (alt = binôme) + légende cliquable → sa fiche.
    const img = g.locator('img').first()
    await expect(img).toBeVisible()
    await expect(img).toHaveAttribute('alt', /Pisaura mirabilis/i)
    const legende = g.getByRole('link', { name: 'Voir la fiche de Pisaure admirable' })
    // Barre finale : les liens internes portent le `trailingSlash` de `next.config.js` (B2, `bd53b27a`).
    await expect(legende).toHaveAttribute('href', new RegExp(`^/espece/${ENFANTS_NOMINAL[0].cd_ref}/?$`))
    // Micro-label « N illustrées sur M » (2 illustrées sur 42).
    await expect(g.getByText(/2 espèces illustrées sur 42/)).toBeVisible()
  })
})

test.describe('Carrousel — navigation + a11y (AC2 hérité 13-6)', () => {
  test('dots, attribution par slide, nav clavier (focus conservé + aria-live)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_NOMINAL })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const g = gallerySection(page)
    await expect(g.locator('img').first()).toBeVisible({ timeout: 15_000 })

    const dots = g.getByRole('tab')
    const live = g.locator('[aria-live="polite"]')
    const next = g.getByRole('button', { name: 'Photo suivante' })

    // Départ : 2 photos → 2 dots, slide 1 sélectionnée, annonce « Photo 1 sur 2 ».
    await expect(dots).toHaveCount(2)
    await expect(dots.nth(0)).toHaveAttribute('aria-selected', 'true')
    await expect(live).toContainText('Photo 1 sur 2')

    // Clic « suivant » (souris) → slide 2 : dot 2 active + attribution mise à jour.
    await next.click()
    await expect(dots.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(g.getByText(/Bob/)).toBeVisible()
    await expect(g.getByText(/CC0/)).toBeVisible()
    await expect(live).toContainText('Photo 2 sur 2')

    // Nav CLAVIER : focus sur « suivant », ArrowLeft → retour slide 1 (focus conservé).
    await next.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(next).toBeFocused()
    await expect(dots.nth(0)).toHaveAttribute('aria-selected', 'true')
    await expect(live).toContainText('Photo 1 sur 2')
  })
})

test.describe('Scan axe-core — fiche espèce avec duo (AC8)', () => {
  /** Scanne axe sur la fiche espèce, exige 0 violation critical/serious. */
  async function scanFiche(page: Page, label: string): Promise<void> {
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .disableRules(KNOWN_RULES_TO_DISABLE)
      .analyze()
    const criticalSerious = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    )
    if (criticalSerious.length > 0) {
      console.error(
        `\n${label} : ${criticalSerious.length} violation(s) critical/serious :\n` +
          criticalSerious
            .map(
              (v) =>
                `  [${v.impact}] ${v.id}: ${v.description}\n    ${v.nodes
                  .map((n) => n.target.join(' '))
                  .join('\n    ')}`,
            )
            .join('\n'),
      )
    }
    expect(criticalSerious, `${label} : 0 violation critical/serious`).toEqual([])
  }

  // Rouge `color-contrast` jusqu'au 2026-10-05 : le bouton « Infos » des cartes portait `text-white/80`
  // sur l'accent (3,57 < 4,5). Corrigé dans `ChartExportButton` (backlog-e2e-reprise-3-a11y-axe).
  test('duo nominal (carte + galerie + attribution) — 0 critical/serious', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_NOMINAL })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    await expect(gallerySection(page).locator('img').first()).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(500) // stabilité layout post-hydratation (carte + carrousel)
    await scanFiche(page, 'fiche espèce — duo nominal')
  })

  // Même historique de contraste que le duo nominal ci-dessus.
  test('carte + cadre sans photo jumeau — 0 critical/serious', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_VIDE })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const m = mapSection(page)
    await expect(m.locator('[data-testid="repartition-monde-map"]')).toBeVisible({ timeout: 15_000 })
    // Sans photo, la galerie garde un cadre d'état vide jumeau depuis 18-19 (`b5d2c8ee`) : la
    // carte n'est plus seule ni en pleine largeur. Le scan couvre donc ce cadre.
    await expect(gallerySection(page).getByRole('img', { name: 'Aucune photo disponible pour ce taxon' })).toBeVisible()
    await expect(m).not.toHaveClass(/lg:col-span-2/)
    await page.waitForTimeout(500)
    await scanFiche(page, 'fiche espèce — carte seule')
  })
})
