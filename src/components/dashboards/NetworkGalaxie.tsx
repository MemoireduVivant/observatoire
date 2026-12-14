// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ResponsiveNetwork } from '@nivo/network'
import type { CustomLayerProps } from '@nivo/network'
import { useAppStore } from '../../store/useAppStore'
import { useChartRamp } from '../../hooks/useChartRamp'
import { sampleRamp } from '../../utils/colors'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { infobulleTaxon, nomAffichableTaxon, nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
import { useDrillBack } from '../../hooks/useDrillBack'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { MULTI_FILTERS } from '@/store/reducers/filterReducer'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { HaloCercle } from './presentation/haloEtiquette'
import {
  construireGalaxie,
  libelleNoeudGalaxie,
  PREFIXE_GROUPE,
  valeursComparaisonGalaxie,
} from '@/lib/charts/construire/galaxie'

const MIN_NODE_RADIUS = 6
const MAX_NODE_RADIUS = 24

interface NetworkGalaxieProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  onDrillChange?: (parentLabel: string | null, onBack: (() => void) | null) => void
}

interface NetworkNode {
  id: string
  radius: number
  color: string
  depth: number
}

interface NetworkLink {
  source: string
  target: string
  distance: number
}

interface NetworkData {
  nodes: NetworkNode[]
  links: NetworkLink[]
}

const NETWORK_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 10, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 20, right: 10, bottom: 10, left: 10 },
}


/**
 * Série `backlog-noms-fr` (story 4, D-N1) : le nom AFFICHÉ d'un nœud. Un nœud groupe porte un groupe
 * INPN, déjà français (ressort tel quel) ; un nœud famille, son `lb_nom`, nommé en français (latin en
 * surtitre de l'infobulle). `libelleNoeudGalaxie` rend la VALEUR latine, celle que le clic filtre
 * (D-N2) : elle ne change pas.
 */
