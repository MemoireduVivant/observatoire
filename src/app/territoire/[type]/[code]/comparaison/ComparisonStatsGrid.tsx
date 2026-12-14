// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useMemo, type ComponentType, type ReactElement, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import type { ColonneLr } from '@/lib/colonnesLr'
import { STATS_REGISTRY, type StatDefinition } from '@/lib/statsRegistry'
import { CHART_HEIGHT_REF, chartHeightStyle } from '@/lib/chartHeights'
import { STAT_ICON_REGISTRY } from '@/lib/statIconRegistry'
import { resolveStatDisplay, type AdminStatsOverrides } from '@/lib/statDisplayResolver'
import { useAppStore } from '@/store/useAppStore'
import { useClesAfficheesTerritoire } from '@/hooks/useGroupesAffichesTerritoire'
import {
  isComparisonGridStat,
  isComparisonTableStat,
  deriveListStatOrder,
} from '@/lib/comparisonStatsFilters'
import SpeciesTable from '@/components/SpeciesTable'
import MobileScrollContainer from '@/components/MobileScrollContainer'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'

// Dynamic imports — colocalisés ici (anciennement TerritoireComparisonClient.tsx) pour permettre
// au parent de descendre sous 500 LOC (R3-bis Phase E).
const GroupBubble = dynamic(() => import('@/components/dashboards/GroupBubble'), { ssr: false })
const PhenoLine = dynamic(() => import('@/components/dashboards/PhenoLine'), { ssr: false })
const RedListBar = dynamic(() => import('@/components/dashboards/RedListBar'), { ssr: false })
const StatusTreemap = dynamic(() => import('@/components/dashboards/StatusTreemap'), { ssr: false })
const GroupsEvolutionStream = dynamic(() => import('@/components/dashboards/GroupsEvolutionStream'), { ssr: false })
const ObservationsAnnuellesBar = dynamic(() => import('@/components/dashboards/ObservationsAnnuellesBar'), { ssr: false })
const BumpFamilles = dynamic(() => import('@/components/dashboards/BumpFamilles'), { ssr: false })
const AreaBumpFamilles = dynamic(() => import('@/components/dashboards/AreaBumpFamilles'), { ssr: false })
const CalendarObservations = dynamic(() => import('@/components/dashboards/CalendarObservations'), { ssr: false })
const FunnelFraicheur = dynamic(() => import('@/components/dashboards/FunnelFraicheur'), { ssr: false })
const SankeyGroupesStatuts = dynamic(() => import('@/components/dashboards/SankeyGroupesStatuts'), { ssr: false })
const MarimekkoGroupesStatuts = dynamic(() => import('@/components/dashboards/MarimekkoGroupesStatuts'), { ssr: false })
const RadialBarPhenologie = dynamic(() => import('@/components/dashboards/RadialBarPhenologie'), { ssr: false })
const PieGroupes = dynamic(() => import('@/components/dashboards/PieGroupes'), { ssr: false })
const TreeTaxonomique = dynamic(() => import('@/components/dashboards/TreeTaxonomique'), { ssr: false })
const AccumulationCurve = dynamic(() => import('@/components/dashboards/AccumulationCurve'), { ssr: false })
const EffortRichesseLine = dynamic(() => import('@/components/dashboards/EffortRichesseLine'), { ssr: false })
const TopEspecesBar = dynamic(() => import('@/components/dashboards/TopEspecesBar'), { ssr: false })
const DecouvertesAnnuellesBar = dynamic(() => import('@/components/dashboards/DecouvertesAnnuellesBar'), { ssr: false })
const KpiCards = dynamic(() => import('@/components/dashboards/KpiCards'), { ssr: false })
const ListePatrimoniale = dynamic(() => import('@/components/ListePatrimoniale'), { ssr: false })
const ScatterRichesseAbondance = dynamic(() => import('@/components/dashboards/ScatterRichesseAbondance'), { ssr: false })
const NetworkGalaxie = dynamic(() => import('@/components/dashboards/NetworkGalaxie'), { ssr: false })
const HeatmapMoisGroupe = dynamic(() => import('@/components/dashboards/HeatmapMoisGroupe'), { ssr: false })
const SunburstTaxonomique = dynamic(() => import('@/components/dashboards/SunburstTaxonomique'), { ssr: false })
const ChordGroupesStatuts = dynamic(() => import('@/components/dashboards/ChordGroupesStatuts'), { ssr: false })
const ParallelCoordinatesFamilles = dynamic(() => import('@/components/dashboards/ParallelCoordinatesFamilles'), { ssr: false })
const WaffleStatutsConservation = dynamic(() => import('@/components/dashboards/WaffleStatutsConservation'), { ssr: false })
const TreemapTaxonomique = dynamic(() => import('@/components/dashboards/TreemapTaxonomique'), { ssr: false })
const RichesseAnnuelleBar = dynamic(() => import('@/components/dashboards/RichesseAnnuelleBar'), { ssr: false })
const BumpStatutsLR = dynamic(() => import('@/components/dashboards/BumpStatutsLR'), { ssr: false })
const RadarComparaison = dynamic(() => import('@/components/dashboards/RadarComparaison'), { ssr: false })
const SwarmplotEspeces = dynamic(() => import('@/components/dashboards/SwarmplotEspeces'), { ssr: false })

