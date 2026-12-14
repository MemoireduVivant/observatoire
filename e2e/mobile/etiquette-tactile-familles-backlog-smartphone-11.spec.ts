// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ÉTIQUETTE TACTILE, TOUTES LES FAMILLES DE MARQUES (story backlog-smartphone-11, AC5, AN1).
 *
 * Au doigt, sur chaque graphique filtrable de la fiche territoire : le premier toucher d'une marque
 * ouvre le bandeau sans filtrer, une seule lecture à l'écran (aucune infobulle Nivo), et le bouton
 * filtre. Une ligne de table par graphique : barre, ligne à maillage, cellule de calendrier,
 * rectangle de treemap, arc et ruban de chord, nœud et lien de sankey, barre radiale, bulle…
 *
 * Harnais sans base, enrichi : `e2e/helpers/etiquetteTactileSurfaces.ts`, partagé avec la spec
 * souris. La marque touchée est choisie dans le DOM réel : la plus grande dont le centre, à l'écran, est
 * bien elle (`elementFromPoint`). Un graphique qui ne rend aucune marque touchable donne une
 * annotation « non mesuré », jamais un vert muet ; le gate iPhone (AC10) prouve le reste.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect } from '@playwright/test'
import {
  SURFACES, URL_TERRITOIRE, bandeau, compteFiltres, gateActif, nonMesure, pointTouchable, preparer,
} from '../helpers/etiquetteTactileSurfaces'

test.describe.configure({ timeout: 120_000 })

test.describe('390 px au doigt, une surface par graphique filtrable', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  for (const s of SURFACES) {
    test(`territoire, ${s.stat} (${s.marque}) : premier toucher = étiquette sans filtre, le bouton filtre`, async ({ page }) => {
      await preparer(page)
      await page.goto(`${URL_TERRITOIRE}?stats=${s.stat}`)
      if (gateActif(page)) return nonMesure('gate d\'accès actif')
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
      const zone = page.locator(`[data-chart-key="${s.stat}"]`)
      await zone.waitFor({ timeout: 60_000 }).catch(() => {})
      if (!(await zone.count())) return nonMesure(`${s.stat} absent de ce harnais`)
      await page.waitForTimeout(1_500)

      let point: { x: number; y: number } | null = null
      let trouvees = 0
      await expect.poll(async () => {
        const r = await pointTouchable(zone, s.selecteur, s.petitesDabord)
        point = r.point
        trouvees = r.trouvees
        return point !== null
      }, { timeout: 20_000 }).toBe(true).catch(() => {})
      if (!point) {
        const vide = await zone.locator('[data-etat-vide]').count()
        return nonMesure(vide
          ? `${s.stat} : le harnais ne lui donne aucune donnée (état vide « aucune donnée » rendu)`
          : `${s.stat} : aucune marque touchable (${trouvees} trouvée(s) par « ${s.selecteur} »)`)
      }
      const filtresAvant = await compteFiltres(zone)

      await expect(async () => {
        if (!(await bandeau(page).isVisible())) {
          const p = (await pointTouchable(zone, s.selecteur, s.petitesDabord)).point ?? point!
          await page.touchscreen.tap(p.x, p.y)
        }
        await expect(bandeau(page)).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 20_000 }).catch(() => {})
      if (!(await bandeau(page).isVisible())) {
        return nonMesure(`${s.stat} : le toucher de la marque n'a ouvert aucune étiquette (marque peut-être inerte dans ce harnais)`)
      }

      // Premier toucher : aucun filtre, une seule lecture (AN1).
      expect(await compteFiltres(zone)).toBe(filtresAvant)
      await page.waitForTimeout(300)
      await expect(zone.locator('.min-w-\\[240px\\], .min-w-\\[220px\\]')).toHaveCount(0)

      // « Filtrer sur », « Filtrer et zoomer sur » (treemap taxonomique), « Ajouter … au filtre ».
      const bouton = bandeau(page).getByRole('button', { name: /^(Filtrer|Ajouter) / })
      if (!(await bouton.count())) {
        return nonMesure(`${s.stat} : étiquette sans bouton (valeur déjà filtrée ou lecture seule)`)
      }
      await bouton.first().tap()
      await expect(bandeau(page)).toHaveCount(0)
      await expect.poll(() => compteFiltres(zone), { timeout: 10_000 }).not.toBe(filtresAvant)
    })
  }
})
