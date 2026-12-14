// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useMemo, useRef } from 'react'
import { ResponsiveParallelCoordinates } from '@nivo/parallel-coordinates'
import type { Variable } from '@nivo/parallel-coordinates'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useChartRamp } from '../../hooks/useChartRamp'
import { useStableColors } from '../../hooks/useStableColors'
import { isValueInFilter } from '../../utils/filterHelpers'
import { generateCategoricalColors } from '../../utils/colors'
import { infobulleTaxon, nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import type { FilterState } from '../../types'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { MULTI_FILTERS } from '@/store/reducers/filterReducer'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { HaloTrace } from './presentation/haloEtiquette'
import { construireProfilFamilles, type FamilleRawMetrics } from '@/lib/charts/construire/profilFamilles'

const GRAY_COLOR = '#d1d5db'
const TEST_ID_PREFIX = 'pcf'

interface ParallelCoordinatesFamillesProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

/** Ligne Nivo : les axes normalisés, plus `_raw` (valeurs brutes, infobulle et Vue tableau). */
type ParallelDatum = Record<string, unknown>

const PARALLEL_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 60, bottom: 20, left: 60 },
  'export-capture':    { top: 50, right: 60, bottom: 20, left: 60 },
  'export-fullscreen': { top: 30, right: 60, bottom: 20, left: 60 },
}

