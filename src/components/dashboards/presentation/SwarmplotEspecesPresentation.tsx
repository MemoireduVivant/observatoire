// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du SWARMPLOT « Distribution individuelle espèces »
 * (story 18-50, T1 — portage territoire → fiche taxon). Extraite de `SwarmplotEspeces` côté
 * territoire — **rendu identique**, découplée du store. Reçoit ses `data: SwarmEspeceDatum[]`
 * **déjà projetées** (un point par `cd_ref`, dimensionné `nbObs`, champ `groupe` = `group2_inpn`)
 * par le conteneur (territoire `SwarmplotEspeces` ; fiche `FicheTaxonCrossFilterBinding`).
 *
 * Conserve `useChartRamp`/`useStableColors` (couleurs stables par groupe — hooks de CONTEXTE couleur,
 * jamais le singleton territoire), `useComparisonScale` (échelle partagée comparaison — contexte, inerte
 * en fiche sans Provider) + `useChartRenderMode` (marges). N'importe AUCUN `useAppStore`/
 * `applyFilterEvent`/`filterObservations`/slice territoire (A.9).
 *
 * Le geste de clic émet un `ChartSelection` neutre `{ dim: selectDim, value: <groupe du point> }` — au
 * clic d'un point on filtre par son GROUPE (parité territoire `applyFilterEvent({ value: datum.groupe })`,
 * pas par l'espèce). La traduction en événement de contexte est faite par le CONTENEUR (territoire →
 * `applyFilterEvent` ; fiche → `heavyChartSelectionToFicheFilterEvent` `{dim:'group2'}` → axe `groupe`).
 * Le drill multi-niveaux (`getDisplayField` group1→group2→ordre→famille) reste au conteneur TERRITOIRE :
 * la présentation regroupe par le champ `groupe` déjà projeté. En fiche le champ est mono (`group2_inpn`,
 * Décision B — pas de drill-stack).
 *
 * Grisage P6 (`activeGroupe`) : grise les points dont le `groupe` n'est pas dans la sélection (miroir
 * territoire). ADDITIF : à `activeGroupe` nul/absent ⇒ couleurs normales (rendu territoire byte-identique
 * sans filtre). Le grisage est PUREMENT visuel (le redrive auto-exclut `groupe`, AC4/AC6).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un point ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME `onSelect` (le groupe du
 * point). Souris et clavier : inchangés. Un halo entoure le point étiqueté. Le point est une
 * ESPÈCE et le filtre son GROUPE : l'étiquette s'identifie par l'espèce (`surGeste`, valeur =
 * `cd_ref`), sans quoi toucher une voisine du même groupe fermerait l'étiquette au lieu de la
 * déplacer, et le halo ne saurait quel point entourer.
 */

import { useCallback, useMemo, createElement } from 'react'
import { animated } from '@react-spring/web'
import { useTooltip } from '@nivo/tooltip'
import { ResponsiveSwarmPlot } from '@nivo/swarmplot'
import type { SwarmPlotCustomLayer, SwarmPlotLayer } from '@nivo/swarmplot'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { cursorForNode } from '@/components/dashboards/representations/gestureAffordance'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { HaloCercle } from './haloEtiquette'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ChartSelection, ChartSelectionDim } from './types'

const GRAY_COLOR = '#d1d5db'

/** Point d'espèce du swarm : un `cd_ref` dimensionné au nb d'observations, colonne = champ `groupe`. */
export type SwarmEspeceDatum = {
  id: string
  groupe: string
  nbObs: number
  nomValide: string
  nomVern: string
}

/**
 * Série `backlog-noms-fr` (story 4, D-N1, D-N10) : le nom d'une espèce. `nomVern` est la LISTE TaxRef
 * brute : `nomFrancaisEspece` en tire le premier nom (« Citron »), le latin vient en second (surtitre
 * italique de l'infobulle) ; sans nom français, le latin seul, en italique. L'`id` (`cd_ref`) ne
 * change pas (D-N2).
 */
function nomEspece(d: Pick<SwarmEspeceDatum, 'id' | 'nomValide' | 'nomVern'>) {
  return nomAffichableTaxon({ rang: 'espece', latin: d.nomValide, nomVern: d.nomVern, cdRef: Number(d.id) })
}

