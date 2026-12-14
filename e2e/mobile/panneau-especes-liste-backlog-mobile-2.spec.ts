// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le panneau Espèces rend la hauteur à la liste : story `backlog-mobile-2-panneau-especes-liste`,
 * relue par `backlog-bandeau-7` (le tiroir est devenu le menu de la page).
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * Les captures 3 et 4 (iPhone 390) : dans le tiroir de `/especes`, la carte « Filtres »
 * toujours dépliée prenait sa hauteur en premier, la liste tombait à 0 et le bloc de périmètre
 * « Embranchement · … » passait SOUS la carte Filtres (débordement de flex, puis ordre de
 * peinture ; mesuré en local : 151 px pour un en-tête de 204 px). backlog-mobile-2 y avait
 * répondu par un accordéon ; backlog-bandeau-7 (D7-7) sort les filtres dans un écran à part
 * (« Modifier les filtres ») et ne laisse au premier niveau que leur résumé. L'exigence est la
 * même, rendue mesurable :
 *   - AC1 : à l'ouverture, aucune ligne de filtre au premier niveau, à 360, 390, 412 et 768 ;
 *   - AC2 : la région de liste (`data-liste-region`) mesure au moins 4 cartes sans sélection et
 *     3 avec un taxon supra sélectionné, à 390 × 664 ;
 *   - AC3 : bloc de périmètre contenu dans la section « Catalogue des espèces », qui ne touche ni
 *     le résumé des filtres au-dessus ni le pied du menu dessous ; détecteur à 0 ;
 *   - AC4 : le résumé dit le même nombre que le bouton du menu ;
 *   - AC5 : dans l'écran « Filtres », la DERNIÈRE ligne de filtre reste atteignable ;
 *   - AC7 (volet E2E) : retiré par `backlog-mobile-10-retrait-i-tiroirs` (le (i) n'existe plus) ;
 *   - AC8 : ordre de tabulation, Entrée, Escape, axe-core.
 *
 * ── Un `goto` par test, tailles par `setViewportSize` ───────────────────────
 * Plafond CI du projet `mobile` : 90 s. Le menu est `fixed inset-0` : il suit le viewport sans
 * rechargement, donc les tailles se changent menu ouvert. ⚠️ Pas au-delà de 1023 px : le menu se
 * ferme au passage au grand gabarit (D3-13).
 *
 * ── Ce que cette spec ne prouve PAS ─────────────────────────────────────────
 * Le libellé « Embranchement » de la puce est
 * prouvé par `FiltresPanel.libellesRangs.test.tsx` : le catalogue du harnais ne pose qu'un règne.
 */
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 150_000 })

