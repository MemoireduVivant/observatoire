// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — **mode espèce du cadre 2** et son chemin de retour (story `backlog-cadre-2`, lot B).
 *
 * Le job de la story, nommé au cadrage : *comparer plusieurs espèces sans perdre le nœud
 * sélectionné dans l'arbre*. C'est donc un parcours, pas un rendu — et un parcours ne se prouve
 * pas en jsdom : il faut un vrai clic dans la colonne de droite, un vrai cadre à côté d'un vrai
 * arbre, et une resynchronisation observable de la ligne active.
 *
 * Ce que cette spec établit, et que l'unitaire ne peut PAS établir :
 *   (i)   cliquer une espèce dans la colonne de droite rend SA fiche dans le cadre 2 — le
 *         câblage bout-en-bout `Zone5Especes` → store → `CadreTaxonInline` → routes espèce ;
 *   (ii)  la liste d'espèces descendantes disparaît, et RIEN ne la remplace (AC-B2) ;
 *   (iii) cliquer le parent du fil d'Ariane ramène le cadre en mode taxon **et** resynchronise
 *         l'arbre de gauche (`aria-selected` sur la ligne du parent) — AC-B5, la moitié « arbre »
 *         étant invisible à un test de composant, qui ne monte pas l'arbre ;
 *   (iv)  une seule `section[aria-label="À propos du taxon"]` VISIBLE en mode espèce (AC-B7) :
 *         le doublon sidebar part aussi dans ce cas, ce qui était FAUX en 26-12.
 *
 * ⚠️ **NE PAS CROIRE UN E2E VERT** (précédent shim `share_menu`) : le serveur Playwright tourne
 * SANS DB et les routes espèce sont MOCKÉES ici. Cette spec ne prouve **ni** le SQL, **ni**
 * l'égalité des chiffres du cadre avec ceux de l'en-tête (écart de périmètre assumé, D4).
 * ⚠️ **Aucune assertion de pixel** : on n'assert que des relations (visible, absent, sélectionné).
 *
 * @story backlog-cadre-2
 * @depends-on src/components/especes/CadreTaxonInline.tsx
 * @depends-on src/hooks/useEspecePanelData.ts
 * @depends-on src/app/especes/EspecesPageClient.tsx (retrait du doublon, AC-B7)
 */
import { test, expect, type Page } from '@playwright/test'
import { mockCatalogueEspeces, CATALOGUE_FIXTURE } from '../fiches-especes/catalogueFixtures'

// Desktop large : le layout `lg:` (≥ 1024px) monte le split ; le sous-arbre mobile est en
// `display:none` (donc hors `:visible`, et hors arbre a11y).
test.use({ viewport: { width: 1440, height: 900 } })

/** KPI **espèce** — `nb_communes` / pas de `nb_especes` : c'est le grain qui distingue les deux
 *  jeux de cartes, donc ce que la spec doit voir à l'écran pour prouver le bon composant. */
const KPI_ESPECE = { nb_obs: 5000, nb_communes: 120, an_min: 1998, an_max: 2024 }
const KPI_TAXON = { nb_obs: 14800, nb_especes: 3, an_min: 1998, an_max: 2025, nb_zones: 360 }

const ESPECES_DESCENDANTES = {
  especes: [
    { cd_ref: '60585', nom_vern: 'Renard roux', nom_valide: 'Vulpes vulpes', group2_inpn: 'Mammifères', nb_obs: 5000, lrCode: 'LC', protege: false, znieff: false },
  ],
  statutsAgreges: { nbTotal: 3, nbLR: 1, parCategorie: { LC: 2, NT: 1 }, nbProtegees: 1, nbZnieff: 1 },
}

