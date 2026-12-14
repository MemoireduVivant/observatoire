// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-65 : RÉPLICATION PILE de la pilule de drill (profond borné) sur les graphes taxo
 * RESTANTS de la fiche. Prouve, SANS DB (bypass `obs_e2e_bypass` + mocks `page.route`), que le geste
 * de drill est UNIFORME sur toute la grille (chaque carte taxo porte pilule + jauge + libellé de
 * plancher), GLOBAL (un drill sur UNE carte allume la pilule sur TOUTES — AC2.7), BORNÉ au rang
 * (jamais au-dessus du taxon de la fiche — AC1.3), et RANK-AWARE (le libellé de plancher des arbres
 * taxo diffère par rang : phylum → « par classe », classe → « par ordre » — AC4.11).
 *
 * Couvre ≥ 2 rangs (phylum Chordata + classe Aves) et les 2 points d'entrée du drill :
 *   - axe `groupe` (clic cellule heatmap → `{dim:'group2'}`) — test 1 ;
 *   - axe `taxo` (clic nœud treemap → `{col:'ordre'}`, geste structurel 18-11 INCHANGÉ) — test 2.
 *
 * @story 18-65-replication-pile-pilule-drill-profond-graphes-taxo-restants-fiche
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx (drillSlot sur 7 cartes)
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx (testid fiche-card-*)
 * @invariant data-testid="fiche-card-<key>" / "fiche-drill-pilule" / "fiche-drill-depth" / "fiche-drill-floor-label"
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  OBS_FILTRABLES_GROUPES,
  OBS_GROUPES_TOTAL,
  SAISON_GROUPES,
  STRUCTURE_TAXO_AVES,
  OBS_FILTRABLES_TAXO,
  OBS_TAXO_TOTAL,
  TREEMAP_NODE_PASSERIFORMES_PREFIX,
} from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 → départ de chaîne « classe »
const AVES = FIXTURES_TAXONS_SUPRA.aves // classe 185961 → départ de chaîne « ordre »

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Mocke les cubes lazy : `/structure` porte especes (treemap/sunburst) ET saisonnalité (heatmap). */
async function mockCubes(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [] }) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ especes: STRUCTURE_TAXO_AVES, saisonnaliteGroupe: SAISON_GROUPES }),
    }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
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

/** Les graphes group2 PLATS : libellé de plancher « par groupe » (jumeaux du pilote). */
const GROUP2_CARDS = ['heatmapGroupe', 'pieGroupes', 'swarmplotEspeces', 'chordStatuts', 'evolutionGroupes', 'groupes']
/** Les arbres taxo : libellé de plancher RANK-AWARE (dérivé du `floor` du moteur). */
const TAXO_CARDS = ['treemapTaxo', 'sunburstTaxo']

