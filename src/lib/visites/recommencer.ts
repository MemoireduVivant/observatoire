// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « Recommencer pour le visiteur suivant », story `backlog-visites-4-etat-visiteur` (D4-5).
 *
 * Au stand, un même poste enchaîne les visiteurs. Ce geste remet le poste à zéro : état de visite
 * (progression de l'onglet, cookie de lancement), marques « visite faite », filtres et statistiques
 * du store ; puis il emmène à l'adresse de départ du STAND, que chaque instance déclare par sa
 * liaison `recommencer` (un chemin interne, ou l'adresse de l'autre instance : depuis herpéto, le
 * stand repart du début de l'histoire, sur le PNR).
 *
 * ⛔ Le store est remis à zéro par SES ACTIONS (`clearFilters`, `clearAllStats`, `setStatsFromURL`),
 * jamais par un `setState` brut (garde `visitesCablage.test.ts`) : `visibleStats` et `statsOrder`
 * se désynchroniseraient, et la garde `isViewLocked` serait contournée.
 *
 * ⚠️ La navigation est un chargement COMPLET de page : la cible est la route `/visite/<id>/` (elle
 * pose le cookie de lancement), parfois sur un autre domaine. Le store y repart vide de toute façon ;
 * le remettre à zéro ici couvre le temps qui précède le départ de la page.
 */
import type { StoreApi } from 'zustand'
import type { AppState } from '@/store/slices/types'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { StatsKeys } from '@/lib/statsRegistry'
import { effacerProgression, supprimerCookieVisite } from './amorce'
import { hrefCarteRendu } from './cartes'
import { CLE_FAITES } from './constantes'

type AccesStockage = () => Storage | null | undefined

export interface EnvRecommencer {
  store: Pick<StoreApi<AppState>, 'getState'>
  session: AccesStockage
  local: AccesStockage
  document: Document
  /** Chargement complet de la page (injecté : jsdom ne navigue pas). */
  naviguer: (href: string) => void
}

/** L'adresse de la liaison `recommencer` de l'instance, ou `null` si elle n'en déclare pas d'utilisable. */
export function hrefRecommencer(liaisons: Readonly<Record<string, string>>): string | null {
  const v = Object.prototype.hasOwnProperty.call(liaisons, 'recommencer') ? liaisons.recommencer : undefined
  return typeof v === 'string' && hrefCarteRendu(v) ? v.trim() : null
}

const STATS_PAR_DEFAUT = STATS_REGISTRY.filter((s) => s.defaultVisible).map((s) => s.key) as StatsKeys[]

export function recommencer(href: string, env: EnvRecommencer): void {
  effacerProgression(env.session)
  supprimerCookieVisite(env.document)
  try {
    env.local()?.removeItem(CLE_FAITES)
  } catch {
    /* rien : les marques restent, elles ne bloquent pas le relancement */
  }
  const s = env.store.getState()
  s.clearFilters()
  s.clearAllStats()
  s.setStatsFromURL(STATS_PAR_DEFAUT)
  env.naviguer(href)
}
