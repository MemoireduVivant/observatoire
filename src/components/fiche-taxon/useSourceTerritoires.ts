// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA SOURCE de `TerritoireTypeahead` (story backlog-smartphone-5, D1) : la recherche par nom des
 * territoires de la matière (à partir de deux caractères, 60 au plus, groupés par type dans
 * l'ordre canonique), et l'écriture mono-territoire (re-choisir le territoire posé l'efface,
 * prep-postEpic15-5), exposées en `SourceChoix`. La liste en place (grand gabarit) et l'écran de
 * choix (feuille) la lisent toutes deux : ⛔ jamais une seconde recherche.
 */

import { useCallback, useMemo, useState } from 'react'
import { TYPEAHEAD_MIN_CHARS } from '@/components/filters/TypeaheadShell'
import { TERRITOIRE_LABELS, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import type { SourceChoix } from '@/lib/filters/ecranDeChoix'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

export const MAX_RESULTS_TERRITOIRES = 60

export interface OptionTerritoire extends AvailableTerritoire {
  /** Index plat (ordre d'affichage tous groupes confondus) — pour le clavier. */
  flatIndex: number
}

export interface EntreeSourceTerritoires {
  territoires: AvailableTerritoire[]
  selectedCode: string | null
  onSelect: (code: string) => void
  onClear: () => void
}

export function useSourceTerritoires({ territoires, selectedCode, onSelect, onClear }: EntreeSourceTerritoires) {
  const [query, setQuery] = useState('')

  const { groups, flatOptions, total } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const trouves = q.length < TYPEAHEAD_MIN_CHARS ? [] : territoires.filter((t) => t.nom_zone.toLowerCase().includes(q))
    const matches = trouves.slice(0, MAX_RESULTS_TERRITOIRES)

    const byType = new Map<string, AvailableTerritoire[]>()
    for (const t of matches) {
      const arr = byType.get(t.type_territoire)
      if (arr) arr.push(t)
      else byType.set(t.type_territoire, [t])
    }

    const orderedTypes = TERRITOIRE_ORDER.filter((type) => byType.has(type))
    // Types hors ordre canonique (robustesse) — appendus à la fin.
    for (const type of byType.keys()) {
      if (!orderedTypes.includes(type)) orderedTypes.push(type)
    }

    let flatIndex = 0
    const flat: OptionTerritoire[] = []
    const grouped = orderedTypes.map((type) => {
      const items = byType.get(type)!.map((t) => {
        const opt: OptionTerritoire = { ...t, flatIndex: flatIndex++ }
        flat.push(opt)
        return opt
      })
      return { type, label: TERRITOIRE_LABELS[type] ?? type, items }
    })
    return { groups: grouped, flatOptions: flat, total: trouves.length }
  }, [query, territoires])

  /** Sémantique radio : re-choisir le territoire posé l'efface, sinon il remplace (prep-postEpic15-5). */
  const choisir = useCallback(
    (code: string) => {
      if (code === selectedCode) onClear()
      else onSelect(code)
    },
    [selectedCode, onSelect, onClear],
  )

  const source: SourceChoix = {
    requete: query,
    setRequete: setQuery,
    options: groups.flatMap((g) => g.items.map((t) => ({ value: t.code_zone, label: t.nom_zone, groupe: g.label }))),
    chargement: false,
    valeurs: selectedCode ? [selectedCode] : [],
    onChoisir: choisir,
    multiple: false,
    reste: total - flatOptions.length,
  }

  return { query, setQuery, groups, flatOptions, choisir, source }
}
