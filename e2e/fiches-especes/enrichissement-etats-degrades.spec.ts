// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — duo « En quelques mots » scindé : ÉTATS DÉGRADÉS (Epic 16, story 16-10 ;
 * hérite des cas 13-6). Valeur de premier rang : prouver que les 2 stats demi-écran
 * restent DIGNES quand une donnée d'enrichissement manque — c'est le risque produit
 * principal (la cible AuRA peut n'être que partiellement seedée).
 *
 * ⚠️ Contrat changé par 18-19 (`b5d2c8ee`, 2026-06-20), décision PO assumée (effet vitrine) :
 * EN DUO, une colonne sans donnée n'est plus masquée, elle garde un CADRE D'ÉTAT VIDE jumeau de
 * l'autre, au même format. Cette spec, écrite pour 13-6/16-10 (« une stat sans donnée ne prend
 * AUCUN slot »), a été remise sur ce contrat le 2026-10-05 (backlog-e2e-reprise-2-fiches). Le
 * masquage franc ne subsiste qu'EN SOLO (une seule des deux stats exposée par l'admin).
 *
 * Sans base de données : `withFicheBypass` + mocks routes client + mocks
 * `repartition`/`media`. Couvre :
 *   - AC4 (data) : sans photo → cadre « pas encore de photo » jumeau de la carte.
 *   - AC4-bis    : photo morte au runtime (URL S3 404/abort) → onError → état
 *                  sans-photo digne, JAMAIS d'icône brisée.
 *   - AC4 (data) : sans répartition → cadre « répartition indisponible » jumeau de la galerie.
 *   - AC5        : les deux vides → deux cadres d'état vide, fiche jamais cassée. Espèce + taxon.
 *
 * @story 16-10-scinder-en-quelques-mots-demi-ecran
 * @depends-on src/components/especes/FicheEnQuelquesMotsDuo.tsx
 * @depends-on src/components/especes/PhotoCarousel.tsx
 * @depends-on src/components/especes/RepartitionMondeMapClientLoader.tsx
 * @invariant region[aria-label="Section Répartition mondiale"]/[Section En images] : cadre d'état vide jumeau si vides (18-19)
 * @invariant img[role][aria-label="Aucune photo disponible pour ce taxon"] (état sans-photo digne)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockEnrichissementAPIs,
  killImage,
  REPARTITION_NOMINAL,
  REPARTITION_VIDE,
  PHOTOS_NOMINAL,
  PHOTOS_VIDE,
  PHOTOS_UNE_MORTE,
  DEAD_PHOTO_URL,
} from './enrichissementFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

const mapSection = (page: Page): Locator =>
  page.getByRole('region', { name: 'Section Répartition mondiale' })
const gallerySection = (page: Page): Locator =>
  page.getByRole('region', { name: 'Section En images' })

