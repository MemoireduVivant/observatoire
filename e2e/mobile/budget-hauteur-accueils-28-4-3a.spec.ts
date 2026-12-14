// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Budget de hauteur des DEUX accueils en gabarits étroits — story 28-4.3a.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * Que la figure — la carte sur `/territoires`, l'arbre du vivant sur `/especes` — reçoit au
 * moins **65 %** de la hauteur du viewport à l'ouverture, et **55 %** dans le cas dur des
 * barres iOS. C'est la doctrine **D5** de l'Epic 28 rendue mesurable : *« le budget de
 * hauteur se prend sur le chrome, jamais sur la figure ; la figure est la seule chose sans
 * hauteur naturelle, c'est la seule qui doit recevoir le reste. »*
 *
 * État AVANT la story, mesuré au navigateur le 2026-09-06 (baseline T0) :
 *   `/territoires` 51,8 % à 390 × 844 · 54,1 % à 768 · 38,8 % à 390 × 664
 *   `/especes`     18,0 % à 390 × 844 · 21,5 % à 768 ·  ~0 % à 390 × 664
 *
 * ── ⛔ Ce que la FIGURE désigne, et les DEUX oracles qui mentent ─────────────
 * 1. **Pas le slot `flex-1`.** 28-4.3b a dû écrire un erratum pour cela : *« l'AC était vrai
 *    de 8 px sur la COLONNE et faux de 40 px sur l'élément que le mot carte désigne »*.
 *    Mesuré ici : **48 px constants** séparent le slot du conteneur MapLibre sous 640 (16 px
 *    de `pb` + 2 × 16 px de padding de `.modern-card`), **64 px** au-dessus (le padding y
 *    passe à `1.5rem`, `globals.css:655`). Un oracle posé sur le slot serait faux d'un
 *    palier ENTIER selon la largeur, et faux dans le bon sens : il flatterait le résultat.
 * 2. **Pas la hauteur brute de `[data-panzoom-viewport]`, NI son intersection avec le seul
 *    VIEWPORT.** Le nœud porte un plancher (`RADIAL_MIN_HEIGHT`) : mesuré avant la story, il
 *    vaut **320 px là où 168 px seulement étaient visibles**, et il DÉBORDE de sa card. Son
 *    clip ne vient donc pas de la fenêtre mais de l'ancêtre `overflow: hidden` — d'où
 *    `hauteurVisible()` ci-dessous, qui intersecte avec TOUS les ancêtres clippants avant le
 *    viewport. ⚠️ La story prescrivait `min(rect.bottom, innerHeight) − max(rect.top, 0)` :
 *    cet oracle rendait **0,31 à 390 × 664** sur un état où la zone d'arbre visible mesurait
 *    **16,61 px de slot**, c'est-à-dire zéro. Il ment dans l'état de DÉPART, donc une sonde
 *    de mutation ne peut pas le faire rougir honnêtement. Corrigé, mesuré, consigné.
 *
 * ── Un `goto` par accueil, jamais plus ──────────────────────────────────────
 * Le budget CI du projet `mobile` est un plafond DUR de 90 s (`MOBILE_BUDGET_SECONDS`,
 * `.github/workflows/e2e.yml:127`), comparé par `-gt` avec `exit 1` : l'étape échoue même
 * tests verts. Chaque `test()` Playwright ouvre sa propre page, donc son propre chargement
 * sur un serveur `npm run dev` qui compile à froid. D'où **deux tests, un par surface**, et
 * toutes les largeurs par `setViewportSize`.
 *
 * ── L'attente est un ÉTAT, jamais une durée ─────────────────────────────────
 * Le mouvement réduit n'est **PAS** posé dans les projets `chromium` et `mobile`
 * (`playwright.config.ts` ne porte pas la clé `reducedMotion`, item `28-1.1-D`) alors que `.modern-card` porte
 * `transition: all 0.4s` (`globals.css:265`). Mesuré en écrivant cette spec : 200 ms après
 * un `setViewportSize` à 768, le padding lu vaut **23,4552 px** au lieu de 24 — une valeur à
 * mi-transition, sur laquelle un premier relevé de la baseline a effectivement menti.
 * `attendreCartesStables` relève donc trois échantillons identiques espacés de 100 ms, et
 * l'échantillon inclut le PADDING CALCULÉ, pas seulement les hauteurs : c'est le padding qui
 * bouge, et des hauteurs peuvent être stables pendant qu'il transitionne.
 * ⛔ Ne pas remplacer par un `waitForTimeout` : la durée serait un pari.
 *
 * ── Les deux gabarits sont montés SIMULTANÉMENT (fait F9) ───────────────────
 * Le basculement est purement CSS (`hidden lg:flex` / `flex lg:hidden`). `querySelector`
 * rend donc volontiers le nœud MASQUÉ, dont tous les rects valent zéro — « la figure fait
 * 0 px » ressemblerait alors à un échec, mais « aucun débordement » ressemblerait à un
 * succès. Tout ce qui est mesuré ici est filtré par VISIBILITÉ et porte un témoin de
 * comptage (`nbFigures`), patron imposé par 28-1.1.
 *
 * ── `collectOverflowers(page)` est appelé NU ────────────────────────────────
 * `src/lib/__tests__/overflowDetecteurCablage.test.ts` (rideau R4) n'autorise qu'un seul
 * fichier à lui passer un second argument : l'auto-test. ⛔ Ne pas ajouter ce fichier à
 * `APPELANTS_AVEC_OPTIONS` — la garde qualifie cet ajout de DÉCISION.
 *
 * ── Ce que cette spec ne prouve PAS ─────────────────────────────────────────
 * Rien du comportement réel des barres iOS (M11 : Chromium headless n'a pas de barre d'URL
 * rétractable — le test à 664 px de haut est un SUBSTITUT, la preuve est l'AC12 `[MANUEL]`).
 * Rien de VoiceOver. Rien du rendu visuel (l'Epic refuse la comparaison de pixels sur du
 * Nivo). Et rien sur l'intérieur d'un viewport pan/zoom : le filtre `E4` du détecteur de
 * débordement exempte `data-panzoom-viewport`, donc un label de frange tronqué reste
 * invisible à G1 (item `28-1.2-E`).
 *
 * ⚠️ **La hauteur de l'en-tête dépendait du LOGO du tenant** (28-4.3a : `AxeBanner` mesurait
 * 88 px, dont **64 px de logo**, multiplié par `scale_mobile` — jusqu'à ×3). C'est pourquoi les
 * AC de ratio sont des PLANCHERS, et pourquoi 28-4.3a ne gravait aucune hauteur d'en-tête.
 *
 * ── Story backlog-mobile-1-accueils-deux-cadres (D11) — le plafond devient GRAVABLE ──
 * L'en-tête étroit est désormais UNE card à lignes de hauteur FIXE (44 + 44, plus 40 côté
 * espèce), et le logo y est plafonné à 44 px AU RENDU : sa hauteur ne dépend plus ni du logo,
 * ni de la présence d'une base. Mesuré le 2026-09-30 sur la base locale (copie de biodivhdf) :
 * **136 px** territoire, **184 px** espèce, identiques à 360, 390, 412 et 768. Ces deux
 * plafonds sont gravés dans `PLAFOND_EN_TETE` ; les ratios mesurés en contrepartie sont
 * 82,9 % et 77,3 % à 390 × 844 (80,0 % et 74,8 % livrés par 28-4.3a).
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

