// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Les hachures « non localisé » des phénologies (story `backlog-sensibilite-7`, AC5) : un mois (ou
 * un jour) dont TOUTES les observations, sous les filtres actifs, sont diffusées à une échelle plus
 * large est hachuré ; un mois mixte reste plein (critère négatif 9). Règle :
 * `moisNonLocalises` (`src/lib/sensibilite/dilution.ts`). Textes : `textesDiffusion.ts`.
 *
 * Trois pièces, partagées par toutes les surfaces :
 *   - `MotifHachures` : un `<pattern>` SVG à traits épais alternés, blanc et gris foncé : l'un des
 *     deux contraste toujours, sur le fond clair comme sur une barre sombre de la rampe ;
 *   - `LegendeNonLocalise` : la légende visible, et l'alternative textuelle mois par mois (liste
 *     lue par un lecteur d'écran, jamais un `title` seul) ;
 *   - `useIdHachures` : un identifiant de motif propre à chaque graphique (plusieurs sur la page).
 */
import { useId } from 'react'
import { LEGENDE_NON_LOCALISE, texteNonLocalise } from '@/lib/sensibilite/textesDiffusion'

export const COULEUR_HACHURES = '#374151'

/**
 * Aucun mois (ou jour) tramé : ce que passent les conteneurs territoire quand le signal `hachures`
 * de `diffusion_affichage` est coupé (story `backlog-sensibilite-11`, AC9). Gelé, partagé.
 */
export const AUCUN_NON_LOCALISE: ReadonlySet<number> = Object.freeze(new Set<number>()) as ReadonlySet<number>

export function useIdHachures(): string {
  return `hachures-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}

export function MotifHachures({ id }: { id: string }) {
  return (
    <pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      {/* Deux traits alternés : le clair se voit sur une barre sombre, le foncé sur le fond clair. */}
      <line x1={1.5} y1={0} x2={1.5} y2={8} stroke="#ffffff" strokeWidth={2.5} strokeOpacity={0.85} />
      <line x1={5.5} y1={0} x2={5.5} y2={8} stroke={COULEUR_HACHURES} strokeWidth={2.5} strokeOpacity={0.7} />
    </pattern>
  )
}

/** Pastille de légende : le même motif, dessiné en petit. */
function Pastille() {
  const id = useIdHachures()
  return (
    <svg width={14} height={14} aria-hidden="true" className="shrink-0">
      <defs>
        <MotifHachures id={id} />
      </defs>
      <rect x={0.5} y={0.5} width={13} height={13} fill={`url(#${id})`} stroke={COULEUR_HACHURES} strokeOpacity={0.6} />
    </svg>
  )
}

/**
 * Légende visible et alternative textuelle. Rien si aucune période n'est hachurée : l'écran
 * d'avant la story.
 */
export function LegendeNonLocalise({ periodes, className = '' }: { periodes: readonly string[]; className?: string }) {
  if (periodes.length === 0) return null
  return (
    <div className={`flex items-center gap-2 text-xs text-gray-600 ${className}`} data-testid="legende-non-localise">
      <Pastille />
      <span>{LEGENDE_NON_LOCALISE}</span>
      <ul className="sr-only">
        {periodes.map((p) => (
          <li key={p}>{texteNonLocalise(p)}</li>
        ))}
      </ul>
    </div>
  )
}