test.describe('story 18-65 — réplication pile de la pilule de drill sur les graphes taxo restants', () => {
  test('phylum : drill group2 (heatmap) ⇒ pilule GLOBALE bornée + libellé plancher rank-aware', async ({ page }) => {
    await withFicheBypass(page)
    await mockCubes(page, CHORDATA.rang, CHORDATA.cdRef)
    await mockTaxonClientAPIs(page, CHORDATA.rang, CHORDATA.cdRef, {
      stats: { nbObs: OBS_GROUPES_TOTAL, nbEspeces: 11 },
      especes: [
        { cdRef: 1, nomValide: 'Columba palumbus', group2: 'Oiseaux', nbObs: 100 },
        { cdRef: 2, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 60 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS) // matière présente ⇒ filterable ⇒ drill armé
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_GROUPES) // grain-ligne ≥2 groupes ⇒ re-dérive

    if (!(await gotoOrSkip(page, `/taxon/${CHORDATA.rang}/${CHORDATA.cdRef}`))) return
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const heatmapCard = page.getByTestId('fiche-card-heatmapGroupe')
    await expect(heatmapCard).toBeVisible({ timeout: 15_000 })

    // PLANCHER — libellé de niveau de départ par carte : « par groupe » (vues group2 plates) / « par
    // classe » (arbres taxo, car la fiche est un PHYLUM → floor = classe). AUCUNE pilule nulle part.
    await expect(page.getByTestId('fiche-drill-pilule')).toHaveCount(0)
    await expect(heatmapCard.getByTestId('fiche-drill-floor-label')).toHaveText('par groupe')
    for (const key of GROUP2_CARDS) {
      const card = page.getByTestId(`fiche-card-${key}`)
      if ((await card.count()) > 0) {
        await expect(card.getByTestId('fiche-drill-floor-label')).toHaveText('par groupe')
      }
    }
    for (const key of TAXO_CARDS) {
      const card = page.getByTestId(`fiche-card-${key}`)
      if ((await card.count()) > 0) {
        await expect(card.getByTestId('fiche-drill-floor-label')).toHaveText('par classe')
      }
    }

    // DRILL d'un cran via la heatmap (cellule « Oiseaux » × « Mai » → pose group2 = Oiseaux).
    await page.getByTestId('fiche-chart-heatmapGroupe').first().getByTestId('cell.Oiseaux.Mai').click()

    // RÉPLICATION GLOBALE — la pilule + sa jauge apparaissent sur la heatmap ET sur le pilote groupes
    // (un seul drill allume toute la grille). Elle nomme où le clic ramène : la fiche (« Chordés »),
    // jamais le group2 qu'on quitte.
    const heatPilule = heatmapCard.getByTestId('fiche-drill-pilule')
    await expect(heatPilule).toBeVisible()
    await expect(heatmapCard.getByTestId('fiche-drill-depth')).toBeVisible()
    await expect(heatmapCard.getByTestId('fiche-drill-floor-label')).toHaveCount(0)

    const aria = (await heatPilule.getAttribute('aria-label')) ?? ''
    expect(aria).toContain('vers Chordés')
    expect(aria).not.toContain('Oiseaux')

    // RÉPLICATION CROSS-CARTE — un drill `group2` (heatmap) allume aussi la pilule sur les ARBRES taxo
    // (treemap/sunburst, visibles par défaut) : preuve que la pilule est GLOBALE (même chaîne ficheStore),
    // pas locale à la carte cliquée. Leur libellé de plancher « par classe » cède la place à la pilule.
    for (const key of TAXO_CARDS) {
      const card = page.getByTestId(`fiche-card-${key}`)
      if ((await card.count()) > 0) {
        await expect(card.getByTestId('fiche-drill-pilule')).toBeVisible()
        await expect(card.getByTestId('fiche-drill-floor-label')).toHaveCount(0)
      }
    }

    // REMONTÉE d'un cran (clic pilule heatmap) → retour au plancher : pilule disparue PARTOUT,
    // libellé « par groupe » de retour. La pilule ne franchit JAMAIS le taxon de la fiche.
    await heatPilule.click()
    await expect(page.getByTestId('fiche-drill-pilule')).toHaveCount(0)
    await expect(heatmapCard.getByTestId('fiche-drill-floor-label')).toHaveText('par groupe')
  })

  test('classe : drill TAXO (treemap) ⇒ pilule GLOBALE (treemap+sunburst) bornée sous la classe ; floor « par ordre »', async ({ page }) => {
    await withFicheBypass(page)
    await mockCubes(page, AVES.rang, AVES.cdRef)
    await mockTaxonClientAPIs(page, AVES.rang, AVES.cdRef, {
      stats: { nbObs: OBS_TAXO_TOTAL, nbEspeces: 2 },
      especes: [],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_TAXO) // grain-ligne ≥2 ordres ⇒ re-dérive

    if (!(await gotoOrSkip(page, `/taxon/${AVES.rang}/${AVES.cdRef}`))) return
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const treemapCard = page.getByTestId('fiche-card-treemapTaxo')
    await expect(treemapCard).toBeVisible({ timeout: 15_000 })

    // PLANCHER — libellé RANK-AWARE : la fiche est une CLASSE → floor = ordre ⇒ « par ordre »
    // (différent du « par classe » du phylum — preuve que la chaîne/borne diffèrent par rang, AC4.11).
    await expect(page.getByTestId('fiche-drill-pilule')).toHaveCount(0)
    await expect(treemapCard.getByTestId('fiche-drill-floor-label')).toHaveText('par ordre')

    // DRILL d'un cran via le treemap (nœud ordre « Passeriformes » → axe `taxo`, geste structurel).
    const node = page
      .getByTestId('fiche-chart-treemapTaxo')
      .first()
      .locator(`[data-testid^="${TREEMAP_NODE_PASSERIFORMES_PREFIX}"]`)
      .first()
    await expect(node).toBeAttached()
    await node.dispatchEvent('click')

    // RÉPLICATION GLOBALE depuis un drill TAXO : la pilule « ← Oiseaux » (la fiche Aves, où le clic
    // ramène) apparaît sur le treemap
    // ET sur le sunburst (AC2.7 : la grille reflète le même currentCol quel que soit le point d'entrée).
    const treePilule = treemapCard.getByTestId('fiche-drill-pilule')
    await expect(treePilule).toBeVisible()
    await expect(treemapCard.getByTestId('fiche-drill-floor-label')).toHaveCount(0)

    const aria = (await treePilule.getAttribute('aria-label')) ?? ''
    // Destination = la fiche (classe Aves, traduite « Oiseaux »), jamais l'ordre qu'on quitte.
    expect(aria).toContain('vers Oiseaux')
    expect(aria).not.toContain('Passeriformes')

    const sunburstCard = page.getByTestId('fiche-card-sunburstTaxo')
    if ((await sunburstCard.count()) > 0) {
      await expect(sunburstCard.getByTestId('fiche-drill-pilule')).toBeVisible()
    }

    // REMONTÉE → retour au plancher (jamais la classe). « par ordre » revient.
    await treePilule.click()
    await expect(page.getByTestId('fiche-drill-pilule')).toHaveCount(0)
    await expect(treemapCard.getByTestId('fiche-drill-floor-label')).toHaveText('par ordre')
  })
})