/** Mocke les routes des DEUX grains (le cadre bascule de l'un à l'autre au fil du parcours). */
async function mockRoutes(page: Page) {
  const json = (route: Parameters<Parameters<Page['route']>[1]>[0], body: unknown) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

  await page.route('**/api/taxons/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/media')) return json(route, { photos: [] })
    if (url.includes('/description')) return json(route, { description: null, source_url: null })
    if (url.includes('/especes')) return json(route, ESPECES_DESCENDANTES)
    if (url.includes('/stats')) {
      return json(route, { kpi: KPI_TAXON, pheno: [], annuel: [], decouvertes: [], anMois: [], donneesVolumineuses: false })
    }
    return json(route, {})
  })

  // ⛔ Ce glob MATCHE `/api/especes/catalogue/` depuis que l'URL porte sa barre finale (B2) — il
  // ne l'attrapait pas avant. Il est SÛR uniquement parce que `mockCatalogueEspeces` est
  // enregistré APRÈS lui dans `gotoTable` (Playwright donne la main au dernier handler).
  // ⛔ Inverser les deux lignes rend `{}` au lieu du catalogue : 5 specs rouges, mesuré le
  // 2026-09-19. Le rétrécir à `**/api/especes/*/{media,stats}` serait plus sûr que cette valve ;
  // non fait ici pour ne pas changer le périmètre d'interception d'un spec que B4 ne touche pas.
  // catalogue-forme-exempt: interception large SÛRE PAR L'ORDRE — cf. `gotoTable` ci-dessous
  await page.route('**/api/especes/*/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/media')) return json(route, { photos: [] })
    // ⚠️ `/stats` AVANT tout test sur `/especes` : l'URL du mode espèce contient les deux.
    if (url.includes('/stats')) {
      return json(route, { kpi: KPI_ESPECE, pheno: [], annuel: [], decouvertes: [], anMois: [], donneesVolumineuses: false })
    }
    return json(route, {})
  })
}

async function gotoTable(page: Page) {
  // ⛔ **L'ORDRE COMPTE, et il a réellement cassé ces 5 tests.** Playwright donne la
  // priorité au handler enregistré en DERNIER. Le glob `**/api/especes/*/**` de
  // `mockRoutes` ne matchait PAS `/api/especes/catalogue` — il exige un segment après
  // `catalogue`. Depuis B2, `loadCatalogueEspeces` demande `/api/especes/catalogue/`
  // (barre finale, anti-308) : le glob matche désormais, il est enregistré après, et il
  // rend `{}` à la place du catalogue. Mesuré le 2026-09-19 : 5 échecs sur la baseline.
  // Le mock du catalogue passe donc EN DERNIER, pour reprendre la main sur le glob large.
  await mockRoutes(page)
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await page.goto('/especes?repr=table')
}

const cadre = (page: Page) => page.getByTestId('cadre-taxon-inline')
const arbre = (page: Page) => page.getByRole('tree').first()

/** Clique la card « Renard roux » dans la colonne de droite (zone 5). */
async function cliquerRenard(page: Page) {
  const bouton = page.getByRole('button', { name: /^Sélectionner Renard roux/ })
  await expect(bouton).toBeVisible()
  await bouton.click()
}

