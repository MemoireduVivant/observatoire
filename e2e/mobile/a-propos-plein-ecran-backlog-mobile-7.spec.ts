// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-mobile-7 — la feuille « À propos » de l'accueil Espèce est PLEIN ÉCRAN,
 * OPAQUE, et se ferme par un bouton de 44 px (revirement M6 du cadrage, 2026-09-30).
 *
 * Preuve terrain : une capture à 390 px. La feuille basse de 28-4.3a
 * (`max-h-[85dvh]`, carte `.modern-card` translucide sur voile `rgba(15, 23, 42, 0.45)`)
 * laissait voir l'arbre et l'en-tête flous au travers, et l'en-tête du site au-dessus.
 *
 * Ce que cette spec mesure, aux quatre largeurs des gabarits étroits (la feuille vit en
 * petit ET en moyen, D1) :
 *   - AC1 · la racine du dialog a le rectangle du viewport, sa surface de contenu la remplit,
 *     et `elementFromPoint` au centre et aux quatre coins intérieurs tombe DANS la feuille ;
 *   - AC2 · fond de la racine sans aucune couleur translucide, `backdrop-filter` calculé
 *     `none`, aucune `.modern-card` dedans ;
 *   - AC5 · le X de l'en-tête ≥ 44 px (backlog-smartphone-2 : il remplace « Fermer »), Escape
 *     ferme, le focus revient au bouton « i » ;
 *   - AC4 · pousser le texte en butée puis poursuivre le geste ne fait PAS défiler la page.
 *
 * ⚠️ **AC4 fabrique un document qui défile, sinon il ne prouverait rien.** La coquille
 * `/especes` est `h-svh overflow-hidden` : en E2E, sans `editorial.footer`, le document ne
 * défile que de la hauteur du pied réduit au lien « Code source », sous le seuil du témoin.
 * Une instance au pied éditorial renseigné défile davantage.
 * On ajoute donc au `body` un bloc haut qui joue le rôle du pied, et un témoin vérifie que
 * la page défile vraiment avant de mesurer.
 *
 * ⛔ **La mesure à la molette NE MORD PAS sur l'oubli d'`overscroll-contain`, et il ne faut
 * pas la lire comme la garde de D5.** Sonde de mutation du 2026-09-30 : `overscroll-contain`
 * retiré de `PanneauDescription`, la position de la page reste identique après le geste en
 * butée. Chromium chaîne le défilement d'un scroller logé dans un `position: fixed` vers la
 * RACINE du document, qui ne défile pas ici (c'est `body` qui défile, voir plus bas) : le
 * chaînage n'atteint jamais la page, avec ou sans la propriété. Ce qui mord est l'assertion
 * sur `overscroll-behavior-y` CALCULÉ de la section (rouge sous la même mutation). La
 * mesure de position reste comme non-régression de la feuille (la page ne bouge pas pendant
 * la lecture) ; le comportement des navigateurs mobiles, lui, relève du gate visuel AC8.
 *
 * ⛔ Les réserves `safe-area` ne sont pas mesurables ici (Chromium headless évalue `env()` à
 * 0px) : elles sont gardées statiquement par `zonesSures.28-1-6.test.ts`, et sur appareil
 * réel par le gate visuel AC8.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 150_000 })

/** Les gabarits étroits : petit (360, 390, 412) et moyen (768). */
const VIEWPORTS = [
  { largeur: 360, hauteur: 740 },
  { largeur: 390, hauteur: 844 },
  { largeur: 412, hauteur: 915 },
  { largeur: 768, hauteur: 1024 },
] as const

/** Un texte assez long pour déborder la feuille à toutes les hauteurs mesurées. */
const TEXTE_LONG = Array.from(
  { length: 24 },
  (_, i) =>
    `Paragraphe ${i + 1}. Les cordés forment un embranchement du règne animal, caractérisé ` +
    'par une chorde dorsale, un tube nerveux dorsal et des fentes pharyngiennes à un stade ' +
    'au moins de leur développement.',
).join('\n\n')

