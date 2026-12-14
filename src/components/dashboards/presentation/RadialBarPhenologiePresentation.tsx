// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) de la phénologie « cadran » (story 16-5, T1).
 * Découplée du store : séries finales (`data`), drapeau `isStacked`, surlignage mois
 * (`activeSelection`), événement de clic (`onSelect`) et comparaison (tooltip-only via
 * `comparisonValues` + labels) arrivent en props.
 *
 * RENDU — deux moteurs selon le mode :
 *   • MODE SIMPLE (toujours le cas fiche, défaut territoire) → VRAI CADRAN à positions
 *     d'horloge FIXES : 12 mois à 30° fixes (Jan en haut, sens horaire), longueur de barre
 *     = nb d'obs (rose phénologique, SVG custom `FixedCadranRose`). Labels jamais
 *     superposés + lecture immédiate de la saisonnalité. Remplace l'ancien rendu
 *     `@nivo/radial-bar`, dont l'axe ANGULAIRE = la valeur cumulée (camembert) plaçait les
 *     secteurs n'importe où → labels fixes trompeurs (cf. espèces très saisonnières).
 *   • MODE EMPILÉ (territoire only) → conservé sur `@nivo/radial-bar` : chaque groupe est un
 *     anneau au layout angulaire indépendant, non transposable en cadran fixe simple.
 *
 * Conserve les hooks visuels autorisés (`useChartRamp`/`useStableColors`/
 * `useChartRenderMode`). N'importe AUCUN store / `filterObservations` / `applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un mois (secteur du cadran, ou arc
 * de la rose empilée) ouvre une étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton
 * rejoue le MÊME `onSelect`. Souris et clavier : inchangés. Un halo entoure le secteur du mois
 * étiqueté (cadran), ou chaque arc de ce mois (rose empilée : un arc par anneau de groupe).
 */

import React, { useCallback, useMemo, useRef, useState } from 'react'
import { LegendeNonLocalise, MotifHachures, useIdHachures } from '../hachuresNonLocalise'
import { ResponsiveRadialBar } from '@nivo/radial-bar'
import type { ComputedBar, RadialBarCustomLayerProps } from '@nivo/radial-bar'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { generateCategoricalColors, getContrastTextColor } from '@/utils/colors'
import { isValueInFilter } from '@/utils/filterHelpers'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { resolveMargin } from '@/lib/chartMargins'
import { legendeSeries } from '@/lib/charts/legendeSeries'
import { MOIS_COURTS } from '@/lib/moisLibelles'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloTrace } from './haloEtiquette'
import type { ChartActiveSelection, ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

export interface RadialBarPhenoSerie {
  id: string
  data: Array<{ x: string; y: number }>
}

// Labels courts des 12 mois (axes du graphique) — index 0 = Janvier. Source unique : le mapping
// libellé → mois ci-dessous exige les MÊMES caractères que le conteneur et l'adaptateur fiche.
const MONTH_LABELS = MOIS_COURTS

// Noms complets en français (tooltip)
const MONTH_NAMES_FULL = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
]

// Mapping label → numéro (1-12) pour le geste mois
const MONTH_LABEL_TO_NUM: Record<string, number> = Object.fromEntries(
  MONTH_LABELS.map((m, i) => [m, i + 1])
)

export const RADIAL_BAR_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 20, right: 40, bottom: 30, left: 45 },
  'export-capture':    { top: 20, right: 40, bottom: 30, left: 45 },
  'export-fullscreen': { top: 30, right: 45, bottom: 35, left: 50 },
}

/* ------------------------------------------------------------------ */
/* Cadran fixe (mode simple) — rose phénologique SVG à positions fixes */
/* ------------------------------------------------------------------ */

// Géométrie en repère viewBox carré (responsive via preserveAspectRatio).
const CADRAN_VB = 320
const CADRAN_C = 160               // centre
const CADRAN_OUTER_R = 126         // rayon max d'une barre (= rim de l'horloge)
const CADRAN_INNER_R = 26          // trou central (donut)
const CADRAN_LABEL_R = 138         // rayon des labels de mois (hors du rim) — poussé vers le bord (viewBox mieux rempli)
const CADRAN_WEDGE_HALF_DEG = 11   // demi-largeur angulaire d'un secteur (22° + 8° de gap)
const VALUE_LABEL_MIN_FRAC = 0.28  // n'inscrire le chiffre que sur les barres assez longues

