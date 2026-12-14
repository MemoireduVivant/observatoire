// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — fil d'Ariane taxonomique sur mobile (viewport 360px). Story 9-9 AC9.
 *
 * Comportement attendu (Story 9-6, UX §11) : sur petit écran le fil est
 * scrollable horizontalement (overflow-x), sans retour à la ligne (flex-nowrap),
 * avec scroll-snap (snap-x) calé sur le rang courant (snap-end) et un fade-out
 * à gauche (mask-image linear-gradient). Servi sans DB via `withFicheBypass` +
 * `mockTaxonClientAPIs`.
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'

const CL = FIXTURES_TAXONS_SUPRA.mammalia // 186206 = Mammalia (rang CL)

test('fil d\'Ariane mobile : scroll horizontal, no-wrap, snap rang courant, fade-out (AC9)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, CL.rang, CL.cdRef, {
    stats: { nbObs: 4200, nbEspeces: 5 },
    especes: [{ cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 1200 }],
  })

  await page.goto(`/taxon/${CL.rang}/${CL.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  const fil = page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
  await expect(fil).toBeVisible({ timeout: 15_000 })

  const ol = fil.locator('ol')
  const styles = await ol.evaluate((el) => {
    const s = getComputedStyle(el)
    return {
      overflowX: s.overflowX,
      flexWrap: s.flexWrap,
      scrollSnapType: s.scrollSnapType,
      maskImage: s.maskImage || (s as unknown as { webkitMaskImage?: string }).webkitMaskImage || '',
    }
  })

  expect(styles.overflowX, 'fil scrollable horizontalement').toMatch(/auto|scroll/)
  expect(styles.flexWrap, 'pas de retour à la ligne').toBe('nowrap')
  expect(styles.scrollSnapType, 'scroll-snap activé sur l\'axe x').toContain('x')
  expect(styles.maskImage, 'fade-out gauche (mask-image gradient)').toContain('gradient')

  // Snap calé sur le rang courant : exactement un item porte snap-end.
  await expect(ol.locator('li.snap-end')).toHaveCount(1)
  // Story 18-43 — rang courant en français + latin conservé (les deux visibles).
  const current = fil.locator('[aria-current="page"]')
  await expect(current).toContainText('Mammifères') // français
  await expect(current).toContainText(CL.lbNom) // latin « Mammalia » conservé
})
