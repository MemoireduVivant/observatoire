// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La réponse d'une route de lecture fine quand la couche de diffusion ne se lit pas (story
 * `backlog-sensibilite-5a`, B7) : `503 {"error":"diffusion_indisponible"}`, `no-store`, et un
 * `console.error` qui nomme la route.
 *
 * ⛔ Fermé et bruyant : jamais un repli vers la source (il rouvrirait la fuite sans bruit),
 * jamais une réponse vide (une instance sans couche ressemblerait à une instance sans données).
 * Une instance servie par `main` n'a pas de couche tant qu'elle n'a pas été construite avec ses
 * sources déclarées : la condition de merge est écrite au runbook 12, § « Couche de diffusion ».
 *
 * Module séparé de l'accesseur (`lectureObservations.ts`, pur) parce qu'il importe `next/server`.
 */
import { NextResponse } from 'next/server'
import { estCoucheIndisponible } from './lectureObservations'

export const ERREUR_DIFFUSION_INDISPONIBLE = 'diffusion_indisponible'

/** `Response` 503 si l'erreur est une couche indisponible, sinon `null` (l'appelant continue son tri). */
export function reponseCoucheIndisponible(err: unknown, route: string): NextResponse | null {
  if (!estCoucheIndisponible(err)) return null
  console.error(
    `[diffusion] couche indisponible (${err.codePg}), route=${route} : 503 servi, ` +
      'aucun repli vers la source (construire la couche, runbook 12 § Couche de diffusion)',
  )
  return NextResponse.json(
    { error: ERREUR_DIFFUSION_INDISPONIBLE },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
