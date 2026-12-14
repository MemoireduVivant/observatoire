// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { tooltipPalette } from '@/utils/colors'
import { formatNumberFull } from '@/utils/formatters'
import { EXPORT_EXCLUDE_ATTR } from '@/utils/exportCaptureFilter'

export interface ChartTooltipContentProps {
  color: string
  label: string
  /**
   * Additif `backlog-noms-fr-2` : petite ligne AU-DESSUS du libellé, pour le nom latin d'un taxon
   * dont le libellé est le nom français (D-N11, patron de `RepresentationTooltip`). `italique` suit
   * le rang (D-N10 : du genre jusqu'en dessous). Absente par défaut : aucun autre graphique ne change.
   */
  surtitre?: { texte: string; italique: boolean }
  /** Additif `backlog-noms-fr-4` : le libellé est un latin d'espèce sans nom français, en italique (D-N10). */
  labelItalique?: boolean
  value: number | string
  unit: string
  isFiltered?: boolean
  squareDot?: boolean
  // Additif 16-4 : badge « Filtré » sur la ligne contexte (cas à 2 badges ObsAnnuelles/Richesse).
  context?: { key: string; value: string | number; isFiltered?: boolean }
  actions?: string[]
  comparison?: {
    value: number | null  // null = pas de valeur miroir disponible (cf. noValueLabel)
    territoireLabel: string
    // Libellé alternatif quand value === null. Par défaut « Non observé ».
    // Permet de distinguer « jamais observé » de « observé mais hors périmètre du graphique »
    // (ex. famille présente dans le territoire mais hors du top-N affiché).
    noValueLabel?: string
  }
  currentTerritoireLabel?: string  // affiché seulement si comparison présent
}

export default function ChartTooltipContent({
  color,
  label,
  surtitre,
  labelItalique,
  value,
  unit,
  isFiltered,
  squareDot,
  context,
  actions,
  comparison,
  currentTerritoireLabel,
}: ChartTooltipContentProps) {
  const p = tooltipPalette(color)

  return (
    <div
      // spec-export-png-sans-infobulle — marqueur d'exclusion de la capture PNG. Posé ICI, sur la
      // racine du composant partagé : il couvre tous les graphiques qui l'importent sans en toucher
      // un seul. La capture vise le DOM live (ADR-19-11), où cette infobulle est un enfant du
      // conteneur du chart : sans ce marqueur elle se retrouve peinte dans le PNG exporté.
      {...{ [EXPORT_EXCLUDE_ATTR]: '' }}
      className="bg-white/90 backdrop-blur-md rounded-lg p-4 text-sm shadow-xl min-w-[240px]"
      style={{ border: `1px solid ${p.border}` }}
    >
      {surtitre && (
        <div
          data-testid="chart-tooltip-surtitre"
          className={`text-xs mb-0.5${surtitre.italique ? ' italic' : ''}`}
          style={{ color: p.value, opacity: 0.75 }}
        >
          {surtitre.texte}
        </div>
      )}

      {/* Ligne titre : pastille + libellé + badge filtré */}
      <div className="font-semibold flex items-center gap-2 mb-2" style={{ color: p.title }}>
        <span
          className={`w-3 h-3 inline-block shrink-0 ${squareDot ? 'rounded-sm' : 'rounded-full'}`}
          style={{ backgroundColor: color, border: `1px solid ${p.border}` }}
        />
        <span className={labelItalique ? 'italic' : undefined}>{label}</span>
        {isFiltered && (
          <span
            className="px-2 py-1 rounded-full text-xs"
            style={{ backgroundColor: p.filteredBg, color: p.filteredText }}
          >
            Filtré
          </span>
        )}
      </div>

      {/* Valeur + unité — mode comparaison ou mode simple */}
      {comparison ? (
        <div className="mb-2 space-y-1" style={{ color: p.value }}>
          <div>
            <span className="font-medium">
              {typeof value === 'number' ? formatNumberFull(value) : value}
            </span>{' '}
            {unit}
            {currentTerritoireLabel && (
              <span className="text-xs opacity-60"> ← {currentTerritoireLabel}</span>
            )}
          </div>
          <div>
            {comparison.value !== null ? (
              <>
                <span className="font-medium">
                  {formatNumberFull(comparison.value)}
                </span>{' '}
                {unit}
                <span className="text-xs opacity-60"> ← {comparison.territoireLabel}</span>
              </>
            ) : (
              <span className="text-xs italic" style={{ color: p.hint }}>
                {comparison.noValueLabel ?? 'Non observé'} ← {comparison.territoireLabel}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="mb-2" style={{ color: p.value }}>
          <span className="font-medium">
            {typeof value === 'number' ? formatNumberFull(value) : value}
          </span>{' '}
          {unit}
        </div>
      )}

      {/* Contexte optionnel */}
      {context && (
        <div className="mb-2 flex items-center gap-2" style={{ color: p.value }}>
          <span>
            <span className="font-medium">{context.key} :</span>{' '}
            {typeof context.value === 'number'
              ? formatNumberFull(context.value)
              : context.value}
          </span>
          {context.isFiltered && (
            <span
              className="px-2 py-1 rounded-full text-xs"
              style={{ backgroundColor: p.filteredBg, color: p.filteredText }}
            >
              Filtré
            </span>
          )}
        </div>
      )}

      {/* Séparateur + hints d'action */}
      {actions && actions.length > 0 && (
        <div
          className="text-xs pt-2"
          style={{ color: p.hint, borderTop: `1px solid ${p.divider}` }}
        >
          {actions.join(' • ')}
        </div>
      )}
    </div>
  )
}
