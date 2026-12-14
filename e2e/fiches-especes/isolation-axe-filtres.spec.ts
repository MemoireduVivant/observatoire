// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — DW2 : isolation des filtres au toggle d'axe (Story prep-postepic10-5, AC3).
 *
 * Verrouille l'invariant D1 d'Epic 10 (`src/app/especes/EspecesPageClient.tsx`) :
 *   useEffect(() => { clearFilters(); return () => clearFilters() }, [clearFilters])
 * Le store `filtersSlice` est PARTAGÉ entre l'axe territoire et l'axe espèce ; ce
 * reset au montage ET au démontage garantit une bascule d'axe « pure » (§A.1 toggle
 * sans mémoire). Aucun test ne vérifiait qu'un chip taxo posé sur `/especes` ne
 * fuit pas vers `/territoires` (et inversement) — une fuite passerait inaperçue.
 *
 * Oracle double : (1) pastille du trigger « Filtres » = « aucun filtre actif » (store
 * vidé — les chips vivent désormais dans l'overlay-dialog, story prep-postepic10-13) ;
 * (2) catalogue de nouveau plein (`expectCardCount(page, 4)`, faceting éteint).
 *
 * Sans DB : `/especes` fail-open (catalogue mocké) ; `/territoires` rendu via
 * `mockHomeAPIs`. Aucun bypass fiche nécessaire (on ne quitte pas les deux homes).
 *
 * Le chip taxo est posé via `focusTreeNode` (drill-escalier focus-map, réalignement
 * backlog-realign-tree-e2e).
 *
 * @story backlog-realign-tree-e2e
 * @depends-on src/components/dashboards/TreeTaxonomique.tsx
 * @invariant data-testid="node.<uid>" (adressabilité focus-map du clic Classe: Aves)
 */
import { test, expect } from '@playwright/test'
import { gotoEspeces, focusTreeNode, expectCardCount, filtresTrigger } from './catalogueHelpers'
import { mockHomeAPIs } from '../helpers/mock-api'
import { switchWorld } from '../helpers/switch-world'

test.use({ viewport: { width: 1440, height: 900 } })

test.describe('DW2 — isolation des filtres au toggle d\'axe', () => {
  test('chip taxo /especes → toggle /territoires → retour /especes → 0 chip', async ({ page }) => {
    await mockHomeAPIs(page) // rendu /territoires sans DB
    await gotoEspeces(page) // mockCatalogueEspeces + goto /especes
    await expectCardCount(page, 4)

    // Pose un chip taxo (Classe: Aves) via l'arbre focus-map (drill-escalier, ici un seul
    // clic — Aves est base-visible).
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Aves')
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — 1 filtre actif')
    await expectCardCount(page, 1) // seul le Pigeon ramier est un oiseau

    // Bascule vers /territoires via le lien de bascule de monde (UN geste, D6).
    await switchWorld(page)
    await expect(page).toHaveURL(/\/territoires\/?$/)

    // Revient vers /especes par le même lien (sélecteur identique dans les 2 sens).
    await switchWorld(page)
    await expect(page).toHaveURL(/\/especes\/?$/)

    // Oracle double : store vidé (pastille « aucun ») + faceting éteint (catalogue plein).
    // `clearFilters` mount+unmount a remis le `filtersSlice` à zéro — aucune fuite.
    await expect(filtresTrigger(page)).toHaveAccessibleName('Filtres — aucun filtre actif')
    await expectCardCount(page, 4)
  })
})
