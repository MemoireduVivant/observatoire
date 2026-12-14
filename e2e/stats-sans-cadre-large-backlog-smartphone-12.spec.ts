// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Non-régression à 768 et 1280 de la story `backlog-smartphone-12-stats-sans-cadre-et-titres`
 * (AC5, AC9 pour l'export à 1280).
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 *   - AC5 : au-delà de 640, `data-cadre-stat` n'a AUCUN effet. Preuve par différence : les styles
 *     calculés du nœud de stat (fond, flou, ombre, coins, marge intérieure et extérieure, filet,
 *     pseudo-éléments) sont relevés, l'attribut est retiré, ils sont relevés à nouveau : ils
 *     doivent être identiques. Le cadre est bien là (flou non nul, ombre, coins).
 *   - AC5, en-tête : titre à 20 px, ligne de titre et groupe en `flex` (jamais `contents`), saut de
 *     rangée `display: none`, en-tête en ligne, menu à droite sur la ligne du titre.
 *   - AC9 : export PNG à 1280 quand le menu l'offre ; sans base, il ne l'offre pas (annotation).
 *
 * Les positions avant/après la story, à 768 et 1280, sont relevées une fois dans le journal
 * de développement (même serveur, code de départ contre code livré) : elles ne se figent pas ici, elles
 * dépendent des mocks.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip } from './mobile/_fixtures/routes'

test.describe.configure({ timeout: 180_000 })

const SURFACES = [
  { id: 'fiche-territoire', stats: 'kpiCards,listesRouges,observationsAnnuelles,cartePointages' },
  { id: 'fiche-espece', stats: 'fiche.kpi,phenologie,observationsAnnuelles' },
] as const

async function charger(page: Page, id: string, stats: string): Promise<string | null> {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)!
  const skip = raisonDeSkip(r)
  if (skip) return skip
  await r.preparer(page)
  if (page.url().includes('/acces')) return `${r.libelle} : redirigée vers /acces`
  await page.goto(`${r.url}?stats=${stats}`)
  await page.locator('[data-cadre-stat]').first().waitFor({ state: 'attached', timeout: 25_000 })
  await page.waitForTimeout(1500)
  return null
}

/** Styles d'habillage d'un nœud, avec puis sans l'attribut. Exécuté dans la page. */
function avantApres(): Array<{ id: string; avec: Record<string, string>; sans: Record<string, string> }> {
  const lire = (c: Element) => {
    const cs = getComputedStyle(c)
    const av = getComputedStyle(c, '::before')
    return {
      background: cs.backgroundImage,
      backdrop: cs.backdropFilter,
      ombre: cs.boxShadow,
      coins: cs.borderTopLeftRadius,
      marge: `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`,
      exterieur: `${cs.marginLeft} ${cs.marginRight}`,
      filet: `${cs.borderBottomWidth} ${cs.borderBottomStyle}`,
      avant: av.content,
      largeur: String(Math.round(c.getBoundingClientRect().width)),
    }
  }
  return Array.from(document.querySelectorAll('[data-cadre-stat]'))
    .filter((c) => c.getBoundingClientRect().width > 0)
    .map((c) => {
      const id = c.getAttribute('data-testid') ?? c.querySelector('[data-chart-key]')?.getAttribute('data-chart-key') ?? c.querySelector('h3')?.textContent ?? 'kpi'
      const avec = lire(c)
      c.removeAttribute('data-cadre-stat')
      const sans = lire(c)
      c.setAttribute('data-cadre-stat', '')
      return { id, avec, sans }
    })
}

for (const largeur of [768, 1280] as const) {
  for (const s of SURFACES) {
    test(`${s.id} à ${largeur} : le cadre et l'en-tête d'avant la story (AC5)`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 900 })
      const raison = await charger(page, s.id, s.stats)
      test.skip(raison !== null, raison ?? '')

      const releves = await page.evaluate(avantApres)
      expect(releves.length).toBeGreaterThan(0)
      for (const r of releves) {
        expect(r.avec, `${r.id} à ${largeur} : l'attribut ne doit rien changer`).toEqual(r.sans)
        expect(r.avec.backdrop, `${r.id} : flou du cadre`).toBe('blur(12px)')
        expect(r.avec.ombre, `${r.id} : ombre du cadre`).not.toBe('none')
        expect(r.avec.coins, `${r.id} : coins du cadre`).not.toBe('0px')
        // Le préflight Tailwind pose `border: 0 solid` partout : seule la largeur dit le filet.
        expect(r.avec.filet.split(' ')[0], `${r.id} : pas de filet`).toBe('0px')
      }

      const entetes = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-entete-stat]'))
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => {
            const h3 = e.querySelector('h3')!
            const ligne = h3.parentElement!
            const groupe = e.querySelector('[data-groupe-stat]')!
            const menu = e.querySelector('[data-menu-stat]')
            const rh = h3.getBoundingClientRect()
            return {
              titre: h3.textContent,
              fs: getComputedStyle(h3).fontSize,
              direction: getComputedStyle(e).flexDirection,
              ligne: getComputedStyle(ligne).display,
              groupe: getComputedStyle(groupe).display,
              saut: getComputedStyle(e.querySelector('[data-saut-rangee]')!).display,
              menuSurLigne: menu ? menu.getBoundingClientRect().top < rh.bottom && menu.getBoundingClientRect().bottom > rh.top : true,
              menuADroite: menu ? Math.abs(menu.getBoundingClientRect().right - e.getBoundingClientRect().right) <= 1 : true,
            }
          }),
      )
      expect(entetes.length).toBeGreaterThan(0)
      for (const e of entetes) {
        const ctx = `${e.titre} à ${largeur}`
        expect(e.fs, `${ctx} : titre`).toBe('20px')
        expect(e.direction, `${ctx} : en-tête en ligne`).toBe('row')
        expect(e.ligne, `${ctx} : ligne de titre`).toBe('flex')
        expect(e.groupe, `${ctx} : groupe droit`).toBe('flex')
        expect(e.saut, `${ctx} : saut de rangée`).toBe('none')
        expect(e.menuSurLigne, `${ctx} : menu sur la ligne du titre`).toBe(true)
        expect(e.menuADroite, `${ctx} : menu à droite`).toBe(true)
      }
    })
  }
}

test('AC9 · à 1280, export PNG d\'une stat témoin quand le menu l\'offre', async ({ page }) => {
  const raison = await charger(page, 'fiche-territoire', 'listesRouges')
  test.skip(raison !== null, raison ?? '')
  const carte = page.locator('[data-cadre-stat]').filter({ has: page.locator('[data-chart-key="listesRouges"]') })
  const chevron = carte.getByRole('button', { name: "Options d'export" })
  if ((await chevron.count()) === 0) {
    test.info().annotations.push({
      type: 'non mesuré',
      description: "export PNG absent du menu dans le harnais (fonctions d'export de l'admin non chargées)",
    })
    return
  }
  const telechargement = page.waitForEvent('download', { timeout: 30_000 })
  await chevron.click()
  await page.getByRole('button', { name: 'PNG' }).click()
  const fichier = await telechargement
  expect(fichier.suggestedFilename()).toMatch(/\.png$/)
})