/** Point (x,y) sur un cercle — convention angulaire `-90° = haut`, sens horaire. */
function polar(r: number, angleDeg: number): [number, number] {
  const a = (angleDeg * Math.PI) / 180
  return [CADRAN_C + r * Math.cos(a), CADRAN_C + r * Math.sin(a)]
}

/** Path SVG d'un secteur annulaire [rIn,rOut] entre les angles a0→a1 (degrés). */
function annularSector(rIn: number, rOut: number, a0: number, a1: number): string {
  const [x0, y0] = polar(rOut, a0)
  const [x1, y1] = polar(rOut, a1)
  const [x2, y2] = polar(rIn, a1)
  const [x3, y3] = polar(rIn, a0)
  const large = a1 - a0 > 180 ? 1 : 0
  return `M${x0},${y0} A${rOut},${rOut} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${rIn},${rIn} 0 ${large} 0 ${x3},${y3} Z`
}

interface FixedCadranRoseProps {
  monthValues: number[]                 // 12 valeurs agrégées (index 0 = Janvier)
  monthColors: string[]                 // 12 couleurs catégorielles
  serieLabel: string                    // libellé de série (en-tête tooltip)
  isHighlightingMois: boolean
  selectedMois: number | number[] | null
  onSelect?: (sel: ChartSelection) => void
  hasComparison: boolean
  comparisonValues?: Map<number, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  /** L'étiquette tactile de la présentation (racine posée par le parent). */
  etiquette: ReturnType<typeof useEtiquetteTactile>
  /** Mois étiqueté à entourer d'un halo (tableau de bord seulement), `null` sinon. */
  haloMois: number | null
  /** Story backlog-sensibilite-7 (AC5) : mois hachurés, et l'identifiant du motif. */
  moisNonLocalises: ReadonlySet<number>
  idHachures: string
}

