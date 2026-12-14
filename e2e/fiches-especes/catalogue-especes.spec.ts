// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — parcours dual-axis `/especes` + non-régression (Story 10-10, CLÔTURE Epic 10).
 *
 * Couvre les 7 parcours UX §10 (AC2→AC8) + le scan a11y axe `/especes` (AC9),
 * intégralement **sans base de données** :
 *   - `/especes` est un Server Component qui fail-open sans DB (pas de garde fiche) ;
 *   - le catalogue est mocké via `mockCatalogueEspeces` (`page.route`) ;
 *   - les navigations vers `/espece` / `/taxon` sont débloquées par le bypass
 *     serveur signé `withFicheBypass(page)` (posé AVANT le `goto`) + le mock des
 *     routes client (`mockEspeceClientAPIs` / `mockTaxonClientAPIs`).
 *
 * ⚠️ Le layout `/especes` rend DEUX arbres (desktop + mobile masqué). Seul l'arbre
 * desktop porte `onNodeSelect` (couplage card) ; on scope donc tous les clics/comptes
 * de nœuds aux éléments VISIBLES (`:visible`) au viewport desktop (1440×900).
 *
 * ⚠️ FOCUS-MAP (réalignement backlog-realign-tree-e2e) : l'arbre vit sous un viewport
 * pan/zoom (depth-window). On atteint les nœuds profonds par DRILL-ESCALIER (`focusTreeNode`,
 * clics réels), on clique au centre RÉEL via boundingBox (mesh voronoï), et on a remplacé
 * C1 (structure de l'arbre) par les invariants I1–I5 (effet/couplage observable).
 *
 * ⚠️ OVERLAY FILTRES (story prep-postepic10-13) : les chips de filtre ne vivent plus
 * dans une card permanente — ils sont rendus dans l'overlay-dialog « Filtres » (trigger
 * entonnoir, FERMÉ par défaut). Tout oracle « lesquels » (label/retrait) ouvre d'abord
 * l'overlay (`openFiltres`/`closeFiltres`) ; l'oracle « combien » lit la PASTILLE du
 * trigger (`filtresTrigger`, nom accessible « Filtres — N filtre(s) actif(s) »). Le
 * breadcrumb et les nœuds d'arbre vivent SOUS l'overlay → on referme avant d'y interagir.
 *
 * @story prep-postepic10-13
 * @depends-on src/components/dashboards/TreeTaxonomique.tsx
 * @invariant data-testid="node.<uid>" (adressabilité focus-map) + data-lineage (lignée I4/I5) + data-filtered (marquage nœud filtré V4)
 */
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { switchWorld, switchWorldLink } from '../helpers/switch-world'
import {
  CATALOGUE_FIXTURE,
  CATALOGUE_FIXTURE_EMPTY,
  CATALOGUE_FIXTURE_ACCENTS,
  mockCatalogueEspeces,
  treeNodeTestId,
} from './catalogueFixtures'
import {
  treeNode,
  visibleTreeNodes,
  clickTreeNode,
  focusTreeNode,
  expectCardCount,
  cardCount,
  removeChipButtons,
  lineageTestIds,
  ancestorTestIdsFor,
  gotoEspeces,
  openFiltres,
  closeFiltres,
  filtresTrigger,
} from './catalogueHelpers'
import {
  FIXTURES_ESPECES,
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
  mockTerritoireWithSpecies,
} from './fixtures'
import { mockHomeAPIs, withCleanPreview } from '../helpers/mock-api'
import { attendreAnimationsFinies } from '../helpers/axe'

// Viewport desktop large : garantit le layout `lg:` (≥ 1024px — arbre + sidebar zones 5/6)
// avec assez de place pour que l'arbre Nivo se mesure et rende ses cercles.
// Les helpers de parcours (`treeNode`, `clickTreeNode`, `expectCardCount`,
// `gotoEspeces`…) sont partagés via `./catalogueHelpers` (prep-postepic10-5).
test.use({ viewport: { width: 1440, height: 900 } })

