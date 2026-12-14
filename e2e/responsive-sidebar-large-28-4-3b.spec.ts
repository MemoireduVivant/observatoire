// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Story 28-4.3b : la sidebar des accueils rend 32 px au héros dans la bande 1024-1279.
 *
 * Trois preuves, et une seule d'entre elles est difficile :
 *
 *  - **AC1 — la largeur est bien celle de la bande.** 288 px sous 1280 (`w-72`), 320 px
 *    au-delà (`xl:w-80`), sur les DEUX accueils. LA LARGEUR DE LA SIDEBAR ≥ 1280 est celle
 *    d'avant la story (D2) : c'est le viewport 1280 qui le prouve.
 *    ⛔ **Ne pas lire D2 comme « le rendu ≥ 1280 est byte-identique »** : le remède de D7
 *    (gouttières de `ZoneRow.tsx` à `gap-1`) est INCONDITIONNEL et s'applique donc aussi
 *    au-delà de 1280. D2 porte sur une LARGEUR, et le témoin de 1280 mesure une largeur :
 *    il est aveugle à une gouttière, par construction. Rédaction corrigée en revue adverse.
 *
 *  - **AC2 — le héros a réellement reçu les 32 px.** Assertion TRIPLE, et la première est
 *    celle que D3 exige nommément : le GAIN, mesuré comme un delta sur le même viewport
 *    (héros sidebar forcée à 320 px, puis relâchée) — « un seuil absolu seul resterait vert
 *    si quelqu'un élargissait le shell pour une autre raison ». S'y ajoutent le seuil absolu
 *    sur l'élément que le visiteur VOIT (le conteneur MapLibre, pas la colonne `flex-1` qui
 *    le contient — 48 px les séparent, F2), et le fait que la sidebar reste `static`, donc
 *    dans le flux : c'est ce qui interdit l'option 3 du cadrage (la surcouche), qui aurait
 *    obligé à passer `padding: { left: … }` aux quatre `fitBounds` de `Map.tsx` (F8d).
 *    ⚠️ Ce dernier prédicat ne lit AUCUNE ligne de `Map.tsx` : il ferme la porte d'entrée
 *    du défaut, il ne prouve rien sur le contenu de ces quatre appels.
 *
 *  - **AC3 — le rétrécissement n'a coupé aucune ligne de plus.** ⛔ L'oracle est un
 *    **DELTA 320 ↔ 288 sur le même viewport**, jamais un seuil absolu (D8). Deux familles
 *    de nœuds débordent par CONSTRUCTION et rendraient tout oracle absolu rouge sur du
 *    code sain : `.container-hover-safe` (padding 16 / margin -16, F9-1) et `.truncate`
 *    (dont `scrollWidth > clientWidth` EST la définition, F9-2). Le delta les neutralise
 *    tous les deux sans liste d'exclusions à maintenir — une liste recopiée est ce qui
 *    rend une garde ininterprétable six mois plus tard.
 *
 * ⛔ **Pourquoi une fixture locale et pas `mockHomeAPIs` seul.** La suite E2E tourne SANS
 * base : `mockHomeAPIs` sert UNE commune (« 5 000 obs. · 420 esp. »), qui ne déborde à
 * aucune largeur. L'oracle d'AC3 y serait vert avant comme après le remède de D7, donc
 * vert sans rien prouver — le mode d'échec que la doctrine anti-tautologie du dépôt
 * interdit. La fixture ci-dessous rejoue le pire cas MESURÉ sur la base réelle
 * (« 25 867 obs. · 1 346 esp. », F6), qui déborde de 12 px à 288 px sans D7.
 *
 * Projet `chromium`, pas `mobile` : la bande 1024-1279 est celle d'un portable ou d'un
 * iPad en paysage, elle ne se visite pas au doigt.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import { memeChemin } from './helpers/memeChemin'
import { CATALOGUE_FIXTURE, mockCatalogueEspeces } from './fiches-especes/catalogueFixtures'

/** La sidebar des deux accueils — ancrée sur `data-testid`, jamais sur sa largeur (D4). */
const sidebars = (page: Page) => page.locator('[data-testid="accueil-sidebar"]')
const sidebar = (page: Page) => sidebars(page).first()

/** Le héros de l'accueil territoire : le conteneur MapLibre, pas la colonne qui l'entoure. */
const carte = (page: Page) => page.locator('[role="region"][aria-label="Carte des observations"]').first()
/** Le héros de l'accueil espèces : le viewport pan/zoom de la représentation montée. */
const viewportEspeces = (page: Page) => page.locator('[data-panzoom-viewport]').first()

