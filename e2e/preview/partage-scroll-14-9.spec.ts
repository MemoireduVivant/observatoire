// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — le layout/scroll de la modale « Partager » (Epic 14, story 14-9).
 *
 * Ce que ces tests prouvent et que l'unitaire NE PEUT PAS : le LAYOUT. jsdom ne calcule ni
 * `scrollHeight`, ni `clientHeight`, ni l'`overflow` effectif — le garde de classes de 14-9
 * (`PartagerTab.test.tsx`, `ShareExportModal.test.tsx`) n'est qu'un cliquet anti-régression, pas
 * une preuve. Ici, vrai Chromium, layout réel : on ouvre la modale sur un territoire à contenu
 * long (3 tiroirs déroulés > 90dvh) et on mesure le vrai débordement.
 *
 * Sans DB : mocks `page.route` côté territoire [Source: e2e/README.md]. Le bypass territoire suffit
 * (la modale de partage territoire s'ouvre sur données mockées) — cf. `partage-modale-14-3.spec.ts`.
 * CI = source de vérité.
 *
 * ⚠️ Serveur BAC À SABLE (`playwright.preview.config.ts`) : la modale n'existe que si le partage
 * est activé, et `withCleanPreview` ne l'active que là.
 *
 * ⚠️ **Revirement daté, 2026-10-08 (story backlog-smartphone-3, P8-1).** Sous 1024 px, Partager
 * est une feuille plein écran à UN seul défilement, et l'Étage 0 n'y est plus collant : il défile
 * avec le reste, seuls les onglets collent. AC2 et AC3 de 14-9 ne valent donc plus qu'au grand
 * gabarit : ils posent explicitement un viewport de 1280 px au lieu de compter sur le défaut du
 * projet. AC4 (aucun ascenseur horizontal) reste vrai partout ; son cas à 375 px passe par
 * l'écran suivant de chaque tiroir. Le contrat sous 1024 px est mesuré par
 * `e2e/mobile/partager-plein-ecran-backlog-smartphone-3.spec.ts`.
 *
 * @story 14-9-fix-layout-scroll-modale-partager
 * @story backlog-smartphone-3-partager-plein-ecran
 * @depends-on src/components/export/PartagerTab.tsx
 * @depends-on src/components/export/ShareExportModal.tsx
 * @invariant scroll vertical de bout en bout (AC2) · Étage 0 sticky (AC3, grand gabarit seulement) · zéro ascenseur X (AC4)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from '../helpers/mock-api'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

/** Ouvre la modale sur l'onglet Partager (onglet par défaut). */
async function openPartager(page: Page): Promise<Locator> {
  await page.getByTitle(/Partager/i).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  return dialog
}

/** Déroule les 3 tiroirs (Étages 1..3) pour pousser le contenu au-delà de 90dvh. */
async function deployerLesTiroirs(dialog: Locator) {
  for (const tiroir of [/soigner l’aperçu/i, /options avancées/i, /autres façons de partager/i]) {
    await dialog.getByRole('button', { name: tiroir }).click()
  }
}

test.describe('14-9 — layout/scroll de la modale Partager (territoire)', () => {
  // AC2 et AC3 ne valent qu'au grand gabarit (≥ 1024 px) depuis backlog-smartphone-3 : posé ici
  // plutôt que laissé au défaut du projet, qui pourrait changer sans que ce fichier le dise.
  test.use({ viewport: { width: 1280, height: 720 } })

  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    await page.goto(TERRITOIRE_URL)
    await expect(page.getByText('Turdus merula').first()).toBeVisible({ timeout: 15_000 })
  })

  test('AC2 — le corps scrolle verticalement quand les 3 tiroirs sont déroulés (contenu > 90dvh)', async ({ page }) => {
    const dialog = await openPartager(page)
    await deployerLesTiroirs(dialog)

    const body = dialog.getByTestId('partager-body')
    await expect(body).toBeVisible()

    // Le contenu déroulé dépasse la hauteur bornée par `min-h-0` ⇒ un scroll vertical EXISTE.
    // Sans le `min-h-0` de la chaîne flex (D1), le corps grandirait au lieu de scroller
    // (scrollHeight === clientHeight) et les étages passeraient sous le cadre.
    const v = await body.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }))
    expect(v.sh).toBeGreaterThan(v.ch)

    // AC2 — le DERNIER pixel du dernier tiroir est atteignable au scroll : on va tout en bas et
    // le contenu de « Autres façons de partager » est visible. 14-12 : la carte « Fiche officielle »
    // a été retirée ; le repère de bas de tiroir est désormais le bouton « Copier le code HTML ».
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(dialog.getByRole('button', { name: /copier le code html/i })).toBeInViewport()
  })

  test('AC3 — l’Étage 0 (URL + Copier) reste collé en haut pendant le scroll', async ({ page }) => {
    const dialog = await openPartager(page)
    await deployerLesTiroirs(dialog)

    const body = dialog.getByTestId('partager-body')
    const copier = dialog.getByRole('button', { name: /copier le lien/i }).first()
    await expect(copier).toBeInViewport()

    // On scrolle jusqu'en bas : le bouton Copier (sticky top-0) doit RESTER dans le viewport.
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(copier).toBeInViewport()
  })

  test('AC4 — aucun ascenseur horizontal, tiroirs déroulés + snippet ouvert', async ({ page }) => {
    const dialog = await openPartager(page)
    await deployerLesTiroirs(dialog)
    // Ouvrir aussi « Voir le code » : le snippet d'intégration est le contenu le plus large.
    await dialog.getByRole('button', { name: /voir le code/i }).click()

    const body = dialog.getByTestId('partager-body')
    // `overflow-x-hidden` (D2) + `min-w-0` (D3) + retrait du `-mx-1` (D4) : aucun débord X.
    const b = await body.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }))
    expect(b.sw).toBeLessThanOrEqual(b.cw)

    // Le dialog lui-même ne fuit pas non plus.
    const d = await dialog.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }))
    expect(d.sw).toBeLessThanOrEqual(d.cw)
  })

  /**
   * ⚠️ **Réécrit le 2026-10-05** (story `backlog-e2e-reprise-5-mobile-responsive`), après une
   * quarantaine. À 375 px, les tiroirs ne se déroulent plus EN LIGNE. Depuis backlog-smartphone-3
   * (2026-10-08), chacun ouvre un ÉCRAN SUIVANT dans la feuille plein écran (`FeuilleNiveau2`,
   * rendu par `FeuilleEcranSuivant`), qui couvre la feuille. La propriété protégée n'a pas changé
   * (aucun contenu de partage ne fait défiler la feuille en largeur), sa PREUVE a la même forme :
   * un écran à la fois, ouvert, mesuré une fois sa glissade d'entrée finie, refermé par « Retour ».
   *
   * ⛔ Le contenu le plus large reste le snippet d'intégration (« Voir le code ») : il est ouvert
   * dans sa sous-feuille avant la mesure, comme le cas desktop ci-dessus le fait en ligne.
   * ⛔ Le compte de tiroirs est asserté AVANT la boucle : une boucle sur zéro tiroir est verte.
   */
  test('AC4 — aucun ascenseur horizontal en mobile 375 px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 })
    const dialog = await openPartager(page)

    const sansDebordX = async (zone: Locator, nom: string) => {
      const m = await zone.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }))
      expect(m.sw, `${nom} défile en largeur (${m.sw} px pour ${m.cw})`).toBeLessThanOrEqual(m.cw)
    }

    // En feuille, le seul scroller est le corps de la feuille (backlog-smartphone-3, D4).
    const corps = dialog.getByTestId('share-feuille-corps')
    await sansDebordX(corps, 'le corps de la feuille')

    const tiroirs = dialog.getByTestId('partager-tiroirs').getByRole('button')
    const n = await tiroirs.count()
    expect(n, 'aucun tiroir rendu : la mesure serait verte et vide').toBeGreaterThanOrEqual(3)

    const niveau2 = page.getByTestId('feuille-niveau-2')
    let codesOuverts = 0
    for (let i = 0; i < n; i++) {
      const nom = (await tiroirs.nth(i).innerText()).split('\n')[0]
      await tiroirs.nth(i).click()
      await expect(niveau2).toBeVisible()
      // Mesurer APRÈS la glissade d'entrée : pendant elle, l'écran est décalé vers la droite.
      await niveau2.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
      const code = niveau2.getByRole('button', { name: /voir le code/i })
      if (await code.count()) {
        await code.first().click()
        codesOuverts++
      }
      await sansDebordX(niveau2, `l’écran suivant « ${nom} »`)
      await sansDebordX(corps, `le corps de la feuille, écran « ${nom} » ouvert`)
      await niveau2.getByRole('button', { name: 'Retour' }).click()
      await expect(niveau2).toBeHidden()
    }
    // Le snippet d'intégration est le contenu le plus large : s'il n'est ouvert nulle part, la mesure est verte et vide.
    expect(codesOuverts, 'aucun « Voir le code » ouvert : le contenu le plus large n’a pas été mesuré').toBeGreaterThan(0)
  })
})
