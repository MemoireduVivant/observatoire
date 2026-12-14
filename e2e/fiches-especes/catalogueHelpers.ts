// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helpers de parcours `/especes` partagés entre les specs E2E dual-axis.
 *
 * Extraits de `catalogue-especes.spec.ts` (Story 10-10) lors de la Story
 * prep-postepic10-5 pour être réutilisés par les nouveaux parcours (round-trip
 * `?from=/especes`, isolation des filtres au toggle d'axe) sans duplication.
 *
 * ⚠️ Le layout `/especes` rend DEUX arbres (desktop + mobile masqué). Seul l'arbre
 * desktop porte `onNodeSelect` (couplage card) ; on scope donc tous les clics/comptes
 * de nœuds aux éléments VISIBLES (`:visible`) au viewport desktop (1440×900).
 *
 * ⚠️ Les nœuds Nivo portent `data-testid="node.<chemin>"` (uid = noms joints par `.`).
 * Le mesh voronoï (couche du dessus) intercepte les clics → on clique au centre RÉEL
 * du nœud via `boundingBox()` + `page.mouse.click` (cf. `clickNodeBox`), pas en
 * `click({force:true})` (cassé sous le transform pan/zoom du focus-map).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import {
  CATALOGUE_FIXTURE,
  mockCatalogueEspeces,
  treeNodeTestId,
  type MockCatalogueOptions,
} from './catalogueFixtures'
import type { EspeceCatalogue } from '../../src/types/espece-catalogue'

/** Locator d'un nœud d'arbre VISIBLE (desktop) par son chemin taxonomique. */
export function treeNode(page: Page, ...path: string[]) {
  return page.locator(`[data-testid="${treeNodeTestId(...path)}"]:visible`)
}

/** Tous les nœuds d'arbre visibles (compte de structure, vérif C1). */
export function visibleTreeNodes(page: Page) {
  return page.locator('[data-testid^="node."]:visible')
}

/**
 * Clique le centre RÉEL (à l'écran) d'un nœud Nivo, via `boundingBox()` + `page.mouse.click`.
 *
 * ⚠️ FOCUS-MAP : l'arbre `/especes` vit sous un viewport pan/zoom (transform CSS). Un
 * `locator.click({force:true})` vise le centre du `<circle>` dans le repère INTERNE du SVG,
 * que Playwright projette mal à travers la transform → « Element is outside of the viewport »
 * (le 2ᵉ volet de l'orphelinage post focus-map, en plus du depth-window). `boundingBox()`
 * rend la position RÉELLE à l'écran (transform comprise) ; on clique ce point à la souris →
 * le mesh voronoï (couche du dessus) capte le clic et le mappe au nœud le plus proche.
 */
async function clickNodeBox(page: Page, node: Locator) {
  // Attend que la boundingBox soit STABLE sur 2 lectures consécutives avant de cliquer :
  // un focus précédent peut encore repositionner l'arbre (transform). La suite ne tourne pas
  // sous le mouvement réduit (`playwright.config.ts` ne pose pas `reducedMotion`, item
  // `E2E-REDUCED-MOTION-INERTE`) : la transform est animée, et cette garde attend qu'elle se
  // pose, résidu compris (re-render React post-effet), sans `waitForTimeout` arbitraire.
  let box = await node.boundingBox()
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(50)
    const cur = await node.boundingBox()
    if (box && cur && box.x === cur.x && box.y === cur.y) {
      box = cur
      break
    }
    box = cur
  }
  if (!box) throw new Error('nœud sans bounding box (non rendu / hors flux)')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** Clic robuste sur un nœud Nivo (centre réel via boundingBox → mesh voronoï). */
export async function clickTreeNode(page: Page, ...path: string[]) {
  await clickNodeBox(page, treeNode(page, ...path))
}

/**
 * Drill-escalier focus-map (Story backlog-realign-tree-e2e, T2 / AC1 / D3) — atteint un
 * nœud PROFOND (ex. la famille `Canidae`) par CLICS RÉELS successifs, sans aucune API
 * impérative. L'arbre focus-map ne rend par défaut que jusqu'à la CLASSE (depth-window
 * `pruneFocusAware`) : un nœud famille n'est pas adressable tant qu'on n'a pas focalisé
 * un ancêtre pour le révéler. Pour chaque segment dont l'enfant suivant n'est pas encore
 * adressable, on clique le segment (vrai `setTaxoFocus`) puis on ATTEND que le suivant
 * devienne `:visible` — oracle de reveal QUALITATIF (adressabilité), JAMAIS un comptage
 * de niveaux (verrou D6 : la profondeur révélée est testée en unitaire `pruneFocusAware`).
 * Le dernier segment (la cible) est toujours cliqué = la sélection finale. Chaque clic
 * passe par le vrai handler → focus unique, l'ancien parcours est purgé (cf. I5).
 *
 * `path` = segments taxonomiques APRÈS la racine `Vivant` (ex. 'Animalia','Chordata',
 * 'Mammalia','Carnivora','Canidae'). Désambiguïsation par `data-testid` exact (chemin
 * uid complet) — jamais `.first()`, robuste au fan-out.
 */
export async function focusTreeNode(page: Page, ...path: string[]) {
  // Garde anti-no-op silencieux : un chemin vide ferait passer l'appel au vert sans
  // cliquer ni asserter quoi que ce soit (masque un bug de test). On échoue tôt et fort.
  if (path.length === 0) throw new Error('focusTreeNode: chemin taxonomique vide')
  for (let i = 0; i < path.length; i++) {
    const prefix = path.slice(0, i + 1)
    const node = treeNode(page, ...prefix)
    // Le nœud doit être adressable : révélé par le clic précédent, ou visible en base.
    await expect(node, `nœud ${prefix.join(' > ')} adressable`).toBeVisible()

    if (i === path.length - 1) {
      await clickNodeBox(page, node) // cible → sélection finale (vrai setTaxoFocus)
      return
    }
    // Pas la cible : ne clique cet ancêtre QUE si le segment suivant n'est pas déjà
    // adressable (les niveaux visibles en base — règne→classe — n'ont pas besoin d'être
    // focalisés pour révéler leur enfant).
    const next = treeNode(page, ...path.slice(0, i + 2))
    if (await next.isVisible()) continue
    await clickNodeBox(page, node) // reveal-via-vrai-focus
    await expect(next, `reveal: ${path[i + 1]} devient adressable`).toBeVisible()
  }
}

/**
 * Story prep-postepic10-13 — depuis le resserrage layout, les chips de filtre ne
 * vivent plus dans une card permanente : ils sont rendus DANS l'overlay-dialog
 * « Filtres » (fermé par défaut). Tout oracle portant sur les chips doit donc
 * D'ABORD ouvrir l'overlay. Le trigger entonnoir porte la PASTILLE (nb de filtres
 * actifs) dans son nom accessible (`Filtres — N filtre(s) actif(s)`) → oracle léger
 * « combien » sans ouvrir ; l'overlay sert au « lesquels » (labels + retrait).
 */

/** Trigger entonnoir « Filtres » (header de la card arbre, desktop). */
export function filtresTrigger(page: Page) {
  return page.getByRole('button', { name: /^Filtres —/ })
}

/** Ouvre l'overlay-dialog « Filtres » et attend qu'il soit visible. */
export async function openFiltres(page: Page) {
  await filtresTrigger(page).click()
  await expect(page.getByRole('dialog', { name: 'Filtres taxonomiques' })).toBeVisible()
}

/** Ferme l'overlay-dialog « Filtres » (croix) et attend sa disparition. */
export async function closeFiltres(page: Page) {
  await page.getByRole('button', { name: 'Fermer les filtres' }).click()
  await expect(page.getByRole('dialog', { name: 'Filtres taxonomiques' })).toHaveCount(0)
}

/** Boutons « Retirer le filtre … » (chips, dans l'overlay ouvert). Oracle focus unique (I1). */
export function removeChipButtons(page: Page) {
  return page.getByRole('button', { name: /Retirer le filtre/ })
}

/** Nombre de `CardEspece` visibles (borne monotone I2 — jamais un absolu intermédiaire). */
export async function cardCount(page: Page): Promise<number> {
  return page.getByRole('button', { name: /^Sélectionner / }).count()
}

/**
 * Testids des nœuds VISIBLES portant un `data-lineage` donné (I4/I5). Trié pour une
 * comparaison ensembliste stable (set exact, jamais un count global — D7).
 */
export async function lineageTestIds(
  page: Page,
  role: 'ancestor' | 'focus' | 'descendant',
): Promise<string[]> {
  const ids = await page
    .locator(`[data-lineage="${role}"]:visible`)
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
  return ids.filter(Boolean).sort()
}

/**
 * Testids ATTENDUS des ancêtres (racine `Vivant` → parent du focus) d'un chemin focus-map,
 * pour l'assertion ensembliste I4 (« lignée == ancêtres »). `path` = segments après Vivant ;
 * on prend tous les préfixes SAUF le focus lui-même, plus la racine `node.Vivant`.
 */
export function ancestorTestIdsFor(...path: string[]): string[] {
  const ids = ['node.Vivant']
  for (let i = 0; i < path.length - 1; i++) ids.push(treeNodeTestId(...path.slice(0, i + 1)))
  return ids.sort()
}

/**
 * Compte les `CardEspece` VISIBLES de la zone 5 — oracle de taille de liste après
 * faceting taxo ET/OU recherche texte. Le compteur a quitté le titre de la liste
 * pour le KPI header zone 3 ; on compte donc les cards rendues (bouton
 * « Sélectionner … » propre à `CardEspece`).
 * ⚠️ Story B — la card sélectionnée RESTE dans la liste (plus de promotion en tête) :
 * le nombre de cards RENDUES est donc invariant par sélection. Mais le nom accessible
 * de la card sélectionnée bascule en « … — cliquer pour désélectionner », donc le motif
 * ancré `/^Sélectionner /` ne la compte PLUS : après une sélection d'espèce, ce helper
 * rend `n - 1`. **Retrancher** la card sélectionnée du compte attendu — ou, mieux,
 * compter avant de sélectionner. Un oubli échoue en « une card a disparu de la liste »,
 * soit exactement le symptôme du bug que la story B vient de supprimer. */
export async function expectCardCount(page: Page, n: number) {
  await expect(page.getByRole('button', { name: /^Sélectionner / })).toHaveCount(n)
}

/** Mocke le catalogue puis charge `/especes`. L'attente de peuplement de la zone 5
 *  reste à la charge de chaque test (assertion explicite après l'appel). */
export async function gotoEspeces(
  page: Page,
  fixture: EspeceCatalogue[] = CATALOGUE_FIXTURE,
  opts: MockCatalogueOptions = {},
) {
  await mockCatalogueEspeces(page, fixture, opts)
  await page.goto('/especes')
}