/**
 * Le pire cas de F6, mesuré sur la base réelle et rejoué ici — c'est la ligne
 * « 25 867 obs. · 1 346 esp. » qui déborde de 12 px à 288 px tant que les deux gouttières
 * de `ZoneRow.tsx` n'ont pas reçu le remède de D7. Sans elle, l'oracle d'AC3 ne mord sur rien.
 */
const ZONES_PIRE_CAS = [
  { code: '80001', nom: 'Abbeville', nb_obs: 25_867, nb_esp: 1_346 },
  { code: '80002', nom: 'Saint-Valery-sur-Somme', nb_obs: 18_402, nb_esp: 1_128 },
  { code: '80003', nom: 'Rue', nb_obs: 9_255, nb_esp: 874 },
]

/** Superpose la fixture du pire cas à `mockHomeAPIs` (la route la plus récente gagne). */
async function mockAccueilTerritoirePireCas(page: Page) {
  await mockHomeAPIs(page)
  await page.route(
    url => memeChemin(url, '/api/territoires/stats'),
    async route => {
      const type = new URL(route.request().url()).searchParams.get('type')
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(type === 'com' ? ZONES_PIRE_CAS : []),
      })
    },
  )
}

async function ouvrirAccueilTerritoire(page: Page): Promise<boolean> {
  await mockAccueilTerritoirePireCas(page)
  await page.goto(withCleanPreview('/territoires'))
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(500)
  return skipIfAccessGateActive(page)
}

async function ouvrirAccueilEspeces(page: Page): Promise<boolean> {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await page.goto('/especes')
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(500)
  return skipIfAccessGateActive(page)
}

async function largeurSidebar(page: Page): Promise<number> {
  const barre = sidebar(page)
  await expect(barre).toBeVisible({ timeout: 15_000 })
  // TÉMOIN DE LOCATOR : un sélecteur vide rendrait `toBeVisible` rouge, mais rendrait
  // surtout toute assertion d'ABSENCE verte à vide ailleurs dans la suite (F4).
  expect(await sidebars(page).count(), 'le locator de sidebar doit matcher exactement 1 nœud').toBe(1)
  const box = await barre.boundingBox()
  expect(box, 'la sidebar doit avoir une boîte').not.toBeNull()
  return Math.round(box!.width)
}

// ─── AC1 — 288 px dans la bande, 320 px au-delà ──────────────────────────────────

test.describe('AC1 — la sidebar mesure 288 px dans la bande 1024-1279', () => {
  test.describe('à 1024×800 (premier pixel du gabarit large)', () => {
    test.use({ viewport: { width: 1024, height: 800 } })

    test('/territoires : sidebar à 288 px', async ({ page }) => {
      if (await ouvrirAccueilTerritoire(page)) return
      expect(await largeurSidebar(page)).toBe(288)
    })

    test('/especes : sidebar à 288 px', async ({ page }) => {
      if (await ouvrirAccueilEspeces(page)) return
      expect(await largeurSidebar(page)).toBe(288)
    })
  })

  test.describe('à 1279×800 (dernier pixel de la bande)', () => {
    test.use({ viewport: { width: 1279, height: 800 } })

    test('/territoires : sidebar encore à 288 px', async ({ page }) => {
      if (await ouvrirAccueilTerritoire(page)) return
      expect(await largeurSidebar(page)).toBe(288)
    })

    test('/especes : sidebar encore à 288 px', async ({ page }) => {
      if (await ouvrirAccueilEspeces(page)) return
      expect(await largeurSidebar(page)).toBe(288)
    })
  })

  test.describe('à 1280×800 (la LARGEUR d’avant la story — D2)', () => {
    // ⚠️ C'est le viewport-témoin de D2 : si `xl:w-80` disparaissait, la sidebar
    // tomberait à 288 ICI AUSSI, et les quatre tests ci-dessus resteraient verts.
    test.use({ viewport: { width: 1280, height: 800 } })

    test('/territoires : sidebar revenue à 320 px', async ({ page }) => {
      if (await ouvrirAccueilTerritoire(page)) return
      expect(await largeurSidebar(page)).toBe(320)
    })

    test('/especes : sidebar revenue à 320 px', async ({ page }) => {
      if (await ouvrirAccueilEspeces(page)) return
      expect(await largeurSidebar(page)).toBe(320)
    })
  })
})

// ─── AC2 — le héros a reçu les 32 px, et la sidebar reste dans le flux ───────────

