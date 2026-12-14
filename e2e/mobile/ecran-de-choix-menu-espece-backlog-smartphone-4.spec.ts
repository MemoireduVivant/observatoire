// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'écran de choix du menu Espèce : story `backlog-smartphone-4-ecran-de-choix-socle-menu-espece`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * Sous 1024 px, dans le tiroir de `/especes`, un filtre est une LIGNE (« Famille : Toutes › ») qui
 * ouvre un écran de choix, écran suivant de la même feuille :
 *   - AC4 : l'élément actif est le champ de recherche juste après le `tap()`, et il fait 16 px ;
 *   - AC7 : taper « can », toucher « Canidés » : cochée, l'écran reste ; le pied porte le nombre de
 *     la cellule « Espèces » de l'en-tête ; « ← Retour » ⇒ ligne « Famille : Canidés », focus
 *     sur elle ; l'adresse porte `famille=Canidae`, comme par le champ du grand gabarit. À 1280,
 *     l'overlay du grand gabarit garde son champ, sans ligne ;
 *   - AC8 : négatifs visuels, écran ouvert, à 390 et 768 ;
 *   - AC9 : axe-core à 0 violation, écran ouvert.
 *
 * ── Ce qu'elle ne prouve PAS ────────────────────────────────────────────────
 * Sans base (CI), `filters_config_arbre` replie sur les six rangs (`resolveArbreFilterKeys`, statu
 * quo) : les lignes de Liste rouge, de statut réglementaire, de mois et de lieux ne sont PAS rendues
 * par ce harnais. Elles sont prouvées en vitest (`FiltresPanel.lignes.test.tsx`), pas ici. Avec une
 * base (en local), le réglage de l'instance s'applique : le champ unifié peut y être activé, et il
 * reste un champ (D11), seule exception tolérée, par son nom.
 * Le clavier iOS lui-même (ouvert à l'arrivée, page sans zoom) ne s'observe que sur un iPhone :
 * c'est le gate AC12, manuel. Playwright prouve l'ORDRE des gestes (focus dans le `tap`) et la
 * taille du champ, qui en sont les deux conditions.
 */
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { attendreAnimations } from './_fixtures/feuillePartager'
import { KNOWN_A11Y_RULES_TO_DISABLE, WCAG_TAGS, signalerViolations, violationsGraves } from '../helpers/axe'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 120_000 })

test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

// Story backlog-bandeau-7 (D7-2, D7-7) : le bouton du menu de la page (repéré par son ancre de
// visite, `aria-controls` n'étant posé que menu ouvert), puis « Modifier les filtres », qui ouvre
// l'écran « Filtres » : les lignes de choix y vivent, et leurs écrans s'ouvrent au niveau 3.
const hamburger = (page: Page) => page.locator('[data-tour="especes.tiroir"]')
const tiroir = (page: Page) => page.locator('#especes-mobile-drawer')
const boutonFiltres = (page: Page) => tiroir(page).getByTestId('menu-filtres-modifier')
const ecranFiltres = (page: Page) => page.getByTestId('menu-filtres-ecran')
const ecran = (page: Page) => page.getByTestId('ecran-de-choix')
/** Le champ unifié (`RechercheTaxonUnifiee`), laissé tel quel par D11 : la story 5 le convertit. */
const CHAMP_UNIFIE = 'Rechercher un groupe taxonomique'

async function preparer(page: Page): Promise<boolean> {
  const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-espece')!
  const raison = raisonDeSkip(route)
  test.skip(raison !== null, raison ?? '')
  await route.preparer(page)
  return !(await skipIfAccessGateActive(page))
}

/** Le nombre de la cellule « Espèces » de l'en-tête ÉTROIT (la branche `lg:hidden`). */
async function especesEnTete(page: Page): Promise<string> {
  return page.evaluate(() => {
    const main = document.querySelector('main')
    const branche = main ? Array.from(main.children).find((c) => (c as HTMLElement).className.includes('lg:hidden')) : null
    const valeur = Array.from(branche?.querySelectorAll('[data-kpi-valeur]') ?? []).find(
      (v) => v.nextElementSibling?.textContent?.trim() === 'Espèces',
    )
    return valeur?.textContent?.trim() ?? ''
  })
}

