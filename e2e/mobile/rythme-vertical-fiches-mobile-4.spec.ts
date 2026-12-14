// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Un seul rythme vertical sur les trois fiches — story `backlog-mobile-4-rythme-vertical-fiches`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 *   - AC2 : dans chaque `[data-pile-cadres]` en colonne, les écarts entre cadres VISIBLES
 *     consécutifs valent tous `--spacing-espace-cadre`, lu dans la page (jamais recopié), à 360
 *     et 390, puis à 1280 sur les piles restées en colonne ;
 *   - AC8 : `collectOverflowers(page)` nu rend 0 coupable à 360, 390 et 412 ;
 *   - AC6 / AC7 (T8) : le Sommaire est absent du premier écran, paraît quand le cadre de tête
 *     sort de l'écran, disparaît quand il y revient ; tout en bas, la dernière ligne de la page
 *     reste au-dessus du déclencheur.
 *
 * ── Un `goto` par fiche, jamais plus ────────────────────────────────────────
 * Le projet `mobile` a un budget CI dur de 90 s. Chaque fiche est chargée UNE fois ; les
 * largeurs sont des `setViewportSize` sur la même page.
 *
 * ── Ce qu'on mesure : le CADRE VISIBLE, pas l'enveloppe ─────────────────────
 * `.container-hover-safe` (`padding: 16px; margin: -16px`) fait mentir les boîtes : deux cartes
 * de grille séparées de 24 px à l'écran ont des enveloppes qui se CHEVAUCHENT de 8 px (mesuré en
 * T0). La mesure descend donc dans les enveloppes à enfant unique jusqu'au `.modern-card`, et
 * retire le padding d'une `.container-hover-safe` si c'est là qu'elle s'arrête.
 *
 * ── Ce que cette spec ne prouve PAS ─────────────────────────────────────────
 * Le mode KPI épinglé (`kpi_placement.territoire = 'entete'`, capture 9) : sans base,
 * `kpi_placement` est vide, donc toujours `'flux'`. Il est couvert par le calcul de la story,
 * par les tests unitaires de `TerritoirePageClient` et par le gate visuel AC10.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 150_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

/** Tolérance d'AC2 : les arrondis sous-pixel, rien de plus. */
const TOLERANCE_PX = 0.5

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[mobile-4] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

interface EcartMesure {
  pile: string
  avant: string
  apres: string
  ecart: number
}

interface MesurePiles {
  attendu: number
  piles: number
  ecarts: EcartMesure[]
}

/**
 * Mesure, dans la page, les écarts de toutes les piles en colonne. Fonction sérialisable :
 * aucune fermeture, tout ce qu'elle lit vient du DOM.
 */
function mesurerPilesDansLaPage(): MesurePiles {
  const sonde = document.createElement('div')
  sonde.style.cssText = 'position:absolute;visibility:hidden;height:var(--spacing-espace-cadre)'
  document.body.appendChild(sonde)
  const attendu = sonde.getBoundingClientRect().height
  sonde.remove()

  const decrire = (el: Element): string => {
    const h = el as HTMLElement
    const id = h.dataset.testid ?? h.dataset.section ?? h.dataset.statKey ?? h.id
    const classes = (h.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 3).join('.')
    return `${el.tagName.toLowerCase()}${id ? `#${id}` : ''}${classes ? `.${classes}` : ''}`
  }

  /**
   * Le cadre visible d'un enfant de pile : descente dans les enveloppes à enfant unique.
   * ⚠️ Jamais dans un enfant en `display: contents` (story `backlog-mobile-9`, D9) : à 1024 et
   * plus, le groupe `.modern-card` de la tête n'a plus de boîte, ses segments sont des cadres
   * frères sur une rangée. Sa boîte vaut zéro ; c'est l'enveloppe qui borne la rangée.
   */
  const cadreVisible = (el: Element): { top: number; bottom: number } => {
    let cible = el
    while (
      !cible.classList.contains('modern-card') &&
      cible.children.length === 1 &&
      getComputedStyle(cible.children[0]).display !== 'contents'
    ) {
      cible = cible.children[0]
    }
    const r = cible.getBoundingClientRect()
    if (cible.classList.contains('container-hover-safe')) {
      const s = getComputedStyle(cible)
      return { top: r.top + parseFloat(s.paddingTop), bottom: r.bottom - parseFloat(s.paddingBottom) }
    }
    return { top: r.top, bottom: r.bottom }
  }

  const ecarts: EcartMesure[] = []
  let piles = 0
  for (const pile of Array.from(document.querySelectorAll('[data-pile-cadres]'))) {
    const s = getComputedStyle(pile)
    const enColonne =
      (s.display === 'flex' && s.flexDirection === 'column') ||
      (s.display === 'grid' && s.gridTemplateColumns.trim().split(/\s+/).length === 1)
    if (!enColonne) continue
    piles++
    const enfants = Array.from(pile.children).filter((c) => {
      const cs = getComputedStyle(c)
      return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed'
    })
    let precedent: { el: Element; bottom: number } | null = null
    for (const enfant of enfants) {
      if (enfant.getBoundingClientRect().height === 0) continue
      const cadre = cadreVisible(enfant)
      if (precedent) {
        ecarts.push({
          pile: decrire(pile),
          avant: decrire(precedent.el),
          apres: decrire(enfant),
          ecart: Math.round((cadre.top - precedent.bottom) * 100) / 100,
        })
      }
      precedent = { el: enfant, bottom: cadre.bottom }
    }
  }
  return { attendu, piles, ecarts }
}

