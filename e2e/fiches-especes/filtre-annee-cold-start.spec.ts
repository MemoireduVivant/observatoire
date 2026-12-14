// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — la BORNE année posée DÈS LE MONTAGE clippe les graphes annuels au 1ᵉʳ paint,
 * SANS aucune interaction (story 18-5, AC1/AC6).
 *
 * ── Reproduction du cold-start sans DB ───────────────────────────────────────
 * Le bug-cible : au tout premier rendu d'une fiche dont la borne année basse est posée
 * (défaut admin « Depuis 2000 » → `filters.annee = {min:2000}`), les graphes annuels
 * affichaient `stats.annuel` serveur VERBATIM (1970+) tant que la matière grain-ligne
 * n'était pas chargée — la garde `if (!redrivable || !anyAxis)` servait la série non clippée.
 *
 * Le défaut admin (`features.default_year_start`, lu dans la configuration effective par la page
 * serveur) n'est pas atteignable par un `page.route` : INMOCKABLE dans cette suite (le `?preview=`
 * exige `SANDBOX_ADMIN_ENABLED`, absent ici).
 * On exerce donc le MÊME chemin de code via la restauration d'URL (`restoreFromUrl`) :
 * `?annee_min=2000` pose `filters.annee = {min:2000}` en état INITIAL du store (story 17-7),
 * exactement comme le ferait le SSR-hint admin. Au montage E2E, `obsFiltrables = []` (artefact
 * bypass sans DB) ⇒ `redrivable = false` ⇒ on tombe dans la BRANCHE VERBATIM — celle que le fix
 * clippe désormais (`clipAnnuelByYear`). C'est l'unique surface testable sans DB du root cause.
 *
 * Cible TAXON (`/taxon/famille/[id]`) : `observationsAnnuelles` y est seedé VISIBLE par défaut
 * (registre 18-3 « wahoo »), donc rendu AU MONTAGE sans clic (≠ fiche espèce où il est opt-in).
 *
 * Oracle (fixture `ANNUEL`) : 1975/1990 < 2000 (doivent DISPARAÎTRE) ; 2005/2015/2024 ≥ 2000
 * (doivent RESTER). Avant le fix, l'axe X portait 1975 et 1990 au 1ᵉʳ paint.
 *
 * Servi SANS DB : bypass HMAC `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route`.
 * CI = source de vérité (patron 13-6) : la passe sans DB peut diverger localement.
 *
 * @story 18-5-fix-filtre-annee-cold-start
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx (annuelDerive, branche verbatim)
 * @depends-on src/lib/fiches/crossFilterDerive.ts (clipAnnuelByYear)
 * @invariant data-testid="fiche-chart-observationsAnnuelles" rendu au montage, axe X ≥ borne
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214

/** Historique annuel à cheval sur la borne 2000 : 2 années avant, 3 après. */
const ANNUEL = [
  { an_obs: 1975, nb_obs: 30, nb_especes: 3 },
  { an_obs: 1990, nb_obs: 50, nb_especes: 5 },
  { an_obs: 2005, nb_obs: 120, nb_especes: 8 },
  { an_obs: 2015, nb_obs: 200, nb_especes: 11 },
  { an_obs: 2024, nb_obs: 90, nb_especes: 7 },
]

const ANNEES_AVANT = ['1975', '1990']
const ANNEES_APRES = ['2005', '2015', '2024']

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

/** Surcharge `/stats` taxon avec un payload PORTANT `annuel` (sinon série = fallback NoData). */
async function mockTaxonStatsWithAnnuel(page: Page): Promise<void> {
  await page.route((url) => samePath(url, `/api/taxons/${TAX.rang}/${TAX.cdRef}/stats`), (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        kpi: { nb_obs: 490, nb_especes: 11, an_min: 1975, an_max: 2024, nb_zones: 38 },
        pheno: Array.from({ length: 12 }, (_, i) => ({ mois_obs: i + 1, nb_obs: (i + 1) * 8 })),
        annuel: ANNUEL,
        topTerritoires: { type: 'com', items: [{ code_zone: '80021', nom_zone: 'Saint-Valery', nb_obs: 260 }] },
      }),
    }),
  )
}

