// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — menu de bascule des représentations de l'arbre du vivant (`/especes`, story 23-3).
 * Prouve, dans un vrai navigateur et SANS base de données :
 *   - le menu « Représentation » rend un `radiogroup` de 7 tuiles (défaut vierge : tree + table + icicle + sunburst + treemap + galaxie + radial) ;
 *   - cliquer une tuile bascule la repr visible ET écrit `?repr=` dans l'URL ;
 *   - `?repr` est OMIS quand la repr revient au défaut (`tree`) — URL propre ;
 *   - `/especes?repr=table` s'ouvre directement sur la table (résolution SERVEUR, anti-FOUC) ;
 *   - reduced-motion : le menu reste pleinement opérable.
 *
 * ⚠️ **NE PAS CROIRE UN E2E VERT** (précédent shim `share_menu`) : le serveur Playwright tourne
 * SANS DB → `getRepresentationsConfig(undefined)` rend TOUJOURS les défauts pleins (7 tuiles,
 * `default: 'tree'`). Cet E2E **ne prouve NI** la résolution de `representations_config` **NI** le
 * gate `?repr` **CONTRE la config admin** (un tenant qui n'active qu'une repr, ou un default
 * custom). Cette preuve-là est **UNITAIRE** (`representationsCatalog.test.ts`). Ici on ne prouve
 * que le câblage bout-en-bout sur la branche défauts.
 *
 * @story 23-3
 * @depends-on src/components/dashboards/representations/{RepresentationHost,RepresentationSwitch}.tsx
 * @depends-on src/lib/representationsCatalog.ts + src/app/especes/page.tsx
 */
import { test, expect, type Page } from '@playwright/test'
import { mockCatalogueEspeces, CATALOGUE_FIXTURE } from '../fiches-especes/catalogueFixtures'

test.use({ viewport: { width: 1440, height: 900 } })

/** Ouvre `/especes` (catalogue mocké) sur une éventuelle query `search`. */
async function goto(page: Page, search = '') {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await page.goto(`/especes${search}`)
}

/** Le bouton d'entrée « Représentation » desktop (le premier — mobile masqué au viewport 1440). */
function switchTrigger(page: Page) {
  return page.getByRole('button', { name: /^Représentation —/ }).first()
}

/**
 * Hauteur (px) sous laquelle le backbone `role="tree"` est réputé **replié en `.sr-only`**.
 *
 * ⚠️ **Ce nombre est MESURÉ, pas hérité — et il a déjà été faux une fois.** Le seuil précédent
 * valait `4`, calibré à une époque où la mesure traversait un ancêtre `transform: scale()` : c'est
 * exactement ce que la story 26-0 a supprimé en remplaçant `.fade-in-scale` par `.fade-in-opacity`.
 * Le seuil était donc **calibré sur le défaut** — le corriger l'a rendu faux, et **7 tests sur 11 de
 * cette spec sont restés rouges** sur `epic26` depuis. Valeur réelle re-mesurée le 2026-07-28 sur
 * serveur neuf, contenu chargé, sur les **six** reprs non-table : **8 px**, stable.
 *
 * ⚠️ **La mesure OSCILLE entre 1 et 8 px tant que le catalogue n'est pas rendu.** C'est pourquoi ce
 * seuil ne peut pas être serré à la valeur mesurée : `16` laisse la marge d'un changement de
 * `line-height` ou d'un état intermédiaire, tout en restant à deux ordres de grandeur de la table
 * réellement visible (**607 px** au viewport 1440×900).
 */
const BACKBONE_SR_ONLY_MAX_H = 16

/** Hauteur (px) au-delà de laquelle la table est réputée VISIBLE (mesurée : 607 px). */
const BACKBONE_VISIBLE_MIN_H = 100

