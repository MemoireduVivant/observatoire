// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — la BORNE année posée DÈS LE MONTAGE clippe le CUBE TEMPOREL `bumpStatutsLR`
 * (« Évolution des listes rouges ») au 1ᵉʳ paint, SANS interaction (story 18-13, AC1/AC2).
 *
 * ── Frère de `filtre-annee-cold-start.spec.ts` (18-5) ─────────────────────────
 * 18-5 a clippé les séries ANNUELLES (`observationsAnnuelles`/`richesseAnnuelle`/accumulation).
 * `bumpStatutsLR` est un CUBE TEMPOREL distinct (série par catégorie LR × année), servi VERBATIM
 * depuis le cube `/statuts` serveur (toute la plage 1970+) — jamais clippé avant 18-13. Le fix
 * (`clipBumpByYear`) borne l'axe X (année = `x`) au plancher admin dès le montage.
 *
 * ── Reproduction du cold-start sans DB ───────────────────────────────────────
 * Le défaut admin (`features.default_year_start`) se lit server-side dans la configuration
 * effective → INMOCKABLE dans cette suite (le `?preview=` exige `SANDBOX_ADMIN_ENABLED`). On exerce
 * le MÊME chemin de code via la restauration d'URL `?annee_min=2000` (`restoreFromUrl`) : pose
 * `filters.annee = {min:2000}` en état INITIAL du store, exactement comme le SSR-hint admin.
 *
 * ── Gate de masse (sinon le bump ne s'affiche pas) ───────────────────────────
 * `bumpStatutsLR` est MASS-GATED : le cube `/statuts` doit porter ≥ STATUS_MASS_GATE_MIN_SPECIES
 * (= 5) espèces À STATUT (LR menacée CR/EN/VU/NT, ou protégée, ou ZNIEFF). On seede 6 espèces NT
 * (NT ∈ menacées) chacune présente sur 4 années à cheval sur 2000.
 *
 * Oracle (cube `BUMP_MULTIYEAR`) : 1985/1995 < 2000 (doivent DISPARAÎTRE de l'axe X) ;
 * 2005/2020 ≥ 2000 (doivent RESTER). Avant 18-13, l'axe X portait 1985 et 1995 au 1ᵉʳ paint.
 *
 * Servi SANS DB : bypass HMAC `obs_e2e_bypass` (`withFicheBypass`) + mocks `page.route`.
 * CI = source de vérité (patron 13-6) : la passe sans DB peut diverger localement.
 *
 * @story 18-13-clip-annee-cube-temporel-bump-cold-start
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx
 * @depends-on src/lib/fiches/crossFilterDerive.ts
 * @invariant data-testid="fiche-chart-bumpStatutsLR" rendu au montage, axe X ≥ borne
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS } from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.columbidae // famille 186076 (cas du bug rapporté)

const ANNEES_AVANT = ['1985', '1995']
const ANNEES_APRES = ['2005', '2020']

/** 6 espèces NT (≥ gate masse 5) présentes sur 4 années à cheval sur 2000. */
const BUMP_MULTIYEAR = {
  especes: Array.from({ length: 6 }, (_, i) => ({
    cd_ref: String(1000 + i),
    group2_inpn: 'Oiseaux',
    lrCode: 'NT',
    protege: false,
    znieff: false,
    annees: [1985, 1995, 2005, 2020].map((an_obs) => ({ an_obs, nb_obs: 10 })),
  })),
}

const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

function skipIfGated(page: Page): boolean {
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return true
  }
  return false
}

/** Mocke les cubes lazy : statuts (cube multi-années → bump), structure/journalier vides. */
async function mockTaxonCubesBump(page: Page): Promise<void> {
  const base = `/api/taxons/${TAX.rang}/${TAX.cdRef}`
  await page.route((url) => samePath(url, `${base}/statuts`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(BUMP_MULTIYEAR) }),
  )
  await page.route((url) => samePath(url, `${base}/structure`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [], saisonnaliteGroupe: [] }) }),
  )
  await page.route((url) => samePath(url, `${base}/journalier`), (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

/** Textes des ticks de l'axe X (années) du graphe bump ciblé. */
async function tickTexts(page: Page): Promise<string[]> {
  const container = page.getByTestId('fiche-chart-bumpStatutsLR').first()
  await expect(container).toBeVisible({ timeout: 15_000 })
  // `allTextContents` (PAS `allInnerTexts` : `innerText` est undefined sur les `<text>` SVG).
  return container.locator('svg text').allTextContents()
}

test.describe('Borne année cold-start — clip du cube temporel bump au 1ᵉʳ paint (story 18-13)', () => {
  test('AC1 — l\'axe X du bump ne porte AUCUNE année < borne, sans clic', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubesBump(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, { stats: { nbObs: 500, nbEspeces: 6 } })
    // Matière territoriale servie : sans elle, la borne posée par l'URL est un filtre sur une matière
    // VIDE ⇒ somme nulle ⇒ état vide « Aucune observation sur ce filtre » à la place de la grille.
    // `TERRITOIRES_CROSS` (2023) reste dans la borne : elle ne décide de rien d'autre ici.
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    // Borne basse 2000 posée DÈS LE MONTAGE via restauration d'URL (= chemin du défaut admin).
    await page.goto(`/taxon/${TAX.rang}/${TAX.cdRef}?annee_min=2000`)
    await page.waitForLoadState('domcontentloaded')
    if (skipIfGated(page)) return

    // AUCUNE interaction entre le goto et l'assertion : on lit l'état au 1ᵉʳ paint.
    const texts = await tickTexts(page)

    // Les années postérieures à la borne sont présentes (le bump est bien rendu, non vide).
    for (const annee of ANNEES_APRES) {
      expect(texts, `année ${annee} ≥ borne attendue sur l'axe`).toContain(annee)
    }
    // Le cœur du fix : aucune année antérieure à la borne au 1ᵉʳ paint (avant 18-13 : 1985/1995 visibles).
    for (const annee of ANNEES_AVANT) {
      expect(texts, `année ${annee} < borne NE doit PAS apparaître (cold-start clippé)`).not.toContain(annee)
    }
  })

  test('AC2 — borne SOUS la plus ancienne année ⇒ plage COMPLÈTE (le clip n\'ampute rien)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonCubesBump(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, { stats: { nbObs: 500, nbEspeces: 6 } })
    // Matière territoriale servie : sans elle, la borne posée par l'URL est un filtre sur une matière
    // VIDE ⇒ somme nulle ⇒ état vide « Aucune observation sur ce filtre » à la place de la grille.
    // `TERRITOIRES_CROSS` (2023) reste dans la borne : elle ne décide de rien d'autre ici.
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    // Non-régression DÉTERMINISTE du clip. On NE PEUT PAS tester « aucun défaut » sans DB
    // localement (la page lit la configuration de la base réelle). On pose une borne EXPLICITE 1900
    // (< 1985) : l'état d'URL PRIME sur le défaut admin ⇒ `clipBumpByYear` ne retire AUCUNE année.
    // Prouve l'invariant AC2 (« le clip est neutre quand la borne n'exclut rien ») sans dépendre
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
