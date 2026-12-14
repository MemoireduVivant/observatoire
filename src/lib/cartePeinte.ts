// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * « La carte de l'accueil a fini de peindre ce type de zone » : un fait neutre, publié par
 * `Map.tsx`, story `backlog-visites-10-etape-resultat` (D10-4).
 *
 * La carte n'en sait pas plus : qui l'écoute ne la regarde pas. La visite guidée s'en sert pour
 * n'afficher l'étape « après » du choix du type de zone qu'une fois le nouveau contour dessiné.
 * ⛔ Jamais par `window` : un module, lu par abonnement.
 *
 * ⚠️ Le piège est un `idle` armé trop tôt : MapLibre le lève dès que la carte est au repos, et un
 * `idle` armé AVANT que la nouvelle donnée soit dans la source part sur l'ancienne carte. D'où
 * l'ordre de `armerCartePeinte` : d'abord la source chargée (`sourcedata` filtré sur SA source,
 * `isSourceLoaded`), ensuite seulement le prochain `idle`.
 */

let dernierType: string | null = null
const rappels = new Set<() => void>()

/** Le dernier type de zone peint par la carte de l'accueil, `null` avant la première peinture. */
export function lireCartePeinte(): string | null {
  return dernierType
}

export function abonnerCartePeinte(rappel: () => void): () => void {
  rappels.add(rappel)
  return () => {
    rappels.delete(rappel)
  }
}

export function signalerCartePeinte(typeZone: string): void {
  dernierType = typeZone
  for (const r of [...rappels]) r()
}

/** Pour les tests : l'état d'une page neuve. */
export function reinitialiserCartePeinte(): void {
  dernierType = null
  rappels.clear()
}

/** Ce que `armerCartePeinte` lit d'une carte MapLibre. */
export interface CarteObservable {
  on(evenement: 'sourcedata' | 'idle', rappel: (e: { sourceId?: string }) => void): unknown
  off(evenement: 'sourcedata' | 'idle', rappel: (e: { sourceId?: string }) => void): unknown
  isSourceLoaded(id: string): boolean
}

/**
 * Arme le signal pour UNE pose de donnée : à appeler juste avant le `setData` (ou l'`addSource`)
 * de `source`. `surPeinte(typeZone)` est appelé au plus une fois ; la fonction rendue coupe tout
 * (type changé avant la fin, démontage), et rien n'est plus émis.
 */
export function armerCartePeinte(
  carte: CarteObservable,
  options: { source: string; typeZone: string; surPeinte: (typeZone: string) => void },
): () => void {
  let fini = false
  let idleArme = false

  const surIdle = () => {
    if (fini) return
    couper()
    options.surPeinte(options.typeZone)
  }
  const surSourceData = (e: { sourceId?: string }) => {
    if (fini || idleArme || e.sourceId !== options.source) return
    let chargee = false
    try {
      chargee = carte.isSourceLoaded(options.source)
    } catch {
      // Source retirée entre l'événement et la lecture (changement de fond) : on attend la suivante.
    }
    if (!chargee) return
    idleArme = true
    carte.on('idle', surIdle)
  }
  function couper() {
    fini = true
    carte.off('sourcedata', surSourceData)
    carte.off('idle', surIdle)
  }

  carte.on('sourcedata', surSourceData)
  return couper
}
