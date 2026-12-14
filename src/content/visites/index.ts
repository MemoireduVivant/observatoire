// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le registre du contenu des visites, story `backlog-visites-1-moteur` (D1-9).
 *
 * Une entrée par instance, chargée par import DYNAMIQUE : chaque visite vit dans son propre
 * morceau, et l'instance herpéto ne télécharge jamais le contenu du PNR. Le contenu est du TSX
 * du dépôt, jamais une copie en base (cadrage §4).
 *
 * Les clés de ce registre sont les seules valeurs valides de `VISITES_INSTANCE`
 * (`src/lib/visites/instance.ts`). `pnr-livradois-forez` y est entrée avec la story
 * `backlog-visites-5-v1-pnr`, `herpetologie` avec `backlog-visites-6-v2-herpeto`.
 *
 * ⛔ Le parcours de test n'existe que hors production : la garde `NODE_ENV` est littérale, le
 * build de production la résout et retire l'import (garde `visitesCablage.test.ts`, AC9).
 */
import type { VisitesInstance } from '@/lib/visites/types'

export type ChargeurVisites = () => Promise<{ default: VisitesInstance }>

export const CHARGEURS_VISITES: Readonly<Record<string, ChargeurVisites>> = {
  'pnr-livradois-forez': () => import('./pnr-livradois-forez'),
  herpetologie: () => import('./herpetologie'),
  ...(process.env.NODE_ENV !== 'production' ? { __test__: () => import('./__fixtures__/test') } : {}),
}

export function estSlugVisites(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(CHARGEURS_VISITES, slug)
}

/** Le contenu d'une instance, ou `null` si le slug n'est pas au registre. */
export async function chargerVisites(slug: string): Promise<VisitesInstance | null> {
  if (!estSlugVisites(slug)) return null
  return (await CHARGEURS_VISITES[slug]()).default
}