test.describe('AC2 — à 1024, le héros gagne 32 px', () => {
  test.use({ viewport: { width: 1024, height: 800 } })

  // Mesuré le 2026-09-05 : 628 px avant la story, 660 après. Le seuil est dérivé de la
  // mesure avec une marge de 5 px, et il est SOUS 660 mais TRÈS AU-DESSUS de 628 : il
  // rougit si la story est révertée, il ne rougit pas pour un pixel d'arrondi.
  const PLANCHER_HEROS = 655
  /**
   * Le plancher du héros de `/especes`, DISTINCT de celui de la carte (story
   * `backlog-e2e-reprise-5-mobile-responsive`, 2026-10-05).
   *
   * ⛔ **Ce n'est pas un seuil relâché pour faire passer un rouge : c'est le seuil que la mesure
   * aurait dû donner le premier jour.** Le 655 ci-dessus dérive de la CARTE (628 → 660). Le
   * viewport pan/zoom de l'arbre est 16 px plus étroit que la colonne qui le porte : le
   * `px-2 pb-2` de `TreeRepresentation` (présent depuis 23-3, juillet 2026) s'intercale. Rejoué le
   * 2026-10-05 dans les conditions de la CI (sans base, `--retries=0`) sur l'arbre EXPORTÉ des deux
   * commits : **612 px avant 28-4.3b (`521ee717^`), 644 px après (`521ee717`), 644 aujourd'hui.**
   * Le test n'a donc jamais pu être vert sans base ; le « 628 → 660 sur les deux surfaces » du
   * commit de la story mesurait, côté `/especes`, une autre composition (avec base).
   * ⇒ Même règle que la carte, appliquée à la bonne mesure : 644 − 5. Il rougit si la story est
   * révertée (612), pas sur un arrondi. L'assertion de GAIN (32 px, à l'unité) reste la preuve
   * principale, et elle était verte.
   */
  const PLANCHER_HEROS_ESPECES = 639
  /** Les 32 px que la story prend à la sidebar (320 − 288) et rend au héros, à l'unité. */
  const GAIN_ATTENDU = 32

  /**
   * Le GAIN, mesuré comme un delta sur le même viewport — l'assertion que D3 exige et que
   * le seuil absolu ne remplace pas : « un seuil absolu seul resterait vert si quelqu'un
   * élargissait le shell pour une autre raison ; le delta est ce que la story promet ».
   *
   * Même protocole que l'oracle d'AC3, et pour la même raison : on force la sidebar à sa
   * largeur d'AVANT (320 px), on mesure, on relâche, on remesure. ⛔ Les DEUX largeurs de
   * sidebar sont assertées, sans quoi un override inline qui cesserait de prendre ferait
   * comparer deux fois le même état et rendrait le delta nul — vert sur rien.
   */
  async function gainDuHeros(page: Page, heros: (p: Page) => ReturnType<Page['locator']>) {
    // ⚠️ Largeurs BRUTES, arrondies une seule fois SUR LA DIFFÉRENCE (plus bas) et jamais sur
    // les termes : deux `Math.round` indépendants peuvent rendre 31 ou 33 dès qu'une fraction
    // apparaît quelque part (ascenseur, `deviceScaleFactor`, une largeur en `%`), et le test
    // deviendrait intermittent sans qu'aucun code n'ait changé.
    const boite = async (l: ReturnType<Page['locator']>) => {
      const b = await l.boundingBox()
      expect(b, 'le nœud mesuré doit avoir une boîte').not.toBeNull()
      return b!
    }
    const largeurHeros = async () => (await boite(heros(page))).width
    const largeurBarre = async () => Math.round((await boite(sidebar(page))).width)

    await sidebar(page).evaluate(el => {
      ;(el as HTMLElement).style.width = '320px'
    })
    await page.waitForTimeout(300)
    expect(await largeurBarre(), 'la RÉFÉRENCE doit être à 320 px').toBe(320)
    const avant = await largeurHeros()

    await sidebar(page).evaluate(el => {
      ;(el as HTMLElement).style.removeProperty('width')
    })
    await page.waitForTimeout(300)
    expect(await largeurBarre(), 'la MESURE doit être à 288 px').toBe(288)
    const apres = await largeurHeros()

    return { avant, apres }
  }

  test('/territoires : le conteneur MapLibre mesure ≥ 655 px, sidebar `static`', async ({ page }) => {
    if (await ouvrirAccueilTerritoire(page)) return

    await expect(carte(page)).toBeVisible({ timeout: 15_000 })
    const box = await carte(page).boundingBox()
    expect(box, 'la carte doit avoir une boîte').not.toBeNull()
    expect(Math.round(box!.width)).toBeGreaterThanOrEqual(PLANCHER_HEROS)

    // L'ASSERTION DE GAIN (D3) — ce que la story promet, indépendamment du seuil ci-dessus.
    const { avant, apres } = await gainDuHeros(page, carte)
    expect(
      Math.round(apres - avant),
      `le héros doit gagner ${GAIN_ATTENDU} px (mesuré ${avant} → ${apres})`,
    ).toBe(GAIN_ATTENDU)

    // ⛔ `static` = la sidebar est DANS LE FLUX. C'est l'option 1 du cadrage : la surcouche
    // (option 3, refusée) aurait obligé à passer `padding: { left: … }` aux quatre
    // `fitBounds` de `Map.tsx`, aujourd'hui symétriques et aveugles à la sidebar (F8d).
    const position = await sidebar(page).evaluate(el => getComputedStyle(el).position)
    expect(position).toBe('static')
  })

  test('/especes : le viewport pan/zoom mesure ≥ 639 px, sidebar `static`', async ({ page }) => {
    if (await ouvrirAccueilEspeces(page)) return

    await expect(viewportEspeces(page)).toBeVisible({ timeout: 15_000 })
    const box = await viewportEspeces(page).boundingBox()
    expect(box, 'le viewport pan/zoom doit avoir une boîte').not.toBeNull()
    expect(Math.round(box!.width)).toBeGreaterThanOrEqual(PLANCHER_HEROS_ESPECES)

    const { avant, apres } = await gainDuHeros(page, viewportEspeces)
    expect(
      Math.round(apres - avant),
      `le héros doit gagner ${GAIN_ATTENDU} px (mesuré ${avant} → ${apres})`,
    ).toBe(GAIN_ATTENDU)

    const position = await sidebar(page).evaluate(el => getComputedStyle(el).position)
    expect(position).toBe('static')
  })
})

