// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les écrans de choix des recherches et des listes déroulantes : story
 * `backlog-smartphone-5-ecran-de-choix-recherches-et-selects`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * Sous 1024 px, dans une feuille plein écran, un menu est une LIGNE qui ouvre un écran de choix
 * dans la même feuille, jamais une liste portalisée sur `document.body` :
 *   - AC6 : feuille de filtres de la fiche territoire. « Familles » (bouchon enrichi à quinze
 *     familles, au-dessus du seuil S = 12) ⇒ écran avec recherche, champ actif juste après le
 *     `tap()` ; cocher ⇒ l'écran reste, son pied porte le nombre du pied de la feuille ;
 *     « Retour » ⇒ ligne mise à jour, focus sur elle ; « Mois d'observation » ⇒ coches sans
 *     champ ; « Espèces » ⇒ écran avec recherche. À 1280 : la barre en ligne et ses listes
 *     portalisées, inchangées ;
 *   - AC7 : menu Territoire, la capture « Per » (si le harnais rend le filtre du choroplèthe) ;
 *   - AC8 : négatifs visuels, écran ouvert, sur la fiche territoire, la fiche espèce et le menu
 *     Territoire, à 390 et 768 ; axe-core à 0 violation.
 *
 * ── Ce qu'elle ne prouve PAS ────────────────────────────────────────────────
 * Le clavier iOS lui-même (ouvert à l'arrivée, suggestions visibles au-dessus de lui, page sans
 * zoom) ne s'observe que sur un iPhone : c'est le gate AC9, manuel. Playwright prouve l'ORDRE des
 * gestes (focus dans le `tap`) et la taille du champ, qui en sont les deux conditions.
 * Sans base, le filtre du choroplèthe dépend du bootstrap de l'analyse (`?metric=obs` et
 * `/api/choropleth-ui` bouchonné) ; s'il n'est pas rendu, AC7 est ANNOTÉ « non mesuré », jamais
 * un vert muet : c'est le gate AC9 qui prouve alors.
 */
import { test, expect, type Locator, type Page, type Route } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { ouvrirLesFiltresDuMenu } from './_fixtures/menuPage'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { attendreAnimations } from './_fixtures/feuillePartager'
import { KNOWN_A11Y_RULES_TO_DISABLE, WCAG_TAGS, signalerViolations, violationsGraves } from '../helpers/axe'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { mockHomeAPIs, mockTerritoireAPIs, MOCK_SYNTHESE, MOCK_ZONE_CODE, MOCK_ZONE_NOM, MOCK_TAXONOMIE } from '../helpers/mock-api'

test.describe.configure({ timeout: 120_000 })
test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

const ecran = (page: Page) => page.getByTestId('ecran-de-choix')
// backlog-bandeau-3 : sur la page territoire et les fiches, la feuille de filtres est l'écran « Filtres »
// du menu de la page (même corps), ouvert par `ouvrirLesFiltresDuMenu`.
const feuilleFiltres = (page: Page) => page.getByTestId('menu-filtres-ecran')

/** Quinze familles (au-dessus du seuil S = 12, D2), une espèce chacune. */
const FAMILLES = Array.from({ length: 15 }, (_, i) => `Famille${String.fromCharCode(65 + i)}idae`)
const TAXONOMIE_ENRICHIE = FAMILLES.map((famille, i) => ({
  ...MOCK_TAXONOMIE[0],
  'Cd Nom': String(5000 + i),
  'CD REF (taxonomie)': String(5000 + i),
  'Nom Valide': `Espece ${i}`,
  'Nom Complet': `Espece ${i} L.`,
  'Nom Vern': `Espèce ${i}`,
  Famille: famille,
}))
/** Une observation par espèce ajoutée : sans elle, l'espèce n'entre pas dans les données du territoire. */
const SYNTHESE_ENRICHIE = [
  ...MOCK_SYNTHESE,
  ...TAXONOMIE_ENRICHIE.map((t) => ({ ...MOCK_SYNTHESE[0], 'Cd Ref': t['Cd Nom'], 'Nb Obs': 3 })),
]
const sert = (corps: unknown) => (r: Route) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corps) })

