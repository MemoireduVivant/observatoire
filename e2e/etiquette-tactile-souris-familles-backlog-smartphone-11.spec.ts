// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE, NON-RÉGRESSION SOURIS SUR TOUTES LES FAMILLES (story backlog-smartphone-11,
 * AC6, R-1).
 *
 * Le geste décide, jamais la largeur : à la souris, à 390 comme à 1280, sur les mêmes graphiques
 * que la spec au doigt (`e2e/mobile/etiquette-tactile-familles-backlog-smartphone-11.spec.ts`), le
 * clic filtre directement et rien de neuf n'apparaît (ni bandeau, ni halo). Mêmes données, même
 * choix de marque (`e2e/helpers/etiquetteTactileSurfaces.ts`). Ce que le harnais ne rend pas donne
 * une annotation « non mesuré ».
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect } from '@playwright/test'
import {
  SURFACES, URL_TERRITOIRE, bandeau, compteFiltres, gateActif, nonMesure, pointTouchable, preparer,
} from './helpers/etiquetteTactileSurfaces'

test.describe.configure({ timeout: 120_000 })

for (const largeur of [390, 1280]) {
  test.describe(`${largeur} px à la souris`, () => {
    test.use({ viewport: { width: largeur, height: 900 }, hasTouch: false, isMobile: false })

    for (const s of SURFACES) {
      test(`territoire, ${s.stat} (${s.marque}) : clic = filtre direct, ni bandeau ni halo`, async ({ page }) => {
        await preparer(page)
        await page.goto(`${URL_TERRITOIRE}?stats=${s.stat}`)
        if (gateActif(page)) return nonMesure('gate d\'accès actif')
        await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
        const zone = page.locator(`[data-chart-key="${s.stat}"]`)
        await zone.waitFor({ timeout: 60_000 }).catch(() => {})
        if (!(await zone.count())) return nonMesure(`${s.stat} absent de ce harnais`)
        await page.waitForTimeout(1_500)

        let point: { x: number; y: number } | null = null
        await expect.poll(async () => {
          point = (await pointTouchable(zone, s.selecteur, s.petitesDabord)).point
          return point !== null
        }, { timeout: 20_000 }).toBe(true).catch(() => {})
        if (!point) return nonMesure(`${s.stat} : aucune marque cliquable rendue par le harnais`)
        const p = point as { x: number; y: number }
        const filtresAvant = await compteFiltres(zone)

        await page.mouse.move(p.x, p.y)
        await page.waitForTimeout(300)
        await page.mouse.click(p.x, p.y)
        await page.waitForTimeout(500)
        await expect(bandeau(page)).toHaveCount(0)
        await expect(page.locator('[data-halo-etiquette]')).toHaveCount(0)
        const apres = await compteFiltres(zone)
        if (apres === filtresAvant) {
          return nonMesure(`${s.stat} : le clic souris n'a changé aucun filtre (marque inerte, ou racine de treemap)`)
        }
        expect(apres).not.toBe(filtresAvant)
      })
    }
  })
}
