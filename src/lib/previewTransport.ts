// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Transport du paramètre `?preview=` — story `backlog-bac-a-sable-admin-0-transport` (BAS-0).
 *
 * ⚠️ **Ce module est le SEUL de la chaîne preview que charge le proxy.** Il est
 * importé par `src/proxy.ts`, qui tourne sous Node mais s'exécute avant chaque requête :
 * y importer Zod traînerait tout `adminSchemas` (et donc `adminConfig`, et donc
 * `pool`) dans son bundle. D'où la règle non négociable :
 *
 * ⛔ **ZÉRO IMPORT DANS CE FICHIER.** Y ajouter le moindre `import` fait entrer sa
 * fermeture transitive dans le middleware. Une garde le refuse (`sandboxPreviewGardes.test.ts`),
 * et il se répare en déplaçant la logique ailleurs — pas en « allégeant » l'import.
 *
 * Le middleware ne **parse** rien : il recopie la chaîne brute dans un header, après
 * l'avoir passée aux deux gardes bon marché (taille, alphabet). Le décodage complet
 * (base64 → JSON → Zod `.strict()`) reste dans `parsePreviewParam`, côté Node.
 */

/**
 * Nom du header porteur de la configuration visiteur.
 *
 * ⚠️ **Un HEADER, jamais un cookie** (décision 1 de la story). Un cookie est une
 * écriture : il survit à la fermeture de l'onglet et rend une instance déformée
 * pour un visiteur qui ne comprend plus pourquoi. Le header meurt à la requête
 * suivante, et c'est le comportement voulu — la persistance du réglage est un
 * problème de **propagation de liens** (BAS-1bis), pas de transport.
 */
export const PREVIEW_HEADER = 'x-preview-config'

/** Nom du paramètre d'URL lu par le middleware (idiome existant depuis 10-3). */
export const PREVIEW_QUERY_PARAM = 'preview'

// Lot 1 hardening URL (AC4) — alphabet base64 standard (A-Z, a-z, 0-9, +, /, =)
// strictement aligné sur ce que `Buffer.from(s, 'base64')` accepte.
export const PREVIEW_BASE64_RE = /^[A-Za-z0-9+/=]+$/

// Garde anti-DoS : rejet à partir de 50 000 caractères (borne EXCLUSIVE, `>=`), soit
// ≈ 37 KB binaire après décodage. Couvre confortablement un AdminConfig complet
// (~5-10 KB JSON typique).
// ⚠️ Cette borne est INATTEIGNABLE en pratique : la ligne de requête entre dans le
// `maxHeaderSize` de Node (16 384 o par défaut), qui coupe en 431 vers ~16 KB, AVANT
// que la garde applicative ne parle — mesuré le 2026-09-03, consigné au travail
// différé, à traiter en BAS-4 (la borne à viser est ~16 KB, headers compris).
export const PREVIEW_MAX_LENGTH = 50_000

/**
 * Garde bon marché, edge-safe : rend la chaîne **normalisée** si elle est plausible
 * (taille + alphabet base64), sinon `null`. Ne décode rien, ne valide aucune clé.
 *
 * ⚠️ Elle ne dit PAS que la charge est valide — seul `parsePreviewParam` le dit. Elle
 * dit que la chaîne peut être posée dans un header **sans le corrompre** : l'alphabet
 * base64 exclut `\r` et `\n`, donc l'injection de header (CRLF) est fermée par
 * construction. Sans cette garde, `Headers.set()` sur une valeur portant un caractère
 * interdit lève une `TypeError` et rend une **500 sur toute page** de l'instance dès
 * qu'un `?preview=` malformé traîne dans une URL partagée.
 *
 * ⛔ **La restauration des `+` n'est PAS une tolérance de confort, c'est la réparation
 * d'une panne muette mesurée en revue adverse le 2026-09-03.** Une query string est
 * décodée en `application/x-www-form-urlencoded`, où **`+` signifie ESPACE** : que la
 * lecture passe par `req.nextUrl.searchParams.get()` (middleware) ou par les
 * `searchParams` de Next (les deux pages historiques), un `?preview=` non
 * percent-encodé revient avec ses `+` transformés en espaces — donc **hors alphabet
 * base64**, donc refusé. Comme `+` sort d'un alphabet de 64 caractères, la probabilité
 * qu'une charge de quelques kilo-octets n'en contienne aucun est quasi nulle : sans
 * cette ligne, **le transport ne fonctionne que sur les charges jouets**, et il échoue
 * en rendant une page parfaitement normale, servie avec la configuration de la base.
 * Aucun test tenant un base64 court (`{"theme":{}}` n'a pas de `+`) ne peut le voir.
 *
 * ⚠️ Conséquence de contrat : la valeur **RENDUE** est celle qu'il faut décoder, jamais
 * l'entrée. `parsePreviewParam` consomme ce retour (et non son argument) — sinon la
 * garde valide une chaîne et le décodeur en décode une autre.
 */
export function sanitizePreviewParam(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length >= PREVIEW_MAX_LENGTH) return null
  const normalise = raw.replace(/ /g, '+')
  if (!PREVIEW_BASE64_RE.test(normalise)) return null
  return normalise
}
