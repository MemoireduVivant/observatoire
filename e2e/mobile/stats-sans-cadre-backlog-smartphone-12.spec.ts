// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sur téléphone, les stats perdent leur cadre et leur titre tient sur une ligne :
 * story `backlog-smartphone-12-stats-sans-cadre-et-titres`.
 *
 * ── La règle mesurée ─────────────────────────────────────────────────────────
 * « Sur téléphone, une stat n'a pas de cadre : son nœud `.modern-card` reste, son habillage tombe
 * par `data-cadre-stat`, sous la seule borne de 639 px. Le contenu fixe est à 8 px du bord, ce qui
 * défile va jusqu'au bord et commence à 16 px, rien de cliquable dans les 20 px de gauche. »
 *
 * ── Ce qu'elle prouve, à 360 et 390 ──────────────────────────────────────────
 *   - AC1 : chaque stat va de 8 à `vw − 8` (± 1) ; son titre commence à 8 ; la grille KPI aussi ;
 *   - AC2 : une zone qui défile va de 0 à `vw`, sa piste commence à 16 ; voiles et barre dedans ;
 *   - AC3 : aucun contrôle d'une stat n'a son bord gauche sous 20 px ;
 *   - AC4 : flou, ombre, coins et pseudo-éléments neutralisés, filet bas présent, nœud gardé ;
 *   - AC6 : ce qui garde son cadre (tête de fiche, sections éditoriales) a toujours son flou ;
 *   - AC7 : titre à 18 px sous 640, 20 px à 640 ;
 *   - AC8 : sans membre, aucune rangée (le saut est `display: none`, l'en-tête a la hauteur du
 *     titre) ; avec un filtre qui touche la stat, la rangée paraît sous le titre, retirée à 20 px,
 *     et le menu ⋯ reste sur la ligne du titre ;
 *   - AN3 : `collectOverflowers` rend 0 coupable ;
 *   - AC9 (export depuis 390) : pendant la capture PNG, la zone perd son bord, puis le retrouve.
 *
 * ── Ce qu'elle ne prouve PAS ────────────────────────────────────────────────
 *   - le geste « page précédente » d'iOS à moins de 20 px du bord (AC10) : gate iPhone ;
 *   - le drill (« ← Insectes ») : les mocks ne le déclenchent pas ici, les tests unitaires
 *     `ZoneDashboards.cadreStat.test.tsx` et `FichePromotedChartCard.test.tsx` gardent sa place ;
 *   - les cartes de la comparaison : la route du harnais charge l'état sans sélection, aucune
 *     carte de stat. La garde `cadreStatCablage.test.ts` nomme les émetteurs (la comparaison n'en
 *     est pas) ; annotation « non mesuré ».
 * Une stat que le harnais ne rend pas donne une annotation « non mesuré », jamais un vert muet.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'

test.describe.configure({ timeout: 180_000 })

const TOL = 1
const ATTENTE_MS = 25_000

const SURFACES = [
  { id: 'fiche-territoire', stats: 'kpiCards,listesRouges,observationsAnnuelles,funnelFraicheur,cartePointages' },
  { id: 'fiche-espece', stats: 'fiche.kpi,phenologie,observationsAnnuelles,fiche.apropos' },
  { id: 'fiche-taxon', stats: 'fiche.kpi,phenologie,richesseAnnuelle' },
] as const

function route(id: string): RouteVisiteur {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`Route visiteur inconnue : ${id}`)
  return r
}

function nonMesure(texte: string) {
  test.info().annotations.push({ type: 'non mesuré', description: texte })
}

/** Charge une surface avec ses stats allumées. Rend la raison si elle n'est pas mesurable. */
async function charger(page: Page, id: string, stats: string, extra = ''): Promise<string | null> {
  const r = route(id)
  const skip = raisonDeSkip(r)
  if (skip) return skip
  await r.preparer(page)
  if (page.url().includes('/acces')) return `${r.libelle} : redirigée vers /acces`
  await page.goto(`${r.url}?stats=${stats}${extra}`)
  await page.getByRole('main').first().waitFor({ state: 'attached', timeout: ATTENTE_MS })
  await page.locator('[data-cadre-stat]').first().waitFor({ state: 'attached', timeout: ATTENTE_MS })
  // Le défilement s'active à la mesure, après le premier rendu du graphique.
  await page.waitForTimeout(1500)
  return null
}

interface Mesure {
  id: string
  carte: { left: number; right: number }
  bf: string
  bs: string
  br: string
  avant: string
  apres: string
  filet: string
  testid: string | null
  section: string | null
  h3: { left: number; fs: string; top: number; bottom: number } | null
  entete: { height: number } | null
  saut: string | null
  membres: Array<{ left: number; top: number }>
  menu: { right: number; top: number; bottom: number } | null
  kpiGrille: { left: number; right: number } | null
  bord: { left: number; right: number } | null
  piste: { debut: number; minVisible: number } | null
  affordances: Array<{ left: number; right: number }>
  controles: Array<{ nom: string; left: number }>
}

