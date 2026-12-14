// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * UN SEUL EN-TÊTE DE FEUILLE PLEIN ÉCRAN (story backlog-smartphone-2, AC3, AC5, AC6, AC9).
 *
 * P5-1 (2026-10-07) : toute feuille plein écran commence par l'en-tête du Sommaire,
 * titre à gauche et X rond de 44 px à droite, nommé par ce qu'il ferme. Cette spec prouve en
 * vrai moteur de rendu ce que jsdom ne voit pas : la taille rendue du X, l'alignement de son
 * centre sur celui du titre, la distance aux bords, et l'absence de dégradé dans l'en-tête.
 *
 * Cinq feuilles, aux deux largeurs étroites (390 par le projet `mobile`, 768 par
 * `test.use`) : le menu Espèce, « À propos », le menu Territoire (où le X vit dans l'en-tête de
 * la carte « Territoires », D2), le Sommaire et la feuille de filtres. Les routes sont celles de
 * `ROUTES_VISITEUR`, jamais une liste réécrite ; la fiche taxon exige le bypass signé
 * (`raisonDeSkip` est appelée AVANT `preparer`, qui jette sans secret).
 *
 * ⚠️ Mesurer APRÈS stabilisation : la carte du menu Territoire entre par l'animation
 * `fadeInScale` (la suite ne pose pas le mouvement réduit, consigné par 28-1.3) ; une mesure
 * prise pendant l'animation lit un X de 29 px au lieu de 44.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { ouvrirLeMenu } from './_fixtures/menuPage'

test.describe.configure({ timeout: 180_000 })

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[smartphone-2] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

/** Attend que la boîte d'un élément cesse de bouger (fin d'animation d'entrée). */
async function boiteStable(cible: Locator) {
  let precedente = ''
  for (let i = 0; i < 40; i++) {
    const b = await cible.boundingBox()
    const s = JSON.stringify(b)
    if (b && s === precedente) return b
    precedente = s
    await cible.page().waitForTimeout(100)
  }
  throw new Error('la géométrie ne se stabilise pas')
}

/**
 * Le contrat de l'en-tête, commun aux cinq feuilles : X ≥ 44 px, centre vertical à 2 px de
 * celui du titre, ≥ 8 px du bord droit et du bord haut, aucun bouton de l'en-tête en dégradé.
 */
async function verifierEntete(page: Page, feuille: string, x: Locator, titre: Locator) {
  const largeur = page.viewportSize()!.width
  const bx = await boiteStable(x)
  const bt = await boiteStable(titre)
  expect(bx.width, `${feuille} à ${largeur} px : le X mesure ${bx.width} px de large`).toBeGreaterThanOrEqual(44)
  expect(bx.height, `${feuille} à ${largeur} px : le X mesure ${bx.height} px de haut`).toBeGreaterThanOrEqual(44)
  const ecart = Math.abs(bx.y + bx.height / 2 - (bt.y + bt.height / 2))
  expect(ecart, `${feuille} à ${largeur} px : le X est à ${ecart} px du centre du titre`).toBeLessThanOrEqual(2)
  expect(largeur - (bx.x + bx.width), `${feuille} à ${largeur} px : le X colle au bord droit`).toBeGreaterThanOrEqual(8)
  expect(bx.y, `${feuille} à ${largeur} px : le X colle au bord haut`).toBeGreaterThanOrEqual(8)
  // Titre et X ne se chevauchent pas, et le titre tient sur sa ligne.
  expect(bt.x + bt.width, `${feuille} à ${largeur} px : le titre passe sous le X`).toBeLessThanOrEqual(bx.x)
  expect(await titre.evaluate((e) => e.scrollWidth > e.clientWidth), `${feuille} : titre tronqué`).toBe(false)
  // Aucun bouton de la rangée en dégradé (AC9).
  const degrades = await x.evaluate((el) =>
    Array.from(el.parentElement!.querySelectorAll('button')).filter((b) =>
      getComputedStyle(b).backgroundImage.includes('gradient'),
    ).length,
  )
  expect(degrades, `${feuille} à ${largeur} px : un bouton en dégradé dans l'en-tête`).toBe(0)
}

/**
 * Story backlog-bandeau-7 : le menu des accueils porte ses compteurs SOUS le titre. Le X se centre
 * alors sur le bloc titre et compteurs (`items-center` de la rangée d'`EnteteFeuille`), comme dans
 * le menu des pages de détail : c'est ce bloc que le contrat d'alignement vise.
 */
const blocDuTitre = (titre: Locator) => titre.locator('xpath=..')

/** Aucun bouton nommé « Fermer » nu dans la feuille, hors pied de `FilterSheet` (Epic 28). */
async function aucunFermerNu(feuille: Locator) {
  const nus = feuille.getByRole('button', { name: 'Fermer', exact: true })
  const n = await nus.count()
  for (let i = 0; i < n; i++) {
    expect(await nus.nth(i).getAttribute('data-testid'), 'un bouton « Fermer » nu hors pied des filtres').toBe(
      'filter-sheet-close-footer',
    )
  }
}

