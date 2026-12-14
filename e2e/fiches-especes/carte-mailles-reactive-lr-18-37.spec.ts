// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — story 18-37 : carte de répartition (mailles) réactive au filtre Liste Rouge.
 *
 * Deux cas sans DB (bypass `obs_e2e_bypass` + mocks `page.route`) :
 *
 * (a) **Taxon servi** (`nb_obs < 60 000`, grain-ligne disponible) :
 *     Cliquer la barre LR dominante (LC) ⇒ le hook `useFicheMaillesData` ajoute
 *     `?cd_refs=<cd_ref LC>` à l'URL de re-fetch — seules les mailles des espèces LC
 *     restent. Re-clic (toggle off) ⇒ URL sans `cd_refs`. Le chip carte (`fiche.map`)
 *     affiche un indicateur de filtre actif (LR déclaré `F` dans `FICHE_STAT_AXIS_NATURE`).
 *     La pilule `non-filtre-fiche.map` n'apparaît PAS (mode non-dégradé).
 *
 * (b) **Taxon dégradé** (`donneesVolumineuses: true`) :
 *     En mode dégradé, le hook `useFicheObsFiltrables` est désactivé (`enabled=false`) ⇒
 *     `obsFiltrables.length = 0` ⇒ `mapGrainSkipped = true`. L'axe LR est caché côté UI
 *     (pas de domaine dérivable) → `mapLrOrStatutActive = false` → aucun `cd_refs` envoyé
 *     → carte servie COMPLÈTE (non filtrée, jamais faux-réactive). La pilule
 *     `non-filtre-fiche.map` est absente (condition : LR actif ET grain absent — ce cas
 *     ne peut survenir que par état pré-posé ; le test l'élimine comme invariant).
 *     Invariant : le re-fetch mailles ne contient JAMAIS `?cd_refs=` en mode dégradé.
 *
 * Oracle réseau : `page.waitForRequest(url => url.includes('cd_refs'))` capte le
 * re-fetch filtré. `page.waitForRequest(url => url.includes('/mailles'))` capte
 * le fetch initial (byte-identique 17-6 en dégradé).
 *
 * @story epic18-37-carte-mailles-reactive-lr
 * @depends-on src/lib/taxonStatsQueries.ts (buildTaxonMaillesSql += cdRefs)
 * @depends-on src/lib/fiches/selectors.ts (filteredCdRefs)
 * @depends-on src/hooks/useFicheMaillesData.ts (canal additionnel cd_refs)
 * @depends-on src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx (mapCdRefs/mapGrainSkipped)
 * @depends-on src/lib/fiches/ficheChipAxes.ts (fiche.map += listeRouge:F, statutReglementaire:F)
 * @invariant data-testid="non-filtre-fiche.map" (LectureSeulePill « Non filtré », carte non reflétée)
 * @invariant URL mailles `?cd_refs=<cd_refs>` quand filtre LR actif + grain servi
 */
import { test, expect, type Page } from '@playwright/test'
import {
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockTaxonClientAPIs,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  TERRITOIRES_CROSS,
  STATUTS_CUBE_LR,
  OBS_FILTRABLES_LR,
} from './ficheFiltresFixtures'

/** Taxon servi : famille Aves (cd_ref 185961) — grain-ligne disponible (KPI < 60 k). */
const TAX_SERVI = FIXTURES_TAXONS_SUPRA.aves

/**
 * Taxon dégradé : famille Columbidae (cd_ref 186076) — `donneesVolumineuses: true`
 * (> 60 000 obs), grain-ligne jamais fetché.
 */
const TAX_DEGRADE = FIXTURES_TAXONS_SUPRA.columbidae

/** KPI volumineux (> seuil 60 000). */
const NB_OBS_DEGRADE = 107_000

/**
 * Mocke les cubes lazy : `/statuts` (2 catégories LR → RedListBar), `/structure` et
 * `/journalier` vides. Réutilise le pattern `drill-statuts-cubes-18-11.spec.ts`.
 */
async function mockTaxonCubesStatuts(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p
  await page.route(
    (url) => samePath(url, `${base}/statuts`),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATUTS_CUBE_LR) }),
  )
  await page.route(
    (url) => samePath(url, `${base}/structure`),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes: [], saisonnaliteGroupe: [] }) }),
  )
  await page.route(
    (url) => samePath(url, `${base}/journalier`),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: [] }) }),
  )
}

