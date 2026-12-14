// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — fallback "Données limitées" (espèce < 5 observations). Story 8-9 AC8.
 *
 * On MOCKE `/stats` avec `kpi.nb_obs = 3` (< DONNEES_LIMITEES_THRESHOLD=5) pour
 * la stabilité (pas de dépendance à une espèce live à exactement <5 obs). La
 * fiche doit : garder identité + fil d'Ariane, afficher la table "Données
 * limitées", et NE PAS rendre de graphique Nivo ni de carte MapLibre.
 *
 * Story 9-2 (AC6) : migration du skip structurel vers le bypass serveur signé.
 * `withFicheBypass(page)` pose un cookie HMAC qui débloque la garde SSR
 * `getEspeceIdentite` sans DB — la fiche se rend en CI via l'identité fixture.
 * L'ancien `skipIfFicheUnavailable` est supprimé.
 *
 * Story prep-postepic9-3 : ajout du mock `/identite` (`espece: ESP`). L'en-tête
 * + le fil d'Ariane de la fiche espèce sont alimentés par la route CLIENT
 * `/api/especes/{cd}/identite` (le SSR-hint identité n'est pas sérialisé côté
 * espèce, cf. EspecePageClient.tsx) — sans ce mock, le h1 reste en skeleton en
 * CI sans DB (la migration 9-2 ne tournait qu'avec la DB VPN).
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_ESPECES, mockEspeceClientAPIs, withFicheBypass } from './fixtures'

const ESP = FIXTURES_ESPECES.lutraLutra

const OBS_LIMITEES = [
  { rang: 1, date: '2021-05-12', an: 2021, mois: 5, jour: 12, observateur: 'Anonyme' },
  { rang: 2, date: '2022-08-03', an: 2022, mois: 8, jour: 3, observateur: 'Anonyme' },
  { rang: 3, date: '2023-04-21', an: 2023, mois: 4, jour: 21, observateur: 'Anonyme' },
]

test("fiche < 5 obs : identite + fil d'Ariane + table + carte démasquée, sans chart (story 18-1)", async ({ page }) => {
  // 9-2 : bypass signé — débloque la garde SSR sans DB
  await withFicheBypass(page)

  await mockEspeceClientAPIs(page, ESP.cdRef, {
    stats: { nbObs: 3, nbCommunes: 2, anMin: 2021, anMax: 2023 },
    observations: OBS_LIMITEES,
    espece: ESP,
  })

  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')

  // Gate site_access : détectable seulement APRÈS la navigation (redirect → /acces).
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  // Identité (h1) + fil d'Ariane conservés (info utile même sur 1 obs).
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 15_000 })
  // Fil d'Ariane : markup post-9-6 = <nav aria-label="Fil d'Ariane taxonomique"> (cliquable).
  await expect(page.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })).toBeVisible()

  // Section "Données limitées" + table des observations.
  const limitees = page.getByRole('region', { name: 'Section Données limitées' })
  await expect(limitees).toBeVisible()
  await expect(limitees.locator('table')).toBeVisible()
  await expect(limitees.locator('tbody tr')).toHaveCount(OBS_LIMITEES.length)

  // Story 18-1 : la CARTE est désormais démasquée sous le seuil (crochet lowVolumeReadable) —
  // les quelques points d'une espèce rare sont l'info la plus précieuse.
  await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toBeVisible()
  // ⚠️ **Il faut DÉFILER jusqu'à la carte, et ce n'est pas un assouplissement du test.**
  // Depuis la story 28-5.2, la carte d'occurrence n'est montée que lorsque le lecteur
  // l'APPROCHE (`MontageAuDefilement`, `IntersectionObserver`) : sur cette fiche elle est
  // sous le premier écran, donc `espece-map` n'existe pas encore à l'arrivée.
  // ⛔ Le remède autorisé est CE défilement. Affaiblir `toBeVisible()` en `toBeAttached()`
  // aurait rendu la spec verte sur une carte que le visiteur n'obtient jamais — or c'est
  // très exactement ce que 18-1 existe pour garantir : pour une espèce rare, les quelques
  // points de la carte sont l'information la plus précieuse de la page.
  await page.locator('[data-section-key="carte"]').scrollIntoViewIfNeeded()
  await expect(page.getByTestId('espece-map')).toBeVisible({ timeout: 20_000 })

  // En revanche, AUCUN graphique Nivo analytique ne doit être rendu (charts toujours en fallback).
  await expect(page.getByRole('region', { name: 'Section Stats relations' })).toHaveCount(0)
})

/**
 * Story backlog-tests-securite-fiches (T2) — frontière exacte du seuil.
 *
 * Comble le trou W2 de la code review 8-9 : le test ci-dessus couvre `nbObs < 5`
 * mais pas la frontière `= 5`. Le hook `useFicheEspeceData` pose `donneesLimitees`
 * via `nb_obs < DONNEES_LIMITEES_THRESHOLD` (= 5, STRICTEMENT inférieur). Donc :
 *   - `nbObs = 5` → `5 < 5` = false → charts COMPLETS (pas de fallback).
 *   - `nbObs = 4` → `4 < 5` = true  → fallback `<DonneesLimitees>`.
 * Ces deux cas verrouillent `< SEUIL` vs `<= SEUIL` : un régresseur passant à
 * `<=` ferait tomber le cas `nbObs = 5`.
 */
test('fiche = 5 obs (seuil exact) : charts complets + carte, pas de fallback (T2)', async ({ page }) => {
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, {
    stats: { nbObs: 5, nbCommunes: 3, anMin: 2019, anMax: 2024 },
    espece: ESP,
  })

  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  // À la frontière exacte (= seuil), la fiche rend les charts complets + la carte.
  await expect(page.getByRole('region', { name: 'Section Stats relations' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toBeVisible()
  // Le fallback "Données limitées" ne doit PAS être rendu.
  await expect(page.getByRole('region', { name: 'Section Données limitées' })).toHaveCount(0)
})

test('fiche = 4 obs (sous le seuil) : fallback Données limitées, pas de charts (T2)', async ({ page }) => {
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, ESP.cdRef, {
    stats: { nbObs: 4, nbCommunes: 2, anMin: 2021, anMax: 2023 },
    observations: OBS_LIMITEES,
    espece: ESP,
  })

  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  // Juste sous le seuil → fallback "Données limitées", aucun chart analytique…
  await expect(page.getByRole('region', { name: 'Section Données limitées' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('region', { name: 'Section Stats relations' })).toHaveCount(0)
  // … mais la carte reste démasquée (story 18-1, crochet lowVolumeReadable).
  await expect(page.getByRole('region', { name: "Section Carte d'occurrence" })).toBeVisible()
})
