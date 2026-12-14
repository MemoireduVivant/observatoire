// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Correspondance des niveaux SINP `SENSIBILITE` vers les grains de diffusion de l'observatoire
 * (story `backlog-sensibilite-2`, cadrage `backlog-diffusion-especes-sensibles.md` §3 et §8).
 *
 * Deux mots à ne pas confondre :
 *   - le **niveau** est reçu : un `cd_nomenclature` SINP (`0`, `1`, `1b`, `2`, `3`, `4`) posé par
 *     le producteur ou par son moteur de sensibilité ;
 *   - le **grain** est produit : l'échelle à laquelle l'observatoire diffuse l'observation.
 *
 * La clé est le `cd_nomenclature`, en TEXTE. Jamais l'`id_nomenclature`, qui change d'une base à
 * l'autre. Jamais un cast entier : `1b` n'est pas un nombre, et `'01'` n'est pas `'1'`.
 *
 * Tout code absent, hors table ou mal formé donne `non_diffuse`. Le sens prudent est le seul
 * repli : un code qu'on ne sait pas lire ne se diffuse pas.
 *
 * Module pur, sans dépendance Node : il peut être lu par un composant client (affichage, story 7).
 * L'empreinte (sha256) vit dans `correspondanceEmpreinte.ts`. La doc
 * `docs/diffusion/correspondance-sinp.md` est générée depuis ce fichier
 * (`npx tsx scripts/sensibilite/generer_doc_correspondance.ts`).
 *
 * Libellés SINP lus le 2026-10-07 dans `ref_nomenclatures.t_nomenclatures` (type `SENSIBILITE`,
 * base d'une instance en service), figés ici pour mémoire :
 *   0  : « Non sensible - Diffusion précise » (Validé)
 *   1  : « Sensible - Diffusion à la Commune ou Znieff » (Validé)
 *   1b : « Sensible - Diffusion à la maille 5km » (Non validé, créé en 2025-07 ; définition :
 *        « Remplace le niveau "commune" dans le référentiel de sensibilité V2. »)
 *   2  : « Sensible - Diffusion à la maille 10km » (Validé)
 *   3  : « Sensible - Diffusion au département » (Validé)
 *   4  : « Sensible - Aucune diffusion » (Validé)
 */

/** Grains de diffusion, du plus fin au plus large. L'ordre porte la comparaison. */
export const GRAINS = [
  'precis',
  'commune',
  'maille5',
  'maille10',
  'departement',
  'non_diffuse',
] as const

export type Grain = (typeof GRAINS)[number]

/**
 * Mécanisme d'appartenance d'une observation à une zone, selon son grain (cadrage §8) :
 * `precis` par sa propre géométrie, `dilution` à toutes les zones qui partagent une surface avec
 * son unité, `contenance` aux seules zones qui contiennent son unité, `exclusion` nulle part.
 */
export type ModeDiffusion = 'precis' | 'dilution' | 'contenance' | 'exclusion'

export const MODE_PAR_GRAIN: Readonly<Record<Grain, ModeDiffusion>> = {
  precis: 'precis',
  commune: 'dilution',
  maille5: 'dilution',
  maille10: 'dilution',
  departement: 'contenance',
  non_diffuse: 'exclusion',
}

export interface EntreeCorrespondance {
  grain: Grain
  mode: ModeDiffusion
}

/** Version de la table. Toute modification d'une ligne l'incrémente et ajoute une entrée à l'historique. */
export const VERSION_CORRESPONDANCE = 1

export const HISTORIQUE_CORRESPONDANCE: ReadonlyArray<{ version: number; date: string; changement: string }> = [
  {
    version: 1,
    date: '2026-10-07',
    changement: 'création : six codes SINP, `1b` à la maille 5 km (story backlog-sensibilite-2)',
  },
]

/**
 * La table. Une `Map` et non un objet littéral : une clé comme `__proto__` ou `toString` ne doit
 * jamais trouver une valeur héritée.
 *
 * `1b` vaut `maille5` (cadrage §3) alors que le SINP ne l'a pas validé ; GeoNature 2.17.5 ne le
 * connaît pas non plus (sa table `cor_sensitivity_area_type` s'arrête à `1`, `2`, `3`).
 */
export const CORRESPONDANCE_SINP: ReadonlyMap<string, EntreeCorrespondance> = new Map<
  string,
  EntreeCorrespondance
>([
  ['0', { grain: 'precis', mode: 'precis' }],
  ['1', { grain: 'commune', mode: 'dilution' }],
  ['1b', { grain: 'maille5', mode: 'dilution' }],
  ['2', { grain: 'maille10', mode: 'dilution' }],
  ['3', { grain: 'departement', mode: 'contenance' }],
  ['4', { grain: 'non_diffuse', mode: 'exclusion' }],
])

/**
 * Pourquoi ce grain : `table` (le code est lu), `defaut` (aucun code), `inconnu` (code hors table
 * ou mal formé). Seul `table` peut donner autre chose que `non_diffuse`.
 */
export type MotifGrain = 'table' | 'defaut' | 'inconnu'

export interface ResolutionGrain {
  grain: Grain
  motif: MotifGrain
}

export function grainPour(code: string | null | undefined): ResolutionGrain {
  if (code === null || code === undefined) return { grain: 'non_diffuse', motif: 'defaut' }
  if (typeof code !== 'string') return { grain: 'non_diffuse', motif: 'inconnu' }
  const entree = CORRESPONDANCE_SINP.get(code)
  if (!entree) return { grain: 'non_diffuse', motif: 'inconnu' }
  return { grain: entree.grain, motif: 'table' }
}

/** Rang du grain dans `GRAINS` : plus grand veut dire plus large. */
export function rangDuGrain(grain: Grain): number {
  return GRAINS.indexOf(grain)
}