test.describe('États dégradés du duo enrichissement (masquage par-stat)', () => {
  test('AC4 — sans photo : cadre « pas encore de photo » jumeau de la carte (18-19)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_VIDE })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const m = mapSection(page)
    await expect(m).toBeVisible({ timeout: 15_000 })
    await expect(m.locator('[data-testid="repartition-monde-map"]')).toBeVisible()
    // La galerie garde un cadre d'état vide JUMEAU : les deux colonnes restent appariées.
    const g = gallerySection(page)
    await expect(g.getByRole('img', { name: 'Aucune photo disponible pour ce taxon' })).toBeVisible()
    await expect(g.locator('img')).toHaveCount(0)
    await expect(m).not.toHaveClass(/lg:col-span-2/)
    await expect(g).not.toHaveClass(/lg:col-span-2/)
  })

  test('AC4-bis — photo morte au runtime : état sans-photo digne, pas d’icône brisée', async ({
    page,
  }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_NOMINAL, media: PHOTOS_UNE_MORTE })
    await killImage(page, DEAD_PHOTO_URL) // l'URL S3 hotlinkée renvoie une erreur

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const g = gallerySection(page)
    await expect(g).toBeVisible({ timeout: 15_000 })

    // L'unique photo meurt → onError → état sans-photo digne (visuel neutre de marque).
    await expect(g.getByRole('img', { name: /Aucune photo disponible/i })).toBeVisible({
      timeout: 15_000,
    })
    // JAMAIS l'icône d'image brisée : l'<img> morte n'est plus dans le DOM.
    await expect(g.locator(`img[src="${DEAD_PHOTO_URL}"]`)).toHaveCount(0)
    // La carte reste présente (les 2 stats côte à côte, l'enrichissement reste digne).
    const m = mapSection(page)
    await expect(m.locator('[data-testid="repartition-monde-map"]')).toBeVisible()
    // Layout non affecté : photo morte ≠ galerie absente → presentCount reste 2 → col-span-1 chacune.
    await expect(m).not.toHaveClass(/lg:col-span-2/)
    await expect(g).not.toHaveClass(/lg:col-span-2/)
  })

  test('AC4 — sans répartition : cadre « répartition indisponible » jumeau de la galerie (18-19)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_VIDE, media: PHOTOS_NOMINAL })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    const g = gallerySection(page)
    await expect(g).toBeVisible({ timeout: 15_000 })
    // La carte garde un cadre d'état vide JUMEAU (ni carte vide, ni « 0 pays »).
    const m = mapSection(page)
    await expect(m.getByRole('img', { name: 'Répartition mondiale indisponible pour ce taxon' })).toBeVisible()
    await expect(m.locator('[data-testid="repartition-monde-map"]')).toHaveCount(0)
    await expect(m).not.toHaveClass(/lg:col-span-2/)
    await expect(g).not.toHaveClass(/lg:col-span-2/)
    // Le carrousel s'affiche normalement.
    await expect(g.locator('img').first()).toBeVisible()
  })

  test('AC5 — les deux vides (espèce) : deux cadres d\'état vide, fiche jamais cassée', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, { stats: { nbObs: 1200 }, espece: ESP })
    // Fallback 42P01 simulé : les deux routes renvoient des listes vides.
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_VIDE, media: PHOTOS_VIDE })

    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // La fiche se charge sans erreur (en-tête + carte d'occurrence présentes).
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toBeVisible()
    // Les 2 stats demi-écran en cadres d'état vide jumeaux (18-19) — instance fraîche digne.
    await expect(mapSection(page).getByRole('img', { name: 'Répartition mondiale indisponible pour ce taxon' })).toBeVisible()
    await expect(gallerySection(page).getByRole('img', { name: 'Aucune photo disponible pour ce taxon' })).toBeVisible()
    await expect(mapSection(page).locator('[data-testid="repartition-monde-map"]')).toHaveCount(0)
  })

  test('AC5 — les deux vides (taxon) : deux cadres d\'état vide, fiche jamais cassée', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, { stats: { nbObs: 4200 } })
    await mockEnrichissementAPIs(page, { repartition: REPARTITION_VIDE, media: PHOTOS_VIDE })

    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByRole('heading', { level: 1, name: TAX.nomFr })).toBeVisible({
      timeout: 15_000,
    })
    // La fiche taxon reste fonctionnelle (carte de densité mailles présente).
    await expect(page.getByRole('region', { name: 'Section Carte de répartition' })).toBeVisible()
    // Les 2 stats demi-écran en cadres d'état vide jumeaux (18-19). La galerie d'un taxon supra
    // parle des photos de ses ESPÈCES (galerie filles, 18-24).
    await expect(mapSection(page).getByRole('img', { name: 'Répartition mondiale indisponible pour ce taxon' })).toBeVisible()
    await expect(gallerySection(page).getByRole('img', { name: 'Aucune photo d\'espèce disponible pour ce taxon' })).toBeVisible()
  })
})
