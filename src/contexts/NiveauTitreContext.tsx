// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { createContext, useContext } from 'react'

/**
 * LE PLAN DES TITRES en mode « titres dans la page » (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC13, R13-10, Q13-3).
 *
 * Contexte de RENDU, jamais un état global (conforme à `docs/store-reference.md`) : il vaut **2 hors section, 3
 * dans une section** (l'en-tête d'une section est un `h2`, ses blocs passent dessous). Posé par
 * l'en-tête partagé (`GroupePage`) autour du contenu d'une section ; ailleurs, il est absent et vaut
 * 2 : hors mode page, le plan d'aujourd'hui est inchangé.
 */
export const NIVEAU_TITRE_HORS_SECTION = 2
export const NIVEAU_TITRE_DANS_UNE_SECTION = 3

const NiveauTitreContext = createContext<number>(NIVEAU_TITRE_HORS_SECTION)
export const NiveauTitreProvider = NiveauTitreContext.Provider

export function useNiveauTitre(): number {
  return useContext(NiveauTitreContext)
}

type Balise = 'h2' | 'h3' | 'h4' | 'h5' | 'h6'

export type TitreBlocProps = React.HTMLAttributes<HTMLHeadingElement> & {
  /** 0 pour le titre du bloc, 1 pour un sous-titre : toujours relatif au niveau du contexte. */
  decalage?: number
  ref?: React.Ref<HTMLHeadingElement>
}

/**
 * Le titre d'un bloc de fiche : `h{niveau}`, ses sous-titres en `decalage={1}` (`h{niveau + 1}`).
 * Jamais au-delà de `h6`. Les attributs passent tels quels (classe, style, `id`).
 */
export function TitreBloc({ decalage = 0, ...props }: TitreBlocProps) {
  const niveau = Math.min(6, useNiveauTitre() + decalage)
  const B = `h${niveau}` as Balise
  return <B {...props} />
}
