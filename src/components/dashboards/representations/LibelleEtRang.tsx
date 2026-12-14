// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { espaceAvantRang, type RangFit } from '@/lib/especes/rangVisible'

/** Le rang décidé dans le pré-passage d'un chart : son texte et son ajustement (`rangVisible.ts`). */
export type RangDecide = RangFit & { texte: string }

/**
 * Story `backlog-arbre-couleurs-2` (D2-4, D2-5) : **contenu** d'un `<text>` de libellé, avec le rang
 * en petites capitales quand le pré-passage l'a retenu. Partagé par l'Empilement, le Rayonnement et
 * la Mosaïque : la forme du rang ne peut pas diverger d'une surface à l'autre.
 *
 *  - `rang` nul : le nom seul, exactement le rendu d'avant la story ;
 *  - `rang.ecart > 0` : deux lignes centrées sur `(x, y)`, le nom au-dessus, le rang dessous. Les
 *    `<tspan>` vivent dans le `<text>` : ils suivent sa rotation (`rotate(-90)` de l'Empilement,
 *    radiale du Rayonnement) et héritent de son `fill`, donc du contraste calculé sur la couleur
 *    peinte (story 1) ;
 *  - `rang.ecart === 0` : sur la même ligne, à droite du nom (bandeau de la Mosaïque).
 *
 * Les tailles arrivent en px ÉCRAN et repassent en unités SVG (÷ `scale`), comme `fontSize`.
 */
export default function LibelleEtRang({
  texte,
  rang,
  x,
  y,
  scale,
}: {
  texte: string
  rang: RangDecide | null
  x: number
  y: number
  scale: number
}) {
  if (!rang) return <>{texte}</>
  const petit = { fontSize: rang.fontScreen / scale, fontVariant: 'small-caps' as const, 'data-rang': '' }
  if (rang.ecart === 0) {
    return (
      <>
        {texte}
        <tspan dx={espaceAvantRang(rang.fontScreen) / scale} {...petit}>
          {rang.texte}
        </tspan>
      </>
    )
  }
  const demi = rang.ecart / 2 / scale
  return (
    <>
      <tspan x={x} y={y - demi} dominantBaseline="central">
        {texte}
      </tspan>
      <tspan x={x} y={y + demi} dominantBaseline="central" {...petit}>
        {rang.texte}
      </tspan>
    </>
  )
}
