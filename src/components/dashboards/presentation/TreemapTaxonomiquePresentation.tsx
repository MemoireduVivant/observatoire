// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du treemap taxonomique HIÉRARCHIQUE
 * (story 16-6, T3). Extraite de `TreemapTaxonomique` côté territoire — **rendu
 * identique**, découplée du store. Reçoit le nœud à afficher `TaxoNode` **déjà résolu**
 * (drill-stack appliqué par le conteneur). À NE PAS confondre avec le treemap PLAT des
 * statuts (`StatusTreemapPresentation`, 16-5).
 *
 * ⚠️ Le geste du treemap est plus riche que `ChartSelection` (l'union neutre figée C.3
 * ne porte pas `classe`/`regne`, que ce chart filtre) ET il pilote un drill-stack LOCAL
 * du conteneur : on expose donc un callback structural NEUTRE `onNodeSelect({level,id})`
 * (pas de store, pas de `FilterEvent`). Le conteneur traduit (filtre + drill). Conserve
 * `useChartRamp`/`useChartRenderMode` ; n'importe AUCUN store/`applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un rectangle ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer et zoomer ; son bouton rejoue le MÊME
 * `onNodeSelect({ level, id })`, donc le même filtre et le même zoom du conteneur. Souris et
 * clavier : inchangés. Un halo entoure le rectangle étiqueté.
 */

import { useMemo } from 'react'
import { ResponsiveTreeMap, type ComputedNode } from '@nivo/treemap'
import type { CustomLayerProps, CustomSvgLayer, LayerId } from '@nivo/treemap'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { getContrastTextColor, sampleRamp } from '@/utils/colors'
import { infobulleTaxon, nomAffichableTaxon, nomAffichableValeur, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { HaloCadre } from './haloEtiquette'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'

// `TaxoLevel \ {root}` ⊆ `TaxoFilterCol` (types.ts) — invariant exploité par le traducteur
// `taxoNodeSelectionToFicheFilterEvent` (`col = sel.level` sans cast). `'nom_valide'` étiquette
// les FEUILLES espèce/sous-espèce (story 18-60 : fin du repli `espece → 'famille'`) → clic espèce
// pose `{col:'nom_valide', value:<nom>}` valide au lieu d'un `{col:'famille', value:<nom d'espèce>}` cassé.
export type TaxoLevel = 'root' | 'regne' | 'phylum' | 'classe' | 'ordre' | 'famille' | 'nom_valide'

export interface TaxoNode {
  id: string
  value?: number
  children?: TaxoNode[]
  _level: TaxoLevel
  /**
   * Champs de la TABLE, ignorés du rendu (story `backlog-vue-tableau-6`, D6-3) : nombre d'espèces
   * sous le nœud (compté par `especeComptable`, jamais une somme des enfants), nom vernaculaire
   * d'une feuille espèce, et drapeau de la feuille issue d'un repli (coupe, repli de rang, « Autres »).
   */
  nbEspeces?: number
  nomVern?: string
  regroupe?: boolean
}

/** Geste structural neutre : nœud taxonomique cliqué (niveau + id). */
export interface TaxoNodeSelection {
  level: TaxoLevel
  id: string
}

export const TREEMAP_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 30, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 20, right: 10, bottom: 10, left: 10 },
}

/**
 * Couche `@nivo/treemap` : cadre autour du rectangle étiqueté, repéré par son CHEMIN (`path`) et
 * non par son `id` : un même nom (« Inconnu ») peut revenir à plusieurs rangs de l'arbre.
 */
function coucheHaloTaxo(chemin: string | number): CustomSvgLayer<TaxoNode> {
  return function HaloEtiquette({ nodes }: CustomLayerProps<TaxoNode>) {
    const cible = nodes.find((n) => n.path === String(chemin))
    if (!cible) return null
    return <HaloCadre x={cible.x} y={cible.y} width={cible.width} height={cible.height} />
  }
}

/** Le `cd_ref` d'une feuille espèce de la fiche, porté en suffixe d'id (`|#<cd_ref>`, `leafScopedId`). */
function cdRefDeFeuille(id: string): number | null {
  const m = /\|#([^|]+)$/.exec(id)
  return m ? Number(m[1]) : null
}

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'un nœud. Rang supra : son nom français
 * (« Oiseaux »), latin en second ; feuille espèce de la fiche : `nomFrancaisEspece` (« Citron »), son
 * latin en italique, seul sans nom. La racine et le filet « Autres » (feuille espèce `regroupe`) ne
 * sont pas des taxons. L'`id`, le chemin et le clic restent latins (D-N2).
 */
function nomNoeudTaxo(id: string | number, data: Partial<TaxoNode> | undefined): NomAffichable {
  const latin = String(id).split('|')[0]
  const level = data?._level
  if (level === 'root' || (level === 'nom_valide' && data?.regroupe)) {
    return { principal: latin, secondaire: null, nature: 'latin', italique: false }
  }
  if (level === 'nom_valide') {
    return nomAffichableTaxon({ rang: 'espece', latin, nomVern: data?.nomVern, cdRef: cdRefDeFeuille(String(id)) })
  }
  return level ? nomAffichableTaxon({ rang: level, latin }) : nomAffichableValeur(latin)
}

/** L'invite du survol, selon le rang du nœud. `null` : la racine, aucune action promise. */
function inviteDe(level: TaxoLevel): string | null {
  return (level === 'famille' || level === 'nom_valide')
    ? 'Cliquez pour filtrer'
    : (level === 'classe' || level === 'ordre' || level === 'regne' || level === 'phylum')
      ? 'Cliquez pour filtrer et zoomer'
      : null
}

