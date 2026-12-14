// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Un tampon d'octets servi tel quel par `new Response(…)`.
 *
 * Depuis TypeScript 5.9 (notes de version, « Notable Behavioral Changes » : `ArrayBuffer` n'est plus
 * un supertype des `TypedArray`, `Buffer` de Node compris), le corps d'une `Response` (`BodyInit`)
 * n'admet plus qu'une vue posée sur un `ArrayBuffer` ordinaire, `Uint8Array<ArrayBuffer>`. Un
 * `Buffer` (celui de `better-sqlite3`, de `resvg`, de `pg`) ou un `Uint8Array` dont le tampon peut
 * être partagé (`Uint8Array<ArrayBufferLike>`) ne s'y affecte plus.
 *
 * La fonction vérifie ce que ce type affirme : le tampon de la vue est un `ArrayBuffer`, jamais un
 * `SharedArrayBuffer` ; sinon elle lève. Elle rend LE MÊME objet, avec son décalage et sa longueur :
 * aucune copie ici, `Response` copie déjà les octets de la vue à l'exécution.
 *
 * ⛔ Ne jamais passer `.buffer` à `Response` (le remède générique des notes de version) : un `Buffer`
 * de Node est souvent une vue au milieu d'un tampon plus grand, et `.buffer` servirait tout le
 * tampon, pas les octets de la vue.
 *
 * La vérification lit l'étiquette du tampon (`Object.prototype.toString`), pas `instanceof` : un
 * tampon créé dans un autre domaine d'exécution (l'environnement jsdom des tests, un contexte du
 * module `vm` de Node) y répondrait faux.
 */
export function octetsDeReponse(octets: Uint8Array): Uint8Array<ArrayBuffer> {
  const genre = Object.prototype.toString.call(octets.buffer)
  if (genre !== '[object ArrayBuffer]') {
    throw new TypeError(`octetsDeReponse : un tampon ${genre} ne se sert pas tel quel, un ArrayBuffer est attendu.`)
  }
  return octets as Uint8Array<ArrayBuffer>
}
