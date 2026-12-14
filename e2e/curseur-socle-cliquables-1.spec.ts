// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-1 (AC7) : **cliquet du socle du curseur**, mesuré sur la vraie feuille.
 *
 * jsdom ne charge pas `globals.css` : aucun test de rendu vitest ne voit un curseur posé en CSS. La
 * garde vitest (`src/styles/__tests__/curseurSocleCompilation.test.ts`) prouve que la règle est
 * ÉCRITE au bon endroit ; cette spec prouve qu'elle MORD, par `getComputedStyle(el).cursor` dans
 * Chromium.
 *
 * C'est un cliquet sur une liste NOMMÉE (patron `e2e/mobile/cibles-tactiles-28-1-6.spec.ts`), pas
 * un détecteur : les boutons de la capture du 2026-10-23, plus un échantillon injecté de chaque
 * sélecteur de la règle (liste partagée `src/styles/__tests__/curseurSocle.ts`).
 *
 * Rideau anti-vide : chaque cas exige d'avoir TROUVÉ sa cible avant de mesurer ; un locator vide
 * échoue sur l'attente, jamais en vert.
 *
 * ⛔ Aucun titre ne correspond aux motifs `--grep-invert` de la CI (`POST-INTERACTION`,
 * `home (/)`, `territoire (/territoire/com`, `comparaison territoire … barre de filtres`). Titres
 * sans accents.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { mockHomeAPIs, mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from './helpers/mock-api'
import { CLIQUABLES_SOCLE, PSEUDO_FICHIER, type CliquableSocle } from '../src/styles/__tests__/curseurSocle'

/** Première visite d'une route en `npm run dev` : la compilation webpack (voir `e2e/mobile/_fixtures/routes.ts`). */
const ATTENTE_CHARGEMENT_MS = 25_000
const TYPE_TERRITOIRE = 'znieff'

async function curseur(cible: Locator, nom: string): Promise<string> {
  await expect(cible, `${nom} : cible introuvable`).toHaveCount(1, { timeout: ATTENTE_CHARGEMENT_MS })
  return cible.evaluate((el) => getComputedStyle(el).cursor)
}

/** Injecte un échantillon dans la page et rend le curseur peint (sur son pseudo-élément s'il y a lieu). */
async function curseurInjecte(page: Page, html: string, pseudo?: string): Promise<string> {
  return page.evaluate(
    ({ html, pseudo }) => {
      const hote = document.createElement('div')
      hote.innerHTML = html
      document.body.appendChild(hote)
      const el = hote.firstElementChild as Element
      // L'échantillon `label` se mesure sur le label, `details` sur son `summary`.
      const mesure = el.tagName === 'DETAILS' ? (el.querySelector('summary') as Element) : el
      const valeur = getComputedStyle(mesure, pseudo ?? null).cursor
      hote.remove()
      return valeur
    },
    { html, pseudo },
  )
}

async function ouvrirFicheTerritoire(page: Page): Promise<void> {
  await mockTerritoireAPIs(page, TYPE_TERRITOIRE, MOCK_ZONE_CODE)
  await page.goto(`/territoire/${TYPE_TERRITOIRE}/${MOCK_ZONE_CODE}`)
  test.skip(page.url().includes('/acces'), 'barriere site_access active sur ce serveur')
  // Le nom de la zone MOCKÉE : il ne peut venir que de `/api/territoires/stats`.
  await page.getByText(MOCK_ZONE_NOM).first().waitFor({ state: 'attached', timeout: ATTENTE_CHARGEMENT_MS })
}

test.describe('socle du curseur (backlog-cliquables-1)', () => {
  test('accueil des territoires : le bouton de fiche d une ligne de zone est en main', async ({ page }) => {
    await mockHomeAPIs(page)
    await page.goto('/territoires')
    test.skip(page.url().includes('/acces'), 'barriere site_access active sur ce serveur')
    const bouton = page.locator('[data-testid="zone-row"] button[title="Ouvrir la fiche territoire"]').first()
    expect(await curseur(bouton, 'Ouvrir la fiche territoire')).toBe('pointer')
  })

  test('fiche ZNIEFF : retour, telecharger, comparer, partager et filtres sont en main', async ({ page }) => {
    await ouvrirFicheTerritoire(page)
    const rangee = page.locator('[data-rangee-actions]').first()
    const cibles: [string, Locator][] = [
      ['Retour', page.locator('button[title^="Retour"]').first()],
      ['Telecharger', rangee.locator('button[title^="Ouvrir les options de t"]')],
      ['Comparer', rangee.locator('button[title^="Comparer"]')],
      ['Partager', rangee.locator('button[title^="Partager"]')],
      ['Modifier les filtres', page.getByTestId('menu-filtres-modifier').first()],
    ]
    for (const [nom, cible] of cibles) expect(await curseur(cible, nom), nom).toBe('pointer')
  })

  test('chaque selecteur de la regle mord sur un echantillon injecte', async ({ page }) => {
    await ouvrirFicheTerritoire(page)
    const tous: CliquableSocle[] = [...CLIQUABLES_SOCLE, PSEUDO_FICHIER]
    expect(tous.length, 'anti-vide : la liste partagee est vide').toBeGreaterThanOrEqual(20)
    for (const c of tous) expect(await curseurInjecte(page, c.echantillon, c.pseudo), c.echantillon).toBe('pointer')
  })

  test('desactive en not-allowed, et un utilitaire cursor gagne sur la base', async ({ page }) => {
    await ouvrirFicheTerritoire(page)
    const attendus: [string, string][] = [
      ['<button type="button" disabled>x</button>', 'not-allowed'],
      ['<button type="button" aria-disabled="true">x</button>', 'not-allowed'],
      ['<div role="option" aria-disabled="true">x</div>', 'not-allowed'],
      ['<label><input type="checkbox" disabled> case</label>', 'not-allowed'],
      ['<input type="checkbox" disabled>', 'not-allowed'],
      // La cascade d'AC3 : `cursor-grab` (poignée dnd-kit de l'admin) et `cursor-default`
      // (`ListeSommaire`, cartes KPI) sont des utilitaires, couche `utilities`, qui battent la base.
      ['<button type="button" class="cursor-grab">x</button>', 'grab'],
      ['<button type="button" aria-disabled="true" class="cursor-default">x</button>', 'default'],
    ]
    for (const [html, attendu] of attendus) expect(await curseurInjecte(page, html), html).toBe(attendu)
    expect(await curseurInjecte(page, '<input type="file" disabled>', '::file-selector-button'), 'fichier desactive').toBe(
      'not-allowed',
    )
  })
})
