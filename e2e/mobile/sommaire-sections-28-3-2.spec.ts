// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE SOMMAIRE PAR SECTION, sur téléphone : SANS LAYOUT, IL N'EXISTE PAS (story
 * `backlog-sommaire-11a`, AC3, AC11 ; ex-spec 28-3.2, AC11 et AC14).
 *
 * Depuis la story 11a (D-S4), créer une section dans le layout suffit à dire « je veux un sommaire »,
 * et sans section il n'y en a aucun, sur aucun appareil. Le serveur de cette suite tourne sans base,
 * donc sans ligne `layout_config` : il représente toute instance qui n'a créé aucune section. Ce que
 * cette spec prouvait sur le sommaire lui-même (deux gestes suffisent, l'atterrissage à
 * `scroll-margin-top`, le libellé de la section courante) a déménagé dans
 * `e2e/preview/sommaire-layout-sections-11a.spec.ts`, sur le serveur en bac à sable, avec la fixture
 * commune d'un layout à sections.
 *
 * ⛔ **`raisonDeSkip` est appelée AVANT `preparer`** : `withFicheBypass` **JETTE** quand
 * `OBS_E2E_BYPASS_SECRET` est absent, il ne skippe pas.
 * ⛔ **Les titres ne contiennent aucun des motifs exclus par le `--grep-invert` de la CI**
 * (`POST-INTERACTION`, `home (/)`, `territoire (/territoire/com`, `comparaison territoire`).
 */
import { test, expect } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { collectOverflowers } from './_fixtures/overflow'

test.describe.configure({ timeout: 180_000 })

/** Les trois surfaces longues qui montaient le sommaire avant la story 11a. */
const SURFACES = ['fiche-territoire', 'fiche-espece', 'fiche-taxon'] as const

test.describe('11a · sans section, aucun sommaire, aucune ancre, encart à plat (AC3)', () => {
  for (const id of SURFACES) {
    test(`${id} : ni déclencheur, ni réserve, ni ancre, et zéro débordement à 390 px`, async ({ page }) => {
      const route = ROUTES_VISITEUR.find((r) => r.id === id)!
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await route.preparer(page)

      // Défiler jusqu'en bas : le déclencheur ne paraissait qu'une fois la tête sortie de l'écran.
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' as ScrollBehavior }))
      await expect(page.getByTestId('section-toc-trigger'), `${route.libelle} : aucune pastille « Sommaire »`).toHaveCount(0)
      await expect(page.locator('[data-sommaire-reserve]'), `${route.libelle} : aucun espaceur de réserve`).toHaveCount(0)
      await expect(page.locator('[data-section]'), `${route.libelle} : aucune ancre de section`).toHaveCount(0)

      /* ⛔ `collectOverflowers(page)` est appelé NU : la garde `overflowDetecteurCablage.test.ts`
         réserve le second argument au seul auto-test du détecteur. */
      expect(await collectOverflowers(page), `${route.libelle} : débordement horizontal`).toEqual([])
    })
  }
})
