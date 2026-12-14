// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import NoDataAnimation from '@/components/NoDataAnimation'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import BumpStatutsLRPresentation from './presentation/BumpStatutsLRPresentation'
import type { BumpLineSerie } from './presentation/BumpStatutsLRPresentation'
import type { ChartSelection } from './presentation/types'
import {
  construireBumpStatutsLR, especesParAnneeEtLR, resolveLRCategory, type RaisonBumpVide,
} from '@/lib/charts/construire/bumpStatutsLR'

interface BumpStatutsLRProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/**
 * Valeur d'axe Y de ce graphique quand il n'a AUCUNE donnée — état initial du `useState`
 * ET plancher passé à `resolveScaleMaxNumerique`.
 *
 * ⚠️ UNE seule source, exprès. Les deux étaient auparavant deux littéraux `10` reliés par
 * un commentaire : changer l'état initial faisait diverger le plancher d'axe en silence, et
 * l'écart ne se serait pas manifesté par une erreur mais par un bump gradué faux.
 */
const BUMP_Y_MAX_SANS_DONNEE = 10

// La trajectoire et `resolveLRCategory` vivent dans le constructeur de la Vue tableau (story
// backlog-vue-tableau-7, D7-1) ; réexporté pour ses tests historiques.
export { resolveLRCategory }

type NoDataReason = RaisonBumpVide

/**
 * Conteneur territoire (story 16-6, T5) : dérivation store-couplée (trajectoire LR par
 * année + miroir comparaison) et délégation du rendu à `BumpStatutsLRPresentation`. Geste
 * neutre → `applyFilterEvent` (`selectedRedListCategory`). `activeLR` dérivé des filtres.
 */
export default function BumpStatutsLR({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: BumpStatutsLRProps) {
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const [series, setSeries] = useState<BumpLineSerie[]>([])
  const [localYMax, setLocalYMax] = useState<number>(BUMP_Y_MAX_SANS_DONNEE)
  const [noDataReason, setNoDataReason] = useState<NoDataReason>(null)

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) {
      setSeries([])
      setNoDataReason('noLR')
      return
    }

    // Tous les filtres sauf la catégorie LR (surlignage). Le constructeur est celui de la Vue
    // tableau (story backlog-vue-tableau-7, D7-1).
    const { series: result, raison } = construireBumpStatutsLR(commune.observations, speciesData, filters)
    if (raison !== null) {
      setSeries([])
      setNoDataReason(raison)
      return
    }

    const allValues = result.flatMap(s => s.data.map(d => d.y).filter((v): v is number => v !== null))
    setLocalYMax(allValues.length > 0 ? Math.max(...allValues) : 10)
    setSeries(result)
    setNoDataReason(null)
  }, [communeData, speciesData, codeZone, filters])

  // Échelle partagée entre les deux colonnes de la comparaison. `399083cc` annonçait ce
  // graphique comme couvert ; il ne l'était plus, et deux bumps côte à côte montaient donc
  // avec la même pente à l'œil, l'un jusqu'à 40, l'autre jusqu'à 400 — or personne ne lit
  // les graduations d'un log, c'est le mode d'échelle où le lecteur délègue la lecture au
  // dessin. Partager `max` restaure la seule propriété que le log garantissait en
  // comparaison : un même écart vertical vaut le même rapport des deux côtés.
  //
  // ⚠️ La publication est conditionnée au tracé RÉEL de données. Un passage en état de repli
  // (`noDataReason`, ou séries vides) doit RETIRER la contribution — la laisser en place
  // maintiendrait un max fantôme et écraserait la colonne d'en face.
  //
  // ⚠️ Ne pas lire `grapheRendu` comme « ce composant rend un graphe » : les deux ne
  // coïncident pas. `noDataReason === null && series.length === 0` est l'état INITIAL (le
  // `useEffect` sort tôt tant que `communeData`/`speciesData` sont `null`), et il rend bien
  // la présentation — un bump vide. Le prédicat est plus strict que le rendu, ET C'EST LE
  // SENS DE D3 : on ne contribue pas à une échelle partagée quand on ne dessine aucune
  // donnée. L'assouplir pour « suivre le rendu » republierait le `10` initial du `useState`
  // avant l'arrivée des données, et écraserait la colonne d'en face avec.
  //
  // ⚠️ `type:'log'`, `base:10`, `min:0.8` et `nice:false` sont hors de ce changement : seule
  // la SOURCE de `max` change, la prop et la signature de la présentation ne bougent pas.
  const grapheRendu = noDataReason === null && series.length > 0
  const sharedYMax = useComparisonScale('BumpStatutsLR', grapheRendu ? localYMax : 0)
  // ⚠️ Porte NUMÉRIQUE du helper, et ce n'est pas un détail de typage (B1, AC6 — vérifié
  // AVANT câblage). La présentation reçoit `yMax: number` et calcule `max: yMax * 1.2` sous
  // `min: 0.8` : `'auto' * 1.2` vaut `NaN`, et `scaleLog().domain([0.8, NaN])` projette
  // TOUS les points sur `NaN` — bump vide, aucune erreur, aucun test rouge.
  const yMax = resolveScaleMaxNumerique(sharedYMax, localYMax, BUMP_Y_MAX_SANS_DONNEE)

  // AC5 — comparisonValuesByYear : Map<lr_cat, Map<année, count_espèces>> côté comparé.
  const comparisonValuesByYear = useMemo<Map<string, Map<number, number>>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compComm = communeData.get(comparisonCode)
    if (!compComm) return new Map()
    const map = new Map<string, Map<number, number>>()
    especesParAnneeEtLR(compComm.observations, speciesData, filters).forEach((parCat, year) => {
      parCat.forEach((n, cat) => {
        if (!map.has(cat)) map.set(cat, new Map())
        map.get(cat)!.set(year, n)
      })
    })
    return map
  }, [comparisonCode, communeData, speciesData, filters])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleSelect = (sel: ChartSelection) => {
    if (sel.dim === 'redListCategory') {
      applyFilterEvent({ filterKey: 'selectedRedListCategory', value: sel.value, source: 'BumpStatutsLR' })
    }
  }

  if (noDataReason === 'noLR') {
    return <NoDataAnimation message="Aucun statut liste rouge disponible" portee="territoire" />
  }

  if (noDataReason === 'insufficientYears') {
    return <NoDataAnimation message="Données insuffisantes (moins de 2 années)" />
  }

  return (
    <BumpStatutsLRPresentation
      series={series}
      yMax={yMax}
      onSelect={handleSelect}
      activeLR={filters.selectedRedListCategory}
      comparisonValuesByYear={hasComparison ? comparisonValuesByYear : undefined}
      currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
      comparisonTerritoireLabel={hasComparison ? comparisonTerritoireLabel : undefined}
    />
  )
}
