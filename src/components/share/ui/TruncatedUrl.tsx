// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'

/**
 * URL de partage affichée sur UNE ligne, tronquée par ellipsis (§4ter, AC9).
 *
 * Le point n'est pas cosmétique : un lien enrichi (meta + cite + stats) fait 6 lignes de
 * `break-all` en `<code>`, ce qui poussait le bouton Copier hors de vue et donnait à la modale
 * son poids ressenti. On MONTRE ce qu'on lit (« c'est bien mon territoire »), on CACHE ce qu'on
 * colle (la charge utile).
 *
 * L'URL complète reste accessible : `title` (survol) — et le presse-papiers reçoit toujours
 * l'URL entière, lue au clic (AC3), jamais ce qui est affiché ici.
 */

export interface TruncatedUrlProps {
  value: string
  /** Étiquette lecteur d'écran — le `<code>` seul ne dit pas ce qu'est cette chaîne. */
  ariaLabel?: string
}

export default function TruncatedUrl({ value, ariaLabel = 'Lien de partage' }: TruncatedUrlProps) {
  return (
    <code
      title={value}
      aria-label={ariaLabel}
      className="block w-full min-w-0 truncate whitespace-nowrap rounded-lg border border-green-900/10 bg-white/60 px-3 py-2 font-mono text-xs text-gray-600"
    >
      {value}
    </code>
  )
}
