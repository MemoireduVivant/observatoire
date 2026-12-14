// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — axe taxo `single` « Affiner sous ce <rang> » + présence axe-aware (Epic 17,
 * story 17-5, AC-9.5 / AC-9.7.1 / AC-9.7.2 / AC-A6 / garde de la visu consommatrice).
 *
 * Sans DB : `withFicheBypass` (garde SSR signée) + mocks `page.route` des routes client
 * (`/stats`, `/especes`, `/mailles`, `/territoires`, `/observations-filtrables`).
 *
 * Oracle (OBS_FILTRABLES_CANIDAE) : famille Canidae à 2 espèces → axe taxo
 * `famille→nom_valide` (Q4) à 2 sous-groupes ⇒ contrôle présent (≥2 valeurs, AC-9.1) ET
 * une visu phéno visible le consomme (effet visible = phéno re-dérivée, garde de la visu consommatrice).
 *
 *   - AC-9.5 : sur fiche ESPÈCE (mono-cd_ref), le contrôle taxo est ABSENT du DOM
 *     (toHaveCount(0)) ; sur fiche TAXON supra multi-espèces, il est PRÉSENT.
 *   - AC-9.7.1/9.7.2 : radio mono-sélection (remplacement de branche) + retour au défaut
 *     « Toute la famille » par la croix du chip réversible (AC-A6 d).
 *   - Anti-vide (AC-9.7.3) : une séquence de clics ne fait JAMAIS tomber la fiche en état vide.
 *
 * CI = source de vérité. `withFicheBypass` TOUJOURS avant `goto`.
 *
 * @story epic17-5-axes-axe-aware-single
 * @depends-on src/components/fiche-taxon/sections/FicheAffinerSousTaxon.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx
 * @invariant data-testid="fiche-affiner-taxo" (contrôle taxo ancré sous le fil d'Ariane)
 */
import { test, expect, type Page } from '@playwright/test'
import {
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  OBS_FILTRABLES_CANIDAE,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
  KPI_NB_OBS_CROSS,
} from './ficheFiltresFixtures'

const ESP = FIXTURES_ESPECES.vulpesVulpes
const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214

/** Navigue ; skip propre si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

const affinerCtrl = (page: Page) => page.getByTestId('fiche-affiner-taxo')
const affinerChip = (page: Page) => page.getByTestId('fiche-affiner-taxo-chip')

test.describe('17-5 — axe taxo single « Affiner sous… » + présence axe-aware', () => {
  test('fiche ESPÈCE mono-cd_ref → contrôle taxo ABSENT du DOM (AC-9.5)', async ({ page }) => {
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, ESP.cdRef, {
      stats: { nbObs: KPI_NB_OBS_CROSS, pheno: PHENO_CROSS },
      espece: ESP,
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/espece/${ESP.cdRef}`))) return

    // La fiche espèce est rendue (nom scientifique visible)…
    await expect(page.getByText('Vulpes vulpes').first()).toBeVisible({ timeout: 15_000 })
    // …et l'axe taxo (réservé au taxon supra) est ABSENT du DOM (pas masqué CSS).
    await expect(affinerCtrl(page)).toHaveCount(0)
  })

  test('fiche TAXON supra multi-espèces → contrôle présent + chip réversible + jamais vide', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      stats: { nbObs: 500, pheno: PHENO_CROSS },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150, lrCode: 'VU', protege: true },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    // AC-9.5 / AC-9.1 : contrôle présent (2 sous-groupes nom_valide ≥2 + phéno visible).
    const ctrl = affinerCtrl(page)
    await expect(ctrl).toBeVisible({ timeout: 15_000 })
    // AC-A6 c : option par défaut « Toute la famille (Canidae) » présélectionnée.
    await expect(ctrl.getByRole('radio', { name: 'Toute la famille (Canidae)' })).toBeChecked()

    // AC-9.7.1 : sélection d'un sous-groupe (radio mono-sélection) → chip « Affiné : … ».
    await ctrl.getByRole('radio', { name: 'Vulpes vulpes' }).check({ force: true })
    await expect(affinerChip(page)).toContainText('Vulpes vulpes')

    // AC-9.7.2 / AC-A6 d : la croix du chip ramène au défaut « Toute la famille » (chip absent).
    await page.getByRole('button', { name: "Retirer l'affinage Vulpes vulpes" }).click()
    await expect(affinerChip(page)).toHaveCount(0)
    await expect(ctrl.getByRole('radio', { name: 'Toute la famille (Canidae)' })).toBeChecked()

    // AC-9.7.3 (anti-vide) : enchaîner les sous-groupes ne fait JAMAIS tomber la fiche en
    // état vide — le contenu reste rendu (le moteur neutralise tout zéro-résultat).
    await ctrl.getByRole('radio', { name: 'Canis lupus' }).check({ force: true })
    await ctrl.getByRole('radio', { name: 'Vulpes vulpes' }).check({ force: true })
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible()
    await expect(affinerChip(page)).toContainText('Vulpes vulpes')
  })
})
