// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde partagée des grandeurs (story `backlog-territoires-9`, D9-2, AC1) : la couche et le zonage
 * mesurent surfaces, distances et tampons par les fonctions de `couche_diffusion.sql`, sur
 * l'ellipsoïde, jamais dans les unités du SRID de la source. Module d'aide, sans test : il est lu par
 * `coucheDiffusion.test.ts` (le cœur) et `contratZonage.test.ts` (le zonage).
 */

/** Les fonctions de grandeur (D9-2), seules autorisées à appeler les fonctions PostGIS métriques. */
export const FONCTIONS_GRANDEUR = ['sensi.geographie', 'sensi.aire_m2', 'sensi.a_moins_de_m', 'sensi.tampon_m'] as const

/** Les appels PostGIS dont le résultat dépend de l'unité du SRID quand ils portent sur `geometry`. */
const APPEL_METRIQUE = /\bST_(Area|DWithin|Buffer|Expand)\s*\(/i

/** Le code exécuté : commentaires `--` retirés, lignes gardées (numéros stables). */
function codeSql(texte: string): string {
  return texte
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')
}

/**
 * Le code sans le corps des fonctions de grandeur : de leur `CREATE OR REPLACE FUNCTION` au `$$;`
 * qui ferme le corps. Les lignes retirées sont remplacées par des lignes vides.
 */
export function horsFonctionsDeGrandeur(texte: string): string {
  const lignes = codeSql(texte).split('\n')
  const entete = new RegExp(`CREATE OR REPLACE FUNCTION (${FONCTIONS_GRANDEUR.map((f) => f.replace('.', '\\.')).join('|')})\\(`)
  let dedans = false
  return lignes
    .map((l) => {
      if (entete.test(l)) dedans = true
      const garde = dedans ? '' : l
      if (dedans && /\$\$;\s*$/.test(l)) dedans = false
      return garde
    })
    .join('\n')
}

/** Lignes qui calculent une grandeur hors des fonctions de grandeur. */
export function grandeursHorsFonctions(texte: string): string[] {
  return horsFonctionsDeGrandeur(texte)
    .split('\n')
    .filter((l) => APPEL_METRIQUE.test(l))
    .map((l) => l.trim())
}
