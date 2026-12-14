// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA SOURCE de `SpeciesAutocomplete` (story backlog-smartphone-5, D1) : la recherche d'espèce du
 * territoire (nom vernaculaire ou scientifique, à partir de deux caractères, les 80 premières
 * correspondances triées « commence par » d'abord), exposée en `SourceChoix`. La liste flottante
 * et l'écran de choix la lisent toutes deux : ⛔ jamais un second moteur.
 *
 * Le moteur est celui d'avant, à l'identique (mêmes 80 premières dans l'ordre de la Map, même
 * tri) ; il compte en plus les correspondances qu'il n'affiche pas (`reste`), que l'écran annonce
 * (« … et N autres : précisez la saisie »).
 */

import { useMemo, useState } from 'react'
import { TYPEAHEAD_MIN_CHARS } from './filters/TypeaheadShell'
import type { SourceChoix } from '@/lib/filters/ecranDeChoix'
import type { SpeciesData } from '../utils/dataJoiner'
import { nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

export const MAX_SUGGESTIONS_ESPECES = 80

export interface EntreeSourceEspeces {
  speciesData: Map<string, SpeciesData> | null
  selected: readonly string[]
  onToggle: (cdRef: string) => void
}

/**
 * Le nom affichable d'une espèce (série `backlog-noms-fr`, D-N1, D-N4) : le nom français
 * (`nomFrancaisEspece`, jamais la liste `nom_vern` brute) en principal, le latin en second ; sans
 * nom français, le latin seul. ⚠️ D-N2 : seule la chaîne affichée change, la valeur posée reste le
 * `cd_ref`, et la recherche cherche toujours dans le `nom_vern` COMPLET et le latin.
 */
export function nomAffichableEspece(sp: SpeciesData): NomAffichable {
  const cdRef = Number(sp.cdRef)
  return nomAffichableTaxon({
    rang: 'espece',
    latin: sp.nomValide || '',
    nomVern: sp.nomVern,
    cdRef: Number.isFinite(cdRef) ? cdRef : null,
  })
}

/** Le libellé d'une espèce : son nom français, sinon son nom scientifique. */
export const nomEspece = (sp: SpeciesData) => nomAffichableEspece(sp).principal

export function useSourceEspeces({ speciesData, selected, onToggle }: EntreeSourceEspeces): {
  source: SourceChoix
  suggestions: SpeciesData[]
  /** La saisie est sous le seuil de deux caractères : rien n'est cherché. */
  sousLeSeuil: boolean
} {
  const [query, setQuery] = useState('')

  const { suggestions, total } = useMemo(() => {
    if (!speciesData || query.trim().length < TYPEAHEAD_MIN_CHARS) return { suggestions: [], total: 0 }
    const q = query.trim().toLowerCase()
    const results: SpeciesData[] = []
    let total = 0
    speciesData.forEach(sp => {
      const vern = (sp.nomVern || '').toLowerCase()
      const valide = (sp.nomValide || '').toLowerCase()
      if (!vern.includes(q) && !valide.includes(q)) return
      total++
      if (results.length < MAX_SUGGESTIONS_ESPECES) results.push(sp)
    })
    const sorted = results.sort((a, b) => {
      const aVern = (a.nomVern || '').toLowerCase()
      const bVern = (b.nomVern || '').toLowerCase()
      const aStarts = aVern.startsWith(query.toLowerCase()) || (a.nomValide || '').toLowerCase().startsWith(query.toLowerCase())
      const bStarts = bVern.startsWith(query.toLowerCase()) || (b.nomValide || '').toLowerCase().startsWith(query.toLowerCase())
      if (aStarts && !bStarts) return -1
      if (!aStarts && bStarts) return 1
      return (a.nomVern || a.nomValide).localeCompare(b.nomVern || b.nomValide, 'fr')
    })
    return { suggestions: sorted, total }
  }, [speciesData, query])

  return {
    suggestions,
    sousLeSeuil: query.trim().length < TYPEAHEAD_MIN_CHARS,
    source: {
      requete: query,
      setRequete: setQuery,
      options: suggestions.map((sp) => {
        const nom = nomAffichableEspece(sp)
        return {
          value: sp.cdRef,
          label: nom.principal,
          // Le latin en seconde ligne (italique, D-N10) quand le principal est français ; sans nom
          // français, le binôme en titre, en italique (backlog-noms-fr-4).
          ...(nom.secondaire !== null ? { detail: nom.secondaire } : { labelItalique: nom.italique }),
        }
      }),
      chargement: false,
      valeurs: selected,
      onChoisir: onToggle,
      multiple: true,
      reste: total - suggestions.length,
    },
  }
}