function FixedCadranRose({
  monthValues,
  monthColors,
  serieLabel,
  isHighlightingMois,
  selectedMois,
  onSelect,
  hasComparison,
  comparisonValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  etiquette,
  haloMois,
  moisNonLocalises,
  idHachures,
}: FixedCadranRoseProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ month: number; x: number; y: number } | null>(null)

  // Échelle partagée en mode comparaison (story 28-4.2, D1). Le hook vit ICI, dans le
  // sous-composant du mode simple, et pas dans la présentation : `FixedCadranRose` n'est
  // monté que quand il y a quelque chose à peindre (`total > 0`), donc une colonne vide ne
  // contribue rien au registre.
  //
  // ⚠️ Le max PUBLIÉ est sans plancher, et c'est tout l'écart avec le `Math.max(1, …)`
  // d'origine : publier `1` ferait qu'une colonne sans aucune observation contribuerait une
  // valeur `> 0` que `registerMax` accepte et conserve — un max fantôme, inoffensif tant
  // que l'autre colonne est plus grande, faux le jour où les deux sont vides. Le plancher
  // n'a jamais été une valeur d'échelle : il est ce qui empêche la division par zéro
  // ligne `frac = value / maxValue`. Il revient donc à la RÉSOLUTION, où il appartient
  // (`plancher` est le paramètre que `resolveScaleMaxNumerique` réserve à l'appelant).
  //
  // ⚠️ Hors provider, `sharedMax` vaut `undefined` et la valeur résolue est égale, terme à
  // terme, à `Math.max(1, ...monthValues)` : le rendu des fiches ne bouge pas (AC-NEG-1).
  // `monthValues` est toujours un tableau de douze entiers, le spread ne peut pas rendre
  // `-Infinity`.
  //
  // ⚠️ L'égalité ci-dessus tient parce que les valeurs sont des ENTIERS (des comptages
  // d'observations sommés par mois), pas « pour tout réel » — et la nuance vaut d'être
  // écrite ici, car c'est cette phrase que relira le prochain adaptateur. `resolveScaleMax`
  // ne rend le plancher que si `localMax <= 0` ; l'expression d'origine, elle, plafonnait
  // par le bas TOUTE valeur sous 1. Un jour où un adaptateur alimenterait ce cadran avec
  // des moyennes, un max de `0,5` rendrait `frac = 1` (barre au rim) là où l'ancienne
  // formule rendait `0,5`. Aucun producteur ne le fait aujourd'hui
  // (`RadialBarPhenologie.tsx` et `fichePhenoToRadialProps` somment des `nb_obs`) :
  // c'est une condition à vérifier avant d'en brancher un troisième, pas un défaut ouvert.
  const localMax = Math.max(...monthValues)
  const sharedMax = useComparisonScale('RadialBarPhenologie', localMax)
  const maxValue = resolveScaleMaxNumerique(sharedMax, localMax, 1)

  const trackMove = useCallback((month: number) => (e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    setHover({ month, x: e.clientX - rect.left, y: e.clientY - rect.top })
  }, [])
  const trackLeave = useCallback(() => setHover(null), [])

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (month: number): Omit<ChartTooltipContentProps, 'actions'> => ({
    color: monthColors[month - 1] ?? '#2d5016',
    label: serieLabel,
    value: monthValues[month - 1],
    unit: 'observation(s)',
    context: { key: 'Mois', value: MONTH_NAMES_FULL[month - 1] },
    currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
    comparison: hasComparison ? {
      value: comparisonValues?.get(month) ?? null,
      territoireLabel: comparisonTerritoireLabel!,
    } : undefined,
  })
  const trackSelect = (month: number) => () => {
    if (!onSelect) return
    etiquette.surSelection({
      sel: { dim: 'mois', value: month },
      libelle: MONTH_NAMES_FULL[month - 1],
      contenu: contenuDe(month),
      onSelect,
    })
  }

  return (
    <div ref={containerRef} className="relative h-full w-full">
      <svg
        viewBox={`0 0 ${CADRAN_VB} ${CADRAN_VB}`}
        className="absolute inset-0"
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Cadran phénologique : répartition des observations par mois"
      >
        {moisNonLocalises.size > 0 && (
          <defs>
            <MotifHachures id={idHachures} />
          </defs>
        )}
        {/* rim de l'horloge */}
        <circle cx={CADRAN_C} cy={CADRAN_C} r={CADRAN_OUTER_R} fill="none" stroke="#e5e7eb" strokeWidth={1} />

        {MONTH_LABELS.map((label, i) => {
          const value = monthValues[i]
          const monthNum = i + 1
          const centerDeg = -90 + i * 30
          const a0 = centerDeg - CADRAN_WEDGE_HALF_DEG
          const a1 = centerDeg + CADRAN_WEDGE_HALF_DEG
          const frac = value / maxValue
          const rOut = CADRAN_INNER_R + frac * (CADRAN_OUTER_R - CADRAN_INNER_R)
          const grayed = isHighlightingMois && !isValueInFilter(selectedMois, monthNum)
          const color = grayed ? GRAY_COLOR : (monthColors[i] ?? '#2d5016')
          const [lx, ly] = polar(CADRAN_LABEL_R, centerDeg)

          return (
            <g key={label}>
              {/* track plein = zone interactive (le mois entier reste survolable/cliquable) */}
              <path
                d={annularSector(CADRAN_INNER_R, CADRAN_OUTER_R, a0, a1)}
                fill="rgba(0,0,0,0.045)"
                data-month={monthNum}
                data-role="track"
                style={{ cursor: onSelect ? 'pointer' : 'default' }}
                onMouseEnter={trackMove(monthNum)}
                onMouseMove={trackMove(monthNum)}
                onMouseLeave={trackLeave}
                onClick={onSelect ? trackSelect(monthNum) : undefined}
              >
                <title>{`${MONTH_NAMES_FULL[i]} : ${value} observation(s)`}</title>
              </path>

              {/* barre = nb d'obs (longueur radiale ∝ valeur) */}
              {value > 0 && (
                <path
                  d={annularSector(CADRAN_INNER_R, rOut, a0, a1)}
                  fill={color}
                  stroke="#ffffff"
                  strokeWidth={0.5}
                  data-month={monthNum}
                  data-role="bar"
                  data-frac={frac.toFixed(3)}
                  style={{ pointerEvents: 'none' }}
                />
              )}

              {/* Story backlog-sensibilite-7 (AC5) : barre hachurée si toutes les observations du
                  mois sont non localisées précisément (jamais en plein, critère négatif 9). */}
              {value > 0 && moisNonLocalises.has(monthNum) && (
                <path
                  d={annularSector(CADRAN_INNER_R, rOut, a0, a1)}
                  fill={`url(#${idHachures})`}
                  data-role="hachures"
                  style={{ pointerEvents: 'none' }}
                />
              )}

              {/* chiffre (barres assez longues uniquement) */}
              {value > 0 && frac >= VALUE_LABEL_MIN_FRAC && (() => {
                const [vx, vy] = polar(rOut - 11, centerDeg)
                return (
                  <text
                    x={vx}
                    y={vy}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={9}
                    fontWeight={600}
                    fill={getContrastTextColor(color)}
                    data-role="value-label"
                    style={{ pointerEvents: 'none' }}
                  >
                    {value}
                  </text>
                )
              })()}

              {/* label de mois — position d'horloge FIXE (jamais de collision) */}
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={10}
                fontWeight={500}
                fill="#6b7280"
                data-role="month-label"
                style={{ pointerEvents: 'none' }}
              >
                {label}
              </text>
            </g>
          )
        })}

        {/* Halo du mois étiqueté : le contour de son secteur entier (la zone touchable). */}
        {haloMois !== null && (() => {
          const centerDeg = -90 + (haloMois - 1) * 30
          return (
            <HaloTrace
              d={annularSector(CADRAN_INNER_R, CADRAN_OUTER_R, centerDeg - CADRAN_WEDGE_HALF_DEG, centerDeg + CADRAN_WEDGE_HALF_DEG)}
            />
          )
        })()}
      </svg>

      {/* Au doigt, pas d'infobulle de survol (les événements souris de compatibilité d'iOS la
          rouvriraient) : le bandeau la remplace (AN1). */}
      {hover && !etiquette.auDoigt(!!onSelect) && (
        <div
          className="absolute z-50 pointer-events-none"
          style={{ left: hover.x, top: hover.y, transform: 'translate(-50%, calc(-100% - 10px))' }}
        >
          <ChartTooltipContent
            {...contenuDe(hover.month)}
            actions={onSelect ? ['Cliquez pour filtrer par mois'] : []}
          />
        </div>
      )}
    </div>
  )
}

/** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) d'un arc de la rose empilée. */
function contenuBarre(bar: ComputedBar): Omit<ChartTooltipContentProps, 'actions'> {
  const monthNum = MONTH_LABEL_TO_NUM[bar.category]
  const monthLabel = monthNum ? MONTH_NAMES_FULL[monthNum - 1] : bar.category
  return {
    color: bar.color,
    label: bar.groupId,
    value: bar.value,
    unit: 'observation(s)',
    context: { key: 'Mois', value: monthLabel },
  }
}

/**
 * Couche `@nivo/radial-bar` : le contour de chaque arc du mois étiqueté. Chaque anneau (groupe) a
 * son propre placement angulaire, les arcs d'un mois ne sont donc pas contigus : un halo par arc.
 * Les arcs de Nivo sont dessinés dans un repère centré, d'où la translation.
 */
function coucheHaloMois(mois: number) {
  return function HaloEtiquette({ bars, arcGenerator, center }: RadialBarCustomLayerProps) {
    const cibles = bars.filter((b) => MONTH_LABEL_TO_NUM[b.category] === mois)
    if (cibles.length === 0) return null
    return (
      <>
        {cibles.map((b) => (
          <HaloTrace key={b.id} d={arcGenerator(b.arc) ?? ''} transform={`translate(${center[0]},${center[1]})`} />
        ))}
      </>
    )
  }
}

/** Story backlog-sensibilite-7 (AC5) : hachures des barres empilées des mois non localisés. */
function coucheHachuresMois(mois: ReadonlySet<number>, idMotif: string) {
  return function HachuresMois({ bars, arcGenerator, center }: RadialBarCustomLayerProps) {
    const cibles = bars.filter((b) => mois.has(MONTH_LABEL_TO_NUM[b.category]))
    if (cibles.length === 0) return null
    return (
      <g pointerEvents="none" data-hachures-mois="">
        <defs>
          <MotifHachures id={idMotif} />
        </defs>
        {cibles.map((b) => (
          <path key={b.id} d={arcGenerator(b.arc) ?? ''} transform={`translate(${center[0]},${center[1]})`} fill={`url(#${idMotif})`} />
        ))}
      </g>
    )
  }
}

