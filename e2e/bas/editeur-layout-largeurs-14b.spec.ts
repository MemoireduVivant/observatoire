// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14b-editeur-sections-admin` (AC20, AC23) : l'éditeur à sections des deux
 * écrans Graphiques tient dans sa carte, sur ordinateur et tablette (768 px et plus).
 *
 * jsdom ne calcule aucune mise en page : la promesse est géométrique, la preuve est ici. Le monde est
 * rangé par « Partir des sections proposées » (un brouillon, rien n'est écrit), puis une section est
 * dépliée, pour que les lignes les plus larges de l'écran soient à l'écran.
 */
import { expect, test, type Page } from '@playwright/test'
import { simulerLecturesAdmin } from './basHelpers'

const ECRANS = [
  { nom: 'Territoires', chemin: '/admin/territoires/graphiques' },
  { nom: 'Espèces', chemin: '/admin/especes/graphiques' },
] as const

async function ranger(page: Page, chemin: string) {
  await simulerLecturesAdmin(page)
  await page.goto(chemin)
  await page.getByTestId('editeur-layout').waitFor()
  await page.getByRole('button', { name: 'Partir des sections proposées' }).click()
  await page.getByRole('button', { name: /^Modifier la section/ }).first().click()
}

/** Les éléments de la carte de l'éditeur qui dépassent son bord droit (1 px de tolérance). */
const debordements = (page: Page) =>
  page.getByTestId('editeur-layout').evaluate((liste) => {
    const carte = liste.closest('.modern-card') as HTMLElement
    const droite = carte.getBoundingClientRect().right
    return [...carte.querySelectorAll<HTMLElement>('*')]
      .filter((el) => el.getClientRects().length > 0 && el.getBoundingClientRect().right > droite + 1)
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()} « ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)} »`)
  })

for (const ecran of ECRANS) {
  for (const largeur of [768, 1024]) {
    test(`AC20 · ${ecran.nom} à ${largeur} px : aucun débordement horizontal`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 900 })
      await ranger(page, ecran.chemin)
      expect(await debordements(page)).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    })
  }

  test(`AC23 · ${ecran.nom} à 1 280 px : aucun compte de graphiques coupé`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await ranger(page, ecran.chemin)
    const coupes = await page.getByTestId('editeur-layout').evaluate((liste) =>
      [...liste.querySelectorAll<HTMLElement>('h3 + span')].filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent),
    )
    expect(coupes).toEqual([])
  })
}
