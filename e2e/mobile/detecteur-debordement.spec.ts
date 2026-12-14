// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AUTO-TEST du détecteur de débordement (story 28-0.2, T3).
 *
 * ── Ce qu'il existe pour empêcher ────────────────────────────────────────────
 * Un détecteur trop laxiste **rend tout l'Epic 28 vert et faux**. Ce fichier ne se
 * contente donc pas de vérifier que le détecteur trouve le coupable : il mesure que
 * **chacun de ses filtres est NÉCESSAIRE**, un par un (trois depuis 28-0.2, QUATRE depuis
 * 28-1.2 : E4, le viewport pan/zoom déclaré, prouvé sur la page E).
 *
 * ⚠️ **Pourquoi un par un, et pas « tous » contre « aucun ».** Une comparaison qui
 * n'oppose que « tous les filtres » à « aucun filtre » est verte même si DEUX d'entre eux
 * sont morts : il suffit qu'un seul fasse tout le travail. Un filtre mort ne
 * fait aucun bruit, et il se réveille en faux positif le jour où le cas qu'il devait
 * couvrir apparaît — c'est-à-dire au pire moment.
 *
 * ── Le `test.use` est REDONDANT depuis 28-0.1, jamais faux (D7) ──────────────
 * Le projet `mobile` (`playwright.config.ts`) donne déjà 390×844, `isMobile`, `hasTouch`
 * et `deviceScaleFactor: 2`. On le garde quand même, pour deux raisons : ce fichier reste
 * exécutable si quelqu'un le lance hors projet (`npx playwright test e2e/mobile/…`), et
 * les deux assertions les plus mordantes d'ici **exigent** `isMobile: true` — sans lui,
 * `window.innerWidth` vaut 390 sur la page B et l'AC5 passerait sans rien prouver.
 *
 * ⛔ Les titres de tests ne contiennent aucun des motifs que la CI exclut par
 * `--grep-invert` (`.github/workflows/e2e.yml`) : `POST-INTERACTION`, `home (/)`,
 * `territoire (/territoire/com`, `comparaison territoire … barre de filtres`. Un titre
 * malheureux disparaîtrait de la CI **sans un mot**.
 *
 * Chiffres mesurés en navigateur le 2026-09-04, reproduits à l'identique par ce fichier.
 */
import { test, expect } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import {
  PAGE_A_CLIPPEE,
  PAGE_B_NON_CLIPPEE,
  PAGE_C_TOLERANCE,
  PAGE_D_SCROLL_DOCUMENT,
  PAGE_E_PANZOOM,
} from './_fixtures/pages'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

/**
 * TOUS les filtres coupés d'un coup — l'état « détecteur naïf ».
 *
 * ⛔ **Cette constante doit énumérer les filtres EXHAUSTIVEMENT, et le champ manquant est
 * MUET.** `FiltresOverflow` a tous ses champs optionnels et `collectOverflowers` applique
 * `?? true` : un filtre absent d'ici reste donc **ACTIF** dans l'état qui prétend n'en avoir
 * aucun. Relevé en revue adverse le 2026-09-05, à l'ajout d'E4 (story 28-1.2) : la page A ne
 * portant aucun `[data-panzoom-viewport]`, le compte de 4 restait juste et **rien ne rougissait**
 * — mais l'assertion la plus mordante du fichier se serait calibrée, le jour où la page A gagne
 * un nœud pan/zoom, sur un régime où un filtre tournait encore.
 * ⇒ Ajouter un filtre à `FiltresOverflow`, c'est ajouter une ligne ICI, dans le même diff.
 */
const AUCUN_FILTRE = { scroller: false, invisible: false, hoverSafe: false, panzoom: false } as const

const etiquette = (c: { balise: string; classes: string }) =>
  `${c.balise}${c.classes ? `.${c.classes}` : ''}`

