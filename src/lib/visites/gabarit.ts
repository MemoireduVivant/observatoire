// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'étape vue depuis le gabarit courant, story `backlog-visites-3-ancres` (D3-3).
 *
 * Sous 1024 px (gabarits `petit` ET `moyen`, relevé du 2026-10-17), la barre latérale de l'accueil,
 * la barre de filtres du territoire et la liste de `/especes` vivent dans un tiroir ou une feuille :
 * l'élément que l'étape désigne au bureau n'y est pas visible. `ancrePetit` nomme alors l'élément
 * équivalent (le bouton qui ouvre le tiroir, la feuille), et sa consigne.
 *
 * ⛔ Fonction pure : ni DOM, ni store. L'orchestrateur la consulte avec `estEtroit(useGabarit())`.
 */
import type { Gabarit } from '@/hooks/useGabarit'
import type { AncreVisite, AttenteVisite, Etape } from './types'

/** Le gabarit range-t-il la page dans un tiroir ? `null` (avant hydratation) : non, l'étape suit au rendu suivant. */
export function estEtroit(gabarit: Gabarit | null): boolean {
  return gabarit === 'petit' || gabarit === 'moyen'
}

/**
 * L'étape à jouer. Au large, ou sans `ancrePetit`, l'étape elle-même. En étroit : l'ancre, la clé et
 * la consigne de `ancrePetit` ; une attente qui visait l'élément du bureau vise l'élément étroit, une
 * attente sur un autre élément, le store ou une route ne change pas.
 */
export function etapeSelonGabarit(etape: Etape, etroit: boolean): Etape {
  if (!etroit || etape.forme !== 'bulle' || !etape.ancrePetit) return etape
  const { ancre, cle, action } = etape.ancrePetit
  const a = etape.attente
  const visaitLeBureau = 'ancre' in a && a.ancre === etape.ancre && a.cle === etape.cle
  const attente: AttenteVisite = visaitLeBureau ? avecAncre(a, ancre, cle) : a
  return { ...etape, ancre, cle, action: action ?? etape.action, attente }
}

function avecAncre(a: Extract<AttenteVisite, { ancre: AncreVisite }>, ancre: AncreVisite, cle: string | undefined): AttenteVisite {
  const { cle: _ancienne, ...reste } = a
  void _ancienne
  return (cle === undefined ? { ...reste, ancre } : { ...reste, ancre, cle }) as AttenteVisite
}
