// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * SURFACE UNIQUE du bandeau de chiffres clés du TERRITOIRE — markup ET badge de filtres
 * (story `backlog-kpi-placement-3-admin-et-territoire`, T4).
 *
 * ⚠️ **Pourquoi ce module existe.** Le bandeau `kpiCards` a désormais DEUX sites de rendu
 * possibles, décidés par `kpi_placement.territoire` : en tête du dashboard, sous les filtres
 * (mode `'flux'`, statu quo de tout le parc) ou ÉPINGLÉ entre la rangée de titre et
 * `<FilterBar>` (mode `'entete'`). Les deux sites sont MUTUELLEMENT EXCLUSIFS — le prédicat
 * `territoireKpiEpingle` tranche — mais ils doivent afficher **exactement les mêmes chiffres,
 * dans exactement le même markup**, badge de filtres compris. D'où un seul composant, appelé
 * depuis deux endroits, plutôt qu'un JSX recopié. Même figure que `FicheKpiSurface` côté fiche.
 *
 * ⛔ **Le badge est DÉPLACÉ, jamais réécrit** (AC12). Deux points en particulier ne doivent pas
 * se perdre dans la remontée :
 *   - l'intersection `affectedByFilters` ∩ filtres actifs est lue dans `STATS_REGISTRY`, jamais
 *     recopiée en dur ;
 *   - `onClearAll` est **VOLONTAIREMENT ABSENT** : ce call-site ne passe pas `disabled`, donc il
 *     rend son popover même en vue verrouillée (`?lock=1`), et `clearFilters` — contrairement à
 *     `removeFilter` — n'honore PAS la garde `isViewLocked`. Lui donner la pilule offrirait en
 *     un clic ce que la garde interdit de faire en sept. Ne PAS « en profiter » pour lui ajouter
 *     `disabled` : ça changerait le comportement existant du badge, hors périmètre.
 *
 * ⚠️ **Aucune dépendance de CONTEXTE, et c'est ce qui rend la remontée sûre.** Le bandeau vivait
 * sous `ChartRenderStoreBridge` et `ChartActionsHostProvider` dans `ZoneDashboards` ; il n'en
 * lisait ni l'un ni l'autre. Tout ce dont il a besoin vient du store GLOBAL (`useAppStore`), et
 * `FilterCountBadgeView` est un cœur présentationnel props-in/events-out sans store. C'est la
 * dépendance qu'il fallait inventorier AVANT de déplacer, pas après : le symptôme d'un oubli
 * n'aurait pas été une erreur de compilation, mais un badge muet ou un bandeau qui ne réagit
 * plus aux filtres.
 *
 * ⚠️ Ce composant ne décide PAS s'il doit s'afficher : `visibleStats.kpiCards` est gaté par ses
 * DEUX appelants (AC13), dans les deux modes. Un visiteur qui masque la stat depuis le chipset
 * ne voit aucun bandeau, où qu'il soit placé.
 */

import { useMemo } from 'react'
import dynamic from 'next/dynamic'
import { useAppStore } from '../store/useAppStore'
import { STATS_REGISTRY } from '../lib/statsRegistry'
import { getFilterDisplayValue } from '../utils/filterHelpers'
import { filterLabel } from '../lib/filters/filterLabels'
import { FilterCountBadgeView } from './FilterCountBadge'
import ProvenanceLigne from './ProvenanceLigne'
import { StatCalqueHote } from './visu/StatCalqueHote'

const KpiCards = dynamic(() => import('./dashboards/KpiCards'), { ssr: false })

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

/**
 * @param cadreStat Le bandeau est-il une stat du FLUX (backlog-smartphone-12, F2) ? Vrai ⇒ son
 * cadre tombe sous 640 px (`data-cadre-stat`, règle de `globals.css`). Seul `ZoneDashboards` le
 * passe ; le site épinglé de `TerritoirePageClient` ne le passe pas et garde son cadre (D6).
 * @param dansLeBandeauLateral Le bandeau est monté dans le bandeau latéral (story `backlog-bandeau-8`,
 * D8-1) : transmis à `KpiCards`, qui rend en plus la forme compacte. Seul le `sousLaTete` de la page
 * territoire le passe ; le site `classique` et le flux ne le passent jamais.
 */