// ─── AC3 — aucun nouveau débordement dans la sidebar ────────────────────────────

/**
 * Les nœuds de la sidebar dont le contenu est COUPÉ, à la largeur courante.
 *
 * Chaque nœud est identifié par son CHEMIN dans la sidebar (indices d'enfants), donc par
 * quelque chose qui ne bouge pas quand seule une largeur change — un identifiant tiré du
 * texte varierait avec la troncature elle-même.
 *
 * ⛔ Les deux exclusions sont NOMMÉES ici parce qu'elles portent chacune une raison, et
 * qu'elles restent vraies dans les DEUX mesures : elles ne peuvent donc pas masquer une
 * régression, seulement épargner un bruit qui existe des deux côtés.
 */
async function nœudsCoupes(page: Page): Promise<string[]> {
  return sidebar(page).evaluate(racine => {
    const chemin = (el: Element): string => {
      const bouts: string[] = []
      let n: Element | null = el
      while (n && n !== racine) {
        const parent: Element | null = n.parentElement
        bouts.unshift(parent ? String(Array.prototype.indexOf.call(parent.children, n)) : '?')
        n = parent
      }
      return bouts.join('/')
    }
    const out: string[] = []
    // ⛔ La RACINE est inspectée AVEC ses descendants : `querySelectorAll('*')` l'exclut, et
    // c'est précisément le nœud dont la largeur est l'objet de la story — le seul que
    // l'oracle aurait été incapable de voir déborder (relevé en revue adverse, 2026-09-06).
    ;[racine, ...Array.from(racine.querySelectorAll('*'))].forEach(el => {
      // F9-1 : `.container-hover-safe` sort de 16 px de son parent PAR CONSTRUCTION
      // (`padding: 16px; margin: -16px`, pour laisser respirer l'agrandissement au survol).
      // ⛔ L'exclusion porte sur LE NŒUD, jamais sur `closest()` : la liste des zones vit
      // ENTIÈREMENT sous un `.container-hover-safe`, donc un `closest()` écartait la seule
      // chose que cet oracle doit surveiller — et le rendait vert sans le remède de D7,
      // c'est-à-dire vert sur le défaut qu'il existe pour attraper (mesuré le 2026-09-05).
      if (el.classList.contains('container-hover-safe')) return
      // F9-2 : sur `.truncate`, `scrollWidth > clientWidth` EST le comportement attendu.
      if (el.classList.contains('truncate')) return
      // ⚠️ `getAttribute('class')`, JAMAIS `el.className` : sur un nœud SVG (chaque rangée en
      // monte quatre) ce dernier est un `SVGAnimatedString` et se stringifie en
      // `[object SVGAnimatedString]`. Le delta resterait juste (le chemin d'indices est
      // discriminant), mais le message d'échec deviendrait illisible sur la moitié des nœuds.
      if (el.scrollWidth > el.clientWidth) out.push(`${chemin(el)} · ${el.getAttribute('class') ?? ''}`)
    })
    return out.sort()
  })
}

