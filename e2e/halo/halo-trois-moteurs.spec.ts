// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais du halo des labels et des contours sous zoom : Chromium, WebKit, Firefox
 * (story `backlog-halo-labels-zoom-trois-moteurs`, AC1 à AC4).
 *
 * Lancement : `npm run test:e2e:halo` (config dédiée `playwright.halo.config.ts`, trois projets).
 *
 * ⭐ **Ce que ce harnais prouve, et ce qu'il ne prouve pas.** Il mesure en pixels, sur la vraie page
 * `/especes` (catalogue mocké, sans base), l'épaisseur du halo et des contours après un zoom
 * molette réel, donc sous la transition CSS de 120 ms du viewport, là où les trois moteurs se
 * trompaient chacun à leur façon (spike P1). Il ne juge PAS le goût : l'épaisseur retenue (D5) et
 * la question du halo sur les feuilles (D6) se tranchent devant l'écran (AC8, AC9).
 *
 * ⚠️ **Il a été vu ROUGE sur le code d'avant le correctif** (sortie consignée dans la story, tâche 2).
 * Un gate visuel qui n'a jamais été rouge ne prouve rien.
 *
 * @story backlog-halo-labels-zoom-trois-moteurs
 * @depends-on src/lib/especes/segmentPaint.ts (haloStrokeWidth, largeurTraitEcran)
 * @depends-on src/components/dashboards/TreeTaxonomique.tsx + representations/{RadialTreeChart,PartitionChart,SunburstChart,TreemapChart}.tsx
 * @depends-on src/hooks/usePanZoom.ts (transition 120 ms, ZOOM_SENSITIVITY)
 */
import { writeFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import type { EspeceCatalogue } from '../../src/types/espece-catalogue'
import { mockCatalogueEspeces } from '../fiches-especes/catalogueFixtures'
import { clickTreeNode } from '../fiches-especes/catalogueHelpers'
import { CATALOGUE_COMPACT, CATALOGUE_DENSE } from './haloFixtures'
import {
  analyserContours,
  analyserLabels,
  capturer,
  capturerGlyphes,
  CSS_LABELS,
  cssContours,
  lireScale,
  lireTransform,
  pointDeZoom,
  poserStyle,
  viewportLocator,
  zoomerA,
  type MesureLabels,
} from './mesureHalo'

/**
 * Débord maximal toléré du halo au-delà de l'encre du glyphe, en px écran.
 *
 * ⚠️ **Ce n'est pas la moitié de la largeur du halo, et il faut savoir pourquoi.** Le plafond D5 est
 * de 4 px, soit 2 px de débord GÉOMÉTRIQUE ; mais un pixel ne se mesure qu'entier, et entre le bord
 * de l'encre (pixel < 200) et le bord du halo (pixel rouge à ≥ 50 %) passent deux franges
 * d'anti-crénelage. Calibré le 2026-09-29 sur le code corrigé, trois moteurs, 12 scénarios : 99ᵉ
 * centile ≤ 2,3 px, maximum 3,0 px : un pixel au bas d'une lettre ronde, localisé et inspecté.
 * La panne, elle, se mesurait à 4 à 5 px à ×1 (éperons de `miter`), à 8 px et plus à ×4, et de 30 à
 * 270 px après un zoom molette : le seuil est loin des pannes de TAILLE (D1, D-D), pas au ras de la
 * valeur saine. ⚠️ Il n'est qu'à ~1 px des éperons de `miter` à ×1 (4 à 5 px) : une régression D3
 * seule est tenue par la garde statique AC6 (`haloTraitEcranCablage.test.ts`), pas par ce seuil.
 */
const DEBORD_MAX = 3.5

/** Tolérance d'identité entre la capture à +200 ms et celle à +3 s (AC2). */
const DERIVE_MAX = 0.6

/** Tolérance d'épaisseur de contour entre le fit et le zoom maximal (AC4), en px écran. */
const EPAISSEUR_DERIVE_MAX = 1

type Repr = 'tree' | 'radial' | 'icicle' | 'sunburst' | 'treemap'

let dec: Page

test.beforeEach(async ({ context }) => {
  dec = await context.newPage()
})

/**
 * Ouvre `/especes` sur la représentation voulue. `focus` : chemin d'un nœud de l'Arbre à cliquer
 * AVANT la recoloration : l'Arbre au repos ne rend que jusqu'à la CLASSE (`pruneFocusAware`), et les
 * familles de la capture du porteur n'apparaissent qu'une fois un ancêtre focalisé. Le clic passe
 * par le mesh voronoï, que la recoloration masquerait : d'où l'ordre.
 */
async function ouvrir(page: Page, fixture: EspeceCatalogue[], repr: Repr, css: string, focus?: string[][]) {
  await mockCatalogueEspeces(page, fixture)
  await page.goto(repr === 'tree' ? '/especes' : `/especes?repr=${repr}`)
  const vp = viewportLocator(page)
  await expect(vp).toBeVisible()
  // Le cadrage initial est pris en layout-effect : on attend qu'il soit posé et stable.
  await expect.poll(() => lireScale(page)).toBeGreaterThan(0)
  await expect(vp.locator('svg text').first()).toBeAttached()
  if (focus) {
    // Un clic révèle UN niveau : la classe puis l'ordre, comme le ferait le visiteur.
    for (const chemin of focus) {
      await clickTreeNode(page, ...chemin)
      await page.waitForTimeout(600)
    }
    const dernier = focus[focus.length - 1]
    await expect(vp.locator('svg text', { hasText: ANCRE_FOCUS[dernier[dernier.length - 1]] }).first()).toBeAttached()
    await page.waitForTimeout(800)
    // L'infobulle suit le pointeur : on l'éloigne avant de mesurer.
    await page.mouse.move(1, 1)
  }
  await poserStyle(page, css)
  await page.waitForTimeout(800)
  // ⚠️ Capture À BLANC, juste avant les mesures. Sous WebKit, la PREMIÈRE capture qui suit un
  // cadrage (fit ou focus) redimensionne brièvement la vue : l'observateur de taille se déclenche et
  // le viewport se RECADRE (retour au fit ou au cadrage du focus), les captures suivantes non. Mesuré le 2026-09-29 : `scale(1.0008)` avant
  // la capture, `scale(1.1)` après. Sans cette capture, la mesure « avec halo » et la mesure « glyphes
  // seuls » étaient prises dans deux états différents et fabriquaient des débords de 37 à 274 px.
  // Artefact de l'outillage, pas du produit : un recadrage au redimensionnement est voulu.
  await vp.screenshot()
  await page.waitForTimeout(800)
  await expect.poll(() => lireScale(page)).toBeGreaterThan(0)
}

/** Un nom de famille que le focus doit révéler, par classe focalisée. */
const ANCRE_FOCUS: Record<string, RegExp> = { Eulipotyphla: /Musaraignes/, Passeriformes: /Mésanges/ }
const MAMMIFERES = ['Animalia', 'Chordata', 'Mammalia']
const OISEAUX = ['Animalia', 'Chordata', 'Aves']
/** Érinacéidés, Musaraignes, Talpidés : la colonne de la capture du porteur. */
const FOCUS_MAMMIFERES = [MAMMIFERES, [...MAMMIFERES, 'Eulipotyphla']]
/** Douze familles de passereaux dans une même colonne. */
const FOCUS_OISEAUX = [OISEAUX, [...OISEAUX, 'Passeriformes']]

/** Label autour duquel on zoome : une famille de la capture du porteur, présente dans les deux fixtures. */
const ANCRE = /Musaraignes|Soricidae/

/** `HALO_DEBUG=1` : écrit les captures analysées dans le dossier de sortie du test. */
function garder(nom: string, b64: string) {
  if (!process.env.HALO_DEBUG) return
  writeFileSync(test.info().outputPath(`${nom}.png`), Buffer.from(b64, 'base64'))
}

async function mesurerLabels(page: Page, nom = 'labels'): Promise<MesureLabels> {
  const avant = await lireTransform(page)
  const b = await capturer(page)
  const a = await capturerGlyphes(page)
  // Les deux captures doivent montrer la MÊME vue, sinon leur comparaison ne mesure rien.
  expect(await lireTransform(page), `${nom} : la vue a bougé entre les deux captures`).toBe(avant)
  garder(`${nom}-halo`, b)
  garder(`${nom}-glyphes`, a)
  return analyserLabels(dec, b, a)
}

function attendreConforme(m: MesureLabels, contexte: string) {
  expect(m.pixelsHalo, `${contexte} : aucun pixel de halo mesuré (aucun label à l'écran ?)`).toBeGreaterThan(50)
  expect(m.debord, `${contexte} : halo démesuré, ${m.debord.toFixed(1)} px de débord (max ${DEBORD_MAX})`).toBeLessThanOrEqual(
    DEBORD_MAX
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// AC1 : débord du halo aux échelles ×0,15, ×1, ×4, ×8, Arbre et Couronne.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('AC1, le halo garde une largeur d’écran à toute échelle', () => {
  test('Arbre, catalogue dense : au cadrage du focus, puis au plancher ×0,15', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await ouvrir(page, CATALOGUE_DENSE, 'tree', CSS_LABELS, FOCUS_OISEAUX)
    const fit = await lireScale(page)
    const auFit = await mesurerLabels(page, 'tree-dense-focus')
    console.log(`[halo] tree dense focus s=${fit.toFixed(3)}`, auFit)
    attendreConforme(auFit, `Arbre au cadrage du focus (${fit.toFixed(2)})`)

    const s = await zoomerA(page, 0.15, /Mésanges/)
    await page.waitForTimeout(1000)
    const plancher = await mesurerLabels(page, 'tree-dense-plancher')
    console.log(`[halo] tree dense s=${s.toFixed(3)}`, plancher)
    attendreConforme(plancher, `Arbre à ×${s.toFixed(2)}`)
  })

  for (const repr of ['tree', 'radial'] as const) {
    test(`${repr}, catalogue compact : ×1, ×4, ×8`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await ouvrir(page, CATALOGUE_COMPACT, repr, CSS_LABELS, repr === 'tree' ? FOCUS_MAMMIFERES : undefined)
      // ⚠️ Le plafond est RELATIF au fit (`max_zoom = 8` fois le fit, story 26-15) : l'Arbre compact
      // cadré à ~0,7 plafonne vers ×5,6. La cible ×8 est donc bornée par le plafond, et c'est ce
      // plafond, le zoom maximal que le visiteur peut atteindre, qui est mesuré.
      let atteint = 0
      for (const cible of [1, 4, 8]) {
        const s = await zoomerA(page, cible, ANCRE)
        await page.waitForTimeout(1000)
        const m = await mesurerLabels(page, `${repr}-x${cible}`)
        console.log(`[halo] ${repr} compact cible=${cible} s=${s.toFixed(3)}`, m)
        attendreConforme(m, `${repr} à ×${s.toFixed(2)}`)
        atteint = Math.max(atteint, s)
      }
      expect(atteint, 'le zoom fort n’a pas été atteint').toBeGreaterThan(4)
    })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// AC2 : scénario dynamique : peint à ×1, molette jusqu'à ×8, captures à +200 ms et +3 s.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('AC2, aucune correction différée après un zoom molette', () => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    for (const repr of ['tree', 'radial'] as const) {
      test(`${repr}, ×1 → ×8, prefers-reduced-motion: ${reducedMotion}`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion })
        await ouvrir(page, CATALOGUE_COMPACT, repr, CSS_LABELS, repr === 'tree' ? FOCUS_MAMMIFERES : undefined)
        await zoomerA(page, 1, ANCRE)
        await page.waitForTimeout(1000)

        const p = await pointDeZoom(page, ANCRE)
        await page.mouse.move(p.x, p.y)
        const s1 = await lireScale(page)
        await page.mouse.wheel(0, -Math.log(8 / s1) / 0.0015)
        const t0 = Date.now()
        await page.waitForTimeout(Math.max(0, 200 - (Date.now() - t0)))
        const b200 = await capturer(page)
        await page.waitForTimeout(Math.max(0, 3000 - (Date.now() - t0)))
        const b3000 = await capturer(page)
        const a = await capturerGlyphes(page)
        garder(`ac2-${repr}-${reducedMotion}-200`, b200)
        garder(`ac2-${repr}-${reducedMotion}-3000`, b3000)
        garder(`ac2-${repr}-${reducedMotion}-glyphes`, a)
        const m200 = await analyserLabels(dec, b200, a)
        const m3000 = await analyserLabels(dec, b3000, a)
        const s = await lireScale(page)
        console.log(`[halo] AC2 ${repr} ${reducedMotion} s=${s.toFixed(3)} +200`, m200, '+3000', m3000)
        // Sans cette assertion, une molette ignorée (ou bornée) donnerait deux captures identiques
        // à ×1 et un test vert qui n'aurait rien observé.
        expect(s / s1, `${repr} : le zoom molette n'a pas eu lieu (${s1.toFixed(3)} → ${s.toFixed(3)})`).toBeGreaterThan(2)
        attendreConforme(m200, `${repr} +200 ms (${reducedMotion})`)
        attendreConforme(m3000, `${repr} +3 s (${reducedMotion})`)
        expect(
          Math.abs(m200.debord - m3000.debord),
          `${repr} : le halo a changé entre +200 ms et +3 s (${m200.debord.toFixed(1)} → ${m3000.debord.toFixed(1)}) : correction différée`
        ).toBeLessThanOrEqual(DERIVE_MAX)
      })
    }
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// AC3 : aucun halo ne recouvre la lettre d'un label voisin.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('AC3, un halo ne mange jamais la lettre voisine', () => {
  test('Arbre dense dézoomé à ×0,3 (colonne de feuilles serrées)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await ouvrir(page, CATALOGUE_DENSE, 'tree', CSS_LABELS, FOCUS_OISEAUX)
    // Sous ×0,76 la police de l'Arbre est plafonnée par la PLACE (19,68 unités pour un pas de 24) :
    // deux lignes voisines ne sont plus séparées que de ~1 px d'écran. Les familles focalisées
    // restent écrites à tout zoom (`dansFocus`).
    const s = await zoomerA(page, 0.3, /Mésanges/)
    await page.waitForTimeout(1000)
    const m = await mesurerLabels(page, 'ac3-dense-x03')
    console.log(`[halo] AC3 dense s=${s.toFixed(3)}`, m)
    expect(m.pixelsGlyphe).toBeGreaterThan(200)
    // Sans halo recoloré (littéral `LABEL_HALO` changé, aucun label), `chevauchement = 0` par
    // construction : le test serait vert sans rien avoir mesuré.
    expect(m.pixelsHalo, 'aucun pixel de halo mesuré').toBeGreaterThan(50)
    expect(m.chevauchement, `${m.chevauchement} pixels de lettre recouverts par le halo d'un voisin`).toBe(0)
  })

  // ⭐ **Le cas qui ROUGIT sur l'ordre de peinture d'origine**, mesuré le 2026-09-29. Au fit, les
  // noms de la Couronne sont assez serrés pour que le halo d'un nom recouvre les lettres de son voisin
  // (94 à 241 pixels selon le moteur et la fixture) ; en deux passes, zéro. Sur l'Arbre, même à
  // ×0,15, l'ancien ordre ne mordait pas (0 à 1 pixel, identique avant et après) : les « Sor ic s » de
  // la capture du porteur venaient de la TAILLE du halo figé, pas de l'ordre. Les deux cas de l'Arbre
  // ci-dessus restent comme verrous de non-régression, ils n'ont jamais été rouges.
  for (const [nom, fixture] of [
    ['dense', CATALOGUE_DENSE],
    ['compact', CATALOGUE_COMPACT],
  ] as const) {
    test(`Couronne ${nom} au fit (noms serrés en frange)`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await ouvrir(page, fixture, 'radial', CSS_LABELS)
      const m = await mesurerLabels(page, `ac3-radial-${nom}`)
      console.log(`[halo] AC3 radial ${nom}`, m)
      expect(m.pixelsGlyphe).toBeGreaterThan(1000)
      expect(m.pixelsHalo, 'aucun pixel de halo mesuré').toBeGreaterThan(50)
      expect(m.chevauchement, `${m.chevauchement} pixels de lettre recouverts par le halo d'un voisin`).toBe(0)
    })
  }

  test('Arbre compact après zoom ×8 (la capture du porteur)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await ouvrir(page, CATALOGUE_COMPACT, 'tree', CSS_LABELS, FOCUS_MAMMIFERES)
    const fit = await lireScale(page)
    const atteint = await zoomerA(page, 8, ANCRE)
    await page.waitForTimeout(1000)
    const m = await mesurerLabels(page, 'ac3-compact-x8')
    console.log(`[halo] AC3 compact ×8 s=${atteint.toFixed(3)}`, m)
    expect(atteint / fit, 'le zoom fort n’a pas eu lieu').toBeGreaterThan(2)
    expect(m.pixelsGlyphe).toBeGreaterThan(200)
    expect(m.pixelsHalo, 'aucun pixel de halo mesuré').toBeGreaterThan(50)
    expect(m.chevauchement, `${m.chevauchement} pixels de lettre recouverts par le halo d'un voisin`).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC4 : contours des 4 autres représentations : même épaisseur écran au fit et au zoom max.
// ─────────────────────────────────────────────────────────────────────────────

test.describe('AC4, les contours ne s’épaississent pas au zoom', () => {
  for (const repr of ['radial', 'icicle', 'sunburst', 'treemap'] as const) {
    test(repr, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await ouvrir(page, CATALOGUE_DENSE, repr, cssContours(repr === 'radial' ? 'radial' : 'pavage'))
      const fit = await lireScale(page)
      const bFit = await capturer(page)
      garder(`ac4-${repr}-fit`, bFit)
      const auFit = await analyserContours(dec, bFit)
      // Zoom sur un TRAIT : au centre du cadre, l'Icicle tombe dans un grand rectangle sans contour
      // et la mesure zoomée serait vide (constaté).
      const box = (await viewportLocator(page).boundingBox())!
      const ancre = auFit.pointTrait ? { x: box.x + auFit.pointTrait.x, y: box.y + auFit.pointTrait.y } : undefined
      const s = await zoomerA(page, fit * 8, ancre)
      await page.waitForTimeout(1000)
      const bZoom = await capturer(page)
      garder(`ac4-${repr}-zoom`, bZoom)
      const zoome = await analyserContours(dec, bZoom)
      console.log(`[halo] AC4 ${repr} fit=${fit.toFixed(3)}`, auFit, `s=${s.toFixed(3)}`, zoome)
      expect(s / fit, 'le zoom n’a pas eu lieu').toBeGreaterThan(4)
      expect(auFit.pixelsTrait).toBeGreaterThan(100)
      expect(zoome.pixelsTrait, 'aucun trait dans la vue zoomée : la mesure ne prouverait rien').toBeGreaterThan(100)
      expect(
        zoome.epaisseur,
        `${repr} : contour de ${auFit.epaisseur} px au fit, ${zoome.epaisseur} px à ×${(s / fit).toFixed(1)}`
      ).toBeLessThanOrEqual(auFit.epaisseur + EPAISSEUR_DERIVE_MAX)
    })
  }
})
