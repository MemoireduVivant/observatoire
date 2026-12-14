// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { Statut } from '@/types'

/**
 * Définition « espèce protégée » côté chaîne territoire (story 20-5, cadrage §5.2 bug B).
 *
 * Source UNIQUE (DRY) : câblée dans `ListePatrimoniale`, `KpiCards.buildKpiData` et
 * `statDataExtractors.extractListePatrimoniale`. Ne PAS réintroduire de logique
 * `startsWith('LR')` / `startsWith('PN')` codée en dur — c'était le bug (« tout ce qui
 * n'est pas Liste Rouge » ⇒ ~14 faux positifs : conventions, directives, PNA, ZNIEFF,
 * SENSIBILITE, et même REGLSO « réglementation sans objet »).
 *
 * La vraie définition, relevée en base : `taxonomie.v_bdc_status.regroupement_type = 'Protection'`
 * ⇔ exactement `cd_type_statut IN ('PN', 'PR')` (Protection nationale + régionale). Rien d'autre.
 * Le champ `'REGROUPEMENT TYPE (statuts)'` est exposé par la route `/api/territoires/statuts`
 * (projection de `v_bdc_status.regroupement_type`).
 *
 * ⚠️ Ne PAS fusionner avec `especeStatuts.isProtection` : shape distinct (`EspeceStatutBdc`,
 * fiche espèce) — deux types ⇒ deux helpers.
 */
export const PROTECTION_REGROUPEMENT = 'Protection'

/** Vrai ssi ce statut appartient au regroupement réglementaire `Protection` (PN/PR). */
export function isStatutProtection(s: Statut): boolean {
  return s['REGROUPEMENT TYPE (statuts)'] === PROTECTION_REGROUPEMENT
}

/** Vrai ssi au moins un des statuts de l'espèce est un statut de protection (PN/PR). */
export function hasProtectionStatut(statuts: readonly Statut[]): boolean {
  return statuts.some(isStatutProtection)
}

/**
 * Les `cd_type_statut` du regroupement `Protection`, relevés en base (voir l'en-tête) : pour une
 * surface qui n'a que le CODE du type, le catalogue de l'accueil Espèce (`statuts_regl`, story
 * `backlog-filtres-especes-3`), qui ne sert pas le regroupement. Lu par le raccourci
 * « Patrimoniales » (story `backlog-filtres-especes-12`). Garde d'équivalence :
 * `statutProtection.test.ts`.
 */
export const CD_TYPES_PROTECTION: ReadonlySet<string> = new Set(['PN', 'PR'])

/** Vrai ssi ce code de type de statut est un type de protection (PN/PR). */
export function estCodeProtection(cdTypeStatut: string): boolean {
  return CD_TYPES_PROTECTION.has(cdTypeStatut)
}