/** Mesure toutes les stats rendues (`[data-cadre-stat]` de largeur non nulle). Exécuté dans la page. */
function mesurer(): Mesure[] {
  const r = (el: Element) => el.getBoundingClientRect()
  return Array.from(document.querySelectorAll('[data-cadre-stat]'))
    .filter((c) => r(c).width > 0)
    .map((c) => {
      const cs = getComputedStyle(c)
      const h3 = c.querySelector('h3')
      const entete = c.querySelector('[data-entete-stat]')
      const saut = entete?.querySelector('[data-saut-rangee]') ?? null
      const membres: Element[] = []
      if (saut) for (let n = saut.nextElementSibling; n; n = n.nextElementSibling) membres.push(n)
      entete?.querySelectorAll('[data-groupe-stat] > :not([data-menu-stat])').forEach((m) => membres.push(m))
      const menu = entete?.querySelector('[data-menu-stat]') ?? null
      const bord = c.querySelector('[data-defile-bord]')
      const piste = c.querySelector('[data-piste-defile]') as HTMLElement | null
      let piste_: Mesure['piste'] = null
      if (piste) {
        const visibles = Array.from(piste.querySelectorAll('*')).map(r).filter((b) => b.width > 0 && b.height > 0)
        piste_ = {
          debut: r(piste).left + parseFloat(getComputedStyle(piste).paddingLeft),
          minVisible: visibles.length ? Math.min(...visibles.map((b) => b.left)) : NaN,
        }
      }
      // La grille KPI est le plus proche ancêtre commun des valeurs (un `grid` en territoire, un
      // `flex` en fiche : jamais une classe, qui attraperait la grille des stats autour).
      const valeurs = Array.from(c.querySelectorAll('[data-kpi-valeur]'))
      let kpi: Element | null = valeurs[0]?.parentElement ?? null
      while (kpi && kpi !== c && !valeurs.every((v) => kpi!.contains(v))) kpi = kpi.parentElement
      return {
        id: c.getAttribute('data-testid') ?? c.querySelector('[data-chart-key]')?.getAttribute('data-chart-key') ?? h3?.textContent ?? 'kpi',
        carte: { left: r(c).left, right: r(c).right },
        bf: cs.backdropFilter,
        bs: cs.boxShadow,
        br: cs.borderTopLeftRadius,
        avant: getComputedStyle(c, '::before').content,
        apres: getComputedStyle(c, '::after').content,
        filet: `${cs.borderBottomWidth} ${cs.borderBottomStyle}`,
        testid: c.getAttribute('data-testid'),
        section: c.closest('[data-section]')?.getAttribute('data-section') ?? null,
        h3: h3 ? { left: r(h3).left, fs: getComputedStyle(h3).fontSize, top: r(h3).top, bottom: r(h3).bottom } : null,
        entete: entete ? { height: r(entete).height } : null,
        saut: saut ? getComputedStyle(saut).display : null,
        membres: membres.map(r).filter((b) => b.width > 0).map((b) => ({ left: b.left, top: b.top })),
        menu: menu ? { right: r(menu).right, top: r(menu).top, bottom: r(menu).bottom } : null,
        kpiGrille: kpi ? { left: r(kpi).left, right: r(kpi).right } : null,
        bord: bord ? { left: r(bord).left, right: r(bord).right } : null,
        piste: piste_,
        affordances: bord
          ? Array.from(bord.querySelectorAll(':scope > .pointer-events-none')).map(r).map((b) => ({ left: b.left, right: b.right }))
          : [],
        controles: Array.from(c.querySelectorAll('button, a, [role="button"], [role="combobox"], select, input'))
          .filter((e) => r(e).width > 0 && getComputedStyle(e).visibility !== 'hidden')
          .map((e) => ({ nom: e.getAttribute('aria-label') ?? (e.textContent ?? '').trim().slice(0, 30), left: r(e).left })),
      }
    })
}

