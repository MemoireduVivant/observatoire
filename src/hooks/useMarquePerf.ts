// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pose des marqueurs de performance applicatifs — story `backlog-perf-harnais-visiteur` (B1).
 *
 * Le module de noms et de sémantique est [`src/lib/perfMarks.ts`](../lib/perfMarks.ts), qui
 * est PUR (ni React, ni `pool`) parce que c'est LUI que la garde à deux foyers compare au
 * harnais. Ce fichier n'ajoute que le branchement React.
 *
 * ⛔ **La pose se fait dans un EFFET, jamais dans le corps du composant.** Le corps
 * s'exécute au rendu, c'est-à-dire avant que React n'ait commité quoi que ce soit dans le
 * DOM : un marqueur posé là daterait l'intention de peindre, pas la peinture. L'effet de
 * layout n'est pas non plus le bon instant — il précède le paint. `useEffect` est celui
 * qui suit le commit, et c'est le plus proche de ce que le visiteur voit qu'on puisse
 * obtenir sans `requestAnimationFrame` (dont le coût serait de dater une frame plus tard,
 * sur toute instance, pour une précision dont personne n'a l'usage à cette échelle).
 */

import { useEffect } from 'react'
import { marquerUneFois } from '@/lib/perfMarks'

/** Pose `nom` au premier commit du composant appelant. */
export function useMarquePerf(nom: string, detail?: unknown): void {
  useEffect(() => {
    marquerUneFois(nom, detail)
    // ⚠️ `detail` est volontairement HORS des dépendances : `marquerUneFois` est
    // idempotent (le tampon `performance` fait foi), donc un `detail` reconstruit à
    // chaque rendu ne pourrait poser qu'une marque de toute façon — mais il ferait
    // re-tourner l'effet à chaque rendu de la fiche, pour rien.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nom])
}

/**
 * Pose `nom` au premier commit où `atteint` vaut `true`.
 *
 * ⚠️ Une condition qui repasserait à `false` ne retire rien et ne repose rien : la
 * métrique date le PREMIER instant où l'état a été atteint, ce qui est la question posée.
 */
export function useMarquePerfQuand(nom: string, atteint: boolean, detail?: unknown): void {
  useEffect(() => {
    if (!atteint) return
    marquerUneFois(nom, detail)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nom, atteint])
}
