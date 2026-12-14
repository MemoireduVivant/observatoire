// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'
import { STATS_REGISTRY } from './statsRegistry'
import { FICHE_STAT_INFO_KEYS } from './fiches/registry'

export interface StatInfoOverride {
  abscisse?: string
  ordonnee?: string
  methode?: string
  interet?: string
}

/**
 * Monde de rendu du cadre info (story 19-15, décision D2). Discriminant porté par la
 * table `stat_info_overrides` (PK composite `(world, stat_key)`) ET par le resolver :
 * une même clé promue (`phenologie`, `groupes`…) peut porter un texte Méthode/Intérêt
 * DISTINCT selon qu'elle est rendue côté territoire ou côté fiche espèce/taxon.
 */
export type StatInfoWorld = 'territoire' | 'fiche'

/**
 * Overrides DB indexés par monde puis par `stat_key` — forme retournée par
 * `getStatInfoOverrides()` (story 19-15, AC10). Les deux mondes sont TOUJOURS
 * présents (slices vides si aucun override) pour que les call-sites lisent
 * `overrides[world]` sans garde.
 */
export type StatInfoOverridesByWorld = Record<StatInfoWorld, Record<string, StatInfoOverride>>

const MAX_FIELD_LENGTH = 5000

export const statInfoOverrideSchema = z.object({
  abscisse: z.string().max(MAX_FIELD_LENGTH).optional(),
  ordonnee: z.string().max(MAX_FIELD_LENGTH).optional(),
  methode:  z.string().max(MAX_FIELD_LENGTH).optional(),
  interet:  z.string().max(MAX_FIELD_LENGTH).optional(),
})

const TERRITOIRE_STAT_KEYS = new Set(STATS_REGISTRY.map(s => s.key))
const FICHE_STAT_KEYS = new Set(FICHE_STAT_INFO_KEYS)

/**
 * Whitelist des `stat_key` autorisées pour un monde donné (story 19-17, AC2) —
 * `territoire` → 35 clés `STATS_REGISTRY` ; `fiche` → clés dérivées
 * (`FICHE_VISU_REGISTRY` natives + `FICHE_PLACEMENT` promues, 35 au moment de l'écriture
 * — voir le journal de la story 19-17 : le « 33 » de l'AC2 était un instantané périmé, la
 * whitelist étant dérivée elle s'auto-met à jour). L'isolation inter-mondes de l'écriture
 * repose sur cette validation : une clé `fiche.*` sous `world='territoire'` (ou une clé
 * inconnue sous `world='fiche'`) est rejetée en amont de l'upsert.
 */
export function isStatKeyAllowedForWorld(world: StatInfoWorld, statKey: string): boolean {
  return (world === 'fiche' ? FICHE_STAT_KEYS : TERRITOIRE_STAT_KEYS).has(statKey)
}

export const statInfoRequestSchema = z
  .object({
    // story 19-15 : discriminant de monde. Défaut `'territoire'` = rétro-compat du payload
    // admin existant (qui n'envoie pas `world`).
    world: z.enum(['territoire', 'fiche']).default('territoire'),
    // story 19-17 : `stat_key` reste une chaîne libre au parse (bornée en longueur pour
    // éviter d'allouer une chaîne arbitrairement longue avant le rejet whitelist) — la
    // whitelist DÉPEND du `world`, validée en `superRefine` ci-dessous.
    stat_key: z.string().max(200),
    data: statInfoOverrideSchema,
  })
  .superRefine((val, ctx) => {
    if (!isStatKeyAllowedForWorld(val.world, val.stat_key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['stat_key'],
        message: `stat_key « ${val.stat_key} » hors whitelist du monde « ${val.world} »`,
      })
    }
  })
