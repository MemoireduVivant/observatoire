// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E : les bas de page des deux accueils tombent sur la même ligne
 * (spec `spec-alignement-bas-de-page-deux-mondes`).
 *
 * La marge basse avait trois propriétaires : le conteneur externe, la colonne gauche de
 * chaque page et la racine de `<Sidebar>`. Côté espèce, l'arbre finissait 12 px au-dessus
 * d'« À propos » ; côté territoire, carte et sidebar finissaient ensemble, 12 px trop haut.
 * Le seul propriétaire est désormais le conteneur externe (`pb-3`).
 *
 * L'oracle mesure le symptôme, jamais une classe : le bas le plus bas des `.modern-card`
 * visibles de chaque colonne. Deux assertions par cas :
 *  - les deux colonnes finissent à ±1 px l'une de l'autre (ce que voit le visiteur) ;
 *  - elles finissent à 12 px ±1 du bas du viewport, le niveau d'« À propos ». Sans elle, les
 *    deux colonnes de `/territoires` d'avant le correctif seraient vertes : elles étaient
 *    alignées entre elles, 12 px trop haut.
 *
 * ⚠️ Les colonnes entrent par `fade-in-up` / `slide-in-right` (translations CSS) : une boîte
 * lue pendant l'animation est décalée. On attend la fin des animations finies avant de lire.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import { CATALOGUE_FIXTURE, mockCatalogueEspeces } from './fiches-especes/catalogueFixtures'

/** Marge basse du conteneur externe (`pb-3`), le niveau actuel d'« À propos ». */
const MARGE_BASSE = 12
const TOLERANCE = 1

async function ouvrirAccueilTerritoire(page: Page): Promise<boolean> {
  await mockHomeAPIs(page)
  await page.goto(withCleanPreview('/territoires'))
  await page.waitForLoadState('domcontentloaded')
  return skipIfAccessGateActive(page)
}

async function ouvrirAccueilEspeces(page: Page): Promise<boolean> {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await page.goto(withCleanPreview('/especes'))
  await page.waitForLoadState('domcontentloaded')
  return skipIfAccessGateActive(page)
}

/** Attend la fin des animations finies ; les boucles (spinners) ne se terminent jamais. */
async function attendreAnimations(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(a => a.effect?.getTiming().iterations !== Infinity)
        .map(a => a.finished.catch(() => undefined)),
    ),
  )
}

/**
 * Le bas le plus bas des `.modern-card` visibles sous le nœud `testId`, `null` s'il n'y en a
 * aucune. Une carte prise dans un ancêtre qui rogne ou défile (panneau de stats dans la carte,
 * liste de la sidebar, menu déroulant) est ignorée : sa boîte peut dépasser ce que le visiteur
 * voit, et `getBoundingClientRect` ne connaît pas le rognage.
 */
async function basDesCadres(page: Page, testId: string): Promise<number | null> {
  return page.locator(`[data-testid="${testId}"]:visible`).evaluate(colonne => {
    const rogneeParUnAncetre = (carte: Element) => {
      for (let el = carte.parentElement; el && el !== colonne; el = el.parentElement) {
        if (getComputedStyle(el).overflowY !== 'visible') return true
      }
      return false
    }
    const bords = Array.from(colonne.querySelectorAll('.modern-card'))
      .filter(c => !rogneeParUnAncetre(c))
      .map(c => c.getBoundingClientRect())
      .filter(r => r.width > 0 && r.height > 0)
      .map(r => r.bottom)
    return bords.length ? Math.max(...bords) : null
  })
}

async function verifierAlignement(page: Page) {
  // TÉMOINS DE LOCATOR : un sélecteur vide rendrait la mesure sans objet.
  for (const testId of ['accueil-colonne-principale', 'accueil-sidebar']) {
    await expect(
      page.locator(`[data-testid="${testId}"]:visible`),
      `la colonne « ${testId} » doit matcher exactement 1 nœud visible`,
    ).toHaveCount(1, { timeout: 15_000 })
  }
  const hauteur = page.viewportSize()!.height

  // Mesure relancée jusqu'à stabilité : une carte montée après coup entre avec sa propre
  // animation, que la première attente n'avait pas vue. Le rouge reste un rouge : si les
  // bas ne coïncident jamais, le poll échoue au bout du délai sur les dernières valeurs lues.
  let lu = { principal: null as number | null, sidebar: null as number | null }
  await expect
    .poll(
      async () => {
        await attendreAnimations(page)
        lu = {
          principal: await basDesCadres(page, 'accueil-colonne-principale'),
          sidebar: await basDesCadres(page, 'accueil-sidebar'),
        }
        if (lu.principal === null || lu.sidebar === null) return 'aucune .modern-card visible'
        const ecarts = [
          Math.abs(lu.principal - lu.sidebar),
          Math.abs(hauteur - lu.principal - MARGE_BASSE),
          Math.abs(hauteur - lu.sidebar - MARGE_BASSE),
        ]
        return ecarts.every(e => e <= TOLERANCE) ? 'aligné' : 'décalé'
      },
      { timeout: 10_000 },
    )
    .toBe('aligné')
    .catch(() => {
      throw new Error(
        `bas non alignés : cadre principal à ${lu.principal === null ? '?' : hauteur - lu.principal} px du bas, ` +
          `sidebar à ${lu.sidebar === null ? '?' : hauteur - lu.sidebar} px, ${MARGE_BASSE} ±${TOLERANCE} attendus pour les deux`,
      )
    })
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
]) {
  test.describe(`bureau ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport })

    test('/territoires : carte et sidebar finissent à 12 px du bas', async ({ page }) => {
      if (await ouvrirAccueilTerritoire(page)) return
      await verifierAlignement(page)
    })

    test('/especes : arbre et sidebar finissent à 12 px du bas', async ({ page }) => {
      if (await ouvrirAccueilEspeces(page)) return
      await verifierAlignement(page)
    })
  })
}

test.describe('tiroir mobile 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('/territoires : la Sidebar du tiroir garde sa marge basse de 12 px', async ({ page }) => {
    if (await ouvrirAccueilTerritoire(page)) return
    const hamburger = page.getByRole('button', { name: 'Menu de la page' })
    await expect(hamburger).toHaveCount(1, { timeout: 15_000 })
    await hamburger.click()
    const nav = page.locator('#mobile-menu-panel nav[aria-label="Sélection du territoire"]')
    await expect(nav).toBeVisible()
    const style = await nav.evaluate(el => {
      const s = getComputedStyle(el)
      return { paddingBottom: s.paddingBottom, overflow: s.overflow }
    })
    expect(style.paddingBottom).toBe(`${MARGE_BASSE}px`)
    expect(style.overflow).toBe('hidden')
  })
})
