// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { inflateRawSync } from 'node:zlib'
import { previewAdminConfigSchema } from './adminSchemas'
import { MARQUEUR_CHARGE_COMPRESSEE } from './previewCharge'
import { type AdminConfig } from './adminConfig'
import { PREVIEW_BASE64_RE, PREVIEW_MAX_LENGTH, sanitizePreviewParam } from './previewTransport'

// story BAS-0 — les deux gardes bon marché (taille, alphabet) vivent désormais dans
// `previewTransport.ts`, le SEUL module de la chaîne qui soit edge-safe : le middleware
// en a besoin pour recopier le paramètre dans un header sans le parser. Elles sont
// ré-exportées ici pour ne pas casser les call-sites et tests existants — une seule
// implémentation, deux portes d'entrée.
export { PREVIEW_BASE64_RE, PREVIEW_MAX_LENGTH }

/**
 * Taille maximale d'une charge une fois décompressée, en octets. La garde de longueur ne voit que
 * la forme compressée, et quelques kilo-octets peuvent s'en déployer en mégaoctets, analysés puis
 * validés entrée par entrée. Un lien réel tient en quelques milliers de caractères : la borne est
 * large pour lui.
 */
export const PREVIEW_MAX_DECOMPRESSE = 256 * 1024

/**
 * Les clés qu'un lien déjà partagé peut porter et que le produit a **retirées** depuis
 * (story `backlog-sommaire-11a` : `sections_config`). Elles sont ôtées de la charge avant le
 * schéma : sans cela, le `.strict()` rejetterait le lien ENTIER, thème et logo compris, et un
 * ancien lien de bac à sable afficherait l'instance de base sans un mot. Liste fermée et
 * nommée : toute AUTRE clé inconnue continue de tuer le lien.
 */
export const CLES_PREVIEW_RETIREES: readonly string[] = ['sections_config']

/**
 * Parse le paramètre `?preview=` de la page territoire (admin live preview).
 *
 * Pipeline :
 * 1. Limite de taille (anti-DoS)          ─┐ `sanitizePreviewParam` (edge-safe,
 * 2. Regex base64 stricte + restauration   ─┤  partagé avec le middleware) — c'est sa
 *    des `+` mangés par la query string    ─┘  VALEUR DE RETOUR qui est décodée
 * 3. Try englobant tout le pipeline base64 → JSON → Zod (fallback unique)
 * 4. Validation Zod stricte (refuse clés inconnues + bloque __proto__/constructor)
 *
 * Retourne `null` si le payload est invalide (caller doit retomber sur la config DB).
 */
export function parsePreviewParam(preview: string | undefined | null): Partial<AdminConfig> | null {
  // ⚠️ On décode la valeur **RENDUE** par la garde, jamais l'argument : `sanitizePreviewParam`
  // NORMALISE (les `+` qu'une query string a transformés en espaces sont restaurés). Décoder
  // `preview` ferait valider une chaîne et décoder une autre — divergence muette, et le cast
  // `as string` qui était nécessaire ici la rendait invisible au compilateur.
  const assaini = sanitizePreviewParam(preview)
  if (assaini === null) return null
  try {
    const octets = Buffer.from(assaini, 'base64')
    // ⛔ **DEUX formats, discriminés par le PREMIER OCTET** — story BAS-6 (D1, D2).
    //
    // `0x01` ⇒ charge compressée (`deflate-raw`). Tout le reste ⇒ format HISTORIQUE, dont le
    // premier octet est toujours `%` (`0x25`) : le JSON commence par `{`, qu'`encodeURIComponent`
    // rend `%7B`. Aucun lien d'avant BAS-6 ne peut donc être pris pour un compressé, et un
    // `?preview=AAAA` (octets `00 00 00`) tombe sur la branche historique, échoue au `JSON.parse`
    // et rend `null` — exactement comme avant.
    //
    // ⛔ **La branche historique n'est PAS dépréciée** : `PREVIEW_MAX_LENGTH` et ce contrat
    // d'encodage gèlent deux call-sites (AC8 de BAS-0), et surtout tout lien déjà partagé doit
    // continuer d'ouvrir la même page. Ne pas la retirer « pour simplifier ».
    const json =
      octets.length > 1 && octets[0] === MARQUEUR_CHARGE_COMPRESSEE
        ? inflateRawSync(octets.subarray(1), { maxOutputLength: PREVIEW_MAX_DECOMPRESSE }).toString('utf-8')
        : decodeURIComponent(octets.toString('utf-8'))
    const charge: unknown = JSON.parse(json)
    if (charge !== null && typeof charge === 'object' && !Array.isArray(charge)) {
      for (const cle of CLES_PREVIEW_RETIREES) delete (charge as Record<string, unknown>)[cle]
    }
    return previewAdminConfigSchema.parse(charge) as Partial<AdminConfig>
  } catch {
    // ⚠️ Le `catch` couvre désormais AUSSI l'échec de `inflateRawSync` (charge tronquée, marqueur
    // suivi de n'importe quoi, sortie au-delà de `PREVIEW_MAX_DECOMPRESSE`) : un lien coupé par un copier-coller rend `null` au lieu de lever,
    // et c'est le bandeau d'aveu de BAS-4 qui le dit au visiteur.
    return null
  }
}