test.describe('28-0.2 · le detecteur nomme le coupable, et chacun de ses filtres est necessaire', () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent(PAGE_A_CLIPPEE)
  })

  test('AC3 · un seul coupable avec les trois filtres, quatre sans aucun', async ({ page }) => {
    const tous = await collectOverflowers(page)
    expect(tous, formaterCoupables(tous, 'page A, trois filtres actifs')).toHaveLength(1)

    const sansRien = await collectOverflowers(page, { filtres: AUCUN_FILTRE })
    expect(
      sansRien.map(etiquette).sort(),
      'Les trois faux positifs de F9 doivent tous reparaître quand on coupe les filtres. ' +
        "S'ils ne sont pas quatre, la page fixture s'est décalibrée : relire les deux pièges " +
        'de calibrage documentés dans `_fixtures/pages.ts`, jamais assouplir ce chiffre.',
    ).toEqual(['div.container-hover-safe', 'div.piste', 'div.popover-corps', 'path'])
  })

  test('AC3 · E1 (scroller reel) est necessaire : sans lui, la piste remonte', async ({ page }) => {
    const sansE1 = await collectOverflowers(page, { filtres: { scroller: false } })
    expect(sansE1, formaterCoupables(sansE1, 'page A, E1 coupé')).toHaveLength(2)
    const revenu = sansE1.map(etiquette).filter(e => e !== 'path')
    expect(revenu, 'le contenu d’un scroller légitime (+326 px) doit être ce qui revient').toEqual([
      'div.piste',
    ])
  })

  test('AC3 · E2 (ancetre invisible) est necessaire : sans lui, le popover remonte', async ({ page }) => {
    const sansE2 = await collectOverflowers(page, { filtres: { invisible: false } })
    expect(sansE2, formaterCoupables(sansE2, 'page A, E2 coupé')).toHaveLength(2)
    const revenu = sansE2.filter(c => etiquette(c) !== 'path')
    expect(revenu.map(etiquette)).toEqual(['div.popover-corps'])
    // ⚠️ Ce qui rend E2 non trivial : l'`opacity: 0` est portée par l'ANCÊTRE, et
    // l'opacité calculée NE S'HÉRITE PAS. Un filtre écrit sur le seul élément serait vert
    // ici et laisserait passer les 3 faux positifs par carte relevés par 28-0.3.
    expect(
      await page.locator('.popover-corps').evaluate(el => getComputedStyle(el).opacity),
      "Si l'opacité calculée du popover n'est plus '1', la fixture ne prouve plus que E2 " +
        'doit remonter les ancêtres : E2 pourrait être écrit sur le seul élément et rester vert.',
    ).toBe('1')
  })

  test('AC3 · E3 (.container-hover-safe) est necessaire : sans lui, la classe remonte', async ({ page }) => {
    const sansE3 = await collectOverflowers(page, { filtres: { hoverSafe: false } })
    expect(sansE3, formaterCoupables(sansE3, 'page A, E3 coupé')).toHaveLength(2)
    const revenu = sansE3.map(etiquette).filter(e => e !== 'path')
    expect(revenu).toEqual(['div.container-hover-safe'])
  })

  test('AC4 · le coupable est la feuille, et son chemin porte la rangee responsable', async ({ page }) => {
    const [c] = await collectOverflowers(page)
    expect(c.balise, 'le filtre feuille désigne le nœud le plus profond').toBe('path')
    expect(c.depassement).toBeGreaterThan(2.67 - 0.5)
    expect(c.depassement).toBeLessThan(2.67 + 0.5)
    expect(c.cote).toBe('droite')

    // ⚠️ Le cœur de D4 : sans le chemin ANNOTÉ, on livre « une icône sort de 2,67 px » et
    // le développeur cherche le défaut dans le SVG. Le défaut est la card, à +22.
    const card = c.chemin.find(m => m.classes === 'card')
    expect(card, `chemin rendu : ${c.chemin.map(m => m.balise).join(' > ')}`).toBeDefined()
    expect(card!.depassement).toBeGreaterThan(22 - 0.5)
    expect(card!.depassement).toBeLessThan(22 + 0.5)

    expect(c.chemin[0].balise, 'le chemin est borné par <main> (fait F6), pas par la racine').toBe('main')
    expect(c.chemin[c.chemin.length - 1].balise).toBe('path')
  })

  test('AC7 · le message d echec nomme le coupable, sa rangee et le cote', async ({ page }) => {
    const tous = await collectOverflowers(page)
    const msg = formaterCoupables(tous, 'page A')
    expect(msg).toContain('path')
    expect(msg).toContain('div.card[+22.00]')
    expect(msg).toContain('droite')
    expect(msg).not.toContain('[object Object]')
    expect(msg).not.toContain('undefined')
  })

  test('D6 · le critere interdit est VERT sur cette page, et c est pourquoi il est interdit', async ({ page }) => {
    // ⚠️ L'assertion la plus importante du fichier : elle mesure, sur une page où une card
    // sort de 22 px, que `documentElement.scrollWidth` vaut la largeur du viewport. Un
    // détecteur bâti dessus serait vert ici — et vert partout. C'est le fait M4 : le
    // `<main>` des deux accueils porte `overflow-hidden`, il CLIPPE au lieu de faire défiler.
    const reperes = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }))
    expect(page.viewportSize()!.width).toBe(390)
    expect(reperes.scrollWidth, 'le document ne montre RIEN du débordement : il est clippé').toBe(390)
    expect(reperes.clientWidth).toBe(390)
    const tous = await collectOverflowers(page)
    expect(tous.length, 'le détecteur, lui, voit le coupable').toBe(1)
  })
})

