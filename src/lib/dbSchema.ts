// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Schéma DB et options multi-tenant.
 *
 * L'observatoire Mémoire du Vivant est conçu pour être déployé en plusieurs instances avec des bases
 * différentes (une base GeoNature en `web.*`, une base Mémoire du Vivant en
 * `mdv.*`, etc.). Toutes les VMs et tables applicatives suivent la même
 * structure de colonnes ; seul le schéma change.
 *
 * Variables d'environnement :
 * - `DB_SCHEMA` (défaut `web`) : schéma applicatif racine. Toutes les VMs
 *   `observatoire_*`, `geom_simplified`, et les tables admin (`admin_config`,
 *   `stat_info_overrides`, `choropleth_config`) sont préfixées par ce schéma.
 * - `USE_GEOM_SIMPLIFIED` (défaut `true`) : `false` déclare que la VM `${DB_SCHEMA}.geom_simplified`
 *   n'existe pas sur l'instance. Les routes qui la lisent (mailles de la page territoire, de la
 *   fiche espèce et de la fiche taxon, `gpkg` d'espèce et de taxon) rendent alors un 501 explicite
 *   au lieu d'une erreur SQL. Les contours affichés ne la lisent plus : ils viennent des tuiles
 *   (`/api/territoires/tuiles/`, VM `contours_paliers`, story `backlog-contours-7-retrait`).
 */

import { OBJETS_DIFFUSION, SCHEMA_DIFFUSION, type ObjetDiffusion } from '@/lib/sensibilite/coucheDiffusion'

export const DB_SCHEMA = process.env.DB_SCHEMA ?? 'web'

export const USE_GEOM_SIMPLIFIED = process.env.USE_GEOM_SIMPLIFIED !== 'false'

/**
 * Construit un nom de VM/table qualifié à partir du schéma applicatif.
 *
 * @example
 * vm('observatoire_commune') // → 'web.observatoire_commune' ou 'mdv.observatoire_commune'
 * vm('admin_config')         // → 'web.admin_config' ou 'mdv.admin_config'
 */
// INV-003 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-003
export function vm(name: string): string {
  return `${DB_SCHEMA}.${name}`
}

/**
 * Nom qualifié d'un objet de la couche de diffusion (story `backlog-sensibilite-3`). Le schéma
 * `diffusion` a un nom FIXE sur toute instance (décision D-R8), mais la surface reste fermée :
 * seuls les objets de `OBJETS_DIFFUSION` passent, et l'application ne nomme jamais `sensi`.
 *
 * @example
 * diffusion('obs_diffusion') // → 'diffusion.obs_diffusion'
 */
export function diffusion(name: ObjetDiffusion): string {
  if (!(OBJETS_DIFFUSION as readonly string[]).includes(name)) {
    throw new Error(`diffusion() : objet inconnu « ${name} »`)
  }
  return `${SCHEMA_DIFFUSION}.${name}`
}