/**
 * Toute description demandée répond le texte long : on ne dépend pas du nœud tapé.
 * ⚠️ `useTaxonDescription` appelle `/description/` (barre finale, anti-308) : le motif
 * l'accepte avec ou sans.
 */
async function mockDescriptionLongue(page: Page): Promise<void> {
  await page.route(
    url => /\/api\/taxons\/[^/]+\/\d+\/description\/?$/.test(new URL(url).pathname),
    route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          description: TEXTE_LONG,
          source_url: 'https://fr.wikipedia.org/wiki/test',
          date_geo_ma: null,
          date_geo_ma_end: null,
          date_geo_label: null,
        }),
      }),
  )
}

const BOUTON_I = '[aria-controls="especes-apropos-sheet"]'

/** Le bouton « i » VISIBLE (les deux gabarits sont montés, un seul est affiché). */
function boutonI(page: Page) {
  return page.locator(`${BOUTON_I}:visible`)
}

test.describe('backlog-mobile-7 · « À propos » plein écran et opaque en gabarits étroits', () => {
  test('rectangle du viewport, rien ne transparaît, Fermer 44 px, défilement contenu', async ({ page }) => {
    const route = ROUTES_VISITEUR.find(r => r.id === 'accueil-espece')!
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')
    await mockDescriptionLongue(page)
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // Poser un nœud actif : sans lui, la feuille ne montre que le placeholder (trois lignes)
    // et AC4 n'aurait rien à faire défiler. Premier `treeitem` de la branche étroite, comme
    // l'AC3 de 28-4.3a (le backbone a11y est monté aux deux gabarits).
    const aTape = await page.evaluate(() => {
      const main = document.querySelector('main')
      const branche = main
        ? (Array.from(main.children).find(c => (c as HTMLElement).className.includes('lg:hidden')) as
            | HTMLElement
            | undefined)
        : undefined
      const cible = branche?.querySelector('[role="treeitem"]') as HTMLElement | null | undefined
      if (!cible) return false
      cible.click()
      return true
    })
    expect(aTape, 'aucun `treeitem` dans la branche étroite : le backbone de l’arbre a changé de forme').toBe(true)

    const feuille = page.locator('#especes-apropos-sheet')

    for (const { largeur, hauteur } of VIEWPORTS) {
      await page.setViewportSize({ width: largeur, height: hauteur })
      await expect(boutonI(page), `${largeur} px : le bouton « i » doit être visible`).toHaveCount(1)
      await boutonI(page).click()
      await expect(feuille).toBeVisible()
      await expect(feuille.getByText(/Paragraphe 1\./)).toBeVisible()

      const geo = await feuille.evaluate(el => {
        // ⚠️ La racine ET la surface de contenu. La racine de 28-4.3a était déjà un
        // `fixed inset-0` (le voile) : mesurée seule, son rectangle valait le viewport sur le
        // code fautif (constaté en T0, assertion verte sur la capture 5). C'est la surface
        // `panneau-apropos-feuille` qui plafonnait à 85 %, et l'opacité de la racine qui
        // laissait voir la page ; les deux sont mesurées.
        const surface = el.querySelector('[data-testid="panneau-apropos-feuille"]') as HTMLElement | null
        const racine = el.getBoundingClientRect()
        const r = (surface ?? el).getBoundingClientRect()
        const vw = window.innerWidth
        const vh = window.innerHeight
        // Opacité du fond de la racine : un dégradé peint toute la boîte, donc ce sont ses
        // arrêts qui comptent ; sans dégradé, c'est la couleur de fond. Chaque couleur doit
        // avoir un alpha de 1. Le voile de 28-4.3a était à 0,45.
        const cs = getComputedStyle(el)
        const peint = cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor
        const alphas = peint.match(/rgba?\([^)]*\)|color\([^)]*\)/g) ?? []
        const couleursTranslucides = alphas.filter(c => {
          const slash = c.match(/\/\s*([\d.]+)\s*\)$/)
          const virgule = c.match(/^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/)
          const a = slash ? Number(slash[1]) : virgule ? Number(virgule[1]) : 1
          return a < 0.99
        })
        const aUnFond = alphas.length > 0
        // Centre et quatre coins, 2 px à l'intérieur : un pixel hors feuille à ces points
        // est un pixel de la page derrière, c'est-à-dire le défaut de la capture.
        const points: Array<[number, number]> = [
          [vw / 2, vh / 2],
          [2, 2],
          [vw - 3, 2],
          [2, vh - 3],
          [vw - 3, vh - 3],
        ]
        const horsFeuille = points
          .filter(([x, y]) => {
            const cible = document.elementFromPoint(x, y)
            return !cible || !el.contains(cible)
          })
          .map(([x, y]) => `(${Math.round(x)}, ${Math.round(y)})`)
        return {
          racine: { haut: racine.top, gauche: racine.left, largeur: racine.width, hauteur: racine.height },
          haut: r.top,
          gauche: r.left,
          largeur: r.width,
          hauteur: r.height,
          vw,
          vh,
          horsFeuille,
          surfaceTrouvee: surface !== null,
          backdrop: cs.backdropFilter,
          aUnFond,
          couleursTranslucides,
          cartes: el.querySelectorAll('.modern-card').length,
        }
      })
      expect(geo.surfaceTrouvee, `${largeur} px : \`panneau-apropos-feuille\` introuvable dans la feuille`).toBe(true)

      // AC1 · la racine (la surface opaque) a le rectangle du viewport, à 1 px près.
      expect(
        [geo.racine.haut, geo.racine.gauche, geo.racine.largeur - geo.vw, geo.racine.hauteur - geo.vh].map(v =>
          Math.abs(v) <= 1,
        ),
        `${largeur} px : racine ${JSON.stringify(geo.racine)} pour un viewport de ${geo.vw} × ${geo.vh}`,
      ).toEqual([true, true, true, true])
      // AC1 · la surface de contenu remplit la racine. Tolérance de 2 px : la bordure de 1 px
      // de `sidebar-overlay-solid` (la même que `FilterSheet`), de chaque côté.
      const TOLERANCE_BORDURE = 2
      expect(Math.abs(geo.haut), `${largeur} px : la surface commence à ${geo.haut} px du haut`).toBeLessThanOrEqual(
        TOLERANCE_BORDURE,
      )
      expect(Math.abs(geo.gauche), `${largeur} px : la surface ne touche pas la gauche`).toBeLessThanOrEqual(
        TOLERANCE_BORDURE,
      )
      expect(
        Math.abs(geo.largeur - geo.vw),
        `${largeur} px : surface large de ${geo.largeur} pour un viewport de ${geo.vw}`,
      ).toBeLessThanOrEqual(TOLERANCE_BORDURE)
      expect(
        Math.abs(geo.hauteur - geo.vh),
        `${largeur} px : surface haute de ${geo.hauteur} pour un viewport de ${geo.vh} ` +
          '(la feuille basse de 28-4.3a plafonnait à 85 %)',
      ).toBeLessThanOrEqual(TOLERANCE_BORDURE)
      expect(
        geo.horsFeuille,
        `${largeur} px : ces points montrent la page DERRIÈRE la feuille : ${geo.horsFeuille.join(', ')}`,
      ).toEqual([])

      // AC2 · opaque : aucun flou d'arrière-plan, aucune carte translucide.
      expect(geo.backdrop, `${largeur} px : la racine de la feuille floute ce qui est derrière`).toBe('none')
      expect(geo.aUnFond, `${largeur} px : la racine de la feuille n’a aucun fond`).toBe(true)
      expect(
        geo.couleursTranslucides,
        `${largeur} px : le fond de la racine laisse voir la page derrière (${geo.couleursTranslucides.join(', ')})`,
      ).toEqual([])
      expect(
        geo.cartes,
        `${largeur} px : ${geo.cartes} \`.modern-card\` dans la feuille. Son fond est un dégradé ` +
          'blanc de 20 % à 5 % d’opacité : c’est la transparence de la capture 5.',
      ).toBe(0)

      // AC5 · la seule sortie visible d'un écran plein est une cible de 44 px : le X de
      // l'en-tête de feuille depuis backlog-smartphone-2.
      const fermer = feuille.getByRole('button', { name: 'Fermer À propos du taxon' })
      const boite = await fermer.boundingBox()
      expect(boite, `${largeur} px : X « Fermer À propos du taxon » introuvable`).not.toBeNull()
      expect(boite!.height, `${largeur} px : le X mesure ${boite!.height} px de haut`).toBeGreaterThanOrEqual(44)

      await page.keyboard.press('Escape')
      await expect(feuille, `${largeur} px : Escape doit fermer la feuille`).toBeHidden()
      const focusRendu = await page.evaluate(
        () => document.activeElement?.getAttribute('aria-controls') === 'especes-apropos-sheet',
      )
      expect(focusRendu, `${largeur} px : le focus doit revenir au bouton « i »`).toBe(true)
    }

    // AC4 · le défilement reste dans la feuille.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => {
      const pied = document.createElement('div')
      pied.id = 'pied-simule-backlog-mobile-7'
      pied.style.height = '2000px'
      // `body` est `flex flex-col` : sans ceci, le bloc rétrécit à la place libre.
      pied.style.flexShrink = '0'
      document.body.appendChild(pied)
    })
    // ⚠️ Deux défilements de page, pas un : `body` porte `height: 100%` et `overflow-x:
    // hidden` (`globals.css`), ce qui calcule son `overflow-y` en `auto`. C'est donc LUI qui
    // défile quand le pied déborde, et `window.scrollY` resterait à 0 même sur une page qui a
    // bougé. On mesure les deux.
    const positionPage = () => page.evaluate(() => ({ fenetre: window.scrollY, body: document.body.scrollTop }))
    const pageDefile = await page.evaluate(
      () =>
        document.scrollingElement!.scrollHeight > window.innerHeight + 100 ||
        document.body.scrollHeight > document.body.clientHeight + 100,
    )
    expect(pageDefile, 'témoin : la page doit pouvoir défiler, sinon AC4 ne prouve rien').toBe(true)
    const scrollAvant = await positionPage()

    await boutonI(page).click()
    await expect(feuille.getByText(/Paragraphe 1\./)).toBeVisible()
    const section = feuille.locator('section[aria-label="À propos du taxon"]')
    const scroller = await section.evaluate(el => ({
      deborde: el.scrollHeight > el.clientHeight + 50,
      overscroll: getComputedStyle(el).overscrollBehaviorY,
    }))
    expect(scroller.deborde, 'témoin : le texte doit déborder la section, sinon rien ne défile').toBe(true)
    expect(scroller.overscroll, 'la section qui défile doit couper le chaînage (D5)').toBe('contain')

    await section.evaluate(el => {
      el.scrollTop = el.scrollHeight
    })
    const boite = await section.boundingBox()
    await page.mouse.move(boite!.x + boite!.width / 2, boite!.y + boite!.height / 2)
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, 400)
      await page.waitForTimeout(100)
    }
    await feuille.getByRole('button', { name: 'Fermer À propos du taxon' }).click()
    await expect(feuille).toBeHidden()
    const scrollApres = await positionPage()
    expect(
      scrollApres,
      `la page derrière a défilé pendant la lecture (${JSON.stringify(scrollAvant)} → ` +
        `${JSON.stringify(scrollApres)}) : le geste poursuivi en butée de la section a été chaîné.`,
    ).toEqual(scrollAvant)
    const bodyOverflow = await page.evaluate(() => document.body.style.overflow)
    expect(bodyOverflow, 'aucun scroll-lock ne doit être posé (D7 de 28-3.3)').toBe('')
  })
})
