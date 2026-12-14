// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — panneau « Description » de l'arbre `/especes` (story prep-postepic10-12).
 *
 * Sans base de données : catalogue mocké (`mockCatalogueEspeces`) + route
 * descriptions (10-11) mockée via `page.route` (`mockTaxonDescriptions`). On exerce
 * le chemin DÉTERMINISTE clic=pin (le hover=preview, debouncé, est verrouillé en
 * unitaire) : clic d'un nœud → le panneau décrit ce taxon ; remontée ancêtre quand
 * le nœud n'a pas de texte (dégradation générative, jamais « pas de description ») ;
 * lien « Voir la fiche complète → » présent et ciblé (espèce vs supra).
 *
 * @story prep-postepic10-12
 * @depends-on src/components/dashboards/TreeTaxonomique.tsx
 * @invariant data-testid="node.<uid>" (clic de nœud → pin) + section[aria-label="À propos du taxon"] (panneau)
 */
import { test, expect, type Page, type Route } from '@playwright/test'
import { mockCatalogueEspeces } from './catalogueFixtures'
import { clickTreeNode, focusTreeNode } from './catalogueHelpers'
import { cheminNormalise, cheminSeTerminePar } from '../helpers/memeChemin'

test.use({ viewport: { width: 1440, height: 900 } })

/** cd_ref supra de la fixture catalogue partagée (CATALOGUE_FIXTURE). */
const CD = { animalia: 183716, chordata: 185694, mammalia: 186206, carnivora: 186212, aves: 185961 } as const

/** Valeur de date géo mockée : libellé seul, ou libellé + plage chiffrée (Ma). */
type GeoMock = string | { label: string; maStart: number; maEnd: number }

/**
 * Mocke `GET /api/taxons/{rang}/{cd_ref}/description`. `byCdRef` mappe un cd_ref vers
 * un texte ; `geoByCdRef` (optionnel) ajoute la date géo (story prep-postepic10-15) :
 * une string = `date_geo_label` seul (label-seul), un objet = libellé + `date_geo_ma`/
 * `date_geo_ma_end` (plage chiffrée, story prep-postepic10-16). Tout cd_ref absent répond
 * `{ description: null }` (couverture partielle → dégradation). À appeler AVANT le `goto`.
 */
async function mockTaxonDescriptions(
  page: Page,
  byCdRef: Record<number, string>,
  geoByCdRef: Record<number, GeoMock> = {},
) {
  await page.route(
    (url) => cheminSeTerminePar(url, '/description'),
    async (route: Route, request) => {
      const m = cheminNormalise(request.url()).match(/\/api\/taxons\/[^/]+\/(\d+)\/description$/)
      const cdRef = m ? Number(m[1]) : NaN
      const description = byCdRef[cdRef] ?? null
      const geo = geoByCdRef[cdRef]
      const geoFields =
        typeof geo === 'string'
          ? { date_geo_ma: null, date_geo_ma_end: null, date_geo_label: geo }
          : geo
            ? { date_geo_ma: geo.maStart, date_geo_ma_end: geo.maEnd, date_geo_label: geo.label }
            : { date_geo_ma: null, date_geo_ma_end: null, date_geo_label: null }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          description || geoFields.date_geo_label
            ? {
                description,
                source_url: 'https://fr.wikipedia.org/wiki/test',
                ...geoFields,
              }
            : { description: null }
        ),
      })
    },
  )
}

/** Le panneau « À propos » visible (desktop). Le composant porte `aria-label="À propos
 * du taxon"` (renommé « Description » → « À propos » au commit post-10-12). */
function panneau(page: Page) {
  return page.locator('section[aria-label="À propos du taxon"]:visible')
}

