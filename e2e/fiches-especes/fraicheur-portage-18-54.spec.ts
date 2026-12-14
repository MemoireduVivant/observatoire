// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — RE-TRAVAIL de parité de « Fraîcheur des connaissances » (`funnelFraicheur`/`FunnelFraicheur`)
 * en fiche taxon (story 18-54, AC3/AC9). Sans DB : `withFicheBypass` + mocks `page.route`.
 *
 * Le funnel était DÉJÀ porté en 16-8 mais en sémantique OBSERVATIONS-volume STATIQUE (display-only,
 * jamais re-dérivé). Cette story le bascule à la PARITÉ territoire : cohortes d'ESPÈCES DISTINCTES
 * re-dérivées du grain-ligne (17-2), réactives aux filtres NON-année. Verrouille le CONTRAT OBSERVABLE
 * robuste du re-travail :
 *  - opt-in fiche (`defaultVisible:false`) : la carte est ÉNUMÉRABLE au chipset (« Afficher … »), pas
 *    au seed de montage ; PAS de gate de rang (`minRang` absent → visible à tous les rangs supra) ;
 *  - servi (grain présent) ⇒ la carte se rend avec données (cohortes espèces), PAS « Aucune donnée » ;
 *  - AC3/AC7 : poser un filtre NON-année (axe `taxo` « Affiner sous… ») fait APPARAÎTRE le chip
 *    entonnoir SUR la carte funnel (preuve que la carte est AFFECTÉE = re-dérivée — fin du stub statique).
 *
 * La re-dérivation NUMÉRIQUE des 4 étages (especes distinctes par fenêtre, byte-identité territoire) +
 * le piège #1 incomplete-year + l'axe année neutralisé sont couverts par les tests UNITAIRES
 * (`fraicheurFromRows` + binding « servi vs dégradé ») : cibler les segments d'un funnel Nivo SVG en
 * headless est fragile, on ne le rejoue pas ici (parité avec les autres specs de cubes — 18-47/18-53).
 *
 * @story 18-54-port-funnel-fraicheur-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route, type Locator } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs, mockCubeStatutsSentinelle } from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  OBS_FILTRABLES_CANIDAE,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
} from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214 (pas de minRang ⇒ funnel visible)
const FUNNEL_LABEL = 'Fraîcheur des connaissances'

/** Carte funnel = `modern-card` ANCÊTRE du conteneur de chart (scope robuste via le testid, pas le SVG Nivo). */
const funnelCard = (page: Page): Locator =>
  page.locator('.modern-card').filter({ has: page.getByTestId('fiche-chart-funnelFraicheur') })
/** Chip entonnoir « Taxon » DANS la carte funnel (bouton de retrait, présent en DOM dès qu'un axe taxo affecte). */
const funnelTaxoChip = (page: Page): Locator =>
  funnelCard(page).getByRole('button', { name: /Supprimer le filtre.*Taxon/i })

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Mocke `/structure` VIDE (cube composition) — résout déterministe ⇒ le compose se stabilise (pas de
 * « saut » du toggle opt-in, leçon ④). Le funnel n'en dépend PAS (repli = payload `/annuel`). */
async function mockEmptyStructure(page: Page, rang: string, cdRef: number): Promise<void> {
  await page.route((url) => samePath(url, `/api/taxons/${rang}/${cdRef}/structure`), (r: Route) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [], saisonnaliteGroupe: [] }) }),
  )
}

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

test.describe('18-54 — funnelFraicheur re-travaillé à parité espèces (opt-in + servi + re-dérivation)', () => {
  test('FAMILLE (Canidae) : chip opt-in → toggle ON → carte rendue avec données ; filtre taxo ⇒ chip entonnoir (AC3/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // annuel non vide : repli verbatim observations utilisable ; grain présent ⇒ chemin SERVI (especes).
      stats: { nbObs: 500, pheno: PHENO_CROSS, annuel: [{ an_obs: 2023, nb_obs: 500, nb_especes: 2 }] },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150, lrCode: 'VU', protege: true },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE) // grain-ligne ⇒ re-dérivation espèces servie
    await mockEmptyStructure(page, TAX.rang, TAX.cdRef) // cube composition résolu ⇒ compose stabilisé
    // Cube de statuts au-dessus du seuil de masse : compose la sentinelle attendue plus bas.
    await mockCubeStatutsSentinelle(page, TAX.rang, TAX.cdRef)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE (anti-saut C.4 / leçon ④ 18-47/18-53 : `ficheComposeStatsOrder`
    // s'exécute une fois TOUS les cubes arrivés — statuts en dernier ; toggler une carte opt-in AVANT
    // ferait « sauter »/réinitialiser le toggle). Sentinelle : la DERNIÈRE carte statuts par défaut.
    await expect(page.getByRole('heading', { name: 'Statuts réglementaires' })).toBeVisible({ timeout: 15_000 })

    // opt-in (`defaultVisible:false` en fiche) ⇒ chip inactif « Afficher … », visible à rang FAMILLE
    // (pas de `minRang` — décision H). Toggle ON → la carte (titre = libellé territoire) se rend.
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${FUNNEL_LABEL}` })
    await expect(toggleOn).toBeVisible()
    await toggleOn.click()

    await expect(page.getByRole('heading', { name: FUNNEL_LABEL })).toBeVisible()
    const chart = page.getByTestId('fiche-chart-funnelFraicheur')
    await expect(chart).toBeVisible()
    // grain Canidae (2 espèces, 2023) ⇒ cohortes espèces non vides ⇒ PAS de repli « Aucune donnée ».
    await expect(chart.getByText('Aucune donnée', { exact: false })).toHaveCount(0)

    // AC3/AC7 — preuve de re-dérivation : à l'état non filtré la carte funnel NE porte PAS de chip
    // « Taxon » ; poser l'axe taxo (NON-année) « Vulpes vulpes » fait APPARAÎTRE le chip P7 SUR la carte
    // funnel (la carte est AFFECTÉE = re-dérivée — le stub 16-8 statique n'aurait JAMAIS porté de chip).
    // L'axe année resterait neutralisé : on prouve ici l'effet d'un axe non-année, cœur du re-travail.
    await expect(funnelTaxoChip(page)).toHaveCount(0)

    const affiner = page.getByTestId('fiche-affiner-taxo')
    await expect(affiner).toBeVisible({ timeout: 15_000 })
    await affiner.getByRole('radio', { name: 'Vulpes vulpes' }).check({ force: true })

    await expect(funnelTaxoChip(page)).toHaveCount(1)

    // Réversibilité : retirer l'affinage retire le chip « Taxon » de la carte funnel.
    await page.getByRole('button', { name: "Retirer l'affinage Vulpes vulpes" }).click()
    await expect(funnelTaxoChip(page)).toHaveCount(0)
  })
})
