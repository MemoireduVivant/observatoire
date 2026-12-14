// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Deux cadres sur les deux accueils — story `backlog-mobile-1-accueils-deux-cadres`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * La décision M1 du porteur (2026-09-30), « un cadre pour le titre et les commandes, un cadre
 * pour la carte ou l'arbre du vivant, et rien d'autre », rendue mesurable :
 *   - AC1 : exactement DEUX `.modern-card` visibles hors tiroir et hors feuille, à 360, 390, 412
 *     et 768 ;
 *   - AC6 : le titre tient en deux lignes au plus, coupé ENTRE deux mots, jamais « Hauts-de-… » ;
 *     le nom accessible du `<h1>` est le titre entier ;
 *   - AC8 : compteurs retirés de l'écran en petit, visibles en moyen, annonce `aria-live`
 *     conservée côté espèce ;
 *   - AC9 + AC5 : le fil replié « ‹ parent » remonte d'un rang par tap jusqu'à la racine, sans
 *     que la hauteur du héros bouge ;
 *   - AC10 : la bascule est en ligne dans la branche étroite, empilée en large.
 * Le plafond d'en-tête (AC2), les ratios (AC3) et le zéro débordement (AC12) sont mesurés par
 * `budget-hauteur-accueils-28-4-3a.spec.ts` et les deux specs de débordement : pas de doublon
 * ici, le budget CI du projet `mobile` est un plafond dur de 90 s.
 *
 * ── Un `goto` par accueil, jamais plus (même raison) ────────────────────────
 *
 * ── Ce que cette spec ne prouve PAS ─────────────────────────────────────────
 * AC6 avec le titre FACTICE long : le titre vient de la configuration du tenant, rendue côté
 * serveur, et le paramètre `?preview=` qui permettrait de l'injecter n'est actif que sous le
 * bac à sable admin (`SANDBOX_ADMIN_ENABLED`), absent de ce harnais. Réécrire le `<h1>` depuis
 * le test ne rejouerait pas la coupure (elle est calculée par React) : l'assertion serait vraie
 * de rien. La propriété est donc vérifiée ici sur le titre SERVI (défaut sans base), et la
 * coupure au mot d'un titre long est prouvée par `src/lib/__tests__/titreAuMot.test.ts` et par
 * la mesure navigateur consignée au journal de la story.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { DECLENCHEUR, SOURCE_HAUTEUR_VISIBLE, type Accueil } from './_fixtures/enTeteEtroit'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { switchWorldLink } from '../helpers/switch-world'

test.describe.configure({ timeout: 150_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

const LARGEURS_ETROITES = [360, 390, 412, 768] as const

/** Attend la fin de la transition de `.modern-card` (patron de 28-4.3a : un ÉTAT, pas une durée). */
async function attendreCartesStables(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (window as unknown as Record<string, unknown>).__geoBm1
  })
  await page.waitForFunction(
    () => {
      const cartes = Array.from(document.querySelectorAll('.modern-card'))
      if (cartes.length === 0) return false
      const e = cartes
        .map(n => {
          const r = n.getBoundingClientRect()
          return `${getComputedStyle(n as HTMLElement).paddingTop}|${Math.round(r.height * 100)}|${Math.round(r.width * 100)}`
        })
        .join(',')
      const w = window as unknown as Record<string, unknown>
      const suite = [...(((w.__geoBm1 as string[] | undefined) ?? [])), e].slice(-3)
      w.__geoBm1 = suite
      return suite.length === 3 && suite[0] === suite[1] && suite[1] === suite[2]
    },
    undefined,
    { timeout: 20_000, polling: 100 },
  )
}

/**
 * AC1 — les `.modern-card` RÉELLEMENT visibles de la branche étroite, hors tiroir et hors
 * feuille. ⚠️ Deux pièges, tous deux mesurés en écrivant cette spec :
 *   1. les deux gabarits sont montés simultanément (F9 de 28-4.3a) : filtre de visibilité ;
 *   2. un rectangle non nul ne veut PAS dire « visible » : le bouton « Tri » de la table
 *      accessible porte `.modern-card` et vit sous un ancêtre `sr-only` (1 × 1 px, clippé),
 *      où il garde son propre rectangle de 26 px. D'où la hauteur visible, intersectée avec
 *      les ancêtres clippants, et non le rectangle brut.
 */
