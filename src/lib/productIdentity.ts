// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Identité produit générique — fallbacks neutres multi-tenant.
 *
 * Story prep-postepic10-6 (identité produit sans marque de tenant).
 * Parité présentation ↔ data : de même que la règle data interdit `web.observatoire_*`
 * en dur au profit de `vm()`, la présentation interdit toute marque ou adresse de tenant
 * en dur au profit de l'attribution `admin_config` du tenant.
 *
 * Ces constantes ne servent QUE de défaut quand `admin_config` ne fournit pas
 * l'attribution du tenant (`seo.data_provider` / `seo.title`). JAMAIS une marque de tenant.
 *
 * ⚠️ Module client-safe : ne PAS importer `adminConfig.ts` ici (il pull `pg` → casse le bundle client).
 *   - `GENERIC_DATA_PROVIDER` doit rester aligné sur `DEFAULT_ADMIN_CONFIG.seo.data_provider`.
 *   - `GENERIC_PRODUCT_NAME` doit rester aligné sur `DEFAULT_ADMIN_CONFIG.seo.title`.
 */

/** Fournisseur de données neutre (exports CSV/XLSX/GeoPackage/GeoJSON). Défaut `seo.data_provider`. */
export const GENERIC_DATA_PROVIDER = 'GeoNature'

/** Nom de produit neutre (en-têtes d'export, partages). Défaut `seo.title`. */
export const GENERIC_PRODUCT_NAME = 'Mon Observatoire'

/** URL produit neutre — fallback ultime des QR codes quand ni l'URL de partage ni `NEXT_PUBLIC_BASE_URL` ne sont définis (D3). Domaine réel possédé/déployé (code review 10-6). */
export const GENERIC_PRODUCT_URL = 'https://memoireduvivant.com'

/**
 * Dépôt public du code, défaut du lien « Code source » de chaque page. Une installation qui
 * modifie le code pose `APP_SOURCE_CODE_URL` vers le sien : docs/configuration/env.md.
 */
export const SOURCE_REPOSITORY_URL = 'https://github.com/memoireduvivant/observatoire'

/** Le défaut à l'étiquette publiée : `{version}` prend la version servie, l'étiquette porte le `v`. */
export const SOURCE_CODE_URL_TEMPLATE = `${SOURCE_REPOSITORY_URL}/tree/v{version}`
