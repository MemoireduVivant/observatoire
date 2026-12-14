// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-64 : PILULE DE DRILL mono-cran + jauge sur le graphe pilote « Groupes
 * taxonomiques » (`groupes`), borné au rang de la fiche.
 *
 * PROUVE le geste complet SANS DB (bypass `obs_e2e_bypass` + mocks `page.route`), sur une fiche
 * PHYLUM (Chordata — `groupes` y est visible, gate `minRang:'phylum'`) :
 *   - PLANCHER : aucune pilule, libellé de niveau de départ « par groupe » (ADR-18D-06/AC3) ;
 *   - DRILL d'un cran (on pose `group2` via une cellule de la heatmap « Saisonnalité par groupe »
 *     — MÊME axe store `groupe` partagé, cellule `data-testid` robuste ; le clic-bulle Nivo direct
 *     est fragile et couvert en unitaire, cf. spec 18-47) → la `<DrillPilule>` + sa jauge
 *     apparaissent sur la carte `groupes` ;
 *   - BORNE NON NÉGOCIABLE (AC2/AC9) : la pilule porte la valeur du group2 (« Oiseaux »), JAMAIS
 *     le taxon de la fiche (Chordata/Chordés) ni un rang supérieur ; une SEULE pilule (mono-cran,
 *     pas de pile) ;
 *   - clic pilule → remontée d'un cran → retour au plancher → la pilule DISPARAÎT, le libellé
 *     « par groupe » revient (la pilule ne permet jamais de franchir le taxon de la fiche).
 *
 * @story 18-64-drill-pilule-pilote-groupes-fiche
 * @invariant data-testid="fiche-drill-pilule" / "fiche-drill-depth" / "fiche-drill-floor-label"
 * @invariant heatmap cells `cell.<groupe>.<mois>` (axe `groupe` partagé avec le pilote)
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
} from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 → gate minRang:'phylum' franchi
const GROUPES_LABEL = 'Groupes taxonomiques'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** 6 espèces NT (≥ gate masse `bumpStatutsLR`) → la carte statuts par défaut « Évolution des listes
 *  rouges » se rend et sert de SENTINELLE de compose (parité clip-bump 18-13). */
const STATUTS_NT = {
  especes: Array.from({ length: 6 }, (_, i) => ({
    cd_ref: String(1000 + i),
    group2_inpn: 'Oiseaux',
    lrCode: 'NT',
    protege: false,
    znieff: false,
    annees: [1985, 1995, 2005, 2020].map((an_obs) => ({ an_obs, nb_obs: 10 })),
  })),
}

/**
 * Mocke les cubes lazy taxon (parité clip-bump 18-13) : `/statuts` avec données (sentinelle
 * `bumpStatutsLR`), `/structure` avec `saisonnaliteGroupe` (≥ 2 groupes → heatmap cliquable +
 * bulle `groupes`), `/journalier` vide. ⚠️ On mocke `/statuts` (vs unmocked en CI) pour que le
 * cube SETTLE vite en local (un `/statuts` non mocké pend sur la DB → la compose ne se déclenche pas).
 */
async function mockTaxonCubes(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUTS_NT) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ especes: [], saisonnaliteGroupe: SAISON_GROUPES }),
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