/**
 * La TABLE `role="tree"` est TOUJOURS dans le DOM (backbone a11y inconditionnel, INV-C) :
 * repliée dans un conteneur `.sr-only` quand une autre repr est visible, pleine hauteur quand
 * `repr==='table'`. La preuve de la bascule VISIBLE ne peut donc pas se contenter de l'URL ni de
 * `aria-checked` — code-review 23-3 : un bug de câblage du host passait vert.
 *
 * ⭐ **Deux signaux, et le principal est STRUCTUREL** (story 26-5, D6.2). La couture réelle est
 * `RepresentationHost`, qui enveloppe — ou non — la table dans `.sr-only` ; c'est *elle* qu'on
 * interroge, et non une géométrie qui se périme à chaque touche du host. Le seuil en pixels est
 * conservé en **second** signal (il attrape le cas où la classe est là mais le repli ne prend pas,
 * ex. un `.sr-only` redéfini), mais il n'est plus le seul — c'était toute la fragilité de la
 * version précédente.
 *
 * ⛔ `.sr-only` (`position:absolute` + `clip`) et **jamais `display:none`** : ce dernier sortirait
 * la table de l'arbre d'accessibilité, ce que le backbone existe précisément pour empêcher. Une
 * hauteur non nulle est donc NORMALE et attendue — c'est ce que le seuil précédent avait oublié.
 */
async function expectTableVisible(page: Page, visible: boolean) {
  const tree = page.getByRole('tree', { name: /Arbre du vivant/ }).first()
  const replie = await tree.evaluate((el) => el.closest('.sr-only') !== null)
  const box = await tree.boundingBox()
  if (visible) {
    expect(replie, 'la table visible ne doit PAS être dans un conteneur .sr-only').toBe(false)
    expect(box?.height ?? 0).toBeGreaterThan(BACKBONE_VISIBLE_MIN_H)
  } else {
    expect(replie, 'le backbone masqué doit rester replié dans un conteneur .sr-only').toBe(true)
    expect(box?.height ?? 0).toBeLessThanOrEqual(BACKBONE_SR_ONLY_MAX_H)
  }
}

