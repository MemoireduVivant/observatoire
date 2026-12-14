// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-9` (D-S31) : en bandeau latéral, les demi-largeurs côte à côte quand la
 * colonne des graphiques est au moins aussi large que la grille du classique à 1024 px (976 px, à
 * 1368 px d'écran sans barre de défilement) ; en dessous, une seule colonne. Par `?preview=` sans
 * base (AC4, AC5, AC6, AC8).
 *
 * Ce que jsdom ne voit pas : la requête de conteneur `@container colonne (width < 976px)` de
 * `globals.css`, posée sur `[data-une-colonne]` par `lg:@container/colonne`. Le GARDIEN (AC4) : en
 * `lateral`, aucune zone de graphique n'est plus étroite que la demi-carte du classique à 1024 px,
 * MESURÉE dans la même exécution (jamais 428 px en dur) ; sous le seuil une piste, au-dessus deux,
 * avec les paires du classique.
 *
 * Le défilement dans une carte au-dessus du seuil (AC6) est VOULU (D-S31) : à 1368 px, la page a le
 * profil du classique à 1024 px. Les cartes qui défilent sont listées dans la console du rapport.
 *
 * ⚠️ `LARGEURS_LATERAL` est relu par `src/styles/__tests__/seuilColonneLateral.bandeau-9.test.ts`,
 * qui exige l'écran du seuil (1368) et le pixel d'avant : garder la forme `const … = [ … ]`.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { etenduePaire, mesurerCartes } from '../helpers/grilleAffichee'
import { avecLayoutSections, LAYOUT_SECTIONS_E2E, SECTION_VIVANT } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`

const LARGEURS_LATERAL = [1024, 1367, 1368, 1440, 1512, 1920]
/** L'écran du seuil sans barre de défilement : 976 px de colonne + 2 × 24 + 320 + 24. */
const ECRAN_DU_SEUIL = 1368

/** Les minimums du registre (`mobileMinWidth`) : `taxonomie.ts` (topEspeces), `temporel.ts` (decouvertesAnnuelles). */
const MINIMUMS = { topEspeces: 600, decouvertesAnnuelles: 550 } as const

type Disposition = 'classique' | 'lateral'

/** Le layout de la fixture commune, titres dans la page, toutes les sections ouvertes. */
function layout(disposition: Disposition, opts: { decouvertes?: boolean } = {}) {
  const [kpi, vivant, temps] = LAYOUT_SECTIONS_E2E.mondes.territoire.blocs
  const v = opts.decouvertes ? { ...vivant, blocs: [...vivant.blocs, { type: 'stat', cle: 'decouvertesAnnuelles' }] } : vivant
  return {
    version: 1,
    mondes: { territoire: { blocs: [kpi, v, temps], presentation: { disposition, sections_ouvertes: 'toutes', titres: 'page' } } },
  } as const
}

/** AC6 : `decouvertesAnnuelles` (masquée par défaut) allumée par `?stats=`, en paire avec `listesRouges`. */
const STATS_AVEC_DECOUVERTES = 'groupes,topEspeces,listesRouges,decouvertesAnnuelles,phenologie,observationsAnnuelles'

async function ouvrirLaPage(page: Page, largeur: number, disposition: Disposition, opts: { decouvertes?: boolean } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  const chemin = opts.decouvertes ? `${CHEMIN}?stats=${STATS_AVEC_DECOUVERTES}` : CHEMIN
  await page.goto(avecLayoutSections(chemin, layout(disposition, opts)))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
  await expect(page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"] [data-chart-key="topEspeces"]`)).toBeVisible({ timeout: 15_000 })
  // D9-9 : aucune barre de défilement qui déplacerait le seuil (1367 / 1368).
  const { clientWidth, innerWidth } = await page.evaluate(() => ({ clientWidth: document.documentElement.clientWidth, innerWidth: window.innerWidth }))
  expect(clientWidth, `une barre de défilement prend ${innerWidth - clientWidth} px : le seuil passe à ${ECRAN_DU_SEUIL + innerWidth - clientWidth} px d'écran`).toBe(innerWidth)
}

/** La largeur de la zone d'un graphique (`[data-chart-key]`, la boîte que mesure `MobileScrollContainer`). */
const largeurZone = (page: Page, cle: string) => page.locator(`[data-chart-key="${cle}"]`).evaluate((z) => z.getBoundingClientRect().width)

/** Les zones de graphique visibles, par clé. */
const zonesVisibles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-chart-key]')]
      .filter((z) => z.offsetParent !== null)
      .map((z) => ({ cle: z.getAttribute('data-chart-key')!, largeur: z.getBoundingClientRect().width })),
  )

/** Les grilles de groupe visibles : nombre de pistes, et les hauts de leurs cartes visibles. */
const grillesVisibles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-groupe-affiche]')]
      .filter((g) => g.offsetParent !== null)
      .map((g) => ({
        id: g.getAttribute('data-groupe-affiche')!,
        pistes: getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length,
        hauts: [...g.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent !== null && c.getBoundingClientRect().height > 0).map((c) => c.getBoundingClientRect().top),
      })),
  )