// ════════════════════════════════════════════════════════════════════════════
// AC2 — Parcours 1 : bascule d'axe PURE (pas de mémoire)
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 1 — bascule d\'axe (AxeSwitch)', () => {
  test('toggle /territoires ↔ /especes, la destination suit l\'axe, aucune mémoire', async ({ page }) => {
    await mockHomeAPIs(page)
    await mockCatalogueEspeces(page)
    await page.goto('/territoires')

    // Sur /territoires, le lien pointe vers l'AUTRE monde — visible sans clic (D6).
    // Regex : `trailingSlash` peut normaliser en `/especes/`.
    await expect(switchWorldLink(page)).toHaveAttribute('href', /^\/especes\/?$/)

    // Story 25-6 — l'axe COURANT est nommé, visible, et n'est PAS un lien : c'est ce
    // `<span aria-current="page">` qui garantit qu'un seul `role="link"` vit dans le
    // landmark. S'il redevenait un `<Link>` no-op, le mode strict de `switchWorldLink()`
    // ferait tomber 5 assertions dans deux specs, ici comprises.
    const bascule = page.getByRole('navigation', { name: 'Changer de monde' })
    await expect(bascule.locator('[aria-current="page"]')).toBeVisible()
    await expect(bascule.locator('[aria-current="page"]')).toHaveText('Territoire')
    await expect(bascule.getByRole('link')).toHaveCount(1)
    await switchWorld(page)
    await expect(page).toHaveURL(/\/especes\/?$/)

    // La destination s'est inversée : l'axe courant est bien /especes.
    await expect(switchWorldLink(page)).toHaveAttribute('href', /^\/territoires\/?$/)

    // Retour → /territoires : bascule PURE (atterrit sur la home, pas un territoire mémorisé).
    await switchWorld(page)
    await expect(page).toHaveURL(/\/territoires\/?$/)
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC3 — Parcours 2 : arbre → chip + card mise en avant → fiche taxon
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 2 — arbre → chip + card taxon → fiche taxon', () => {
  test('focus famille profonde (drill-escalier) : chip + card taxon + cards réduites, puis fiche /taxon', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, 'famille', 186214) // Canidae — servi par le bypass
    await gotoEspeces(page)
    await expect(page.getByText('Renard roux').first()).toBeVisible()

    // Focus-map : Canidae (famille, profondeur 5) n'est pas adressable à la racine
    // (depth-window). Le drill-escalier la révèle par clics réels (Mammalia → Carnivora
    // → Canidae). Plus de C1 (un clic recentre l'arbre — F4) : l'oracle est l'EFFET.
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')

    // Pastille du trigger = 1 filtre actif (oracle « combien », sans ouvrir l'overlay).
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
    // Chip Famille: Canidae dans l'overlay (oracle « lesquels »).
    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ })).toBeVisible()
    await closeFiltres(page)

    // Card mise en avant taxon + lien fiche.
    const ficheTaxon = page.getByRole('link', { name: 'Ouvrir la fiche de Canidés' })
    await expect(ficheTaxon).toBeVisible()

    // Cards réduites aux descendants (seul le Renard roux est un Canidé du catalogue).
    await expectCardCount(page, 1)
    await expect(page.getByText('Pigeon ramier')).toHaveCount(0)

    // « Ouvrir la fiche » → /taxon/famille/186214 (servi par le bypass).
    await ficheTaxon.click()
    await expect(page).toHaveURL(/\/taxon\/famille\/186214/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Canid/)
  })

  test('variante — nœud sans cd_ref (Columbiformes) : card taxon SANS bouton fiche', async ({ page }) => {
    await gotoEspeces(page)
    await expect(page.getByText('Pigeon ramier').first()).toBeVisible()

    // Columbiformes : ordre interne (profondeur 4, révélé via le focus d'Aves),
    // cd_ref_ordre = null → card promue sans bouton fiche.
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Aves', 'Columbiformes')

    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Ordre: Columbiformes/ })).toBeVisible()
    await closeFiltres(page)
    // Card taxon visible (libellé du rang) mais AUCUN lien fiche (jamais de lien cassé).
    await expect(page.getByText('Columbiformes').first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ouvrir la fiche de Columbiformes' })).toHaveCount(0)
  })
})

