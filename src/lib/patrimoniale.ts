// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Ce qu'est une espèce « patrimoniale »** : sa Liste rouge retenue appartient aux catégories
 * que l'instance a choisies, **ou** elle est protégée, si l'instance compte la protection.
 *
 * La définition est celle de l'INSTANCE (story `backlog-patrimoniale-definition-instance`,
 * décision D-LR3) : moitié `patrimoniale` de `statuts_config`, résolue par
 * `resolveStatutsConfig`. Il n'existe pas de définition réglementaire ; chaque structure fixe la
 * sienne, et les débats venaient de tenants différents (D-LR2).
 *
 * ⚠️ **La définition est un argument OBLIGATOIRE** : un appel qui l'oublie ne compile pas. Le
 * défaut ne se passe pas en dur hors du résolveur et des tests (garde
 * `patrimonialeDefinitionCablage.test.ts`) : une surface qui le ferait ignorerait en silence le
 * réglage de l'instance, et la liste du territoire divergerait de celle de l'accueil Espèce.
 *
 * ⚠️ **Ce module ne CHOISIT ni la Liste rouge ni la protection** : chaque surface les lui passe,
 * tranchées par sa propre chaîne (`listeRouge` retenue par `joinSpeciesData`, `lr_categorie` de
 * `classifyStatuts` pour le catalogue ; regroupement `Protection` ou codes PN/PR,
 * `statutProtection.ts`). Il décide seulement quels codes du verdict comptent (D-LR1).
 *
 * ⛔ Module PUR, sans import : lu côté client comme côté serveur.
 */

/** Définition RÉSOLUE d'une espèce patrimoniale sur une instance. */
export interface DefinitionPatrimoniale {
  /** Codes UICN (majuscules) qui rendent patrimoniale. Vide : seule la protection compte. */
  categoriesLr: ReadonlySet<string>
  /** Une espèce protégée est-elle patrimoniale quelle que soit sa Liste rouge ? */
  protection: boolean
}

/**
 * Définition d'une instance qui n'a rien réglé (D-LR3) : CR, EN, VU, NT, les disparues (RE, EX,
 * EW, CR*) et la protection. DD n'en est pas.
 *
 * ⚠️ **Elle rompt le statu quo, délibérément** (D-LR4) : l'ancienne définition, unique et figée,
 * retenait DD et écartait les disparues. Aucune instance en production à préserver.
 * ⛔ Une APPARTENANCE, pas un rang : ne pas la dériver de `LR_SEVERITY_RANK`.
 * ⛔ Ne la passer à `estPatrimoniale` que depuis le résolveur ou un test.
 */
export const DEFINITION_PATRIMONIALE_DEFAUT: DefinitionPatrimoniale = {
  categoriesLr: new Set(['CR', 'EN', 'VU', 'NT', 'RE', 'EX', 'EW', 'CR*']),
  protection: true,
}

/** La Liste rouge retenue est-elle patrimoniale ? Code rogné et en majuscules (normalisation d'INV-007). */
export function lrPatrimoniale(lrCode: string | null | undefined, definition: DefinitionPatrimoniale): boolean {
  return typeof lrCode === 'string' && definition.categoriesLr.has(lrCode.trim().toUpperCase())
}

/** L'espèce est-elle patrimoniale selon la définition de l'instance ? */
export function estPatrimoniale(
  { lrCode, protegee }: { lrCode: string | null | undefined; protegee: boolean },
  definition: DefinitionPatrimoniale
): boolean {
  return lrPatrimoniale(lrCode, definition) || (definition.protection && protegee)
}
