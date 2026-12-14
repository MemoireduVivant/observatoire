// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures DÉTERMINISTES d'arbres taxonomiques — story S1 du lot
 * `backlog-fiche-taxon-supra-gel-navigateur` (repli de rang des graphiques hiérarchiques).
 *
 * ⚠️ **Aucun `Math.random`** : tout est construit par arithmétique d'index, donc le compte de
 * marks produit est reproductible d'une run à l'autre. C'est ce qui permet à l'assertion
 * `≤ 400 marks` d'être un vrai gate et non une mesure bruitée (§Standards de test de la story).
 *
 * Ce module n'est PAS une suite de tests (pas de `.test.ts`) — vitest ne le ramasse pas ;
 * il est importé par `ficheHeavyChartAdapters.test.ts` (T0/T6) et `heavyChartTransforms.test.ts` (T2/T4).
 */

import type { TaxonStructureEspece } from '@/types/fiche-taxon'

/** Espèce de cube `/structure` — les champs non taxonomiques n'influencent pas la hiérarchie. */
function espece(over: Partial<TaxonStructureEspece> & { cd_ref: string }): TaxonStructureEspece {
  return {
    nom_valide: null,
    nom_vern: null,
    group2_inpn: 'Insectes',
    famille: null,
    ordre: null,
    classe: null,
    phylum: null,
    regne: null,
    annees: [{ an_obs: 2010, nb_obs: 1 }],
    ...over,
  }
}

/**
 * Fixture **Insecta** : 7 450 espèces sur `Animalia > Arthropoda > Insecta > 30 ordres >
 * 900 familles > espèce`, à l'image du taxon réel qui a servi à mesurer le gel
 * (classe Insecta, 7 450 espèces, 8 384 marks treemap).
 *
 * Cardinalités par niveau — ce sont elles que lit l'algorithme de repli :
 * `regne 1 · phylum 1 · classe 1 · ordre 30 · famille 900 · espece 7450`.
 * Le niveau le plus fin sous le budget 150 est donc l'**ordre** (30 nœuds), la famille (900)
 * étant hors budget. Chaque famille appartient à un seul ordre (pas de nom de famille
 * partagé entre deux ordres) — sinon l'arbre `nest` en produirait deux nœuds distincts et
 * le décompte cesserait d'être lisible.
 */
export function insectaStructureFixture(): TaxonStructureEspece[] {
  const NB_ESPECES = 7_450
  const NB_FAMILLES = 900
  const FAMILLES_PAR_ORDRE = 30

  return Array.from({ length: NB_ESPECES }, (_, i) => {
    const familleIdx = i % NB_FAMILLES
    const ordreIdx = Math.floor(familleIdx / FAMILLES_PAR_ORDRE)
    return espece({
      cd_ref: String(100_000 + i),
      // ⚠️ `cd_ref_sp` RÉELLEMENT POSÉ, et DIFFÉRENT du `cd_ref` (repli infra-spécifique :
      // une espèce sur deux est traitée comme une sous-espèce de sa voisine). Sans cette
      // valeur, la garde de non-contact `capTaxoHierarchyNonContact.test.ts` comparerait
      // `undefined` à `undefined` — un no-op vert quoi qu'il arrive (revue adverse
      // 2026-08-02). Le champ est optionnel dans `TaxonStructureEspece` : c'est justement
      // pourquoi l'oubli était muet.
      cd_ref_sp: String(100_000 + (i - (i % 2))),
      nom_valide: `Insecta espece ${i}`,
      famille: `Famille ${familleIdx}`,
      ordre: `Ordre ${ordreIdx}`,
      classe: 'Insecta',
      phylum: 'Arthropoda',
      regne: 'Animalia',
      // nb_obs strictement croissant avec l'index ⇒ l'ordre de tri par valeur est déterministe
      // (le filet « Autres » de T4 garde les plus fortes valeurs : sans unicité, un ex æquo
      // rendrait le test dépendant de la stabilité du tri).
      annees: [{ an_obs: 2000 + (i % 20), nb_obs: i + 1 }],
    })
  })
}

/**
 * Fixture **petite fiche** : une famille de 12 espèces (`Animalia > Chordata > Aves >
 * Passeriformes > Turdidae > espèce`). 12 feuilles ⇒ **sous le budget**, donc le repli ne
 * doit rien changer (AC3, non-régression des petites fiches).
 */
export function petiteFamilleFixture(): TaxonStructureEspece[] {
  return Array.from({ length: 12 }, (_, i) =>
    espece({
      cd_ref: String(200_000 + i),
      nom_valide: `Turdus espece ${i}`,
      famille: 'Turdidae',
      ordre: 'Passeriformes',
      classe: 'Aves',
      phylum: 'Chordata',
      regne: 'Animalia',
      annees: [{ an_obs: 2015, nb_obs: i + 1 }],
    }),
  )
}