export interface RadialBarPhenologiePresentationProps {
  /** Séries finales (simple : 1 série ; stacked : 1 série par groupe). */
  data: RadialBarPhenoSerie[]
  /** Mode empilé (état dérivé par le conteneur). */
  isStacked?: boolean
  /** Geste émis au clic (`mois`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : mois sélectionné(s) (1..12). */
  activeSelection?: ChartActiveSelection
  /** Valeurs du territoire comparé par mois (1..12), pour le tooltip. */
  comparisonValues?: Map<number, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  /**
   * Story backlog-sensibilite-7 (AC5) : mois (1..12) dont toutes les observations, sous les
   * filtres actifs, sont non localisées précisément. Absent : aucune hachure (fiches).
   */
  moisNonLocalises?: ReadonlySet<number>
}

const AUCUN_MOIS: ReadonlySet<number> = new Set()

export default function RadialBarPhenologiePresentation({
  data,
  isStacked = false,
  onSelect,
  activeSelection,
  comparisonValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  moisNonLocalises = AUCUN_MOIS,
}: RadialBarPhenologiePresentationProps) {
  const { mode } = useChartRenderMode()
  const idHachures = useIdHachures()
  const chartRamp = useChartRamp()

  const selectedMois = (activeSelection?.value ?? null) as number | number[] | null
  const isHighlightingMois = selectedMois !== null
  const etiquette = useEtiquetteTactile(selectedMois)
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const haloMois = mode === 'dashboard' && typeof etiquette.valeurEtiquetee === 'number'
    ? etiquette.valeurEtiquetee
    : null

  const simpleColor = chartRamp[0] ?? '#2d5016'
  const monthColors = useMemo(() => generateCategoricalColors(12, chartRamp), [chartRamp])

  // Agrégat par mois (index 0 = Janvier) — alimente le cadran fixe (mode simple).
  const monthValues = useMemo(() => {
    const v = new Array(12).fill(0)
    data?.forEach((serie) => {
      serie.data.forEach((pt) => {
        const num = MONTH_LABEL_TO_NUM[pt.x]
        if (num != null) v[num - 1] += pt.y
      })
    })
    return v
  }, [data])
  const total = useMemo(() => monthValues.reduce((acc, v) => acc + v, 0), [monthValues])
  const serieLabel = data?.[0]?.id ?? 'Observations'

  const hasComparison = !!comparisonValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  /* --- helpers @nivo/radial-bar : utilisés UNIQUEMENT par le mode empilé --- */

  const groupeNames = useMemo(() => {
    if (!data || !isStacked) return []
    return data.map(s => s.id)
  }, [data, isStacked])

  const stackedColors = useStableColors(groupeNames, 'groupe', chartRamp)

  const highlightColorFn = useCallback((bar: Omit<ComputedBar, 'color'>) => {
    const monthNum = MONTH_LABEL_TO_NUM[bar.category]
    const isGrayed = isHighlightingMois && monthNum != null && !isValueInFilter(selectedMois, monthNum)
    if (isGrayed) return GRAY_COLOR
    if (bar.groupId === 'Autres') return '#aaaaaa'
    const idx = groupeNames.indexOf(bar.groupId)
    return stackedColors[idx] ?? simpleColor
  }, [isHighlightingMois, selectedMois, simpleColor, groupeNames, stackedColors])

  // Labels de mois (mode empilé) — créneaux fixes 30°, comme historiquement.
  const MonthLabelsLayer = useCallback(({ center, outerRadius }: any) => {
    const [cx, cy] = center
    const r = outerRadius + 14
    return (
      <g>
        {MONTH_LABELS.map((label, i) => {
          const angleRad = ((-90 + (i + 0.5) * 30) * Math.PI) / 180
          return (
            <text
              key={label}
              x={cx + r * Math.cos(angleRad)}
              y={cy + r * Math.sin(angleRad)}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={10}
              fontWeight={500}
              fill="#6b7280"
            >
              {label}
            </text>
          )
        })}
      </g>
    )
  }, [])

  /** Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : une barre d'un mois connu. */
  const barreCliquable = (bar: ComputedBar) => !!onSelect && MONTH_LABEL_TO_NUM[bar.category] != null

  const handleClick = (bar: ComputedBar) => {
    if (!onSelect) return
    const monthNum = MONTH_LABEL_TO_NUM[bar.category]
    if (monthNum != null) {
      etiquette.surSelection({
        sel: { dim: 'mois', value: monthNum },
        libelle: MONTH_NAMES_FULL[monthNum - 1],
        contenu: contenuBarre(bar),
        onSelect,
      })
    }
  }

  const auDoigt = etiquette.auDoigt
  const RadialBarTooltipFn = useCallback(({ bar }: { bar: ComputedBar }) => {
    // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
    if (auDoigt(!!onSelect)) return null
    return (
      <ChartTooltipContent
        {...contenuBarre(bar)}
        actions={onSelect ? ['Cliquez pour filtrer par mois'] : []}
      />
    )
  }, [onSelect, auDoigt])

  const layersEmpiles = useMemo(() => {
    const base: any[] = ['grid', 'tracks', 'bars']
    if (moisNonLocalises.size > 0) base.push(coucheHachuresMois(moisNonLocalises, idHachures))
    base.push('labels', 'legends', MonthLabelsLayer)
    if (haloMois !== null) base.push(coucheHaloMois(haloMois))
    return base
  }, [haloMois, MonthLabelsLayer, moisNonLocalises, idHachures])

  // backlog-mobile-3 (D1, D4) — rose empilée à un seul groupe : la légende (sans geste) part, et la
  // marge droite revient à la base de la table au lieu des 120 réservés.
  const legende = legendeSeries({
    nbSeries: data?.length ?? 0,
    geste: false,
    reserve: { cote: 'right', avec: 120, sans: RADIAL_BAR_MARGINS[mode].right },
    legende: {
      anchor: 'right' as const,
      direction: 'column' as const,
      justify: false,
      translateX: 80,
      translateY: 0,
      itemsSpacing: 6,
      itemDirection: 'left-to-right' as const,
      itemWidth: 100,
      itemHeight: 18,
      itemTextColor: '#999',
      symbolSize: 12,
      symbolShape: 'circle' as const,
    },
  })

  return (
    <div className="h-full flex flex-col" {...etiquette.racineProps}>
      {!data || data.length === 0 || (!isStacked && total <= 0) ? (
        <NoDataAnimation message="Aucune donnée disponible" portee="territoire" />
      ) : isStacked ? (
        <div className="flex-1 min-h-0">
          <ResponsiveRadialBar
            data={data}
            startAngle={-90}
            endAngle={270}
            innerRadius={0.2}
            padding={0.4}
            padAngle={0}
            cornerRadius={2}
            margin={resolveMargin(RADIAL_BAR_MARGINS, mode, legende.marge)}
            colors={highlightColorFn}
            borderWidth={1}
            borderColor={{ from: 'color', modifiers: [['darker', 0.3]] }}
            enableLabels={true}
            labelsTextColor={(bar) => getContrastTextColor(bar.color)}
            enableRadialGrid={true}
            enableCircularGrid={true}
            radialAxisStart={null}
            circularAxisOuter={null}
            layers={[...layersEmpiles]}
            tooltip={RadialBarTooltipFn}
            onClick={onSelect ? handleClick : undefined}
            onMouseEnter={(bar, evenement) => surEntreeDatum(evenement, barreCliquable(bar))}
            onMouseLeave={(_bar, evenement) => surSortieDatum(evenement)}
            isInteractive
            legends={legende.legends}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 relative">
          {/* Cadran en remplissage TOTAL de la carte (carré centré via `meet`), SANS la
              faire dépasser. Le SVG est sorti du flux (`absolute inset-0`, cf. FixedCadranRose)
              pour qu'il ne DICTE PAS la hauteur de la carte : sinon, faute de hauteur définie
              côté territoire (`min-height` + grid `stretch`), il se dimensionnait sur sa LARGEUR
              (~700px) et enflait la ligne. Hors-flux, la carte est gouvernée par sa voisine
              (funnel, `min-height`) et le cadran épouse cette hauteur définie — fiche (hauteur
              fixe) comme territoire. */}
          <FixedCadranRose
            monthValues={monthValues}
            monthColors={monthColors}
            serieLabel={serieLabel}
            isHighlightingMois={isHighlightingMois}
            selectedMois={selectedMois}
            onSelect={onSelect}
            hasComparison={hasComparison}
            comparisonValues={comparisonValues}
            currentTerritoireLabel={currentTerritoireLabel}
            comparisonTerritoireLabel={comparisonTerritoireLabel}
            etiquette={etiquette}
            haloMois={haloMois}
            moisNonLocalises={moisNonLocalises}
            idHachures={idHachures}
          />
        </div>
      )}
      <LegendeNonLocalise
        periodes={[...moisNonLocalises].sort((a, b) => a - b).map((m) => MONTH_NAMES_FULL[m - 1])}
        className="shrink-0 justify-center mt-1"
      />
    </div>
  )
}