test.describe('28-0.2 · le piege du repere constate, mesure et non seulement evite', () => {
  test('AC5 · innerWidth vaut 399 sur un viewport de 390, et rate le cas des 9 px', async ({ page }) => {
    await page.setContent(PAGE_B_NON_CLIPPEE)

    const innerWidth = await page.evaluate(() => window.innerWidth)
    expect(page.viewportSize()!.width, 'la largeur DEMANDÉE').toBe(390)
    expect(
      innerWidth,
      "Sous `isMobile`, Chromium élargit `innerWidth` au document. Si cette assertion rend " +
        '390, le contexte a perdu `isMobile: true` : tout cet AC passerait alors sans rien ' +
        'prouver — ne pas le « réparer » en l’assouplissant, réparer le contexte.',
    ).toBe(399)

    const juste = await collectOverflowers(page)
    expect(juste, formaterCoupables(juste, 'page B, repère = largeur demandée')).toHaveLength(1)
    expect(juste[0].depassement).toBeCloseTo(9, 1)

    const faux = await collectOverflowers(page, { repereForce: innerWidth })
    expect(
      faux,
      'Avec la largeur CONSTATÉE pour repère, le bouton à +9 px devient invisible : c’est ' +
        'exactement le cas de la fiche espèce qui disparaîtrait de tout l’Epic 28.',
    ).toHaveLength(0)
  })
})

test.describe('28-0.2 · la tolerance vaut 1 px, des DEUX cotes', () => {
  test('AC6 · +0,8 passe, +1,2 ne passe pas, et -1,2 non plus', async ({ page }) => {
    await page.setContent(PAGE_C_TOLERANCE)
    const tous = await collectOverflowers(page)

    expect(
      tous.map(etiquette).sort(),
      // ⚠️ Tolérance STRICTEMENT 1, jamais « au plus N ». Le seuil absorbe les arrondis
      // sous-pixel — le cas mesuré de la card d'accueil à +0,8 px à 412 est donc tenu pour
      // CORRIGÉ, et `.tolere` le reproduit ici. Le monter ne ferait pas disparaître ce
      // cas-là (déjà écarté) mais les dépassements RÉELS juste au-dessus : `.droite`, à
      // +1,2 px, est la mesure de ce que l'on perdrait au premier cran d'assouplissement.
      formaterCoupables(tous, 'page C'),
    ).toEqual(['div.droite', 'div.gauche'])

    const gauche = tous.find(c => c.classes === 'gauche')!
    expect(
      gauche.cote,
      'Le côté gauche compte : sur la page A, `div.popover-corps` (left −14, right 106) est ' +
        'INVISIBLE à droite — un détecteur unilatéral l’exempte SANS LE SAVOIR, et son filtre ' +
        'E2 est alors vert pour la mauvaise raison. ⚠️ `.container-hover-safe`, lui, déborde ' +
        'des DEUX côtés de 16 px : il ne prouve rien sur ce point (corrigé en revue adverse).',
    ).toBe('gauche')
    expect(gauche.rect.left).toBeLessThan(0)
  })
})

