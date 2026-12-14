// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-1 : démasquer la carte d'occurrence sous le seuil « données limitées ».
 *
 * Sous `DONNEES_LIMITEES_THRESHOLD` (= 5 obs), le fallback `<DonneesLimitees>` masque la
 * famille analytique (un chart sur 2 obs = faux signal), MAIS la carte reste rendue : pour
 * une espèce rare, les quelques points de la carte sont l'information la plus précieuse.
 *
 * Crochet vérifié de bout en bout (sans DB, bypass `obs_e2e_bypass`) : la carte est rendue
 * parce qu'elle est flaggée `lowVolumeReadable` dans le registre des visus (consulté par le
 * fallback via `ficheLowVolumeReadableKeys`) — PAS par un `if (carte)` codé en dur. Le reste
 * du fallback (texte « Données limitées » + table d'observations) est inchangé ; les charts
 * analytiques restent masqués.
 *
 * « Ses points présents » : on mocke `/points` avec une FeatureCollection non vide (la couche
 * points est donc alimentée) et on vérifie que la carte MapLibre est instanciée (canvas monté
 * + container). Le rendu pixel des points dans le canvas n'est pas observable en E2E (tuiles
 * carto abortées) — c'est la frontière connue du harnais (cf. e2e/README.md).
 *
 * @story epic18-1-carte-faible-volume
 * @depends-on src/components/fiche-taxon/FicheEspeceExplorable.tsx
 * @depends-on src/components/fiche-taxon/sections/EspeceCarteOccurrenceSection.tsx
 * @depends-on src/lib/visu/ficheVisibility.ts (ficheLowVolumeReadableKeys)
 * @invariant aria-label "Section Carte d'occurrence"
 * @invariant data-testid "espece-map"
 */
import { test, expect } from '@playwright/test'
import { FIXTURES_ESPECES, mockEspeceClientAPIs, withFicheBypass } from './fixtures'

const ESP = FIXTURES_ESPECES.lutraLutra

const OBS_LIMITEES = [
  { rang: 1, date: '2021-05-12', an: 2021, mois: 5, jour: 12, observateur: 'Anonyme' },
  { rang: 2, date: '2022-08-03', an: 2022, mois: 8, jour: 3, observateur: 'Anonyme' },
  { rang: 3, date: '2023-04-21', an: 2023, mois: 4, jour: 21, observateur: 'Anonyme' },
]

/** Quelques points d'occurrence — alimente la couche points de la carte sous le seuil. */
const POINTS_FEATURES = {
  type: 'FeatureCollection',
  features: OBS_LIMITEES.map((o, i) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [1.6 + i * 0.05, 50.1 + i * 0.03] },
    properties: { id: o.id, a: o.an, m: o.mois },
  })),
  meta: { truncated: false, returned: OBS_LIMITEES.length, limit: 25000 },
}

test("espèce à faible volume : carte + points démasqués, reste du fallback inchangé (story 18-1)", async ({ page }) => {
  await withFicheBypass(page)

  await mockEspeceClientAPIs(page, ESP.cdRef, {
    stats: { nbObs: 3, nbCommunes: 2, anMin: 2021, anMax: 2023 },
    observations: OBS_LIMITEES,
    espece: ESP,
  })
  // Surcharge `/points` avec une collection non vide (mockEspeceClientAPIs sert `[]` par défaut).
  // Le dernier handler enregistré gagne côté Playwright.
  await page.route(
    (url) => new URL(url).pathname.replace(/\/+$/, '') === `/api/especes/${ESP.cdRef}/points`,
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(POINTS_FEATURES) }),
  )

  await page.goto(`/espece/${ESP.cdRef}`)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return
  }

  // ── La carte est DÉMASQUÉE sous le seuil (crochet lowVolumeReadable) ──────────
  const carte = page.getByRole('region', { name: "Section Carte d'occurrence" })
  await expect(carte).toBeVisible({ timeout: 15_000 })
  // ⚠️ **Il faut DÉFILER jusqu'à la carte, et ce n'est pas un assouplissement du test.**
  // Depuis la story 28-5.2, la carte d'occurrence n'est montée que lorsque le lecteur
  // l'APPROCHE (`MontageAuDefilement`, `IntersectionObserver`) : sur cette fiche elle est
  // sous le premier écran, donc `espece-map` n'existe pas encore à l'arrivée.
  // ⛔ Le remède autorisé est CE défilement. Affaiblir `toBeVisible()` en `toBeAttached()`
  // aurait rendu la spec verte sur une carte que le visiteur n'obtient jamais — or c'est
  // très exactement ce que 18-1 existe pour garantir : pour une espèce rare, les quelques
  // points de la carte sont l'information la plus précieuse de la page.
  await carte.scrollIntoViewIfNeeded()
  await expect(page.getByTestId('espece-map')).toBeVisible({ timeout: 20_000 })
  // Carte MapLibre réellement instanciée (sa couche points est donc montée).
  await expect(page.locator('canvas.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 })

  // ── Le RESTE du fallback est inchangé : texte + table d'observations ──────────
  const limitees = page.getByRole('region', { name: 'Section Données limitées' })
  await expect(limitees).toBeVisible()
  await expect(limitees.locator('table')).toBeVisible()
  await expect(limitees.locator('tbody tr')).toHaveCount(OBS_LIMITEES.length)

  // ── Les charts analytiques restent masqués (charts toujours en fallback) ──────
  await expect(page.getByRole('region', { name: 'Section Stats relations' })).toHaveCount(0)
})