// Module-scope dispatch maps — éviter ré-allocation par render (AC2 R3 + AC6 R3-bis)
// fromHref est consommé par SpeciesTable (Story 8-2) et ListePatrimoniale (Story 8-3).
// Cast : SpeciesTable/ListePatrimoniale acceptent aussi `actionsSlot?: ReactNode` (non
// utilisé dans la grille comparaison), donc on étend la signature dispatch pour rester aligné.
// `colonnesLr` (story backlog-liste-patrimoniale-colonnes-lr, AC6) : lu par ListePatrimoniale, ignoré
// par SpeciesTable. Même liste que la page territoire, résolue par la page serveur.
type DispatchTableProps = { codeZone: string; noCard?: boolean; fromHref?: string | null; colonnesLr?: readonly ColonneLr[] }
const TABLE_COMPONENT_MAP: Record<string, ComponentType<DispatchTableProps>> = {
  listeEspeces: SpeciesTable as unknown as ComponentType<DispatchTableProps>,
  listePatrimoniale: ListePatrimoniale as unknown as ComponentType<DispatchTableProps>,
}

// AC6 R3-bis : symétrique TABLE_COMPONENT_MAP pour kind: 'kpi'.
// Élimine le special-case `if (stat.key === 'kpiCards')` ; toute future entrée kind:'kpi'
// (ex. kpiAlerts) sera prise en charge par lookup en ajoutant son entrée ici.
const KPI_COMPONENT_MAP: Record<string, ComponentType<{ codeZone: string }>> = {
  kpiCards: KpiCards,
}

// Hauteur DÉRIVÉE de la source unique `CHART_HEIGHT_REF` (story prep-postepic16-2, dédup des
// ex-maps inline). Côté comparaison la hauteur est FIXE (`height`, classe constante
// `COMPARISON_HEIGHT_CLASS`) ; px portés par variables CSS inline. Clé absente du REF → `h-80` (320).
// ⚠️ Anomalie #2 conservée à l'identique : `treeTaxo` utilise `min-height` (seul `min-h-` parmi les
// `h-` de cette grille) → `COMPARISON_MINH_CLASS` ciblé pour un rendu byte-identique (non-régression).
const COMPARISON_HEIGHT_CLASS = '[height:var(--ch-base)] sm:[height:var(--ch-sm)]'
const COMPARISON_MINH_CLASS = '[min-height:var(--ch-base)] sm:[min-height:var(--ch-sm)]'
const COMPARISON_MINH_KEYS = new Set(['treeTaxo'])

export type ComparisonComponentMap = Partial<Record<string, ReactElement>>