/** Même calibrage que 28-1.1 : la SOMME des attentes, sur un serveur qui compile à froid. */
test.describe.configure({ timeout: 150_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

/** Les deux hauteurs de viewport, et le plancher de ratio que chacune exige. */
const CAS_DE_RATIO = [
  { largeur: 390, hauteur: 844, plancher: 0.65, ac: 'AC1' },
  { largeur: 768, hauteur: 844, plancher: 0.65, ac: 'AC1' },
  { largeur: 390, hauteur: 664, plancher: 0.55, ac: 'AC2 (substitut des barres iOS)' },
] as const

/**
 * backlog-mobile-1 (AC2, D11) — hauteur MAXIMALE du bloc d'en-tête étroit (`p-2` compris), par
 * accueil. Mesure qui la justifie : 8 + 12 + 44 + 8 + 44 + 12 + 8 = 136 (territoire) ; + 8 + 40
 * de ligne de contexte = 184 (espèce). Relevé au navigateur le 2026-09-30, identique aux quatre
 * largeurs étroites. Un dépassement = une ligne qui a cessé de porter sa hauteur.
 */
const PLAFOND_EN_TETE = { territoire: 136, espece: 184 } as const

/** AC6 — les quatre largeurs de la garde G1, dont 768 (gabarit `moyen`). */
const LARGEURS_DEBORDEMENT = [360, 390, 412, 768] as const

/** AC-NEG-1 — le gabarit large, hors périmètre : il a été traité par 28-4.3b. */
const LARGE = { largeur: 1280, hauteur: 844 } as const
/** `w-80` de la sidebar d'accueil (28-4.3b). Indépendant du tenant, donc gravable. */
const SIDEBAR_LARGE_PX = 320

/**
 * Attend la fin de la transition de `.modern-card` — voir l'en-tête.
 * L'échantillon porte le PADDING CALCULÉ **et** la hauteur : c'est le padding qui
 * transitionne, et des hauteurs peuvent être stables pendant qu'il bouge encore.
 */
async function attendreCartesStables(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (window as unknown as Record<string, unknown>).__geo2843a
  })
  await page.waitForFunction(
    () => {
      const cartes = Array.from(document.querySelectorAll('.modern-card'))
      if (cartes.length === 0) return false
      const echantillon = cartes
        .map(n => {
          const cs = getComputedStyle(n as HTMLElement)
          const r = n.getBoundingClientRect()
          return `${cs.paddingTop}|${Math.round(r.height * 100)}|${Math.round(r.width * 100)}`
        })
        .join(',')
      const w = window as unknown as Record<string, unknown>
      const suite = [...(((w.__geo2843a as string[] | undefined) ?? [])), echantillon].slice(-3)
      w.__geo2843a = suite
      return suite.length === 3 && suite[0] === suite[1] && suite[1] === suite[2]
    },
    undefined,
    { timeout: 20_000, polling: 100 },
  )
}

type Monde = 'territoire' | 'espece'

interface MesureFigure {
  readonly nbFigures: number
  readonly hauteur: number | null
  readonly ratio: number | null
  readonly hauteurViewport: number
  readonly brancheEtroiteVisible: boolean
}

/**
 * Hauteur RÉELLEMENT VISIBLE d'un nœud : sa boîte, intersectée avec celle de chacun de ses
 * ancêtres clippants (`overflow` ≠ `visible`), puis avec le viewport. Voir l'en-tête, §2 :
 * sans l'intersection avec les ancêtres, l'oracle rend 320 px sur un arbre dont 168 px sont
 * peints, et 205 px sur un arbre qui n'a plus de place du tout.
 */
const SOURCE_HAUTEUR_VISIBLE = `
  (el) => {
    let haut = el.getBoundingClientRect().top
    let bas = el.getBoundingClientRect().bottom
    let p = el.parentElement
    while (p) {
      const cs = getComputedStyle(p)
      if (cs.overflowY !== 'visible' || cs.overflow !== 'visible') {
        const r = p.getBoundingClientRect()
        haut = Math.max(haut, r.top)
        bas = Math.min(bas, r.bottom)
      }
      p = p.parentElement
    }
    haut = Math.max(haut, 0)
    bas = Math.min(bas, window.innerHeight)
    return Math.max(0, Math.round((bas - haut) * 100) / 100)
  }
`