async function cartesVisibles(page: Page): Promise<{ nb: number; hauteurs: number[] }> {
  return page.evaluate(src => {
    const hauteurVisible = eval(src as string) as (el: Element) => number
    const main = document.querySelector('main')
    const branche = main
      ? (Array.from(main.children).find(c => (c as HTMLElement).className.includes('lg:hidden')) as
          | HTMLElement
          | undefined)
      : undefined
    if (!branche) return { nb: -1, hauteurs: [] }
    const cartes = Array.from(branche.querySelectorAll('.modern-card'))
      .filter(c => !c.closest('[role="dialog"], #mobile-menu-panel'))
      .map(c => hauteurVisible(c))
      .filter(h => h > 1)
    return { nb: cartes.length, hauteurs: cartes }
  }, SOURCE_HAUTEUR_VISIBLE)
}

async function verifierDeuxCadres(page: Page, accueil: Accueil) {
  for (const largeur of LARGEURS_ETROITES) {
    await page.setViewportSize({ width: largeur, height: 844 })
    await attendreCartesStables(page)
    const { nb, hauteurs } = await cartesVisibles(page)
    expect(
      nb,
      `AC1 · à ${largeur} px, /${accueil === 'territoire' ? 'territoires' : 'especes'} doit rendre ` +
        `exactement DEUX cadres visibles : l'en-tête et le héros (lu : ${nb}, hauteurs ` +
        `[${hauteurs.join(', ')}]). Un troisième est un cadre revenu sous l'en-tête — rangée ` +
        'KPI, barre de sélection, ligne de provenance — ou un calque posé sur le héros. ' +
        '−1 : la branche étroite est introuvable.',
    ).toBe(2)
  }
}

/** Le `<h1>` de la branche étroite : nom accessible, texte peint, nombre de lignes peintes. */
async function lireTitre(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')
    const branche = main
      ? (Array.from(main.children).find(c => (c as HTMLElement).className.includes('lg:hidden')) as
          | HTMLElement
          | undefined)
      : undefined
    const h1 = branche?.querySelector('h1')
    const peint = h1?.querySelector('[aria-hidden="true"] > span') as HTMLElement | null
    if (!h1 || !peint) return null
    const lh = parseFloat(getComputedStyle(peint).lineHeight)
    return {
      entier: (h1.querySelector('.sr-only')?.textContent ?? '').trim(),
      peint: (peint.textContent ?? '').trim(),
      lignes: Math.round(peint.getBoundingClientRect().height / lh),
    }
  })
}

/** AC6 — deux lignes au plus, et un texte peint qui est le titre entier ou un préfixe DE MOTS. */
async function verifierTitre(page: Page) {
  for (const largeur of [360, 390] as const) {
    await page.setViewportSize({ width: largeur, height: 844 })
    await attendreCartesStables(page)
    const t = await lireTitre(page)
    expect(t, 'AC6 · le `<h1>` de l’en-tête étroit (ou son texte peint) est introuvable').not.toBeNull()
    expect(t!.entier.length, 'AC6 · le titre entier doit être porté par le `<h1>` (sr-only)').toBeGreaterThan(0)
    await expect(
      page.getByRole('heading', { level: 1, name: t!.entier, exact: true }),
      'AC6 · le nom accessible du `<h1>` visible doit être le titre ENTIER du tenant (D1 d’AxeBanner)',
    ).toBeVisible()
    expect(t!.lignes, `AC6 · à ${largeur} px le titre peint tient en DEUX lignes au plus`).toBeLessThanOrEqual(2)
    // Le texte peint rend les traits d'union insécables (U+2011) : on les ramène au trait
    // d'union pour comparer au titre du tenant.
    const peint = t!.peint.replace(/‑/g, '-')
    if (peint === t!.entier.replace(/\s+/g, ' ')) continue
    expect(peint.endsWith('…'), `AC6 · titre coupé sans ellipse : « ${peint} »`).toBe(true)
    const prefixe = peint.slice(0, -1)
    expect(
      t!.entier.startsWith(prefixe + ' '),
      `AC6 · à ${largeur} px le titre est coupé AU MILIEU d’un mot : « ${peint} » n’est pas un ` +
        `préfixe de mots entiers de « ${t!.entier} ». Un mot composé (« Hauts-de-France ») ` +
        'compte pour UN mot : il part en entier ou pas du tout.',
    ).toBe(true)
  }
}

