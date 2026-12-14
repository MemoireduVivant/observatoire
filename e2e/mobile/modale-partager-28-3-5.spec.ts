// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.5 — la modale « Partager / Exporter » en FEUILLE, sur un vrai navigateur.
 *
 * ⚠️ Revirement daté (backlog-smartphone-3, 2026-10-08) : la feuille BASSE plafonnée à 85 % est
 * devenue une feuille PLEIN ÉCRAN sous 1024 px (P8-3), et son second niveau un ÉCRAN SUIVANT dans
 * la même feuille (P6-1). Les assertions de géométrie ci-dessous sont réécrites à ce contrat ;
 * l'en-tête historique qui suit décrit les risques de 28-3.5, dont l'ancrage bas n'existe plus.
 * Le contrat complet est mesuré par `partager-plein-ecran-backlog-smartphone-3.spec.ts`.
 *
 * ── Ce que cette spec prouve, et que les tests unitaires ne peuvent pas prouver ──────────
 * jsdom ne calcule aucun layout : il ne sait rien de l'ancrage au bas du viewport, de la
 * hauteur réelle d'une feuille `max-h-[85dvh]`, du budget de chrome, ni des contextes
 * d'empilement. Or ce sont les quatre risques de cette story :
 *  - la feuille doit TOUCHER le bas et ne PAS remplir l'écran quand son contenu est court
 *    (une feuille de hauteur fixe à deux onglets est une boîte à moitié vide, F16) ;
 *  - le pied porte la seule sortie atteignable au pouce : hors cadre, il ne sert à rien ;
 *  - le budget de chrome ne se mesure qu'en pixels rendus, et le VRAI gain n'apparaît qu'à
 *    le bandeau de filtres CHARGÉ : à un seul filtre, la modale d'avant et celle d'après se
 *    valent (AC12 bis) ;
 *  - le second niveau est un `position: fixed` dont le containing block est l'OVERLAY (qui
 *    porte `backdrop-blur-md`) : mesuré contre son parent, il serait vert et faux.
 *
 * ── Le `--grep-invert` de la CI ne porte PAS sur ce projet ───────────────────────────────
 * Le seul `--grep-invert` du dépôt (`.github/workflows/e2e.yml:213`) s'applique à
 * `--project=chromium`, dont le `testIgnore` exclut déjà tout ce qui vit sous `e2e/mobile/` ;
 * l'étape mobile lance `--project=mobile` nu. La convention de nommage est tout de même
 * respectée (aucun titre ne contient `POST-INTERACTION`, `home (/)`, `territoire (/territoire/com`,
 * ni la paire `comparaison territoire … barre de filtres`) : elle reste juste pour toute spec
 * qui migrerait vers `chromium`.
 *
 * ── Les deux tests TERRITOIRE vivent dans `e2e/preview/` ────────────────────────────────
 * Déplacés le 2026-10-05 (story `backlog-e2e-reprise-5-mobile-responsive`) vers
 * `e2e/preview/modale-partager-territoire-28-3-5.spec.ts` : le partage territoire n'existe
 * que sous `?preview=`, opérant sur le seul serveur bac à sable. Le test fiche reste ici, où le
 * cookie de contournement est posé. Ce qui suit vaut pour les deux fichiers.
 *
 * ── Un seul `goto` par test ─────────────────────────────────────────────────────────────
 * Le serveur E2E est un `npm run dev` : la première visite d'une page paie la compilation
 * webpack de tout son arbre. Chaque `test()` Playwright ouvre sa propre page, donc son propre
 * chargement. Le budget CI du projet `mobile` est de 90 s (`MOBILE_BUDGET_SECONDS`), déjà
 * mesuré à ~100 s hors spec neuve : ⛔ le remède n'est JAMAIS de relever le seuil. D'où le
 * regroupement — géométrie + chrome + second niveau dans un seul parcours territoire, un
 * parcours fiche, et une seule vérification desktop.
 *
 * ⛔ `collectOverflowers(page)` est appelé NU : `overflowDetecteurCablage.test.ts` (rideau R4)
 * n'autorise qu'un seul fichier du dépôt à lui passer un second argument.
 *
 * ⚠️ **Les tiroirs sont DÉPLIÉS avant le balayage de débordement.** Un balayage tiroirs repliés
 * est vert et VIDE : les 1 140 px de dépassement mesurés en T0 n'existent qu'à l'état déplié
 * (mécanique `28-3.6-G` : « une garde qui ne défile pas jusqu'à l'élément est verte et vide »).
 *
 * ⛔ **Les onglets bêta ne sont PAS couverts ici, et c'est mesuré, pas oublié.** `BETA_PDF` /
 * `BETA_FICHE_SYNTHESE` sont absents du serveur E2E, et le gate est fail-safe OFF (INV-001) :
 * les onglets PDF et Fiche synthèse ne sont donc jamais rendus. Leur empilement (D13) se prouve
 * unitairement, et se mesure en local avec les flags posés. Ne pas croire un vert d'ici sur
 * cette branche — même précédent que le shim `share_menu` et `default_world`.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { attendreAnimations } from './_fixtures/feuillePartager'

