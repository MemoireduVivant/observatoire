// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Une image en ligne de test qui ne fond PAS à la compression** — story BAS-6.
 *
 * ⛔ **Pourquoi ce helper existe, et pourquoi il est partagé.** Avant BAS-6 les tests de budget
 * fabriquaient leur image lourde par `'A'.repeat(20_000)`. Depuis que la charge est compressée
 * (`deflate-raw`), 20 000 `A` pèsent une trentaine d'octets : ces tests **devenaient verts sans
 * rien prouver**, et leur AC (« au-dessus du budget, aucun lien n'est produit ») cessait d'être
 * couvert — silencieusement, puisqu'un test vert ne réclame rien.
 *
 * Une **vraie** image en ligne est un PNG ou un JPEG, c'est-à-dire des données **déjà
 * compressées**, donc incompressibles. C'est ce que cette fonction reproduit.
 *
 * ⚠️ **Déterministe** (générateur congruentiel linéaire, graine fixe), jamais `Math.random()` :
 * un test de seuil qui tire au sort peut passer mille fois et rougir la millième, sur une machine
 * de CI, sans que personne ne sache pourquoi.
 *
 * ⚠️ Et **pas périodique** : un générateur trop régulier (`(i * k) % 64`) laisse `deflate` retrouver
 * sa période et fondre de moitié — mesuré, c'est la première version de ce fixture qui a échoué.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/**
 * **Le noyau : du texte incompressible, SANS préfixe d'image** — extrait par BAS-9.
 *
 * ⛔ **Pourquoi il fallait le séparer.** La cascade de retrait de BAS-9 retire d'abord toute
 * valeur qui porte une image en ligne : un fixture de poids bâti sur
 * `imageEnLigneIncompressible` n'atteint donc **jamais** la boucle de poids décroissant, qui ne
 * s'exécute que sur des sections sans image. Tester cette boucle demande du texte lourd et
 * incompressible — un libellé de filtre, pas une image.
 *
 * ⚠️ **L'alphabet ne peut PAS produire `data:image/`** (il ne contient pas `:`), donc un texte
 * fabriqué ici ne sera jamais pris pour une image par `porteUneImageEnLigne`. Ce n'est pas un
 * hasard heureux, c'est la propriété qui rend le helper utilisable pour cet usage.
 *
 * ⛔ **`graine` n'est PAS un ornement, et l'oublier fabrique un fixture DÉGÉNÉRÉ.** Deux appels à
 * la graine par défaut rendent deux chaînes dont l'une est le préfixe de l'autre : `deflate` les
 * déduplique intégralement, et trois sections « lourdes » de 2 900 caractères chacune pèsent
 * **2 908 à elles trois** au lieu de 8 800. Mesuré le 2026-09-12, sur la première version des
 * fixtures de BAS-9 — la boucle de retrait ne s'enclenchait jamais, et les tests passaient à côté
 * de ce qu'ils croyaient mesurer. Donner une graine DISTINCTE par section.
 */
export function texteIncompressible(longueur = 20_000, graineInitiale = 0x2f6e2b1): string {
  let graine = graineInitiale >>> 0
  let out = ''
  for (let i = 0; i < longueur; i++) {
    graine = (graine * 1664525 + 1013904223) >>> 0
    out += ALPHABET[(graine >>> 16) & 63]
  }
  return out
}

/**
 * ⛔ **`graine` est ici pour la MÊME raison que sur `texteIncompressible`, et son absence a
 * produit exactement le motif dégénéré que la docstring ci-dessus interdit** — relevé par les
 * trois couches de la revue adverse du 2026-09-12, et mesuré :
 *
 * ```
 *  imageEnLigneIncompressible(20_000) seule  → 15 116 octets
 *  imageEnLigneIncompressible( 2_100) seule  →  1 636 octets
 *  les deux ensemble                         → 15 153 octets   (+37, soit 2 % de la petite)
 * ```
 *
 * La petite est, caractère pour caractère, le **préfixe** de la grande : `deflate` la déduplique
 * intégralement. `configMesureeBas9` affirmait reproduire « le POIDS de chaque image » et
 * tabulait « 2 138 logo » — dans ce fixture, le logo ne pesait quelques octets. Aucun test n'en
 * devenait faux à la livraison, mais toute assertion de longueur ajoutée dessus aurait mesuré la
 * déduplication en croyant mesurer une image.
 *
 * ⇒ **Une graine DISTINCTE par image d'un même fixture.** Le défaut reste celui d'origine, pour
 * que les fixtures qui n'ont qu'une image restent inchangés octet pour octet.
 */
export function imageEnLigneIncompressible(longueur = 20_000, graine = 0x2f6e2b1): string {
  return `data:image/png;base64,${texteIncompressible(longueur, graine)}`
}