/** AC8 — hauteur visible des valeurs KPI de l'en-tête étroit. */
async function hauteursKpi(page: Page, accueil: Accueil) {
  return page.evaluate(
    ([selecteur, src]) => {
      const hauteurVisible = eval(src as string) as (el: Element) => number
      const bouton = document.querySelectorAll(selecteur as string)
      if (bouton.length !== 1) return null
      const card = bouton[0].closest('.modern-card')
      return Array.from(card?.querySelectorAll('[data-kpi-valeur]') ?? []).map(v => hauteurVisible(v))
    },
    [DECLENCHEUR[accueil], SOURCE_HAUTEUR_VISIBLE] as const,
  )
}

async function verifierCompteurs(page: Page, accueil: Accueil) {
  await page.setViewportSize({ width: 390, height: 844 })
  await attendreCartesStables(page)
  const petit = await hauteursKpi(page, accueil)
  expect(petit, 'AC8 · le déclencheur du tiroir doit être unique').not.toBeNull()
  expect(petit!.length, 'AC8 · les deux valeurs restent dans le DOM (technologies d’assistance, F4)').toBe(2)
  for (const h of petit!) {
    expect(h, 'AC8 · à 390 px les compteurs sont retirés de l’ÉCRAN (`sr-only`, D4)').toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 768, height: 844 })
  await attendreCartesStables(page)
  const moyen = await hauteursKpi(page, accueil)
  expect(moyen!.length).toBe(2)
  for (const h of moyen!) {
    expect(h, 'AC8 · à 768 px les compteurs sont VISIBLES dans l’en-tête').toBeGreaterThan(10)
  }
}

/** AC10 — les deux pastilles de la bascule : côte à côte en étroit, empilées en large. */
async function pastilles(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Changer de monde' })
  await expect(nav, 'une seule bascule visible').toHaveCount(1)
  const rects = await nav.locator('[data-axe]').evaluateAll(els =>
    els.map(e => {
      const r = e.getBoundingClientRect()
      return { texte: (e.textContent ?? '').trim(), top: Math.round(r.top), gauche: Math.round(r.left), l: r.width }
    }),
  )
  return rects
}

async function verifierBascule(page: Page) {
  await page.setViewportSize({ width: 360, height: 780 })
  await attendreCartesStables(page)
  const etroit = await pastilles(page)
  expect(etroit.map(p => p.texte), 'AC10 · libellés « Territoire » et « Espèce » visibles à 360').toEqual([
    'Territoire',
    'Espèce',
  ])
  expect(
    Math.abs(etroit[0].top - etroit[1].top),
    'AC10 · dans la branche étroite, les deux pastilles sont CÔTE À CÔTE (même ligne) — M1, ' +
      'revirement daté de 25-7 / D1 pour l’étroit seulement',
  ).toBeLessThanOrEqual(1)
  expect(etroit[1].gauche).toBeGreaterThan(etroit[0].gauche)
  await expect(switchWorldLink(page), 'AC10 · un seul lien de bascule').toHaveCount(1)

  await page.setViewportSize({ width: 1280, height: 844 })
  await attendreCartesStables(page)
  const large = await pastilles(page)
  expect(
    large[1].top - large[0].top,
    'AC10 · en LARGE, le rail reste EMPILÉ (25-7 / D1 : « on n’a pas la place »)',
  ).toBeGreaterThan(20)
}