/** La fiche territoire, avec le bouchon de taxonomie enrichi (les routes posées en dernier gagnent). */
async function preparerFicheTerritoire(page: Page): Promise<boolean> {
  const route = ROUTES_VISITEUR.find((r) => r.id === 'fiche-territoire')!
  const raison = raisonDeSkip(route)
  test.skip(raison !== null, raison ?? '')
  await mockTerritoireAPIs(page, 'znieff', MOCK_ZONE_CODE)
  await page.route((u) => u.pathname.replace(/\/$/, '') === '/api/territoires/taxonomie', sert(TAXONOMIE_ENRICHIE))
  await page.route((u) => u.pathname.replace(/\/$/, '') === '/api/territoires/synthese', sert(SYNTHESE_ENRICHIE))
  await page.goto(route.url)
  await page.waitForLoadState('domcontentloaded')
  if (await skipIfAccessGateActive(page)) return false
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 30_000 })
  return true
}

/**
 * La fin des animations d'un sous-arbre. ⚠️ `allSettled` et non `all` (celle du fixture de la
 * story 3) : une animation ANNULÉE (une carte qui se replie pendant qu'une autre se déplie) rejette
 * sa promesse `finished` en `AbortError`, ce qui n'est pas un échec de la page.
 */
async function finDesAnimations(el: Locator): Promise<void> {
  await el.evaluate((n) =>
    Promise.allSettled(
      n.getAnimations({ subtree: true })
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  )
}

/** Une ligne de la feuille, en dépliant son groupe s'il est replié (repli D4 de 28-3.3). */
async function ligneDe(conteneur: Locator, nom: RegExp): Promise<Locator> {
  const ligne = conteneur.getByRole('button', { name: nom })
  if (await ligne.count()) return ligne.first()
  for (const groupe of await conteneur.locator('[data-testid="filter-group"] button[aria-expanded="false"]').all()) {
    await groupe.click()
    if (await ligne.count()) return ligne.first()
  }
  return ligne.first()
}

/** AC8 : la géométrie de l'écran ouvert par rapport à la feuille qui le porte. */
async function negatifsVisuels(page: Page, selecteurFeuille: string, contexte: string) {
  await attendreAnimations(ecran(page))
  const g = await page.evaluate((sel) => {
    const f = document.querySelector(sel) as HTMLElement
    const e = document.querySelector('[data-testid="ecran-de-choix"]') as HTMLElement
    const bf = f.getBoundingClientRect()
    const be = e.getBoundingClientRect()
    const centre = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
    const listesFlottantes = document.querySelectorAll(
      '[data-testid="choropleth-taxo-dropdown"], [data-testid="recherche-taxo-unifiee-dropdown"]',
    ).length + Array.from(document.body.querySelectorAll('[role="listbox"]')).filter((n) => !f.contains(n)).length
    const fixes99999 = Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter(
      (n) => getComputedStyle(n).position === 'fixed' && getComputedStyle(n).zIndex === '99999',
    ).length
    const defilants = Array.from(e.querySelectorAll('*')).filter((n) => {
      const s = getComputedStyle(n)
      return s.overflowY === 'auto' || s.overflowY === 'scroll'
    })
    const retour = Array.from(e.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Retour')!
    const br = retour.getBoundingClientRect()
    return {
      feuille: [bf.x, bf.y, bf.width, bf.height],
      ecran: [be.x, be.y, be.width, be.height],
      centreDansEcran: centre !== null && e.contains(centre),
      listesFlottantes,
      fixes99999,
      defilants: defilants.length,
      overscroll: defilants[0] ? getComputedStyle(defilants[0]).overscrollBehaviorY : '',
      retour: { x: br.x, w: br.width, h: br.height },
    }
  }, selecteurFeuille)
  g.ecran.forEach((v, i) =>
    expect(Math.abs(v - g.feuille[i]), `${contexte} · AC8 boîte de l’écran ${g.ecran} ≠ feuille ${g.feuille}`).toBeLessThanOrEqual(0.5),
  )
  expect(g.centreDansEcran, `${contexte} · AC8 le centre touche la feuille dessous`).toBe(true)
  expect(g.listesFlottantes, `${contexte} · AC8 liste portalisée hors de la feuille`).toBe(0)
  expect(g.fixes99999, `${contexte} · AC8 nœud fixed à z-index 99999`).toBe(0)
  const coupables = await collectOverflowers(page)
  expect(coupables, formaterCoupables(coupables, `${contexte} · AC8 débordement`)).toEqual([])
  expect(g.defilants, `${contexte} · AC8 un seul conteneur qui défile`).toBe(1)
  expect(g.overscroll, `${contexte} · AC8 overscroll-behavior`).toBe('contain')
  expect(g.retour.w, `${contexte} · AC8 « Retour » ≥ 44 px`).toBeGreaterThanOrEqual(44)
  expect(g.retour.h, `${contexte} · AC8 « Retour » ≥ 44 px`).toBeGreaterThanOrEqual(44)
  expect(g.retour.x, `${contexte} · AC8 bord gauche de « Retour » ≥ 16 px`).toBeGreaterThanOrEqual(16)
  const res = await new AxeBuilder({ page })
    .include('[data-testid="ecran-de-choix"]')
    .withTags(WCAG_TAGS)
    .disableRules(KNOWN_A11Y_RULES_TO_DISABLE)
    .analyze()
  signalerViolations(`${contexte} · écran de choix ouvert`, violationsGraves(res.violations))
  expect(res.violations.map((v) => `${v.impact} ${v.id}`), `${contexte} · axe-core`).toEqual([])
}

for (const [largeur, hauteur] of [
  [390, 844],
  [768, 1024],
] as const) {
  test.describe(`à ${largeur} × ${hauteur}`, () => {
    test.use({ viewport: { width: largeur, height: hauteur } })

    test('AC6, AC8 · fiche territoire : les menus de la feuille de filtres ouvrent des écrans de choix', async ({ page }) => {
      if (!(await preparerFicheTerritoire(page))) return
      await ouvrirLesFiltresDuMenu(page, { toucher: true })
      expect(await feuilleFiltres(page).getByRole('combobox').count(), 'AC2 · plus de liste déroulante dans la feuille').toBe(0)
      const scrollAvant = await page.evaluate(() => window.scrollY)

      // ── « Familles » : au-dessus de S, un écran avec recherche, champ actif dans le geste ──
      const familles = await ligneDe(feuilleFiltres(page), /^Familles : /)
      await expect(familles, 'AC6 · la ligne « Familles »').toBeVisible()
      await familles.tap()
      const actif = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null
        return { role: a?.getAttribute('role'), police: a ? parseFloat(getComputedStyle(a).fontSize) : 0 }
      })
      expect(actif.role, 'AC6 · l’élément actif juste après le tap est le champ de recherche').toBe('combobox')
      expect(actif.police, 'AC6 · sous 16 px, iOS zoome la page à l’ouverture').toBeGreaterThanOrEqual(16)
      await expect(ecran(page)).toBeVisible()
      await negatifsVisuels(page, '[data-testid="menu-page"]', `fiche territoire ${largeur}`)

      // ── cocher : l'écran reste, le pied porte le nombre du pied de la feuille ──
      await ecran(page).getByRole('combobox').fill('familleC')
      const option = ecran(page).getByRole('option', { name: /FamilleCidae/ })
      await option.tap()
      await expect(option, 'AC6 · l’option touchée est cochée').toHaveAttribute('aria-selected', 'true')
      await expect(ecran(page), 'AC6 · choix multiple : l’écran reste').toBeVisible()
      // Le nombre du pied de la feuille APRÈS la coche (il suit le filtre), lu sous l'écran.
      // Le pied du menu dit « Voir N observations » (backlog-bandeau-3, D-S26).
      const nbPied = (await page.getByTestId('filter-sheet-close-footer').textContent())?.match(/^Voir\s+(.+)$/)?.[1]?.trim() ?? null
      const retourPied = ecran(page).getByRole('button', { name: /^Retour/ }).last()
      if (nbPied) await expect(retourPied, 'AC6 · le pied porte le nombre du pied de la feuille').toHaveText(new RegExp(`Retour · ${nbPied.replace(/\s/g, '\\s')}`))
      else await expect(retourPied).toHaveText('Retour')

      // ── « Retour » : la ligne dit le choix, le focus est sur elle ──
      await ecran(page).getByRole('button', { name: 'Retour', exact: true }).first().tap()
      await expect(ecran(page)).toHaveCount(0)
      const ligneApres = feuilleFiltres(page).getByRole('button', { name: /^Familles : .*FamilleCidae/ })
      await expect(ligneApres).toBeFocused()
      expect(await page.evaluate(() => window.scrollY), 'AC8 · la page n’a pas défilé').toBe(scrollAvant)

      // ── « Mois d'observation » : des coches, sans champ ──
      const mois = await ligneDe(feuilleFiltres(page), /^Mois d'observation : /)
      await mois.tap()
      await expect(ecran(page)).toBeVisible()
      await expect(ecran(page).getByRole('combobox'), 'AC6 · douze mois : des coches, sans recherche').toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(ecran(page)).toHaveCount(0)
      await expect(feuilleFiltres(page), 'le premier Escape ne ferme que l’écran').toBeVisible()

      // ── « Espèces » : un écran avec recherche ──
      const especes = await ligneDe(feuilleFiltres(page), /^Espèces : /)
      if (await especes.count()) {
        await especes.tap()
        await expect(ecran(page).getByRole('combobox')).toBeFocused()
        await page.keyboard.press('Escape')
      } else {
        test.info().annotations.push({ type: 'AC6 · « Espèces » non mesuré', description: 'filtre espèce absent de la configuration servie sans base' })
      }
      await page.keyboard.press('Escape')
      await expect(feuilleFiltres(page)).toHaveCount(0)
    })

    test('AC8 · fiche espèce : la feuille de filtres et ses écrans', async ({ page }) => {
      const route = ROUTES_VISITEUR.find((r) => r.id === 'fiche-espece')!
      const raison = raisonDeSkip(route)
      test.skip(raison !== null, raison ?? '')
      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return
      if (!(await page.getByTestId('menu-page-trigger').count())) {
        test.info().annotations.push({ type: 'AC8 fiche espèce · non mesuré', description: 'aucun menu de la page rendu par ce harnais' })
        return
      }
      await ouvrirLesFiltresDuMenu(page, { toucher: true })
      expect(await feuilleFiltres(page).getByRole('combobox').count(), 'AC2 · plus de liste déroulante dans la feuille').toBe(0)
      const mois = await ligneDe(feuilleFiltres(page), /^Mois d'observation : /)
      await mois.tap()
      await expect(ecran(page)).toBeVisible()
      await negatifsVisuels(page, '[data-testid="menu-page"]', `fiche espèce ${largeur}`)
    })

    test('AC7, AC8 · menu Territoire : « Filtrer par taxon », la capture « Per »', async ({ page }) => {
      const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-territoire')!
      const raison = raisonDeSkip(route)
      test.skip(raison !== null, raison ?? '')
      await mockHomeAPIs(page)
      // `?metric=obs` allume l'analyse si `/api/choropleth-ui` répond (voir la spec de la story 1).
      await page.route('**/api/choropleth-ui/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
      await page.route('**/api/choropleth/suggestions/**', (r) => {
        const q = new URL(r.request().url()).searchParams.get('q')
        const corps = q
          ? { categories: [{ rang: 'famille', label: 'Familles', items: [{ id: 'Percidae', label: 'Percidés', parent: 'Perciformes' }] }] }
          : { categories: [{ rang: 'groupe', label: 'Groupes', items: [{ id: 'Poissons', label: 'Poissons' }] }] }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corps) })
      })
      await page.goto('/territoires?metric=obs')
      await page.waitForLoadState('domcontentloaded')
      if (await skipIfAccessGateActive(page)) return
      await page.getByRole('button', { name: 'Menu de la page' }).tap()
      const menu = page.locator('#mobile-menu-panel')
      await expect(menu).toBeVisible()
      await expect(menu, 'D5 · le menu est un dialogue modal').toHaveAttribute('aria-modal', 'true')
      // Les cartes du menu entrent en `fade-in-scale` : un débordement transitoire de 4 px, mesuré,
      // tant que l'animation court. On mesure l'état posé.
      await finDesAnimations(menu)

      const ligne = menu.getByRole('button', { name: /^Filtrer par taxon : / })
      // La carte « Couches » peut être repliée : la déplier si elle l'est.
      if (!(await ligne.count())) {
        const couches = menu.getByRole('button', { name: /Couches/ }).first()
        if (await couches.count()) await couches.tap()
        // La carte se déplie en `fade-in-scale` : mesurer pendant l'animation verrait un
        // débordement transitoire de quelques pixels (mesuré, 4 px à gauche).
        await finDesAnimations(menu)
      }
      if (!(await ligne.isVisible().catch(() => false))) {
        test.info().annotations.push({
          type: 'AC7 · non mesuré',
          description: 'le harnais sans base ne rend pas le filtre du choroplèthe (analyse non active) : le gate AC9 sur iPhone prouve',
        })
        return
      }
      expect(await menu.getByRole('combobox').count(), 'AC2 · plus de champ à liste dans le menu').toBe(0)
      await ligne.tap()
      await expect(ecran(page).getByRole('combobox'), 'AC7 · champ actif à l’arrivée').toBeFocused()
      await ecran(page).getByRole('combobox').fill('Per')
      const percides = ecran(page).getByRole('option', { name: /Percidés/ })
      await expect(percides, 'AC7 · les suggestions sont DANS l’écran').toBeVisible()
      await negatifsVisuels(page, '#mobile-menu-panel', `menu Territoire ${largeur}`)
      await percides.tap()
      await expect(ecran(page), 'AC7 · choix simple : retour au menu').toHaveCount(0)
      await expect(menu.getByRole('button', { name: 'Retirer le filtre Percidés' }), 'AC7 · la puce du filtre').toBeVisible()
    })
  })
}

test.describe('à 1280 × 800, le grand gabarit', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false })

  test('AC6 · la barre en ligne garde ses listes portalisées, aucune ligne de choix', async ({ page }) => {
    if (!(await preparerFicheTerritoire(page))) return
    await expect(page.getByTestId('filter-sheet-trigger')).toHaveCount(0)
    const combo = page.getByRole('combobox', { name: "Mois d'observation" })
    await expect(combo).toBeVisible()
    await expect(page.getByRole('button', { name: /^Mois d'observation : / })).toHaveCount(0)
    await combo.click()
    // La liste flottante d'avant : portalisée sur `body`, en `position: fixed`.
    const position = await page.evaluate(() => {
      const lb = document.querySelector('[role="listbox"][aria-label="Mois d\'observation"]') as HTMLElement | null
      return lb ? { parent: lb.parentElement === document.body, position: getComputedStyle(lb).position } : null
    })
    expect(position).toEqual({ parent: true, position: 'fixed' })
  })
})