// ════════════════════════════════════════════════════════════════════════════
// Story prep-postepic10-10 — Fil d'Ariane taxonomique (zone 1) cliquable
// ════════════════════════════════════════════════════════════════════════════

test.describe('Fil d\'Ariane taxonomique (zone 1, 10-10)', () => {
  // Breadcrumb desktop visible (le layout mobile est masqué au viewport 1440).
  const bc = (page: import('@playwright/test').Page) =>
    page.locator('nav[aria-label="Fil d\'Ariane taxonomique"]:visible')

  test('placeholder au repos, puis reflète le drill (Vivant › … › Canidae courant)', async ({ page }) => {
    await gotoEspeces(page)
    await expect(page.getByText('Renard roux').first()).toBeVisible()

    // Au repos (aucun nœud actif) : placeholder discret (D3).
    await expect(bc(page).getByText(/Sélectionnez un taxon/)).toBeVisible()

    // Drill-escalier focus-map → Canidae devient le nœud actif (onNodeSelect).
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')

    // Le fil reflète la lignée (Story 18-43 : tous rangs traduits FR + latin conservé
    // inline). Boutons ancêtres « Animaux · Animalia », « Mammifères · Mammalia ».
    await expect(bc(page).getByRole('button', { name: /Animaux/ })).toBeVisible()
    await expect(bc(page).getByRole('button', { name: /Mammalia/ })).toBeVisible()
    const courant = bc(page).locator('[aria-current="page"]')
    await expect(courant).toContainText('Canidés') // français
    await expect(courant).toContainText('Canidae') // latin conservé
  })

  test('clic d\'un segment-ancêtre remonte (drill + chip lignée posé)', async ({ page }) => {
    await gotoEspeces(page)
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')
    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ })).toBeVisible()
    await closeFiltres(page) // le breadcrumb vit SOUS l'overlay → refermer avant d'y cliquer

    // Clic « Mammalia » (ancêtre classe) dans le fil → remonte le focus dessus.
    await bc(page).getByRole('button', { name: /Mammalia/ }).click()

    // Chip lignée = Classe: Mammalia (le parcours Famille a été purgé, focus unique).
    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Classe: Mammifères/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ })).toHaveCount(0)
    await closeFiltres(page)
    // Le fil se met à jour : Mammalia devient le segment courant (FR + latin conservé).
    const courantClasse = bc(page).locator('[aria-current="page"]')
    await expect(courantClasse).toContainText('Mammifères') // français
    await expect(courantClasse).toContainText('Mammalia') // latin conservé
  })

  test('« Vivant » efface le focus (retour vue complète)', async ({ page }) => {
    await gotoEspeces(page)
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — 1 filtre actif')

    await bc(page).getByRole('button', { name: 'Vivant' }).click()

    // Aucun filtre (pastille « aucun filtre actif »), placeholder restauré (activeNode null).
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — aucun filtre actif')
    await expect(bc(page).getByText(/Sélectionnez un taxon/)).toBeVisible()
  })

  test('le trigger « Filtres » (entonnoir) ouvre l\'overlay et y pose un chip', async ({ page }) => {
    await gotoEspeces(page)
    await openFiltres(page)
    const dialog = page.getByRole('dialog', { name: 'Filtres taxonomiques' })

    // Sélection d'un règne via le champ de l'overlay → chip posé (logique inchangée, V4).
    // backlog-filtres-especes-4 : champ à suggestions, liste en flux dans le dialog, option suivie
    // de son nombre d'espèces. Le catalogue E2E porte deux règnes : le champ est rendu (AC4).
    await dialog.getByRole('combobox', { name: /Tous les règnes/ }).click()
    await dialog.getByRole('option', { name: /^Animaux/ }).click()
    await expect(dialog.getByRole('button', { name: /Retirer le filtre Règne: Animaux/ })).toBeVisible()
    // La pastille du trigger reflète le filtre posé (annonce a11y).
    await closeFiltres(page)
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC2 — Invariants de remplacement de C1 (I1–I5) + AC5 smoke voronoï (D5/D8)
// ════════════════════════════════════════════════════════════════════════════

const CANIDAE = ['Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae']
const COLUMBIDAE = ['Animalia', 'Chordata', 'Aves', 'Columbiformes', 'Columbidae']

test.describe('AC2 — invariants focus-map (effet/couplage, pas la forme de l\'arbre)', () => {
  test('I1 focus unique + I2 cards borne monotone + I4 lignée == ancêtres', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)
    const before = await cardCount(page)

    await focusTreeNode(page, ...CANIDAE)

    // I4 — set EXACT des nœuds 'ancestor' == chemin focus → racine (overlay fermé : la
    // lignée (data-lineage) vit dans l'arbre, indépendante de l'overlay).
    expect(await lineageTestIds(page, 'ancestor')).toEqual(ancestorTestIdsFor(...CANIDAE))
    expect(await lineageTestIds(page, 'focus')).toEqual([treeNodeTestId(...CANIDAE)])

    // I1 — exactement UN chip, portant le nom du nœud cliqué (Canidae) — dans l'overlay.
    await openFiltres(page)
    await expect(removeChipButtons(page)).toHaveCount(1)
    await expect(page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ })).toBeVisible()

    // I2 — borne MONOTONE : le faceting ne fait que restreindre (jamais un absolu). Les
    // cards (zone 5, sidebar droite) ne sont PAS couvertes par l'overlay (zone arbre).
    const after = await cardCount(page)
    expect(after).toBeLessThanOrEqual(before)
    await expect(page.getByText('Renard roux')).toBeVisible() // card-clé Canidé présente
    await expect(page.getByText('Pigeon ramier')).toHaveCount(0) // card-clé non-Canidé absente
  })

  test('I3 toggle off : re-clic du même nœud → 0 chip, catalogue plein, 0 bloc de périmètre, 0 lignée', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)

    await focusTreeNode(page, ...CANIDAE)
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
    // Story B — un taxon supra actif n'est dans AUCUNE liste : il reçoit un bloc de
    // contexte sous le champ de recherche, au gabarit de la liste. Il était
    // non-cliquable (ADR-B-01) ; depuis `spec-perimetre-supra-reclic-desactive` il
    // PORTE la sélection et se referme au re-clic. Ce test-ci sort du périmètre par
    // l'ARBRE (ci-dessous), l'autre issue — les deux restent valables.
    const perimetre = page.getByRole('region', { name: 'Périmètre courant' })
    await expect(perimetre).toBeVisible()
    await expect(perimetre).toContainText('Famille')

    // La cible est désormais adressable → re-clic = toggle off (setTaxoFocus du focus
    // unique). L'overlay est fermé (le nœud vit sous lui), on peut donc re-cliquer.
    await clickTreeNode(page, ...CANIDAE)

    // 0 filtre (pastille « aucun » + overlay vide), catalogue plein, 0 lignée.
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — aucun filtre actif')
    await openFiltres(page)
    await expect(removeChipButtons(page)).toHaveCount(0)
    await closeFiltres(page)
    await expectCardCount(page, 4)
    await expect(perimetre).toHaveCount(0)
    expect(await lineageTestIds(page, 'ancestor')).toEqual([])
    expect(await lineageTestIds(page, 'focus')).toEqual([])
  })

  test('I5 purge focus A→B : la lignée de A n\'est plus illuminée (parcours unique)', async ({ page }) => {
    await gotoEspeces(page)

    // Focus A = Canidae → Carnivora (ancêtre de A) illuminé.
    await focusTreeNode(page, ...CANIDAE)
    const carnivora = treeNodeTestId('Animalia', 'Chordata', 'Mammalia', 'Carnivora')
    expect(await lineageTestIds(page, 'ancestor')).toContain(carnivora)

    // Focus B = Columbidae (autre lignée). Le focus est UNIQUE : B purge A.
    await focusTreeNode(page, ...COLUMBIDAE)
    const ancestorsAfter = await lineageTestIds(page, 'ancestor')
    expect(ancestorsAfter).not.toContain(carnivora) // invariant DIFFÉRENCIANT du parcours unique
    expect(ancestorsAfter).toEqual(ancestorTestIdsFor(...COLUMBIDAE)) // == ancêtres de B
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC4 — Marquage du nœud filtré dans l'arbre (V4) : data-filtered
// ════════════════════════════════════════════════════════════════════════════

test.describe('AC4 — marquage du nœud filtré (V4)', () => {
  test('le nœud filtré porte data-filtered, retiré au toggle off', async ({ page }) => {
    await gotoEspeces(page)
    const aves = treeNode(page, 'Animalia', 'Chordata', 'Aves')
    await expect(aves).not.toHaveAttribute('data-filtered', 'true')

    // Clic Aves (classe base-visible) → pose un filtre → le nœud est MARQUÉ (anneau V4).
    await clickTreeNode(page, 'Animalia', 'Chordata', 'Aves')
    await expect(aves).toHaveAttribute('data-filtered', 'true')

    // Toggle off (re-clic) → le marquage disparaît (filtre retiré).
    await clickTreeNode(page, 'Animalia', 'Chordata', 'Aves')
    await expect(aves).not.toHaveAttribute('data-filtered', 'true')
  })
})

test.describe('AC5 — smoke voronoï (un seul, nœud toujours visible)', () => {
  test('clic réel via le mesh voronoï sur un nœud base-visible → setTaxoFocus (chip posé)', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)

    // Aves : classe (profondeur 3) TOUJOURS rendue (depth-window de base). Le clic passe
    // par le mesh voronoï Nivo (centre réel via boundingBox + mouse.click, cf. clickNodeBox)
    // → vérifie le câblage handler → setTaxoFocus.
    await clickTreeNode(page, 'Animalia', 'Chordata', 'Aves')
    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Classe: Oiseaux/ })).toBeVisible()
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC4 — Parcours 3 : clic CardEspece → fiche espèce
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 3 — CardEspece → fiche espèce', () => {
  test('clic « Ouvrir la fiche » d\'une CardEspece → /espece/[cd_ref]', async ({ page }) => {
    const esp = FIXTURES_ESPECES.vulpesVulpes // 60585
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp })
    await gotoEspeces(page)

    const fiche = page.getByRole('link', { name: `Ouvrir la fiche de ${esp.nomVern}` })
    await expect(fiche).toBeVisible()
    await fiche.click()

    await expect(page).toHaveURL(new RegExp(`/espece/${esp.cdRef}`))
    await expect(page.getByRole('heading', { level: 1, name: esp.nomVern })).toBeVisible()
  })

  // Story prep-postepic10-9 (AC1/AC6) — SENTINELLE du bug « clic espèce → info famille ».
  // Clic sur le CORPS de la card (sélection, pas le lien fiche) → l'identité retenue
  // est celle de l'ESPÈCE cliquée, JAMAIS de sa famille.
  // ⚠️ Story B — il n'y a PLUS de card promue : l'espèce reste dans la liste, à son
  // index, inversée. La sentinelle porte donc désormais sur l'état de la card ELLE-MÊME.
  // Reste sur /especes (aucune navigation → pas de bypass requis).
  test('clic CORPS de CardEspece → sélection INLINE de l’ESPÈCE (pas la famille)', async ({ page }) => {
    const esp = FIXTURES_ESPECES.vulpesVulpes // 60585 — Renard roux (famille Canidae)
    await gotoEspeces(page)
    await expect(page.getByText(esp.nomVern).first()).toBeVisible()

    // Sélection par le corps de la card (overlay <button> « Sélectionner … »).
    await page.getByRole('button', { name: `Sélectionner ${esp.nomVern}` }).click()

    // Rien ne s'insère au-dessus du champ de recherche : plus de card promue…
    await expect(page.getByRole('button', { name: /Fermer la mise en avant/ })).toHaveCount(0)
    // …et aucun bloc de périmètre non plus (l'espèce EST dans la liste — anti-doublon).
    await expect(page.getByRole('region', { name: 'Périmètre courant' })).toHaveCount(0)

    // La card est enfoncée SUR PLACE, et son nom accessible dit quoi + quoi faire.
    const card = page.getByRole('button', { name: `${esp.nomVern} — cliquer pour désélectionner` })
    await expect(card).toHaveAttribute('aria-pressed', 'true')

    // L'identité portée est l'ESPÈCE : href /espece/[cd_ref], jamais /taxon/{rang}/…
    const fiche = page.getByRole('link', { name: `Ouvrir la fiche de ${esp.nomVern}` })
    await expect(fiche).toBeVisible()
    await expect(fiche).toHaveAttribute('href', new RegExp(`/espece/${esp.cdRef}`))

    // Re-clic = toggle off (aucune croix n'a été ajoutée pour cela).
    await card.click()
    await expect(page.getByRole('button', { name: `Sélectionner ${esp.nomVern}` })).toHaveAttribute('aria-pressed', 'false')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC5 — Parcours 4 : recherche « Nom de l'espèce » (locale, sans chip, ∩ chip)
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 4 — recherche locale ∩ chip', () => {
  test('recherche filtre les cards SANS chip, puis intersection avec un chip taxo', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)

    // Recherche locale « renard » → 1 résultat, AUCUN chip (UX-A).
    const search = page.getByLabel("Nom de l'espèce")
    await search.fill('renard')
    await expectCardCount(page, 1)
    await expect(page.getByText('Renard roux')).toBeVisible()
    await expect(page.getByText('Pigeon ramier')).toHaveCount(0)
    // Recherche locale ⇒ AUCUN chip taxo (pastille « aucun filtre actif »).
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — aucun filtre actif')

    // Intersection (∩) : on vide la recherche, on pose un chip Classe via l'arbre,
    // puis on recherche un terme incompatible → 0 résultat.
    await search.fill('')
    await clickTreeNode(page, 'Animalia', 'Chordata', 'Aves')
    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Classe: Oiseaux/ })).toBeVisible()
    await closeFiltres(page)
    await expectCardCount(page, 1) // seul le Pigeon ramier est un oiseau

    await search.fill('renard') // renard ∉ Aves → intersection vide
    await expect(page.getByText('Aucune espèce ne correspond à ces filtres.')).toBeVisible()
  })

  // DW6 (prep-postepic10-5) — reset : vider le champ restaure la liste pleine.
  test('vider la recherche (reset) restaure la liste pleine', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)
    const search = page.getByLabel("Nom de l'espèce")
    await search.fill('renard')
    await expectCardCount(page, 1)
    await search.fill('')
    await expectCardCount(page, 4)
  })

  // DW6 (prep-postepic10-5) — désaccentué : « mesange » matche « Mésange … » via le
  // repli `foldText` (jusqu'ici couvert seulement en unitaire). Fixture DÉDIÉE
  // (D6) : un seul règne suffit, aucune navigation fiche requise.
  test('recherche désaccentuée : « mesange » matche « Mésange … » (repli foldText)', async ({ page }) => {
    await gotoEspeces(page, CATALOGUE_FIXTURE_ACCENTS)
    await expectCardCount(page, 2)
    const search = page.getByLabel("Nom de l'espèce")
    await search.fill('mesange')
    await expectCardCount(page, 1)
    await expect(page.getByText('Mésange charbonnière')).toBeVisible()
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC6 — Parcours 5 : retrait chip / Tout effacer
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 5 — retrait chip / Tout effacer', () => {
  test('✕ chip → liste élargie + card fermée', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)

    // Pose un chip Famille via le drill-escalier (focus-map).
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')
    await expectCardCount(page, 1)
    await expect(page.getByRole('link', { name: 'Ouvrir la fiche de Canidés' })).toBeVisible()

    // ✕ sur le chip (dans l'overlay) → liste élargie + card mise en avant fermée.
    await openFiltres(page)
    await page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ }).click()
    await closeFiltres(page)
    await expectCardCount(page, 4)
    await expect(page.getByRole('link', { name: 'Ouvrir la fiche de Canidés' })).toHaveCount(0)
  })

  test('« Tout effacer » retire tous les chips', async ({ page }) => {
    await gotoEspeces(page)
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')

    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ })).toBeVisible()
    await page.getByRole('button', { name: 'Tout effacer' }).click()
    await expect(removeChipButtons(page)).toHaveCount(0)
    await closeFiltres(page)
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — aucun filtre actif')
    await expectCardCount(page, 4)
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC7 — Parcours 6 : états dégradés
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 6 — états dégradés', () => {
  test('catalogue vide : « Aucune espèce au catalogue » (arbre) + « Aucune espèce à afficher » (zone 5)', async ({ page }) => {
    await gotoEspeces(page, CATALOGUE_FIXTURE_EMPTY)
    await expect(page.getByText('Aucune espèce au catalogue').first()).toBeVisible()
    await expect(page.getByText('Aucune espèce à afficher')).toBeVisible()
  })

  test('filtres sans résultat : encart + bouton Réinitialiser, chip conservé', async ({ page }) => {
    await gotoEspeces(page)
    await expectCardCount(page, 4)

    // Chip Famille via le drill-escalier + recherche incompatible → 0 résultat (le seul
    // Canidé du catalogue est le Renard roux).
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora', 'Canidae')
    await page.getByLabel("Nom de l'espèce").fill('zzznomatch')

    await expect(page.getByText('Aucune espèce ne correspond à ces filtres.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Réinitialiser' })).toBeVisible()
    // Chip conservé (la recherche locale n'efface pas le chip taxo) : pastille + overlay.
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
    await openFiltres(page)
    await expect(page.getByRole('button', { name: /Retirer le filtre Famille: Canidés/ })).toBeVisible()
    await closeFiltres(page)
  })

  test('skeleton de chargement visible avant résolution du mock, PUIS disparu', async ({ page }) => {
    // Délai volontaire → on observe les skeletons avant que les données arrivent.
    await gotoEspeces(page, CATALOGUE_FIXTURE, { delayMs: 1500 })
    const skeleton = page.getByText(/Construction de l'arbre du vivant|Chargement du catalogue/).first()
    await expect(skeleton).toBeVisible()
    // Puis les données arrivent.
    await expect(page.getByText('Renard roux').first()).toBeVisible({ timeout: 10_000 })
    // DP2 (prep-postepic10-5) : le skeleton DISPARAÎT post-données — un arbre / une
    // zone 5 bloqué·e en chargement infini ferait désormais échouer le test (le test
    // n'est plus tautologique : il vérifie aussi la sortie de l'état de chargement).
    await expect(skeleton).toBeHidden()
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC8 — Parcours 7 : non-régression (axes existants + arbre territoire)
// ════════════════════════════════════════════════════════════════════════════

test.describe('Parcours 7 — non-régression', () => {
  test('/ → 308 → /territoires', async ({ page }) => {
    await mockHomeAPIs(page)
    await page.goto('/')
    await expect(page).toHaveURL(/\/territoires\/?$/)
  })

  test('fiches existantes intactes (smoke /espece + /taxon)', async ({ page }) => {
    const esp = FIXTURES_ESPECES.lutraLutra // 60630
    await withFicheBypass(page)
    await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp })
    await mockTaxonClientAPIs(page, 'famille', 186214)

    await page.goto(`/espece/${esp.cdRef}`)
    await expect(page.getByRole('heading', { level: 1, name: esp.nomVern })).toBeVisible()

    await page.goto('/taxon/famille/186214')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Canid/)
  })

  test('arbre territoire (mode store, prop absente) non régressé : rendu + drill-down', async ({ page }) => {
    // Seed multi-taxa (Renard/Loutre/Pigeon) pour un arbre branchu, + ?stats=treeTaxo
    // pour activer la stat « Arbre du vivant » (defaultVisible:false).
    await mockTerritoireWithSpecies(page, 'com', '80021', [
      FIXTURES_ESPECES.vulpesVulpes,
      FIXTURES_ESPECES.lutraLutra,
      FIXTURES_ESPECES.pigeonRamier,
    ])
    await page.goto(withCleanPreview('/territoire/com/80021?stats=treeTaxo'))

    // L'arbre territoire se rend (fallback store, refactor additif 10-7 non cassé).
    await expect(page.getByText('Arbre du vivant').first()).toBeVisible({ timeout: 15_000 })
    const nodes = visibleTreeNodes(page)
    await expect(async () => expect(await nodes.count()).toBeGreaterThan(1)).toPass({ timeout: 15_000 })

    // Drill-down : clic sur un nœud interne → l'arbre reste interactif (pas d'ErrorBoundary).
    // Le smoke = « l'arbre rend toujours des nœuds après le clic » (pas de crash).
    await nodes.nth(1).click({ force: true })
    await expect(async () => expect(await visibleTreeNodes(page).count()).toBeGreaterThan(0)).toPass({ timeout: 10_000 })
  })
})