export function buildComparisonComponentMap(
  code: string,
  compCode?: string,
  currentLabel?: string,
  compLabel?: string
): ComparisonComponentMap {
  return {
    GroupBubble: <GroupBubble codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    PhenoLine: <PhenoLine codeZone={code} />,
    RedListBar: <RedListBar codeZone={code} />,
    StatusTreemap: <StatusTreemap codeZone={code} />,
    GroupsEvolutionStream: <GroupsEvolutionStream codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    ObservationsAnnuellesBar: <ObservationsAnnuellesBar codeZone={code} />,
    BumpFamilles: <BumpFamilles codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    AreaBumpFamilles: <AreaBumpFamilles codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    CalendarObservations: <CalendarObservations codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    FunnelFraicheur: <FunnelFraicheur codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    SankeyGroupesStatuts: <SankeyGroupesStatuts codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    MarimekkoGroupesStatuts: <MarimekkoGroupesStatuts codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    RadialBarPhenologie: <RadialBarPhenologie codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    PieGroupes: <PieGroupes codeZone={code} />,
    TreeTaxonomique: <TreeTaxonomique codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    AccumulationCurve: <AccumulationCurve codeZone={code} />,
    EffortRichesseLine: <EffortRichesseLine codeZone={code} />,
    TopEspecesBar: <TopEspecesBar codeZone={code} />,
    DecouvertesAnnuellesBar: <DecouvertesAnnuellesBar codeZone={code} />,
    ScatterRichesseAbondance: <ScatterRichesseAbondance codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    NetworkGalaxie: <NetworkGalaxie codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    HeatmapMoisGroupe: <HeatmapMoisGroupe codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    SunburstTaxonomique: (
      <SunburstTaxonomique
        codeZone={code}
        comparisonCode={compCode}
        currentTerritoireLabel={currentLabel}
        comparisonTerritoireLabel={compLabel}
      />
    ),
    ChordGroupesStatuts: <ChordGroupesStatuts codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    ParallelCoordinatesFamilles: <ParallelCoordinatesFamilles codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    WaffleStatutsConservation: <WaffleStatutsConservation codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    TreemapTaxonomique: <TreemapTaxonomique codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    RichesseAnnuelleBar: <RichesseAnnuelleBar codeZone={code} />,
    BumpStatutsLR: <BumpStatutsLR codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    RadarComparaison: <RadarComparaison codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
    SwarmplotEspeces: <SwarmplotEspeces codeZone={code} comparisonCode={compCode} currentTerritoireLabel={currentLabel} comparisonTerritoireLabel={compLabel} />,
  }
}

interface RenderStatOptions {
  stat: StatDefinition
  code: string
  nom: string
  componentMap: ComparisonComponentMap
  adminStatsOverrides: AdminStatsOverrides
  /** 'simple' = key=stat.key (desktop côte-à-côte sans collision) ; 'composite' = key=stat.key-code (mobile interleaved) */
  keyMode?: 'simple' | 'composite'
  /** Contexte de retour pour les liens FicheTaxonLink dans les tables (ex. /territoire/com/80021) */
  fromHref?: string | null
  /** Colonnes de Listes rouges du tableau patrimonial (AC6), transmises à la table. */
  colonnesLr?: readonly ColonneLr[]
}

/**
 * Dispatch unique post-R3-bis : switch exhaustif TypeScript sur stat.kind (AC9).
 * Ajout d'une 5e valeur kind sans propagation → compile error sur `_exhaustive: never`.
 *
 * `nom` vide ('') = pas de séparateur ` — nom` ajouté (cas desktop : header global au-dessus de la grille).
 * `nom` non-vide = séparateur affiché (cas mobile interleaved : chaque carte étiquetée avec son territoire).
 */
function renderStatCard(opts: RenderStatOptions): ReactNode {
  const node = renderStatCardInner(opts)
  if (node === null) return null
  // R7 AC1 : wrapper chaque carte non-null dans <DashboardErrorBoundary> pour
  // isoler un crash dashboard du reste de la grille de comparaison.
  return (
    <DashboardErrorBoundary key={`eb-${opts.stat.key}-${opts.code}`} statKey={opts.stat.key}>
      {node}
    </DashboardErrorBoundary>
  )
}

