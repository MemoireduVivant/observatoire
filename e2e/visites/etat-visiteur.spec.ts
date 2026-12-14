// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-4-etat-visiteur` (AC5) : après une visite, le visiteur garde ses filtres
 * ou retrouve sa vue de départ, et le stand repart à zéro d'un clic. Sans base.
 *
 * Parcours de test `etat` (`src/content/visites/__fixtures__/test.tsx`) : une bulle sur une page de
 * zone servie par les mocks, puis une carte de fin. Le filtre est posé par l'adresse
 * (`?selectedMois=6`, restauré par `applyFiltersFromURL`), comme dans
 * `e2e/badge-filtre-actif-19-14.spec.ts` : déterministe, sans dépendre du rendu d'un graphique.
 *
 * La visite est lancée par un CLIC sur un lien de la page, jamais par `page.goto` : c'est le seul
 * moyen de vérifier que le navigateur transmet bien le `Referer` à la route (piège de la story,
 * `Referrer-Policy: strict-origin-when-cross-origin`).
 *
 * ⛔ Jamais `withCleanPreview` ici : sous `?preview=`, la visite ne démarre pas (D1-17).
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'

const TYPE = 'znieff'
const ZONE = `/territoire/${TYPE}/${MOCK_ZONE_CODE}/`
const BADGE = '[data-testid="kpi-filter-badge"]'

const bulle = (page: Page) => page.locator('.driver-popover')
// Par son attribut : le panneau d'erreurs du serveur de développement de Next 16 est lui aussi
// une fenêtre modale (voir `cartes.spec.ts`).
const carte = (page: Page) => page.locator('[data-visite-carte][role="dialog"][aria-modal="true"]')

/** Lance la visite depuis la page courante, par un vrai lien (le `Referer` part avec le clic). */
async function lancerDepuisLaPage(page: Page) {
  await page.evaluate(() => {
    const a = document.createElement('a')
    a.href = '/visite/etat/'
    a.textContent = 'Lancer la visite'
    a.id = 'lancer-visite-test'
    a.style.cssText = 'position:fixed;top:8px;left:8px;z-index:99999;background:#fff;padding:8px'
    document.body.appendChild(a)
  })
  await page.locator('#lancer-visite-test').click()
}

async function poserCible(page: Page) {
  await page.evaluate(() => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = 'Cible 1'
    b.setAttribute('data-tour', 'visite-test-1')
    b.style.cssText = 'position:fixed;top:96px;left:16px;z-index:40;min-height:44px;padding:0 12px'
    document.body.appendChild(b)
  })
}

async function attendreZone(page: Page) {
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
}

test.describe('visites · état du visiteur', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  })

  test('AC5 · quitter garde le filtre et l’annonce ; « Revenir » ramène à la vue de départ', async ({ page }) => {
    const res = await page.request.get('/visite/etat/', { maxRedirects: 0 })
    expect(res.status(), 'Le serveur E2E doit tourner avec VISITES_INSTANCE=__test__ (playwright.config.ts).').toBe(307)

    await page.goto('/territoires/')
    await lancerDepuisLaPage(page)
    await expect(page).toHaveURL(new RegExp(`${ZONE}$`))
    await attendreZone(page)

    // Le visiteur pose un filtre pendant la visite (la visite reprend après le chargement).
    await page.goto(`${ZONE}?selectedMois=6`)
    await attendreZone(page)
    await poserCible(page)
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Regardez cet élément.')
    await expect(page.locator(BADGE)).toBeVisible({ timeout: 15_000 })

    await bulle(page).getByRole('button', { name: 'Quitter' }).click()
    await expect(bulle(page)).toHaveCount(0)
    // Rien n'est défait : le filtre est toujours là, et le toast le dit.
    await expect(page.getByText('Visite quittée, vos filtres sont conservés.')).toBeVisible()
    await expect(page.locator(BADGE)).toBeVisible()
    await expect(page).toHaveURL(/selectedMois=6/)

    await page.getByRole('button', { name: 'Revenir à ma vue de départ' }).click()
    await expect(page).toHaveURL(/\/territoires\/$/)
  })

  test('AC5 · relancer, aller au bout, « Recommencer » : le filtre a disparu, la visite repart du début', async ({ page }) => {
    await page.goto(ZONE)
    await attendreZone(page)
    await lancerDepuisLaPage(page)
    await expect(page).toHaveURL(new RegExp(`${ZONE}$`))

    await page.goto(`${ZONE}?selectedMois=6`)
    await attendreZone(page)
    await poserCible(page)
    await expect(page.locator(BADGE)).toBeVisible({ timeout: 15_000 })
    await bulle(page).getByRole('button', { name: 'J’ai vu' }).click()

    await expect(carte(page)).toHaveAccessibleName('La fin de l’essai')
    // D4-2 : « Explorer librement l’observatoire » est le défaut ; une vue de départ existe, « Revenir » est proposé.
    await expect(carte(page).getByRole('button', { name: 'Explorer librement l’observatoire' })).toBeFocused()
    await expect(carte(page).getByRole('button', { name: 'Revenir à ma vue de départ' })).toBeVisible()

    await carte(page).getByRole('button', { name: 'Recommencer pour le visiteur suivant' }).click()
    await expect(page).toHaveURL(new RegExp(`${ZONE}$`))
    await attendreZone(page)
    await poserCible(page)
    // Le poste est à zéro : plus de filtre, la visite repart de la première étape.
    await expect(bulle(page).locator('.driver-popover-title')).toHaveText('Regardez cet élément.')
    await expect(page.locator(BADGE)).toHaveCount(0)
    expect(await page.evaluate(() => window.localStorage.getItem('obs-visite-faites:v1'))).toBeNull()
    expect(await page.evaluate(() => JSON.parse(window.sessionStorage.getItem('obs-visite:v1') ?? 'null'))).toMatchObject({
      parcours: 'etat',
      etape: 0,
    })
    // Lancé par le stand (`?src=stand`) : pas de vue de départ, jamais celle du visiteur précédent.
    expect(
      await page.evaluate(() => 'retour' in JSON.parse(window.sessionStorage.getItem('obs-visite:v1') ?? '{}')),
    ).toBe(false)
  })
})
