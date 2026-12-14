// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du Sankey groupes → statuts liste rouge
 * (story 16-6, T1). Extraite de `SankeyGroupesStatuts` côté territoire — **rendu
 * identique**, découplée du store. Charts « lourd » (A.5/A.12) : reçoit sa forme
 * Nivo `{ nodes, links }` **déjà projetée** en props.
 *
 * Conserve `useStableColors`/`useChartRamp`/`useChartRenderMode` (hooks VISUELS, pas
 * de store). N'importe AUCUN `useAppStore`/`filterObservations`/`applyFilterEvent`.
 *
 * Chart **bi-axe** : le surlignage dépend de DEUX dimensions (le groupe taxonomique
 * de gauche `activeGroupe`, la catégorie LR de droite `activeLR`) — d'où deux props de
 * surlignage au lieu d'un seul `activeSelection`. Le geste neutre reste `ChartSelection`
 * (`{dim:'groupe'}` / `{dim:'redListCategory'}`), traduit par le conteneur.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un nœud ou d'un lien ouvre une
 * étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME geste (le lien :
 * les deux `onSelect`, dans le même ordre). D8 : le lien porte un seul bouton, « Filtrer sur
 * {groupe} et {statut} » ; si l'une des deux valeurs est déjà filtrée, le clic la retirerait
 * (bascule), donc aucun bouton (P3-3). Souris et clavier : inchangés. Un halo entoure l'élément.
 */

import { useCallback, useEffect, useMemo } from 'react'
import { ResponsiveSankey } from '@nivo/sankey'
import type { SankeyNodeDatum, SankeyLinkDatum, CustomSankeyLayerProps } from '@nivo/sankey'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { LR_COLORS } from '@/utils/colors'
import { infobulleTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste, type ActionEtiquette } from '@/lib/responsive/etiquetteTactile'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { HaloCadre, HaloTrace } from './haloEtiquette'
import type { ChartSelection } from './types'

const GRAY_COLOR = '#d1d5db'

/** Catégories LR (axe droit) — display constant partagé territoire/fiche. */
const LR_CATEGORIES = ['EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'Non évalué']
const LR_SET = new Set(LR_CATEGORIES)

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'un nœud. Le niveau gauche change au
 * drill (groupe INPN, embranchement, classe, ordre, famille) : `nomAffichableValeur` le nomme sans
 * connaître le rang ; un groupe INPN ou une catégorie LR ressort tel quel. L'`id` du nœud, la clé
 * de lien et la valeur du clic restent latins (D-N2).
 */
const nomNoeud = (id: string) => nomAffichableValeur(id)

/**
 * Le tracé d'un lien pour son halo : une bande de l'épaisseur du lien, de la sortie de la source à
 * l'entrée de la cible, en courbe de Bézier. `@nivo/sankey` n'exporte pas sa fabrique de liens ; ce
 * tracé en suit les mêmes bornes (`pos0`, `pos1`, `thickness`), seule la courbure diffère à peine.
 */
function traceLien(l: SankeyLinkDatum<SankeyNode, SankeyLink>): string {
  const x0 = l.source.x1
  const x1 = l.target.x0
  const m = (x0 + x1) / 2
  const t = Math.max(1, l.thickness) / 2
  return `M${x0},${l.pos0 - t}C${m},${l.pos0 - t} ${m},${l.pos1 - t} ${x1},${l.pos1 - t}`
    + `L${x1},${l.pos1 + t}C${m},${l.pos1 + t} ${m},${l.pos0 + t} ${x0},${l.pos0 + t}Z`
}

/**
 * Halo de l'élément étiqueté : cadre autour d'un nœud, contour d'un lien. Un lien est étiqueté sous
 * la clé `source→cible`, un nœud sous son id (jamais de `→` dans un id de nœud).
 */
function makeHaloLayer(valeur: string | number) {
  return function HaloEtiquette({ nodes, links }: CustomSankeyLayerProps<SankeyNode, SankeyLink>) {
    const cle = String(valeur)
    if (cle.includes('→')) {
      const lien = links.find((l) => `${l.source.id}→${l.target.id}` === cle)
      return lien ? <HaloTrace d={traceLien(lien)} /> : null
    }
    const noeud = nodes.find((n) => n.id === cle)
    return noeud ? <HaloCadre x={noeud.x} y={noeud.y} width={noeud.width} height={noeud.height} /> : null
  }
}

/**
 * Une forme du Sankey sous la souris : nœud (`rect`) ou lien (`path`), hors du fond que Nivo pose en
 * enfant direct du `svg`. Le halo est en `pointer-events: none`, les libellés sont des `text`.
 */
function estFormeSankey(cible: EventTarget | null): boolean {
  if (!(cible instanceof SVGElement)) return false
  const nom = cible.tagName.toLowerCase()
  return (nom === 'rect' || nom === 'path') && cible.parentElement !== cible.ownerSVGElement
}

export interface SankeyNode {
  id: string
}

export interface SankeyLink {
  source: string
  target: string
  value: number
}

export const SANKEY_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 160, bottom: 10, left: 160 },
  'export-capture':    { top: 50, right: 160, bottom: 10, left: 160 },
  'export-fullscreen': { top: 30, right: 160, bottom: 10, left: 160 },
}

