// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — chip de parité étendu aux CUBES + aux NON-CARTES (KPI / carte), story 18-15.
 *
 * Ferme le dernier lot du champ `chip` du contrat de parité : avant 18-15, les 6 cubes drillaient
 * (18-10/11) mais n'avaient pas de chip propre, et le KPI / la carte n'en avaient aucun. Cette passe
 * verrouille SANS DB (bypass `obs_e2e_bypass` + mocks `page.route`) :
 *   - CUBE : poser un filtre Liste Rouge ⇒ le chip apparaît sur `waffleStatuts` (cube re-dérivé),
 *     retirable sur place ;
 *   - NON-CARTE (KPI) : poser un MOIS ⇒ le chip « Mois » apparaît sur les chiffres clés —
 *     anti-régression du 🔴 (le brief croyait à tort que le mois n'affecte pas le KPI : il LE re-dérive) ;
 *   - HONNÊTETÉ : sous les MÊMES filtres (mois + liste rouge), la CARTE n'affiche QUE le mois — le
 *     filtre liste rouge ne la concerne pas (elle ne re-fetch que mois/année) ⇒ axe inapplicable ABSENT.
 *
 * Recette héritée de `chip-grain-ligne-taxon.spec.ts` (ne PAS la casser) : `mockFicheObsFiltrables`
 * (matière grain-ligne, LR {LC,VU}) + cube `/statuts` non vide (`hasStatutViz` ⇒ waffle/listesRouges
 * montés). `waffleStatuts` + `fiche.kpi` + carte sont `defaultVisible:true`. CI = source de vérité.
 *
 * ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` (D6) — les libellés du popover sont
 * NUS : les préfixes verbes « Filtré · » / « Mis en évidence · » ont été retirés du rendu (le popover
 * territoire n'en a jamais porté). La nature reste dans le TYPE, elle n'est plus dite. Les assertions
 * passent par le nom accessible du bouton de retrait — non ambigu, contrairement à un `getByText`
 * sur un libellé nu qui pourrait accrocher un contrôle de la carte.
 *
 * @story epic18-15-chip-parite-cubes-non-cartes
 * @depends-on src/lib/fiches/ficheChipAxes.ts
 * @depends-on src/components/fiche-taxon/FicheChipBadge.tsx
 * @invariant testId fiche-kpi-surface (KPI porteur du chip non-carte)
 * @invariant testId fiche-chart-waffleStatuts (cube re-dérivé porteur du chip)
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
/** Chips entonnoir (icône lucide Filter, classe `lucide-funnel` : voir `chipsEntonnoir`) sous un scope donné — sur une fiche, seule source = chip P7. */
const funnelChips = (scope: Page | Locator): Locator => chipsEntonnoir(scope)

const kpiSurface = (page: Page): Locator => page.getByTestId('fiche-kpi-surface')
const carteSection = (page: Page): Locator => page.locator('section[data-section-key="carte"]')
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

/** Cube `/statuts` taxon NON vide ⇒ `hasStatutViz` (waffle/listesRouges montés). */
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
            // Quatre espèces à statut de plus : le waffle est soumis à la porte de masse (≥ 5 espèces
            // à statut) et, sous le seuil, il est ABSENT depuis `backlog-statuts-c3` (`316f0ea1`,
            // 2026-08-05), plus remplacé par une mention. Hors grain : elles ne re-dérivent rien.
            ...['9001', '9002', '9003', '9004'].map((cd_ref) => ({
              cd_ref, group2_inpn: 'Mammifères', lrCode: 'VU', protege: false, znieff: false,
              annees: [{ an_obs: 2023, nb_obs: 1 }],
            })),
          ],
        }),
      }),
  )
}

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

// story epic18-39b — LR passé de chips au dropdown partagé (`CustomSelect`, parité look territoire).
// Pose l'axe LR='VU' : ouvrir le combobox (zone label, jamais le centre où la croix « Effacer »
// apparaît une fois sélectionné) / cliquer l'option / refermer le portail listbox (sinon il
// masquerait les cartes testées dessous).
async function poseLrVU(page: Page): Promise<void> {
  const trigger = page.getByRole('combobox', { name: 'Statuts de listes rouges' })
  await expect(trigger).toBeVisible({ timeout: 15_000 })
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name: /VU — Vulnérable/ }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

test.describe('18-15 — chip parité cubes + non-cartes', () => {
  test('CUBE : filtre Liste Rouge ⇒ chip sur waffleStatuts (re-dérivé), retirable sur place', async ({ page }) => {
    if (!(await setupTaxon(page))) return
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const waffle = promotedCard(page, 'waffleStatuts')
    await expect(waffle).toBeVisible({ timeout: 15_000 })
    await expect(funnelChips(waffle)).toHaveCount(0)

    await poseLrVU(page)
    await expect(funnelChips(waffle)).toHaveCount(1)
    await expect(waffle.getByRole('button', { name: 'Supprimer le filtre Liste rouge' })).toHaveCount(1)

    // Retrait SUR PLACE via le × du popover (retrait GLOBAL) → le chip s'éteint.
    await funnelChips(waffle).hover()
    await waffle.getByRole('button', { name: 'Supprimer le filtre Liste rouge' }).click()
    await expect(funnelChips(waffle)).toHaveCount(0)
  })

  test('NON-CARTE (KPI) : un MOIS affiche un chip « Mois » (anti-régression 🔴)', async ({ page }) => {
    if (!(await setupTaxon(page))) return
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const kpi = kpiSurface(page)
    await expect(kpi).toBeVisible({ timeout: 15_000 })
    await expect(funnelChips(kpi)).toHaveCount(0)

    // Le mois RE-DÉRIVE le KPI (contrairement au brief) ⇒ il DOIT apparaître dans le chip.
    await toggleMois(page, 'Mai')
    await expect(funnelChips(kpi)).toHaveCount(1)
    await expect(kpi.getByRole('button', { name: 'Supprimer le filtre Mois' })).toHaveCount(1)

    // Retrait sur place du mois (retrait GLOBAL) ⇒ le chip du KPI disparaît.
    await funnelChips(kpi).hover()
    await kpi.getByRole('button', { name: 'Supprimer le filtre Mois' }).click()
    await expect(funnelChips(kpi)).toHaveCount(0)
  })

  test('HONNÊTETÉ : mois + liste rouge ⇒ la CARTE affiche les DEUX axes qu\'elle applique (LR appliqué depuis 18-37)', async ({ page }) => {
    if (!(await setupTaxon(page))) return
    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    const kpi = kpiSurface(page)
    const carte = carteSection(page)
    await expect(carte).toBeVisible({ timeout: 15_000 })

    // Pose les DEUX filtres.
    await toggleMois(page, 'Mai')
    await poseLrVU(page)

    // Le KPI re-dérive sur les DEUX ⇒ 2 lignes (Mois + Liste rouge).
    await expect(kpi.getByRole('button', { name: 'Supprimer le filtre Mois' })).toHaveCount(1)
    await expect(kpi.getByRole('button', { name: 'Supprimer le filtre Liste rouge' })).toHaveCount(1)

    // Honnêteté (cœur de la story) : le chip de la CARTE liste exactement les axes qu'elle
    // APPLIQUE. À l'écriture de cette spec (18-15, 2026-06-20), la carte ignorait la liste rouge.
    // Depuis 18-37 (`26235c25`, 2026-06-22), elle l'applique en mode servi (grain-ligne présent,
    // canal `cd_refs`) : les DEUX axes y figurent. Le cas dégradé, où la liste rouge reste
    // inapplicable à la carte, est verrouillé par `carte-mailles-reactive-lr-18-37.spec.ts`.
    await expect(funnelChips(carte)).toHaveCount(1)
    await expect(carte.getByRole('button', { name: 'Supprimer le filtre Mois' })).toHaveCount(1)
    await expect(carte.getByRole('button', { name: 'Supprimer le filtre Liste rouge' })).toHaveCount(1)
  })
})
