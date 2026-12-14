// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * B13' — extraction du SQL de référence **E2** depuis sa source : le spike de B12a.
 *
 * ⛔ **Lecture seule, aucun effet de bord au chargement** : ce module est importé par le
 * spike `spike_perf_b13_taille_maille.ts` ET par sa garde
 * `scripts/__tests__/spikeB13Source.test.ts`. Il n'ouvre aucune connexion et ne lit le
 * disque que dans le corps de ses fonctions — même contrat que `sqlE1Source.ts`.
 *
 * ## Pourquoi extraire, et pourquoi depuis le spike de B12a
 *
 * AC07 demande une cellule `EXPLAIN (ANALYZE, BUFFERS)` **d'E2** par grille finaliste, afin
 * de vérifier la lecture de plan de B12a (« changer de grille ne change pas le terme
 * dominant ») plutôt que de la présumer. Une vérification qui mesurerait un **autre** E2
 * que celui de B12a ne vérifierait rien : elle comparerait deux requêtes.
 *
 * Or E2 n'existe pas encore dans le produit — c'est B12b qui l'y écrira. Sa seule source
 * est donc le littéral `SQL_E2_MAILLE` du spike de B12a. Deux voies s'offraient :
 *
 *   1. *(retenue)* extraire le littéral à l'exécution ;
 *   2. ⛔ recopier le SQL dans le spike de B13' — c'est-à-dire la voie 3 que D3 de B12a
 *      interdit nommément, et pour une raison qui vaut ici mot pour mot : *« une requête
 *      recopiée à la main dans un script de mesure mesure le script, pas le produit »*.
 *
 * ⛔ **Ce que l'on ne fait PAS : importer le spike de B12a.** Son `main()` est appelé au
 * niveau module — un `import` déclencherait une séance de mesure complète de B12a, en
 * écrasant son relevé. L'extraction par lecture de fichier est la seule voie sans effet
 * de bord.
 *
 * ⚠️ **La contrepartie est dans la garde** : une extraction se casse quand sa source est
 * réécrite, et elle se casse **au milieu d'une séance de mesure**, ce qui est le pire
 * moment. `scripts/__tests__/spikeB13Source.test.ts` est cette surveillance.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Chemin, relatif à la racine du dépôt, du spike qui PORTE E2. */
export const CHEMIN_SPIKE_E2 = 'scripts/spike_perf_b12a_mailles_territoire.ts'

/**
 * Ancre d'extraction. ⚠️ **On ancre sur la DÉCLARATION, pas sur le corps du SQL** : ancrer
 * sur `FROM ref_geo.bib_areas_types` reviendrait à écrire ici des morceaux de la requête
 * qu'on prétend ne pas recopier, et à rendre l'ancre fausse au premier changement de
 * projection.
 *
 * ⛔ Le `= ` final compte : sans lui, l'ancre se retrouve aussi dans `SQL_E2_MAILLE_TAXON`
 * — le **grain `(maille × cd_ref)`**, un autre candidat du même relevé — et l'extraction
 * deviendrait ambiguë au lieu de rougir.
 */
const ANCRE_DECLARATION = 'const SQL_E2_MAILLE = '

const RACINE = resolve(__dirname, '..', '..')

/**
 * Le littéral de gabarit d'E2, **tel qu'il est écrit dans le spike de B12a**.
 *
 * Trois paramètres positionnels, dans cet ordre : `$1` type de zone (`'epci'` → `'EPCI'`),
 * `$2` code de la zone, `$3` **code de grille** — c'est `$3` que B13' fait varier.
 */
export function extraireSqlE2(): string {
  const source = readFileSync(resolve(RACINE, CHEMIN_SPIKE_E2), 'utf8')

  const iAncre = source.indexOf(ANCRE_DECLARATION)
  if (iAncre === -1) {
    throw new Error(
      `B13'/E2 : ancre « ${ANCRE_DECLARATION} » introuvable dans ${CHEMIN_SPIKE_E2}. ` +
      `Le spike de B12a a été réécrit : relire AC07 de la story avant de contourner.`,
    )
  }
  if (source.indexOf(ANCRE_DECLARATION, iAncre + 1) !== -1) {
    // ⛔ Deux déclarations ⇒ le spike mesurerait « la première », c'est-à-dire un choix
    // implicite. On refuse plutôt que de choisir en silence (patron `sqlE1Source`).
    throw new Error(
      `B13'/E2 : ${CHEMIN_SPIKE_E2} porte PLUSIEURS « ${ANCRE_DECLARATION} ». ` +
      `L'extraction n'est plus univoque — trancher explicitement dans la story.`,
    )
  }

  const iOuvre = source.indexOf('`', iAncre)
  const iFerme = iOuvre === -1 ? -1 : source.indexOf('`', iOuvre + 1)
  if (iOuvre === -1 || iFerme === -1) {
    throw new Error(`B13'/E2 : littéral de gabarit introuvable après l'ancre dans ${CHEMIN_SPIKE_E2}.`)
  }

  const sql = source.slice(iOuvre + 1, iFerme)
  if (sql.includes('${')) {
    // E2 ne porte aucune interpolation aujourd'hui. Si elle en gagnait une, le `${…}`
    // partirait en base et lèverait une erreur de syntaxe AU MILIEU de la séance.
    throw new Error(
      `B13'/E2 : interpolation non résolue dans le SQL extrait — ${CHEMIN_SPIKE_E2} a ` +
      `gagné une expression que le spike de B13' ne sait pas neutraliser.`,
    )
  }
  return sql
}