async function mesurerFigure(page: Page, monde: Monde): Promise<MesureFigure> {
  return page.evaluate(
    ([m, srcHauteur]) => {
      const hauteurVisible = eval(srcHauteur as string) as (el: Element) => number
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      }
      // ⛔ Le sélecteur de la figure est un CONTRAT a11y côté territoire
      // (`role`/`aria-label`, `Map.tsx:1236`) et un ATTRIBUT DE CONTRAT côté espèce
      // (`data-panzoom-viewport`, émetteur unique gardé par `panzoomViewportContrat.test.ts`).
      // Jamais une classe Tailwind : c'est très exactement ce que cette story déplace.
      const selecteur =
        m === 'territoire'
          ? '[role="region"][aria-label="Carte des observations"]'
          : '[data-panzoom-viewport]'
      const figures = Array.from(document.querySelectorAll(selecteur)).filter(visible)
      const main = document.querySelector('main')
      const branche = main
        ? (Array.from(main.children).find(c =>
            (c as HTMLElement).className.includes('lg:hidden'),
          ) as HTMLElement | undefined)
        : undefined
      const hauteur = figures.length === 1 ? hauteurVisible(figures[0]) : null
      return {
        nbFigures: figures.length,
        hauteur,
        ratio: hauteur === null ? null : Math.round((hauteur / window.innerHeight) * 1e4) / 1e4,
        hauteurViewport: window.innerHeight,
        brancheEtroiteVisible: branche ? branche.getBoundingClientRect().height > 0 : false,
      }
    },
    [monde, SOURCE_HAUTEUR_VISIBLE] as const,
  )
}

/**
 * Hauteur du bloc d'en-tête de la branche étroite (le premier enfant `shrink-0`).
 *
 * ⚠️ **Cette mesure existe parce que les AC de ratio ne mordent PAS sur le piège qu'ils
 * devaient attraper, et c'est une sonde de mutation qui l'a dit.** Le piège nommé au cadrage
 * (F6, « le plus coûteux de la story ») est d'écrire les compactions en `max-sm:` : elles
 * cessent alors de s'appliquer au-dessus de 639 px, donc le remède disparaît à 768 pendant
 * qu'il tient à 390. Mutation exécutée le 2026-09-06 — l'en-tête réécrit en
 * `p-4 max-sm:p-2 space-y-4 max-sm:space-y-2` — : **les deux tests de ratio sont restés
 * VERTS**, parce que les reprises livrées dépassent le besoin (0,75 mesuré pour 0,65 exigé)
 * et absorbent les 24 px que la mutation reprend. Une marge est un bon résultat ; elle n'est
 * pas une preuve, et un AC qui ne peut plus rougir sur la faute qu'il nomme est un AC qui
 * ment.
 *
 * L'oracle correct porte sur la CAUSE : depuis cette story, **aucun bloc de chrome de la
 * branche étroite ne porte de palier à 640** — ni `max-sm:`, ni le padding à deux paliers de
 * `.modern-card`, neutralisé par `p-0` sur chacune des cartes de chrome. Son en-tête mesure
 * donc EXACTEMENT la même chose à 390 et à 768 px. Toute compaction écrite en `max-sm:` fait
 * diverger les deux, immédiatement et par construction.
 */
async function hauteurEnTeteEtroit(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const main = document.querySelector('main')
    const branche = main
      ? (Array.from(main.children).find(c => (c as HTMLElement).className.includes('lg:hidden')) as
          | HTMLElement
          | undefined)
      : undefined
    const enTete = branche?.children[0] as HTMLElement | undefined
    if (!enTete) return null
    return Math.round(enTete.getBoundingClientRect().height * 100) / 100
  })
}

/**
 * AC1 (volet CAUSE) — l'en-tête étroit est invariant entre le gabarit `petit` et le gabarit
 * `moyen`. Voir `hauteurEnTeteEtroit` pour ce que cette assertion attrape et que le ratio
 * laisse passer.
 */
async function verifierEnTeteSansPalier(page: Page, monde: Monde) {
  const releves: Record<number, number | null> = {}
  for (const largeur of [390, 768] as const) {
    await page.setViewportSize({ width: largeur, height: 844 })
    await attendreCartesStables(page)
    releves[largeur] = await hauteurEnTeteEtroit(page)
  }
  expect(releves[390], `en-tête étroit introuvable sur /${monde}`).not.toBeNull()
  expect(releves[768], `en-tête étroit introuvable sur /${monde} à 768 px`).not.toBeNull()
  // backlog-mobile-1 (AC2, D11) — le plafond, gravé : voir `PLAFOND_EN_TETE`.
  expect(
    releves[390]!,
    `l'en-tête étroit de /${monde} dépasse son plafond (${PLAFOND_EN_TETE[monde]} px ; lu ` +
      `${releves[390]} px). Chaque ligne de l'en-tête porte sa hauteur (\`h-11\`, \`h-11\`, ` +
      '`h-10`) et le logo y est plafonné à 44 px au rendu : un dépassement est une ligne qui ' +
      'suit de nouveau son contenu, ou un cadre revenu sous l’en-tête (compteurs, provenance, ' +
      'barre de sélection).',
  ).toBeLessThanOrEqual(PLAFOND_EN_TETE[monde])
  expect(
    Math.round((releves[768]! - releves[390]!) * 100) / 100,
    `l'en-tête du gabarit étroit doit mesurer la MÊME hauteur à 390 et à 768 px ` +
      `(lu : ${releves[390]} px puis ${releves[768]} px).\n` +
      '  • Cause n°1 — une compaction écrite en `max-sm:` : elle ne s’applique plus ' +
      'au-dessus de 639 px, alors que cette branche (`flex lg:hidden`) couvre PETIT **ET** ' +
      'MOYEN. C’est le piège nommé F6 au cadrage, et les AC de ratio ne l’attrapent PLUS ' +
      'depuis que les reprises dépassent le besoin (mutation vérifiée le 2026-09-06).\n' +
      '  • Cause n°2 — un `p-0` retiré sur une `.modern-card` de chrome : la classe porte ' +
      '`1rem` sous 640 et `1.5rem` au-delà (`globals.css:265`, `:652`), donc son seul ' +
      'padding réintroduit un palier de 16 px par carte.\n' +
      '  • ⚠️ La DIFFÉRENCE est arrondie, jamais deux arrondis comparés (F13.4).',
  ).toBe(0)
}