test.describe('AC3 — le rétrécissement ne coupe aucune ligne de plus', () => {
  test.use({ viewport: { width: 1024, height: 800 } })

  test('/territoires : le delta 320 → 288 est vide', async ({ page }) => {
    if (await ouvrirAccueilTerritoire(page)) return
    await expect(sidebar(page)).toBeVisible({ timeout: 15_000 })

    // Témoin de matière : sans lignes de liste, l'oracle comparerait deux ensembles vides
    // et serait vert sans rien mesurer. La fixture du pire cas doit être rendue.
    await expect(page.getByText('25 867 obs.', { exact: false }).first()).toBeVisible({
      timeout: 15_000,
    })

    // RÉFÉRENCE : la sidebar forcée à sa largeur d'AVANT la story, même viewport.
    await sidebar(page).evaluate(el => {
      ;(el as HTMLElement).style.width = '320px'
    })
    await page.waitForTimeout(300)
    // ⛔ TÉMOIN DE RÉFÉRENCE, symétrique de celui de la MESURE seize lignes plus bas.
    // Sans lui, le jour où l'override inline cesse de prendre (`!w-72`, un `width` en
    // `!important`, une container query, une largeur reposée en JS), la référence serait
    // mesurée à 288 px ELLE AUSSI : les deux ensembles deviendraient identiques, le delta
    // vide, et l'oracle VERT sans plus rien comparer. C'est exactement le mode d'échec que
    // ce fichier existe pour tuer, et il ne vivait que du côté non gardé du protocole.
    expect(
      Math.round((await sidebar(page).boundingBox())!.width),
      "la RÉFÉRENCE doit réellement être à 320 px, sinon le delta compare deux fois la même largeur",
    ).toBe(320)
    const avant = await nœudsCoupes(page)

    // MESURE : la largeur que la story installe.
    await sidebar(page).evaluate(el => {
      ;(el as HTMLElement).style.removeProperty('width')
    })
    await page.waitForTimeout(300)
    expect(
      Math.round((await sidebar(page).boundingBox())!.width),
      'la MESURE doit être à la largeur que la story installe',
    ).toBe(288)
    const apres = await nœudsCoupes(page)

    const nouveaux = apres.filter(n => !avant.includes(n))
    expect(
      nouveaux,
      'Rétrécir la sidebar de 320 à 288 px ne doit couper AUCUN nœud de plus. ' +
        'Ce test est rouge sans le remède de D7 (les deux gouttières de ZoneRow.tsx ' +
        `passées à \`gap-1\`) :\n  ${nouveaux.join('\n  ')}`,
    ).toEqual([])

    // ⛔ CONTRE-TÉMOIN : L'ORACLE SAIT-IL ENCORE DIRE « COUPÉ » ? (revue adverse, 2026-09-06)
    //
    // Les trois témoins ci-dessus prouvent chacun autre chose : que la fixture est RENDUE
    // (le texte du pire cas), et que les deux états mesurés sont bien 320 et 288. AUCUN ne
    // prouve que `nœudsCoupes` est capable de produire un ensemble NON VIDE. Le jour où le
    // walker devient aveugle — un `truncate` posé sur la rangée de KPI, un `closest()`
    // réintroduit, une refonte qui sort la liste du sous-arbre de la racine — `avant` et
    // `apres` valent tous deux `[]` pour une raison STRUCTURELLE, le delta est vide, le test
    // est VERT, et son message d'échec (« rouge sans le remède de D7 ») devient une
    // affirmation invérifiable. C'est le mode d'échec que tout le reste de ce fichier existe
    // pour tuer, sur le seul maillon qui n'avait pas de témoin.
    //
    // ⚠️ 240 px est une largeur DÉLIBÉRÉMENT trop petite, jamais atteignable en produit :
    // F6 a mesuré qu'à 256 px les 13 lignes se coupent, remède compris. Ce n'est donc pas un
    // seuil à ajuster, c'est un contre-exemple. S'il cesse de mordre, c'est le walker qui est
    // cassé, pas la mise en page.
    await sidebar(page).evaluate(el => {
      ;(el as HTMLElement).style.width = '240px'
    })
    await page.waitForTimeout(300)
    const contre = await nœudsCoupes(page)
    expect(
      contre.length,
      "l'oracle doit savoir produire un ensemble NON VIDE : à 240 px la liste se coupe " +
        '(F6, 13 lignes sur 13). Un résultat vide ici signifie que `nœudsCoupes` est devenu ' +
        'aveugle, et que le delta ci-dessus était vert pour une raison structurelle.',
    ).toBeGreaterThan(0)
  })
})
