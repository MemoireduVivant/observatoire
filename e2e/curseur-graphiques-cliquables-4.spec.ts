// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-4 (AC7) : la main sur chaque élément de graphique qui filtre, mesurée
 * dans Chromium sur une fiche territoire mockée.
 *
 * Ce que voit le visiteur, c'est le curseur PEINT sous la souris : `getComputedStyle` de l'élément
 * que `elementFromPoint` désigne, pas l'attribut posé par `curseurGraphique.ts`. Deux styles en
 * ligne de Nivo (mesh voronoï en `auto`, cellules de HeatMap en `pointer`) ne sont battus que par
 * les deux neutralisations de `globals.css` : seule cette mesure prouve qu'elles mordent.
 *
 * Cliquet sur une liste NOMMÉE (barre, marge, cellule de HeatMap, point de ligne). Rideau anti-vide :
 * chaque cas attend sa cible avant de mesurer ; un locator vide échoue sur l'attente, jamais en vert.
 *
 * ⛔ Aucun titre ne correspond aux motifs `--grep-invert` de la CI (`POST-INTERACTION`,
 * `home (/)`, `territoire (/territoire/com`, `comparaison territoire … barre de filtres`). Titres
 * sans accents.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_TAXONOMIE, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from './helpers/mock-api'
import { memeChemin } from './helpers/memeChemin'

/** Première visite d'une route en `npm run dev` : la compilation webpack (voir `e2e/mobile/_fixtures/routes.ts`). */
const ATTENTE_CHARGEMENT_MS = 60_000
const TYPE_TERRITOIRE = 'znieff'

test.describe.configure({ timeout: 120_000 })

/**
 * La synthèse commune du mock n'a pas de mois : phénologie et HeatMap y seraient vides. Ici, deux
 * espèces sur deux années, chaque mois renseigné. Leur taxonomie commune (mock) mène la HeatMap
 * jusqu'à la famille par auto-descente : aucune descente possible, aucune cellule cliquable.
 */
const SYNTHESE_MENSUELLE = ['4001', '4002'].flatMap((cdRef, e) =>
  [2022, 2023].flatMap((an) =>
    Array.from({ length: 12 }, (_, m) => ({
      'Insee (Synthese!Insee)': MOCK_ZONE_CODE,
      'An Obs': an,
      'Mois Obs': m + 1,
      'Cd Ref': cdRef,
      'Nb Obs': 5 + ((m * 7 + e * 3) % 11),
    })),
  ),
)

/** Deux groupes au lieu d'un : la HeatMap s'arrête au groupe, d'où l'on peut descendre. */
const TAXONOMIE_DEUX_GROUPES = MOCK_TAXONOMIE.map((t, i) =>
  i === 0 ? t : { ...t, 'Group1 Inpn': 'Insectes', 'Group2 Inpn': 'Coléoptères', Ordre: 'Coleoptera', Famille: 'Carabidae', Classe: 'Insecta', Phylum: 'Arthropoda' },
)

const servir = (page: Page, chemin: string, corps: unknown) =>
  page.route(
    (url) => memeChemin(new URL(url), chemin),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corps) }),
  )

/** La fiche se lit section par section : seule la statistique mesurée est affichée (`?stats=`). */
async function ouvrirFicheTerritoire(page: Page, stat: string, { deuxGroupes = false } = {}): Promise<Locator> {
  await mockTerritoireAPIs(page, TYPE_TERRITOIRE, MOCK_ZONE_CODE)
  // Enregistrée après le mock commun : Playwright essaie les routes de la dernière à la première.
  await servir(page, '/api/territoires/synthese', SYNTHESE_MENSUELLE)
  if (deuxGroupes) await servir(page, '/api/territoires/taxonomie', TAXONOMIE_DEUX_GROUPES)
  await page.goto(`/territoire/${TYPE_TERRITOIRE}/${MOCK_ZONE_CODE}?stats=${stat}`)
  test.skip(page.url().includes('/acces'), 'barriere site_access active sur ce serveur')
  await page.getByText(MOCK_ZONE_NOM).first().waitFor({ state: 'attached', timeout: ATTENTE_CHARGEMENT_MS })
  return page.locator(`[data-chart-key="${stat}"]`)
}

/** Centre d'une forme, après l'avoir amenée au milieu de l'écran. */
async function centre(cible: Locator, nom: string): Promise<{ x: number; y: number }> {
  await expect(cible, `${nom} : cible introuvable`).toBeVisible({ timeout: ATTENTE_CHARGEMENT_MS })
  await cible.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const b = await cible.boundingBox()
  if (!b) throw new Error(`${nom} : aucune boîte`)
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** Survole le point et rend le curseur peint sous la souris. */
async function curseurSous(page: Page, p: { x: number; y: number }): Promise<string> {
  await page.mouse.move(p.x, p.y, { steps: 4 })
  return page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y)
    return el ? getComputedStyle(el).cursor : 'introuvable'
  }, p)
}

test.describe('curseur des graphiques (backlog-cliquables-4)', () => {
  test('barre filtrable en main, marge du meme graphique en fleche', async ({ page }) => {
    const graphe = await ouvrirFicheTerritoire(page, 'decouvertesAnnuelles')
    const barre = graphe.locator('svg rect[aria-label], svg g rect').first()
    const pBarre = await centre(barre, 'barre')
    await expect.poll(() => curseurSous(page, pBarre), { message: 'barre' }).toBe('pointer')

    // Marge gauche, à hauteur de la barre : l'axe des ordonnées, hors de toute forme.
    const svg = await graphe.locator('svg').first().boundingBox()
    if (!svg) throw new Error('svg introuvable')
    const pMarge = { x: svg.x + 8, y: pBarre.y }
    expect(await curseurSous(page, pMarge), 'marge').not.toBe('pointer')
  })

  test('point de ligne sous le mesh en main', async ({ page }) => {
    const graphe = await ouvrirFicheTerritoire(page, 'phenologie')
    const point = graphe.locator('svg circle').nth(4)
    const p = await centre(point, 'point de ligne')
    await expect.poll(() => curseurSous(page, p), { message: 'point de ligne' }).toBe('pointer')
  })

  test('cellule de HeatMap sans descente pas en main', async ({ page }) => {
    const graphe = await ouvrirFicheTerritoire(page, 'heatmapGroupe')
    const cellule = graphe.locator('g[data-testid^="cell."]').first()
    const p = await centre(cellule, 'cellule')
    expect(await curseurSous(page, p), 'cellule').not.toBe('pointer')
  })

  test('cellule de HeatMap avec descente en main', async ({ page }) => {
    const graphe = await ouvrirFicheTerritoire(page, 'heatmapGroupe', { deuxGroupes: true })
    const cellule = graphe.locator('g[data-testid^="cell."]').first()
    const p = await centre(cellule, 'cellule')
    await expect.poll(() => curseurSous(page, p), { message: 'cellule' }).toBe('pointer')
  })
})
