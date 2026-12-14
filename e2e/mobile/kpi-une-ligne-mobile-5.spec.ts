// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Des chiffres clés lisibles, une valeur sur une ligne — story `backlog-mobile-5-kpi-fiches`.
 *
 * ── La règle mesurée ─────────────────────────────────────────────────────────
 * « Une valeur de chiffre clé ne se coupe jamais. Si elle ne tient pas, c'est la rangée qui
 * bouge, pas la police. » Les trois fiches montent la même carte (`src/components/kpi/KpiCard.tsx`).
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 *   - AC2 : à 360 et 390, chaque `[data-kpi-valeur]` tient sur UNE ligne (hauteur rendue au plus
 *     1,5 fois sa `line-height` calculée) et ne déborde pas de sa boîte (`scrollWidth ≤ clientWidth`) ;
 *   - AC3 : `collectOverflowers(page)` nu rend 0 coupable, aux deux largeurs ;
 *   - AC4 : valeurs à 18 px à 390, à 24 px à 768 et 1280 ; icônes rendues à 16 × 16 à 360 ;
 *   - AC5 : quatre cartes de front à 1280, deux par deux à 768.
 *
 * ── Des valeurs longues, exprès ─────────────────────────────────────────────
 * `1 234 567` observations, période `1950–2026`, dernière observation `Septembre 2025` (le mois
 * le plus long). ⚠️ **2025 et non 2026** côté territoire : `filterObservations` écarte l'année en
 * cours (`excludeIncompleteYear`), une ligne 2026 n'atteindrait jamais le KPI (mesuré en T0).
 * « Septembre 2025 » mesure 156 px à 18 px, plus que la moitié d'une rangée à 360 et 390 : c'est
 * le cas où la carte doit passer SEULE sur sa ligne (D4), jamais se couper.
 *
 * ── AC5 sur les MÊMES valeurs longues, et c'est plus fort ─────────────────────
 * AC5 demande quatre cartes de front à 1280 et deux par deux à 768 « avec des valeurs courtes ».
 * Mesuré : même avec 1 234 567 et « Septembre 2025 », les cartes font 287 px de large à 1280 et
 * 332 à 338 px à 768 ; tout tient. Une carte ne grandit qu'avec son contenu, donc ce qui tient
 * avec les valeurs longues tient avec les courtes. Un second chargement par fiche coûterait trois
 * visites au budget de 90 s du projet `mobile` pour une preuve plus faible.
 *
 * ── Ce que cette spec ne prouve PAS ─────────────────────────────────────────
 * Le mode KPI épinglé du territoire (capture 9) : sans base, `kpi_placement` est vide, donc
 * toujours `'flux'`. Le composant est le même ; le gate visuel AC9 couvre le reste.
 * La fiche territoire mesurée est la ZNIEFF mockée du harnais (`ROUTES_VISITEUR`), et non une
 * commune : même `KpiCards`, même bandeau, seuls les mocks existants sont réutilisés.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../helpers/mock-api'
import {
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
} from '../fiches-especes/fixtures'

