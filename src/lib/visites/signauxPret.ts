// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les signaux `pret` d'une étape résultat, story `backlog-visites-10-etape-resultat` (D10-2 à D10-4).
 *
 * ⛔ Un signal vit ICI, nommé, jamais dans le fichier de contenu (comme `ATTENTES_STORE`). La visite
 * OBSERVE : le store territoire, et le fait « carte peinte » que publie la carte de l'accueil
 * (`@/lib/cartePeinte`). Elle n'écrit dans aucun des deux.
 */
import type { StoreApi } from 'zustand'
import type { AppState } from '@/store/useAppStore'
import type { SourceSignal } from './attendrePeint'
import type { SignalPret } from './types'

export interface ContexteSignaux {
  store: Pick<StoreApi<AppState>, 'getState' | 'subscribe'>
  cartePeinte: { lire(): string | null; abonner(rappel: () => void): () => void }
}

/**
 * Le territoire courant a ses données (D10-3). Constat T0 : un filtre de mois, de groupe ou de
 * statut ne relance AUCUNE requête (`useTerritoireData` ne dépend pas des filtres) ; graphiques,
 * carte des points et calendrier le calculent côté client au rendu suivant. Le signal est donc
 * vrai dès le geste, et ce sont les deux images d'`attendrePeint` qui laissent la page se peindre.
 * Un filtre déjà posé (bascule) ne change rien au signal : il reste juste.
 */
export function territoireCharge(s: AppState): boolean {
  return !s.communeDataLoading && s.speciesData !== null
}

export function sourceDuSignal(pret: SignalPret, ctx: ContexteSignaux): SourceSignal {
  switch (pret.type) {
    case 'territoire-charge':
      return {
        lire: () => territoireCharge(ctx.store.getState()),
        abonner: (rappel) => ctx.store.subscribe(() => rappel()),
      }
    case 'carte-peinte':
      return {
        lire: () => ctx.cartePeinte.lire() === pret.typeZone,
        abonner: ctx.cartePeinte.abonner,
      }
    case 'filtre-client':
      return { lire: () => true, abonner: () => () => {} }
    default: {
      // ⛔ Un quatrième signal ne compile pas tant qu'il n'est pas géré ici.
      const exhaustif: never = pret
      return exhaustif
    }
  }
}
