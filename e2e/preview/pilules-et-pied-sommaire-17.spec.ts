// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-17` : les pilules à l'ancien dessin des cases, le « + » partout, Précédente
 * et Suivante en couleur d'accent. Page territoire, serveur en bac à sable (`?preview=`), sans base.
 *
 * Ce que jsdom ne voit pas : les hauteurs mesurées (36 px sous 1024 px, 28 px au-dessus), le passage
 * à la ligne d'un libellé long, l'anneau de focus réellement peint, et la même couleur CALCULÉE pour
 * une statistique dans la case de l'encart et dans la pilule du sommaire. Les couleurs se comparent
 * par `getComputedStyle` des deux éléments, jamais par une valeur recopiée. Les fiches ne sont pas
 * servies par ce serveur : tests de rendu (`rangsDegrade.hotes.sommaire-17.test.tsx`) et gate.
 *
 * `PILULES_CAPTURES=<dossier>` : écrit les captures du gate.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { join } from 'node:path'
import { CLEAN_PREVIEW_PAYLOAD, mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import { LAYOUT_SECTIONS_E2E, SECTION_VIVANT } from './_fixtures/layoutSections'
import { layoutSommaireSeul } from './_fixtures/layoutSommaireSeul'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`
const CAPTURES = process.env.PILULES_CAPTURES

/** Un libellé de 60 caractères, posé par l'admin sur « groupes » (scène du passage à la ligne). */
const LIBELLE_LONG = 'Les groupes d’espèces observés sur ce territoire, par nombre'.padEnd(60, '.')

function avecApercu(layout: unknown, statsConfig: unknown[] = []): string {
  const charge = { ...CLEAN_PREVIEW_PAYLOAD, stats_config: statsConfig, layout_config: layout }
  const preview = Buffer.from(encodeURIComponent(JSON.stringify(charge)), 'binary').toString('base64')
  return `${CHEMIN}?preview=${encodeURIComponent(preview)}`
}

function layoutTerritoire(presentation: Record<string, unknown>) {
  return { version: 1, mondes: { territoire: { blocs: LAYOUT_SECTIONS_E2E.mondes.territoire.blocs, presentation } } } as const
}

async function ouvrir(page: Page, largeur: number, url: string) {
  await page.setViewportSize({ width: largeur, height: 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  await page.goto(url)
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
}

const hauteur = async (l: Locator) => (await l.boundingBox())!.height
const pasDeDebordement = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const fond = (l: Locator) => l.evaluate((n) => getComputedStyle(n).backgroundColor)

/** La couleur calculée d'une variable de thème, par une sonde peinte dans la page. */
const couleurDe = (page: Page, variable: string) =>
  page.evaluate((v) => {
    const sonde = document.createElement('div')
    sonde.style.backgroundColor = `var(${v})`
    document.body.appendChild(sonde)
    const c = getComputedStyle(sonde).backgroundColor
    sonde.remove()
    return c
  }, variable)

/**
 * Met le focus sur `l` AU CLAVIER (Maj+Tab puis Tab) : `:focus-visible` s'applique. Rend l'anneau,
 * une fois sa largeur stable à 2 px. ⚠️ La règle globale `prefers-reduced-motion` de `globals.css`
 * pose une transition de 0,01 ms sur tout : lu à l'instant du focus, `getComputedStyle` rend la valeur
 * de départ (3 px, la largeur par défaut d'un contour absent). Une classe absente laisserait l'anneau
 * du navigateur à 3 px pour de bon : l'attente échouerait.
 */
async function anneauAuClavier(page: Page, l: Locator) {
  await l.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(l).toBeFocused()
  await expect.poll(() => l.evaluate((n) => getComputedStyle(n).outlineWidth), { timeout: 2_000 }).toBe('2px')
  return l.evaluate((n) => {
    const s = getComputedStyle(n)
    return { style: s.outlineStyle, largeur: s.outlineWidth, couleur: s.outlineColor, texte: s.color }
  })
}

const TRANSPARENT = /rgba\(0, 0, 0, 0\)|transparent/
const BLANC = /^rgb\(255, 255, 255\)$/

/** Le « + » `aria-hidden` d'une pilule, s'il y en a un. */
const plusDe = (pilule: Locator) => pilule.locator(':scope > [aria-hidden="true"]', { hasText: /^\+$/ })

test.describe('backlog-sommaire-17 : pilules, « + » et pied de section', () => {
  test.setTimeout(90_000)
  // Arbre partagé (rechargement à chaud du serveur de dev, URL `?preview=` refusée en 431) : deux
  // reprises absorbent le bruit d'environnement ; un défaut réel échoue aux trois passages.
  test.describe.configure({ retries: 2 })

  test('classique, titres dans le sommaire, 1440 px : la case et la pilule d’une même statistique, même couleur ; 28 px ; « + » ; anneau', async ({ page }) => {
    await ouvrir(page, 1440, avecApercu(layoutSommaireSeul('centre')))
    const caseCochee = page.locator(`[data-testid="chipset-case-active"][data-cle="groupes"]`)
    await expect(caseCochee).toBeVisible({ timeout: 15_000 })
    // L'encart garde son « + » sur chaque case décochée (D-S34).
    const decochee = page.getByTestId('chipset-case-inactive').first()
    await expect(decochee.locator(':scope > [aria-hidden="true"]').first()).toHaveText('+')

    const bouton = page.getByTestId('section-toc-trigger')
    await expect(async () => {
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
      await expect(bouton).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
    await bouton.click()
    const panneau = page.getByTestId('section-toc-panel')
    await expect(panneau).toBeVisible()
    const pilule = panneau.locator('[data-testid="sommaire-pilule"][data-stat-key="groupes"]')
    await expect(pilule).toHaveAttribute('aria-pressed', 'true')
    expect(await fond(pilule), 'même couleur calculée que la case cochée').toBe(await fond(caseCochee))
    expect(await fond(pilule)).not.toMatch(TRANSPARENT)
    await expect(plusDe(pilule)).toHaveCount(0)
    const h = await hauteur(pilule)
    expect(h).toBeGreaterThanOrEqual(26)
    expect(h).toBeLessThanOrEqual(30)
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'classique-sommaire-1440.png') })

    // Relevée : le « + », le gris des statistiques non affichées.
    await pilule.click()
    await expect(pilule).toHaveAttribute('aria-pressed', 'false')
    await expect(plusDe(pilule)).toHaveCount(1)
    // Lu une fois stable (même transition de 0,01 ms que l'anneau, ci-dessous).
    const gris = await couleurDe(page, '--color-stat-inactive')
    await expect.poll(() => fond(pilule), { timeout: 2_000 }).toBe(gris)

    // L'anneau au clavier : 2 px, à l'accent du sommaire, jamais blanc ni transparent.
    const anneau = await anneauAuClavier(page, pilule)
    expect(anneau.style).toBe('solid')
    expect(anneau.largeur).toBe('2px')
    expect(anneau.couleur).not.toMatch(TRANSPARENT)
    expect(anneau.couleur).not.toMatch(BLANC)
    expect(anneau.couleur).toBe(await couleurDe(page, '--color-toc-accent'))
  })

  for (const largeur of [390, 1440]) {
    test(`classique, titres dans la page, ${largeur} px : hauteurs, libellé long à la ligne, aucun débordement, anneau à l’encre de la page`, async ({ page }) => {
      const statsConfig = [{ key: 'groupes', label: LIBELLE_LONG, enabled: true, visible_by_default: true }]
      await ouvrir(page, largeur, avecApercu(layoutTerritoire({ titres: 'page' }), statsConfig))
      const rangee = page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"] [data-pilules-page]`)
      await expect(rangee).toBeVisible({ timeout: 15_000 })
      const longue = rangee.locator('[data-testid="sommaire-pilule"][data-stat-key="groupes"]')
      const courte = rangee.locator('[data-testid="sommaire-pilule"][data-stat-key="listesRouges"]')
      await expect(longue).toHaveAccessibleName(LIBELLE_LONG)
      const [min, max] = largeur < 1024 ? [34, 38] : [26, 30]
      const h = await hauteur(courte)
      expect(h, `pilule d’une ligne à ${largeur} px`).toBeGreaterThanOrEqual(min)
      expect(h).toBeLessThanOrEqual(max)
      // Le libellé long n'est jamais tronqué : à 390 px, il passe à la ligne dans la rangée.
      const boiteLongue = (await longue.boundingBox())!
      const boiteRangee = (await rangee.boundingBox())!
      expect(boiteLongue.x + boiteLongue.width).toBeLessThanOrEqual(boiteRangee.x + boiteRangee.width + 1)
      if (largeur < 1024) expect(boiteLongue.height).toBeGreaterThan(h)
      expect(await pasDeDebordement(page)).toBe(true)
      const anneau = await anneauAuClavier(page, courte)
      expect(anneau.largeur).toBe('2px')
      expect(anneau.couleur).toBe(await couleurDe(page, '--color-accent-ink-site'))
      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `classique-page-${largeur}.png`) })
    })
  }

  test('lateral, 1280 px : pilules de l’arbre à 28 px ; Suivante pleine à l’accent, Précédente en contour ; anneaux', async ({ page }) => {
    await ouvrir(page, 1280, avecApercu(layoutTerritoire({ disposition: 'lateral' })))
    const arbre = page.getByTestId('bandeau-lateral-sommaire')
    await expect(arbre).toBeVisible({ timeout: 15_000 })
    const pilule = arbre.locator('[data-testid="sommaire-pilule"]').first()
    await expect(pilule).toBeVisible()
    const h = await hauteur(pilule)
    expect(h).toBeGreaterThanOrEqual(26)
    expect(h).toBeLessThanOrEqual(30)
    // Le correctif de backlog-bandeau-5 tient : aucune rangée de pilules visible dans la page.
    await expect(page.locator('[data-pilules-page]:visible')).toHaveCount(0)

    const pied = page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"] [data-pied-section]`)
    const suivante = pied.getByRole('button', { name: /^Suivante : / })
    await expect(suivante).toBeVisible()
    expect(await fond(suivante)).toBe(await couleurDe(page, '--color-accent'))
    expect((await suivante.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const anneau = await anneauAuClavier(page, suivante)
    expect(anneau.largeur).toBe('2px')
    expect(anneau.couleur).toBe(await couleurDe(page, '--color-accent-ink-site'))
    expect(anneau.couleur, 'l’anneau n’est pas la couleur du texte (blanc sur blanc)').not.toBe(anneau.texte)
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'lateral-1280.png') })

    await suivante.click()
    const precedente = page.getByRole('button', { name: /^Section précédente : / })
    await expect(precedente).toBeVisible()
    const contour = await precedente.evaluate((n) => {
      const s = getComputedStyle(n)
      return { largeur: s.borderTopWidth, couleur: s.borderTopColor, fond: s.backgroundColor }
    })
    expect(contour.largeur).toBe('2px')
    expect(contour.couleur).toBe(await couleurDe(page, '--color-accent-ink-site'))
    expect(contour.fond).toMatch(TRANSPARENT)
    expect((await precedente.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  })

  test('lateral, 390 px : les pilules du menu de la page à 36 px ; Suivante à l’accent, 44 px ; aucun débordement', async ({ page }) => {
    await ouvrir(page, 390, avecApercu(layoutTerritoire({ disposition: 'lateral' })))
    await page.getByTestId('menu-page-trigger').click()
    const menu = page.getByTestId('menu-page')
    await expect(menu).toBeVisible()
    const pilule = menu.locator('[data-testid="sommaire-pilule"]').first()
    await expect(pilule).toBeVisible()
    const h = await hauteur(pilule)
    expect(h).toBeGreaterThanOrEqual(34)
    expect(h).toBeLessThanOrEqual(38)
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'lateral-menu-390.png') })
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    const suivante = page.locator(`[data-groupe-page="${SECTION_VIVANT.id}"] [data-pied-section]`).getByRole('button', { name: /^Suivante : / })
    await expect(suivante).toBeVisible()
    expect(await fond(suivante)).toBe(await couleurDe(page, '--color-accent'))
    expect((await suivante.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await pasDeDebordement(page)).toBe(true)
  })
})