test.describe('backlog-mobile-1 · deux cadres sur les deux accueils', () => {
  test('accueil TERRITOIRES : deux cadres, titre au mot, compteurs hors ecran, bascule en ligne', async ({
    page,
  }) => {
    const route = ROUTES_VISITEUR.find(r => r.id === 'accueil-territoire')!
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    await verifierDeuxCadres(page, 'territoire')
    await verifierTitre(page)
    await verifierCompteurs(page, 'territoire')
    await verifierBascule(page)
  })

  test('accueil ESPECES : deux cadres, fil replie jusqu a la racine, heros stable', async ({ page }) => {
    const route = ROUTES_VISITEUR.find(r => r.id === 'accueil-espece')!
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    await verifierDeuxCadres(page, 'espece')
    await verifierTitre(page)
    await verifierCompteurs(page, 'espece')

    // ── AC9 + AC5 · le fil replié, à 390 ────────────────────────────────────────
    await page.setViewportSize({ width: 390, height: 844 })
    await attendreCartesStables(page)
    const fil = page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
    const hauteurHeros = () =>
      page.evaluate(src => {
        const hv = eval(src as string) as (el: Element) => number
        const figs = Array.from(document.querySelectorAll('[data-panzoom-viewport]')).filter(
          e => e.getBoundingClientRect().height > 0,
        )
        return figs.length === 1 ? hv(figs[0]) : null
      }, SOURCE_HAUTEUR_VISIBLE)

    // Sélection du « Renard roux » (`CATALOGUE_FIXTURE`) dans le tiroir, puis fermeture.
    await page.locator(`${DECLENCHEUR.espece}:visible`).click()
    const tiroir = page.locator('#especes-mobile-drawer')
    await expect(tiroir).toBeVisible()
    await tiroir.getByRole('button', { name: /^Sélectionner Renard roux/ }).first().click()
    await tiroir.getByRole('button', { name: 'Fermer le menu' }).click()
    await expect(tiroir).toHaveCount(0)
    await attendreCartesStables(page)

    const reference = await hauteurHeros()
    expect(reference, 'AC5 · une seule figure pan/zoom visible attendue').not.toBeNull()

    // Un cran par tap : famille, ordre, classe, embranchement, règne, Vivant.
    const CRANS = [
      /^Remonter à Famille /,
      /^Remonter à Ordre /,
      /^Remonter à Classe /,
      /^Remonter à Embranchement /,
      /^Remonter à Règne /,
      /^Remonter à Vivant$/,
    ]
    for (const cran of CRANS) {
      await expect(fil, 'AC9 · un seul fil d’Ariane visible à chaque étape (G9 de 28-3.8)').toHaveCount(1)
      const bouton = fil.getByRole('button', { name: cran })
      await expect(bouton, `AC9 · bouton attendu : ${cran}`).toBeVisible()
      await bouton.click()
      await attendreCartesStables(page)
      const h = await hauteurHeros()
      expect(
        Math.round(((h ?? Number.NaN) - reference!) * 100) / 100,
        `AC5 · la hauteur du héros a changé après « ${cran} » (${reference} → ${h} px) : ` +
          '`usePanZoom` re-fitte et le zoom du visiteur retombe à ×1 (26-11sexies).',
      ).toBe(0)
    }
    await expect(fil.getByText('Sélectionnez un taxon'), 'AC9 · à la racine, le placeholder').toBeVisible()
    await expect(fil.getByRole('button'), 'AC9 · plus aucun bouton de remontée à la racine').toHaveCount(0)

    // À 768 : le fil COMPLET, après une sélection (premier nœud de l'arbre).
    await page.setViewportSize({ width: 768, height: 844 })
    await attendreCartesStables(page)
    await page.evaluate(() => {
      const main = document.querySelector('main')
      const branche = main
        ? (Array.from(main.children).find(c => (c as HTMLElement).className.includes('lg:hidden')) as
            | HTMLElement
            | undefined)
        : undefined
      ;(branche?.querySelector('[role="treeitem"]') as HTMLElement | null)?.click()
    })
    await attendreCartesStables(page)
    await expect(fil.locator('ol'), 'AC9 · à 768 px le fil complet est rendu').toBeVisible()
    await expect(fil.getByRole('button', { name: /^Remonter à/ }), 'AC9 · pas de bouton replié en moyen').toHaveCount(0)
  })
})