function renderStatCardInner({ stat, code, nom, componentMap, adminStatsOverrides, keyMode = 'simple', fromHref, colonnesLr }: RenderStatOptions): ReactNode {
  const cardKey = keyMode === 'composite' ? `${stat.key}-${code}` : stat.key
  const headerLabel = nom ? ` — ${nom}` : ''

  switch (stat.kind) {
    case 'table': {
      const TableComponent = Object.prototype.hasOwnProperty.call(TABLE_COMPONENT_MAP, stat.key)
        ? TABLE_COMPONENT_MAP[stat.key]
        : undefined
      if (!TableComponent) {
        // console.error survit à scripts/remove-debug-logs.js (vs console.warn).
        if (process.env.NODE_ENV !== 'production') {
          console.error(
            `[ComparisonStatsGrid] missing TABLE_COMPONENT_MAP entry for kind:'table' stat "${stat.key}" — card will not render. Add the component mapping in ComparisonStatsGrid.tsx.`
          )
        }
        return null
      }
      const { title: displayTitle, iconKey } = resolveStatDisplay(stat, adminStatsOverrides)
      const IconComponent = STAT_ICON_REGISTRY[iconKey]
      return (
        <div key={cardKey} className="modern-card shadow-xl fade-in-up flex flex-col">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2 p-4 pb-0">
            {IconComponent && <span className="desktop-only-inline-flex"><IconComponent size={18} color="var(--color-accent-ink-site)" /></span>}
            <span className="text-gradient">{displayTitle}{headerLabel}</span>
          </h3>
          <div className="p-4 flex-1"><TableComponent codeZone={code} noCard={true} fromHref={fromHref ?? undefined} colonnesLr={colonnesLr} /></div>
        </div>
      )
    }
    case 'kpi': {
      const KpiComponent = Object.prototype.hasOwnProperty.call(KPI_COMPONENT_MAP, stat.key)
        ? KPI_COMPONENT_MAP[stat.key]
        : undefined
      if (!KpiComponent) {
        if (process.env.NODE_ENV !== 'production') {
          console.error(
            `[ComparisonStatsGrid] missing KPI_COMPONENT_MAP entry for kind:'kpi' stat "${stat.key}" — card will not render. Add the component mapping in ComparisonStatsGrid.tsx.`
          )
        }
        return null
      }
      return <KpiComponent key={cardKey} codeZone={code} />
    }
    case 'chart': {
      const element = stat.component ? componentMap[stat.component] : null
      if (!element) return null
      const { title: displayTitle, iconKey } = resolveStatDisplay(stat, adminStatsOverrides)
      const IconComponent = STAT_ICON_REGISTRY[iconKey]
      const refHeight = CHART_HEIGHT_REF[stat.key]
      const heightClass = refHeight
        ? (COMPARISON_MINH_KEYS.has(stat.key) ? COMPARISON_MINH_CLASS : COMPARISON_HEIGHT_CLASS)
        : 'h-80'
      const heightStyle = refHeight ? chartHeightStyle(refHeight, 'ch') : undefined
      return (
        <div key={cardKey} className="modern-card shadow-xl fade-in-up">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2 p-4 pb-0">
            {IconComponent && <span className="desktop-only-inline-flex"><IconComponent size={18} color="var(--color-accent-ink-site)" /></span>}
            <span className="text-gradient">{displayTitle}{headerLabel}</span>
          </h3>
          <div className={`${heightClass} p-4`} style={heightStyle}>
            <MobileScrollContainer minWidth={stat.mobileMinWidth} syncGroup={stat.mobileMinWidth ? `comparison-${stat.key}` : undefined}>
              {element}
            </MobileScrollContainer>
          </div>
        </div>
      )
    }
    case 'map': {
      // R3-bis AC5 Solution A : kind 'map' (cartePointages) rendu via <ObsMap> dans
      // TerritoirePageClient, jamais dans la grille comparaison. Renvoie null silencieusement.
      return null
    }
    default: {
      // Garde compile-time : ajouter une 5e valeur à l'union `kind` sans propager au switch
      // produit `Type 'string' is not assignable to type 'never'` ici (TS strict).
      // Garde runtime : si une valeur runtime hors-union arrive (cast, JSON, fixture admin),
      // on ne crash PAS le rendu — sans error boundary dans ce sous-arbre, un throw efface
      // toute la grille de comparaison. On warn en dev et on ignore silencieusement la carte.
      const _exhaustive: never = stat.kind
      if (process.env.NODE_ENV !== 'production') {
        console.error(`[ComparisonStatsGrid] unhandled stat kind at runtime: ${String(_exhaustive)} (key="${stat.key}")`)
      }
      return null
    }
  }
}