for (const largeur of [390, 768]) {
  test.describe(`backlog-smartphone-2 · en-tête de feuille à ${largeur} px`, () => {
    test.use({ viewport: { width: largeur, height: 844 } })

    test('menu Espèce : en-tête « Espèces », X nommé, titre jamais répété', async ({ page }) => {
      await routeOu('accueil-espece').preparer(page)
      // Story backlog-bandeau-7 : le menu de la page, ouvert par son bouton (ancre de visite :
      // `aria-controls` n'est posé que menu ouvert) ; son X se nomme « Fermer le menu ».
      await page.locator('[data-tour="especes.tiroir"]:visible').click()
      const tiroir = page.locator('#especes-mobile-drawer')
      const x = tiroir.getByRole('button', { name: 'Fermer le menu' })
      await verifierEntete(page, 'menu Espèce', x, blocDuTitre(tiroir.getByRole('heading', { name: 'Espèces' })))
      // Le mot « Espèces » n'apparaît qu'une fois comme titre (la carte ne le répète plus).
      await expect(tiroir.getByRole('heading', { name: 'Espèces' })).toHaveCount(1)
      await expect(tiroir.getByText('Fermer', { exact: true })).toHaveCount(0)
      await aucunFermerNu(tiroir)
      // Le X est le premier focalisable du tiroir (AC8 de backlog-mobile-2).
      const premier = await page.evaluate(() => {
        const d = document.getElementById('especes-mobile-drawer')
        const el = d?.querySelector<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        )
        return el?.getAttribute('aria-label') ?? null
      })
      expect(premier).toBe('Fermer le menu')
      await x.click()
      await expect(tiroir).toHaveCount(0)
      await expect(page.locator('[data-tour="especes.tiroir"]:visible')).toBeFocused()
    })

    test('« À propos » : en-tête, X nommé, aucun chevron, signature rendue', async ({ page }) => {
      await routeOu('accueil-espece').preparer(page)
      await page.locator('[aria-controls="especes-apropos-sheet"]:visible').click()
      const feuille = page.locator('#especes-apropos-sheet')
      const x = feuille.getByRole('button', { name: 'Fermer À propos du taxon' })
      await verifierEntete(page, '« À propos »', x, feuille.getByRole('heading', { name: 'À propos' }))
      await expect(feuille.locator('[aria-expanded]'), 'un chevron de repli dans la feuille').toHaveCount(0)
      await expect(feuille.getByText('Mémoire du Vivant')).toHaveCount(1)
      await expect(feuille.locator('section[aria-label="À propos du taxon"]')).toHaveCSS('overscroll-behavior-y', 'contain')
      await aucunFermerNu(feuille)
      await page.keyboard.press('Escape')
      await expect(feuille).toHaveCount(0)
      await expect(page.locator('[aria-controls="especes-apropos-sheet"]:visible')).toBeFocused()
    })

    // Story backlog-bandeau-7 (D7-6) : le X a quitté la carte « Territoires » pour l'en-tête du
    // dialogue du menu de la page, titré « Menu ». Un seul X dans le menu.
    test('menu Territoire : en-tête « Menu », X de 44 px nommé, un seul X', async ({ page }) => {
      await routeOu('accueil-territoire').preparer(page)
      await page.locator('[data-tour="accueil.tiroir"]').click()
      const menu = page.locator('#mobile-menu-panel')
      const x = menu.getByRole('button', { name: 'Fermer le menu' })
      await verifierEntete(page, 'menu Territoire', x, blocDuTitre(menu.getByRole('heading', { level: 2, name: 'Menu' })))
      await expect(x.locator('svg')).toHaveAttribute('stroke', 'var(--color-accent-ink-site)')
      await expect(x, 'un seul X dans le menu').toHaveCount(1)
      await aucunFermerNu(menu)
      await x.click()
      await expect(menu).toHaveCount(0)
      await expect(page.locator('[data-tour="accueil.tiroir"]')).toBeFocused()
    })

    for (const id of ['fiche-territoire', 'fiche-taxon']) {
      // backlog-bandeau-3 : sous 1024 px, les filtres de ces pages sont dans le menu de la page. Le
      // menu prend l'en-tête de toute feuille (titre = le nom de la page, X « Fermer le menu »).
      test(`${id} : le menu de la page garde l'en-tête, et sans section il n'y a pas de Sommaire`, async ({ page }) => {
        const route = routeOu(id)
        const skip = raisonDeSkip(route)
        test.skip(skip !== null, skip ?? '')
        await route.preparer(page)

        const menu = await ouvrirLeMenu(page)
        await verifierEntete(page, 'menu', page.getByTestId('menu-page-close'), menu.getByRole('heading', { level: 2 }).first())
        await expect(page.getByTestId('menu-page-close')).toHaveAccessibleName('Fermer le menu')
        await aucunFermerNu(menu)
        await page.getByTestId('menu-page-close').click()
        await expect(menu).toHaveCount(0)

        // Story `backlog-sommaire-11a` (AC3) : ce serveur n'a pas de base, donc aucune section dans
        // le layout, donc AUCUN Sommaire. Son en-tête de feuille (titre « Sommaire », X « Fermer le
        // sommaire ») se vérifie sur un layout à sections, dans `e2e/preview/`.
        await page.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' as ScrollBehavior }))
        await expect(page.getByTestId('section-toc-trigger'), 'sans section, aucun Sommaire').toHaveCount(0)
      })
    }
  })
}

test.describe('backlog-smartphone-2 · le grand gabarit ne change pas', () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false })

  test('1280 px : la colonne Espèce garde son h3, « À propos » son chevron, la sidebar n’a pas de X', async ({ page }) => {
    await routeOu('accueil-espece').preparer(page)
    await expect(page.getByRole('heading', { level: 3, name: 'Espèces' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: /À propos/ }).first()).toHaveAttribute('aria-expanded', 'true')

    await routeOu('accueil-territoire').preparer(page)
    await expect(page.getByText('Territoires', { exact: true }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fermer le menu' })).toHaveCount(0)
  })
})
