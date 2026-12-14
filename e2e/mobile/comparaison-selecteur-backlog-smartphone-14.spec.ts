// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * COMPARAISON, LE SÉLECTEUR DE TERRITOIRE À LA HAUTEUR DE L'ÉCRAN (story backlog-smartphone-14).
 *
 * Sous 1024 px, le cadre de choix du second territoire prend la hauteur de l'écran (`h-svh`,
 * D14-1), seule sa liste défile (`overscroll-contain`), et son champ de recherche garde le focus
 * pendant la frappe (F1 : `ZoneSelector` était déclaré dans le rendu du parent et remontait à
 * chaque lettre, ce qui refermait le clavier d'iOS). À 1280 sans toucher, rien ne change.
 *
 * Harnais sans base : l'entrée `comparaison` de `ROUTES_VISITEUR` (`mockTerritoireAPIs`), dont la
 * liste de zones est REMPLACÉE ici par 80 zones : le mock commun n'en porte qu'une, la zone de
 * base, que le sélecteur exclut. Sans liste, ni la hauteur de la liste ni le filtrage ne se
 * mesurent. La route d'override est posée APRÈS `mockTerritoireAPIs` : Playwright essaie les
 * routes dans l'ordre inverse de leur enregistrement.
 *
 * Ce que Chromium sans barre d'URL ne prouve pas (la bande vide barre rétractée, l'enchaînement
 * du défilement liste → page, le zoom d'iOS au focus, le clavier) relève du gate iPhone (AC9,
 * AC10), pas de cette spec.
 *
 * ⛔ Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { ROUTES_VISITEUR } from './_fixtures/routes'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { memeChemin } from '../helpers/memeChemin'

test.describe.configure({ timeout: 180_000 })

const TYPE = 'znieff'

const ROUTE = (() => {
  const r = ROUTES_VISITEUR.find((x) => x.id === 'comparaison')
  if (!r) throw new Error('[smartphone-14] route `comparaison` introuvable dans ROUTES_VISITEUR')
  return r
})()

/** Trois noms qui commencent par « Abb », puis 77 qui ne le contiennent pas : de quoi déborder. */
const ZONES = [
  { code: MOCK_ZONE_CODE, nom: MOCK_ZONE_NOM, nb_obs: 5_000, nb_esp: 420 },
  { code: 'Z-ABB-1', nom: 'Abbeville', nb_obs: 1_200, nb_esp: 350 },
  { code: 'Z-ABB-2', nom: 'Abbaye de Valloires', nb_obs: 800, nb_esp: 210 },
  { code: 'Z-ABB-3', nom: 'Abbécourt', nb_obs: 300, nb_esp: 90 },
  ...Array.from({ length: 77 }, (_, i) => ({
    code: `Z-${String(i).padStart(3, '0')}`,
    nom: `Marais n° ${i + 1}`,
    nb_obs: 100 + i,
    nb_esp: 10 + i,
  })),
]

async function preparer(page: Page) {
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.route(
    (url) => memeChemin(url, '/api/territoires/stats') && url.searchParams.get('type') === TYPE,
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ZONES) }),
  )
  await page.goto(ROUTE.url)
  await page.waitForLoadState('domcontentloaded')
  test.skip(page.url().includes('/acces'), 'le gate `site_access` redirige vers /acces')
  // Panneau d'erreurs de `next dev` : il intercepte parfois les touchers (voir smartphone-8).
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await cadre(page).waitFor({ state: 'visible', timeout: 60_000 })
  // Le cadre entre par `fade-in-up` (un `translateY`) : mesurer pendant l'animation décale les
  // boîtes d'une lecture à l'autre. On attend les animations FINIES (pas un spinner infini).
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  )
}

/** Les deux gabarits rendent chacun leur sélecteur : on prend celui qui est affiché. */
const cadre = (page: Page) => page.locator('[data-selecteur-comparaison]:visible').first()
const liste = (c: Locator) => c.locator('[data-selecteur-liste]')
const champ = (c: Locator) => c.getByRole('textbox', { name: 'Rechercher un territoire à comparer' })