/** Un message d'échec qui nomme la cause, jamais un simple nombre. */
function messageRatio(monde: Monde, cas: (typeof CAS_DE_RATIO)[number], m: MesureFigure) {
  const nom = monde === 'territoire' ? 'la carte' : "l'arbre du vivant"
  return (
    `${cas.ac} · à ${cas.largeur} × ${cas.hauteur}, ${nom} doit occuper au moins ` +
    `${Math.round(cas.plancher * 100)} % du viewport (mesuré : ${m.hauteur} px, soit ` +
    `${m.ratio === null ? '?' : Math.round(m.ratio * 1000) / 10} %).\n` +
    '  • Le budget de hauteur se prend sur le CHROME, jamais sur la figure (D5). Si ce ' +
    'plancher tombe, un bloc `shrink-0` s’est remis à se servir avant elle.\n' +
    '  • Suspect n°1 à 768 px : une compaction écrite en `max-sm:`. La branche étroite ' +
    'couvre PETIT **ET** MOYEN, et `max-sm:` ne s’applique plus au-dessus de 639 px — le ' +
    'test serait alors vert à 390 et rouge ici (D7).\n' +
    '  • Suspect n°2 : un `p-0` retiré sur une `.modern-card` de figure. `.modern-card` ' +
    'porte 1rem sous 640 et 1.5rem au-delà : c’est 32 à 48 px pris à une card dont le ' +
    'contenu unique est une figure qui doit remplir son cadre.\n' +
    '  • Suspect n°3 : le « À propos » revenu dans le flux étroit (205 px mesurés), ou le ' +
    'sous-titre revenu dans l’en-tête (41,59 px).'
  )
}

async function verifierRatios(page: Page, monde: Monde) {
  for (const cas of CAS_DE_RATIO) {
    await page.setViewportSize({ width: cas.largeur, height: cas.hauteur })
    await attendreCartesStables(page)
    const m = await mesurerFigure(page, monde)

    expect(
      m.nbFigures,
      `la figure doit être présente et VISIBLE exactement une fois à ${cas.largeur} px ` +
        `(lu : ${m.nbFigures}).\n` +
        '  • ZÉRO : le contrat de repère a changé (`role`/`aria-label` côté carte, ' +
        '`data-panzoom-viewport` côté arbre) — la spec ne mesure alors plus rien, et c’est ' +
        'le pire des deux cas parce qu’il ressemble à un succès.\n' +
        '  • DEUX : les deux gabarits sont montés simultanément dans le DOM (F9) ; le ' +
        'filtre de visibilité ne les sépare plus, la mesure porterait sur le nœud MASQUÉ.',
    ).toBe(1)
    expect(
      m.brancheEtroiteVisible,
      `la branche étroite (\`flex lg:hidden\`) doit être la branche rendue à ${cas.largeur} px.`,
    ).toBe(true)
    expect(m.ratio, messageRatio(monde, cas, m)).toBeGreaterThanOrEqual(cas.plancher)
  }
}

async function verifierDebordement(page: Page, libelle: string) {
  for (const largeur of LARGEURS_DEBORDEMENT) {
    await page.setViewportSize({ width: largeur, height: 844 })
    await attendreCartesStables(page)
    const coupables = await collectOverflowers(page)
    expect(coupables, formaterCoupables(coupables, `${libelle} à ${largeur} px`)).toEqual([])
  }
}

