// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'image de partage (`og_image`) : son URL publique et sa lecture par la route.
 * Story backlog-admin-33 (AC1, D1, D2). Module pur, appelé par `layout.tsx`, `/especes` et
 * `/api/og-image`.
 *
 * L'écran Identité enregistre une `data:` URI, que les réseaux sociaux ne lisent pas : elle est
 * servie par `/api/og-image`, à une URL qui porte l'empreinte de l'image. Les réseaux gardent une
 * image en cache des jours ; une image changée doit changer d'URL.
 */
import { createHash } from 'crypto'

/** Les seuls types que la route sert. Un SVG n'est lu par aucun réseau social. */
const PREFIXE_SERVI = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/

/** Les 12 premiers caractères hexadécimaux du SHA-256 de la valeur stockée (D2). */
export function empreinteImage(valeur: string): string {
  return createHash('sha256').update(valeur).digest('hex').slice(0, 12)
}

/** Type et octets d'une `data:` URI JPEG ou PNG en base64 ; `null` pour toute autre valeur. */
export function decoderImagePartage(valeur: string | undefined): { type: string; octets: Buffer } | null {
  const m = PREFIXE_SERVI.exec(valeur ?? '')
  if (!m) return null
  return { type: m[1], octets: Buffer.from(m[2], 'base64') }
}

/**
 * L'URL de l'image publiée en `og:image`, ou `undefined` pour n'en publier aucune.
 * `autorisee = false` (barrière d'accès activée, D11 de `site_access`) : aucune image.
 * Sans `baseUrl`, seule une URL absolue passe : une URL relative n'est pas lue par les réseaux.
 */
export function urlImagePartage({
  valeur,
  baseUrl,
  autorisee,
}: {
  valeur: string | undefined
  baseUrl: string | undefined
  autorisee: boolean
}): string | undefined {
  if (!autorisee || !valeur) return undefined
  if (/^https?:\/\//.test(valeur)) return valeur
  if (!baseUrl) return undefined
  const base = baseUrl.replace(/\/+$/, '')
  if (valeur.startsWith('data:')) {
    return decoderImagePartage(valeur) ? `${base}/api/og-image/?v=${empreinteImage(valeur)}` : undefined
  }
  return `${base}${valeur.startsWith('/') ? '' : '/'}${valeur}`
}