test.describe('Représentation — menu radiogroup (défaut vierge : 7 tuiles)', () => {
  test('le menu ouvre un radiogroup de 7 tuiles (Explorer / Parcourir / Comparer / Rayonner / Juxtaposer / Contempler / Ramifier)', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    const group = page.getByRole('radiogroup').first()
    await expect(group.getByRole('radio')).toHaveCount(7)
    await expect(group.getByRole('radio', { name: /Explorer/ })).toBeVisible()
    await expect(group.getByRole('radio', { name: /Parcourir/ })).toBeVisible()
    await expect(group.getByRole('radio', { name: /Comparer/ })).toBeVisible()
    await expect(group.getByRole('radio', { name: /Rayonner/ })).toBeVisible()
    await expect(group.getByRole('radio', { name: /Juxtaposer/ })).toBeVisible()
    await expect(group.getByRole('radio', { name: /Contempler/ })).toBeVisible()
    // Story 26-11 — la 7ᵉ tuile : la COURONNE (verbe « Ramifier »).
    await expect(group.getByRole('radio', { name: /Ramifier/ })).toBeVisible()
    // Roving : un seul radio focusable (tabindex=0).
    await expect(group.locator('[role="radio"][tabindex="0"]')).toHaveCount(1)
  })

  test('cliquer « Parcourir » bascule vers table et écrit ?repr=table ; revenir omet ?repr', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    // Le panneau reste OUVERT après sélection (idiome radiogroup : le focus reste sur le radio).
    await page.getByRole('radio', { name: /Parcourir/ }).click()
    await expect(page).toHaveURL(/[?&]repr=table/)
    // La bascule est VISIBLE : la table sort du `.sr-only` (code-review 23-3).
    await expectTableVisible(page, true)

    // Revenir au défaut (tree) sur le panneau toujours ouvert → ?repr OMIS (URL propre).
    await page.getByRole('radio', { name: /Explorer/ }).click()
    await expect.poll(() => new URL(page.url()).searchParams.has('repr')).toBe(false)
    // …et la table retourne au backbone `.sr-only` (le dendrogramme reprend l'écran).
    await expectTableVisible(page, false)
  })

  test('cliquer « Comparer » bascule vers l’icicle et écrit ?repr=icicle (table repasse en backbone)', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    await page.getByRole('radio', { name: /Comparer/ }).click()
    await expect(page).toHaveURL(/[?&]repr=icicle/)
    // L'icicle est visible ⇒ la table redevient backbone `.sr-only`.
    await expectTableVisible(page, false)
  })

  test('cliquer « Rayonner » bascule vers le sunburst et écrit ?repr=sunburst (table repasse en backbone)', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    await page.getByRole('radio', { name: /Rayonner/ }).click()
    await expect(page).toHaveURL(/[?&]repr=sunburst/)
    // Le sunburst est visible ⇒ la table redevient backbone `.sr-only`.
    await expectTableVisible(page, false)
  })

  test('cliquer « Juxtaposer » bascule vers le treemap et écrit ?repr=treemap (table repasse en backbone)', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    await page.getByRole('radio', { name: /Juxtaposer/ }).click()
    await expect(page).toHaveURL(/[?&]repr=treemap/)
    // Le treemap est visible ⇒ la table redevient backbone `.sr-only`.
    await expectTableVisible(page, false)
  })

  test('cliquer « Contempler » bascule vers la galaxie et écrit ?repr=galaxie (table repasse en backbone)', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    await page.getByRole('radio', { name: /Contempler/ }).click()
    await expect(page).toHaveURL(/[?&]repr=galaxie/)
    // La galaxie est visible ⇒ la table redevient backbone `.sr-only`.
    await expectTableVisible(page, false)
  })

  test('cliquer « Ramifier » bascule vers la couronne et écrit ?repr=radial (table repasse en backbone)', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    await page.getByRole('radio', { name: /Ramifier/ }).click()
    await expect(page).toHaveURL(/[?&]repr=radial/)
    // La couronne est visible ⇒ la table redevient backbone `.sr-only`.
    await expectTableVisible(page, false)
  })

  test('⭐ AC-R7 — `?repr=galaxie` répond TOUJOURS et rend la Galaxie (aucun lien partagé ne casse)', async ({ page }) => {
    // La 7ᵉ repr s'AJOUTE (ADR-26-19) : la Galaxie garde son id, son verbe et son moteur. Un lien
    // partagé avant l'Epic 26 doit continuer d'ouvrir exactement la même vue.
    await goto(page, '?repr=galaxie')
    await expectTableVisible(page, false)
    await switchTrigger(page).click()
    const checked = page.getByRole('radiogroup').first().locator('[role="radio"][aria-checked="true"]')
    await expect(checked).toHaveCount(1)
    await expect(checked).toHaveText(/Contempler/)
  })

  test('un `?repr=` INCONNU retombe sur le défaut (`tree`), jamais d’écran vide', async ({ page }) => {
    await goto(page, '?repr=chimere')
    await expectTableVisible(page, false) // le dendrogramme (défaut) occupe l'écran
    await switchTrigger(page).click()
    const checked = page.getByRole('radiogroup').first().locator('[role="radio"][aria-checked="true"]')
    await expect(checked).toHaveText(/Explorer/)
  })

  test('/especes?repr=table s’ouvre sur la table (résolution serveur, tuile Parcourir cochée)', async ({ page }) => {
    await goto(page, '?repr=table')
    // La table est VISIBLE dès le chargement (résolution serveur, anti-FOUC — code-review 23-3).
    await expectTableVisible(page, true)
    await switchTrigger(page).click()
    const checked = page.getByRole('radiogroup').first().locator('[role="radio"][aria-checked="true"]')
    await expect(checked).toHaveCount(1)
    await expect(checked).toHaveText(/Parcourir/)
  })
})

test.describe('Représentation — reduced-motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('le menu reste opérable en reduced-motion', async ({ page }) => {
    await goto(page)
    await switchTrigger(page).click()
    await expect(page.getByRole('radiogroup').first()).toBeVisible()
    await page.getByRole('radio', { name: /Parcourir/ }).click()
    await expect(page).toHaveURL(/[?&]repr=table/)
  })
})
