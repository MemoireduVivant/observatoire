// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du sunburst taxonomique (story 16-6, T3).
 * Extraite de `SunburstTaxonomique` côté territoire — **rendu identique**, découplée du
 * store. Reçoit l'arbre Nivo `SunburstNode` **déjà construit** (rollup ascendance, garde
 * A.12 levée par 16-3 — cf. `buildTaxoHierarchy`).
 *
 * Le sunburst n'est cliquable qu'aux **profondeurs 3 (ordre) et 4 (famille)** — ces deux
 * dimensions sont dans l'union neutre `ChartSelection`. Conserve `useChartRamp`/
 * `useChartRenderMode`. N'importe AUCUN `useAppStore`/`applyFilterEvent`.
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un arc ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME geste que le clic souris
 * (pour une famille sans ordre actif : l'ordre parent puis la famille, dans cet ordre). Un arc qui
 * ne filtre pas ouvre une étiquette de lecture seule. Souris et clavier : inchangés. Un halo suit
 * le contour de l'arc étiqueté.
 */

import { useMemo } from 'react'
import { ResponsiveSunburst } from '@nivo/sunburst'
import type { SunburstCustomLayerProps, SunburstLayer } from '@nivo/sunburst'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableTaxon, nomAffichableValeur, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'
import { TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { HaloTrace } from './haloEtiquette'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ChartSelection } from './types'

type Actif = string | number | Array<string | number> | null

const enListe = (v: Actif): Array<string | number> => (v === null ? [] : Array.isArray(v) ? v : [v])

/**
 * Couleur déterministe stable pour un label, décalée par `offset` (évite parent/enfant
 * iso-teinte). Fallback utilisé quand le nœud n'embarque pas de `color` (chemin fiche :
 * `buildTaxoHierarchy` ne colore pas ; le territoire passe des nœuds déjà colorés).
 */
function pickColor(label: string, offset: number, palette: string[]): string {
  if (palette.length === 0) return '#2d5016'
  let hash = offset * 17
  for (let i = 0; i < label.length; i++) {
    hash = (Math.imul(31, hash) + label.charCodeAt(i)) | 0
  }
  return palette[(Math.abs(hash) * 5) % palette.length]
}

export interface SunburstNode {
  id: string
  value?: number
  color?: string
  children?: SunburstNode[]
  /** Niveau sémantique du nœud (fiche via `buildTaxoHierarchy`, territoire depuis `backlog-vue-tableau-6`). */
  level?: string
  /** Champs de la TABLE, ignorés du rendu (story `backlog-vue-tableau-6`, D6-3) : voir `TaxoNode`. */
  nbEspeces?: number
  nomVern?: string
  regroupe?: boolean
}

const estRangSupra = (level: string | undefined): level is TaxonRangSupra =>
  (TAXON_RANGS_SUPRA as readonly string[]).includes(level ?? '')

/**
 * Série `backlog-noms-fr` (story 4, D4-1) : le nom AFFICHÉ d'un arc. Rang supra : son nom français
 * (« Oiseaux »), latin en second ; feuille espèce de la fiche : `nomFrancaisEspece` (« Citron »), le
 * `cd_ref` lu dans le suffixe d'id `|#<cd_ref>` (`leafScopedId`), latin en italique, seul sans nom.
 * Le filet « Autres » (feuille espèce `regroupe`) n'est pas un taxon. L'`id` composé et le clic
 * restent latins (D-N2).
 */
function nomArc(id: string, data: SunburstNode | undefined): NomAffichable {
  const latin = id.split('|')[0]
  const level = data?.level
  if (level === 'espece') {
    if (data?.regroupe) return { principal: latin, secondaire: null, nature: 'latin', italique: false }
    const cdRef = /\|#([^|]+)$/.exec(id)?.[1]
    return nomAffichableTaxon({ rang: 'espece', latin, nomVern: data?.nomVern, cdRef: cdRef ? Number(cdRef) : null })
  }
  return nomAffichableValeur(latin, estRangSupra(level) ? level : null)
}

/**
 * La dimension que filtre un arc, `null` s'il ne filtre rien : le prédicat du clic, que le curseur
 * lit aussi (backlog-cliquables-4). Niveau sémantique si présent (chemin fiche, arbre 6 niveaux avec
 * phylum) ; repli sur la profondeur pour le chemin territoire (arbre 4 niveaux sans phylum :
 * root→règne→classe→ordre(depth 3)→famille(depth 4)).
 */
function dimDeLArc(node: { depth: number; data: unknown }): 'ordre' | 'famille' | null {
  const nodeLevel = (node.data as SunburstNode | undefined)?.level
  if (nodeLevel ? nodeLevel === 'ordre' : node.depth === 3) return 'ordre'
  if (nodeLevel ? nodeLevel === 'famille' : node.depth === 4) return 'famille'
  return null
}

/** Couche `@nivo/sunburst` : le contour de l'arc étiqueté, dans le repère des arcs (le centre). */
function coucheHaloArc(valeur: string | number): SunburstLayer<SunburstNode> {
  return function HaloEtiquette({ nodes, arcGenerator, centerX, centerY }: SunburstCustomLayerProps<SunburstNode>) {
    const cible = nodes.find((n) => String(n.id) === String(valeur))
    const d = cible ? arcGenerator(cible.arc) : null
    if (!d) return null
    return <HaloTrace d={d} transform={`translate(${centerX},${centerY})`} />
  }
}

export const SUNBURST_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 30, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 20, right: 10, bottom: 10, left: 10 },
}

