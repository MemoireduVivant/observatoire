// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecture du corps de `GET /api/especes/catalogue` **dans les tests** — story B4
 * (`backlog-perf-catalogue-coupe-verticale`).
 *
 * ⛔ **Pourquoi ce helper existe, et pourquoi il ne faut pas le contourner.** Depuis B4 la
 * route sert la **forme compacte** (`{ v, sp, l, e }`, D1) et non plus un tableau d'objets
 * plats. Un test qui lirait `(await res.json())[0].cd_ref` obtiendrait `undefined` — pas une
 * erreur, pas un rouge net : un `undefined` qui se propage. Et un test qui épellerait la
 * forme compacte à la main (`body.e[0][2]`) deviendrait illisible et divergerait au premier
 * changement de position.
 *
 * ⇒ Les tests lisent le corps **par le décodeur réel**, celui-là même que
 * `loadCatalogueEspeces` appelle en production. Si l'encodeur et le décodeur cessent de
 * s'accorder, c'est ici que ça rougit, et c'est le bon endroit.
 */
import { decoderCatalogue } from '@/lib/especes/catalogueCompact'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

/** Décode le corps d'une réponse 200 de la route catalogue. */
export async function corpsCatalogue(res: Response): Promise<EspeceCatalogue[]> {
  return decoderCatalogue(await res.json())
}

/**
 * Réponse mockée de l'INTROSPECTION que la route joue sur `42703` (lot comptage, AC20) : les
 * colonnes réelles de la VM. Par défaut, une VM d'avant `backlog-statuts-c2` — colonnes de base
 * seules, ni `lr_statuts` ni colonnes du lot. ⚠️ Toute séquence de mocks qui simule un `42703`
 * doit l'intercaler entre l'échec et la relecture : c'est la requête que la route joue en second.
 */
export function introspectionCatalogue(extra: readonly string[] = []): { rows: { attname: string }[] } {
  const base = [
    'cd_ref', 'cd_ref_sp', 'nom_valide', 'nom_complet', 'nom_vern', 'group1_inpn', 'group2_inpn',
    'regne', 'phylum', 'classe', 'ordre', 'famille',
    'cd_ref_regne', 'cd_ref_phylum', 'cd_ref_classe', 'cd_ref_ordre', 'cd_ref_famille',
    'nb_obs', 'nb_communes',
  ]
  return { rows: [...base, ...extra].map((attname) => ({ attname })) }
}