for (const largeur of [390, 768]) {
  test.describe(`${largeur} px au doigt`, () => {
    test.use({ viewport: { width: largeur, height: largeur === 390 ? 844 : 1024 }, hasTouch: true, isMobile: true })

    test('AC1 · le cadre mesure la hauteur du viewport, en-tête dans le premier tiers', async ({ page }) => {
      await preparer(page)
      // Une seule lecture des trois boîtes : elles sont cohérentes entre elles.
      const m = await cadre(page).evaluate((c) => {
        const r = (e: Element | null) => e!.getBoundingClientRect()
        return {
          ecran: window.innerHeight,
          cadre: r(c),
          champ: r(c.querySelector('input')),
          liste: r(c.querySelector('[data-selecteur-liste]')),
          basPadding: parseFloat(getComputedStyle(c).paddingBottom) + parseFloat(getComputedStyle(c).borderBottomWidth),
        }
      })
      expect(Math.abs(m.cadre.height - m.ecran), `cadre ${m.cadre.height} px, écran ${m.ecran} px`).toBeLessThanOrEqual(1)
      expect(m.champ.bottom - m.cadre.top).toBeLessThanOrEqual(m.cadre.height / 3)
      expect(m.liste.top).toBeGreaterThanOrEqual(m.champ.bottom)
      // La liste occupe le reste : son bas touche le bas du cadre, au padding et à la bordure près.
      expect(Math.abs(m.cadre.bottom - m.basPadding - m.liste.bottom)).toBeLessThanOrEqual(1)
    })

    test('AC2 · dans le cadre, seule la liste défile, et elle retient le défilement', async ({ page }) => {
      await preparer(page)
      const c = cadre(page)
      const defilants = await c.evaluate((racine) =>
        [racine, ...racine.querySelectorAll('*')]
          .filter((e) => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible')
          .map((e) => (e as HTMLElement).dataset.selecteurListe !== undefined ? 'liste' : e.tagName),
      )
      expect(defilants).toEqual(['liste'])
      expect(await liste(c).evaluate((e) => getComputedStyle(e).overscrollBehaviorY)).toBe('contain')
    })

    test('AC5 · champ fait pour être tapé, 16 px, et personne ne prend le focus à l’arrivée', async ({ page }) => {
      await preparer(page)
      const ch = champ(cadre(page))
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
      await expect(ch).toHaveAttribute('enterkeyhint', 'search')
      await expect(ch).toHaveAttribute('autocorrect', 'off')
      await expect(ch).toHaveAttribute('autocapitalize', 'off')
      await expect(ch).toHaveAttribute('spellcheck', 'false')
      expect(await ch.evaluate((e) => e.hasAttribute('autofocus'))).toBe(false)
      expect(parseFloat(await ch.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16)
    })
  })
}

test.describe('390 px au doigt, la frappe', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('AC3 · le champ reste le même nœud et garde le focus à chaque lettre', async ({ page }) => {
    await preparer(page)
    const c = cadre(page)
    const ch = champ(c)
    await ch.tap()
    await ch.evaluate((e) => { (e as HTMLInputElement & { __marque?: boolean }).__marque = true })
    for (const [i, lettre] of ['A', 'b', 'b'].entries()) {
      await page.keyboard.type(lettre)
      const etat = await page.evaluate(() => {
        const a = document.activeElement as (HTMLInputElement & { __marque?: boolean }) | null
        return { meme: a?.__marque === true, valeur: a?.value ?? null }
      })
      expect(etat, `après la lettre n° ${i + 1}`).toEqual({ meme: true, valeur: 'Abb'.slice(0, i + 1) })
    }
    await expect(liste(c).getByRole('button')).toHaveCount(3)
  })
})

for (const largeur of [360, 390]) {
  test.describe(`${largeur} px au doigt, l'instruction`, () => {
    test.use({ viewport: { width: largeur, height: 844 }, hasTouch: true, isMobile: true })

    test('AC6 · une seule ligne, sans cadre', async ({ page }) => {
      await preparer(page)
      const ligne = cadre(page).getByText('Choisissez un territoire à comparer')
      await expect(ligne).toBeVisible()
      expect((await ligne.boundingBox())!.height).toBeLessThanOrEqual(24)
      expect(await ligne.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe('0px')
      await expect(cadre(page).getByText('Sélectionner un territoire pour commencer la comparaison')).toBeHidden()
    })
  })
}

test.describe('1280 px sans toucher', () => {
  test.use({ viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false })

  test('AC7 · gabarit large inchangé : hauteur, encadré, champ à 14 px', async ({ page }) => {
    await preparer(page)
    const c = cadre(page)
    const hauteurEcran = await page.evaluate(() => window.innerHeight)
    expect(Math.abs((await c.boundingBox())!.height - (hauteurEcran - 200))).toBeLessThanOrEqual(1)
    await expect(c.getByText('Sélectionner un territoire pour commencer la comparaison', { exact: true })).toBeVisible()
    await expect(c.getByText('Choisissez un territoire à comparer')).toBeHidden()
    expect(await champ(c).evaluate((e) => getComputedStyle(e).fontSize)).toBe('14px')
  })
})