function nomNoeudGalaxie(id: string, isGroupe: boolean) {
  const valeur = libelleNoeudGalaxie(id)
  return isGroupe ? nomAffichableValeur(valeur) : nomAffichableTaxon({ rang: 'famille', latin: valeur })
}
export default function NetworkGalaxie({ codeZone, comparisonCode, currentTerritoireLabel, comparisonTerritoireLabel, onDrillChange }: NetworkGalaxieProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  useDrillBack(onDrillChange)
  const { communeData, speciesData, filters, applyFilterEvent } = useAppStore()
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })

  // Story backlog-smartphone-11 : au doigt, le premier toucher d'un nœud ouvre une étiquette au lieu
  // de filtrer ; son bouton rejoue le MÊME `applyFilterEvent`. Ses deux filtres courants, aplatis.
  const courants = useMemo(
    () => [filters.selectedGroupe, filters.selectedFamille]
      .flatMap((v) => (v == null ? [] : Array.isArray(v) ? v : [v])) as Array<string | number>,
    [filters.selectedGroupe, filters.selectedFamille],
  )
  const etiquette = useEtiquetteTactile(courants)
  const { auDoigt, surGeste, valeurEtiquetee } = etiquette
  // Halo du nœud étiqueté, au tableau de bord seulement.
  const layers = useMemo(() => {
    if (mode !== 'dashboard' || valeurEtiquetee === null) return ['links', 'nodes', 'annotations']
    const HaloEtiquette = ({ nodes }: CustomLayerProps<NetworkNode, { source: string; target: string }>) => {
      const cible = nodes.find((n) => n.id === String(valeurEtiquetee))
      return cible ? <HaloCercle cx={cible.x} cy={cible.y} r={cible.size / 2} /> : null
    }
    return ['links', 'nodes', HaloEtiquette, 'annotations']
  }, [mode, valeurEtiquetee])

  // Map nodeId → nb_obs total pour le territoire comparé (lookup O(1) dans le tooltip miroir).
  // Cap top-MAX_FAMILLES_GALAXIE symétrique au courant : sans ce cap, le label miroir
  // `noValueLabel='Hors périmètre'` (story backlog-comparison-noValueLabel-topN-v010) se
  // déclencherait pile sur les vrais zéros — sémantique inversée. Avec le cap, une famille hors
  // top-N du miroir renvoie null → "Hors périmètre" (correct). Clés : les ids des nœuds.
  const comparisonValueMap = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || !communeData || !speciesData) return new Map()
    const compCommune = communeData.get(comparisonCode)
    if (!compCommune) return new Map()
    return valeursComparaisonGalaxie(compCommune.observations, speciesData, filters)
  }, [comparisonCode, communeData, speciesData, filters])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setContainerSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // P3 (code review 2026-05-03) : networkData + nodeValueMap dérivés purs en useMemo unique.
  // Nœuds, liens et valeurs viennent du constructeur partagé avec la Vue tableau (story
  // backlog-vue-tableau-4, D4-1 et D4-4) ; le conteneur n'y ajoute que couleurs et rayons.
  const { networkData, nodeValueMap } = useMemo<{ networkData: NetworkData | null; nodeValueMap: Map<string, number> }>(() => {
    if (!communeData || !speciesData || !codeZone) return { networkData: null, nodeValueMap: new Map() }
    const commune = communeData.get(codeZone)
    if (!commune) return { networkData: null, nodeValueMap: new Map() }
    const galaxie = construireGalaxie(commune.observations, speciesData, filters)
    if (!galaxie) return { networkData: null, nodeValueMap: new Map() }

    const familles = galaxie.nodes.filter((n) => n.depth === 1)
    const groupesList = galaxie.nodes.filter((n) => n.depth === 0).map((n) => n.groupe)
    const nGroups = groupesList.length

    // Normaliser les radii entre MIN et MAX (familles par observations décroissantes)
    const maxObs = familles[0].nbObs
    const minObs = familles[familles.length - 1].nbObs
    const normalizeRadius = (nb: number): number => {
      if (maxObs === minObs) return (MIN_NODE_RADIUS + MAX_NODE_RADIUS) / 2
      return MIN_NODE_RADIUS + ((nb - minObs) / (maxObs - minObs)) * (MAX_NODE_RADIUS - MIN_NODE_RADIUS)
    }

    // Couleur nœud par famille : chaque groupe occupe 1/nGroups de la rampe
    // le nœud groupe = milieu de sa tranche
    const couleurs = new Map<string, string>()
    groupesList.forEach((groupe, gi) => {
      const tStart = gi / nGroups
      const tEnd = (gi + 1) / nGroups
      couleurs.set(`${PREFIXE_GROUPE}${groupe}`, sampleRamp((tStart + tEnd) / 2, chartRamp))
      const duGroupe = familles.filter((f) => f.groupe === groupe)
      duGroupe.forEach((f, fi) => {
        const t = duGroupe.length === 1
          ? (tStart + tEnd) / 2
          : tStart + (fi / (duGroupe.length - 1)) * (tEnd - tStart)
        couleurs.set(f.id, sampleRamp(t, chartRamp))
      })
    })

    const nodes: NetworkNode[] = galaxie.nodes.map((n) => ({
      ...n,
      radius: n.depth === 0 ? MAX_NODE_RADIUS + 4 : normalizeRadius(n.nbObs),
      color: couleurs.get(n.id) || chartRamp[0],
    }))
    const links: NetworkLink[] = galaxie.links.map((l) => ({ ...l, distance: 80 }))
    const valueMap = new Map(galaxie.nodes.map((n) => [n.id, n.nbObs]))

    return { networkData: { nodes, links }, nodeValueMap: valueMap }
  }, [communeData, speciesData, codeZone, filters, chartRamp])

  if (!networkData) {
    return <NoDataAnimation message="Aucune donnée disponible" />
  }

  const w = containerSize.width > 0 ? containerSize.width : 500
  const h = containerSize.height > 0 ? containerSize.height : 400
  const nNodes = (networkData?.nodes.length ?? 10)
  const linkDistance = Math.max(40, Math.min(70, Math.min(w, h) / Math.sqrt(nNodes)))
  const repulsivity = Math.max(3, linkDistance / 18)

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <div ref={containerRef} className="h-full overflow-hidden">
      <ResponsiveNetwork
        data={networkData}
        margin={resolveMargin(NETWORK_MARGINS, mode)}
        linkDistance={linkDistance}
        centeringStrength={0.6}
        repulsivity={repulsivity}
        iterations={120}
        nodeSize={(node) => (node as unknown as NetworkNode).radius ?? 8}
        activeNodeSize={(node) => ((node as unknown as NetworkNode).radius ?? 8) * 1.3}
        inactiveNodeSize={(node) => ((node as unknown as NetworkNode).radius ?? 8) * 0.8}
        nodeColor={(node) => (node as unknown as NetworkNode).color ?? chartRamp[0]}
        nodeBorderWidth={1}
        nodeBorderColor={{ from: 'color', modifiers: [['darker', 0.6]] }}
        linkThickness={1}
        linkBlendMode="multiply"
        motionConfig="wobbly"
        layers={layers as never}
        nodeTooltip={({ node }) => {
          // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
          if (auDoigt()) return <></>
          const n = node as unknown as NetworkNode
          const isGroupe = n.id.startsWith(PREFIXE_GROUPE)
          const nom = infobulleTaxon(nomNoeudGalaxie(n.id, isGroupe))
          const nodeColor = n.color ?? chartRamp[0]
          const value = nodeValueMap.get(n.id) ?? 0
          const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel
          const comparisonValue = hasComparison ? (comparisonValueMap.get(n.id) ?? null) : undefined
          return (
            <ChartTooltipContent
              {...nom}
              color={nodeColor}
              value={value}
              unit="observations"
              context={{ key: 'Type', value: isGroupe ? 'Groupe taxonomique' : 'Famille' }}
              actions={[isGroupe ? 'Cliquez pour filtrer par groupe' : 'Cliquez pour filtrer par famille']}
              currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
              comparison={hasComparison ? {
                value: comparisonValue as number | null,
                territoireLabel: comparisonTerritoireLabel!,
                noValueLabel: 'Hors périmètre',
              } : undefined}
            />
          )
        }}
        // Tout astre filtre (groupe ou famille) : le curseur le dit (backlog-cliquables-4).
        onMouseEnter={(_node, evenement) => surEntreeDatum(evenement, true)}
        onMouseLeave={(_node, evenement) => surSortieDatum(evenement)}
        onClick={(node) => {
          const n = node as unknown as NetworkNode
          const isGroupe = n.id.startsWith(PREFIXE_GROUPE)
          const valeur = libelleNoeudGalaxie(n.id)
          const filterKey = isGroupe ? 'selectedGroupe' : 'selectedFamille'
          // D3 : le bouton rejoue CET appel, à l'identique (`applyFilterEvent`, `docs/store-reference.md`).
          const geste = () => applyFilterEvent({ filterKey, value: valeur, source: 'NetworkGalaxie' })
          const nom = nomNoeudGalaxie(n.id, isGroupe)
          surGeste({
            valeur: n.id,
            contenu: {
              ...infobulleTaxon(nom),
              color: n.color ?? chartRamp[0],
              value: nodeValueMap.get(n.id) ?? 0,
              unit: 'observations',
              context: { key: 'Type', value: isGroupe ? 'Groupe taxonomique' : 'Famille' },
            },
            action: actionDeGeste({
              valeur,
              libelle: nom.principal,
              courant: filters[filterKey] as string | string[] | null,
              multiple: MULTI_FILTERS.includes(filterKey),
              rejouer: geste,
            }),
            direct: geste,
          })
        }}
      />
    </div>
    </div>
  )
}
