// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La largeur de chaque stat territoire, en O(1) (story `backlog-sommaire-11a`, AC6, R6-9).
 *
 * Construite une fois au chargement du module, d'identité stable : le noyau de composition
 * (`composerAffichage`, à chaque rendu) la lit au lieu d'un `STATS_REGISTRY.find` par appel. Le store
 * ne la lit plus depuis la story 11b : il ne replie plus. Première occurrence gardée, comme `find`.
 */
import { STATS_REGISTRY } from './index'

export const LARGEURS_TERRITOIRE: ReadonlyMap<string, 'half' | 'full'> = (() => {
  const largeurs = new Map<string, 'half' | 'full'>()
  for (const s of STATS_REGISTRY) if (!largeurs.has(s.key)) largeurs.set(s.key, s.width)
  return largeurs
})()

/** Même contrat que `STATS_REGISTRY.find((s) => s.key === cle)?.width` : clé inconnue, `undefined`. */
export const largeurTerritoire = (cle: string): 'half' | 'full' | undefined => LARGEURS_TERRITOIRE.get(cle)