export interface SankeyPresentationProps {
  /** Nœuds de la forme Nivo (déjà projetés, post-toggle « Non évalué »). */
  nodes: SankeyNode[]
  /** Liens groupe → catégorie LR (espèces distinctes par couple). */
  links: SankeyLink[]
  /**
   * Geste émis au clic. Nœud groupe → `{dim:'groupe'}` ; nœud LR →
   * `{dim:'redListCategory'}` ; lien (biaxial) → DEUX gestes (`groupe` + `redListCategory`).
   * `noop` par défaut (rétro-compat / affordance désactivée).
   */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage axe gauche : groupe(s) taxonomique(s) sélectionné(s). */
  activeGroupe?: string | number | Array<string | number> | null
  /** Surlignage axe droit : catégorie(s) LR sélectionnée(s). */
  activeLR?: string | number | Array<string | number> | null
  /** Valeurs nœuds du territoire comparé (tooltip miroir). */
  comparisonNodeMap?: Map<string, number>
  /** Valeurs liens du territoire comparé (clé `source→target`). */
  comparisonLinkMap?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function SankeyPresentation({
  nodes,
  links,
  onSelect,
  activeGroupe = null,
  activeLR = null,
  comparisonNodeMap,
  comparisonLinkMap,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: SankeyPresentationProps) {
  const { mode } = useChartRenderMode()
  const chartRamp = useChartRamp()
  const isFilterable = !!onSelect

  // Groupes (axe gauche) ordonnés — source des couleurs stables.
  const groupeList = useMemo(() => {
    const groups = new Set<string>()
    links.forEach((l) => groups.add(l.source))
    return Array.from(groups).sort()
  }, [links])

  const groupeColors = useStableColors(groupeList, 'groupe', chartRamp)

  const nodeColorMap = useMemo(() => {
    const map = new Map<string, string>()
    groupeList.forEach((g, i) => map.set(g, groupeColors[i] ?? chartRamp[0] ?? '#2d5016'))
    Object.entries(LR_COLORS).forEach(([lr, color]) => map.set(lr, color))
    return map
  }, [groupeList, groupeColors, chartRamp])

  const data = useMemo(() => ({ nodes, links }), [nodes, links])

  const isHighlightingGroupe = activeGroupe !== null
  const isHighlightingLR = activeLR !== null

  // Les deux filtres courants, aplatis : si l'un change, l'étiquette ouverte se ferme.
  const courants = useMemo(
    () => [activeGroupe, activeLR].flatMap((v) => (v == null ? [] : Array.isArray(v) ? v : [v])),
    [activeGroupe, activeLR],
  )
  const etiquette = useEtiquetteTactile(courants)
  const { auDoigt, surGeste, valeurEtiquetee } = etiquette

  // Ligne de repli de D4-1 (backlog-cliquables-4) : Nivo ne relaie aucun survol de nœud ni de lien,
  // seulement le clic. Le survol se lit par délégation sur la racine ; tout nœud et tout lien filtrent
  // (`handleClick`), le prédicat est donc la forme elle-même. Écouteur natif : un `onMouseOver` sur le
  // `div` ferait de la racine un faux contrôle aux yeux de jsx-a11y (backlog-cliquables-2).
  const refRacine = etiquette.racineProps.ref
  const aDesDonnees = nodes.length > 0 && links.length > 0
  useEffect(() => {
    const el = refRacine.current
    if (!el) return
    const survol = (e: MouseEvent) => surEntreeDatum(e, isFilterable && estFormeSankey(e.target))
    const sortie = (e: MouseEvent) => surSortieDatum(e)
    el.addEventListener('mouseover', survol)
    el.addEventListener('mouseleave', sortie)
    return () => {
      el.removeEventListener('mouseover', survol)
      el.removeEventListener('mouseleave', sortie)
    }
  }, [refRacine, isFilterable, aDesDonnees])
  const estMultiple = useDimensionEstMultiple()
  const layers = useMemo(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['links', 'nodes', makeHaloLayer(valeurEtiquetee), 'labels', 'legends']
      : ['links', 'nodes', 'labels', 'legends'],
    [mode, valeurEtiquetee],
  )

  const hasComparison =
    !!comparisonNodeMap && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const nodeTooltip = useCallback(
    ({ node }: { node: SankeyNodeDatum<SankeyNode, SankeyLink> }) => {
      // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
      if (auDoigt(isFilterable)) return null
      const comparison = hasComparison
        ? { value: comparisonNodeMap!.get(node.id) ?? null, territoireLabel: comparisonTerritoireLabel! }
        : undefined
      return (
        <ChartTooltipContent
          {...infobulleTaxon(nomNoeud(node.id))}
          color={node.color}
          value={node.value}
          unit="espèces"
          actions={isFilterable ? ['Cliquez pour filtrer'] : undefined}
          currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
          comparison={comparison}
        />
      )
    },
    [hasComparison, comparisonNodeMap, comparisonTerritoireLabel, currentTerritoireLabel, isFilterable, auDoigt],
  )

  const linkTooltip = useCallback(
    ({ link }: { link: SankeyLinkDatum<SankeyNode, SankeyLink> }) => {
      if (auDoigt(isFilterable)) return null
      const linkKey = `${link.source.id}→${link.target.id}`
      const comparison = hasComparison
        ? { value: comparisonLinkMap?.get(linkKey) ?? null, territoireLabel: comparisonTerritoireLabel! }
        : undefined
      const source = infobulleTaxon(nomNoeud(link.source.id))
      return (
        <ChartTooltipContent
          color={link.source.color}
          label={`${source.label} → ${link.target.id}`}
          {...(source.surtitre ? { surtitre: source.surtitre } : {})}
          value={link.value}
          unit="espèces"
          actions={isFilterable ? ['Cliquez pour filtrer les deux dimensions'] : undefined}
          currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
          comparison={comparison}
        />
      )
    },
    [hasComparison, comparisonLinkMap, comparisonTerritoireLabel, currentTerritoireLabel, isFilterable, auDoigt],
  )

  const handleClick = useCallback(
    (datum: SankeyNodeDatum<SankeyNode, SankeyLink> | SankeyLinkDatum<SankeyNode, SankeyLink>) => {
      if (!onSelect) return
      if ('sourceLinks' in datum) {
        // Nœud : LR (axe droit) ou groupe (axe gauche)
        const isLR = LR_SET.has(datum.id)
        const sel: ChartSelection = isLR
          ? { dim: 'redListCategory', value: datum.id }
          : { dim: 'groupe', value: datum.id }
        const courant = isLR ? activeLR : activeGroupe
        const nom = nomNoeud(datum.id)
        surGeste({
          valeur: datum.id,
          contenu: { ...infobulleTaxon(nom), color: datum.color, value: datum.value, unit: 'espèces', isFiltered: isValueInFilter(courant, datum.id) },
          action: actionDeGeste({ valeur: datum.id, libelle: nom.principal, courant, multiple: estMultiple(sel.dim), rejouer: () => onSelect(sel) }),
          direct: () => onSelect(sel),
        })
      } else {
        // Lien biaxial : DEUX gestes (groupe source + LR cible)
        const gestes = () => {
          onSelect({ dim: 'groupe', value: datum.source.id })
          onSelect({ dim: 'redListCategory', value: datum.target.id })
        }
        // D8 : un seul bouton pour les deux dimensions ; une valeur déjà filtrée serait RETIRÉE.
        const dejaFiltre = isValueInFilter(activeGroupe, datum.source.id) || isValueInFilter(activeLR, datum.target.id)
        const source = infobulleTaxon(nomNoeud(datum.source.id))
        const action: ActionEtiquette | null = dejaFiltre
          ? null
          : { label: `Filtrer sur ${source.label} et ${datum.target.id}`, run: gestes }
        surGeste({
          valeur: `${datum.source.id}→${datum.target.id}`,
          contenu: { color: datum.source.color, label: `${source.label} → ${datum.target.id}`, ...(source.surtitre ? { surtitre: source.surtitre } : {}), value: datum.value, unit: 'espèces' },
          action,
          direct: gestes,
        })
      }
    },
    [onSelect, activeGroupe, activeLR, estMultiple, surGeste],
  )

  if (!nodes.length || !links.length) {
    return <NoDataAnimation message="Aucune donnée de statut disponible" portee="territoire" />
  }

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveSankey<SankeyNode, SankeyLink>
      data={data}
      margin={resolveMargin(SANKEY_MARGINS, mode)}
      align="justify"
      colors={(datum) => {
        const isLR = LR_SET.has(datum.id)
        const baseColor = nodeColorMap.get(datum.id) ?? '#aaaaaa'
        if (!isHighlightingGroupe && !isHighlightingLR) return baseColor
        if (isLR) {
          if (isHighlightingLR && !isValueInFilter(activeLR, datum.id)) return GRAY_COLOR
          return baseColor
        }
        if (isHighlightingGroupe && !isValueInFilter(activeGroupe, datum.id)) return GRAY_COLOR
        return baseColor
      }}
      nodeOpacity={0.9}
      nodeHoverOthersOpacity={0.35}
      nodeBorderRadius={3}
      nodeBorderWidth={0}
      linkOpacity={0.5}
      linkHoverOthersOpacity={0.1}
      enableLinkGradient
      nodeTooltip={nodeTooltip}
      linkTooltip={linkTooltip}
      onClick={isFilterable ? handleClick : undefined}
      label={(datum) => nomNoeud(datum.id).principal}
      labelPosition="outside"
      labelOrientation="horizontal"
      labelPadding={16}
      labelTextColor={{ from: 'color', modifiers: [['darker', 2]] }}
      layers={layers as never}
    />
    </div>
  )
}