test.describe('Cadre 2 — mode espèce et chemin de retour (mode Tableau, desktop)', () => {
  test('cliquer une espèce rend SA fiche dans le cadre (AC-B1) — plus l’invite', async ({ page }) => {
    await gotoTable(page)
    await expect(cadre(page).getByTestId('cadre-taxon-invite')).toBeVisible()

    await cliquerRenard(page)

    await expect(cadre(page).getByTestId('cadre-taxon-invite')).toHaveCount(0)
    await expect(cadre(page).getByText('Renard roux')).toBeVisible()
    // Le jeu de cartes SŒUR : « Communes » et « Dernière observation » n'existent que côté
    // espèce ; « Espèces présentes » et « Zones d'observation » que côté taxon. Asserter les
    // deux sens est ce qui distingue « les KPI sont là » de « les BONS KPI sont là ».
    await expect(cadre(page).getByText('Communes')).toBeVisible()
    await expect(cadre(page).getByText('Dernière observation')).toBeVisible()
    await expect(cadre(page).getByText('Espèces présentes')).toHaveCount(0)
    await expect(cadre(page).getByText("Zones d'observation")).toHaveCount(0)
    // Le lien fiche est rendu sous le titre (AC-B3) et pointe vers la page espèce.
    await expect(cadre(page).getByRole('link', { name: /Voir la fiche complète/ })).toHaveAttribute(
      'href',
      /\/espece\/60585/
    )
  })

  test('AC-B2 — la liste d’espèces descendantes disparaît, et RIEN ne la remplace', async ({ page }) => {
    await gotoTable(page)
    // D'abord un TAXON, pour que la liste soit bien là — sinon le test d'absence serait vert
    // sur un écran qui n'a jamais rien affiché.
    await arbre(page).locator('[role="treeitem"][aria-level="1"]').first().click()
    await expect(cadre(page).getByText(/Espèces de ce taxon/)).toBeVisible()

    await cliquerRenard(page)

    await expect(cadre(page).getByText(/Espèces de ce taxon/)).toHaveCount(0)
    await expect(cadre(page).getByText(/Aucune espèce/)).toHaveCount(0)
  })

  test('AC-B7 — une seule « À propos du taxon » VISIBLE en mode espèce (doublon retiré)', async ({ page }) => {
    await gotoTable(page)
    await cliquerRenard(page)
    // ⚠️ C'était l'INVERSE en 26-12 (le cadre n'affichait qu'une invite sur une espèce, donc la
    // sidebar devait rester). Le mode espèce crée le doublon ⇒ le retrait suit, sinon le locator
    // strict de `e2e/fiches-especes/panneau-description.spec.ts` casse.
    await expect(page.locator('section[aria-label="À propos du taxon"]:visible')).toHaveCount(1)
  })

  test('AC-B4/B5 — « ← parent » ramène au mode taxon ET resynchronise l’arbre', async ({ page }) => {
    await gotoTable(page)
    await cliquerRenard(page)

    const fil = cadre(page).getByTestId('cadre-fil-ariane')
    await expect(fil).toBeVisible()
    // Ascendance, pas historique (D5) : le parent immédiat du Renard roux est sa FAMILLE
    // (Canidae, rendue traduite). Jamais « Retour ».
    await expect(fil).not.toContainText(/Retour/i)
    const boutonParent = fil.getByRole('button')
    await expect(boutonParent).toHaveAttribute('title', /Canidae/)

    await boutonParent.click()

    // (a) le cadre repasse en mode TAXON — le jeu de cartes bascule et la liste revient.
    await expect(cadre(page).getByText('Espèces présentes')).toBeVisible()
    await expect(cadre(page).getByText(/Espèces de ce taxon/)).toBeVisible()
    await expect(cadre(page).getByTestId('cadre-fil-ariane')).toHaveCount(0)

    // (b) l'arbre de gauche s'y resynchronise — c'est la moitié de l'AC qu'aucun test de
    // composant ne peut voir, puisqu'il ne monte pas l'arbre. `aria-selected` porte la
    // sémantique de sélection de l'idiome WAI-ARIA Tree.
    await expect(
      arbre(page).locator('[role="treeitem"][aria-selected="true"]').filter({ hasText: /Canid/ })
    ).toHaveCount(1)
  })

  test('AC-B8 — basculer Tableau → Rayonnement → Tableau n’émet AUCUN fetch de cadre 2', async ({ page }) => {
    await gotoTable(page)
    await cliquerRenard(page)
    await expect(cadre(page).getByText('Communes')).toBeVisible()

    // On n'enregistre qu'à partir d'ICI : le cadre a déjà chargé, ce qui suit doit être muet.
    const urls: string[] = []
    page.on('request', (r) => {
      const u = r.url()
      if (/\/api\/(especes|taxons)\/.*\/(stats|especes|media)/.test(u)) urls.push(u)
    })

    // ⚠️ Le panneau reste OUVERT après sélection (idiome radiogroup) — on n'ouvre qu'une fois.
    const menu = page.getByRole('button', { name: /^Représentation —/ }).first()
    await menu.click()
    await page.getByRole('radio', { name: /Rayonner/ }).click()
    await expect(cadre(page)).toHaveCount(0)

    // Le cadre est démonté ⇒ ses hooks ne tournent plus. On laisse une fenêtre franche à une
    // requête retardataire (un effet qui se déclencherait après le démontage) avant de conclure.
    await page.waitForTimeout(700)

    // ⚠️ C'est ICI que l'assertion mord, et pas après le retour en Tableau : ce retour REMONTE
    // le cadre, donc ses hooks refetchent légitimement (c'est le prix assumé de D2 — zéro fetch
    // dans les six autres reprs, au prix d'un rechargement à chaque retour). Mesurer après la
    // bascule aller-retour rendrait le test vert quoi qu'il arrive.
    expect(urls, `aucune requête de cadre 2 hors mode Tableau, or : ${urls.join(', ')}`).toEqual([])

    await page.getByRole('radio', { name: /Parcourir/ }).click()
    await expect(cadre(page)).toBeVisible()
  })
})