test.describe.configure({ timeout: 120_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

const ROUTE_FICHE = ROUTES_VISITEUR.find((r) => r.id === 'fiche-espece')!

/** Le panneau blanc de la feuille — ciblé depuis un enfant réel, pas par un testid de complaisance. */
function panneauDe(page: Page) {
  return page.locator('.sidebar-overlay-solid').filter({ has: page.getByTestId('share-tab-content') }).first()
}

test('feuille de partage sur la fiche espèce : plein écran, pied atteignable, zéro débordement', async ({ page }) => {
  const skip = raisonDeSkip(ROUTE_FICHE)
  test.skip(skip !== null, skip ?? '')
  await ROUTE_FICHE.preparer(page)

  // ⚠️ Sur la fiche, la modale est montée CONDITIONNELLEMENT (`shareOpen && …`,
  // `FicheActionsBar.tsx`) : la seconde surface vivante (F11), et la seule des deux dont les
  // ancêtres avaient inquiété le cadrage.
  const declencheur = page.getByRole('button', { name: 'Partager cette fiche' }).first()
  await expect(declencheur).toBeVisible({ timeout: 30_000 })
  await declencheur.click()

  const dialog = page.getByRole('dialog').first()
  await expect(dialog).toBeVisible()

  const vp = page.viewportSize()!
  const overlayBoite = (await dialog.boundingBox())!
  expect(overlayBoite.width).toBeCloseTo(vp.width, 0)
  expect(overlayBoite.height).toBeCloseTo(vp.height, 0)

  const ancetresFautifs = await page.evaluate(() => {
    const fautifs: string[] = []
    let el = document.querySelector('[role="dialog"]')?.parentElement ?? null
    while (el) {
      const cs = getComputedStyle(el)
      for (const [nom, val] of [
        ['backdrop-filter', cs.backdropFilter], ['transform', cs.transform],
        ['filter', cs.filter], ['perspective', cs.perspective],
      ] as const) {
        if (val && val !== 'none') fautifs.push(`${el.tagName}.${el.className} → ${nom}: ${val}`)
      }
      el = el.parentElement
    }
    return fautifs
  })
  expect(ancetresFautifs, `ancêtre fautif côté fiche :\n${ancetresFautifs.join('\n')}`).toEqual([])

  // backlog-smartphone-3 (D2) : la feuille EST le dialog, et elle couvre le viewport (ex-plafond
  // de 85 %, ancré en bas, de 28-3.5 D3).
  const panneau = panneauDe(page)
  const boite = (await panneau.boundingBox())!
  expect(Math.abs(boite.y), 'bande de page visible au-dessus de la feuille').toBeLessThanOrEqual(1)
  expect(Math.abs(boite.height - vp.height), 'la feuille ne couvre pas la hauteur du viewport').toBeLessThanOrEqual(1)

  const pied = page.getByTestId('share-sheet-footer')
  await expect(pied).toBeVisible()
  const boitePied = (await pied.boundingBox())!
  expect(boitePied.y + boitePied.height, 'le pied sort par le bas').toBeLessThanOrEqual(vp.height + 1)

  /**
   * ⛔ **Tiroirs DÉPLIÉS, comme côté territoire** (revue adverse 28-3.5). Ce balayage était nu
   * alors que le parcours territoire, lui, ouvre bien ses quatre tiroirs : c'est la mécanique
   * `28-3.6-G` que la story cite en Dev Notes n°5 — « un E2E qui ne déplie pas les tiroirs est
   * vert et vide », et les 1 140 px de dépassement mesurés en T0 n'existent qu'à l'état déplié.
   * La seconde surface était donc gardée par une assertion qui ne pouvait rien voir.
   */
  const tiroirsFiche = page.getByTestId('partager-tiroirs').getByRole('button')
  const nFiche = await tiroirsFiche.count()
  expect(nFiche, 'aucun tiroir rendu côté fiche : le balayage serait vert et vide').toBeGreaterThan(0)
  const niveau2Fiche = page.getByTestId('feuille-niveau-2')
  for (let i = 0; i < nFiche; i++) {
    await tiroirsFiche.nth(i).click()
    await expect(niveau2Fiche).toBeVisible()
    // L'écran suivant glisse depuis la droite : balayer pendant l'entrée compterait un faux débordement.
    await attendreAnimations(niveau2Fiche)
    const c = await collectOverflowers(page)
    expect(c, `débordement côté fiche, tiroir ${i} déplié :\n${formaterCoupables(c)}`).toEqual([])
    await niveau2Fiche.getByRole('button', { name: 'Retour' }).click()
    await expect(niveau2Fiche).toBeHidden()
  }

  const coupables = await collectOverflowers(page)
  expect(coupables, `débordement côté fiche :\n${formaterCoupables(coupables)}`).toEqual([])
})