for (const largeur of [360, 390] as const) {
  for (const s of SURFACES) {
    test(`${s.id} à ${largeur} : 8 px, bord, bande des 20 px, sans cadre, titre (AC1-AC4, AC7, AC8, AN3)`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 844 })
      const raison = await charger(page, s.id, s.stats)
      test.skip(raison !== null, raison ?? '')

      const vw = await page.evaluate(() => document.documentElement.clientWidth)
      const stats = await page.evaluate(mesurer)
      expect(stats.length, 'au moins une stat rendue').toBeGreaterThan(0)

      let defilantes = 0
      for (const m of stats) {
        const ctx = `${s.id} · ${m.id} à ${largeur}`
        // AC1 · 8 px de chaque côté.
        expect(Math.abs(m.carte.left - 8), `${ctx} : bord gauche`).toBeLessThanOrEqual(TOL)
        expect(Math.abs(vw - 8 - m.carte.right), `${ctx} : bord droit`).toBeLessThanOrEqual(TOL)
        if (m.h3) expect(Math.abs(m.h3.left - 8), `${ctx} : titre`).toBeLessThanOrEqual(TOL)
        if (m.kpiGrille) {
          expect(Math.abs(m.kpiGrille.left - 8), `${ctx} : grille KPI`).toBeLessThanOrEqual(TOL)
          expect(Math.abs(vw - 8 - m.kpiGrille.right), `${ctx} : grille KPI à droite`).toBeLessThanOrEqual(TOL)
        }
        // AC4 · plus de cadre, filet bas.
        expect(m.bf, `${ctx} : flou`).toBe('none')
        expect(m.bs, `${ctx} : ombre`).toBe('none')
        expect(m.br, `${ctx} : coins`).toBe('0px')
        expect(m.avant, `${ctx} : ::before`).toBe('none')
        expect(m.apres, `${ctx} : ::after`).toBe('none')
        expect(m.filet, `${ctx} : filet bas`).toBe('1px solid')
        // AC7 · titre à 18 px.
        if (m.h3) expect(m.h3.fs, `${ctx} : taille du titre`).toBe('18px')
        // AC3 · rien de cliquable dans les 20 px de gauche.
        for (const ctl of m.controles) {
          expect(ctl.left, `${ctx} : contrôle « ${ctl.nom} » dans la bande des 20 px`).toBeGreaterThanOrEqual(20 - TOL)
        }
        // AC8 · sans membre, aucune rangée ; avec un membre, sous le titre, à 20 px.
        if (m.entete && m.h3 && m.menu) {
          if (m.membres.length === 0) {
            expect(m.saut, `${ctx} : saut de rangée sans membre`).toBe('none')
            expect(m.entete.height, `${ctx} : en-tête sans rangée`).toBeLessThanOrEqual(m.h3.bottom - m.h3.top + TOL)
          } else {
            expect(m.saut, `${ctx} : saut de rangée avec membre`).toBe('block')
            for (const mb of m.membres) {
              expect(mb.top, `${ctx} : membre sous le titre`).toBeGreaterThanOrEqual(m.h3.bottom - TOL)
              expect(mb.left, `${ctx} : membre retiré à 20 px`).toBeGreaterThanOrEqual(20 - TOL)
            }
          }
          // Le menu ⋯ tient la ligne du titre, à droite.
          expect(m.menu.top, `${ctx} : menu sur la ligne du titre`).toBeLessThan(m.h3.bottom)
          expect(Math.abs(vw - 8 - m.menu.right), `${ctx} : menu à droite`).toBeLessThanOrEqual(TOL)
        }
        // AC2 · ce qui défile va au bord et commence à 16 px.
        if (m.bord && m.piste) {
          defilantes++
          expect(Math.abs(m.bord.left), `${ctx} : défileur au bord gauche`).toBeLessThanOrEqual(TOL)
          expect(Math.abs(vw - m.bord.right), `${ctx} : défileur au bord droit`).toBeLessThanOrEqual(TOL)
          expect(Math.abs(m.piste.debut - 16), `${ctx} : début de piste`).toBeLessThanOrEqual(TOL)
          if (!Number.isNaN(m.piste.minVisible)) {
            expect(m.piste.minVisible, `${ctx} : premier élément peint`).toBeGreaterThanOrEqual(16 - TOL)
          }
          for (const a of m.affordances) {
            expect(a.left, `${ctx} : voile ou barre dans le défileur`).toBeGreaterThanOrEqual(m.bord.left - TOL)
            expect(a.right, `${ctx} : voile ou barre dans le défileur`).toBeLessThanOrEqual(m.bord.right + TOL)
          }
        }
      }
      if (defilantes === 0) nonMesure(`${s.id} à ${largeur} : aucune zone qui défile rendue par le harnais (AC2)`)

      // AN3 · aucun débordement de page.
      const coupables = await collectOverflowers(page)
      expect(coupables, formaterCoupables(coupables, `${s.id} à ${largeur}`)).toHaveLength(0)
    })
  }
}

