// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` (AC6) : **les paramètres N des raccourcis**
 * « Non revues depuis N ans » et « Nouvelles », réglés dans `filters_config_arbre` sans nouvelle
 * clé. Chacun vit sur l'entrée de son raccourci, champ `n` (`{ key: 'raccourci_non_revues', …,
 * n: 15 }`).
 *
 * ⛔ Module PUR et sans dépendance de rendu : le schéma Zod (`adminSchemas.ts`) lit ses bornes,
 * la page serveur son résolveur.
 */
import type { AdminConfig } from '@/lib/adminConfig'
import { DEFINITION_PATRIMONIALE_DEFAUT, type DefinitionPatrimoniale } from '@/lib/patrimoniale'

/** Bornes d'un N admis. Hors bornes : refusé à l'écriture (400), ignoré à la lecture (défaut). */
export const N_RACCOURCI_MIN = 1
export const N_RACCOURCI_MAX = 100

/** Les deux raccourcis à paramètre, et leur défaut (AC3). */
export const N_RACCOURCI_DEFAUT = {
  raccourci_non_revues: 10,
  raccourci_nouvelles: 2,
} as const
export type CleRaccourciParametre = keyof typeof N_RACCOURCI_DEFAUT

/** Les N des raccourcis, lus sur `filters_config_arbre`. */
export interface NRaccourcis {
  /** « Non revues depuis N ans » : dernière observation avant l'année courante moins N. */
  nNonRevues: number
  /** « Nouvelles » : première observation depuis l'année courante moins N. */
  nNouvelles: number
}

/** Ce que la page serveur passe aux raccourcis : les N, et la définition patrimoniale. */
export interface ParametresRaccourcis extends NRaccourcis {
  /**
   * Story `backlog-patrimoniale-definition-instance` (AC4) — la définition patrimoniale de
   * l'instance (moitié `patrimoniale` de `statuts_config`, résolue par la page). Elle voyage
   * avec les seuils jusqu'au filtre du store : le raccourci « Patrimoniales » et la liste du
   * cadre taxon la lisent.
   */
  patrimoniale: DefinitionPatrimoniale
}

export const PARAMETRES_RACCOURCIS_DEFAUT: ParametresRaccourcis = Object.freeze({
  nNonRevues: N_RACCOURCI_DEFAUT.raccourci_non_revues,
  nNouvelles: N_RACCOURCI_DEFAUT.raccourci_nouvelles,
  // ⚠️ Repli d'une prop absente (rendu isolé, tests), jamais la valeur de la page : celle-ci passe
  // la définition RÉSOLUE (garde `patrimonialeDefinitionCablage.test.ts`).
  patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT, // patrimoniale-defaut-exempt: repli d'une prop absente, la page passe la résolue
})

/** Un N lisible : entier dans les bornes, sinon `null`. */
export function nAdmis(n: unknown): number | null {
  return typeof n === 'number' && Number.isInteger(n) && n >= N_RACCOURCI_MIN && n <= N_RACCOURCI_MAX ? n : null
}

/**
 * **Résolveur unique** des paramètres N (AC6). Clé absente, entrée absente, `n` absent ou hors
 * bornes : le défaut de la story (10 et 2). L'état `enabled` n'entre pas en jeu : un N réglé puis
 * le raccourci éteint garde son réglage pour le jour où l'admin le rallume.
 */
export function resolveParametresRaccourcis(
  config: AdminConfig['filters_config_arbre'] | undefined | null
): NRaccourcis {
  const lire = (cle: CleRaccourciParametre): number =>
    nAdmis(config?.find((i) => i.key === cle)?.n) ?? N_RACCOURCI_DEFAUT[cle]
  return { nNonRevues: lire('raccourci_non_revues'), nNouvelles: lire('raccourci_nouvelles') }
}

/**
 * Les entrées sans leur `n` illisible (hors bornes, non entier), pour l'écran admin. Le
 * résolveur l'ignore à la lecture, mais une entrée qui le garderait serait renvoyée telle quelle
 * à l'enregistrement, où le schéma la refuse (400) : un `n` posé en SQL bloquerait alors tout
 * l'onglet Espèces sans qu'aucun champ ne soit en erreur.
 */
export function sansNIllisible<T extends { n?: unknown }>(items: readonly T[]): T[] {
  return items.map((item) => {
    if (item.n === undefined || nAdmis(item.n) !== null) return item
    const { n: _n, ...reste } = item
    return reste as T
  })
}