export default function TerritoireKpiBandeau({
  codeZone,
  cadreStat = false,
  dansLeBandeauLateral = false,
}: {
  codeZone: string
  cadreStat?: boolean
  dansLeBandeauLateral?: boolean
}) {
  const filters = useAppStore((s) => s.filters)
  const removeFilter = useAppStore((s) => s.removeFilter)

  const kpiActiveFilterDetails = useMemo(() => {
    const kpiStat = STATS_REGISTRY.find((s) => s.key === 'kpiCards')
    if (!kpiStat?.affectedByFilters) return []
    return kpiStat.affectedByFilters
      .filter((filterKey) => {
        const val = filters[filterKey as keyof typeof filters]
        if (val === null || val === undefined) return false
        if (Array.isArray(val) && val.length === 0) return false
        return true
      })
      .map((filterKey) => {
        const label = filterLabel(filterKey)
        const val = filters[filterKey as keyof typeof filters]
        const monthNames = filterKey === 'selectedMois' ? MONTH_NAMES : undefined
        const display = getFilterDisplayValue(val as string | number | string[] | number[] | null, monthNames, filterKey)
        return { filterKey, label, display }
      })
  }, [filters])

  return (
    // `data-testid` = seam de comptage de l'AC9 : le bandeau doit être rendu UNE fois et une
    // seule, quel que soit le mode. Sans point d'ancrage stable, « une fois et une seule » ne
    // serait pas vérifiable — et c'est précisément la panne à éviter (deux bandeaux, ou zéro).
    // Story backlog-smartphone-8 (AC7) : le bandeau est HÔTE du calque de son entonnoir : au
    // doigt, les filtres s'ouvrent DANS le bandeau (plancher 240 px à l'ouverture, P7-3).
    <StatCalqueHote data-testid="territoire-kpi-bandeau">
      {/* Badge filtres actifs du bandeau KPI. Parité STRICTE avec les ~34 autres badges de
          stats : on DÉLÈGUE au cœur présentationnel partagé `FilterCountBadgeView` (hover +
          `focus-within`). Il rend `null` quand `details` est vide, ce qui couvre l'état
          « aucun filtre » (grille calme). */}
      {kpiActiveFilterDetails.length > 0 && (
        <div className="absolute top-3 right-3 z-10" data-testid="kpi-filter-badge">
          {/* ⚠️ `onClearAll` VOLONTAIREMENT ABSENT — cf. l'en-tête de fichier. */}
          <FilterCountBadgeView
            details={kpiActiveFilterDetails}
            onRemove={(filterKey) => removeFilter(filterKey as keyof typeof filters)}
          />
        </div>
      )}
      {/* D8-6 : la forme compacte laisse au badge une bande en tête de carte, seulement quand il
          est rendu. Sans `dansLeBandeauLateral`, aucune prop de plus : DOM d'avant la story. */}
      {dansLeBandeauLateral ? (
        <KpiCards codeZone={codeZone} cadreStat={cadreStat} dansLeBandeauLateral coinOccupe={kpiActiveFilterDetails.length > 0} />
      ) : (
        <KpiCards codeZone={codeZone} cadreStat={cadreStat} />
      )}
      {/* Provenance des chiffres (story A5a, S4). ⚠️ Ici, et NON dans `KpiCards` : celui-ci est
          aussi monté par `ComparisonStatsGrid`, où une ligne par `KpiCards` en donnerait deux sur
          la page de comparaison. Ce bandeau n'a qu'une instance rendue par page (ses deux sites
          sont mutuellement exclusifs), la ligne aussi. Quand le bandeau n'est PAS rendu
          (`visibleStats.kpiCards === false`), c'est l'en-tête de `TerritoirePageClient` qui la
          porte, sur la même condition nommée une fois. */}
      {/* Story backlog-sensibilite-11 (D11-2) : ni compteur ni mention de la diffusion ici, ils
          vivent dans l'encart « Diffusion des observations » (`EncartDiffusionTerritoire`). */}
      <ProvenanceLigne className="mt-2 px-1" />
    </StatCalqueHote>
  )
}
