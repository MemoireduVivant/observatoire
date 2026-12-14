// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { AdminConfig } from '@/lib/adminConfig'

type SeoConfig = AdminConfig['seo']

/**
 * Résout le titre du monde Espèces avec fallback champ par champ sur le jeu
 * partagé (territoire). Règle produit gelée (story 12-4, AC2) :
 *   - seo.espece.title présent et non vide → titre espèces
 *   - sinon → seo.title (jeu partagé)
 *
 * Retourne `''` si les deux sont absents — les call-sites apposent le fallback
 * UNIQUE `GENERIC_PRODUCT_NAME` (`@/lib/productIdentity`), jamais un littéral
 * local (F-dette-2 : 5 littéraux dispersés unifiés par backlog-toggle-monde-titre).
 */
/**
 * Première valeur non vide APRÈS `trim()`, sinon `''`.
 *
 * ⚠️ Le `trim()` n'est pas cosmétique : `' '` est *truthy*, donc une cascade `||`
 * nue le laisse passer et le fallback ultime (`GENERIC_PRODUCT_NAME`) n'est jamais
 * atteint — un admin qui saisit une espace obtient un `<h1>` et un `<title>`
 * visuellement VIDES, en silence. C'est l'idiome déjà en place ailleurs dans le
 * projet (`api/territoires/badge`, `ShareExportModal`) ; ces helpers étaient les
 * seuls à ne pas l'appliquer.
 */
function premierNonVide(...valeurs: (string | undefined)[]): string {
  for (const v of valeurs) {
    const t = v?.trim()
    if (t) return t
  }
  return ''
}

export function resolveEspeceTitle(seo: SeoConfig): string {
  return premierNonVide(seo.espece?.title, seo.title)
}

/**
 * Résout le sous-titre du monde Espèces avec fallback sur le jeu partagé.
 * Même règle que `resolveEspeceTitle`.
 */
export function resolveEspeceSubtitle(seo: SeoConfig): string {
  return premierNonVide(seo.espece?.subtitle, seo.subtitle)
}

// ════════════════════════════════════════════════════════════════════════════
// Résolution par AXE (story backlog-toggle-monde-titre, D1)
//
// D1 — QUALIFICATION, PAS REMPLACEMENT : `seo.title` reste le `<h1>`, TOUJOURS.
// Aucune cellule de la table de vérité ne contient de libellé générique ; les
// génériques (`qualifierAxe`) vivent uniquement dans le libellé du lien de
// bascule, et seulement quand ils sont le seul différenciateur (D7).
//
// ⚠️ Ces helpers sont la SEULE porte d'entrée sur `seo.espece?.title` hors de ce
// module. La divergence `??` / `||` corrigée en même temps (F-dette-1,
// `especes/page.tsx`) est la preuve empirique qu'une cascade réimplémentée
// inline diverge silencieusement.
// ════════════════════════════════════════════════════════════════════════════

/** Axe d'exploration — les deux « mondes » de l'observatoire dual. */
export type Axe = 'territoire' | 'espece'

/**
 * Titre de page (`<h1>` / `<title>`) de l'axe demandé.
 *
 * | `seo.espece` | `axe='territoire'` | `axe='espece'`               |
 * |---|---|---|
 * | présent      | `seo.title`        | `espece.title \|\| seo.title` |
 * | absent       | `seo.title`        | `seo.title`                  |
 *
 * Retourne `''` si tout est vide — les call-sites apposent le fallback unique
 * `GENERIC_PRODUCT_NAME` (`@/lib/productIdentity`).
 */
export function resolveTitleForAxe(seo: SeoConfig, axe: Axe): string {
  return axe === 'espece' ? resolveEspeceTitle(seo) : premierNonVide(seo.title)
}

/** Sous-titre de l'axe demandé. Même table de vérité que `resolveTitleForAxe`. */
export function resolveSubtitleForAxe(seo: SeoConfig, axe: Axe): string {
  return axe === 'espece' ? resolveEspeceSubtitle(seo) : premierNonVide(seo.subtitle)
}

/**
 * Qualifieur générique d'un axe (D8, paire symétrique gelée).
 *
 * ⚠️ Ne prend PAS `seo` en paramètre — c'est structurel, pas cosmétique : cette
 * fonction est ainsi INCAPABLE d'écraser une valeur du tenant. Même discipline
 * que `betaFlags.ts` vs `betaFeatures.ts` : le noyau pur ne connaît pas la config.
 *
 * D9 — constantes en dur : le projet n'a aucun mécanisme i18n, et une clé admin
 * pour deux chaînes coûterait Zod + `ALLOWED_API_KEYS` + `PUBLIC_CONFIG_KEYS`
 * (whitelists désynchronisables, échec de lecture SILENCIEUX).
 */
export function qualifierAxe(axe: Axe): string {
  return axe === 'espece' ? 'Par espèce' : 'Par territoire'
}

/** Axe opposé — la destination de la bascule de monde. */
export function autreAxe(axe: Axe): Axe {
  return axe === 'espece' ? 'territoire' : 'espece'
}
