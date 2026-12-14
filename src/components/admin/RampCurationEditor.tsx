// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { AlertTriangle } from 'lucide-react'
import RampSwatch from '../shared/RampSwatch'
import {
  DEFAULT_VISITOR_RAMP_IDS,
  groupRampsBySection,
  isRampCvdSafe,
  RAMP_LIBRARY,
  type RampDef,
} from '@/lib/choropleth/rampLibrary'

/**
 * Curation des palettes proposées au VISITEUR — story
 * `backlog-rampes-librairie-et-selecteur` (T5 / ADR-04).
 *
 * ⚠️ **AVERTISSEMENT SANS BLOCAGE** — arbitrage PO du 2026-07-29. L'admin peut cocher
 * n'importe quelle rampe du catalogue, y compris celles marquées `advisedFor: 'none'`. Cet
 * écran affiche un ⚠️ visible (« la commune moyenne ressortira plus que la commune record »)
 * mais ne bloque pas.
 *
 * > Position ÉCARTÉE, consignée pour que la revue ne la rouvre pas : le garde-fou dur
 * > (« le visiteur ne peut structurellement pas produire une carte fausse »). Son argument
 * > est bon ; le jour où un tenant produit une carte trompeuse, c'est cette décision-là
 * > qu'il faudra rouvrir — pas la re-plaider maintenant.
 *
 * ⚠️ **TROIS états, pas deux** : « aucune curation » (`null`), « curation avec des rampes »
 * et « curation VIDE » (`[]`). Le dernier n'est PAS une erreur à réparer : il veut dire
 * « je ne veux pas de sélecteur chez moi », et c'est le seul moyen de l'exprimer (AC7). Le
 * bandeau ci-dessous le DIT, il ne le corrige pas.
 */

interface Props {
  /** `null` = aucune curation (le visiteur voit la sélection par défaut d'ADR-05). */
  value: string[] | null
  onChange: (next: string[] | null) => void
}

function BadgesCvd({ ramp }: { ramp: RampDef }) {
  // ⚠️ Badge CVD **QUALIFIÉ** — « accessible » tout court est une promesse invérifiable
  // (audit) : YlGnBu est sûre en deutéran/protanopie et attaquable en tritanopie. On dit
  // sur QUELS axes, ou on ne dit rien.
  if (isRampCvdSafe(ramp)) {
    return <span className="text-[10px] text-emerald-700">daltonisme : les 3 types</span>
  }
  if (ramp.cvd.deutan && ramp.cvd.protan) {
    return <span className="text-[10px] text-gray-400">daltonisme : sauf tritanopie</span>
  }
  return <span className="text-[10px] text-gray-400">non sûre en daltonisme</span>
}

export default function RampCurationEditor({ value, onChange }: Props) {
  const curated = value !== null
  const coches = new Set(value ?? [])

  const toggle = (id: string) => {
    if (!curated) return
    onChange(coches.has(id) ? (value ?? []).filter((x) => x !== id) : [...(value ?? []), id])
  }

  return (
    // Story backlog-admin-13c : le titre et l'aide sont ceux de la carte qui l'accueille
    // (`AdminCard` « Palettes proposées au visiteur », page Carte d'accueil), plus un cadre à part.
    <div className="space-y-3">
      {!curated ? (
        <div className="space-y-3">
          <p className="text-xs text-gray-300">
            Sélection par défaut : <strong>{DEFAULT_VISITOR_RAMP_IDS.length} palettes</strong>{' '}
            séquentielles et sûres, dont vos deux couleurs actuelles.
          </p>
          <button
            type="button"
            onClick={() => onChange([...DEFAULT_VISITOR_RAMP_IDS])}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-gray-200 hover:bg-white/20 transition-colors"
          >
            Choisir moi-même les palettes
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-gray-300">
              {coches.size} palette{coches.size > 1 ? 's' : ''} cochée{coches.size > 1 ? 's' : ''}
            </p>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs text-gray-200 hover:bg-white/20 transition-colors"
            >
              Revenir à la sélection par défaut
            </button>
          </div>

          {/* ⚠️ Bandeau d'INFORMATION, pas d'erreur : zéro palette cochée est un choix
              exprimable (le sélecteur disparaît côté visiteur, la carte garde vos couleurs).
              Le « réparer » vers le défaut rendrait ce choix impossible à formuler. */}
          {coches.size === 0 && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-white/15 bg-white/5 p-2 text-xs text-gray-300"
            >
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Aucune palette cochée : le sélecteur de couleurs ne sera pas proposé au
                visiteur. La carte garde vos couleurs.
              </span>
            </div>
          )}

          <div className="max-h-96 overflow-y-auto pr-1 space-y-3">
            {groupRampsBySection([...RAMP_LIBRARY]).map((groupe) => (
              <fieldset key={groupe.section} className="space-y-1.5">
                <legend className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                  {groupe.label}
                </legend>
                {groupe.ramps.map((ramp) => (
                  <label
                    key={ramp.id}
                    className="flex items-center gap-2.5 cursor-pointer rounded-lg px-1.5 py-1 hover:bg-white/5"
                  >
                    <input
                      type="checkbox"
                      checked={coches.has(ramp.id)}
                      onChange={() => toggle(ramp.id)}
                      className="w-4 h-4 shrink-0"
                    />
                    <RampSwatch stops={ramp.stops} className="w-16 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-gray-200 truncate">
                        {ramp.label}{' '}
                        {/* Le code technique reste visible en SECOND rang (ADR-03) : celui
                            qui cherche « BrBG » doit pouvoir la retrouver. */}
                        <span className="text-[10px] font-mono text-gray-500">{ramp.code}</span>
                      </span>
                      <span className="block text-[10px] text-gray-500 truncate">{ramp.description}</span>
                      <span className="flex flex-wrap items-center gap-2">
                        <BadgesCvd ramp={ramp} />
                        {ramp.advisedFor === 'none' && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-800">
                            <AlertTriangle size={10} aria-hidden="true" />
                            déconseillé pour une analyse de type magnitude : la commune moyenne
                            ressortira plus que la commune record
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
