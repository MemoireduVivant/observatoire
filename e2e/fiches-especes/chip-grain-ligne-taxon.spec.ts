// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — chip entonnoir HONNÊTE sur les axes GRAIN-LIGNE de la fiche TAXON (story 18-4, AC5)
 * + chip « tous filtres actifs » (re-dérive OU surligne), retirables sur place (story 18-8).
 *
 * Verrouille SANS DB (bypass `obs_e2e_bypass` + mocks `page.route`) la correction du faux
 * négatif silencieux TR3/D1/D2 de l'audit 18-0 : avant 18-4, poser un axe grain-ligne
 * (« Affiner sous… » / « Liste Rouge ») re-dérivait Richesse / Listes rouges / phéno SANS
 * aucune affordance (le type `FicheChipAxis` n'en connaissait que 4 + clés absentes de la
 * table). Désormais le chip « entonnoir » APPARAÎT sur chaque carte re-dérivée.
 *
 * Story 18-8 (abrogation « chip ⟺ re-dérivation ») : le chip liste DÉSORMAIS aussi les axes
 * de SURLIGNAGE (mois sur la phéno), et le compteur SOMME les deux natures. Chaque ligne est
 * retirable sur place (retrait GLOBAL).
 *
 * ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` (D6) — le popover ne DIT plus
 * la nature : les deux préfixes verbes (« Mis en évidence · » / « Filtré · ») ont été retirés du
 * rendu, parce que le popover territoire n'en a jamais porté. La distinction filtre/surlignage
 * existe toujours dans le TYPE (`ChipNature`, toujours calculée) — ce sont les mots qui tombent,
 * pas le modèle. Les sélecteurs ci-dessous portent donc le libellé NU.
 *
 * Recette (doc 18-0 §TR3, réutilisée de filtres-statut-contexte-espece-taxon.spec.ts) :
 *   - `mockFicheObsFiltrables(OBS_FILTRABLES_CANIDAE)` → matière grain-ligne (LR {LC,VU}, ≥2
 *     sous-groupes) ⇒ contrôle « Affiner sous… » présent + axe LR re-dérivant ;
 *   - `mockTaxonStatutsCube` (cube `/statuts` non vide) ⇒ `hasStatutViz` ⇒ `listesRouges`
 *     entre dans `statsOrder` (sinon la carte LR n'est pas montée).
 *   `richesseAnnuelle` est seedée par défaut (taxon, story 18-3).
 *
 * Sur une fiche, la SEULE source de `svg.lucide-funnel` est le chip P7 ⇒ oracle fiable.
 * CI = source de vérité (la passe sans DB peut diverger localement).
 *
 * Dépend de l'audit 18-0 (findings TR3/D1/D2) ; recette chip LR héritée de 18-2.
 *
 * @story epic18-4-honnetete-feedback-filtre-axes-taxon
 * @depends-on src/lib/fiches/ficheChipAxes.ts
 * @depends-on src/components/fiche-taxon/sections/FichePromotedChartCard.tsx
 * @invariant testId fiche-chart-richesseAnnuelle (carte re-dérivée porteuse du chip grain-ligne)
 * @invariant testId fiche-chart-listesRouges (carte re-dérivée porteuse du chip grain-ligne)
 */
import { test, expect, type Page, type Locator } from '@playwright/test'
import {
  FIXTURES_TAXONS_SUPRA,
  withFicheBypass,
  mockTaxonClientAPIs,
  chipsEntonnoir,
} from './fixtures'
import {
  mockFicheTerritoires,
  mockFicheObsFiltrables,
  OBS_FILTRABLES_CANIDAE,
  TERRITOIRES_CROSS,
  PHENO_CROSS,
} from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae // famille 186214

/** Navigue ; skip propre si le gate `site_access` redirige vers /acces. */
async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

/** La `modern-card` ancêtre d'un chart promu (le chip vit dans son en-tête). */
function promotedCard(page: Page, statKey: string): Locator {
  return page
    .getByTestId(`fiche-chart-${statKey}`)
    .locator('xpath=ancestor::div[contains(@class,"modern-card")][1]')
}
/** Chips entonnoir (icône lucide Filter, classe `lucide-funnel` : voir `chipsEntonnoir`) sous un scope donné. */
const funnelChips = (scope: Page | Locator): Locator => chipsEntonnoir(scope)

const affinerCtrl = (page: Page) => page.getByTestId('fiche-affiner-taxo')

/**
 * Cube `/statuts` taxon NON vide (recette TR3) — fait entrer `listesRouges` dans `statsOrder`
 * (`hasStatutViz`), cohérent avec `OBS_FILTRABLES_CANIDAE` (LR {LC,VU}). Réplique de
 * filtres-statut-contexte-espece-taxon.spec.ts (18-2).
 */
async function mockTaxonStatutsCube(page: Page, rang: string, cdRef: number): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  await page.route(
    (url) => new URL(url).pathname.replace(/\/$/, '') === `${base}/statuts`,
    (r) =>
      r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          especes: [
            { cd_ref: '60585', group2_inpn: 'Mammifères', lrCode: 'LC', protege: false, znieff: false, annees: [{ an_obs: 2023, nb_obs: 350 }] },
            { cd_ref: '60577', group2_inpn: 'Mammifères', lrCode: 'VU', protege: true, znieff: false, annees: [{ an_obs: 2023, nb_obs: 150 }] },
          ],
        }),
      }),
  )
}

/** Montage commun (taxon + grain-ligne + cube statuts). */
async function setupTaxon(page: Page): Promise<boolean> {
  await withFicheBypass(page)
  await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
    stats: { nbObs: 500, pheno: PHENO_CROSS },
    especes: [
      { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 350, lrCode: 'LC' },
      { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 150, lrCode: 'VU', protege: true },
    ],
  })
  await mockFicheTerritoires(page, TERRITOIRES_CROSS)
  await mockFicheObsFiltrables(page, OBS_FILTRABLES_CANIDAE)
  await mockTaxonStatutsCube(page, TAX.rang, TAX.cdRef)
  return gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`)
}