test.describe('story 18-64 — pilule de drill (pilote groupes, bornée au rang fiche)', () => {
  test('plancher → drill group2 → pilule + jauge → remontée → plancher (borne respectée)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubes(page, CHORDATA.rang, CHORDATA.cdRef)
    await mockTaxonClientAPIs(page, CHORDATA.rang, CHORDATA.cdRef, {
      stats: { nbObs: OBS_GROUPES_TOTAL, nbEspeces: 11 },
      // ≥ 2 group2 distincts ⇒ gate cardinalité runtime de `groupes` franchi (parité spec 18-47).
      especes: [
        { cdRef: 1, nomValide: 'Columba palumbus', group2: 'Oiseaux', nbObs: 100 },
        { cdRef: 2, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 60 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS) // matière présente ⇒ filterable=true (drill armé)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_GROUPES) // grain-ligne ≥2 groupes ⇒ re-dérive

    if (!(await gotoOrSkip(page, `/taxon/${CHORDATA.rang}/${CHORDATA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // Attendre la COMPOSITION FINALE (anti-saut C.4 : sentinelle carte statuts par défaut) avant de
    // toggler `groupes` (hors-défaut) — sinon le toggle « sauterait » à la recompose.
    await expect(page.getByRole('heading', { name: 'Évolution des listes rouges' })).toBeVisible({ timeout: 15_000 })

    // `groupes` est `defaultVisible:false` au registre, mais l'admin par tenant peut le rendre
    // visible par défaut. Toggle ON SEULEMENT s'il est masqué (chip « Afficher … » présent) —
    // robuste quel que soit le défaut d'affichage de l'instance.
    const showGroupes = chipset.getByRole('button', { name: `Afficher ${GROUPES_LABEL}` })
    if ((await showGroupes.count()) > 0) await showGroupes.click()
    await expect(page.getByRole('heading', { name: GROUPES_LABEL })).toBeVisible()

    const groupesChart = page.getByTestId('fiche-chart-groupes')
    await expect(groupesChart).toBeVisible()

    // story 18-65 — pilule/jauge/libellé sont désormais rendus sur les 7 graphes taxo (réplication
    // pile du pilote). On SCOPE les assertions à la carte `groupes` (`fiche-card-groupes` enveloppe
    // titre + chart) — sinon les sélecteurs globaux résoudraient en multi-match (heatmap, etc.).
    const groupesCard = page.getByTestId('fiche-card-groupes')
    const pilule = groupesCard.getByTestId('fiche-drill-pilule')
    const floorLabel = groupesCard.getByTestId('fiche-drill-floor-label')

    // PLANCHER (AC3/ADR-18D-06) — aucune pilule ; libellé de niveau de départ « par groupe ».
    await expect(pilule).toHaveCount(0)
    await expect(floorLabel).toBeVisible()
    await expect(floorLabel).toHaveText('par groupe')

    // DRILL d'un cran — on pose `group2` (« Oiseaux ») via la heatmap (axe `groupe` partagé).
    const heatmap = page.getByTestId('fiche-chart-heatmapGroupe').first()
    await expect(heatmap).toBeVisible({ timeout: 15_000 })
    await heatmap.getByTestId('cell.Oiseaux.Mai').click()

    // La pilule + sa jauge apparaissent sur la carte `groupes` ; le libellé de départ disparaît.
    await expect(pilule).toBeVisible()
    await expect(groupesCard.getByTestId('fiche-drill-depth')).toBeVisible()
    await expect(floorLabel).toHaveCount(0)

    // BORNE (AC2/AC9) : UNE SEULE pilule (mono-cran, pas de pile). Elle nomme le niveau où le clic
    // RAMÈNE : un seul cran posé, c'est le taxon de la fiche (« Chordés »), jamais le group2 qu'on
    // quitte, jamais un rang au-dessus de la fiche.
    await expect(pilule).toHaveCount(1)
    const label = (await pilule.getAttribute('aria-label')) ?? ''
    expect(label).toContain('vers Chordés')
    expect(label).not.toContain('Oiseaux')
    expect(label).not.toContain('Animaux')
    expect(label.toLowerCase()).not.toContain('animalia')

    // REMONTÉE d'un cran (clic pilule) → retour au plancher : la pilule disparaît, « par groupe » revient.
    // La pilule ne propose JAMAIS de franchir le taxon de la fiche (au plancher, plus aucune pilule).
    await pilule.click()
    await expect(pilule).toHaveCount(0)
    await expect(floorLabel).toBeVisible()
    await expect(floorLabel).toHaveText('par groupe')
  })
})