function sumChildren(node: TaxoNode): number {
  if (!node.children) return node.value ?? 0
  return node.children.reduce((s, c) => s + sumChildren(c), 0)
}

export interface TreemapTaxonomiquePresentationProps {
  /** Nœud à afficher (déjà résolu via le drill-stack du conteneur). */
  data: TaxoNode | null
  /** Geste structural au clic nœud (`{level,id}`). `noop` par défaut. */
  onNodeSelect?: (sel: TaxoNodeSelection) => void
  /** Valeurs agrégées du territoire comparé par `id` (tooltip miroir). */
  comparisonValueMap?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function TreemapTaxonomiquePresentation({
  data,
  onNodeSelect,
  comparisonValueMap,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: TreemapTaxonomiquePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onNodeSelect
  // Aucun filtre courant n'arrive ici (ni le territoire ni la fiche ne le passent) : le bouton ne
  // peut pas dire « Ajouter » ni « Déjà filtré », il dit ce que dit l'invite du survol.
  const etiquette = useEtiquetteTactile(null)
  const valeurEtiquetee = etiquette.valeurEtiquetee
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<(LayerId | CustomSvgLayer<TaxoNode>)[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['nodes', coucheHaloTaxo(valeurEtiquetee)]
      : ['nodes'],
    [mode, valeurEtiquetee],
  )

  // colorMap hiérarchique : chaque enfant racine occupe une tranche de la rampe,
  // ses descendants sont nuancés à l'intérieur de cette tranche.
  const colorMap = useMemo(() => {
    if (!data) return new Map<string, string>()
    const map = new Map<string, string>()
    const assignColors = (node: TaxoNode, tStart: number, tEnd: number) => {
      map.set(node.id, sampleRamp((tStart + tEnd) / 2, chartRamp))
      const children = node.children ?? []
      children.forEach((child, i) => {
        const s = tStart + (i / children.length) * (tEnd - tStart)
        const e = tStart + ((i + 1) / children.length) * (tEnd - tStart)
        assignColors(child, s, e)
      })
    }
    const topChildren = [...(data.children ?? [])].sort((a, b) => sumChildren(b) - sumChildren(a))
    topChildren.forEach((child, i) => {
      assignColors(child, i / topChildren.length, (i + 1) / topChildren.length)
    })
    return map
  }, [data, chartRamp])

  if (!data) {
    return <NoDataAnimation message="Aucune donnée taxonomique disponible" portee="territoire" />
  }

  const hasComparison =
    !!comparisonValueMap && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (node: ComputedNode<TaxoNode>): Omit<ChartTooltipContentProps, 'actions'> => {
    const comparisonValue = hasComparison
      ? (comparisonValueMap!.get(String(node.id)) ?? null)
      : undefined
    return {
      ...infobulleTaxon(nomNoeudTaxo(node.id, node.data)),
      color: node.color,
      value: node.value,
      unit: 'observations',
      currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
      comparison: hasComparison ? {
        value: comparisonValue as number | null,
        territoireLabel: comparisonTerritoireLabel!,
      } : undefined,
    }
  }

  return (
    <div className="h-full" style={{ position: 'relative' }} {...etiquette.racineProps}>
      <ResponsiveTreeMap
        data={data}
        identity="id"
        value="value"
        valueFormat=".0f"
        margin={resolveMargin(TREEMAP_MARGINS, mode)}
        colors={(node) => colorMap.get(String(node.id)) ?? chartRamp[0]}
        colorBy="id"
        borderWidth={2}
        borderColor={{ from: 'color', modifiers: [['darker', 0.5]] }}
        labelSkipSize={60}
        label={(node) => nomNoeudTaxo(node.id, node.data).principal}
        labelTextColor={(node) => getContrastTextColor(node.color)}
        parentLabel={(node) => (node.width < 80 ? '' : nomNoeudTaxo(node.id, node.data).principal)}
        parentLabelTextColor={(node) => getContrastTextColor(node.color)}
        layers={layers}
        // Le curseur promet ce que promet l'invite du survol (backlog-cliquables-4) : la racine, sans
        // invite, ne filtre rien au conteneur.
        onMouseEnter={(node: ComputedNode<TaxoNode>, evenement) =>
          surEntreeDatum(evenement, isFilterable && inviteDe(node.data._level) !== null)}
        onMouseLeave={(_node: ComputedNode<TaxoNode>, evenement) => surSortieDatum(evenement)}
        onClick={isFilterable
          ? (node: ComputedNode<TaxoNode>) => {
              // Le clic souris, tel quel : le conteneur en fait le filtre ET le zoom (drill-stack).
              const direct = () => onNodeSelect!({ level: node.data._level, id: node.id })
              const invite = inviteDe(node.data._level)
              const nom = nomNoeudTaxo(node.id, node.data).principal
              etiquette.surGeste({
                valeur: node.path,
                contenu: contenuDe(node),
                // Le bouton dit ce qu'il fera, comme l'invite du survol : « et zoomer » compris.
                action: invite === null
                  ? null
                  : { label: invite === 'Cliquez pour filtrer' ? `Filtrer sur ${nom}` : `Filtrer et zoomer sur ${nom}`, run: direct },
                direct,
                // La racine ne promet rien au survol : au doigt, une étiquette de lecture seule.
                lecture: invite === null,
              })
            }
          : undefined}
        tooltip={({ node }) => {
          // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
          if (etiquette.auDoigt(isFilterable)) return null
          const hintText = inviteDe(node.data._level)
          return (
            <ChartTooltipContent
              {...contenuDe(node)}
              actions={isFilterable && hintText ? [hintText] : undefined}
            />
          )
        }}
      />
    </div>
  )
}
