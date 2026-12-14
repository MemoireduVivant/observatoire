// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La largeur de chaque visu fiche, en O(1) (story `backlog-sommaire-11a`, AC6, R6-9).
 *
 * Précalcul de `ficheStatWidth` (natifs, puis `FICHE_WIDTH_OVERRIDE`, puis dérivation territoire) sur
 * toutes les clés qu'il connaît, une fois au chargement du module, d'identité stable. Le noyau de
 * composition la lit à chaque rendu au lieu de deux `find` par clé. `ficheStatWidth` reste la règle :
 * cette table n'en est que le cache, et son test vérifie l'égalité clé par clé.
 */
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY, FICHE_WIDTH_OVERRIDE, ficheStatWidth } from './registry'

export const LARGEURS_FICHE: ReadonlyMap<string, 'half' | 'full'> = (() => {
  const cles = new Set<string>([
    ...FICHE_VISU_REGISTRY.map((e) => e.key),
    ...Object.keys(FICHE_WIDTH_OVERRIDE),
    ...STATS_REGISTRY.map((s) => s.key),
  ])
  const largeurs = new Map<string, 'half' | 'full'>()
  for (const cle of cles) {
    const largeur = ficheStatWidth(cle)
    if (largeur) largeurs.set(cle, largeur)
  }
  return largeurs
})()

/** Même contrat que `ficheStatWidth` : clé inconnue, `undefined`. */
export const largeurFiche = (cle: string): 'half' | 'full' | undefined => LARGEURS_FICHE.get(cle)