// ════════════════════════════════════════════════════════════════════════════
// AC9 — Scan a11y axe sur /especes (avec mock catalogue)
// ════════════════════════════════════════════════════════════════════════════

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
// Story prep-postepic10-1-a11y-especes : les 2 dettes a11y de /especes héritées
// d'Epic 10 sont SOLDÉES → scan SANS exclusion (liste vide). La suite est bloquante
// sur TOUTE règle WCAG critical/serious (aucune famille de violation tolérée).
//   - `svg-img-alt` : levée par l'`ariaLabel` ajouté à la <ResponsiveTree> de
//     TreeTaxonomique (seul SVG Nivo de /especes) — additif, partagé territoire.
//   - `nested-interactive` : levée en restructurant CardEspece (overlay <button>
//     de sélection + FicheTaxonLink SIBLING, plus imbriqué dans un rôle interactif).
const KNOWN_A11Y_RULES_TO_DISABLE: string[] = []

test.describe('a11y — scan axe /especes', () => {
  test('0 violation critical/serious (lien de bascule, chips aria-label, compteur aria-live, arbre)', async ({ page }) => {
    await gotoEspeces(page)
    await expect(page.getByText('Renard roux').first()).toBeVisible()
    // Oracle déterministe d'hydratation (DP1, prep-postepic10-5) : le lien de
    // bascule est un Client Component visible une fois le header hydraté —
    // remplace l'ancien `waitForTimeout(500)` arbitraire (anti-flaky).
    await expect(switchWorldLink(page)).toBeVisible()
    // L'entrée `fade-in-up` de l'en-tête fausse le contraste tant qu'elle tourne (4,3:1 au lieu
    // de 4,63:1 sur la pastille du monde courant) : scanner la page au repos.
    await attendreAnimationsFinies(page)

    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .disableRules(KNOWN_A11Y_RULES_TO_DISABLE)
      .analyze()

    const blocking = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    )
    expect(blocking, JSON.stringify(blocking.map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2)).toEqual([])
  })
})