for (const [largeur, hauteur] of [
  [390, 844],
  [768, 1024],
] as const) {
  test.describe(`à ${largeur} × ${hauteur}`, () => {
    test.use({ viewport: { width: largeur, height: hauteur } })

    test('AC4, AC7, AC8, AC9 : la ligne Famille ouvre un écran de choix dans le tiroir', async ({ page }) => {
      if (!(await preparer(page))) return
      await hamburger(page).click()
      await expect(tiroir(page)).toBeVisible()
      await boutonFiltres(page).click()
      await expect(ecranFiltres(page)).toBeVisible()

      const ligne = ecranFiltres(page).getByRole('button', { name: 'Famille : Toutes' })
      await expect(ligne, 'AC7 · la ligne « Famille : Toutes » est dans le menu').toBeVisible()
      // Plus aucune liste qui se déroule dans le tiroir. Seule exception, nommée : le champ unifié,
      // qu'une base peut activer (`taxon_unifie`) et qui reste un champ jusqu'à la story 5 (D11).
      const champs = await ecranFiltres(page).getByRole('combobox').evaluateAll((ns) => ns.map((n) => n.getAttribute('aria-label')))
      expect(champs.filter((nom) => nom !== CHAMP_UNIFIE), 'AC2 · un champ à liste reste dans le tiroir').toEqual([])
      const scrollAvant = await page.evaluate(() => window.scrollY)

      // ── AC4 · le focus est sur le champ juste après le toucher ──
      await ligne.tap()
      const actif = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null
        return { nom: a?.getAttribute('aria-label'), police: a ? parseFloat(getComputedStyle(a).fontSize) : 0 }
      })
      expect(actif.nom, 'AC4 · l’élément actif juste après le tap est le champ de recherche').toBe('Toutes les familles')
      expect(actif.police, 'AC4 · sous 16 px, iOS zoome la page à l’ouverture (F2)').toBeGreaterThanOrEqual(16)
      await expect(ecran(page)).toBeVisible()
      await attendreAnimations(ecran(page))

      // ── AC8 · négatifs visuels, écran ouvert ──
      const g = await page.evaluate(() => {
        const t = document.getElementById('especes-mobile-drawer')!
        const e = document.querySelector('[data-testid="ecran-de-choix"]') as HTMLElement
        const bt = t.getBoundingClientRect()
        const be = e.getBoundingClientRect()
        const centre = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
        const fixesHors = Array.from(document.body.querySelectorAll('*'))
          .filter((n) => getComputedStyle(n).position === 'fixed' && !t.contains(n))
          .filter((n) => {
            const r = n.getBoundingClientRect()
            return r.width > 0 && r.height > 0
          })
          .map((n) => `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}[${(n as HTMLElement).className}]`)
        const defilants = Array.from(e.querySelectorAll('*')).filter((n) => {
          const s = getComputedStyle(n)
          return s.overflowY === 'auto' || s.overflowY === 'scroll'
        })
        const retour = Array.from(e.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Retour')!
        const br = retour.getBoundingClientRect()
        const entete = retour.parentElement!
        const pied = e.lastElementChild as HTMLElement
        return {
          tiroir: [bt.x, bt.y, bt.width, bt.height],
          ecran: [be.x, be.y, be.width, be.height],
          centreDansEcran: centre !== null && e.contains(centre),
          fixesHors,
          defilants: defilants.length,
          overscroll: defilants[0] ? getComputedStyle(defilants[0]).overscrollBehaviorY : '',
          retour: { x: br.x, w: br.width, h: br.height },
          enteteHaut: entete.getBoundingClientRect().top,
          enteteRembourrage: parseFloat(getComputedStyle(entete).paddingTop),
          piedBas: pied.getBoundingClientRect().bottom,
          hauteurVue: window.innerHeight,
        }
      })
      g.ecran.forEach((v, i) => expect(Math.abs(v - g.tiroir[i]), `AC8 a · boîte de l’écran ${g.ecran} ≠ tiroir ${g.tiroir}`).toBeLessThanOrEqual(0.5))
      expect(g.centreDansEcran, 'AC8 b · le centre du viewport touche le menu dessous').toBe(true)
      expect(g.fixesHors, 'AC8 c · nœud `position: fixed` hors de la feuille (liste portalisée ?)').toEqual([])
      const coupables = await collectOverflowers(page)
      expect(coupables, formaterCoupables(coupables, `AC8 d · ${largeur}, écran ouvert`)).toEqual([])
      expect(g.defilants, 'AC8 f · un seul conteneur qui défile dans l’écran').toBe(1)
      expect(g.overscroll, 'AC8 f · le défilement de l’écran porte `overscroll-behavior: contain`').toBe('contain')
      expect(g.retour.w, 'AC8 g · « Retour » ≥ 44 px de large').toBeGreaterThanOrEqual(44)
      expect(g.retour.h, 'AC8 g · « Retour » ≥ 44 px de haut').toBeGreaterThanOrEqual(44)
      expect(g.retour.x, 'AC8 g · bord gauche de « Retour » sous 16 px : bande du geste iOS').toBeGreaterThanOrEqual(16)
      expect(g.enteteHaut, 'AC8 h · l’en-tête commence au haut de l’écran').toBeGreaterThanOrEqual(g.ecran[1] - 0.5)
      expect(g.enteteRembourrage, 'AC8 h · la rangée de l’en-tête garde sa réserve haute').toBeGreaterThanOrEqual(12)
      expect(g.piedBas, 'AC8 i · le pied sort du bas du viewport').toBeLessThanOrEqual(g.hauteurVue + 0.5)

      // ── AC9 · axe-core, écran ouvert (à 390 seulement : l’AC le demande là) ──
      if (largeur === 390) {
        const res = await new AxeBuilder({ page })
          .include('[data-testid="ecran-de-choix"]')
          .withTags(WCAG_TAGS)
          .disableRules(KNOWN_A11Y_RULES_TO_DISABLE)
          .analyze()
        signalerViolations('AC9 · écran de choix ouvert', violationsGraves(res.violations))
        expect(res.violations.map((v) => `${v.impact} ${v.id}`), 'AC9 · axe-core, écran ouvert').toEqual([])
      }

      // ── AC7 · chercher, cocher, rester ; le pied dit le chiffre de l’en-tête ──
      await ecran(page).getByRole('combobox', { name: 'Toutes les familles' }).fill('can')
      const option = ecran(page).getByRole('option', { name: /Canidés/ })
      await expect(option).toBeVisible()
      await option.tap()
      await expect(option, 'AC7 · l’option touchée est cochée').toHaveAttribute('aria-selected', 'true')
      await expect(ecran(page), 'AC7 · choix multiple : l’écran reste').toBeVisible()
      await expect(page).toHaveURL(/famille=Canidae/)
      const nbEnTete = await especesEnTete(page)
      expect(nbEnTete, 'la cellule « Espèces » de l’en-tête doit montrer un nombre').toMatch(/\d/)
      await expect(
        ecran(page).getByRole('button', { name: new RegExp(`^Retour · ${nbEnTete} espèces?$`) }),
        'AC7 · le pied porte le nombre de la cellule « Espèces »',
      ).toBeVisible()

      // ── « ← Retour » : la ligne dit le choix, le focus est sur elle ──
      await ecran(page).getByRole('button', { name: 'Retour', exact: true }).tap()
      await expect(ecran(page)).toHaveCount(0)
      const ligneApres = ecranFiltres(page).getByRole('button', { name: 'Famille : Canidés' })
      await expect(ligneApres).toBeVisible()
      await expect(ligneApres, 'D6 · le focus revient sur la ligne qui a ouvert l’écran').toBeFocused()
      expect(await page.evaluate(() => window.scrollY), 'AC8 e · la page n’a pas défilé').toBe(scrollAvant)

      // ── Escape dépile d’abord (D6) ──
      await ligneApres.tap()
      await expect(ecran(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(ecran(page)).toHaveCount(0)
      await expect(ecranFiltres(page), 'D6 · le premier Escape ne ferme que l’écran de choix').toBeVisible()
      await page.keyboard.press('Escape')
      await expect(ecranFiltres(page), 'backlog-bandeau-7 · le deuxième ferme l’écran « Filtres »').toHaveCount(0)
      await expect(tiroir(page)).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(tiroir(page)).toHaveCount(0)
    })
  })
}

test.describe('à 1280 × 800, le grand gabarit', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false })

  test('AC7 · l’overlay des filtres garde son champ, aucune ligne de choix', async ({ page }) => {
    if (!(await preparer(page))) return
    await page.getByRole('button', { name: /^Filtres —/ }).first().click()
    const overlay = page.getByRole('dialog', { name: 'Filtres taxonomiques' })
    await expect(overlay).toBeVisible()
    await expect(overlay.getByRole('combobox', { name: 'Toutes les familles' })).toBeVisible()
    await expect(overlay.getByRole('button', { name: /^Famille :/ })).toHaveCount(0)
  })
})