test.describe('28-0.2 · E1 ne remonte jamais jusqu au document', () => {
  test('un body qui defile horizontalement n exempte RIEN', async ({ page }) => {
    await page.setContent(PAGE_D_SCROLL_DOCUMENT)

    // Le montage est bien celui qu'on croit : le document défile réellement à l'horizontale.
    const doc = await page.evaluate(() => ({
      overflowX: getComputedStyle(document.body).overflowX,
      scrollWidth: document.body.scrollWidth,
      clientWidth: document.body.clientWidth,
    }))
    expect(doc.overflowX, 'la fixture doit vraiment poser `overflow-x: auto` sur le body').toBe('auto')
    expect(
      doc.scrollWidth,
      'la fixture doit vraiment DÉBORDER, sinon E1 n’a rien à ne pas exempter et le cas est ' +
        'tautologique — le même piège de calibrage que F9 a nommé pour E2 et E3.',
    ).toBeGreaterThan(doc.clientWidth)

    const tous = await collectOverflowers(page)
    expect(
      tous.map(etiquette),
      'Si cette liste est VIDE, E1 remonte jusqu’au <body> et exempte toute la page : le ' +
        'détecteur est alors vert partout, en silence. Le défilement horizontal du DOCUMENT ' +
        'est le défaut que R6 mesure, jamais une région de défilement légitime.',
    ).toEqual(['div.large'])
  })
})

