// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — portage de « Groupes × Statuts LR » (`chordStatuts`/`ChordGroupesStatuts`) en fiche taxon
 * (story 18-52, AC7/AC9/AC11). Sans DB : `withFicheBypass` + mocks `page.route` des DEUX cubes
 * consommés (`/statuts` = donnée group2×LR + repli verbatim ; `/structure` = `saisonnaliteGroupe`
 * pour le gate de cardinalité group2).
 *
 * Verrouille le CONTRAT OBSERVABLE robuste du portage (PREMIER chart à DEUX axes possédés + DOUBLE
 * gate) :
 *  - AC7 : gate de rang `minRang:'phylum'` — la visu est ÉNUMÉRABLE au chipset + RENDABLE sur une
 *    fiche de rang ≥ phylum (ici PHYLUM Chordata, ≥ 2 group2 + ≥ 1 statut LR), et ABSENTE sur une
 *    fiche de rang CLASSE (Mammalia) où le gate de rang la masque ;
 *  - AC9 : DOUBLE gate — cardinalité group2 ≥ 2 (`/structure`) ET ≥ 1 statut LR (`/statuts`) → le
 *    chord s'affiche (repli verbatim du cube `/statuts`), PAS « Aucune donnée de liste rouge ».
 *
 * Le chord re-dérive du grain-ligne quand un filtre est posé (deux axes possédés `groupe`+`listeRouge`
 * NEUTRALISÉS), sinon sert le cube `/statuts` verbatim. Le clic arc groupe → cross-filtre `groupe`
 * (`{dim:'group2'}`), arc LR → `listeRouge` (`{dim:'redListCategory'}`), ruban → les deux, et le
 * grisage P6 double sont couverts par les tests UNITAIRES (`ChordGroupesStatutsPresentation`
 * `onSelect`/`activeGroupe`/`activeLR` + binding `promotedSelect('chordStatuts', true)` + contrat de
 * parité G2) : cibler un clic sur un arc SVG Nivo en headless est fragile, on ne le rejoue pas ici
 * (parité specs `groupes`/`swarmplotEspeces`/`scatterRichesse`).
 *
 * @story 18-52-port-chord-groupes-statuts-fiche-taxon
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @invariant data-testid="fiche-stats-toggle" (chipset) · titre carte = libellé territoire
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const CHORDATA = FIXTURES_TAXONS_SUPRA.chordata // phylum 185694 (rang ≥ phylum → gate passe)
const MAMMALIA = FIXTURES_TAXONS_SUPRA.mammalia // classe 186206 (gate minRang:'phylum' → masquée)

const CHORD_LABEL = 'Groupes × Statuts LR'

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

/** Cube `/structure` Chordata : `saisonnaliteGroupe` à 2 group2 distincts → cardinalité group2 ≥ 2 OK. */
const STRUCTURE_CHORDATA = {
  especes: [
    { cd_ref: '1', nom_valide: 'Vulpes vulpes', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '2', nom_valide: 'Turdus merula', nom_vern: 'Merle noir', group2_inpn: 'Oiseaux', famille: 'Turdidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2022, nb_obs: 60 }] },
  ],
  saisonnaliteGroupe: [
    { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 100 },
    { mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 60 },
  ],
}

/** Cube `/statuts` Chordata : 2 group2 distincts portant des codes LR (≥ 1 menace ⇒ hasLRData + hasStatuts). */
const STATUTS_CHORDATA = {
  especes: [
    { cd_ref: '1', group2_inpn: 'Mammifères', lrCode: 'VU', protege: false, znieff: false, annees: [{ an_obs: 2022, nb_obs: 100 }] },
    { cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2022, nb_obs: 60 }] },
  ],
}

async function mockCube(page: Page, rang: string, cdRef: number, cube: 'structure' | 'statuts', payload: unknown): Promise<void> {
  await page.route((url) => samePath(url, `/api/taxons/${rang}/${cdRef}/${cube}`), (r: Route) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) }),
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

test.describe('18-52 — chordStatuts porté en fiche taxon (gate de rang + double gate + rendu)', () => {
  test('PHYLUM (Chordata) : chip présent → toggle ON → le chord se rend avec données (AC7/AC9)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, CHORDATA.rang, CHORDATA.cdRef, {
      stats: { nbObs: 160, nbEspeces: 2 },
      especes: [
        { cdRef: 1, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 100 },
        { cdRef: 2, nomValide: 'Turdus merula', group2: 'Oiseaux', nbObs: 60 },
      ],
    })
    await mockCube(page, CHORDATA.rang, CHORDATA.cdRef, 'structure', STRUCTURE_CHORDATA)
    await mockCube(page, CHORDATA.rang, CHORDATA.cdRef, 'statuts', STATUTS_CHORDATA)
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${CHORDATA.rang}/${CHORDATA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // ⚠️ Attendre la COMPOSITION FINALE (anti-saut C.4 : `ficheComposeStatsOrder` s'exécute une fois
    // TOUS les cubes arrivés). Toggler `chordStatuts` (hors-défaut) AVANT cette compose ferait
    // « sauter » le toggle (leçon 18-47 note ④). `Statuts réglementaires` est la carte statuts
    // VISIBLE PAR DÉFAUT (prouve l'arrivée du cube `/statuts` + la compose finale) — sentinelle.
    await expect(page.getByRole('heading', { name: 'Statuts réglementaires' })).toBeVisible({ timeout: 15_000 })

    // AC7 — la visu est énumérable au chipset à rang PHYLUM (gate `minRang:'phylum'` franchi).
    // `defaultVisible:false` ⇒ chip inactif « Afficher … ».
    const toggleOn = chipset.getByRole('button', { name: `Afficher ${CHORD_LABEL}` })
    await expect(toggleOn).toBeVisible()

    // Toggle ON → la carte (titre = libellé territoire identique, parité Décision A) se rend.
    await toggleOn.click()
    const card = page.getByRole('heading', { name: CHORD_LABEL })
    await expect(card).toBeVisible()

    // AC9 — double gate franchi (saison ≥ 2 group2 + cube statuts ≥ 1 LR) ⇒ le chord s'affiche
    // (repli verbatim `/statuts`), PAS de repli « Aucune donnée de liste rouge » DANS LA CARTE.
    const chordChart = page.getByTestId('fiche-chart-chordStatuts')
    await expect(chordChart).toBeVisible()
    await expect(chordChart.getByText('Aucune donnée de liste rouge disponible', { exact: true })).toHaveCount(0)
  })

  test('CLASSE (Mammalia) : visu ABSENTE du chipset ET de la grille (gate minRang:phylum, AC7)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, MAMMALIA.rang, MAMMALIA.cdRef, {
      stats: { nbObs: 500, nbEspeces: 2 },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 350 },
        { cdRef: 60630, nomValide: 'Mustela nivalis', group2: 'Mammifères', nbObs: 150 },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${MAMMALIA.rang}/${MAMMALIA.cdRef}`))) return

    const chipset = page.getByTestId('fiche-stats-toggle')
    await expect(chipset).toBeVisible({ timeout: 15_000 })

    // AC7 — sur fiche CLASSE, le gate `minRang:'phylum'` masque `chordStatuts` : ni chip ni carte.
    await expect(chipset.getByText(CHORD_LABEL, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: CHORD_LABEL })).toHaveCount(0)
  })
})