/** Attend la fin des animations finies et une géométrie immobile (transition `all 0.4s`). */
async function attendreGeometrieStable(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .filter((a) => {
          const t = a.effect?.getComputedTiming()
          return t && Number.isFinite(t.endTime as number)
        })
        .every((a) => a.playState !== 'running'),
    undefined,
    { timeout: 15_000 },
  )
  const lire = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll('[data-pile-cadres] > *'))
        .map((e) => {
          const r = e.getBoundingClientRect()
          return `${Math.round(r.top)}:${Math.round(r.height)}`
        })
        .join('|'),
    )
  let precedent = await lire()
  let identiques = 1
  for (let i = 0; i < 40 && identiques < 3; i++) {
    await page.waitForTimeout(150)
    const courant = await lire()
    identiques = courant === precedent ? identiques + 1 : 1
    precedent = courant
  }
}

async function verifierRythme(page: Page, contexte: string): Promise<void> {
  // backlog-bandeau-3 : sous 1024 px, la barre du menu de la page est `sticky` ; collée (page
  // défilée), elle quitte sa place dans le flux et l'écart mesuré n'est plus celui de la pile. Le
  // rythme se mesure donc page en haut, là où chaque cadre est à sa place.
  await defilerA(page, 'haut')
  await attendreGeometrieStable(page)
  const { attendu, piles, ecarts } = await page.evaluate(mesurerPilesDansLaPage)
  expect(piles, `${contexte} : aucune pile [data-pile-cadres] en colonne`).toBeGreaterThan(0)
  expect(attendu, `${contexte} : --spacing-espace-cadre illisible`).toBeGreaterThan(0)
  const fautifs = ecarts.filter((e) => Math.abs(e.ecart - attendu) > TOLERANCE_PX)
  expect(
    fautifs,
    `${contexte} : écart attendu ${attendu} px partout\n` +
      fautifs.map((f) => `  • ${f.pile} : ${f.avant} → ${f.apres} = ${f.ecart} px`).join('\n'),
  ).toEqual([])
  expect(ecarts.length, `${contexte} : aucune paire de cadres mesurée`).toBeGreaterThan(0)
}

async function verifierDebordement(page: Page, contexte: string): Promise<void> {
  await attendreGeometrieStable(page)
  const coupables = await collectOverflowers(page)
  expect(coupables, formaterCoupables(coupables, contexte)).toEqual([])
}

/** Défile jusqu'à `y` et attend la fin du défilement (patron de 28-3.2 : un état, pas une durée). */
async function defilerA(page: Page, cible: 'haut' | 'apres-tete' | 'bas'): Promise<void> {
  await page.evaluate((c) => {
    const tete = document.querySelector('[data-tete-fiche]')
    const y =
      c === 'haut'
        ? 0
        : c === 'bas'
          ? document.documentElement.scrollHeight
          : (tete ? tete.getBoundingClientRect().bottom + window.scrollY : 0) + 40
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior })
  }, cible)
  await page.waitForFunction(
    () =>
      new Promise<boolean>((r) => {
        const y = window.scrollY
        requestAnimationFrame(() => requestAnimationFrame(() => r(window.scrollY === y)))
      }),
  )
}

/**
 * Story `backlog-sommaire-11a` (AC3) : ce serveur tourne sans base, donc sans section dans le layout,
 * donc SANS sommaire. Les propriétés que cette fonction prouvait sur le Sommaire (caché à l'arrivée,
 * visible une fois la tête sortie, dernière ligne au-dessus de lui en bas de page, AC6 et AC7 de
 * mobile-4) se prouvent désormais sur un layout à sections, dans `e2e/preview/`. Ici : l'absence,
 * en haut comme en bas de page, et aucun espaceur de réserve.
 */
async function verifierSommaire(page: Page, contexte: string): Promise<void> {
  await expect(page.locator('[data-tete-fiche]'), `${contexte} : un seul cadre de tête`).toHaveCount(1)
  for (const cible of ['haut', 'apres-tete', 'bas'] as const) {
    await defilerA(page, cible)
    await expect(page.getByTestId('section-toc-trigger'), `${contexte} (${cible}) : sans section, aucun Sommaire`).toHaveCount(0)
  }
  await expect(page.locator('[data-sommaire-reserve]'), `${contexte} : aucun espaceur de réserve`).toHaveCount(0)
}

const FICHES = [
  { id: 'fiche-territoire', nom: 'fiche territoire' },
  { id: 'fiche-espece', nom: 'fiche espèce' },
  { id: 'fiche-taxon', nom: 'fiche taxon supra' },
] as const

for (const fiche of FICHES) {
  test.describe(`mobile-4 · ${fiche.nom}`, () => {
    test(`un écart, un seul, à 360, 390 et 1280 ; rien ne déborde ; sans section, aucun Sommaire (AC2, AC8 ; 11a AC3)`, async ({ page }) => {
      const route = routeOu(fiche.id)
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')

      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      await verifierRythme(page, `${fiche.nom} à 390`)
      await verifierDebordement(page, `${fiche.nom} à 390`)
      await verifierSommaire(page, `${fiche.nom} à 390`)

      for (const largeur of [360, 412]) {
        await page.setViewportSize({ width: largeur, height: 844 })
        if (largeur === 360) await verifierRythme(page, `${fiche.nom} à 360`)
        await verifierDebordement(page, `${fiche.nom} à ${largeur}`)
      }

      await page.setViewportSize({ width: 1280, height: 900 })
      await verifierRythme(page, `${fiche.nom} à 1280`)
    })
  })
}