/**
 * Le nom AFFICHÉ d'une colonne (axe, bouton de l'étiquette). Le niveau change au drill (groupe INPN,
 * ordre, famille) : `nomAffichableValeur` le nomme sans connaître le rang. Au terminal de la fiche,
 * chaque espèce est sa propre colonne (`groupe` = `nom_valide`) : elle prend le nom de l'espèce. La
 * valeur `groupe`, la couleur et le clic restent latins (D-N2).
 */
function nomsDesColonnes(points: readonly SwarmEspeceDatum[]): Map<string, string> {
  const noms = new Map<string, string>()
  for (const p of points) {
    if (noms.has(p.groupe)) continue
    noms.set(p.groupe, p.groupe === p.nomValide ? nomEspece(p).principal : nomAffichableValeur(p.groupe).principal)
  }
  return noms
}

export const SWARMPLOT_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 100, bottom: 130, left: 80 },
  'export-capture':    { top: 15, right: 100, bottom: 130, left: 80 },
  'export-fullscreen': { top: 30, right: 100, bottom: 130, left: 80 },
}

/** Halo du point étiqueté : un anneau autour de l'espèce (`cd_ref`), pas de tout son groupe. */
function coucheHaloEspece(valeur: string | number): SwarmPlotCustomLayer<SwarmEspeceDatum> {
  return function HaloEtiquette({ nodes }) {
    const cible = nodes.find((n) => String(n.data.id) === String(valeur))
    if (!cible) return null
    return <HaloCercle cx={cible.x} cy={cible.y} r={cible.size / 2} />
  }
}

/** Config comparaison (tooltip miroir, territoire-only — `useComparisonScale` partage l'échelle). */
export interface SwarmComparison {
  /** Map `cdRef → nb_obs` du territoire comparé (top-300 miroir appliqué par le conteneur). */
  valueMap: Map<string, number>
  currentTerritoireLabel: string
  comparisonTerritoireLabel: string
  noValueLabel: string
}

export interface SwarmplotEspecesPresentationProps {
  /** Points du swarm (`{ id, groupe, nbObs, nomValide, nomVern }`), DÉJÀ projetés (top-300). `[]` ⇒ vide. */
  data: SwarmEspeceDatum[]
  /** Clé de STABILITÉ des couleurs (champ du niveau courant : `group2`/`groupe`/`ordre`/`famille`). */
  colorKey: string
  /** Libellé du champ groupe (texte d'action du tooltip : « Cliquez pour filtrer par {groupFieldLabel} »). */
  groupFieldLabel: string
  /** Dimension neutre émise au clic (`group2` en fiche ; champ de drill courant en territoire). */
  selectDim: ChartSelectionDim
  /** Geste émis au clic d'un point (valeur = GROUPE du point). `undefined` ⇒ lecture seule (pas d'action). */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage P6 : groupe(s) actif(s) — grise les points hors-sélection. */
  activeGroupe?: string | string[] | null
  /** Comparaison (tooltip miroir, territoire-only). `undefined` ⇒ pas de branche comparaison. */
  comparison?: SwarmComparison
  /** Message d'état vide, SANS suffixe de portée (celui-ci est résolu par `NoDataAnimation`). */
  emptyMessage?: string
  /**
   * B2 — portée du vide, forwardée telle quelle à `NoDataAnimation`. Le conteneur territoire
   * passe `'territoire'` ; la fiche ne passe rien (son vide n'est pas territorial).
   * ⚠️ Ne jamais réécrire le suffixe dans `emptyMessage` : c'est ce qui a produit
   * « pour ce territoire » sur des colonnes vidées par un filtre.
   */
  emptyPortee?: 'territoire'
}