test.describe('28-4.3a · le heros recoit la majeure partie de l ecran, sur les deux accueils', () => {
  test('accueil TERRITOIRES : ratio, zero debordement, aucune annonce parasite, large intact', async ({
    page,
  }) => {
    const route = ROUTES_VISITEUR.find(r => r.id === 'accueil-territoire')!
    const raison = raisonDeSkip(route)
    // ⚠️ Le skip se décide AVANT `preparer` : `withFicheBypass` JETTE quand le secret manque.
    test.skip(raison !== null, raison ?? '')
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // AC1 + AC2
    await verifierRatios(page, 'territoire')
    // AC1, volet CAUSE — voir `hauteurEnTeteEtroit`.
    await verifierEnTeteSansPalier(page, 'territoire')

    // AC7 (moitié négative) · l'asymétrie d'`aria-live` est DÉCIDÉE, dans les deux sens.
    await page.setViewportSize({ width: 390, height: 844 })
    await attendreCartesStables(page)
    const annonces = await page.evaluate(() => {
      const bouton = document.querySelectorAll('[data-tour="accueil.tiroir"]')
      if (bouton.length !== 1) return { nbReperes: bouton.length, nbLive: -1 }
      const rangee = bouton[0].closest('.modern-card')
      return {
        nbReperes: 1,
        nbLive: rangee ? rangee.querySelectorAll('[aria-live]').length : -1,
      }
    })
    expect(
      annonces.nbReperes,
      'le hamburger du shell étroit doit porter `data-tour="accueil.tiroir"` ' +
        'EXACTEMENT une fois — voir le message de comptage des figures pour les deux cas.',
    ).toBe(1)
    expect(
      annonces.nbLive,
      'la rangée KPI du TERRITOIRE ne doit porter AUCUN `aria-live` : ses chiffres sont ' +
        'statiques et globaux (`globalStats`). L’ajouter ferait annoncer par un lecteur ' +
        'd’écran une valeur qui n’a pas changé. C’est la moitié de D5 qu’on oublie — celle ' +
        'de `/especes` est vérifiée dans l’autre test.',
    ).toBe(0)

    // AC-NEG-2 · aucune surcouche ne s'est posée sur l'attribution MapLibre.
    // ⚠️ TÉMOIN, pas correctif : c'est vrai par construction tant que les KPI restent dans
    // le flux AU-DESSUS de la carte (`Map.tsx:253-264`, attribution compacte en
    // `bottom-right`, positionnée DANS le conteneur `[role=region]`). Il rougit si quelqu'un
    // réintroduit la surcouche translucide de 32 px retirée au cadrage du 2026-09-03 : elle
    // se posait sur une obligation de licence, et volait une zone de tap sur une carte qu'on
    // pince.
    const collision = await page.evaluate(() => {
      const attrib = document.querySelector('.maplibregl-ctrl-attrib')
      const bouton = document.querySelector('[data-tour="accueil.tiroir"]')
      const rangee = bouton?.closest('.modern-card')
      // ⛔ Les deux absences sont rendues SÉPARÉMENT : elles n'ont pas la même gravité (voir
      // le bloc d'assertions). Un seul drapeau `mesurable` les confondait.
      if (!attrib || !rangee)
        return { attribVue: !!attrib, rangeeVue: !!rangee, intersecte: false }
      const a = attrib.getBoundingClientRect()
      const r = rangee.getBoundingClientRect()
      const intersecte = a.left < r.right && a.right > r.left && a.top < r.bottom && a.bottom > r.top
      return { attribVue: true, rangeeVue: true, intersecte }
    })
    // ⛔ TÉMOIN, jamais un `if` nu — relevé en revue adverse le 2026-09-07. La rédaction
    // d'origine n'assertait `intersecte` que `if (collision.mesurable)`, sans jamais dire que
    // l'attribution DEVAIT être là : le jour où MapLibre cesse de s'initialiser en CI (clé
    // MapTiler absente, mock changé, montage conditionnel `isWide` cassé), l'AC devenait un
    // no-op VERT — et c'est l'AC qui garde une OBLIGATION DE LICENCE. On distingue donc les
    // deux causes : la rangée KPI est un contrat de cette story et son absence est un échec ;
    // l'attribution dépend du montage de la carte, son absence est un `skip` NOMMÉ, jamais un
    // succès muet.
    expect(
      collision.rangeeVue,
      'AC-NEG-2 · la rangée KPI du territoire est introuvable : le bouton du tiroir a perdu ' +
        'son `data-tour="accueil.tiroir"` ou n’est plus dans une `.modern-card`. ' +
        'Cet AC ne mesure alors plus rien.',
    ).toBe(true)
    // ⛔ Une ANNOTATION, jamais un `test.skip()` : nous sommes au milieu du test, et un skip
    // emporterait AC4bis, AC6 et AC-NEG-1 qui suivent. Le non-mesuré doit être VISIBLE dans
    // le rapport, pas silencieux — et pas au prix des autres AC.
    if (!collision.attribVue) {
      test.info().annotations.push({
        type: 'AC-NEG-2 non mesuré',
        description:
          '`.maplibregl-ctrl-attrib` absente du DOM : la carte ne s’est pas initialisée sur ' +
          'ce harnais (clé MapTiler). L’AC n’est pas compté vert, il est déclaré non mesuré.',
      })
    } else {
      expect(
        collision.intersecte,
        'la boîte de `.maplibregl-ctrl-attrib` intersecte la rangée KPI. L’attribution ' +
          'MapLibre est une OBLIGATION DE LICENCE : rien ne doit se poser dessus. Cause la ' +
          'plus probable : une surcouche KPI translucide au-dessus de la carte — retirée au ' +
          'cadrage du 2026-09-03, et ce témoin est là pour qu’elle ne revienne pas.',
      ).toBe(false)
    }

    // AC4bis · le sous-titre a quitté l'en-tête étroit (et le tiroir depuis backlog-mobile-10).
    // La valeur de référence vient de la branche LARGE : elle est masquée à 390 px mais bien
    // montée (F9), et c'est le même sous-titre de tenant. Aucune constante gravée.
    const sousTitreAttendu = await page.evaluate(() => {
      const branche = Array.from(document.querySelector('main')?.children ?? []).find(c =>
        (c as HTMLElement).className.includes('lg:flex'),
      ) as HTMLElement | undefined
      const h1 = branche?.querySelector('h1')
      const p = h1?.parentElement?.querySelector('p')
      return (p?.textContent ?? '').trim() || null
    })
    for (const largeur of [390, 768] as const) {
      await page.setViewportSize({ width: largeur, height: 844 })
      await attendreCartesStables(page)
      const dansEnTete = await page.evaluate(() => {
        const bouton = document.querySelector('[data-tour="accueil.tiroir"]')
        const enTete = bouton?.closest('.modern-card')?.parentElement
        // Le bandeau = la card qui porte le `<h1>` DANS la branche étroite.
        const banniere = enTete?.querySelector('h1')?.closest('.modern-card')
        return banniere ? (banniere.textContent ?? '').trim() : null
      })
      expect(
        dansEnTete,
        'le bandeau de l’en-tête étroit est introuvable (le `<h1>` a quitté la branche).',
      ).not.toBeNull()
      // ⛔ **L'oracle est le TEXTE du sous-titre, jamais une longueur — refait en revue
      // adverse le 2026-09-07.** La rédaction d'origine assertait `dansEnTete.length < 120`.
      // Mesuré sur la fixture E2E (sans base, donc `DEFAULT_ADMIN_CONFIG`) : l'en-tête pèse
      // **32 caractères**, et **56** une fois le sous-titre réintroduit — soit 64 caractères
      // de marge sous le seuil. L'assertion était donc structurellement incapable de rougir
      // sur la faute qu'elle nommait, et fausse dans l'autre sens aussi : un tenant au nom
      // long (« Observatoire de la biodiversité du Ponthieu-Marquenterre ») l'aurait fait
      // rougir sur un en-tête pourtant conforme. Le fait à garder est BINAIRE.
      // ⚠️ La valeur attendue n'est pas écrite en dur : elle est LUE dans la branche large,
      // montée simultanément (F9), qui rend le même sous-titre. Une constante gravée serait
      // fausse d'un tenant à l'autre — c'est la raison pour laquelle cette spec ne grave
      // aucune hauteur d'en-tête non plus.
      expect(
        sousTitreAttendu,
        'AC4bis · le sous-titre du tenant est introuvable dans la branche LARGE : sans lui, ' +
          'cet AC ne peut rien comparer. Soit `AxeBanner variant="desktop"` a cessé de le ' +
          'rendre, soit le tenant n’en a pas : sans valeur, ni l’absence dans l’en-tête ni ' +
          'l’absence dans le tiroir ne se prouvent.',
      ).toBeTruthy()
      expect(
        dansEnTete!.includes(sousTitreAttendu!),
        `AC4bis · à ${largeur} px, l’en-tête étroit porte ENCORE le sous-titre ` +
          `(« ${sousTitreAttendu} ») : il y coûtait 41,59 px de figure. En petit et moyen ` +
          'gabarit, il n’est rendu nulle part (backlog-mobile-10, D1 ; exception de la liste ' +
          'fermée D6-bis, docs/conventions/variation-par-gabarit.md).',
      ).toBe(false)
    }

    // AC6 · zéro débordement aux quatre largeurs, `collectOverflowers` appelé NU.    // AC6 · zéro débordement aux quatre largeurs, `collectOverflowers` appelé NU.
    await verifierDebordement(page, route.libelle)

    // AC-NEG-1 · le gabarit large n'a pas bougé.
    // ⚠️ **Écart ASSUMÉ avec la rédaction de l'AC**, et il est mesuré : l'AC demandait la
    // hauteur de figure « inchangée par rapport au commit de référence ». Une ÉGALITÉ y
    // serait fausse en CI — l'en-tête large dépend du LOGO du tenant, la CI tourne sans base,
    // et la valeur de référence (613,2 px) a été relevée sur un poste qui en a une. Ce qui
    // est gravé est donc ce qui ne dépend PAS du tenant : la largeur `w-80` de la sidebar, et
    // le fait que la branche étroite reste masquée — c'est-à-dire qu'aucune compaction n'a
    // fui au-dessus de `lg`.
    await page.setViewportSize({ width: LARGE.largeur, height: LARGE.hauteur })
    await attendreCartesStables(page)
    const grand = await mesurerFigure(page, 'territoire')
    expect(
      grand.brancheEtroiteVisible,
      'à 1280 px, la branche étroite (`flex lg:hidden`) doit rester MASQUÉE : c’est le ' +
        'témoin qu’aucune compaction de cette story n’a fui dans le gabarit large, qui a été ' +
        'traité par 28-4.3b et n’est pas du périmètre de celle-ci.',
    ).toBe(false)
    const sidebar = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('[data-testid="accueil-sidebar"]')).filter(
        e => e.getBoundingClientRect().width > 0,
      )
      return { nb: els.length, largeur: els.length ? Math.round(els[0].getBoundingClientRect().width) : null }
    })
    expect(sidebar.nb, 'une seule sidebar d’accueil visible à 1280 px').toBe(1)
    expect(
      sidebar.largeur,
      `la sidebar large doit mesurer ${SIDEBAR_LARGE_PX} px (classe w-80, posée par ` +
        '28-4.3b, qui ' +
        'lui a rendu 32 px). Cette story ne touche que les branches étroites.',
    ).toBe(SIDEBAR_LARGE_PX)

    // AC4bis, SECONDE MOITIÉ — réécrite par backlog-mobile-10 (D1). Elle prouvait que le
    // sous-titre, retiré de l'en-tête étroit, était visible dans le tiroir (derrière le (i)
    // depuis backlog-mobile-2). Le gate visuel a refusé le (i) : le sous-titre quitte le gabarit
    // étroit, exception inscrite à la liste fermée D6-bis (docs/conventions/variation-par-gabarit.md). La preuve devient celle
    // de son ABSENCE dans le tiroir ouvert.
    // ⚠️ **En TOUTE FIN de test, et le tiroir n'est pas refermé : c'est délibéré.** Ce tiroir
    // est un `fixed inset-0` qui recouvre le hamburger. Depuis backlog-bandeau-7, sa sortie est le
    // X nommé « Fermer le menu » de l'en-tête du dialogue (le ✕ anonyme de `Sidebar` n'existe plus).
    await page.setViewportSize({ width: 390, height: 844 })
    await attendreCartesStables(page)
    await page.locator('[data-tour="accueil.tiroir"]:visible').first().click()
    const tiroir = page.locator('#mobile-menu-panel')
    await expect(tiroir).toBeVisible()
    await expect(tiroir.getByRole('button', { name: 'À propos des données' })).toHaveCount(0)
    await expect(
      tiroir.getByText(sousTitreAttendu!, { exact: false }),
      `AC4bis · le sous-titre (« ${sousTitreAttendu} ») est revenu dans le tiroir ` +
        '`mobile-menu-panel`. backlog-mobile-10 (D1) l’en a retiré pour rendre sa place à la liste.',
    ).toHaveCount(0)
  })

  test('accueil ESPECES : ratio, stabilite a la selection, A propos hors flux, contrat modal', async ({
    page,
  }) => {
    const route = ROUTES_VISITEUR.find(r => r.id === 'accueil-espece')!
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // AC1 + AC2
    await verifierRatios(page, 'espece')
    // AC1, volet CAUSE — voir `hauteurEnTeteEtroit`.
    await verifierEnTeteSansPalier(page, 'espece')

    await page.setViewportSize({ width: 390, height: 844 })
    await attendreCartesStables(page)

    // AC7 · l'annonce EXISTE côté espèce : ces chiffres changent à chaque tap dans l'arbre,
    // et c'est le seul retour du geste pour un lecteur d'écran.
    const annonce = await page.evaluate(() => {
      const boutons = document.querySelectorAll('[data-tour="especes.tiroir"]')
      if (boutons.length !== 1) return { nbReperes: boutons.length, texteVivant: null as string | null }
      const rangee = boutons[0].closest('.modern-card')
      const vivant = rangee?.querySelector('[aria-live="polite"]')
      return { nbReperes: 1, texteVivant: vivant ? (vivant.textContent ?? '').trim() : null }
    })
    expect(annonce.nbReperes, 'le hamburger `especes.tiroir` doit être unique').toBe(1)
    expect(
      annonce.texteVivant,
      'la rangée KPI de `/especes` doit porter un `aria-live="polite"` SUR SES VALEURS : ' +
        'elles changent à chaque tap dans l’arbre (périmètre taxonomique courant), et ' +
        'l’annonce est la seule restitution du geste pour un lecteur d’écran (D5).',
    ).not.toBeNull()
    expect(annonce.texteVivant!.length).toBeGreaterThan(0)

    // AC4 · le « À propos » est HORS DU FLUX en étroit, et son bouton est là dès l'ouverture.
    const etroit = await page.evaluate(() => {
      const slots = Array.from(document.querySelectorAll('[data-testid="panneau-apropos-slot"]'))
      return {
        slotsVisibles: slots.filter(s => s.getBoundingClientRect().height > 0).length,
        slotsEnDom: slots.length,
        boutons: Array.from(
          document.querySelectorAll('[aria-controls="especes-apropos-sheet"]'),
        ).filter(b => b.getBoundingClientRect().height > 0).length,
      }
    })
    expect(
      etroit.slotsVisibles,
      'AC4 · aucun slot « À propos » ne doit être VISIBLE dans le flux étroit : il y occupait ' +
        '205 px mesurés à 390 × 844, la plus grosse des cinq reprises du budget (item ' +
        '`28-1.2-B`). ⚠️ L’AC porte sur la VISIBILITÉ, pas sur la présence en DOM : les deux ' +
        `gabarits sont montés simultanément (F9 — ${etroit.slotsEnDom} slot(s) en DOM).`,
    ).toBe(0)
    expect(
      etroit.boutons,
      'AC4 · le bouton « i » doit être présent et visible DÈS LE CHARGEMENT, sans sélection ' +
        'préalable. ⛔ Un bouton qui n’apparaîtrait qu’après un tap rejouerait en 36 px le ' +
        'bug mesuré par `BreadcrumbTaxonomique.tsx:28-38` : 4 px de chrome apparu re-fitent ' +
        '`usePanZoom` et font passer le zoom du visiteur de scale(8) à scale(1).',
    ).toBe(1)

    // AC3 · la hauteur de la figure ne bouge pas quand le visiteur sélectionne.
    // ⚠️ La DIFFÉRENCE est arrondie, jamais deux arrondis comparés : deux `Math.round`
    // indépendants comparés par `toBe` sont intermittents (mesuré par 28-4.3b).
    const avant = await mesurerFigure(page, 'espece')
    const aTape = await page.evaluate(() => {
      const main = document.querySelector('main')
      const branche = main
        ? (Array.from(main.children).find(c => (c as HTMLElement).className.includes('lg:hidden')) as
            | HTMLElement
            | undefined)
        : undefined
      if (!branche) return false
      // ⚠️ Le PREMIER `treeitem` de la branche, sans contrainte de niveau. La première
      // rédaction exigeait `aria-level="2"` : mesuré, le catalogue du harnais E2E
      // (`CATALOGUE_FIXTURE`) n'en produit AUCUN — l'arbre s'ouvre replié, ses deux seuls
      // items visibles sont des règnes de niveau 1. L'AC rougissait donc sur sa propre
      // fixture, pas sur le produit. Un règne suffit : il pose `activeNode`, peuple le fil
      // d'Ariane et fait changer les DEUX chiffres de la rangée — c'est-à-dire les trois
      // blocs dont cet AC surveille la hauteur.
      const cible = Array.from(branche.querySelectorAll('[role="treeitem"]'))[0] as
        | HTMLElement
        | undefined
      if (!cible) return false
      cible.click()
      return true
    })
    expect(
      aTape,
      'aucun `treeitem` dans la branche étroite : le backbone a11y de l’arbre ' +
        '(`role="tree"`, monté INCONDITIONNELLEMENT par le host) a changé de forme, et cet ' +
        'AC ne mesure alors plus la sélection.',
    ).toBe(true)
    await attendreCartesStables(page)
    const apres = await mesurerFigure(page, 'espece')
    // ⛔ TÉMOIN DE COMPTAGE, avant toute soustraction — relevé en revue adverse le 2026-09-07.
    // `mesurerFigure` rend `hauteur: null` dès que `figures.length !== 1`, et en JavaScript
    // `null - null === 0` : le `!` de TypeScript ne lève rien à l'exécution. Sans ces deux
    // assertions, une figure DISPARUE des deux côtés du tap rendait l'AC **vert**, sur la
    // page où l'arbre n'est plus rendu du tout. C'est le patron que l'en-tête de ce fichier
    // impose partout ailleurs (`verifierRatios`, AC4, AC7) et que ce seul call-site avait
    // perdu : « aucun débordement » ressemble à un succès, « aucune figure » aussi.
    for (const [quand, m] of [
      ['avant', avant],
      ['apres', apres],
    ] as const) {
      expect(
        m.nbFigures,
        `AC3 · exactement UNE figure visible attendue ${quand} le tap, ${m.nbFigures} trouvée(s). ` +
          'Les deux gabarits sont montés simultanément (F9) : 0 signifie que la branche ' +
          'étroite ne rend plus l’arbre, 2 que le filtre de visibilité ne discrimine plus. ' +
          'Dans les deux cas la mesure qui suit ne veut rien dire.',
      ).toBe(1)
    }
    expect(
      Math.round((apres.hauteur! - avant.hauteur!) * 100) / 100,
      'AC3 · la hauteur de la figure a CHANGÉ à la sélection ' +
        `(${avant.hauteur} → ${apres.hauteur} px). C’est le bug le plus coûteux de cette ` +
        'page, et il est mesuré : `usePanZoom` re-fitte dès que `viewport.h` bouge, donc le ' +
        'zoom en cours du visiteur retombe à 1. Coupables possibles : la rangée KPI dont la ' +
        'hauteur suit ses valeurs (`—` → `12 345`), la barre de sélection dont la hauteur ' +
        'suit son contenu, ou le bouton « i » apparu après le tap.',
    ).toBe(0)

    // AC5 · le contrat modal de la feuille est complet.
    await page.locator('[aria-controls="especes-apropos-sheet"]').click()
    const feuille = page.locator('#especes-apropos-sheet')
    await expect(feuille).toBeVisible()
    await expect(feuille).toHaveAttribute('role', 'dialog')
    await expect(feuille).toHaveAttribute('aria-modal', 'true')
    await expect(
      feuille.locator('section[aria-label="À propos du taxon"]'),
      'la feuille doit contenir `PanneauDescription` TEL QUEL — son invariant E2E est sa ' +
        'racine `<section aria-label="À propos du taxon">` (`PanneauDescription.tsx:165-167`).',
    ).toBeVisible()
    // ⛔ **La réserve `safe-area` N'EST PAS mesurable ici, et la prétendre mesurée était la
    // pire des deux options — corrigé en revue adverse le 2026-09-07.** La rédaction d'origine
    // faisait `expect(getComputedStyle(carte).marginBottom).not.toBeNull()` : cette propriété
    // rend TOUJOURS une chaîne (`"0px"` compris), donc l'assertion ne pouvait rougir que si le
    // `data-testid` disparaissait. Elle testait la présence d'un testid sous un message qui
    // annonçait autre chose. ⚠️ Et l'oracle correct n'existe pas sur ce harnais : Chromium
    // headless évalue `env(safe-area-inset-bottom)` à **0px**, si bien que
    // `mb-[calc(0.5rem_+_env(...))]` et le `m-2` voisin calculent la MÊME valeur — aucune
    // mesure de pixels ne peut les distinguer. ⇒ On vérifie ici ce qui est mesurable (la
    // feuille tient dans le viewport), et la réserve elle-même est gardée là où c'est
    // possible : STATIQUEMENT, par `zonesSures.28-1-6.test.ts`, dont l'inventaire `ANCRAGES`
    // porte désormais cette feuille.
    // ⚠️ Story backlog-mobile-7 (revirement M6) : la feuille n'est plus « ancrée en bas »,
    // elle est PLEIN ÉCRAN et opaque. L'assertion `bas <= viewport` reste vraie et reste
    // utile ; le rectangle, l'opacité, la cible de « Fermer » et le défilement sont mesurés
    // par `a-propos-plein-ecran-backlog-mobile-7.spec.ts`.
    const geoFeuille = await feuille.evaluate(el => {
      const carte = el.querySelector('[data-testid="panneau-apropos-feuille"]') as HTMLElement | null
      if (!carte) return null
      const r = carte.getBoundingClientRect()
      return { bas: Math.round(r.bottom * 100) / 100, viewport: window.innerHeight }
    })
    expect(
      geoFeuille,
      'la carte de la feuille (`panneau-apropos-feuille`) est introuvable : la feuille a ' +
        'changé de structure et les mesures qui suivent ne veulent plus rien dire.',
    ).not.toBeNull()
    expect(
      geoFeuille!.bas <= geoFeuille!.viewport,
      `la feuille dépasse le bas du viewport (bas ${geoFeuille!.bas} px pour ` +
        `${geoFeuille!.viewport} px de haut) : sa réserve basse ne la protège plus, elle la ` +
        'pousse dehors.',
    ).toBe(true)

    await page.keyboard.press('Escape')
    await expect(
      feuille,
      'AC5 · Escape doit fermer la feuille. Patron imposé : le drawer `especes-mobile-drawer` ' +
        '(`FocusLock returnFocus` + `role=dialog` + `aria-modal` + effet Escape). ⛔ Pas ' +
        'celui de `HomePageClient.tsx:334`, qui n’a NI FocusLock, NI Escape, NI `role`, NI ' +
        '`aria-modal` (mesuré par 28-3.3).',
    ).toBeHidden()
    const focusRendu = await page.evaluate(
      () => document.activeElement?.getAttribute('aria-controls') === 'especes-apropos-sheet',
    )
    expect(
      focusRendu,
      'AC5 · après fermeture, le focus doit revenir au bouton « i » (`FocusLock returnFocus`). ' +
        'Sans lui, un utilisateur au clavier repart au début du document.',
    ).toBe(true)

    // AC6 · zéro débordement aux quatre largeurs.
    await verifierDebordement(page, route.libelle)

    // AC-NEG-1 · à 1280 px, le slot « À propos » est DANS le flux et aucun bouton « i » n'est
    // rendu : c'est la moitié de l'AC4 qui prouve que la story n'a rien retiré au large.
    await page.setViewportSize({ width: LARGE.largeur, height: LARGE.hauteur })
    await attendreCartesStables(page)
    const grand = await page.evaluate(() => {
      const slots = Array.from(document.querySelectorAll('[data-testid="panneau-apropos-slot"]'))
      return {
        slotsVisibles: slots.filter(s => s.getBoundingClientRect().height > 0).length,
        boutons: Array.from(
          document.querySelectorAll('[aria-controls="especes-apropos-sheet"]'),
        ).filter(b => b.getBoundingClientRect().height > 0).length,
      }
    })
    expect(
      grand.slotsVisibles,
      'à 1280 px le « À propos » doit être VISIBLE dans le flux : le gabarit large a la ' +
        'place, et la story n’y touche pas. S’il a disparu, la compaction a fui au-dessus de `lg`.',
    ).toBe(1)
    expect(
      grand.boutons,
      'à 1280 px aucun bouton « i » ne doit être rendu : le contenu est déjà là. Deux ' +
        'affordances pour un même contenu sur le même écran est un défaut d’a11y, pas une ' +
        'commodité.',
    ).toBe(0)
  })
})