/**
 * Hook : retourne les stats kind 'table' visibles, ordonnées via tableOrder (AC7).
 * Remplace l'ancien `LIST_STAT_ORDER = ['listeEspeces', 'listePatrimoniale']` hardcodé.
 */
export function useComparisonListStatsOrdered(): StatDefinition[] {
  const visibleStats = useAppStore(s => s.visibleStats)
  return useMemo(() => {
    const order = deriveListStatOrder(STATS_REGISTRY)
    return order
      .map(key => STATS_REGISTRY.find(s => s.key === key))
      .filter((s): s is StatDefinition => s !== undefined && isComparisonTableStat(s, visibleStats))
  }, [visibleStats])
}

/**
 * Rendu d'une carte de liste (kind 'table') — utilisé en bas de la grille de comparaison
 * et en mobile dans le flux interleaved.
 */
export function ComparisonListCard({ code, nom, stat, fromHref, colonnesLr }: {
  code: string
  nom: string
  stat: StatDefinition
  fromHref?: string | null
  /** Requise : `[]` sans réglage. Un site d'appel qui l'oublierait ne compilerait pas (AC6). */
  colonnesLr: readonly ColonneLr[]
}): ReactElement | null {
  const adminStatsOverrides = useAppStore(s => s.adminStatsOverrides)
  // keyMode 'composite' : la liste est rendue 2× (codeBase + selectedCode) côte-à-côte ; chaque
  // div parent React exige une key distincte pour éviter le warning de duplicate keys.
  const node = renderStatCard({
    stat,
    code,
    nom,
    componentMap: {},
    adminStatsOverrides,
    keyMode: 'composite',
    fromHref,
    colonnesLr,
  })
  return (node as ReactElement | null) ?? null
}

/**
 * Rend la grille de charts (chart + kpi via dispatch) pour un code unique.
 * Filtre exclu : kind 'table' (rendu séparément en bas) et kind 'map' (rendu via <ObsMap> ailleurs).
 */
export function ComparisonChartsForCode({ code, nom, compCode, currentLabel, compLabel }: {
  code: string
  nom: string
  compCode?: string
  currentLabel?: string
  compLabel?: string
}): ReactElement {
  // Story `backlog-sommaire-11b` (AC4) : l'ordre AFFICHÉ (groupes du hook, aplatis, sans titres),
  // jamais `statsOrder` brut : la colonne suit la page territoire.
  const ordreAffiche = useClesAfficheesTerritoire()
  const visibleStats = useAppStore(s => s.visibleStats)
  const adminStatsOverrides = useAppStore(s => s.adminStatsOverrides)

  const componentMap = useMemo(
    () => buildComparisonComponentMap(code, compCode, currentLabel, compLabel),
    [code, compCode, currentLabel, compLabel]
  )

  const orderedStats = useMemo(() => {
    return ordreAffiche
      .map(key => STATS_REGISTRY.find(s => s.key === key))
      .filter((s): s is StatDefinition => s !== undefined && isComparisonGridStat(s, visibleStats))
  }, [ordreAffiche, visibleStats])

  return (
    <>
      {orderedStats.map(stat => renderStatCard({
        stat,
        code,
        nom,
        componentMap,
        adminStatsOverrides,
        keyMode: 'simple',
      }))}
    </>
  )
}

/**
 * Rendu d'une carte unique pour le mode mobile interleaved (base/comparaison alternés).
 * Utilise keyMode 'composite' (key namespacée par code). Le séparateur ' — nom' est appliqué
 * automatiquement quand `nom` est non-vide (toujours le cas en mobile : nomBase / nomComparison).
 */
export function ComparisonStatCardMobile({ stat, code, nom, componentMap }: {
  stat: StatDefinition
  code: string
  nom: string
  componentMap: ComparisonComponentMap
}): ReactNode {
  const adminStatsOverrides = useAppStore(s => s.adminStatsOverrides)
  return renderStatCard({
    stat,
    code,
    nom,
    componentMap,
    adminStatsOverrides,
    keyMode: 'composite',
  })
}
