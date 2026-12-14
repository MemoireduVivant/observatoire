// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — Parcours `vue comparaison → fiche espèce → retour`. Story 8-9 AC4.
 *
 * Décision (2026-06-02) : fallback v0 SANS préservation de `?c=`. Le
 * bouton retour ramène à `/territoire/{type}/{code}` (la zone d'origine), pas à
 * la vue comparaison. Garanti par construction : la comparaison passe
 * `fromHref=/territoire/${type}/${codeBase}` (sans `?c=`) à la table de zone A
 * (cf. TerritoireComparisonClient.tsx).
 *
 * NB implémentation : la vue comparaison n'auto-sélectionne PAS depuis `?c=`
 * (`selectedCode` part vide, posé uniquement au clic sur le sélecteur de zone,
 * cf. TerritoireComparisonClient.tsx:292). On pilote donc l'UI : on clique la
 * zone à comparer, puis la grille 2×2 (avec les tables) se rend.
 */
import { test, expect } from '@playwright/test'
import { withCleanPreview } from '../helpers/mock-api'
import { handleGateRedirect } from '../helpers/skip-helpers'
import { memeChemin } from '../helpers/memeChemin'
import {
  FIXTURES_ESPECES,
  expectedFromQuery,
  mockTerritoireWithSpecies,
  mockEspeceClientAPIs,
  withFicheBypass,
} from './fixtures'

const VULPES = FIXTURES_ESPECES.vulpesVulpes
const TYPE = 'com'
const CODE_A = '80021'
const CODE_B = '80022'

const SEED = [{ ...VULPES, nbObs: 500 }]

// Liste de zones du sélecteur de comparaison (zone A + zone B sélectionnable).
const STATS = [
  { code: CODE_A, nom: 'Saint-Valery-sur-Somme', nb_obs: 5000, nb_esp: 420 },
  { code: CODE_B, nom: 'Abbeville', nb_obs: 3000, nb_esp: 300 },
]

test.describe('Navigation comparaison → fiche → retour (AC4 — fallback sans ?c=)', () => {
  test('clic icône fiche table A → fiche, retour → territoire A sans ?c=', async ({ page }) => {
    // Bypass serveur signé — AVANT le goto comparaison : débloque la garde SSR
    // /espece au clic fiche. `espece: VULPES` mocke /identite (en-tête + fil).
    await withFicheBypass(page)
    await mockTerritoireWithSpecies(page, TYPE, CODE_A, SEED)
    await mockTerritoireWithSpecies(page, TYPE, CODE_B, SEED)
    await mockEspeceClientAPIs(page, VULPES.cdRef, { stats: { nbObs: 500 }, espece: VULPES })
    // Sélecteur de comparaison : liste contenant la zone B (enregistré en dernier → gagne).
    await page.route(
      (url) => {
        const u = new URL(url)
        return memeChemin(u, '/api/territoires/stats') && u.searchParams.get('type') === TYPE
      },
      (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATS) }),
    )

    await page.goto(withCleanPreview(`/territoire/${TYPE}/${CODE_A}/comparaison`))
    await page.waitForLoadState('domcontentloaded')
    if (!handleGateRedirect(page, { name: 'comparaison', url: `/territoire/${TYPE}/${CODE_A}/comparaison`, skipIfGated: true })) return

    // Entrer en mode comparaison : sélectionner la zone B.
    await page.getByRole('button', { name: /Abbeville/ }).click()

    // La grille 2×2 se rend ; le lien fiche de la zone A (gauche) porte `from=` = territoire A SANS ?c=.
    // (trailingSlash: true → slash possible avant la query → match par *=)
    const fromA = expectedFromQuery(TYPE, CODE_A)
    const ficheLinkA = page.locator(`a[href^="/espece/${VULPES.cdRef}"][href*="${fromA}"]`).first()
    await expect(ficheLinkA).toBeVisible({ timeout: 20_000 })

    await ficheLinkA.click()
    await page.waitForURL(new RegExp(`/espece/${VULPES.cdRef}/?\\?from=`))
    expect(page.url()).toMatch(new RegExp(`/espece/${VULPES.cdRef}/?\\?${fromA}`))
    // Le contexte de retour encodé ne contient PAS la zone de comparaison.
    expect(page.url()).not.toContain('comparaison')
    expect(page.url()).not.toContain(CODE_B)

    // Fiche valide rendue sans DB via le bypass (plus de skip) — assertion positive.
    await expect(page.getByRole('heading', { name: 'Espèce introuvable' })).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: VULPES.nomVern })).toBeVisible({ timeout: 15_000 })

    await page.getByRole('link', { name: 'Retour' }).click()
    // Fallback v0 : retour sur le territoire A, PAS sur /comparaison?c=80022.
    // trailingSlash: true → slash optionnel ; `/?(\\?|$)` distingue de /comparaison.
    await page.waitForURL(new RegExp(`/territoire/${TYPE}/${CODE_A}/?(\\?|$)`))
    expect(page.url()).not.toContain('comparaison')
    expect(page.url()).not.toContain(`c=${CODE_B}`)
  })
})
