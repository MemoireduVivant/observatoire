// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — fiche taxon par rang : les 5 rangs supra (règne…famille). Story 9-9 AC5.
 *
 * Chaque `/taxon/{rang}/{cd_ref}` rend une fiche COMPLÈTE : en-tête (surtitre =
 * libellé du rang, titre = lb_nom), KPI, fil d'Ariane tronqué, carte de
 * répartition, bloc « Espèces de ce taxon ». Parcours servis SANS DB via
 * `withFicheBypass` (garde SSR + lignée ancêtre du fil) + `mockTaxonClientAPIs`
 * (endpoints `/api/taxons/*`).
 */
import { test, expect } from '@playwright/test'
import {
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockTaxonClientAPIs,
  type TaxonSupraFixture,
} from './fixtures'

/** Libellé attendu du surtitre (RANG_LIBELLE — phylum → « Embranchement »). */
const RANG_LIBELLE: Record<string, string> = {
  regne: 'Règne',
  phylum: 'Embranchement',
  classe: 'Classe',
  ordre: 'Ordre',
  famille: 'Famille',
}

// Lignée cohérente Mammalia : un fixture par rang supra.
const PAR_RANG: TaxonSupraFixture[] = [
  FIXTURES_TAXONS_SUPRA.animalia,
  FIXTURES_TAXONS_SUPRA.chordata,
  FIXTURES_TAXONS_SUPRA.mammalia,
  FIXTURES_TAXONS_SUPRA.carnivora,
  FIXTURES_TAXONS_SUPRA.canidae,
]

const SEED_ESPECES = [
  { cdRef: 60585, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 1200 },
  { cdRef: 60630, nomVern: "Loutre d'Europe", nomValide: 'Lutra lutra', group2: 'Mammifères', nbObs: 90, lrCode: 'VU', protege: true },
]

for (const fx of PAR_RANG) {
  test(`/taxon/${fx.rang}/${fx.cdRef} (${fx.lbNom}) → fiche complète`, async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, fx.rang, fx.cdRef, {
      stats: { nbObs: 4200, nbEspeces: SEED_ESPECES.length },
      especes: SEED_ESPECES,
    })

    const response = await page.goto(`/taxon/${fx.rang}/${fx.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (page.url().includes('/acces')) {
      test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
      return
    }

    // Pas une 404 : la fiche valide se rend.
    expect(response?.status(), `${fx.lbNom} doit répondre 200`).toBe(200)
    await expect(page.getByRole('heading', { name: 'Taxon introuvable' })).toHaveCount(0)

    // En-tête : titre = nom français seul (18-43) + surtitre = libellé du rang.
    const h1 = page.getByRole('heading', { level: 1, name: fx.nomFr })
    await expect(h1).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(RANG_LIBELLE[fx.rang], { exact: true }).first()).toBeVisible()

    // Fil d'Ariane taxonomique présent.
    await expect(page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })).toBeVisible()

    // Carte de répartition + bloc Espèces de ce taxon rendus.
    await expect(page.getByRole('region', { name: 'Section Carte de répartition' })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Espèces de ce taxon/i })).toBeVisible()
  })
}

// Story prep-postepic10-16 — la PLAGE chiffrée s'affiche AUSSI sur la fiche (surface
// TaxonAPropos), même formulation que le panneau /especes (asymétrie 10-15 fermée).
test("/taxon/ordre/{cd_ref} — section « À propos » affiche la plage chiffrée (10-16)", async ({ page }) => {
  const fx = FIXTURES_TAXONS_SUPRA.carnivora
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, fx.rang, fx.cdRef, {
    stats: { nbObs: 4200, nbEspeces: SEED_ESPECES.length },
    especes: SEED_ESPECES,
    description: {
      text: 'Les carnivores sont un ordre de mammifères.',
      dateGeoMa: 66,
      dateGeoMaEnd: 56,
      dateGeoLabel: 'Paléocène',
    },
  })

  const response = await page.goto(`/taxon/${fx.rang}/${fx.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }
  expect(response?.status()).toBe(200)

  const apropos = page.getByRole('region', { name: 'Section À propos' })
  await expect(apropos).toBeVisible({ timeout: 15_000 })
  await expect(apropos).toContainText(/Apparu au Paléocène \(-66 à -56 millions d'années\)/i)
})
