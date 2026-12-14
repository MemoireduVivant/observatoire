// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
import { decoderImagePartage } from '@/lib/ogImage'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Story backlog-admin-33 (D1) : une route plutôt que `opengraph-image.tsx`, dont Next émet
// lui-même la balise hors de `generateMetadata`, donc hors de D11. Barrière activée : 401,
// et le layout ne publie de toute façon aucune image.
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/**
 * GET /api/og-image/?v=<empreinte>
 * L'image de partage réglée dans l'écran Identité. Le paramètre `v` n'est pas lu : il change
 * l'URL quand l'image change (D2), ce qui autorise le cache long.
 */
export const GET = withSiteAccess(async function GET() {
  const config = await getAdminConfigForRequest()
  const image = decoderImagePartage(config.og_image?.data)
  if (!image) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(image.octets), {
    status: 200,
    headers: {
      'Content-Type': image.type,
      'Cache-Control': 'public, max-age=86400',
    },
  })
}, ACCES)
