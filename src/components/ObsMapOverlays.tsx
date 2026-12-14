// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { formatNumberFull } from '@/utils/formatters'
import { Spinner } from '@/components/ui/Spinner'

/**
 * Overlays UI affichés au-dessus de la carte ObsMap (R3-bis Phase D) :
 * - Badge compteur d'observations (top-left)
 * - Bandeau troncature 25 000 obs (top-left, sous le compteur)
 * - Spinner de chargement (centré)
 */

/**
 * ⚠️ `positionClass` (story B12b) : ces trois encarts visaient chacun une position ABSOLUE dans
 * le coin haut-gauche, et la bascule des deux représentations vise le même. On les EMPILE dans un
 * conteneur commun plutôt que de leur inventer des décalages : la hauteur de chacun dépend de son
 * contenu (un compteur à cinq chiffres, un avertissement sur deux lignes), et aucun décalage fixe
 * ne serait juste dans tous les cas. Le défaut reproduit la position historique, pour les
 * appelants qui n'empilent rien.
 */
export function ObsMapCounterBadge({ pointCount, hasActiveFilters, positionClass = 'absolute top-3 left-3' }: { pointCount: number; hasActiveFilters: boolean; positionClass?: string }) {
  return (
    <div data-obsmap-counter className={`${positionClass} px-3 py-1.5 text-sm font-semibold text-green-900`}
      style={{
        background: 'rgba(255, 252, 245, 0.65)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.5)',
        borderRadius: '12px',
        boxShadow: '0 4px 16px rgba(45, 80, 22, 0.12), 0 1px 3px rgba(0,0,0,0.08)',
      }}
    >
      {formatNumberFull(pointCount)} observation{pointCount !== 1 ? 's' : ''}
      {hasActiveFilters && (
        <span className="ml-1 text-amber-700">(filtrées)</span>
      )}
    </div>
  )
}

export function ObsMapTruncationBadge({ positionClass = 'absolute top-14 left-3' }: { positionClass?: string } = {}) {
  return (
    <div
      className={`${positionClass} max-w-xs px-3 py-1.5 text-xs text-amber-900`}
      title="Pour préserver les performances de la carte, seules les 25 000 observations les plus récentes sont affichées."
      style={{
        background: 'rgba(255, 248, 225, 0.85)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(245, 158, 11, 0.35)',
        borderRadius: '10px',
        boxShadow: '0 2px 8px rgba(180, 120, 0, 0.1)',
      }}
    >
      Affichage limité aux 25 000 observations les plus récentes
    </div>
  )
}

export function ObsMapLoadingSpinner({ isMapReady }: { isMapReady: boolean }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-white/70 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-3">
        <Spinner taille={40} surface="carte-observations" />
        <p className="text-sm text-gray-600 font-medium">
          {!isMapReady ? 'Chargement de la carte…' : 'Chargement des observations…'}
        </p>
      </div>
    </div>
  )
}