test.use({
  viewport: { width: 390, height: 664 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

/** Hauteur d'une carte de la liste : 68 px estimés (`Zone5Especes`) + 6 px d'écart. */
const CARTE_PX = 74

// Story backlog-bandeau-7 (D7-2) : repéré par son ancre de visite, `aria-controls` n'étant posé
// que menu ouvert.
const hamburger = (page: Page) => page.locator('[data-tour="especes.tiroir"]')
const tiroir = (page: Page) => page.locator('#especes-mobile-drawer')
const resume = (page: Page) => tiroir(page).getByTestId('menu-filtres-resume')
const modifier = (page: Page) => tiroir(page).getByTestId('menu-filtres-modifier')
const ecranFiltres = (page: Page) => page.getByTestId('menu-filtres-ecran')

async function ouvrirTiroir(page: Page): Promise<void> {
  await hamburger(page).click()
  await expect(tiroir(page)).toBeVisible()
}

async function fermerTiroir(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(tiroir(page)).toHaveCount(0)
}

/** `clientHeight` de la région de liste du tiroir, `null` si elle n'est pas montée. */
async function hauteurListe(page: Page): Promise<number | null> {
  return page.evaluate(
    () => (document.querySelector('#especes-mobile-drawer [data-liste-region]') as HTMLElement | null)?.clientHeight ?? null,
  )
}

/** AC3 : rectangles du bloc de périmètre, de la section Catalogue, du résumé et du pied. */
async function geometrie(page: Page) {
  return page.evaluate(() => {
    const t = document.getElementById('especes-mobile-drawer')
    const r = (sel: string) => {
      const e = t?.querySelector(sel)
      if (!e) return null
      const b = e.getBoundingClientRect()
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }
    }
    return {
      perimetre: r('section[aria-label="Périmètre courant"]'),
      catalogue: r('section[aria-label="Catalogue des espèces"]'),
      resume: r('[data-testid="menu-filtres-resume"]'),
      pied: r('[data-testid="filter-sheet-footer"]'),
    }
  })
}

/** Deux images : la mise en page du menu est posée (un ÉTAT, pas une durée). */
async function attendreMiseEnPage(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
}

async function verifierAucunRecouvrement(page: Page, contexte: string): Promise<void> {
  const g = await geometrie(page)
  expect(g.perimetre, `${contexte} : le bloc de périmètre doit être rendu (taxon sélectionné)`).not.toBeNull()
  expect(g.catalogue).not.toBeNull()
  expect(g.resume).not.toBeNull()
  expect(g.pied).not.toBeNull()
  const p = g.perimetre!
  const c = g.catalogue!
  expect(
    p.top >= c.top - 1 && p.bottom <= c.bottom + 1,
    `${contexte} : le bloc de périmètre [${p.top}, ${p.bottom}] sort de sa section Catalogue ` +
      `[${c.top}, ${c.bottom}]. C’est le débordement de flex de la capture 4 : l’en-tête de ` +
      '`Zone5Especes` reçoit moins que sa hauteur naturelle.',
  ).toBe(true)
  expect(g.resume!.bottom <= c.top + 1, `${contexte} : le résumé des filtres (bas ${g.resume!.bottom}) chevauche la section Catalogue (haut ${c.top}).`).toBe(true)
  expect(c.bottom <= g.pied!.top + 1, `${contexte} : la section Catalogue (bas ${c.bottom}) passe sous le pied du menu (haut ${g.pied!.top}).`).toBe(true)
  const coupables = await collectOverflowers(page)
  expect(coupables, formaterCoupables(coupables, contexte)).toEqual([])
}

test.describe('backlog-mobile-2 · le menu de /especes rend la hauteur à la liste', () => {
  test('AC1 à AC5 : le résumé, la liste à la place, rien ne recouvre rien, l’écran « Filtres »', async ({ page }) => {
    const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-espece')!
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // ── AC1 · à l'ouverture, le résumé seul, aux quatre largeurs étroites ──
    for (const largeur of [360, 390, 412, 768]) {
      await page.setViewportSize({ width: largeur, height: 664 })
      await ouvrirTiroir(page)
      await expect(resume(page), `AC1 à ${largeur} : le résumé des filtres`).toBeVisible()
      await expect(ecranFiltres(page), `AC1 à ${largeur} : l’écran « Filtres » est fermé`).toHaveCount(0)
      await expect(tiroir(page).getByRole('combobox'), `AC1 à ${largeur} : aucun menu monté`).toHaveCount(0)
      await fermerTiroir(page)
    }

    // ── AC2 · sans sélection, la liste mesure au moins 4 cartes ──
    await page.setViewportSize({ width: 390, height: 664 })
    await ouvrirTiroir(page)
    await attendreMiseEnPage(page)
    const sansSelection = await hauteurListe(page)
    expect(sansSelection, 'AC2 · la région `data-liste-region` doit être montée').not.toBeNull()
    expect(sansSelection!, `AC2 · sans sélection : ${sansSelection} px pour ${4 * CARTE_PX} attendus`).toBeGreaterThanOrEqual(4 * CARTE_PX)
    await expect(modifier(page)).toHaveAccessibleName('Modifier les filtres')
    await fermerTiroir(page)

    // ── Sélection : tap sur le premier `treeitem` de la branche étroite (pose un règne) ──
    const aTape = await page.evaluate(() => {
      const main = document.querySelector('main')
      const branche = main
        ? (Array.from(main.children).find((c) => (c as HTMLElement).className.includes('lg:hidden')) as HTMLElement | undefined)
        : undefined
      const cible = branche?.querySelector('[role="treeitem"]') as HTMLElement | null | undefined
      if (!cible) return false
      cible.click()
      return true
    })
    expect(aTape, 'aucun `treeitem` dans la branche étroite : la sélection n’est plus mesurée').toBe(true)
    await expect(hamburger(page)).toHaveAccessibleName('Menu de la page, 1 filtre actif')

    // ── AC4 · le résumé dit combien, le même nombre que le bouton du menu ──
    await ouvrirTiroir(page)
    await expect(modifier(page)).toHaveAccessibleName('Modifier les filtres, 1 filtre actif')

    // ── AC2 · avec un taxon supra sélectionné, au moins 3 cartes ──
    await expect(tiroir(page).locator('section[aria-label="Périmètre courant"]')).toBeVisible()
    await attendreMiseEnPage(page)
    const avecSelection = await hauteurListe(page)
    expect(avecSelection!, `AC2 · avec sélection : ${avecSelection} px pour ${3 * CARTE_PX} attendus`).toBeGreaterThanOrEqual(3 * CARTE_PX)

    // ── AC3 · rien ne recouvre rien ──
    for (const [largeur, hauteur] of [
      [360, 664],
      [390, 664],
      [412, 664],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width: largeur, height: hauteur })
      await attendreMiseEnPage(page)
      await verifierAucunRecouvrement(page, `AC3 · ${largeur} × ${hauteur}`)
    }

    // ── AC5 · l'écran « Filtres » : la dernière ligne de filtre reste atteignable ──
    await page.setViewportSize({ width: 390, height: 664 })
    await modifier(page).click()
    await expect(ecranFiltres(page)).toBeVisible()
    // Réécrit par backlog-smartphone-4 (AC11) : un filtre est une ligne « Famille : Toutes › »
    // qui ouvre un écran de choix. Même exigence (rendue, dans l'écran, atteignable au doigt).
    const lignes = ecranFiltres(page).getByRole('button', { name: /^[^:]+ : .+/ })
    const derniere = lignes.last()
    await derniere.scrollIntoViewIfNeeded()
    const boite = await derniere.boundingBox()
    expect(boite, 'AC5 · la dernière ligne de filtre doit être rendue').not.toBeNull()
    expect(boite!.y + boite!.height, 'AC5 · la dernière ligne de filtre sort du bas de l’écran').toBeLessThanOrEqual(664)
    await derniere.tap()
    await expect(page.getByTestId('ecran-de-choix').getByRole('listbox')).toBeVisible()
    // Un niveau par Escape : l'écran de choix, puis « Filtres » ; la liste est toujours là.
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('ecran-de-choix')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(ecranFiltres(page)).toHaveCount(0)
    expect(await hauteurListe(page), 'AC5 · revenu au menu : la liste est là').not.toBeNull()
  })

  test('AC8 : le clavier, axe-core (le (i) est retiré par backlog-mobile-10)', async ({ page }) => {
    const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-espece')!
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')
    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    await ouvrirTiroir(page)

    // ── backlog-mobile-10 (D1) · plus de (i) « À propos des données » dans le menu ──
    await expect(tiroir(page).getByRole('button', { name: 'À propos des données' })).toHaveCount(0)

    // ── AC8 · ordre de tabulation : le X, « Modifier les filtres », puis la recherche ──
    // ⚠️ La séquence part du X FOCALISÉ, pas d'un `blur` : `FocusLock` rend le focus au
    // dernier élément focalisé du menu, et le premier Tab partirait de lui sans l'enregistrer.
    const fermer = tiroir(page).getByRole('button', { name: 'Fermer le menu' })
    const premierFocalisable = await page.evaluate(() => {
      const d = document.getElementById('especes-mobile-drawer')
      const el = d?.querySelector<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )
      return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? null
    })
    expect(premierFocalisable, 'AC8 · le X est le premier élément focalisable du menu').toBe('Fermer le menu')
    await fermer.focus()
    const ordre: string[] = ['Fermer le menu']
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      const nom = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null
        if (!a || !a.closest('#especes-mobile-drawer')) return '(hors tiroir)'
        return a.getAttribute('aria-label') ?? a.textContent?.trim() ?? a.tagName
      })
      ordre.push(nom)
      if (/^Nom de l'espèce$/.test(nom)) break
    }
    const rang = (motif: RegExp) => ordre.findIndex((n) => motif.test(n))
    const iFermer = rang(/^Fermer le menu$/)
    const iModifier = rang(/^Modifier les filtres$/)
    const iRecherche = rang(/^Nom de l'espèce$/)
    expect(
      iFermer === 0 && iFermer < iModifier && iModifier < iRecherche,
      `AC8 · ordre de tabulation inattendu : ${ordre.join(' → ')}`,
    ).toBe(true)
    // AC3 de backlog-mobile-10 : la cible de fermeture garde 44 px de haut au moins.
    const boite = await fermer.boundingBox()
    expect(boite?.height ?? 0, 'AC3 · le X mesure au moins 44 px de haut').toBeGreaterThanOrEqual(44)
    // Entrée sur « Modifier les filtres » ouvre l'écran ; Escape y revient.
    await modifier(page).focus()
    await page.keyboard.press('Enter')
    await expect(ecranFiltres(page)).toBeVisible()

    // ── AC8 · axe-core : 0 violation critique ou sérieuse, écran « Filtres » puis menu ──
    for (const etat of ['écran « Filtres »', 'menu'] as const) {
      if (etat === 'menu') {
        await page.keyboard.press('Escape')
        await expect(ecranFiltres(page)).toHaveCount(0)
        await expect(modifier(page), 'le focus revient à « Modifier les filtres »').toBeFocused()
      }
      const resultats = await new AxeBuilder({ page })
        .include('#especes-mobile-drawer')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      const graves = resultats.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')
      expect(graves, `AC8 · axe, ${etat} : ${graves.map((v) => v.id).join(', ')}`).toEqual([])
    }

    await fermerTiroir(page)
  })
})