test.describe('Panneau Description — clic=pin', () => {
  test('décrit le nœud cliqué et lie vers sa fiche supra', async ({ page }) => {
    await mockTaxonDescriptions(page, { [CD.animalia]: 'Les animaux forment un règne du vivant.' })
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    // Au repos : placeholder discret (aucun nœud actif).
    // ⚠️ Le motif attendu était `/Survolez ou sélectionnez/i`, PÉRIMÉ depuis le commit
    // 2a41c378 (« panneau piloté par clic seul — retrait du survol ») qui a réécrit le
    // placeholder sans mettre ce spec à jour : rouge PRÉ-EXISTANT, corrigé par 25-3.
    await expect(panneau(page)).toContainText(/Sélectionnez un groupe/i)

    // Clic du règne Animalia (pin) → le panneau le décrit.
    await clickTreeNode(page, 'Animalia')
    await expect(panneau(page)).toContainText(/règne du vivant/i)

    // Lien fiche toujours présent, ciblé sur la fiche supra du nœud.
    const lien = panneau(page).getByRole('link', { name: /Voir la fiche complète/i })
    await expect(lien).toHaveAttribute('href', new RegExp(`/taxon/regne/${CD.animalia}`))
  })

  test('affiche l’intro complète paragraphée (≥2 <p>, plus de « … ») — prep-postepic10-14', async ({ page }) => {
    // Intro multi-paragraphes (\n\n préservés à l'ingestion via prop=extracts).
    const intro =
      'Les animaux forment un règne du vivant.\n\n' +
      'Ils sont presque tous mobiles et hétérotrophes.\n\n' +
      'Le règne compte plusieurs millions d’espèces.'
    await mockTaxonDescriptions(page, { [CD.animalia]: intro })
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    await clickTreeNode(page, 'Animalia')
    await expect(panneau(page)).toContainText(/règne du vivant/i)

    // Les 3 paragraphes sont visibles (3e inclus = pas de troncature « … »).
    await expect(panneau(page)).toContainText(/mobiles et hétérotrophes/i)
    await expect(panneau(page)).toContainText(/plusieurs millions d’espèces/i)
    await expect(panneau(page)).not.toContainText('…')

    // Rendu paragraphé : ≥2 <p> de corps (classe text-gray-700).
    const paras = panneau(page).locator('p.text-gray-700')
    expect(await paras.count()).toBeGreaterThanOrEqual(2)
  })

  // Story prep-postepic10-15 — gating PAR PRÉSENCE : un ORDRE (Carnivora, sous la classe
  // donc révélé par drill focus-map) affiche « Apparu au {label} » dès que la donnée
  // existe. L'ancien gating GEO_RANGS={regne,phylum,classe} l'aurait exclu.
  test('affiche « Apparu au … » pour un ORDRE porteur d’une date géo (10-15)', async ({ page }) => {
    await mockTaxonDescriptions(
      page,
      { [CD.carnivora]: 'Les carnivores sont un ordre de mammifères.' },
      { [CD.carnivora]: 'Paléocène' },
    )
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    // Carnivora est un ordre (sous la classe) → drill-escalier focus-map pour l'atteindre.
    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora')

    await expect(panneau(page)).toContainText(/ordre de mammifères/i)
    await expect(panneau(page)).toContainText(/Apparu au Paléocène/i)
  })

  // Story prep-postepic10-16 — PLAGE CHIFFRÉE : un ORDRE (Carnivora) porteur de
  // date_geo_ma + date_geo_ma_end affiche « Apparu au {label} (-N à -M millions d'années) ».
  test('affiche la plage chiffrée pour un ORDRE daté (10-16, surface panneau)', async ({ page }) => {
    await mockTaxonDescriptions(
      page,
      { [CD.carnivora]: 'Les carnivores sont un ordre de mammifères.' },
      { [CD.carnivora]: { label: 'Paléocène', maStart: 66, maEnd: 56 } },
    )
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    await focusTreeNode(page, 'Animalia', 'Chordata', 'Mammalia', 'Carnivora')

    await expect(panneau(page)).toContainText(/ordre de mammifères/i)
    await expect(panneau(page)).toContainText(
      /Apparu au Paléocène \(-66 à -56 millions d'années\)/i,
    )
  })

  // Story 25-3 — la card « À propos » est repliable avec le MÊME geste que la card
  // « Couches » du territoire (`CollapsibleSidebarCard`, mode non contrôlé, ouverte par
  // défaut). Le contenu est DÉMONTÉ au repli ; la signature « Mémoire du Vivant », elle,
  // vit dans le slot `footer` et reste visible dans les deux états (D3).
  test('replier « À propos » démonte le contenu et garde la signature (25-3)', async ({ page }) => {
    await mockTaxonDescriptions(page, { [CD.animalia]: 'Les animaux forment un règne du vivant.' })
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    await clickTreeNode(page, 'Animalia')
    await expect(panneau(page)).toContainText(/règne du vivant/i)

    const declencheur = panneau(page).getByRole('button', { name: /À propos/ })
    await expect(declencheur).toHaveAttribute('aria-expanded', 'true')

    await declencheur.click()

    await expect(panneau(page)).not.toContainText(/règne du vivant/i)
    await expect(declencheur).toHaveAttribute('aria-expanded', 'false')
    await expect(panneau(page).getByText('Mémoire du Vivant')).toBeVisible()

    // Re-clic : le texte revient.
    await declencheur.click()
    await expect(panneau(page)).toContainText(/règne du vivant/i)
  })

  test('remonte à l’ancêtre décrit quand le nœud n’a pas de texte (dégradation)', async ({ page }) => {
    // Aves (classe) sans texte ; son embranchement Chordata est décrit.
    await mockTaxonDescriptions(page, {
      [CD.chordata]: 'Les chordés possèdent une corde dorsale.',
    })
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    await clickTreeNode(page, 'Animalia', 'Chordata', 'Aves')

    // Jamais « pas de description » : décrochage + texte de l'ancêtre + mini-fil.
    await expect(panneau(page)).toContainText(/corde dorsale/i)
    await expect(panneau(page)).toContainText(/Son embranchement, les/i)
    await expect(
      panneau(page).getByRole('navigation', { name: /Ancêtres taxonomiques/i })
    ).toBeVisible()
  })
})

/**
 * Story 25-3, D4/AC7 — filet PERMANENT de la promesse phare de la story : « replier rend
 * réellement de la place ».
 *
 * ⚠️ Mesuré au gabarit LARGE depuis le 2026-10-05 (backlog-e2e-reprise-2-fiches). La spec visait
 * 390 px, où « À propos » était une carte dans la colonne ; sous 1024 px il est devenu une feuille
 * ouverte par « i » (28-4.3a), plein écran depuis `backlog-mobile-7` (`4a85e56d`, 2026-10-01),
 * gardée par `e2e/mobile/a-propos-plein-ecran-backlog-mobile-7.spec.ts`. La carte repliable, et
 * donc le risque d'une hauteur IMPOSÉE qui rendrait le repli décoratif, ne vit plus qu'au-dessus. Elle n'était prouvée que par des specs de mesure TEMPORAIRES,
 * supprimées après coup ⇒ plus rien n'empêchait de remettre `h-52` sur le conteneur mobile,
 * ce qui rendrait le repli DÉCORATIF (208 px de boîte vide) sans faire rougir un seul test :
 * ni le compilateur, ni les tests composant (jsdom ne calcule aucune mise en page).
 *
 * On mesure le BLOC DE LAYOUT (le parent de `.modern-card`), pas la card : c'est lui qui
 * réserve la place dans la colonne, donc lui qui doit rétrécir pour que l'arbre (`flex-1`)
 * la récupère. Une hauteur imposée à ce niveau rendrait les deux mesures égales.
 */
test.describe('Panneau « À propos » — le repli rend de la place (25-3, D4)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  /** Hauteur du bloc de layout qui réserve la place du panneau dans la colonne. */
  async function hauteurBloc(page: Page): Promise<number> {
    return panneau(page).evaluate((el) => {
      const card = el.closest('.modern-card')
      if (!card?.parentElement) throw new Error('bloc de layout du panneau introuvable')
      return card.parentElement.getBoundingClientRect().height
    })
  }

  test('gabarit large : le bloc rétrécit au repli (hauteur PLAFONNÉE, pas imposée)', async ({ page }) => {
    await mockTaxonDescriptions(page, {})
    await mockCatalogueEspeces(page)
    await page.goto('/especes')

    const declencheur = panneau(page).getByRole('button', { name: /À propos/ })
    await expect(declencheur).toHaveAttribute('aria-expanded', 'true')
    const deplie = await hauteurBloc(page)

    await declencheur.click()
    await expect(declencheur).toHaveAttribute('aria-expanded', 'false')

    // STRICTEMENT inférieur (AC7) — l'égalité est le symptôme exact du retour à `h-52`.
    // ⚠️ Attendue, pas lue une fois : le repli est ANIMÉ, et la suite ne tourne pas sous
    // `prefers-reduced-motion` (`playwright.config.ts` ne pose pas la clé `reducedMotion`, item
    // `E2E-REDUCED-MOTION-INERTE` de deferred-work). Lue juste après le clic, la hauteur est encore
    // celle d'avant l'animation. Une hauteur IMPOSÉE, elle, ne baisserait jamais : la garde mord.
    await expect
      .poll(() => hauteurBloc(page), { message: `le bloc replié doit être < déplié (${deplie}px)` })
      .toBeLessThan(deplie)
    // La signature reste lisible card repliée (D3) — sinon le bloc « rétrécirait » en
    // perdant du contenu qu'il devait garder, ce qui n'est pas la même victoire.
    await expect(panneau(page).getByText('Mémoire du Vivant')).toBeVisible()
  })
})
