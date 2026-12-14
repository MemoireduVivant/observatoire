// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les constats partagés des specs d'une carte qui ne peut pas s'afficher (`carte-sans-webgl`,
 * `carte-webgl1-seulement`, `carte-worker-refuse`). Trois fichiers parce que les options de
 * lancement de Chromium ne se posent qu'en tête de fichier, jamais dans un `describe`.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { mockHomeAPIs, withCleanPreview } from './mock-api'
import { skipIfAccessGateActive } from './skip-helpers'

/** La carte est un morceau chargé à part : sous `next dev` à froid, sa compilation passe avant elle. */
export const DELAI_CARTE_MS = 45_000
/** Le délai d'un test de ces specs : une page compilée à froid, puis une carte, puis un geste hors carte. */
export const DELAI_TEST_MS = 180_000

/** Le message d'une carte que le navigateur ne peut pas dessiner, et celui d'une carte qui n'a pas fini de se charger. */
export const MESSAGE_NAVIGATEUR = /Cette carte ne peut pas s['’]afficher dans votre navigateur/
export const MESSAGE_CHARGEMENT = /La carte n['’]a pas pu se charger/

/** Les deux issues qui disent qu'une carte a fait tomber plus qu'elle-même : la page entière, ou le repli des graphiques. */
const PAGE_EN_ERREUR = /Une erreur s['’]est produite/
const REPLI_GRAPHIQUE = /Ce graphique n['’]a pas pu s['’]afficher/

/**
 * Ce que rend un canevas neuf : la précondition de chaque test, lue avant toute navigation. Une
 * option de Chromium devenue muette rendrait la spec verte sans rien prouver.
 */
export async function verifierPrecondition(page: Page, attendu: { webgl: boolean; webgl2: boolean }, options: string): Promise<void> {
  const lu = await page.evaluate(() => ({
    webgl: !!document.createElement('canvas').getContext('webgl'),
    webgl2: !!document.createElement('canvas').getContext('webgl2'),
  }))
  expect(lu, `précondition non tenue : Chromium lancé avec ${options} devrait rendre ${JSON.stringify(attendu)}`).toEqual(attendu)
}

/**
 * La carte a laissé sa page debout : son message est dans son cadre, sans page d'erreur, sans repli
 * des graphiques, sans chargement qui reste. Une page à deux cartes porte deux messages : celui
 * de la carte visée est celui dont la boîte tient dans son cadre.
 */
export async function verifierCarteIndisponible(page: Page, cadre: Locator, message: RegExp): Promise<void> {
  const alertes = page.getByRole('alert').filter({ hasText: message })
  // La première issue visible d'abord, puis celle qui est là est nommée : un échec dit ce que voit le visiteur.
  await expect(alertes.or(page.getByText(PAGE_EN_ERREUR)).or(page.getByText(REPLI_GRAPHIQUE)).first()).toBeVisible({ timeout: DELAI_CARTE_MS })
  await expect(page.getByText(PAGE_EN_ERREUR), 'la page entière est remplacée par la page d’erreur').toHaveCount(0)
  await expect(page.getByText(REPLI_GRAPHIQUE), 'la carte est tombée dans le repli des graphiques').toHaveCount(0)
  await expect(alertes.first(), 'le message de la carte indisponible est absent').toBeVisible()
  await expect(page.getByText(/Chargement de la carte/), 'un écran de chargement reste affiché').toHaveCount(0)
  await expect(cadre, 'le cadre de la carte est absent').toBeVisible()

  // Les boîtes se lisent au même instant, dans la page : les cadres entrent en glissant
  // (`fade-in-up`), et deux lectures successives les verraient à deux hauteurs.
  const lu = await cadre.evaluate(
    (el, { source, flags }) => {
      const motif = new RegExp(source, flags)
      const c = el.getBoundingClientRect()
      const messages = [...document.querySelectorAll('[role="alert"]')]
        .filter((a) => motif.test(a.textContent ?? ''))
        .map((a) => a.getBoundingClientRect())
      return {
        dedans: messages.some((m) => m.left >= c.left - 1 && m.top >= c.top - 1 && m.right <= c.right + 1 && m.bottom <= c.bottom + 1),
        cadre: [c.left, c.top, c.width, c.height],
        messages: messages.map((m) => [m.left, m.top, m.width, m.height]),
      }
    },
    { source: message.source, flags: message.flags },
  )
  expect(lu.dedans, `aucun message dans le cadre de la carte : ${JSON.stringify(lu)}`).toBe(true)
}

/** L'accueil des territoires, routes simulées ; rend le conteneur de la carte, ou `null` si la barrière d'accès a fait ignorer le test. */
export async function ouvrirAccueil(page: Page): Promise<Locator | null> {
  await mockHomeAPIs(page)
  await page.goto(withCleanPreview('/territoires'))
  if (await skipIfAccessGateActive(page)) return null
  return page.getByRole('region', { name: 'Carte des observations' })
}

/**
 * Hors de la carte, sur l'accueil : le choix du type de territoire s'ouvre, un autre type se
 * choisit, et la page reste debout. Le changement de type réveille les effets de la carte : ils
 * doivent sortir sur une carte absente ou en panne, sans faire tomber la page.
 */
export async function verifierAccueilRepond(page: Page): Promise<void> {
  const declencheur = page.locator('button[aria-haspopup="listbox"]')
  await declencheur.filter({ hasText: 'Communes' }).first().click()
  await expect(page.getByRole('listbox', { name: 'Type de territoire' })).toBeVisible()
  await page.getByRole('option', { name: /ZNIEFF/ }).click()
  await expect(declencheur.filter({ hasText: /ZNIEFF/ }).first(), 'le type choisi n’est pas affiché').toBeVisible()
  await expect(page.getByText(PAGE_EN_ERREUR), 'la page est tombée au changement de type').toHaveCount(0)
  await expect(page.getByRole('alert').filter({ hasText: /carte/ }).first(), 'le message de la carte a disparu').toBeVisible()
}
