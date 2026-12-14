// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helper E2E — bascule de monde (`/territoires` ↔ `/especes`).
 *
 * Story backlog-toggle-monde-titre (AC17). Un seul point de vérité pour le
 * sélecteur : les 5 lignes qui ciblaient `getByRole('option', { name: … })` du
 * listbox supprimé (D5) passent toutes par ici.
 *
 * ⚠️ SÉLECTION PAR RÔLE + LANDMARK, JAMAIS PAR TEXTE. Le serveur E2E tourne sans
 * DB ⇒ `getAdminConfig()` rend les défauts ⇒ les deux mondes portent le MÊME
 * titre ⇒ le tenant ne différencie rien. Un sélecteur texte serait donc vert en CI
 * et FAUX en prod, où le nom accessible du lien porte le titre du tenant. La branche
 * « tenant différencié » n'a aucune couverture E2E possible — sa seule preuve est
 * unitaire (`src/components/layout/__tests__/AxeSwitch.test.tsx`).
 *
 * ⚠️ Depuis 25-6 le contrôle est un segmented de DEUX segments : le landmark ne
 * contient qu'un seul `role="link"` parce que le segment de l'axe COURANT est rendu
 * en `<span aria-current="page">`. S'il redevenait un `<Link>`, ce sélecteur
 * deviendrait ambigu et le mode strict ferait tomber 5 assertions dans deux specs.
 */
import type { Page, Locator } from '@playwright/test'

/** Le lien de bascule, dans son landmark de navigation dédié. */
export function switchWorldLink(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Changer de monde' }).getByRole('link')
}

/** Bascule vers l'autre monde (un seul geste — D6, pas de clic-pour-révéler). */
export async function switchWorld(page: Page): Promise<void> {
  const lien = switchWorldLink(page)
  // ⚠️ Garde explicite AVANT le clic : en mono-monde (`appMode !== 'dual'`) le
  // `<nav>` n'est pas rendu DU TOUT (AC15) et un clic nu partirait en timeout de
  // 30 s sur un message qui ne mentionne ni `appMode` ni le mono-monde. Ce helper
  // étant le SEUL point d'entrée depuis la suppression des 5 anciens sélecteurs,
  // le diagnostic doit être porté ici.
  if ((await lien.count()) === 0) {
    throw new Error(
      "switchWorld : aucun lien de bascule (<nav aria-label=\"Changer de monde\">). " +
        "Attendu en mode dual uniquement — en mono-monde (appMode !== 'dual') le nav n'est pas rendu (AC15).",
    )
  }
  await lien.click()
}