test.describe('28-1.2 · E4 exempte le contenu d un viewport pan/zoom, jamais le viewport', () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent(PAGE_E_PANZOOM)
  })

  test('AC3 · E4 est necessaire : sans lui, la frange clippee remonte, et elle seule', async ({ page }) => {
    const tous = await collectOverflowers(page)
    expect(
      tous.map(etiquette).sort(),
      formaterCoupables(tous, 'page E, quatre filtres actifs') +
        "\n  ⚠️ Le témoin doit rester coupable : s'il disparaît, E4 n'est pas un filtre mais " +
        'un interrupteur, et toute la page est exemptée.',
    ).toEqual(['div.temoin', 'div.viewport-egare'])

    const sansE4 = await collectOverflowers(page, { filtres: { panzoom: false } })
    expect(
      sansE4.map(etiquette).sort(),
      formaterCoupables(sansE4, 'page E, E4 coupé'),
    ).toEqual(['div.frange', 'div.temoin', 'div.viewport-egare'])

    // ⚠️ **Exactement +1**, jamais +2 : le calque qui porte la frange déborde lui aussi, et
    // c'est le filtre feuille qui l'élimine. Un `toBeGreaterThan` masquerait le jour où E4
    // cesserait d'exempter le calque — c'est-à-dire le jour où il ne remonterait plus les
    // ancêtres, la faute exacte que la note d'E2 documente pour l'opacité.
    expect(
      sansE4.length - tous.length,
      'Le filtre E4 doit rendre EXACTEMENT un coupable de plus. Un écart de 2 signifie que ' +
        'le filtre feuille ne joue plus ; un écart de 0, que la fixture ne déborde pas.',
    ).toBe(1)

    // Et la frange sort bien de LOIN : une fixture qui ne déborderait que d'un cheveu
    // rendrait cet AC tautologique au premier changement de police du navigateur.
    const frange = sansE4.find(c => c.classes === 'frange')
    expect(
      frange,
      "la fixture ne rend plus de `div.frange` coupable quand E4 est coupé : la page E s'est " +
        'décalibrée (une classe ajoutée à ce nœud suffit — la recherche est une égalité stricte ' +
        "sur l'attribut `class` entier).",
    ).toBeDefined()
    expect(frange!.depassement).toBeGreaterThan(100)
  })

  test('AC4 · un viewport dont le rectangle PROPRE sort reste coupable (D5)', async ({ page }) => {
    const tous = await collectOverflowers(page)
    const egare = tous.find(c => c.classes === 'viewport-egare')
    expect(
      egare,
      formaterCoupables(tous, 'page E') +
        "\n  ⛔ Si le porteur de `data-panzoom-viewport` s'exempte lui-même, E4 éteint la " +
        'garde sur les CINQ représentations zoomables : chacune pourrait sortir de la page ' +
        "sans que rien ne rougisse. E4 part de `el.parentElement`, comme E1.",
    ).toBeDefined()
    expect(egare!.depassement).toBeGreaterThan(50 - 0.5)
    expect(egare!.depassement).toBeLessThan(50 + 0.5)
  })

  test('AC3 · le montage reproduit bien le double clip, et non un simple debordement', async ({ page }) => {
    // ⚠️ Sans ce cas, la page E pourrait « prouver » E4 avec un viewport qui ne clippe pas :
    // la frange serait alors VISIBLE hors du cadre, et l'exempter serait une faute.
    const montage = await page.evaluate(() => {
      const vp = document.querySelector('.viewport-cadre') as HTMLElement
      const frange = document.querySelector('.frange') as HTMLElement
      return {
        overflowX: getComputedStyle(vp).overflowX,
        transform: getComputedStyle(document.querySelector('.calque') as HTMLElement).transform,
        origine: getComputedStyle(document.querySelector('.calque') as HTMLElement).transformOrigin,
        vpRight: vp.getBoundingClientRect().right,
        frangeLeft: frange.getBoundingClientRect().left,
      }
    })
    expect(montage.overflowX, 'le viewport doit vraiment CLIPPER').toBe('hidden')
    expect(montage.transform, 'le calque doit porter une transform non identitaire').not.toBe('none')
    expect(montage.origine).toBe('0px 0px')
    expect(
      montage.frangeLeft,
      'la frange doit commencer APRÈS le bord droit du viewport : elle est donc invisible, ' +
        'et pourtant `getBoundingClientRect()` la mesure — c’est tout le fait que E4 traite.',
    ).toBeGreaterThan(montage.vpRight)
  })
})

test.describe('28-0.2 · le detecteur refuse de mesurer sans repere', () => {
  test('sans viewport, il jette au lieu de rendre 0 coupable', async ({ browser }) => {
    // ⚠️ Le mode d'échec évité : `viewportSize()` rend `null` en mode « viewport nul »
    // (`viewport: null`). Un détecteur qui replierait sur une largeur par défaut rendrait
    // 0 coupable — un vert parfaitement silencieux, sur une page jamais mesurée.
    // ⚠️ `browser.newContext()` n'hérite d'AUCUNE option du `test.use` ci-dessus : la fixture
    // `browser` est brute. Les trois neutralisations ne sont donc pas là pour « défaire » le
    // projet `mobile` — elles sont là parce que Playwright REFUSE de combiner
    // `deviceScaleFactor` / `isMobile` / `hasTouch` à un `viewport: null`, et qu'un défaut de
    // `devices['Desktop Chrome']` reviendrait par la porte du navigateur.
    const contexte = await browser.newContext({
      viewport: null,
      deviceScaleFactor: undefined,
      isMobile: false,
      hasTouch: false,
    })
    // ⚠️ `finally` : sans lui, un échec de l'assertion laisse le contexte OUVERT, et le
    // worker Playwright traîne un navigateur de plus jusqu'à la fin de la passe.
    try {
      const p = await contexte.newPage()
      await p.setContent(PAGE_A_CLIPPEE)
      await expect(collectOverflowers(p)).rejects.toThrow(/viewport non défini/)
    } finally {
      await contexte.close()
    }
  })
})