export interface SunburstTaxonomiquePresentationProps {
  /** Arbre Nivo `regne → classe → ordre → famille` (ids composés `label|parent|...`). */
  data: SunburstNode | null
  /**
   * Geste émis au clic. Profondeur 3 → `{dim:'ordre'}` ; profondeur 4 → `{dim:'famille'}`
   * (+ `{dim:'ordre'}` parent si aucun ordre actif, fidèle au territoire). `noop` par défaut.
   */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage / `isFiltered` tooltip : ordre(s) sélectionné(s). */
  activeOrdre?: string | number | Array<string | number> | null
  /** Surlignage / `isFiltered` tooltip : famille(s) sélectionnée(s). */
  activeFamille?: string | number | Array<string | number> | null
  /** Valeurs agrégées du territoire comparé par `nodeId` (tooltip miroir). */
  comparisonNodeValues?: Map<string, number>
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function SunburstTaxonomiquePresentation({
  data,
  onSelect,
  activeOrdre = null,
  activeFamille = null,
  comparisonNodeValues,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: SunburstTaxonomiquePresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  const estMultiple = useDimensionEstMultiple()
  // Deux dimensions filtrent ici : l'étiquette se ferme quand l'une OU l'autre change.
  const etiquette = useEtiquetteTactile([...enListe(activeOrdre), ...enListe(activeFamille)])
  const valeurEtiquetee = etiquette.valeurEtiquetee
  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo<SunburstLayer<SunburstNode>[]>(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['arcs', 'arcLabels', coucheHaloArc(valeurEtiquetee)]
      : ['arcs', 'arcLabels'],
    [mode, valeurEtiquetee],
  )

  if (!data) {
    return <NoDataAnimation message="Aucune donnée taxonomique disponible" />
  }

  const hasComparison =
    !!comparisonNodeValues && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (id: string | number, value: number | undefined, color: string, data?: SunburstNode): Omit<ChartTooltipContentProps, 'actions'> => {
    const label = String(id).split('|')[0]
    const isNodeFiltered =
      isValueInFilter(activeOrdre, label) || isValueInFilter(activeFamille, label)
    const comparisonValue = hasComparison
      ? (comparisonNodeValues!.get(String(id)) ?? null)
      : undefined
    return {
      ...infobulleTaxon(nomArc(String(id), data)),
      color,
      value: value ?? 0,
      unit: 'observation(s)',
      isFiltered: isNodeFiltered,
      currentTerritoireLabel: hasComparison ? currentTerritoireLabel : undefined,
      comparison: hasComparison ? {
        value: comparisonValue as number | null,
        territoireLabel: comparisonTerritoireLabel!,
      } : undefined,
    }
  }

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveSunburst
      data={data}
      margin={resolveMargin(SUNBURST_MARGINS, mode)}
      id="id"
      value="value"
      cornerRadius={2}
      borderWidth={1}
      borderColor={{ theme: 'background' }}
      inheritColorFromParent={false}
      colors={(node) => {
        const d = node.data as SunburstNode
        if (d.color) return d.color
        // Chemin fiche : nœud non coloré → teinte stable par profondeur + label.
        const label = String(node.id).split('|')[0]
        return pickColor(label, node.depth ?? 0, chartRamp)
      }}
      animate={true}
      motionConfig="gentle"
      layers={layers}
      // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : un arc ordre ou famille.
      onMouseEnter={(node, evenement) => surEntreeDatum(evenement, isFilterable && dimDeLArc(node) !== null)}
      onMouseLeave={(_node, evenement) => surSortieDatum(evenement)}
      onClick={isFilterable
        ? (node) => {
            const rawId = node.id as string
            const label = rawId.split('|')[0]
            const isOrdre = dimDeLArc(node) === 'ordre'
            const isFamille = dimDeLArc(node) === 'famille'
            // Le clic souris, tel quel (deux `onSelect` pour une famille sans ordre actif).
            const direct = () => {
              if (isOrdre) {
                onSelect!({ dim: 'ordre', value: label })
              } else if (isFamille) {
                const ordreLabel = rawId.split('|')[1]
                if (!activeOrdre && ordreLabel) {
                  onSelect!({ dim: 'ordre', value: ordreLabel })
                }
                onSelect!({ dim: 'famille', value: label })
              }
            }
            // Le libellé suit la dimension touchée ; l'ordre parent posé avec une famille n'y est
            // pas nommé : il découle de la famille et ne restreint rien de plus.
            const dim = dimDeLArc(node)
            etiquette.surGeste({
              // L'id composé (`label|parent|…`) : unique dans l'arbre, il repère l'arc du halo.
              valeur: rawId,
              contenu: contenuDe(rawId, node.value, node.color, node.data as SunburstNode | undefined),
              action: dim === null
                ? null
                : actionDeGeste({
                    valeur: label,
                    libelle: nomArc(rawId, node.data as SunburstNode | undefined).principal,
                    courant: dim === 'ordre' ? activeOrdre : activeFamille,
                    multiple: estMultiple(dim),
                    rejouer: direct,
                  }),
              direct,
              // Un arc ni ordre ni famille ne filtre pas : au doigt, une étiquette de lecture seule.
              lecture: dim === null,
            })
          }
        : undefined}
      tooltip={({ id, value, color, data: noeud }) => {
        // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
        // (Fragment vide plutôt que `null` : le type de tooltip du sunburst exige un élément.)
        if (etiquette.auDoigt(isFilterable)) return <></>
        return (
          <ChartTooltipContent
            {...contenuDe(id, value, color, noeud as SunburstNode | undefined)}
            actions={isFilterable ? ['Cliquez pour filtrer par groupe taxonomique'] : undefined}
          />
        )
      }}
    />
    </div>
  )
}
