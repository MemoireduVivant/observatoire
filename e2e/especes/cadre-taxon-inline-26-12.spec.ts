// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — « cadre 2 » : fiche taxon inline en mode Tableau (`/especes?repr=table`, story 26-12).
 *
 * Prouve, dans un vrai navigateur et SANS base de données, les trois choses que jsdom ne peut
 * PAS établir :
 *   (i)   le cadre 2 est réellement **à droite** de l'arbre (comparaison de `boundingBox().x`) —
 *         jsdom n'a pas de layout, `grid-cols-[…]` y est une chaîne de caractères inerte ;
 *   (ii)  les 4 KPI et la liste d'espèces sont rendus après un clic de nœud (câblage bout-en-bout) ;
 *   (iii) il n'y a **qu'une seule** `section[aria-label="À propos du taxon"]` VISIBLE — le doublon
 *         desktop est retiré (D7) et le locator STRICT de `e2e/fiches-especes/panneau-description.spec.ts`
 *         reste satisfait. En jsdom, les deux blocs de layout sont montés (pas de media queries) :
 *         seule une vraie fenêtre ≥ 1024 px (le gabarit `large`) distingue « rendu » de « visible ».
 *
 * ⚠️ **NE PAS CROIRE UN E2E VERT** (précédent shim `share_menu`) : le serveur Playwright tourne
 * SANS DB → `getRepresentationsConfig(undefined)` rend toujours les défauts pleins, et les routes
 * taxon sont MOCKÉES ici. Cet E2E ne prouve **ni** le SQL, **ni** le gate `?repr` contre une config
 * admin, **ni** l'égalité des chiffres avec ceux de l'en-tête (constat de T7, hors périmètre).
 * ⚠️ **Aucune assertion de largeur en pixels** : elle dépendrait du viewport CI. On n'assert que
 * des relations (à droite de, visible, non vide).
 *
 * @story 26-12
 * @depends-on src/components/especes/CadreTaxonInline.tsx
 * @depends-on src/components/dashboards/representations/RepresentationHost.tsx (prop `detailPanel`)
 * @depends-on src/app/especes/EspecesPageClient.tsx (call-site desktop + retrait du doublon D7)
 */
import { test, expect, type Page } from '@playwright/test'
import { mockCatalogueEspeces, CATALOGUE_FIXTURE } from '../fiches-especes/catalogueFixtures'

// Desktop large : le layout `lg:` (≥ 1024px) monte le split ; le sous-arbre mobile est en
// `display:none` (donc hors `:visible`, et hors arbre a11y).
test.use({ viewport: { width: 1440, height: 900 } })

const KPI = { nb_obs: 14800, nb_especes: 3, an_min: 1998, an_max: 2025, nb_zones: 360 }

const ESPECES = {
  especes: [
    { cd_ref: '60585', nom_vern: 'Renard roux', nom_valide: 'Vulpes vulpes', group2_inpn: 'Mammifères', nb_obs: 5000, lrCode: 'LC', protege: false, znieff: false },
    { cd_ref: '60630', nom_vern: "Loutre d'Europe", nom_valide: 'Lutra lutra', group2_inpn: 'Mammifères', nb_obs: 1500, lrCode: 'NT', protege: true, znieff: true },
  ],
  statutsAgreges: { nbTotal: 3, nbLR: 1, parCategorie: { LC: 2, NT: 1 }, nbProtegees: 1, nbZnieff: 1 },
}

/** Mocke les routes que le cadre 2 consomme (le serveur E2E n'a pas de base). */
async function mockRoutesTaxon(page: Page) {
  await page.route('**/api/taxons/**', async (route) => {
    const url = route.request().url()
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.includes('/media')) return json({ photos: [] })
    if (url.includes('/description')) return json({ description: null, source_url: null })
    if (url.includes('/especes')) return json(ESPECES)
    if (url.includes('/stats')) {
      return json({ kpi: KPI, pheno: [], annuel: [], decouvertes: [], anMois: [], donneesVolumineuses: false })
    }
    return json({})
  })
}

async function gotoTable(page: Page) {
  await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
  await mockRoutesTaxon(page)
  await page.goto('/especes?repr=table')
}

/** L'arbre VISIBLE (la table en mode Tableau) — le mobile est en `display:none` à 1440 px. */
function arbre(page: Page) {
  return page.getByRole('tree').first()
}

/** Clique le règne « Animalia » dans la table (`aria-label` = nom accessible de la ligne). */
async function cliquerAnimalia(page: Page) {
  const ligne = arbre(page).locator('[role="treeitem"][aria-level="1"]').first()
  await expect(ligne).toBeVisible()
  await ligne.click()
}

