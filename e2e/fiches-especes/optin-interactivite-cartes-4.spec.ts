// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E — interactivité PAR CARTE en mode dégradé volume + opt-in (story opt-in #4).
 *
 * Suite directe de #3 (qui ne révélait que la barre de filtres). Le bug corrigé : l'opt-in
 * ré-armait le re-fetch SERVEUR mais l'interactivité par carte restait gatée sur le `filterable`
 * GLOBAL (faux en dégradé) → SEULES KPI + Carte réagissaient ; les cartes server-backed
 * (annuels/phéno via l'override `/stats`) restaient en « Lecture seule » mensonger.
 *
 * Preuve décisive SANS DB : un taxon `donneesVolumineuses` part en LECTURE SEULE STRICTE. Après le
 * clic « Activer les filtres », l'override `/stats` (mocké) résout → les cartes SERVER-BACKED
 * redeviennent interactives : elles REFLÈTENT un filtre posé, donc ne signalent rien. Avant le fix,
 * elles restaient inertes sous le `filterable` GLOBAL et auraient porté la pilule d'état.
 *
 * ⚠️ AMENDÉ par `backlog-pilule-etat-unique` : l'instrument était le COMPTE de pilules
 * « Lecture seule » ; ces pilules n'existent plus en régime consultation, le compte serait parti
 * de 0 et le test serait devenu vert-et-aveugle. Le garde-fou anti-mensonge (AC5 : composition/sankey/calendrier/funnel
 * restent en lecture seule honnête) est verrouillé par les tests unitaires
 * (`FicheTaxonCrossFilterBinding.test.tsx` — non rejouable fidèlement sans les cubes /statuts /structure).
 *
 * ⛔ L'instrument N'EST PAS le texte « Cliquez pour filtrer » : ses occurrences vivent toutes dans
 *    un rendu `tooltip=` de Nivo, donc dans le DOM seulement pendant le SURVOL d'une marque. Un
 *    spec qui ne survole pas le compte toujours à 0 — vert par construction dans un sens,
 *    impossible à satisfaire dans l'autre.
 *
 * Sans DB : `withFicheBypass` + mocks `page.route`. CI = source de vérité.
 *
 * @story backlog-fiche-optin-4-interactivite-cartes-degrade
 * @invariant data-testid="fiche-card-observationsAnnuelles" SANS data-testid="non-filtre-observationsAnnuelles" sous filtre
 */
import { test, expect, type Page } from '@playwright/test'
import { FIXTURES_TAXONS_SUPRA, withFicheBypass, mockTaxonClientAPIs } from './fixtures'
import { mockFicheTerritoires, TERRITOIRES_CROSS, PHENO_CROSS } from './ficheFiltresFixtures'

const TAX = FIXTURES_TAXONS_SUPRA.canidae

async function gotoOrSkip(page: Page, url: string): Promise<boolean> {
  await page.goto(url)
  await page.waitForLoadState('domcontentloaded')
  if (page.url().includes('/acces')) {
    test.skip(true, 'Gate site_access actif — désactiver avant la passe E2E')
    return false
  }
  return true
}

// story 18-21 — MOIS = dropdown partagé (`MonthSelect`). Toggle = ouvrir / cliquer l'option /
// refermer (le portail listbox masquerait sinon les éléments dessous). Idiome repris VERBATIM de
// `chip-grain-ligne-taxon.spec.ts` / `borne-annee-degrade-18-38.spec.ts` — clic ZONE LABEL
// (haut-gauche), jamais le centre : la croix « Effacer le filtre » y occupe le centre-droit dès
// qu'un mois est sélectionné (un clic centre viderait le filtre qu'on vient de poser).
async function toggleMois(page: Page, name: string): Promise<void> {
  const trigger = page.getByRole('combobox', { name: "Mois d'observation" })
  await trigger.click({ position: { x: 6, y: 8 } })
  await page.getByRole('option', { name, exact: true }).click()
  await trigger.click({ position: { x: 6, y: 8 } })
}

test.describe('story opt-in #4 — interactivité par carte (au-delà de KPI + Carte)', () => {
  test('opt-in dégradé ⇒ les cartes server-backed REDEVIENNENT cliquables (affordance apparue)', async ({ page }) => {
    await withFicheBypass(page)
    await mockTaxonClientAPIs(page, TAX.rang, TAX.cdRef, {
      // volume élevé + drapeau ⇒ lecture seule stricte (override désarmé au montage). `annuel` non
      // vide ⇒ les cartes annuelles re-fetchées serveur portent une donnée à exposer après opt-in.
      stats: {
        nbObs: 250_000,
        donneesVolumineuses: true,
        pheno: PHENO_CROSS,
        annuel: [
          { an_obs: 2019, nb_obs: 120_000, nb_especes: 2 },
          { an_obs: 2020, nb_obs: 130_000, nb_especes: 2 },
        ],
      },
      especes: [
        { cdRef: 60585, nomValide: 'Vulpes vulpes', nbObs: 150_000 },
        { cdRef: 60577, nomValide: 'Canis lupus', nbObs: 100_000 },
      ],
    })
    // Matière territoires servie (NON tooLarge) ⇒ l'opt-in expose lieu/mois/année + ré-arme l'override.
    await mockFicheTerritoires(page, TERRITOIRES_CROSS)
    if (!(await gotoOrSkip(page, `/taxon/${TAX.rang}/${TAX.cdRef}`))) return

    await expect(page.getByTestId('fiche-taxon-supra-content')).toBeVisible({ timeout: 15_000 })

    // ⚠️ story backlog-pilule-etat-unique — L'INSTRUMENT CHANGE, LE SUJET NON. Ce test comptait
    // les pilules « Lecture seule » et vérifiait leur CHUTE. Ces pilules n'existent plus en régime
    // consultation (aucun filtre n'y est posable depuis l'écran) : le compte partirait de 0 et le
    // test serait devenu vert-et-aveugle.
    //
    // ⛔ NE PAS ré-ancrer sur le texte « Cliquez pour filtrer » : ses ~70 occurrences vivent TOUTES
    //    dans un rendu `tooltip=`/`sliceTooltip=` de Nivo, donc dans le DOM UNIQUEMENT pendant le
    //    survol d'une marque. Sans `hover()`, `toHaveCount(0)` est trivialement vrai et
    //    `toBeGreaterThan(0)` ne peut jamais passer.
    //
    // Instrument retenu : l'ÉTAT DE LA CARTE ANNUELLE, statiquement observable. Elle est
    // server-backed (hors `OPTIN_VERBATIM_READONLY_KEYS`) ⇒ une fois l'override résolu, elle
    // re-dérive et ne porte PAS la pilule « Non filtré » MÊME AVEC UN FILTRE POSÉ. Avant le fix #4,
    // l'interactivité restait gatée sur le `filterable` GLOBAL (faux en dégradé) : la carte restait
    // inerte et portait donc la pilule dès le premier filtre. C'est cette régression-là qu'on attrape.
    const carteAnnuelle = page.getByTestId('fiche-card-observationsAnnuelles')
    const piluleAnnuelle = page.getByTestId('non-filtre-observationsAnnuelles')

    // État initial (lecture seule stricte) : zéro pilule d'état sur toute la page (AC1).
    await expect(page.locator('[data-testid^="non-filtre-"]')).toHaveCount(0)

    // Opt-in : le bandeau s'efface, la barre de filtres apparaît (parité #3) + l'override se ré-arme.
    const bouton = page.getByTestId('fiche-optin-bouton')
    await expect(bouton).toBeVisible()
    await bouton.click()
    await expect(page.getByTestId('fiche-filtres')).toBeVisible({ timeout: 15_000 })

    // ANCRE POSITIVE — sans elle, les deux absences ci-dessous n'auraient aucun sujet : une page
    // vide les rendrait vertes. C'est la faute que cette story reproche aux tests qu'elle remplace.
    await expect(carteAnnuelle).toBeVisible({ timeout: 15_000 })

    // Aucun filtre encore posé ⇒ toujours zéro pilule d'état (AC1 en régime opt-in armé).
    await expect(piluleAnnuelle).toHaveCount(0)

    // CŒUR #4 — un filtre UTILISATEUR est posé : la carte annuelle, redevenue interactive via
    // l'override `/stats`, le reflète et ne signale donc RIEN. Avant le fix, elle était inerte
    // (seules KPI + Carte échappaient au gate global) et aurait porté la pilule ici.
    await toggleMois(page, 'Mai')
    // PREUVE que le filtre est bien posé — sans elle, l'absence de pilule ci-dessous serait verte
    // pour la mauvaise raison (un `toggleMois` qui n'aurait pas pris). Le trigger `CustomSelect`
    // reflète la sélection UNIQUE par son libellé (`getCondensedLabel` : 1 mois ⇒ « Mai »).
    await expect(page.getByRole('combobox', { name: "Mois d'observation" })).toContainText('Mai')
    await expect(piluleAnnuelle).toHaveCount(0)
  })
})
