// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — Story S5 (ADR-18Cx-01 D3/D4) : grisage terminal territoire (no-DB).
 *
 * Vérifie le bout-en-bout du correctif « ne pas effondrer sur 1 cercle unique » sur le
 * renderer `GroupBubble` d'une page territoire. On atterrit DIRECTEMENT sur l'état terminal
 * via les params de cascade restaurés par `applyFiltersFromURL` (`?ordre=&famille=`) — plus
 * robuste que piloter un drill SVG par clics successifs. Mocks enrichis LOCALEMENT (le
 * fixture partagé `MOCK_TAXONOMIE` n'a qu'une seule famille) : 2 familles (Corvidae, Turdidae)
 * partageant l'ordre `Passeriformes` ⇒ au terminal famille la fratrie doit être CONSERVÉE.
 *
 * Le grisage fin (couleur d'origine du nœud sélectionné vs frères grisés, D4) est verrouillé
 * par les tests unitaires conteneurs (`GroupBubble.drill-terminal.test.tsx`) — l'assertion SVG
 * de la couleur de remplissage est volontairement évitée ici (fragile). L'E2E garantit le
 * point cardinal de S5 : au terminal, le dataset n'est PAS réduit à 1 bulle.
 */
import { test, expect } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from './helpers/mock-api'
import { memeChemin } from './helpers/memeChemin'

const TYPE = 'znieff'
const CODE = MOCK_ZONE_CODE

// Synthèse enrichie : 2 espèces (cohorte de 2 familles sous le même ordre).
const RICH_SYNTHESE = [
  { 'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2023, 'Cd Ref': '5001', 'Nb Obs': 80 },
  { 'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2023, 'Cd Ref': '5002', 'Nb Obs': 60 },
]

const makeTax = (cdRef: string, nomValide: string, famille: string) => ({
  'Cd Nom': cdRef, 'CD REF (taxonomie)': cdRef,
  'Nom Valide': nomValide, 'Nom Complet': `${nomValide} L.`, 'Nom Vern': nomValide,
  'Group1 Inpn': 'Oiseaux', 'Group2 Inpn': 'Passereaux', 'Group3 Inpn': '',
  'Ordre': 'Passeriformes', 'Famille': famille, 'Classe': 'Aves',
  'Phylum': 'Chordata', 'Regne': 'Animalia',
  'Rang': '', 'Sous Famille': '', 'Tribu': '', 'URL': '', 'Gbif Id': '',
  'Afficher Niveau': '', 'Afficher Niveau good': '', 'Habitat': '',
})

const RICH_TAXONOMIE = [
  makeTax('5001', 'Corvus corone', 'Corvidae'),
  makeTax('5002', 'Turdus merula', 'Turdidae'),
]

// État terminal famille : ordre retenu (parent) + famille sélectionnée (filtre propre).
const TERMINAL_URL = withCleanPreview(
  `/territoire/${TYPE}/${CODE}?ordre=Passeriformes&famille=Corvidae`,
)

test.describe('S5 — grisage terminal territoire (GroupBubble)', () => {
  test.beforeEach(async ({ page }) => {
    await mockTerritoireAPIs(page, TYPE, CODE)
    // Overrides locaux (enregistrés APRÈS ⇒ précédence Playwright) : données riches.
    await page.route(
      url => { const u = new URL(url); return memeChemin(u, '/api/territoires/synthese') && u.searchParams.get('type') === TYPE && u.searchParams.get('code') === CODE },
      r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RICH_SYNTHESE) }),
    )
    await page.route(
      url => { const u = new URL(url); return memeChemin(u, '/api/territoires/taxonomie') && u.searchParams.get('type') === TYPE && u.searchParams.get('code') === CODE },
      r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RICH_TAXONOMIE) }),
    )
    await page.goto(TERMINAL_URL)
    await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 15_000 })
  })

  test('au terminal famille, la fratrie est conservée (≥2 bulles, PAS un cercle unique)', async ({ page }) => {
    // Le renderer « Groupes taxonomiques » est defaultVisible.
    await expect(page.getByRole('heading', { name: /^Groupes taxonomiques/i }).first()).toBeVisible({ timeout: 15_000 })

    // Cardinal S5 : les DEUX familles sous l'ordre retenu sont rendues DANS LE SVG du chart
    // (cohorte parent conservée). Sans l'exclusion du filtre propre, seule 'Corvidae'
    // subsisterait (effondrement). Scopé à `svg text` pour exclure un éventuel rendu hors-chart.
    await expect(page.locator('svg text', { hasText: 'Corvidae' }).first()).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('svg text', { hasText: 'Turdidae' }).first()).toBeVisible({ timeout: 15_000 })
  })
})
