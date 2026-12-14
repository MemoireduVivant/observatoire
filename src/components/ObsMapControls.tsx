// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { DEFAULT_COLOR } from '../utils/obsMapColors'
import { POSITION_BAS_GAUCHE } from '@/lib/carte/positionBasDeCarte'

/**
 * Légende groupes + sélecteur fond de plan affichés bas-gauche de la carte (R3-bis Phase D).
 * Extrait de ObsMap.tsx — comportement identique pré/post.
 */

interface Props {
  presentGroups: string[]
  presentGroup2s: string[]
  isDrillDown: boolean
  groupeColors: Record<string, string>
  group2Colors: Record<string, string>
  availableBasemaps: { key: string; name: string }[]
  mapStyle: string
  setMapStyle: (style: string) => void
  /**
   * Classes de POSITIONNEMENT de l'encart. Défaut = la position historique, inchangée.
   *
   * ⚠️ Rendue paramétrable par B12b : en vue RÉPARTITION, le territoire empile cet encart avec la
   * légende du choroplèthe, qui vise le même coin. Les deux se seraient recouvertes.
   */
  positionClass?: string
}

export default function ObsMapControls({
  presentGroups,
  presentGroup2s,
  isDrillDown,
  groupeColors,
  group2Colors,
  availableBasemaps,
  mapStyle,
  setMapStyle,
  positionClass = POSITION_BAS_GAUCHE,
}: Props) {
  return (
    <div className={`${positionClass} p-2 max-w-[200px]`}
      style={{
        background: 'rgba(255, 252, 245, 0.65)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.5)',
        borderRadius: '12px',
        boxShadow: '0 4px 16px rgba(45, 80, 22, 0.12), 0 1px 3px rgba(0,0,0,0.08)',
      }}
    >
      {/* Groupes — drill-down automatique vers group2 quand un seul group1 */}
      {presentGroups.length > 0 && (
        <>
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1 px-1">
            {isDrillDown ? presentGroups[0] : 'Groupes'}
          </div>
          {(isDrillDown ? presentGroup2s : presentGroups).map(group => (
            <div key={group} className="flex items-center gap-2 py-0.5">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: (isDrillDown ? group2Colors : groupeColors)[group] ?? DEFAULT_COLOR }}
              />
              <span className="text-xs text-gray-700 truncate" data-obsmap-legend-label>{group}</span>
            </div>
          ))}
          <div className="border-t border-amber-100/60 mt-1.5 mb-1.5" />
        </>
      )}

      {/* Sélecteur fond de plan. Aucun fond proposé (fonds MapTiler retenus, sans clé) : la carte
          est sur Positron, hors liste, un sélecteur vide ne choisirait rien (backlog-fonds-libres-4). */}
      {availableBasemaps.length > 0 && <select
        value={mapStyle}
        onChange={e => setMapStyle(e.target.value)}
        aria-label="Fond de carte"
        className="w-full text-xs text-gray-700 rounded px-1.5 py-1 cursor-pointer focus:outline-hidden focus:ring-1 focus:ring-amber-400"
        style={{
          background: 'rgba(255, 252, 245, 0.85)',
          border: '1px solid rgba(200, 190, 170, 0.5)',
        }}
      >
        {availableBasemaps.map(({ key, name }) => (
          <option key={key} value={key}>{name}</option>
        ))}
      </select>}
    </div>
  )
}
