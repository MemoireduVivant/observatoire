// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le message qui prend la place d'une carte que le navigateur n'a pas pu créer ou charger. Posé
 * par-dessus le conteneur, dans le cadre `relative` de la carte, qui reste monté. Aucun bouton :
 * relancer la page ne rend pas le dessin au navigateur. L'appelant ne le monte qu'en panne, pour
 * qu'une carte créée garde son DOM inchangé. `className` porte les coins de la surface.
 */
import { texteCarteIndisponible, type CauseCarteIndisponible } from './carteIndisponibleTextes'

export default function CarteIndisponible({
  cause,
  admin = false,
  className = '',
  id,
}: {
  cause: CauseCarteIndisponible
  admin?: boolean
  className?: string
  /** Pour que le conteneur nommé de la carte soit décrit par le message (`aria-describedby`). */
  id?: string
}) {
  return (
    <div
      id={id}
      role="alert"
      data-carte-indisponible={cause}
      className={`absolute inset-0 z-30 flex items-center justify-center bg-gray-50 px-4 text-center text-sm text-gray-700 ${className}`}
    >
      {texteCarteIndisponible(cause, admin)}
    </div>
  )
}