/** Navigue et skippe proprement si le gate `site_access` redirige. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

// ─────────────────────────────────────────────────────────────────────────────
// TEST (a) — Taxon servi : filtre LR ⇒ cd_refs dans l'URL mailles
// ─────────────────────────────────────────────────────────────────────────────

test.describe('18-37 — carte mailles réactive LR (option B, cd_ref intersection)', () => {

  test('(a) taxon servi : clic LC ⇒ ?cd_refs= dans re-fetch mailles ; re-clic ⇒ URL sans cd_refs', async ({ page }) => {
    await withFicheBypass(page)
    // Cubes lazy (statuts → RedListBar visible)
    await mockTaxonCubesStatuts(page, TAX_SERVI.rang, TAX_SERVI.cdRef)
    // Stats + espèces (KPI < 60k → non dégradé)
    await mockTaxonClientAPIs(page, TAX_SERVI.rang, TAX_SERVI.cdRef, {
      stats: { nbObs: 500, nbEspeces: 2 },
      especes: [
        { cdRef: 4001, nomValide: 'Turdus merula', nbObs: 350, lrCode: 'LC' },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150, lrCode: 'VU' },
      ],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    // Grain-ligne : LC (cd_ref 4001, 350 obs) + VU (cd_ref 60577, 150 obs)
    await mockFicheObsFiltrables(page, OBS_FILTRABLES_LR)

    if (!(await gotoOrSkip(page, `/taxon/${TAX_SERVI.rang}/${TAX_SERVI.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // ── La carte de répartition est rendue ──────────────────────────────────
    const carteSect = page.getByRole('region', { name: 'Section Carte de répartition' })
    await expect(carteSect).toBeVisible({ timeout: 15_000 })
    // ⚠️ Story backlog-sommaire-2 : la carte de la fiche taxon n'est montée qu'à l'APPROCHE du
    // lecteur (`MontageAuDefilement`, comme la fiche espèce depuis 28-5.2). Sans ce défilement,
    // `EspeceMap` n'existe pas, aucune requête `/mailles` ne part, et le clic LC ci-dessous
    // attendrait une requête que personne n'émet. Une fois montée, la carte ne se démonte plus.
    await carteSect.scrollIntoViewIfNeeded()
    await expect(carteSect.locator('[data-montage="fait"]')).toHaveCount(1, { timeout: 10_000 })

    // ── Barre LR dominante (LC = index 0) rendue ────────────────────────────
    const redlist = page.getByTestId('fiche-chart-listesRouges').first()
    await expect(redlist).toBeVisible({ timeout: 15_000 })
    const barLC = redlist.getByTestId('bar.item.value.0')
    await expect(barLC).toBeVisible()

    // ── Pas de pilule dégradée avant le clic (mode servi, pas de LR actif) ──
    await expect(page.getByTestId('non-filtre-fiche.map')).toHaveCount(0)

    // ── Clic LC ⇒ re-fetch mailles avec ?cd_refs=<cd_ref LC> ───────────────
    // Le hook useFicheMaillesData a un debounce 300 ms ; timeout généreux 5 s.
    const maillesFiltre = page.waitForRequest(
      (req) => req.url().includes('/mailles') && req.url().includes('cd_refs='),
      { timeout: 5_000 },
    )
    await barLC.click()
    const reqFiltre = await maillesFiltre
    // cd_ref de l'espèce LC dans OBS_FILTRABLES_LR est 4001
    expect(reqFiltre.url()).toContain('cd_refs=4001')
    // Pas de mélange avec l'espèce VU (cd_ref 60577)
    expect(reqFiltre.url()).not.toContain('60577')

    // ── Pas de pilule dégradée non plus pendant le filtre LC actif ────────
    // (mode servi : pilule = cas dégradé uniquement)
    await expect(page.getByTestId('non-filtre-fiche.map')).toHaveCount(0)

    // ── Re-clic (toggle off) ⇒ re-fetch SANS cd_refs ────────────────────────
    const maillesPleine = page.waitForRequest(
      (req) => req.url().includes('/mailles') && !req.url().includes('cd_refs='),
      { timeout: 5_000 },
    )
    await barLC.click()
    await maillesPleine
    // Aucune pilule ni chip spurieux après suppression du filtre LR.
    await expect(page.getByTestId('non-filtre-fiche.map')).toHaveCount(0)
  })

  // ─────────────────────────────────────────────────────────────────────────
  // TEST (b) — Taxon dégradé : carte jamais fausse-réactive (invariant D-A)
  // ─────────────────────────────────────────────────────────────────────────

  test('(b) taxon dégradé (donneesVolumineuses) : re-fetch mailles initial SANS cd_refs, pilule absente', async ({ page }) => {
    await withFicheBypass(page)
    // Cubes lazy (statuts chargés même en dégradé)
    await mockTaxonCubesStatuts(page, TAX_DEGRADE.rang, TAX_DEGRADE.cdRef)
    // Stats marquées dégradées → `useFicheObsFiltrables` désactivé (`enabled=false`) →
    // `obsFiltrables=[]` → `mapGrainSkipped=true`. `/observations-filtrables` jamais fetché.
    await mockTaxonClientAPIs(page, TAX_DEGRADE.rang, TAX_DEGRADE.cdRef, {
      stats: { nbObs: NB_OBS_DEGRADE, nbEspeces: 30, donneesVolumineuses: true },
      especes: [],
    })
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)

    // Capturer les requêtes mailles AVANT la navigation (anti-race).
    let cdRefsDetected = false
    page.on('request', (req) => {
      if (req.url().includes('/mailles') && req.url().includes('cd_refs=')) {
        cdRefsDetected = true
      }
    })

    if (!(await gotoOrSkip(page, `/taxon/${TAX_DEGRADE.rang}/${TAX_DEGRADE.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const carteSect = page.getByRole('region', { name: 'Section Carte de répartition' })
    await expect(carteSect).toBeVisible({ timeout: 15_000 })
    // ⛔ Story backlog-sommaire-2 : carte montée à l'APPROCHE du lecteur. Sans ce défilement, aucune
    // requête `/mailles` n'existe, et l'assertion ci-dessous passerait quel que soit le code. On
    // exige donc la PREMIÈRE requête `/mailles` avant de juger qu'elle ne porte pas `cd_refs`.
    const maillesInitiale = page.waitForRequest((req) => req.url().includes('/mailles'), { timeout: 10_000 })
    await carteSect.scrollIntoViewIfNeeded()
    await expect(carteSect.locator('[data-montage="fait"]')).toHaveCount(1, { timeout: 10_000 })
    await maillesInitiale

    // ── Invariant D-A (P7.3) : AUCUNE requête mailles avec cd_refs ─────────
    // En mode dégradé : `mapGrainSkipped=true` + `mapLrOrStatutActive=false`
    // (boutons LR masqués, domaine LR indérivable sans obsFiltrables) ⇒ `mapCdRefs=null`
    // ⇒ le canal `?cd_refs=` n'est JAMAIS positionné (carte complète, jamais fausse-réactive).
    expect(cdRefsDetected).toBe(false)

    // ── La pilule non-filtre-fiche.map n'est PAS rendue ──────────────────
    // (condition : mapGrainSkipped ET mapLrOrStatutActive — ce dernier est toujours false
    // en dégradé, car les boutons LR/statut sont cachés via lrHasDomain=false).
    await expect(page.getByTestId('non-filtre-fiche.map')).toHaveCount(0)
  })
})
