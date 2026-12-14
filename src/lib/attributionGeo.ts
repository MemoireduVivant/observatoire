// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'attribution de la source GÉOGRAPHIQUE du tenant (story A3, AC11 / D-A3-5 n°1).
 *
 * Noyau **PUR sans `pool`** — c'est lui qu'importent les composants de carte, qui sont
 * des Client Components. Même partition que `betaFlags.ts` vs `betaFeatures.ts`.
 *
 * ## Ce qu'il sert, et pourquoi ce n'est pas `data_provider`
 *
 * `seo.data_provider` nomme le fournisseur des **observations** (GBIF, SINP, GeoNature) et
 * voyage dans les exports. Celui-ci nomme la source des **contours** — et sur l'instance
 * PNR Livradois-Forez, les deux diffèrent : les points viennent de GBIF, le polygone du
 * parc vient d'OpenStreetMap via magOSM, sous **ODbL**. Ce sont deux licences distinctes,
 * dont une porte une obligation d'attribution et une clause de partage à l'identique.
 * ⛔ Ne jamais faire retomber l'un sur l'autre : ce serait attribuer la carte au
 * fournisseur des points.
 *
 * ## ⛔ Aucun défaut, et c'est une règle inverse de tous les autres résolveurs du dépôt
 *
 * `resolveBetaFeatures` replie sur OFF, `getDefaultWorld` sur le statu quo,
 * `getPhotosNcAllowed` sur le permissif. Celui-ci rend `undefined`, et la carte n'affiche
 * alors aucune mention supplémentaire. Inventer un défaut reviendrait à **affirmer une
 * source qu'on ne connaît pas** : une attribution fausse est crue, là où une attribution
 * absente est seulement absente. Le tenant qui en doit une la pose ; celui qui n'en doit
 * pas ne voit rien changer.
 *
 * ## Où la valeur est posée
 *
 * Clé `admin_config['seo'].geo_attribution` — champ frère de `data_provider`, donc **zéro
 * nouvelle clé admin** : `seo` figure déjà dans `ALLOWED_API_KEYS` et `PUBLIC_CONFIG_KEYS`,
 * et rien n'est à migrer. Elle descend jusqu'au client par le canal qui existait déjà
 * (`seoConfig` passé par les Server Components de page), sans provider ni fetch de plus.
 */

/** La forme minimale dont dépend ce résolveur : jamais l'objet `seo` entier. */
export interface SourceAttributionGeo {
  geo_attribution?: string
  /** Présent dans le type UNIQUEMENT pour que le test de non-repli soit écrivable. */
  data_provider?: string
}

/**
 * La mention de source géographique à afficher, ou `undefined` s'il n'y en a pas.
 *
 * ⚠️ Une chaîne vide ou blanche vaut ABSENCE. Sans cela, MapLibre afficherait dans son
 * panneau « i » une puce de séparation suivie de rien, et le tenant croirait avoir posé
 * sa mention.
 */
export function attributionGeo(seo: SourceAttributionGeo | undefined): string | undefined {
  const valeur = seo?.geo_attribution?.trim()
  return valeur ? valeur : undefined
}