test.describe('18-4 — chip honnête sur axes grain-ligne (taxon)', () => {
  test('axe « Affiner sous… » (taxo) ⇒ chip entonnoir sur RICHESSE annuelle (AC1/AC5)', async ({ page }) => {
    if (!(await setupTaxon(page))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    // La carte richesse (seed taxon 18-3) est montée et SANS chip à l'état non filtré.
    await expect(promotedCard(page, 'richesseAnnuelle')).toBeVisible()
    await expect(funnelChips(promotedCard(page, 'richesseAnnuelle'))).toHaveCount(0)

    // Pose l'axe taxo single (« Vulpes vulpes ») — re-dérive la richesse du grain-ligne.
    const ctrl = affinerCtrl(page)
    await expect(ctrl).toBeVisible({ timeout: 15_000 })
    await ctrl.getByRole('radio', { name: 'Vulpes vulpes' }).check({ force: true })

    // Le mouvement n'est plus silencieux : la carte richesse porte désormais un chip entonnoir.
    await expect(funnelChips(promotedCard(page, 'richesseAnnuelle'))).toHaveCount(1)

    // Réversibilité : retirer l'affinage éteint le chip (plus aucun axe affectant actif).
    await page.getByRole('button', { name: "Retirer l'affinage Vulpes vulpes" }).click()
    await expect(funnelChips(promotedCard(page, 'richesseAnnuelle'))).toHaveCount(0)
  })

  test('axe « Liste Rouge » ⇒ chip entonnoir sur LISTES ROUGES (recette TR3, AC1/AC5)', async ({ page }) => {
    if (!(await setupTaxon(page))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    // La carte listes rouges est montée (hasStatutViz via cube) et SANS chip non filtré.
    await expect(promotedCard(page, 'listesRouges')).toBeVisible({ timeout: 15_000 })
    await expect(funnelChips(promotedCard(page, 'listesRouges'))).toHaveCount(0)

    // Pose l'axe LR via le dropdown partagé (story epic18-39b) — re-dérive la distribution statuts.
    // Ouvrir (zone label, jamais le centre où la croix « Effacer » apparaît) / cliquer l'option /
    // refermer le portail listbox (sinon il masquerait la carte testée dessous), comme `toggleMois`.
    const lrTrigger = page.getByRole('combobox', { name: 'Statuts de listes rouges' })
    await expect(lrTrigger).toBeVisible({ timeout: 15_000 })
    await lrTrigger.click({ position: { x: 6, y: 8 } })
    await page.getByRole('option', { name: /VU — Vulnérable/ }).click()
    await lrTrigger.click({ position: { x: 6, y: 8 } })

    // Le chip entonnoir apparaît sur la carte listes rouges (axe listeRouge déclaré affectant).
    await expect(funnelChips(promotedCard(page, 'listesRouges'))).toHaveCount(1)
  })
})

// story 18-21 — MOIS = dropdown partagé (`MonthSelect`). Toggle = ouvrir / cliquer l'option /
// refermer (le portail listbox masquerait sinon les éléments dessous).
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  // Clic ZONE LABEL (haut-gauche), jamais le centre : la croix « Effacer le filtre » occupe
  // le centre-droit dès qu'un mois est sélectionné (un clic centre viderait le filtre).
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

test.describe('18-8 — chip « tous filtres actifs » : mois (surlignage) + somme + retrait global', () => {
  test('phéno : mois (axe SURLIGNÉ) ⇒ chip « Mois » exposé, sommé à un filtre, retirable sur place (AC1/AC3/AC4)', async ({ page }) => {
    if (!(await setupTaxon(page))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })
    const pheno = promotedCard(page, 'phenologie')
    await expect(pheno).toBeVisible({ timeout: 15_000 })
    // État non filtré : aucun chip sur la phéno (le chip ne ment jamais sur un axe inactif).
    await expect(funnelChips(pheno)).toHaveCount(0)

    // (a) Pose un MOIS — il ne RE-DÉRIVE PAS la phéno (mois neutralisé), il la SURLIGNE. En 18-4
    //     ce mouvement était MUET ; story 18-8 : il produit désormais un chip entonnoir retirable.
    await toggleMois(page, 'Mai')
    await expect(funnelChips(pheno)).toHaveCount(1)
    // (b) Le popover liste la ligne « Mois » — libellé NU, issu de la table unique des deux
    //     mondes (D1/D6). Assertion via le bouton de retrait : c'est le seul nœud dont le nom
    //     accessible porte le libellé sans ambiguïté avec les contrôles de la carte.
    await expect(pheno.getByRole('button', { name: 'Supprimer le filtre Mois' })).toHaveCount(1)

    // (d) Pose AUSSI un axe re-dérivant (affinage taxo) → le compteur SOMME filtre + surlignage = 2.
    await affinerCtrl(page).getByRole('radio', { name: 'Vulpes vulpes' }).check({ force: true })
    await expect(pheno.getByRole('button', { name: 'Supprimer le filtre Taxon' })).toHaveCount(1)
    await expect(funnelChips(pheno).locator('xpath=..')).toHaveText('2')

    // (c) Retrait SUR PLACE du mois (surlignage) via le × du popover → vide l'axe `temporal` GLOBAL :
    //     le bouton « Mai » de la zone Filtres se dé-presse, et la ligne mois disparaît du popover.
    await funnelChips(pheno).hover()
    await pheno.getByRole('button', { name: 'Supprimer le filtre Mois' }).click()
    await expect(pheno.getByRole('button', { name: 'Supprimer le filtre Mois' })).toHaveCount(0)
    // Ne reste que l'affinage taxo (filtre) ⇒ compteur retombe à 1.
    await expect(funnelChips(pheno)).toHaveCount(1)
    await expect(pheno.getByRole('button', { name: 'Supprimer le filtre Taxon' })).toHaveCount(1)
  })
})