/** Les zones dont le contenu défile dans la carte (`MobileScrollContainer` actif : `overflow-x-auto`). */
const cartesQuiDefilent = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-chart-key]')].filter((z) => z.querySelector('.overflow-x-auto')).map((z) => z.getAttribute('data-chart-key')))

test.describe('backlog-bandeau-9 : les demi-largeurs en bandeau latéral (D-S31)', () => {
  test.setTimeout(120_000)
  test.describe.configure({ retries: 2 })

  let reference = 0

  // La référence : la demi-carte du classique à 1024 px, mesurée dans ce navigateur (D9-9).
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage()
    await ouvrirLaPage(page, 1024, 'classique')
    reference = await largeurZone(page, 'groupes')
    console.log(`[AC4] référence : demi-carte du classique à 1024 px, zone de « groupes » = ${reference} px`)
    await page.close()
  })

  for (const largeur of LARGEURS_LATERAL) {
    test(`lateral, ${largeur} px : aucune zone plus étroite que la demi-carte du classique à 1024 px`, async ({ page }) => {
      expect(reference).toBeGreaterThan(0)
      await ouvrirLaPage(page, largeur, 'lateral')
      const colonne = await page.locator('[data-une-colonne]').evaluate((c) => c.getBoundingClientRect().width)

      // Le gardien : chaque zone visible ≥ la référence (0,5 px d'arrondi de sous-pixel).
      const zones = await zonesVisibles(page)
      expect(zones.length).toBeGreaterThan(0)
      const tropEtroites = zones.filter((z) => z.largeur < reference - 0.5)
      expect(tropEtroites, `plus étroites que ${reference} px (à 0,5 px près) : ${JSON.stringify(tropEtroites)}`).toEqual([])

      const grilles = await grillesVisibles(page)
      expect(grilles.length).toBeGreaterThan(0)
      if (largeur < ECRAN_DU_SEUIL) {
        // Sous le seuil : une piste par grille, aucune paire de cartes sur une même ligne.
        expect(grilles.filter((g) => g.pistes !== 1), JSON.stringify(grilles)).toEqual([])
        const memeLigne = grilles.filter((g) => g.hauts.some((h, i) => g.hauts.some((k, j) => j > i && Math.abs(h - k) <= 1)))
        expect(memeLigne.map((g) => g.id)).toEqual([])
      } else {
        // Au-dessus : « Ce qui vit ici » a deux pistes, la paire du classique est côte à côte, et
        // l'orpheline prend toute la largeur de la paire.
        expect(grilles.find((g) => g.id === SECTION_VIVANT.id)?.pistes).toBe(2)
        const cartes = await mesurerCartes(page)
        const [groupes, top, rouges] = ['groupes', 'topEspeces', 'listesRouges'].map((c) => cartes.find((x) => x.cle === c)!)
        expect(Math.abs(groupes.top - top.top)).toBeLessThanOrEqual(1)
        expect(groupes.left).not.toBe(top.left)
        expect(Math.abs(rouges.width - etenduePaire(groupes, top)), 'listesRouges prend toute la largeur de la paire').toBeLessThanOrEqual(1)
      }
      if (largeur === ECRAN_DU_SEUIL) {
        // Au seuil, exactement la demi-carte du classique à 1024 px : ni plus généreux, ni plus strict.
        for (const cle of ['groupes', 'topEspeces']) expect(Math.abs((await largeurZone(page, cle)) - reference), cle).toBeLessThanOrEqual(1)
      }
      console.log(`[AC13] lateral ${largeur} px : colonne ${colonne} px, zones ${JSON.stringify(zones.map((z) => `${z.cle} ${z.largeur}`))}, défilent : ${JSON.stringify(await cartesQuiDefilent(page))}`)
    })
  }

  for (const largeur of [1024, 1440]) {
    test(`classique, ${largeur} px : deux pistes, la paire côte à côte, aucune colonne (AC5)`, async ({ page }) => {
      await ouvrirLaPage(page, largeur, 'classique')
      await expect(page.locator('[data-une-colonne]')).toHaveCount(0)
      const grilles = await grillesVisibles(page)
      expect(grilles.length).toBeGreaterThan(0)
      expect(grilles.filter((g) => g.pistes !== 2), JSON.stringify(grilles)).toEqual([])
      const cartes = await mesurerCartes(page)
      const [groupes, top] = ['groupes', 'topEspeces'].map((c) => cartes.find((x) => x.cle === c)!)
      expect(Math.abs(groupes.top - top.top)).toBeLessThanOrEqual(1)
      expect(groupes.left).not.toBe(top.left)
      console.log(`[AC13] classique ${largeur} px : zones ${JSON.stringify((await zonesVisibles(page)).map((z) => `${z.cle} ${z.largeur}`))}, défilent : ${JSON.stringify(await cartesQuiDefilent(page))}`)
    })
  }

  // AC6 : au-dessus du seuil, des demi-cartes défilent dans leur carte, comme en classique à 1024
  // px. C'est voulu (D-S31) : aucun `mobileMinWidth` ne bouge pour l'éviter (D9-5).
  for (const { largeur, disposition, defilent, nonDefilent } of [
    { largeur: 1512, disposition: 'lateral', defilent: ['topEspeces', 'decouvertesAnnuelles'], nonDefilent: [] },
    { largeur: 1920, disposition: 'lateral', defilent: [], nonDefilent: ['topEspeces', 'decouvertesAnnuelles'] },
    { largeur: 1024, disposition: 'classique', defilent: ['topEspeces'], nonDefilent: [] },
  ] as const) {
    test(`${disposition}, ${largeur} px : le défilement dans une carte, voulu (AC6)`, async ({ page }) => {
      await ouvrirLaPage(page, largeur, disposition, { decouvertes: true })
      await expect(page.locator('[data-chart-key="decouvertesAnnuelles"]')).toBeVisible()
      for (const cle of defilent) {
        expect(await largeurZone(page, cle), `${cle} plus étroite que son minimum`).toBeLessThan(MINIMUMS[cle])
        await expect(page.locator(`[data-chart-key="${cle}"] .overflow-x-auto`), `${cle} défile dans sa carte`).toHaveCount(1)
      }
      for (const cle of nonDefilent) {
        expect(await largeurZone(page, cle)).toBeGreaterThanOrEqual(MINIMUMS[cle])
        await expect(page.locator(`[data-chart-key="${cle}"] .overflow-x-auto`), `${cle} ne défile pas`).toHaveCount(0)
      }
      console.log(`[AC6] ${disposition} ${largeur} px, cartes qui défilent dans leur carte : ${JSON.stringify(await cartesQuiDefilent(page))}`)
    })
  }

  // AC8 : `container-type: inline-size` n'est pas un confinement de mise en page (CSS Conditional 5) :
  // la colonne ne devient le bloc conteneur d'aucun `fixed`. Le gate refait (b) et (c) dans Safari.
  test('lateral, 1440 px : aucun `fixed` confiné par la colonne, le plein écran et le menu ⋯ entiers (AC8)', async ({ page }) => {
    await ouvrirLaPage(page, 1440, 'lateral')
    const fenetre = { width: 1440, height: 900 }

    // (a) La sonde : un `fixed; inset: 0` posé dans la colonne a le rectangle de la fenêtre.
    const sonde = await page.locator('[data-une-colonne]').evaluate((colonne) => {
      const s = document.createElement('div')
      s.style.cssText = 'position: fixed; inset: 0; pointer-events: none'
      colonne.appendChild(s)
      const r = s.getBoundingClientRect()
      s.remove()
      return { x: r.x, y: r.y, width: r.width, height: r.height, conteneur: getComputedStyle(colonne).containerType }
    })
    expect(sonde.conteneur, 'la colonne est bien un conteneur à cette largeur').toBe('inline-size')
    for (const [cle, attendu] of [['x', 0], ['y', 0], ['width', fenetre.width], ['height', fenetre.height]] as const) {
      expect(Math.abs(sonde[cle] - attendu), `sonde.${cle} = ${sonde[cle]}`).toBeLessThanOrEqual(1)
    }

    // (c) Le menu ⋯ de la carte de droite (topEspeces, appariée à groupes) s'ouvre entier dans la fenêtre.
    const carte = page.locator('.container-hover-safe', { has: page.locator('[data-chart-key="topEspeces"]') })
    await carte.scrollIntoViewIfNeeded()
    // À la souris, le survol du chevron ouvre la liste (un clic après le survol la refermerait).
    await carte.getByRole('button', { name: "Options d'export" }).hover()
    const pleinEcran = carte.getByRole('button', { name: 'Plein écran' })
    await expect(pleinEcran).toBeVisible()
    const menu = (await pleinEcran.locator('xpath=ancestor::div[contains(@class, "absolute")][1]').boundingBox())!
    expect(menu.x).toBeGreaterThanOrEqual(0)
    expect(menu.x + menu.width).toBeLessThanOrEqual(fenetre.width)
    expect(menu.y).toBeGreaterThanOrEqual(0)
    expect(menu.y + menu.height).toBeLessThanOrEqual(fenetre.height)

    // (b) Le plein écran couvre la fenêtre.
    await pleinEcran.click()
    const dialogue = page.getByRole('dialog', { name: /Top/ })
    await expect(dialogue).toBeVisible()
    const d = (await dialogue.boundingBox())!
    expect(Math.abs(d.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(d.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(d.width - fenetre.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(d.height - fenetre.height)).toBeLessThanOrEqual(1)
  })
})
