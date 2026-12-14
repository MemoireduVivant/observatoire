// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR des features beta (story 14-4) — types, liste des flags, défaut.
 *
 * ⚠️ **Pourquoi ce module existe séparément de `betaFeatures.ts`.**
 * `betaFeatures.ts` porte le résolveur, donc importe `pool` (`new Pool()` au top-level =
 * side effect). Or le gate beta vit côté CLIENT (`ShareContext`, `shareExportHelpers`) : il
 * lui faut la FORME et le DÉFAUT, jamais le résolveur. Importer `betaFeatures.ts` depuis un
 * Client Component ne casse le build que si le tree-shaking échoue à éliminer `pool` — le
 * bundle client n'y tient donc que par une optimisation, pas par un contrat. Ce module-ci
 * est sans dépendance : le client peut le consommer sans réserve, et un futur side effect
 * ajouté à `betaFeatures.ts` ne peut plus casser le bundle.
 *
 * `betaFeatures.ts` **réexporte** ces symboles : il reste le point d'entrée unique côté
 * serveur (`import { DEFAULT_BETA_FEATURES, resolveBetaFeatures } from '@/lib/betaFeatures'`),
 * et rien n'oblige à connaître ce découpage pour l'utiliser.
 */

/** Un flag beta = une capacité encore en test, gouvernée instance par instance. */
export type BetaFlag = 'pdf' | 'fiche_synthese' | 'presentation'

/**
 * Liste des capacités actuellement en beta. **Source de vérité unique** : ajouter un 4ᵉ flag
 * ici (+ son entrée de mapping dans `shareExportHelpers.ts`) suffit ; sortir une feature de
 * beta = retirer son entrée — sa ligne quitte la section « Fonctionnalités en test » de
 * `/admin/partage` et redevient un toggle de COMPOSITION dans le panneau de sa surface, sans
 * migration (14-4 D10 ; 14-5 D8). C'est pourquoi la clé de composition d'une feature beta reste
 * PRÉSENTE dans `share_config` : elle doit avoir un toggle où retomber.
 */
export const BETA_FLAGS: readonly BetaFlag[] = ['pdf', 'fiche_synthese', 'presentation']

/** Les 3 booléens résolus — jamais `undefined`, jamais un flag manquant (AC4). */
export type ResolvedBetaFeatures = Record<BetaFlag, boolean>

/**
 * Défaut **OFF** — appliqué quand la clé est absente, la DB indisponible, ou la valeur
 * illisible (D7). C'est aussi le fallback client quand le store n'est pas hydraté (AC12) :
 * à l'inverse du fallback de COMPOSITION (`DEFAULT_SHARE_CONFIG`, étape 3 de la cascade
 * `getShareConfig`) qui est fail-OPEN, le fallback beta est **fail-safe** — divergence voulue,
 * une capacité en test ne s'expose jamais par accident.
 */
export const DEFAULT_BETA_FEATURES: ResolvedBetaFeatures = {
  pdf: false,
  fiche_synthese: false,
  presentation: false,
}
