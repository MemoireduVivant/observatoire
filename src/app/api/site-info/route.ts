// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: ne rend que l'identité et le thème nécessaires à la page /acces (AC5).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
// Story BAS-1 (AC2, G5) — porte UNIQUE des surfaces publiques. Le middleware couvre
// `/api/*`, donc cette route reçoit bien le header quand l'URL porte `?preview=`.
// ✅ **Émetteur BRANCHÉ depuis BAS-2 (2026-09-04)** — la note « effet différé » qui vivait ici
// est CADUQUE. Cette route est atteinte décorée par `src/utils/orgName.ts` (nom de
// l'observatoire dans les exports) et `src/lib/data/share.ts`, via `avecPreviewFetch`.
import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
// Story backlog-admin-07 : l'accent passe par le noyau du thème, seule source de son repli.
import { resolveTheme } from '@/lib/themeResolve'
// Story backlog-admin-16 (AC6) : le défaut de la source des observations vient de la constante
// du produit, la même que celle des GeoPackage et des GeoJSON, jamais d'une chaîne recopiée.
import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'

export const dynamic = 'force-dynamic'

/**
 * GET /api/site-info
 * Endpoint public (pas d'auth) — retourne uniquement le logo et la couleur d'accent
 * pour l'injection dans les exports PDF.
 */
export async function GET() {
  const config = await getAdminConfigForRequest()

  return Response.json({
    logo: { data: config.logo.data, alt: config.logo.alt },
    accentColor: resolveTheme(config.theme).accent_color,
    siteTitle: config.seo.title || 'Mon Observatoire',
    siteSubtitle: config.seo.subtitle || '',
    citationAuthor: config.seo.citation_author || '',
    dataProvider: config.seo.data_provider || GENERIC_DATA_PROVIDER,
  })
}