test.describe.configure({ timeout: 150_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

const ATTENTE_MS = 25_000
const ESPECE = FIXTURES_ESPECES.vulpesVulpes
const TAXON = FIXTURES_TAXONS_SUPRA.mammalia
const TYPE_TERRITOIRE = 'znieff'

/** Valeurs longues d'AC2 (fiches espèce et taxon). */
const STATS_LONGUES = { nbObs: 1_234_567, anMin: 1950, anMax: 2026 }

interface Fiche {
  nom: string
  /** Mocks aux valeurs longues + `goto` + attente des quatre valeurs. */
  charger(page: Page): Promise<void>
}

async function attendreValeurs(page: Page): Promise<void> {
  await page.locator('[data-kpi-valeur]').nth(3).waitFor({ state: 'attached', timeout: ATTENTE_MS })
}

const FICHES: readonly Fiche[] = [
  {
    nom: 'fiche espèce',
    async charger(page) {
      await withFicheBypass(page)
      await mockEspeceClientAPIs(page, ESPECE.cdRef, { espece: ESPECE, stats: STATS_LONGUES })
      await page.goto(`/espece/${ESPECE.cdRef}`)
      await page.waitForLoadState('domcontentloaded')
      if (page.url().includes('/acces')) return
      await attendreValeurs(page)
    },
  },
  {
    nom: 'fiche taxon supra',
    async charger(page) {
      await withFicheBypass(page)
      await mockTaxonClientAPIs(page, TAXON.rang, TAXON.cdRef, {
        stats: { ...STATS_LONGUES, nbEspeces: 2 },
      })
      await page.goto(`/taxon/${TAXON.rang}/${TAXON.cdRef}`)
      await page.waitForLoadState('domcontentloaded')
      if (page.url().includes('/acces')) return
      await attendreValeurs(page)
    },
  },
  {
    nom: 'fiche territoire',
    async charger(page) {
      await mockTerritoireAPIs(page, TYPE_TERRITOIRE, MOCK_ZONE_CODE)
      // Enregistrée APRÈS `mockTerritoireAPIs` : Playwright essaie les routes de la plus
      // récente à la plus ancienne, celle-ci l'emporte sur `MOCK_SYNTHESE`.
      await page.route(
        (u) => {
          const url = new URL(u)
          return url.pathname.replace(/\/$/, '') === '/api/territoires/synthese' && url.searchParams.get('code') === MOCK_ZONE_CODE
        },
        (r) =>
          r.fulfill({
            json: [
              { 'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2025, 'Mois Obs': 9, 'Cd Ref': '4001', 'Nb Obs': 1_234_567 },
              { 'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2022, 'Mois Obs': 3, 'Cd Ref': '4002', 'Nb Obs': 30 },
            ],
          }),
      )
      await page.goto(`/territoire/${TYPE_TERRITOIRE}/${MOCK_ZONE_CODE}`)
      await page.waitForLoadState('domcontentloaded')
      if (page.url().includes('/acces')) return
      await page.getByText(MOCK_ZONE_NOM).first().waitFor({ state: 'attached', timeout: ATTENTE_MS })
      await attendreValeurs(page)
    },
  },
]

interface MesureValeur {
  texte: string
  hauteur: number
  lineHeight: number
  scrollWidth: number
  clientWidth: number
  largeurCarte: number
  taillePolice: number
  icone: { largeur: number; hauteur: number } | null
  hautCarte: number
}

/** Fonction sérialisée par Playwright : aucune fermeture, tout vient du DOM. */
function mesurerValeursDansLaPage(): MesureValeur[] {
  return Array.from(document.querySelectorAll('[data-kpi-valeur]'))
    .filter((v) => v.closest('.modern-card') && (v as HTMLElement).offsetParent !== null)
    .filter((v) => !v.closest('header'))
    .map((v) => {
      const el = v as HTMLElement
      const cs = getComputedStyle(el)
      const carte = el.parentElement!
      const svg = carte.querySelector('svg')
      const rs = svg?.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      return {
        texte: (el.textContent ?? '').replace(/\s/g, ' '),
        hauteur: Math.round(r.height * 100) / 100,
        lineHeight: parseFloat(cs.lineHeight),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        largeurCarte: Math.round(carte.getBoundingClientRect().width * 100) / 100,
        taillePolice: parseFloat(cs.fontSize),
        icone: rs ? { largeur: Math.round(rs.width * 100) / 100, hauteur: Math.round(rs.height * 100) / 100 } : null,
        hautCarte: Math.round(carte.getBoundingClientRect().top),
      }
    })
}

async function mesurer(page: Page, contexte: string): Promise<MesureValeur[]> {
  // Deux cadres d'animation : le reflow du `setViewportSize` est appliqué avant la mesure.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const m = await page.evaluate(mesurerValeursDansLaPage)
  expect(m, `${contexte} : quatre [data-kpi-valeur] visibles attendues, ${m.length} trouvées`).toHaveLength(4)
  return m
}

const decrire = (v: MesureValeur) =>
  `« ${v.texte} » : hauteur ${v.hauteur} px, line-height ${v.lineHeight} px, ` +
  `scrollWidth ${v.scrollWidth} / clientWidth ${v.clientWidth}, carte ${v.largeurCarte} px, police ${v.taillePolice} px`

/** Nombre de rangées occupées par les cartes (hauts distincts). */
const rangees = (m: MesureValeur[]) => new Set(m.map((v) => v.hautCarte)).size

for (const fiche of FICHES) {
  test.describe(`mobile-5 · ${fiche.nom}`, () => {
    test('une valeur sur une ligne, rien ne déborde, échelle 18/24, icônes 16 px, grille à 768 et 1280 (AC2 à AC5)', async ({ page }) => {
      test.skip(!process.env.OBS_E2E_BYPASS_SECRET && fiche.nom !== 'fiche territoire', 'OBS_E2E_BYPASS_SECRET absent : garde SSR des fiches')
      await fiche.charger(page)
      if (await skipIfAccessGateActive(page)) return

      for (const largeur of [390, 360]) {
        await page.setViewportSize({ width: largeur, height: 844 })
        const contexte = `${fiche.nom} à ${largeur}`
        const m = await mesurer(page, contexte)

        const coupees = m.filter((v) => v.hauteur > 1.5 * v.lineHeight || v.scrollWidth > v.clientWidth)
        expect(coupees, `${contexte} : valeur coupée ou débordante (AC2)\n` + coupees.map(decrire).join('\n')).toEqual([])

        const coupables = await collectOverflowers(page)
        expect(coupables, formaterCoupables(coupables, contexte)).toEqual([])

        if (largeur === 390) {
          expect(m.map((v) => v.taillePolice), `${contexte} : police des valeurs (AC4)\n` + m.map(decrire).join('\n')).toEqual([18, 18, 18, 18])
        }
        if (largeur === 360) {
          const icones = m.map((v) => v.icone)
          expect(icones, `${contexte} : icônes rendues à 16 × 16, jamais écrasées (AC4)`).toEqual(
            Array(4).fill({ largeur: 16, hauteur: 16 }),
          )
        }
      }

      for (const largeur of [768, 1280]) {
        await page.setViewportSize({ width: largeur, height: 900 })
        const m = await mesurer(page, `${fiche.nom} à ${largeur}`)
        expect(m.map((v) => v.taillePolice), `${fiche.nom} à ${largeur} : police des valeurs (AC4)`).toEqual([24, 24, 24, 24])
        const coupees = m.filter((v) => v.hauteur > 1.5 * v.lineHeight || v.scrollWidth > v.clientWidth)
        expect(coupees, `${fiche.nom} à ${largeur} : valeur coupée (AC2)\n` + coupees.map(decrire).join('\n')).toEqual([])
              // AC5 : la rangée garde sa forme de grille quand tout tient. Mesuré sur les valeurs
        // LONGUES, c'est une preuve plus forte que sur des valeurs courtes : une carte ne grandit
        // qu'avec son contenu, ce qui tient à 1 234 567 et « Septembre 2025 » tient à 42.
        const attendues = largeur === 1280 ? 1 : 2
        expect(rangees(m), `${fiche.nom} à ${largeur} : ${attendues === 1 ? 'quatre cartes de front' : 'deux par deux'} (AC5)\n` + m.map(decrire).join('\n')).toBe(attendues)
      }
    })

  })
}
