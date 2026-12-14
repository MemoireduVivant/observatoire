// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lien « Code source » : au pied des pages et au bas des graphiques intégrés, il mène au code de
 * la version servie. Le serveur de test ne pose pas `APP_SOURCE_CODE_URL` : l'adresse attendue
 * est le dépôt public à l'étiquette `v<version>` de `package.json`.
 */
import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { mockHomeAPIs, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import { FIXTURES_ESPECES, mockEspeceClientAPIs, withFicheBypass } from './fiches-especes/fixtures'

const VERSION: string = JSON.parse(readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8')).version
const ADRESSE = `https://github.com/memoireduvivant/observatoire/tree/v${VERSION}`

async function verifierLien(page: Page) {
  const liens = page.getByRole('link', { name: 'Code source (nouvel onglet)' })
  await expect(liens).toHaveCount(1)
  const lien = liens.first()
  await expect(lien).toBeVisible()
  await expect(lien).toHaveText('Code source')
  await expect(lien).toHaveAttribute('href', ADRESSE)
  await expect(lien).toHaveAttribute('target', '_blank')
  await expect(lien).toHaveAttribute('rel', 'noopener noreferrer')
  return lien
}

test.describe('lien « Code source »', () => {
  test('accueil territoire : dans l’unique pied de page', async ({ page }) => {
    await mockHomeAPIs(page)
    await page.goto(withCleanPreview('/territoires'))
    await page.waitForLoadState('domcontentloaded')
    if (await skipIfAccessGateActive(page)) return
    const lien = await verifierLien(page)
    await expect(page.getByRole('contentinfo')).toHaveCount(1)
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Code source (nouvel onglet)' })).toHaveCount(1)
    expect(await lien.evaluate((el) => el.closest('footer') !== null)).toBe(true)
  })

  test('fiche espèce : dans l’unique pied de page', async ({ page }) => {
    const espece = FIXTURES_ESPECES.lutraLutra
    await page.route('**/api.maptiler.com/**', (r) => r.abort())
    await page.route('**/*.pbf', (r) => r.abort())
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, espece.cdRef, { stats: { nbObs: 1500 }, espece })
    await page.goto(`/espece/${espece.cdRef}`)
    await page.waitForLoadState('domcontentloaded')
    if (await skipIfAccessGateActive(page)) return
    await expect(page.getByRole('heading', { level: 1, name: espece.nomVern })).toBeVisible({ timeout: 30_000 })
    await verifierLien(page)
    await expect(page.getByRole('contentinfo')).toHaveCount(1)
  })

  test('graphique intégré : une ligne dans la vue intégrée, le pied racine masqué', async ({ page }) => {
    await page.goto('/embed/com/80021/phenologie')
    await page.waitForLoadState('domcontentloaded')
    const lien = await verifierLien(page)
    expect(await lien.evaluate((el) => el.closest('.embed-layout') !== null)).toBe(true)
    expect(await lien.evaluate((el) => el.closest('footer') === null)).toBe(true)
    await expect(page.locator('body > footer')).toBeHidden()
    // La ligne tient dans le cadre : la vue intégrée ne défile pas pour la montrer.
    const deborde = await page.evaluate(() => document.scrollingElement!.scrollHeight > window.innerHeight)
    expect(deborde).toBe(false)
  })
})