export default function SwarmplotEspecesPresentation({
  data,
  colorKey,
  groupFieldLabel,
  selectDim,
  onSelect,
  activeGroupe = null,
  comparison,
  emptyMessage = 'Aucune donnée disponible',
  emptyPortee,
}: SwarmplotEspecesPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  // story S3 (AC5) — gate l'animation Nivo sur « Réduire les animations » (a11y). Additif byte-identique.
  const prefersReducedMotion = usePrefersReducedMotion()
  const isFilterable = !!onSelect
  const isHighlighting =
    activeGroupe != null && (!Array.isArray(activeGroupe) || activeGroupe.length > 0)
  const etiquette = useEtiquetteTactile(activeGroupe)
  const { auDoigt, valeurEtiquetee } = etiquette
  // Le monde décide si le clic empile (territoire) ou remplace (fiche) : libellé du bouton.
  const estMultiple = useDimensionEstMultiple()

  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<SwarmPlotLayer<SwarmEspeceDatum, any>[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['grid', 'axes', 'circles', coucheHaloEspece(valeurEtiquetee), 'annotations', 'mesh']
      : ['grid', 'axes', 'circles', 'annotations', 'mesh'],
    [mode, valeurEtiquetee],
  )

  const groupes = useMemo(() => Array.from(new Set(data.map((d) => d.groupe))).sort(), [data])
  const nomsColonnes = useMemo(() => nomsDesColonnes(data), [data])
  const stableColors = useStableColors(groupes, colorKey, chartRamp)

  const localMax = useMemo(
    () => (data.length === 0 ? 0 : Math.max(...data.map((d) => d.nbObs))),
    [data],
  )
  const sharedMax = useComparisonScale('SwarmplotEspeces', localMax)

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = useCallback((datum: any): Omit<ChartTooltipContentProps, 'actions'> => {
    const cdRef = datum.data.id as string
    const comparisonValue = comparison ? (comparison.valueMap.get(cdRef) ?? null) : undefined
    // Le nom de l'espèce en titre, son latin en surtitre ; plus de ligne « Nom vernaculaire » (la
    // liste brute TaxRef, D-N1).
    return {
      ...infobulleTaxon(nomEspece(datum.data)),
      color: datum.color,
      value: datum.data.nbObs,
      unit: 'observations',
      currentTerritoireLabel: comparison ? comparison.currentTerritoireLabel : undefined,
      comparison: comparison ? {
        value: comparisonValue as number | null,
        territoireLabel: comparison.comparisonTerritoireLabel,
        noValueLabel: comparison.noValueLabel,
      } : undefined,
    }
  }, [comparison])

  // Tooltip content — capturé en closure pour accéder au libellé courant + miroir comparaison.
  // Défini AVANT le early-return pour respecter les Rules of Hooks.
  const tooltipFn = useCallback(function SwarmTooltip(datum: any) {
    // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
    if (auDoigt(isFilterable)) return null
    return (
      <ChartTooltipContent
        {...contenuDe(datum)}
        actions={isFilterable ? [`Cliquez pour filtrer par ${groupFieldLabel}`] : undefined}
      />
    )
  }, [auDoigt, contenuDe, groupFieldLabel, isFilterable])

  // Cercle personnalisé : ancre dynamique pour éviter que l'infobulle déborde dans la zone titre.
  const circleComponent = useMemo(() => {
    function SwarmCircle({ node, style, onMouseLeave, onClick, onMouseDown, onMouseUp, onDoubleClick }: any) {
      const { showTooltipFromEvent, hideTooltip } = useTooltip()
      const handleMouse = useCallback((e: React.MouseEvent<SVGCircleElement>) => {
        const container = e.currentTarget.closest('svg')?.parentElement
        const relY = container ? e.clientY - container.getBoundingClientRect().top : Infinity
        // Bascule sur 'bottom' quand la souris est dans les 160px supérieurs du graphe
        const anchor = relY < 160 ? 'bottom' : 'top'
        showTooltipFromEvent(createElement(tooltipFn, node), e, anchor)
      }, [showTooltipFromEvent, node])

      return (
        <animated.circle
          cx={style.x}
          cy={style.y}
          r={style.radius}
          fill={style.color}
          stroke={style.borderColor}
          strokeWidth={style.borderWidth}
          opacity={style.opacity}
          // Forme maison (backlog-cliquables-4, D4-4) : elle pose son curseur elle-même, comme les SVG
          // `d3-hierarchy`. Tout point filtre quand le graphique est filtrable (prédicat du `onClick`).
          style={{ cursor: cursorForNode(isFilterable, false) }}
          onMouseEnter={handleMouse}
          onMouseMove={handleMouse}
          onMouseLeave={(e: React.MouseEvent<SVGCircleElement>) => {
            hideTooltip()
            onMouseLeave?.(node, e)
          }}
          onClick={(e: React.MouseEvent<SVGCircleElement>) => onClick?.(node, e)}
          onDoubleClick={(e: React.MouseEvent<SVGCircleElement>) => onDoubleClick?.(node, e)}
          onMouseDown={(e: React.MouseEvent<SVGCircleElement>) => onMouseDown?.(node, e)}
          onMouseUp={(e: React.MouseEvent<SVGCircleElement>) => onMouseUp?.(node, e)}
        />
      )
    }
    SwarmCircle.displayName = 'SwarmCircle'
    return SwarmCircle
  }, [tooltipFn, isFilterable])

  if (data.length === 0) {
    return <NoDataAnimation message={emptyMessage} portee={emptyPortee} />
  }

  const maxObs = Math.max(...data.map((d) => d.nbObs))

  const MIN_WIDTH_PER_GROUP = 160
  const SCROLL_THRESHOLD = 5
  const needsScroll = groupes.length > SCROLL_THRESHOLD
  const chartMinWidth = needsScroll ? groupes.length * MIN_WIDTH_PER_GROUP : undefined

  const chart = (
    <div className="relative h-full" {...etiquette.racineProps}>
    <ResponsiveSwarmPlot<SwarmEspeceDatum>
      data={data}
      groups={groupes}
      groupBy="groupe"
      id="id"
      value="nbObs"
      valueScale={{ type: 'linear', min: 0, max: resolveScaleMax(sharedMax, localMax) }}
      size={{ key: 'nbObs', values: [1, maxObs], sizes: [4, 20] }}
      layout="vertical"
      gap={4}
      colors={(datum: any) => {
        const groupe = datum.data.groupe
        // Grisage P6 : point hors-sélection voilé (purement visuel — le redrive auto-exclut `groupe`).
        if (isHighlighting && !isValueInFilter(activeGroupe, String(groupe))) return GRAY_COLOR
        const idx = groupes.indexOf(groupe)
        return idx >= 0 ? (stableColors[idx] || GRAY_COLOR) : GRAY_COLOR
      }}
      colorBy="group"
      margin={resolveMargin(SWARMPLOT_MARGINS, mode)}
      axisTop={null}
      axisBottom={{
        tickSize: 10,
        tickPadding: 5,
        tickRotation: -45,
        legend: 'Groupe taxonomique',
        legendPosition: 'middle',
        legendOffset: 110,
        format: (v) => nomsColonnes.get(String(v)) ?? String(v),
      }}
      axisLeft={{
        tickSize: 10,
        tickPadding: 5,
        legend: 'Nb observations',
        legendPosition: 'middle',
        legendOffset: -60,
      }}
      layers={layers}
      onClick={isFilterable
        ? (datum) => {
            const sel: ChartSelection = { dim: selectDim, value: datum.data.groupe }
            // L'étiquette porte l'ESPÈCE touchée (re-toucher ferme, halo) ; le bouton, le même
            // geste que le clic souris (le groupe), libellé comme `surSelection` le ferait.
            etiquette.surGeste({
              valeur: datum.data.id,
              contenu: contenuDe(datum),
              action: actionDeGeste({
                valeur: datum.data.groupe,
                libelle: nomsColonnes.get(datum.data.groupe),
                courant: activeGroupe,
                multiple: estMultiple(selectDim),
                rejouer: () => onSelect!(sel),
              }),
              direct: () => onSelect!(sel),
            })
          }
        : undefined}
      circleComponent={circleComponent}
      animate={!prefersReducedMotion}
    />
    </div>
  )

  if (needsScroll) {
    return (
      <div className="h-full scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100" style={{ overflowX: 'auto', overflowY: 'clip', overflowClipMargin: '200px' }}>
        <div style={{ minWidth: chartMinWidth, height: '100%' }}>
          {chart}
        </div>
      </div>
    )
  }

  return <div className="h-full">{chart}</div>
}
