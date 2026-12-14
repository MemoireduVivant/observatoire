// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le chemin des filtres sous 1024 px depuis la story `backlog-bandeau-3` : sur la page territoire
 * et sur les fiches, le bouton « Menu » de la barre ouvre le menu plein écran de la page, puis
 * « Modifier les filtres » ouvre l'écran « Filtres » (le corps de l'ancienne feuille, le même).
 * Un seul chemin, écrit une fois pour toutes les specs qui ouvraient `filter-sheet-trigger`.
 */
import { expect, type Locator, type Page } from '@playwright/test'

/** Ouvre le menu de la page et rend le dialogue. */
export async function ouvrirLeMenu(page: Page, { toucher = false } = {}): Promise<Locator> {
  const declencheur = page.getByTestId('menu-page-trigger')
  await expect(declencheur).toBeVisible({ timeout: 25_000 })
  if (toucher) await declencheur.tap()
  else await declencheur.click()
  const menu = page.getByTestId('menu-page')
  await expect(menu).toBeVisible()
  return menu
}

/** Ouvre le menu, puis son écran « Filtres » ; rend l'écran. */
export async function ouvrirLesFiltresDuMenu(page: Page, { toucher = false } = {}): Promise<Locator> {
  const menu = await ouvrirLeMenu(page, { toucher })
  const modifier = menu.getByTestId('menu-filtres-modifier')
  if (toucher) await modifier.tap()
  else await modifier.click()
  const ecran = page.getByTestId('menu-filtres-ecran')
  await expect(ecran).toBeVisible()
  return ecran
}