test.describe('Cadre 2 — fiche taxon inline (mode Tableau, desktop)', () => {
  test('au repos : le cadre 2 est là, avec l’invite — et aucune fiche', async ({ page }) => {
    await gotoTable(page)
    const cadre = page.getByTestId('cadre-taxon-inline')
    await expect(cadre).toBeVisible()
    await expect(cadre.getByTestId('cadre-taxon-invite')).toBeVisible()
  })

  test('cliquer un nœud rend les 6 blocs, À DROITE de l’arbre', async ({ page }) => {
    await gotoTable(page)
    await cliquerAnimalia(page)

    const cadre = page.getByTestId('cadre-taxon-inline')
    await expect(cadre).toBeVisible()

    // (ii) — les 4 KPI et la liste sont rendus (câblage bout-en-bout des 2 routes).
    await expect(cadre.getByText('Observations totales')).toBeVisible()
    await expect(cadre.getByText('Espèces présentes')).toBeVisible()
    await expect(cadre.getByText("Période d'observation")).toBeVisible()
    await expect(cadre.getByText("Zones d'observation")).toBeVisible()
    await expect(cadre.getByText(/Espèces de ce taxon \(3\)/)).toBeVisible()
    // `.first()` : `TaxonEspecesTable` rend DEUX vues du même contenu (table `hidden sm:block`
    // + cartes empilées `sm:hidden`), toutes deux dans le DOM — c'est son patron d'origine,
    // pas une duplication de cette story. On vise donc la 1ʳᵉ, sans mode strict.
    await expect(cadre.getByText('Renard roux').first()).toBeVisible()

    // ⛔ La pilule « Toutes zones · toutes périodes » a été RETIRÉE (story `backlog-cadre-2`,
    // D4 — décision du porteur). Cette assertion était `toHaveCount(2)` en 26-12 : elle est
    // conservée en test d'ABSENCE plutôt que supprimée, pour que la réintroduction de la
    // pilule soit une décision et non un accident.
    await expect(cadre.getByTestId('cadre-referentiel-chip')).toHaveCount(0)

    // (i) — géométrie : le cadre 2 est à DROITE de l'arbre. On compare des POSITIONS, jamais
    // des largeurs en pixels (elles dépendraient du viewport CI).
    const boxArbre = await arbre(page).boundingBox()
    const boxCadre = await cadre.boundingBox()
    expect(boxArbre, 'l’arbre doit avoir une géométrie (il ne s’effondre pas à 0)').toBeTruthy()
    expect(boxCadre).toBeTruthy()
    expect(boxCadre!.x).toBeGreaterThan(boxArbre!.x)
    // Le cadre 1 ne s'effondre pas : `TaxoTreeTable` est en `height:100%` inline, le niveau
    // ajouté par le host DOIT lui résoudre une hauteur (D5).
    expect(boxArbre!.height).toBeGreaterThan(100)
    expect(boxArbre!.width).toBeGreaterThan(100)
  })

  test('une seule « À propos du taxon » VISIBLE en mode Tableau (D7 / locator strict)', async ({ page }) => {
    await gotoTable(page)
    await cliquerAnimalia(page)
    // Le doublon desktop de la colonne de droite est retiré ; le site mobile est masqué au
    // viewport 1440. Reste exactement celle du cadre 2 — c'est ce que le locator strict de
    // `e2e/fiches-especes/panneau-description.spec.ts` exige.
    await expect(page.locator('section[aria-label="À propos du taxon"]:visible')).toHaveCount(1)
  })

  test('les autres représentations n’ont PAS de cadre 2 (et la sidebar « À propos » revient)', async ({ page }) => {
    await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
    await mockRoutesTaxon(page)
    await page.goto('/especes?repr=sunburst')
    await expect(page.getByTestId('cadre-taxon-inline')).toHaveCount(0)
    // La colonne de droite retrouve son panneau : le retrait de D7 est LOCAL au mode Tableau.
    await expect(page.locator('section[aria-label="À propos du taxon"]:visible')).toHaveCount(1)
  })

  test('bascule Tableau → Rayonnement → Tableau : les nœuds dépliés de l’arbre SURVIVENT', async ({ page }) => {
    await gotoTable(page)
    const premier = arbre(page).locator('[role="treeitem"][aria-level="1"]').first()
    await premier.focus()
    await page.keyboard.press('ArrowRight')
    await expect(premier).toHaveAttribute('aria-expanded', 'true')

    // C'est LE piège structurel de la story : un split écrit en deux arbres JSX distincts
    // ferait REMONTER la table à chaque bascule ⇒ perte des nœuds dépliés, sans rien casser.
    // ⚠️ Le panneau reste OUVERT après sélection (idiome radiogroup : le focus reste sur le
    // radio) — un 2ᵉ clic sur le trigger le REFERMERAIT. On n'ouvre donc qu'une fois.
    const menu = page.getByRole('button', { name: /^Représentation —/ }).first()
    await menu.click()
    await page.getByRole('radio', { name: /Rayonner/ }).click()
    await page.getByRole('radio', { name: /Parcourir/ }).click()

    await expect(arbre(page).locator('[role="treeitem"][aria-level="1"]').first()).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })
})
