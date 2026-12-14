// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * B12a — le SQL de référence **E1** pris à sa source de production.
 *
 * ⛔ **Lecture seule, aucun effet de bord au chargement** : ce module est importé par le
 * spike `spike_perf_b12a_mailles_territoire.ts`, par `spike_perf_b12b_formes.ts` ET par la
 * garde `scripts/__tests__/spikeB12aE1Source.test.ts`. Il n'ouvre aucune connexion — précédent
 * `scripts/perf/relativeCore.ts`.
 *
 * ## D'où vient E1
 *
 * E1 est le SQL des points de `/api/territoires/points`. Jusqu'à la story
 * `backlog-sensibilite-5a`, il était écrit en littéral de gabarit DANS la route et ce module
 * l'en EXTRAYAIT à l'exécution (voie 1 de D3 de B12a : une extraction ne peut pas diverger de
 * sa source puisqu'elle EST sa source ; la voie 3, recopier sans lien, reste interdite).
 * Depuis la 5a, la route lit la couche de diffusion par l'accesseur
 * (`src/lib/sensibilite/lectureObservations.ts`) : E1 a un constructeur exporté, comme
 * `buildTerritoiresCountQuery` pour B0, et ce module l'IMPORTE. Même propriété, plus forte :
 * c'est l'objet que la route exécute, pas un texte relu.
 *
 * ⚠️ Les mesures archivées de B12a et B12b (2026-09) portaient sur l'E1 d'avant, qui lisait
 * `gn_synthese`. Un nouveau passage du spike mesure l'E1 servie aujourd'hui, et n'a de sens
 * que sur une base où la couche est construite.
 *
 * Paramètres d'E1, inchangés : `[type_code, area_code, limite, …règnes]`.
 */
import { sqlPointsZone } from '../../src/lib/sensibilite/lectureObservations'

/** Chemin, relatif à la racine du dépôt, de la route qui EXÉCUTE E1. */
export const CHEMIN_ROUTE_E1 = 'src/app/api/territoires/points/route.ts'

/** Chemin du constructeur qui PORTE E1 (la route l'appelle, ce module l'importe). */
export const CHEMIN_SOURCE_E1 = 'src/lib/sensibilite/lectureObservations.ts'

/** E1 pour un périmètre de règnes donné (`[]` : périmètre libre, aucune clause). */
export function sqlE1(regnes: readonly string[]): string {
  // La zone et la limite sont des paramètres positionnels : elles n'entrent pas dans le texte.
  return sqlPointsZone({ zone: { typeCode: '', areaCode: '' }, perimetre: { regnes }, limite: 0 }).sql
}

/** E1 sur une instance au périmètre libre (clause et paramètres vides, `docs/data-loading.md` §Périmètre de règnes). */
export function sqlE1PerimetreLibre(): string {
  return sqlE1([])
}