/** Textes des ticks de l'axe X (années) du graphe annuel ciblé. */
async function tickTexts(page: Page): Promise<string[]> {
  const container = page.getByTestId('fiche-chart-observationsAnnuelles').first()
  await expect(container).toBeVisible({ timeout: 15_000 })
  // `allTextContents` (PAS `allInnerTexts` : `innerText` est undefined sur les `<text>` SVG).
  return container.locator('svg text').allTextContents()
}

test.describe('Borne année cold-start — clip au 1ᵉʳ paint sans interaction (story 18-5)', () => {
  test('AC1 — l\'axe X du graphe annuel ne porte AUCUNE année < borne, sans clic', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {})
    // Matière territoriale servie : sans elle, la borne posée par l'URL est un filtre sur une matière
    // VIDE ⇒ somme nulle ⇒ état vide « Aucune observation sur ce filtre » à la place de la grille.
    // `TERRITOIRES_CROSS` (2023) reste dans la borne : elle ne décide de rien d'autre ici.
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockTaxonStatsWithAnnuel(page) // enregistré APRÈS → priorité LIFO Playwright

    // Borne basse 2000 posée DÈS LE MONTAGE via restauration d'URL (= chemin du défaut admin).
    await page.goto(`/taxon/${TAX.rang}/${TAX.cdRef}?annee_min=2000`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    // AUCUNE interaction entre le goto et l'assertion : on lit l'état au 1ᵉʳ paint.
    const texts = await tickTexts(page)

    // Les années postérieures à la borne sont présentes (le graphe est bien rendu, non vide).
    for (const annee of ANNEES_APRES) {
      expect(texts, `année ${annee} ≥ borne attendue sur l'axe`).toContain(annee)
    }
    // Le cœur du fix : aucune année antérieure à la borne au 1ᵉʳ paint (avant 18-5 : 1975/1990 visibles).
    for (const annee of ANNEES_AVANT) {
      expect(texts, `année ${annee} < borne NE doit PAS apparaître (cold-start clippé)`).not.toContain(annee)
    }
  })

  test('AC4 — borne SOUS la plus ancienne année ⇒ plage COMPLÈTE (le clip n\'ampute rien)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {})
    // Matière territoriale servie : sans elle, la borne posée par l'URL est un filtre sur une matière
    // VIDE ⇒ somme nulle ⇒ état vide « Aucune observation sur ce filtre » à la place de la grille.
    // `TERRITOIRES_CROSS` (2023) reste dans la borne : elle ne décide de rien d'autre ici.
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    await mockTaxonStatsWithAnnuel(page)

    // Non-régression DÉTERMINISTE du clip. On NE PEUT PAS tester « aucun défaut » sans DB
    // localement : la page lit la configuration de la base réelle (accès direct, pas de VPN) et
    // peut renvoyer un défaut configuré. On pose donc une borne EXPLICITE 1900 (< 1975) :
    // l'état d'URL PRIME sur le défaut admin (règle de ficheShareState §198) ⇒
    // `filters.annee={min:1900}` ⇒ `clipAnnuelByYear` ne retire AUCUNE année (toutes ≥ 1900).
    // Prouve l'invariant AC4 (« le clip est neutre quand la borne n'exclut rien ») sans dépendre
    // de l'état DB. Le cas littéral `annee=null ⇒ identité` est verrouillé au niveau unitaire.
    await page.goto(`/taxon/${TAX.rang}/${TAX.cdRef}?annee_min=1900`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    const texts = await tickTexts(page)
    for (const annee of [...ANNEES_AVANT, ...ANNEES_APRES]) {
      expect(texts, `année ${annee} attendue (borne 1900 < min data ⇒ plage complète)`).toContain(annee)
    }
  })
})
