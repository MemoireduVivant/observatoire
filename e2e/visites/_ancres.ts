// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-3-ancres` (AC2, AC3) : outils partagés des deux specs de présence des ancres.
 *
 * Une ancre « présente » veut dire UN élément visible : la page monte souvent deux instances (la
 * barre latérale masquée par CSS et celle du tiroir), et l'orchestrateur vise la visible. Deux
 * visibles, ce serait une bulle posée au hasard.
 */
import { expect, type Page, type Route } from '@playwright/test'
import { FIXTURES_ESPECES, withFicheBypass, mockEspeceClientAPIs } from '../fiches-especes/fixtures'

export async function uneSeuleVisible(page: Page, ancre: string, cle?: string): Promise<void> {
  const sel = cle === undefined ? `[data-tour="${ancre}"]` : `[data-tour="${ancre}"][data-tour-cle="${cle}"]`
  const visibles = page.locator(sel).filter({ visible: true })
  await expect(visibles, `${sel} : un seul élément visible`).toHaveCount(1)
}

/** Deux statuts, pour que le bloc « Détail des statuts » se rende (il rend `null` sans statut). */
const STATUTS = [
  {
    cd_type_statut: 'PN', code_statut: 'NAR2', label_statut: 'Article 2', cd_sig: 'TERFXFR',
    lb_type_statut: 'Protection nationale', regroupement_type: 'Protection', rq_statut: null, cd_doc: null,
    full_citation: null, doc_url: null, niveau_admin: 'État', cd_iso3166_2: null,
  },
  {
    cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'Vulnérable', cd_sig: 'TERFXFR',
    lb_type_statut: 'Liste rouge nationale', regroupement_type: 'Liste rouge', rq_statut: null, cd_doc: null,
    full_citation: null, doc_url: null, niveau_admin: 'État', cd_iso3166_2: null,
  },
]

export const ESPECE_FICHE = FIXTURES_ESPECES.lutraLutra

/** La fiche de la Loutre sans base, statuts compris. */
export async function ouvrirFicheAvecStatuts(page: Page): Promise<void> {
  const esp = ESPECE_FICHE
  await withFicheBypass(page)
  await mockEspeceClientAPIs(page, esp.cdRef, { espece: esp })
  // Enregistrée APRÈS celle de `mockEspeceClientAPIs` : la dernière route posée l'emporte.
  await page.route(
    (u) => new URL(u).pathname.replace(/\/$/, '') === `/api/especes/${esp.cdRef}/identite`,
    (r: Route) =>
      r.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          identite: {
            cd_ref: String(esp.cdRef), lb_nom: esp.nomScientifique, nom_complet: esp.nomScientifique,
            nom_vern: esp.nomVern, lb_auteur: 'L.', group1_inpn: esp.taxo.group1, group2_inpn: esp.taxo.group2,
            regne: esp.taxo.regne, phylum: esp.taxo.phylum, classe: esp.taxo.classe, ordre: esp.taxo.ordre,
            famille: esp.taxo.famille, genre: esp.nomScientifique.split(' ')[0], cdRefAncetres: esp.cdRefAncetres,
          },
          statuts: STATUTS,
        }),
      }),
  )
  await page.goto(`/espece/${esp.cdRef}/`)
}