export default function ParallelCoordinatesFamilles({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel }: ParallelCoordinatesFamillesProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const isHighlighting = filters.selectedFamille !== null
  const [chartData, setChartData] = useState<ParallelDatum[] | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  // Ref stable pour éviter de recréer les listeners à chaque render
  const applyFilterRef = useRef(applyFilterEvent)
  applyFilterRef.current = applyFilterEvent

  // Story backlog-smartphone-11 : au doigt, le premier toucher d'une ligne ouvre une étiquette au lieu
  // de filtrer ; son bouton rejoue le MÊME `applyFilterEvent`. L'écouteur natif ci-dessous lit le
  // geste et la lecture par des refs, comme il lit `applyFilterRef` : il n'est posé qu'une fois.
  const etiquette = useEtiquetteTactile(filters.selectedFamille)
  const { auDoigt, valeurEtiquetee } = etiquette
  const surGesteRef = useRef(etiquette.surGeste)
  surGesteRef.current = etiquette.surGeste
  const familleCouranteRef = useRef(filters.selectedFamille)
  familleCouranteRef.current = filters.selectedFamille
  const chartDataRef = useRef(chartData)
  chartDataRef.current = chartData

  // Map famille → nb_obs total du territoire comparé pour le miroir tooltip (lookup O(1)).
  // Note : le tooltip ParallelCoordinates affiche 5 métriques (nb_esp, nb_obs, nb_statuts_reg,
  // nb_mois_actifs, nb_annees) ; en mode comparaison on n'affiche que la métrique principale
  // nb_obs en miroir pour respecter le pattern canonique ChartTooltipContent (1 valeur ⇄ 1 valeur).
  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    const filtersWithoutFamille: FilterState = { ...filters, selectedFamille: null }
    const map = new Map<string, number>()
    filterObservations(compCommune.observations, speciesData, filtersWithoutFamille).forEach(obs => {
      const sp = speciesData.get(obs['Cd Ref'])
      if (!sp) return
      const famille = sp.famille || 'Inconnu'
      map.set(famille, (map.get(famille) ?? 0) + obs['Nb Obs'])
    })
    return map
  }, [comparisonCode, communeData, speciesData, filters])

  useEffect(() => {
    if (!communeData || !speciesData || !codeZone) return
    const commune = communeData.get(codeZone)
    if (!commune) {
      setChartData(null)
      return
    }

    // Tous les filtres sauf la famille (surlignage) ; une ligne par famille, sans seuil. Le
    // constructeur est celui de la Vue tableau (story backlog-vue-tableau-7, D7-1).
    const { data } = construireProfilFamilles(commune.observations, speciesData, filters)
    setChartData(data.length === 0 ? null : data)
  }, [communeData, speciesData, codeZone, filters])

  // Event delegation natif : click + hover via data-test-id des paths SVG Nivo
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const PREFIX = `${TEST_ID_PREFIX}.line_`

    const getLineId = (target: EventTarget | null): string | null => {
      if (!(target instanceof Element)) return null
      const path = target.closest(`path[data-test-id^="${PREFIX}"]`)
      if (!path) return null
      const testId = path.getAttribute('data-test-id')
      return testId ? testId.slice(PREFIX.length) : null
    }

    const getAllPaths = () =>
      container.querySelectorAll<SVGPathElement>(`path[data-test-id^="${PREFIX}"]`)

    const handleMouseMove = (e: MouseEvent) => {
      const lineId = getLineId(e.target)
      const paths = getAllPaths()
      // Le prédicat du clic (`handleClick` : une ligne de famille), par le module commun
      // (backlog-cliquables-4, D4-6) : le curseur s'écrit sur la racine de la présentation.
      surEntreeDatum({ target: e.target }, lineId !== null)
      if (lineId) {
        paths.forEach(p => {
          const active = p.getAttribute('data-test-id') === `${PREFIX}${lineId}`
          p.style.opacity = active ? '1' : '0.05'
        })
      } else {
        paths.forEach(p => { p.style.opacity = '' })
      }
    }

    const handleMouseLeave = () => {
      surSortieDatum({ target: container })
      getAllPaths().forEach(p => { p.style.opacity = '' })
    }

    const handleClick = (e: MouseEvent) => {
      const lineId = getLineId(e.target)
      if (!lineId) return
      // D3 : le bouton rejoue CET appel, à l'identique (`applyFilterEvent`, `docs/store-reference.md`).
      const geste = () => applyFilterRef.current({
        filterKey: 'selectedFamille',
        value: lineId,
        source: 'ParallelCoordinatesFamilles',
      })
      const raw = chartDataRef.current?.find((d) => d.id === lineId)?._raw as FamilleRawMetrics | undefined
      // Série `backlog-noms-fr` (story 4, D-N1) : l'étiquette nomme la famille en français, latin en
      // surtitre ; le filtre posé reste le `lb_nom` latin (`lineId`, D-N2).
      const nom = nomAffichableTaxon({ rang: 'famille', latin: lineId })
      surGesteRef.current({
        valeur: lineId,
        contenu: {
          ...infobulleTaxon(nom),
          color: (e.target as Element).getAttribute('stroke') ?? GRAY_COLOR,
          value: raw?.nb_obs ?? 0,
          unit: 'observations',
          context: raw
            ? { key: 'Détails', value: `${raw.nb_esp} esp · ${raw.nb_statuts_reg} statuts · ${raw.nb_mois_actifs} mois · ${raw.nb_annees} ans` }
            : undefined,
        },
        action: actionDeGeste({
          valeur: lineId,
          libelle: nom.principal,
          courant: familleCouranteRef.current,
          multiple: MULTI_FILTERS.includes('selectedFamille'),
          rejouer: geste,
        }),
        direct: geste,
      })
    }

    container.addEventListener('mousemove', handleMouseMove)
    container.addEventListener('mouseleave', handleMouseLeave)
    container.addEventListener('click', handleClick)

    return () => {
      container.removeEventListener('mousemove', handleMouseMove)
      container.removeEventListener('mouseleave', handleMouseLeave)
      container.removeEventListener('click', handleClick)
    }
  }, [])

  // Halo de la famille étiquetée : sa ligne, épaissie, au tableau de bord seulement.
  const HaloLayer = useMemo(() => {
    const famille = mode === 'dashboard' ? valeurEtiquetee : null
    return function HaloEtiquette({ computedData, lineGenerator }: { computedData: { id: string; points: [number, number][] }[]; lineGenerator: (p: [number, number][]) => string | null }) {
      const cible = famille === null ? undefined : computedData.find((d) => d.id === String(famille))
      const d = cible ? lineGenerator(cible.points) : null
      return d ? <HaloTrace d={d} /> : null
    }
  }, [mode, valeurEtiquetee])

  const familyNames = useMemo(
    () => chartData?.map(d => d.id as string) ?? [],
    [chartData]
  )
  const stableColorArray = useStableColors(familyNames, 'famille_categorical', chartRamp, generateCategoricalColors)

  // Highlight-filter : grisé conditionnel selon selectedFamille actif
  const colorArray = useMemo(() => {
    if (!isHighlighting) return stableColorArray
    return familyNames.map((name, idx) => {
      if (!isValueInFilter(filters.selectedFamille, name)) return GRAY_COLOR
      return stableColorArray[idx] || GRAY_COLOR
    })
  }, [isHighlighting, filters.selectedFamille, familyNames, stableColorArray])

  const MARGIN = resolveMargin(PARALLEL_MARGINS, mode)
  const AXIS_LABELS = ['Nb espèces', 'Nb obs', 'Nb statuts', 'Mois actifs', 'Nb années']
  const hasData = chartData !== null && chartData.length > 0

  const variables: Variable<ParallelDatum>[] = [
    { id: 'nb_esp',     value: 'nb_esp',     type: 'linear', min: 0, max: 1, ticksPosition: 'before', label: '' },
    { id: 'nb_obs',     value: 'nb_obs',     type: 'linear', min: 0, max: 1, ticksPosition: 'before', label: '' },
    { id: 'nb_statuts', value: 'nb_statuts', type: 'linear', min: 0, max: 1, ticksPosition: 'before', label: '' },
    { id: 'nb_mois',    value: 'nb_mois',    type: 'linear', min: 0, max: 1, ticksPosition: 'before', label: '' },
    { id: 'nb_annees',  value: 'nb_annees',  type: 'linear', min: 0, max: 1, ticksPosition: 'before', label: '' },
  ]

  // Le container est toujours monté pour que useEffect([]) puisse attacher les listeners dès le premier render
  return (
    <div className="h-full flex flex-col" {...etiquette.racineProps}>
      <div ref={containerRef} className="flex-1 min-h-0 relative">
        {!hasData ? (
          <NoDataAnimation message="Aucune donnée disponible" />
        ) : (
          <ResponsiveParallelCoordinates
            data={chartData}
            variables={variables}
            lineWidth={2}
            lineOpacity={0.3}
            testIdPrefix={TEST_ID_PREFIX}
            // `layers` est lu par `@nivo/parallel-coordinates` 0.99 (défaut `['lines','axes','legends']`,
            // couche fonction appelée avec `computedData` et `lineGenerator`) mais absent de son typage.
            {...({ layers: ['lines', HaloLayer, 'axes', 'legends'] } as object)}
            colors={colorArray}
            margin={MARGIN}
            theme={{
              axis: {
                // plancher-typo-exempt: thème Nivo — taille INTERNE au graphique SVG, hors du
                // plancher de chrome DOM (28-1.6, D1). Le défaut Nivo implicite est déjà 11 px
                // sur ~20 graphiques du dépôt (F3) ; l'aligner est le sujet de `28-1.6-B`, qui
                // demande un thème PARTAGÉ — le corriger ici seul créerait une 3e disparité.
                ticks: { line: { stroke: '#2d5016' }, text: { fill: '#2d5016', fontSize: 11 } }, // plancher-typo-exempt: tick d'axe SVG
                // `fontSize: 0` + `fill: transparent` = légende MASQUÉE, pas un texte rendu
                // petit. Un plancher n'a aucune prise sur une absence.
                legend: { text: { fill: 'transparent', fontSize: 0 } }, // plancher-typo-exempt: legende masquee
              },
            }}
            tooltip={({ datum }: { datum: Record<string, unknown> }) => {
              // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
              if (auDoigt()) return null
              const d = datum as { id: string; data: ParallelDatum; color: string }
              const raw = d.data._raw as FamilleRawMetrics
              const familleLabel = raw?.famille ?? d.id
              const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel
              const comparisonValue = hasComparison
                ? (comparisonValueMap.get(familleLabel) ?? null)
                : undefined
              const summary = `${raw?.nb_esp ?? '—'} esp · ${raw?.nb_statuts_reg ?? '—'} statuts · ${raw?.nb_mois_actifs ?? '—'} mois · ${raw?.nb_annees ?? '—'} ans`
              return (
                <ChartTooltipContent
                  {...infobulleTaxon(nomAffichableTaxon({ rang: 'famille', latin: familleLabel }))}
                  color={d.color}
                  value={raw?.nb_obs ?? 0}
                  unit="observations"
                  context={{ key: 'Détails', value: summary }}
                  actions={['Cliquez pour filtrer par famille']}
                  currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
                  comparison={hasComparison ? {
                    value: comparisonValue as number | null,
                    territoireLabel: comparisonTerritoireLabel!,
                  } : undefined}
                />
              )
            }}
          />
        )}
      </div>
      {/* Labels des axes positionnés manuellement sous le graphique */}
      {hasData && (
        <div
          className="flex justify-between text-xs font-semibold text-black shrink-0 pb-1"
          style={{ paddingLeft: MARGIN.left, paddingRight: MARGIN.right }}
        >
          {AXIS_LABELS.map((label) => (
            <span key={label} className="text-center">{label}</span>
          ))}
        </div>
      )}
    </div>
  )
}