test('AC6 · à 390, la tête de fiche et les sections éditoriales gardent leur cadre', async ({ page }) => {
  const raison = await charger(page, 'fiche-espece', 'fiche.kpi,phenologie,fiche.apropos,fiche.positionTaxo')
  test.skip(raison !== null, raison ?? '')
  const cadres = await page.evaluate(() =>
    Array.from(document.querySelectorAll('main .modern-card:not([data-cadre-stat]):not(.modern-card-solid)'))
      .filter((c) => c.getBoundingClientRect().width > 0 && getComputedStyle(c).display !== 'contents')
      .map((c) => ({
        nom: c.getAttribute('data-testid') ?? c.querySelector('h1, h2, h3')?.textContent?.trim().slice(0, 40) ?? c.className.slice(0, 40),
        bf: getComputedStyle(c).backdropFilter,
        bs: getComputedStyle(c).boxShadow,
      })),
  )
  expect(cadres.length, 'au moins la tête de fiche').toBeGreaterThan(0)
  for (const c of cadres) {
    expect(c.bf, `${c.nom} : flou gardé`).not.toBe('none')
    expect(c.bs, `${c.nom} : ombre gardée`).not.toBe('none')
  }
  nonMesure('cartes de la comparaison : la route du harnais charge l\'état sans sélection (garde cadreStatCablage)')
})

test('AC7 · le titre repasse à 20 px à 640, et la stat retrouve son cadre', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 })
  const raison = await charger(page, 'fiche-territoire', 'listesRouges')
  test.skip(raison !== null, raison ?? '')
  const m = (await page.evaluate(mesurer))[0]
  expect(m.h3?.fs).toBe('20px')
  expect(m.bf).not.toBe('none')
  expect(m.br).not.toBe('0px')
  expect(m.saut).toBe('none')
})

test('AC8 · un filtre qui touche la stat ouvre la rangée sous le titre ; son retrait la referme', async ({ page }) => {
  const raison = await charger(page, 'fiche-territoire', 'listesRouges,observationsAnnuelles', '&selectedMois=5,6')
  test.skip(raison !== null, raison ?? '')
  const avec = (await page.evaluate(mesurer)).filter((m) => m.membres.length > 0)
  if (avec.length === 0) {
    nonMesure('aucune stat touchée par le filtre « mois » dans le harnais')
    return
  }
  for (const m of avec) {
    expect(m.saut, `${m.id} : saut affiché`).toBe('block')
    for (const mb of m.membres) {
      expect(mb.top, `${m.id} : membre sous le titre`).toBeGreaterThanOrEqual(m.h3!.bottom - TOL)
      expect(mb.left, `${m.id} : membre à 20 px`).toBeGreaterThanOrEqual(20 - TOL)
    }
    expect(m.menu!.top, `${m.id} : menu sur la ligne du titre`).toBeLessThan(m.h3!.bottom)
  }
  // Retrait : on recharge sans le filtre (même chemin que le partage d'un lien sans filtre).
  await charger(page, 'fiche-territoire', 'listesRouges,observationsAnnuelles')
  for (const m of await page.evaluate(mesurer)) {
    if (m.membres.length === 0) expect(m.saut, `${m.id} : rangée refermée`).toBe('none')
  }
})

test('AC9 · depuis 390, la capture PNG se fait sans le bord, qui revient après', async ({ page }) => {
  const raison = await charger(page, 'fiche-territoire', 'listesRouges')
  test.skip(raison !== null, raison ?? '')
  const carte = page.locator('[data-cadre-stat]').filter({ has: page.locator('[data-chart-key="listesRouges"]') })
  if ((await carte.locator('[data-defile-bord]').count()) === 0) {
    nonMesure('listesRouges ne défile pas dans le harnais : rien à retirer pendant la capture')
    return
  }
  // Sans base, `adminFeaturesConfig` est vide et le menu n'offre que « Infos » : pas d'export
  // possible. La preuve est alors le test unitaire `MobileScrollContainer.test.tsx`
  // (« pendant la capture PNG… »).
  if ((await carte.getByRole('button', { name: "Plus d'actions" }).count()) === 0) {
    nonMesure('export PNG absent du menu dans le harnais (fonctions d\'export de l\'admin non chargées)')
    return
  }
  // Journal des passages de l'attribut, posé avant le clic : la capture dure deux images.
  await carte.evaluate((el) => {
    const w = window as unknown as { __bord: boolean[] }
    w.__bord = []
    const obs = new MutationObserver(() => w.__bord.push(el.querySelector('[data-defile-bord]') !== null))
    obs.observe(el, { attributes: true, subtree: true, attributeFilter: ['data-defile-bord'] })
  })
  const telechargement = page.waitForEvent('download', { timeout: 30_000 })
  await carte.getByRole('button', { name: "Plus d'actions" }).click()
  await page.getByRole('dialog', { name: /^Actions : / }).getByRole('button', { name: 'PNG' }).click()
  await telechargement
  await expect.poll(() => carte.locator('[data-defile-bord]').count(), { timeout: 5000 }).toBe(1)
  const journal = await page.evaluate(() => (window as unknown as { __bord: boolean[] }).__bord)
  expect(journal, 'le bord est retiré pendant la capture').toContain(false)
  expect(journal.at(-1), 'puis il revient').toBe(true)
})
