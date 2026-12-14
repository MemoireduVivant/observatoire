// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — Responsive desktop territoire (Story 20-8)
 *
 * Couvre l'AC6 automatisable de la story 20-8 : sur un laptop dont la largeur CSS
 * effective est 1024-1280px, le bandeau d'en-tête territoire (retour + titre + stats +
 * actions) doit passer en disposition « ordinateur » (une seule rangée) dès `lg` (1024),
 * au même seuil que la grille des dashboards — plus de mode « tablette » (bandeau empilé
 * au-dessus de graphiques déjà en 2 colonnes).
 *
 * Deux viewports desktop couverts : 1024×768 (bord bas de la plage `lg`, cas le plus
 * serré → compaction sous tension) et 1280×800 (bord `xl`, gaps/min-w pleins restaurés).
 *
 * Assertions géométriques (boundingBox / scrollWidth) plutôt que des classes CSS : on
 * teste le RENDU, pas l'implémentation. La suite tourne sans DB en CI via le mock
 * `mockTerritoireAPIs` + `withCleanPreview` (cf. e2e/README.md). Miroir direct du
 * squelette responsive-mobile.spec.ts (mêmes helpers waitForTerritoirePage /
 * skipIfAccessGateActive).
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE
const TERRITOIRE_URL = withCleanPreview(`/territoire/${TYPE}/${CODE}`)

const DESKTOP_PROFILES = [
  { name: 'Laptop 1024', viewport: { width: 1024, height: 768 } },
  { name: 'Laptop 1280', viewport: { width: 1280, height: 800 } },
] as const

async function waitForTerritoirePage(page: import('@playwright/test').Page) {
  // Donner 1.5s au middleware Next.js pour traiter une éventuelle redirection vers /acces.
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(500)
  if (await skipIfAccessGateActive(page)) return
  // Bouton "Retour à l'accueil" rendu immédiatement (pas conditionnel sur les data)
  await expect(
    page.getByRole('button', { name: /retour à l.accueil/i }).first()
  ).toBeVisible({ timeout: 15_000 })
}

for (const profile of DESKTOP_PROFILES) {
  test.describe(`Responsive desktop territoire — ${profile.name}`, () => {
    test.use({ viewport: profile.viewport })

    test.beforeEach(async ({ page }) => {
      await mockTerritoireAPIs(page, TYPE, CODE)
    })

    // ─── AC6a — Bandeau header en disposition row (≥ lg) ──────────────────────
    // Réécrit par `backlog-mobile-4-rythme-vertical-fiches` (T7), puis par
    // `backlog-mobile-9-tete-fiche-cadres-separes-ordinateur` (AC8) : à 1024 et plus, la tête
    // retrouve ses cadres séparés d'avant mobile-4. Retour, titre, chiffres et actions (ces deux
    // derniers quand ils sont rendus ; sans base, les `features` par défaut ne rendent aucune
    // action) sont des segments FRÈRES sur une même rangée, dans cet ordre de gauche à droite.
    test('AC6a — Bandeau header en une seule rangée (retour, titre, chiffres, actions)', async ({ page }) => {
      await page.goto(TERRITOIRE_URL)
      await waitForTerritoirePage(page)
      if (await skipIfAccessGateActive(page)) return

      const tete = page.locator('[data-tete-fiche]')
      await expect(tete, 'une seule tête').toHaveCount(1)
      const recouvrementY = (a: { y: number; height: number }, b: { y: number; height: number }) =>
        a.y < b.y + b.height && b.y < a.y + a.height

      const segments = [
        { nom: 'retour', loc: tete.locator('[data-cadre-tete="retour"]') },
        { nom: 'titre', loc: tete.locator('[data-cadre-tete="titre"]') },
        { nom: 'chiffres', loc: page.getByTestId('territoire-header-kpis') },
        { nom: 'actions', loc: tete.locator('[data-cadre-tete="actions"]') },
      ]
      const boites: Array<{ nom: string; x: number; y: number; width: number; height: number }> = []
      for (const s of segments) {
        if (!(await s.loc.count())) continue
        const b = await s.loc.first().boundingBox()
        if (b) boites.push({ nom: s.nom, ...b })
      }
      expect(boites.map((b) => b.nom), 'retour et titre sont rendus').toEqual(
        expect.arrayContaining(['retour', 'titre']),
      )
      for (const b of boites.slice(1)) {
        expect(
          recouvrementY(boites[0], b),
          `retour et ${b.nom} doivent être sur la même rangée à ${profile.viewport.width}px`,
        ).toBe(true)
      }
      const parX = [...boites].sort((a, b) => a.x - b.x).map((b) => b.nom)
      expect(parX, `ordre de gauche à droite à ${profile.viewport.width}px`).toEqual(boites.map((b) => b.nom))
    })

    // ─── AC6b — Pas de scroll horizontal (compaction 1024-1280) ───────────────
    test('AC6b — Aucun scroll horizontal du document', async ({ page }) => {
      await page.goto(TERRITOIRE_URL)
      await waitForTerritoirePage(page)
      if (await skipIfAccessGateActive(page)) return

      const noHScroll = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      )
      expect(noHScroll, `pas de scroll horizontal à ${profile.viewport.width}px`).toBe(true)
    })
  })
}
