// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useRef, useState, useMemo, useCallback, useEffect, cloneElement } from 'react'
import dynamic from 'next/dynamic'
import { MapPin, MousePointerClick, AlertTriangle, type LucideIcon } from 'lucide-react'
import { STAT_ICON_REGISTRY } from '@/lib/statIconRegistry'
import { useMentionDiffusionExport } from '../hooks/useDiffusionTerritoire'
import { useAppStore } from '../store/useAppStore'
import { useGroupesAffichesTerritoire } from '../hooks/useGroupesAffichesTerritoire'
import { STATS_REGISTRY, statEstIntegrable, tableOuvrable } from '../lib/statsRegistry'
import type { StatDefinition, DataExtractorFn, EtatVue, StatsKeys } from '../lib/statsRegistry'
import { CHART_HEIGHT_REF, chartHeightStyle } from '../lib/chartHeights'
import { libelleType } from '../lib/typesTerritoire'
import type { StatInfoOverride } from '../lib/statInfoTypes'
import { resolveStatInfo } from '../lib/statInfoResolver'
import { resolveStatDisplay } from '../lib/statDisplayResolver'
import type { CommuneData, SpeciesData } from '../utils/dataJoiner'
import type { FilterState } from '../types'
import MobileScrollContainer from './MobileScrollContainer'
// ⚠️ Import STATIQUE, là où l'ancien `KpiCards` était `dynamic({ ssr: false })` : le wrapper est
// léger et sans accès à `window` — c'est son enfant `KpiCards` qui reste chargé dynamiquement, à
// l'intérieur. Le comportement de chargement est donc identique à avant la story, avec une
// indirection de moins (un `dynamic` autour d'un `dynamic` n'apporte rien et retarde le rendu
// d'un tick supplémentaire, ce qui est en plus invisible aux tests jusqu'à ce qu'on les écrive).
import TerritoireKpiBandeau from './TerritoireKpiBandeau'
import ChartRenderStoreBridge from './ChartRenderStoreBridge'
import ChartExportButton from './export/ChartExportButton'
import { createTerritoireChartActionsHost } from '../lib/chart-actions/createTerritoireChartActionsHost'
import { creditCarteDepuisEtat } from '../lib/carte/creditCarteAffichee'
import { ChartActionsHostProvider } from '../lib/chart-actions/ChartActionsHostContext'
import ChartDataTable from './export/ChartDataTable'
import StatInfoBox from './visu/StatInfoBox'
import { StatCalqueContexte, useStatCalque, PLANCHER_CALQUE } from './visu/StatCalqueHote'
import { exportChartToCSV } from '../utils/chartDataExport'
import { computePeriodeFromSpecies } from '../utils/exportUtils'
import { periodeExportTerritoire } from '@/lib/chart-actions/periodeExport'
import { useOrgName } from '../utils/orgName'
import { generateEmbedUrl } from '../utils/urlUtils'
import { buildFiltersDescription, formatFiltersForExport, jetonsFiltresTerritoire } from '../utils/filterHelpers'
import FilterCountBadge from './FilterCountBadge'
import InfoPill from './ui/InfoPill'
import { DashboardErrorBoundary } from './ErrorBoundary'
import { GroupePage, LignesAccordeon } from './navigation/EnTeteSection'
import type { AccordeonPage } from '../hooks/useAccordeonSections'
import { libelleCaseTerritoire } from './StatsToggle'
import { pilulesDuGroupe } from '../lib/charts/composerAffichage'
import { etatVideDuGroupe } from '../lib/charts/etatVideGroupe'
import { libellesDesGroupes } from '../lib/charts/libellesGroupes'

const ChartFullscreenDialog = dynamic(() => import('./export/ChartFullscreenDialog'), { ssr: false })

/**
 * Le temps que le code d'un graphique arrive (import dynamique) : une zone vide qui DÉCLARE son
 * chargement. La visite guidée attend qu'elle disparaisse avant de poser sa bulle (story
 * `backlog-visites-13`, retours du 2026-10-30, `src/lib/visites/ciblePrete.ts`). Rien de visible :
 * c'était `null`, la zone garde sa hauteur par son parent.
 */
function ChargementGraphique() {
  return <div className="h-full w-full" aria-busy="true" />
}

const GroupBubble = dynamic(() => import('./dashboards/GroupBubble'), { ssr: false, loading: ChargementGraphique })
const PhenoLine = dynamic(() => import('./dashboards/PhenoLine'), { ssr: false, loading: ChargementGraphique })
const RedListBar = dynamic(() => import('./dashboards/RedListBar'), { ssr: false, loading: ChargementGraphique })
const StatusTreemap = dynamic(() => import('./dashboards/StatusTreemap'), { ssr: false, loading: ChargementGraphique })
const GroupsEvolutionStream = dynamic(() => import('./dashboards/GroupsEvolutionStream'), { ssr: false, loading: ChargementGraphique })
const ObservationsAnnuellesBar = dynamic(() => import('./dashboards/ObservationsAnnuellesBar'), { ssr: false, loading: ChargementGraphique })
const BumpFamilles = dynamic(() => import('./dashboards/BumpFamilles'), { ssr: false, loading: ChargementGraphique })
const AreaBumpFamilles = dynamic(() => import('./dashboards/AreaBumpFamilles'), { ssr: false, loading: ChargementGraphique })
const CalendarObservations = dynamic(() => import('./dashboards/CalendarObservations'), { ssr: false, loading: ChargementGraphique })
const FunnelFraicheur = dynamic(() => import('./dashboards/FunnelFraicheur'), { ssr: false, loading: ChargementGraphique })
const SankeyGroupesStatuts = dynamic(() => import('./dashboards/SankeyGroupesStatuts'), { ssr: false, loading: ChargementGraphique })
const MarimekkoGroupesStatuts = dynamic(() => import('./dashboards/MarimekkoGroupesStatuts'), { ssr: false, loading: ChargementGraphique })
const RadialBarPhenologie     = dynamic(() => import('./dashboards/RadialBarPhenologie'), { ssr: false, loading: ChargementGraphique })
const PieGroupes              = dynamic(() => import('./dashboards/PieGroupes'), { ssr: false, loading: ChargementGraphique })
const TreeTaxonomique         = dynamic(() => import('./dashboards/TreeTaxonomique'), { ssr: false, loading: ChargementGraphique })
const AccumulationCurve       = dynamic(() => import('./dashboards/AccumulationCurve'), { ssr: false, loading: ChargementGraphique })
const EffortRichesseLine      = dynamic(() => import('./dashboards/EffortRichesseLine'), { ssr: false, loading: ChargementGraphique })
const TopEspecesBar            = dynamic(() => import('./dashboards/TopEspecesBar'), { ssr: false, loading: ChargementGraphique })
const DecouvertesAnnuellesBar  = dynamic(() => import('./dashboards/DecouvertesAnnuellesBar'), { ssr: false, loading: ChargementGraphique })
const ScatterRichesseAbondance = dynamic(() => import('./dashboards/ScatterRichesseAbondance'), { ssr: false, loading: ChargementGraphique })
const NetworkGalaxie = dynamic(() => import('./dashboards/NetworkGalaxie'), { ssr: false, loading: ChargementGraphique })
const HeatmapMoisGroupe = dynamic(() => import('./dashboards/HeatmapMoisGroupe'), { ssr: false, loading: ChargementGraphique })
const SunburstTaxonomique = dynamic(() => import('./dashboards/SunburstTaxonomique'), { ssr: false, loading: ChargementGraphique })
const ChordGroupesStatuts = dynamic(() => import('./dashboards/ChordGroupesStatuts'), { ssr: false, loading: ChargementGraphique })
const ParallelCoordinatesFamilles = dynamic(() => import('./dashboards/ParallelCoordinatesFamilles'), { ssr: false, loading: ChargementGraphique })
const WaffleStatutsConservation = dynamic(() => import('./dashboards/WaffleStatutsConservation'), { ssr: false, loading: ChargementGraphique })
const TreemapTaxonomique = dynamic(() => import('./dashboards/TreemapTaxonomique'), { ssr: false, loading: ChargementGraphique })
const RichesseAnnuelleBar = dynamic(() => import('./dashboards/RichesseAnnuelleBar'), { ssr: false, loading: ChargementGraphique })
const BumpStatutsLR = dynamic(() => import('./dashboards/BumpStatutsLR'), { ssr: false, loading: ChargementGraphique })
const RadarComparaison = dynamic(() => import('./dashboards/RadarComparaison'), { ssr: false, loading: ChargementGraphique })
const SwarmplotEspeces = dynamic(() => import('./dashboards/SwarmplotEspeces'), { ssr: false, loading: ChargementGraphique })

// MapLibre — SSR désactivé obligatoire
import type { CarteTerritoireMode } from '@/lib/carteTerritoireDefaut'
const ObsMap = dynamic(() => import('./ObsMap'), { ssr: false })


/**
 * Classe de hauteur territoire CONSTANTE (Tailwind-safe) — `min-height` pour laisser le CSS Grid
 * `stretch` égaliser 2 cartes côte-à-côte. Les px passent par les variables CSS `--ch-base`/
 * `--ch-sm` (style inline, non scanné par Tailwind) — cette classe arbitraire littérale les lit.
 * ⚠️ NE PAS construire par template (story prep-postepic16-2 §Garde-fou n°1) ; valeurs dans
 * `CHART_HEIGHT_REF` (`src/lib/chartHeights.ts`). Défaut clé absente : `min-h-64 sm:min-h-80` littéral.
 */
const ZONE_CHART_HEIGHT_CLASS = '[min-height:var(--ch-base)] sm:[min-height:var(--ch-sm)]'

interface ChartCardProps {
  stat: StatDefinition
  element: React.ReactElement
  colSpan: string
  /** L'`id` de la section du layout qui contient la stat (`sectionDe`), absent pour une stat de racine. */
  section: string | undefined
  height: string
  /** Variables CSS de hauteur (`--ch-base`/`--ch-sm`) quand `stat.key ∈ CHART_HEIGHT_REF` ; sinon défaut littéral via `height`. */
  heightStyle?: React.CSSProperties
  IconComponent: LucideIcon | undefined
  displayTitle: string
  nomZone: string
  statInfoOverrides?: Record<string, StatInfoOverride>
  communeData: CommuneData | undefined
  speciesData: Map<string, SpeciesData> | null
  type: string
  codeZone: string
  territoireTypeLabel: string
  periodeDebut: number
  periodeFin: number
  /**
   * Story `backlog-vue-tableau-2` (D2-1) : l'état d'ouverture est REMONTÉ dans `ZoneDashboards`,
   * comme le binding fiche : une seule table ouverte sur tout le tableau de bord, Infos et Tableau
   * s'excluent. La carte reçoit son état et des bascules ; elle ne décide plus seule.
   */
  tableOuverte: boolean
  infoOuverte: boolean
  onBasculerTable: (key: string) => void
  onBasculerInfo: (key: string) => void
  onFermer: () => void
}

/**
 * Story `backlog-vue-tableau-2` (D2-2, D2-3) : la Vue tableau territoire, calculée QUAND ELLE EST
 * MONTÉE (boîte ouverte, ou calque sous 1024), jamais à chaque rendu de chaque carte ; recalculée
 * si les filtres changent pendant qu'elle est ouverte. La ligne de contexte reprend la ligne
 * « Filtres » du CSV (`buildFiltersDescription`).
 */
function TableauTerritoire({ extracteur, communeData, speciesData, filters, etatVue, title, onClose, variante }: {
  extracteur: DataExtractorFn
  communeData: CommuneData
  speciesData: Map<string, SpeciesData> | null
  filters: FilterState
  /** Story `backlog-vue-tableau-6` (D6-5) : l'état de vue publié par le graphique (drill local). */
  etatVue?: EtatVue
  title: string
  onClose: () => void
  variante?: 'boite' | 'calque'
}) {
  const data = useMemo(
    () => extracteur(communeData, speciesData ?? new Map(), filters, etatVue),
    [extracteur, communeData, speciesData, filters, etatVue],
  )
  return (
    <ChartDataTable
      data={data}
      title={title}
      onClose={onClose}
      variante={variante}
      contexte={[buildFiltersDescription(filters), data.note].filter(Boolean).join(' | ') || undefined}
    />
  )
}

/**
 * ⚠️ **`urlMap` n'est qu'un PASSAGE, et cela ne contredit pas D3 de B12b.** Cette décision place
 * le mode de carte **dans `ObsMap`** — elle n'y est pas, et rien ici ne décide, ne stocke ni
 * n'interprète le mode : l'export PNG, le plein écran et la capture de carte sont inchangés. Ce
 * composant est simplement le dernier maillon entre la page serveur, qui lit `?map=`, et la carte,
 * qui l'honore.
 */
function MapChartCard({ type, codeZone, nomZone, statInfoOverrides, territoireTypeLabel, periodeDebut, periodeFin, urlMap, infoOuverte, onBasculerInfo, onFermer }: { type: string; codeZone: string; nomZone: string; statInfoOverrides?: Record<string, StatInfoOverride>; territoireTypeLabel: string; periodeDebut: number; periodeFin: number; urlMap?: CarteTerritoireMode; infoOuverte: boolean; onBasculerInfo: (key: string) => void; onFermer: () => void }) {
  const chartRef = useRef<HTMLDivElement>(null)
  const [showFullscreen, setShowFullscreen] = useState(false)
  const filters = useAppStore(s => s.filters)

  const stat = STATS_REGISTRY.find(s => s.key === 'cartePointages')!
  // story 19-15 — resolver world-aware ; côté territoire = monde 'territoire' (slice fournie par page.tsx).
  const resolvedInfo = resolveStatInfo(stat.key, 'territoire', statInfoOverrides)

  const handleEmbed = useCallback(() => {
    const embedUrl = generateEmbedUrl(type, codeZone, stat.key, filters)
    const iframe = `<iframe src="${embedUrl}" width="100%" height="400" frameborder="0" style="border:0;border-radius:8px;" allowfullscreen></iframe>`
    navigator.clipboard.writeText(iframe).then(
      () => {},
      () => { window.prompt('Copiez le code embed :', iframe) }
    )
  }, [type, codeZone, stat.key, filters])

  // Story 19-10 — le host d'actions territoire est monté UNE FOIS par `ZoneDashboards`
  // (`ChartActionsHostProvider`) ; `ChartExportButton` le lit via `useChartActionsHost()`. Plus de
  // host par-carte ici (la visibilité passe par `host.isEnabled`, la capture par `getExportCardMeta`).
  const mapElement = <ObsMap type={type} code={codeZone} urlMap={urlMap} />

  // Story backlog-smartphone-8 (D8-1) : la carte est HÔTE de son calque : la zone est le cadre de
  // la carte (`chartRef`), la racine porte le marqueur de stat (P7-4, « une autre stat »).
  const calque = useStatCalque()
  const { refZone } = calque
  const refZoneCarte = useCallback((el: HTMLDivElement | null) => { chartRef.current = el; refZone(el) }, [refZone])

  return (
    <StatCalqueContexte.Provider value={calque.valeur}>
      <div className="container-hover-safe" {...calque.propsRacine}>
        {/* `data-cadre-stat` : sous 640 px, sans cadre de verre, au bord de l'écran
            (backlog-smartphone-12, D6 : la carte des observations est une stat). */}
        <div className="modern-card z-middle shadow-xl fade-in-up group" data-cadre-stat>
          {/* backlog-smartphone-12 (D3, D4, D5) : sous 640 px, les classes `max-sm:` et la
              règle `[data-entete-stat]` de `globals.css` recomposent CE MÊME arbre : la ligne de
              titre et le groupe passent en `display: contents`, le titre et le menu ⋯ tiennent la
              première ligne, la rangée (retour de drill, pastilles, entonnoir) passe dessous,
              retirée à 20 px, et n'existe que si un membre est rendu. Au-delà de 640, aucune de ces
              classes ne joue. Même patron que `FichePromotedChartCard`. */}
          <div className="mb-4 flex gap-1 sm:flex-row sm:items-center sm:justify-between shrink-0 max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-1 max-sm:pl-3" data-entete-stat>
            <div className="flex items-center gap-2 max-sm:contents">
              <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2 max-sm:-order-2 max-sm:flex-1 max-sm:-ml-3">
                <MapPin size={20} color="var(--color-accent-ink-site)" />
                <span className="text-gradient">Carte des observations</span>
              </h3>
              <span data-saut-rangee aria-hidden="true" className="hidden" />
            </div>
            <div className="flex items-center gap-2 flex-wrap max-sm:contents" data-groupe-stat>
              <span
                className="inline-flex items-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap"
                style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
              >
                <MousePointerClick size={12} />
                <span>Cliquez sur un point pour voir les observations</span>
              </span>
              <FilterCountBadge affectedByFilters={stat.affectedByFilters ?? []} />
              {/* story 19-13 — menu d'actions TOUJOURS visible (fin du `hidden group-hover:block`,
                  ancien « hover trap » inaccessible au tactile). Parité avec la fiche, qui rend déjà
                  `{actions}` en permanence (FichePromotedChartCard:235). Composant partagé inchangé. */}
              <div className="max-sm:-order-1" data-menu-stat>
                <ChartExportButton
                  chartRef={chartRef}
                  chartKey={stat.key}
                  onShowInfo={resolvedInfo ? () => onBasculerInfo(stat.key) : undefined}
                  onFullscreen={() => setShowFullscreen(true)}
                  onEmbed={statEstIntegrable(stat.key) ? handleEmbed : undefined}
                  onError={(m) => useAppStore.getState().notify({ type: 'error', message: m })}
                  contenuInfos={resolvedInfo ? <StatInfoBox info={resolvedInfo} title={stat.title} onClose={calque.valeur.fermer} methodLabel="Méthode" variante="calque" /> : undefined}
                />
              </div>
            </div>
          </div>
          <div ref={refZoneCarte} {...calque.propsZone} className={`h-[480px] sm:h-[600px] relative ${PLANCHER_CALQUE}`}>
            {mapElement}
            {/* story 19-16 — box info EXTRAITE en composant partagé `StatInfoBox` (réutilisé par la
                fiche). `methodLabel="Méthode"` préserve le libellé historique de la box carte (refactor
                neutre, AC3 — la box chart utilise le défaut « Méthode de calcul »). */}
            {infoOuverte && (
              <StatInfoBox
                info={resolvedInfo}
                title={stat.title}
                onClose={onFermer}
                methodLabel="Méthode"
              />
            )}
          </div>
        </div>
      </div>
      {showFullscreen && (
        <ChartFullscreenDialog
          stat={stat}
          element={mapElement}
          nomZone={nomZone}
          open={showFullscreen}
          onClose={() => setShowFullscreen(false)}
        />
      )}
    </StatCalqueContexte.Provider>
  )
}

function ChartCard({ stat, element, colSpan, section, height, heightStyle, IconComponent, displayTitle, nomZone, communeData, speciesData, type, codeZone, statInfoOverrides, territoireTypeLabel, periodeDebut, periodeFin, tableOuverte, infoOuverte, onBasculerTable, onBasculerInfo, onFermer }: ChartCardProps) {
  const chartRef = useRef<HTMLDivElement>(null)
  const [showFullscreen, setShowFullscreen] = useState(false)
  const [drillBack, setDrillBack] = useState<{ label: string; onBack: () => void } | null>(null)
  const handleDrillChange = useCallback((label: string | null, onBack: (() => void) | null) => {
    setDrillBack(label && onBack ? { label, onBack } : null)
  }, [])
  // Story `backlog-vue-tableau-6` (D6-5) : l'état de VUE que les filtres ne portent pas (le drill
  // local de l'Arbre du vivant), publié par le graphique et passé à l'extracteur en 4ᵉ argument :
  // la table et le CSV montrent les nœuds affichés.
  const [etatVue, setEtatVue] = useState<EtatVue | undefined>(undefined)
  const enhancedElement = cloneElement(element as React.ReactElement<Record<string, unknown>>, { onDrillChange: handleDrillChange, onEtatVue: setEtatVue })
  const adminFeaturesConfig = useAppStore(s => s.adminFeaturesConfig)
  const isViewLocked = useAppStore(s => s.isViewLocked)
  // story 19-15 — resolver world-aware ; côté territoire = monde 'territoire' (slice fournie par page.tsx).
  const resolvedInfo = resolveStatInfo(stat.key, 'territoire', statInfoOverrides)
  const filters = useAppStore(s => s.filters)
  const removeFilter = useAppStore(s => s.removeFilter)

  // Story 19-10 — la VISIBILITÉ par capacité passe par `host.isEnabled` (host monté par ZoneDashboards) ;
  // ne subsiste ici que la DISPONIBILITÉ d'action (info text, extracteur de données) qui décide si le
  // callback est passé (zéro option morte). `chart_data_export` n'est pas une `ChartCapability` →
  // garde la condition flag locale.
  //
  // Story `backlog-vue-tableau-2` (D2-2) : le bouton Tableau suit le DESCRIPTEUR (`tableOuvrable`),
  // plus le résultat d'un calcul ; la table se calcule dans `TableauTerritoire`, une fois montée,
  // et le CSV au clic. Plus aucun extracteur ne tourne table fermée.
  const extracteur = tableOuvrable(stat.table) ? stat.dataExtractor : undefined
  const showDataExportOption = adminFeaturesConfig?.chart_data_export !== false && !!stat.dataExtractor

  const handleDataExport = useCallback(() => {
    if (!stat.dataExtractor || !communeData) return
    const data = stat.dataExtractor(communeData, speciesData ?? new Map(), filters, etatVue)
    if (data.rows.length === 0) return
    exportChartToCSV(data, displayTitle, nomZone, buildFiltersDescription(filters) ?? undefined)
  }, [stat, communeData, speciesData, displayTitle, nomZone, filters, etatVue])

  const handleEmbed = useCallback(() => {
    const embedUrl = generateEmbedUrl(type, codeZone, stat.key, filters)
    const iframe = `<iframe src="${embedUrl}" width="100%" height="400" frameborder="0" style="border:0;border-radius:8px;" allowfullscreen></iframe>`
    navigator.clipboard.writeText(iframe).then(
      () => { /* success — feedback handled by ChartExportButton tooltip */ },
      () => { window.prompt('Copiez le code embed :', iframe) }
    )
  }, [type, codeZone, stat.key, filters])

  // Story backlog-smartphone-8 (D8-1) : la carte est HÔTE du calque de sa stat : état local,
  // jamais Zustand. La racine porte le marqueur de stat (P7-4), la zone graphe reçoit le calque
  // et son plancher de 240 px à l'ouverture (P7-3). ⛔ Le titre reste HORS de la zone : le calque
  // ne le recouvre jamais (AC11).
  const calque = useStatCalque()
  const { refZone } = calque
  const refZoneGraphe = useCallback((el: HTMLDivElement | null) => { chartRef.current = el; refZone(el) }, [refZone])

  // Story 19-10 — host d'actions monté par `ZoneDashboards` (lu via `useChartActionsHost`). La table
  // (`ChartDataTable`) est pilotée par l'état remonté `openTableKey` de `ZoneDashboards` (D2-1).
  return (
    <StatCalqueContexte.Provider value={calque.valeur}>
      {/* Story 28-3.0 (A1/D6) — l'ancre de section est la CARTE ENTIÈRE (titre, pastilles,
          menu d'actions compris), JAMAIS la zone graphe `data-chart-key` trois lignes plus bas :
          28-3.2 y saute et l'y surligne, et atterrir sous le titre est un défaut visible au
          premier essai qu'aucun test unitaire ne verrait. `?? undefined` : React n'émet alors
          AUCUN attribut — jamais `?? ''`, que `[data-section]` sélectionnerait. */}
      {/* Story backlog-visites-12-contenu-v1 (D12-3) : une lecture de la visite guidée vise la carte
          ENTIÈRE du graphique, titre compris ; backlog-visites-13 (D13-4) : les deux autres cartes du
          haut, pour le cadrage. (« Observations par année » n'existe pas sur un territoire.) Un attribut, rien d'autre ; `undefined` n'émet rien. Des littéraux
          dans l'expression : la garde statique `visitesAncresCablage.test.ts` les lit. */}
      <div
        className={`${colSpan} container-hover-safe`}
        data-section={section}
        data-tour={stat.key === 'groupes' ? 'territoire.groupes' : stat.key === 'listesRouges' ? 'territoire.listes-rouges' : stat.key === 'statutsReglementaires' ? 'territoire.statuts-reglementaires' : undefined}
        {...calque.propsRacine}
      >
        {/* `data-cadre-stat` : sous 640 px, la stat perd son cadre de verre et va au bord de
            l'écran ; le nœud reste (règle de `globals.css`, backlog-smartphone-12). */}
        <div className="modern-card z-middle shadow-xl fade-in-up group h-full flex flex-col" data-cadre-stat>
          {/* Header : horizontal à partir de 640. backlog-smartphone-12 (D3, D4, D5) : sous 640 px, les classes `max-sm:` et la
              règle `[data-entete-stat]` de `globals.css` recomposent CE MÊME arbre : la ligne de
              titre et le groupe passent en `display: contents`, le titre et le menu ⋯ tiennent la
              première ligne, la rangée (retour de drill, pastilles, entonnoir) passe dessous,
              retirée à 20 px, et n'existe que si un membre est rendu. Au-delà de 640, aucune de ces
              classes ne joue. Même patron que `FichePromotedChartCard`. */}
          <div className="mb-4 flex gap-1 sm:flex-row sm:items-center sm:justify-between shrink-0 max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-1 max-sm:pl-3" data-entete-stat>
            {/* Ligne de titre : le titre et le retour de drill. Le retour est sorti du `h3` pour
                pouvoir passer sous le titre sur téléphone ; au-delà de 640, il reste juste après
                le titre, comme avant. */}
            <div className="flex items-center gap-2 max-sm:contents">
              <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2 max-sm:-order-2 max-sm:flex-1 max-sm:-ml-3">
                {IconComponent && <IconComponent size={20} color={stat.iconColor ?? 'var(--color-accent-ink-site)'} />}
                <span className="text-gradient">{displayTitle}</span>
              </h3>
              <span data-saut-rangee aria-hidden="true" className="hidden" />
              {drillBack && !isViewLocked && (
                <button
                  onClick={drillBack.onBack}
                  className="inline-flex items-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap"
                  style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
                >
                  ← {drillBack.label}
                </button>
              )}
            </div>
            {/* Suite de ligne au-delà de 640 : badges + actions. Sous 640 : rangée + menu. */}
            <div className="flex items-center gap-2 flex-wrap max-sm:contents" data-groupe-stat>
              {(stat.category === 'temporel' || stat.key === 'bumpStatutsLR') && !filters.excludeIncompleteYear && (
                // prep-postepic17-9 — pastille extraite en composant partagé `InfoPill`
                // (source unique de style, réutilisée en fiche). Rendu inchangé.
                <InfoPill
                  icon={AlertTriangle}
                  label={`${new Date().getFullYear()} : année partielle`}
                  title={`Inclut ${new Date().getFullYear()} (année en cours, données partielles)`}
                />
              )}
              <FilterCountBadge affectedByFilters={stat.affectedByFilters ?? []} />
              {/* Story backlog-smartphone-8 (D8-3) : UN seul rendu, à toute largeur, comme la fiche.
                  L'ancien ⋯ propre au territoire sous 640 (un menu dans un menu, avec un voile
                  `fixed inset-0`) est retiré : c'est son enveloppe alignée à droite qui sortait
                  par le bord gauche de l'écran. Sous 1024, `ChartExportButton` ouvre lui-même le
                  calque de la stat ; au-delà, liste déroulante inchangée (19-13). */}
              <div className="max-sm:-order-1" data-menu-stat>
                <ChartExportButton
                  chartRef={chartRef}
                  chartKey={stat.key}
                  onShowInfo={resolvedInfo ? () => onBasculerInfo(stat.key) : undefined}
                  onFullscreen={() => setShowFullscreen(true)}
                  onTable={extracteur && communeData ? () => onBasculerTable(stat.key) : undefined}
                  onDataExport={showDataExportOption ? handleDataExport : undefined}
                  onEmbed={statEstIntegrable(stat.key) ? handleEmbed : undefined}
                  onError={(m) => useAppStore.getState().notify({ type: 'error', message: m })}
                  contenuInfos={resolvedInfo ? <StatInfoBox info={resolvedInfo} title={displayTitle} onClose={calque.valeur.fermer} variante="calque" /> : undefined}
                  contenuTableau={extracteur && communeData ? <TableauTerritoire extracteur={extracteur} communeData={communeData} speciesData={speciesData} filters={filters} etatVue={etatVue} title={displayTitle} onClose={calque.valeur.fermer} variante="calque" /> : undefined}
                />
              </div>
            </div>
          </div>
          <div ref={refZoneGraphe} {...calque.propsZone} data-chart-key={stat.key} data-tour={stat.key === 'phenologie' ? 'territoire.pheno' : undefined} className={`${height} flex-1 relative z-10 ${PLANCHER_CALQUE}`} style={{ willChange: 'transform', ...heightStyle }}>
            <DashboardErrorBoundary statKey={stat.key}>
              <MobileScrollContainer minWidth={stat.mobileMinWidth}>
                {enhancedElement}
              </MobileScrollContainer>
            </DashboardErrorBoundary>
            {/* story 19-16 — box info EXTRAITE en composant partagé `StatInfoBox` (réutilisé par la
                fiche). Libellé « Méthode de calcul » par défaut + axes optionnels = comportement chart
                historique inchangé (refactor neutre, AC3). */}
            {infoOuverte && (
              <StatInfoBox
                info={resolvedInfo}
                title={displayTitle}
                onClose={onFermer}
              />
            )}
            {tableOuverte && extracteur && communeData && (
              <TableauTerritoire
                extracteur={extracteur}
                communeData={communeData}
                speciesData={speciesData}
                filters={filters}
                etatVue={etatVue}
                title={displayTitle}
                onClose={onFermer}
              />
            )}
          </div>
        </div>
      </div>
      {showFullscreen && (
        <ChartFullscreenDialog
          stat={stat}
          element={element}
          nomZone={nomZone}
          open={showFullscreen}
          onClose={() => setShowFullscreen(false)}
        />
      )}
    </StatCalqueContexte.Provider>
  )
}

interface ZoneDashboardsProps {
  codeZone: string
  type: string
  statInfoOverrides?: Record<string, StatInfoOverride>
  /**
   * Story `backlog-kpi-placement-3-admin-et-territoire` — le bandeau KPI est-il rendu AILLEURS
   * (épinglé au-dessus des filtres par `TerritoirePageClient`) ?
   *
   * ⛔ **Même booléen que le parent, jamais une seconde condition.** Défaut `false` = statu quo :
   * `ComparisonStatsGrid` et tout autre appelant qui ne le passe pas gardent le rendu d'avant la
   * story (AC16).
   */
  kpiEpingle?: boolean
  /**
   * Story B12b (D9) — mode de carte demandé par `?map=`, résolu côté serveur par la page.
   *
   * ⛔ Quatrième et dernier maillon avant `ObsMap`. ⚠️ Absent ⇒ la carte retombe sur le défaut de
   * son TYPE de territoire (`carteTerritoireDefaut`), ce qui est le comportement normal de toute
   * visite sans paramètre : couper ce maillon ne casse donc **rien de visible**, il rend
   * seulement `?map=` inerte. Verrou : garde statique `carteTerritoireCablage.test.ts`.
   */
  urlMap?: CarteTerritoireMode
  /**
   * Story `backlog-sommaire-11a` (AC4) : la table clé vers section du monde `territoire`
   * (`dispositif.sectionDe`), dérivée une fois par la page. Les ancres `data-section` la lisent,
   * jamais un `sectionOf` par site ; sans section dans le layout, elle est vide et aucune ancre
   * n'est émise. Requise : un câblage oublié ne compile pas.
   */
  sectionDe: ReadonlyMap<string, string>
  /**
   * Story `backlog-sommaire-13a` (AC6, AC11) : les clés que le visiteur peut piloter, celles qui ont
   * une pilule dans la page en mode page. Le catalogue de la surface (`catalogueSections` de la page),
   * vide sous `?lock=1`. Lu seulement en mode page ; absent, aucune pilule.
   */
  pilotables?: ReadonlySet<string>
  /**
   * Story `backlog-sommaire-13b` (AC2, AC9) : ce que la surface peut rendre (registre filtré par
   * l'admin, `catalogueSections` de la page), le bandeau épinglé en `'entete'` retiré. Une section
   * sans membre au catalogue n'est pas rendue. Absent : tout le registre. Lu en mode page seulement.
   */
  catalogue?: ReadonlySet<string>
  /** Story `backlog-sommaire-13b` (AC6) : `?lock=1`. Une section sans membre allumé n'est pas rendue. */
  verrou?: boolean
  /**
   * Story `backlog-sommaire-13b` (AC7) : les deux tables, rendues par la page (un seul nœud par
   * table, le même aux deux positions) et placées ici dans leur groupe en mode page.
   */
  blocsHorsGrille?: Partial<Record<'listeEspeces' | 'listePatrimoniale', React.ReactNode>>
  /**
   * Story `backlog-bandeau-4` : l'accordéon des sections de la page (disposition `lateral`), calculé
   * une fois par la page (`useAccordeonSections`). Accordéon actif : une section jamais ouverte n'est
   * pas montée, une section fermée est `hidden`. Absent ou inactif : rendu inchangé.
   */
  accordeon?: AccordeonPage
  /** « Retirer les filtres » de l'état vide d'une section ouverte (règle 5) ; absent sans filtre actif. */
  onRetirerFiltres?: () => void
}

const AUCUNE_PILOTABLE: ReadonlySet<string> = new Set()
const TOUT_LE_REGISTRE: ReadonlySet<string> = new Set(STATS_REGISTRY.map((s) => s.key))
const AUCUN_EDITORIAL: ReadonlySet<string> = new Set()
/** Pleine largeur dans la grille d'un groupe : le bandeau, la carte, les tables (AC9 de la 13a). */
const PLEINE_LARGEUR = 'col-span-1 lg:col-span-2 min-w-0'

export default function ZoneDashboards({ codeZone, type, statInfoOverrides, kpiEpingle = false, urlMap, sectionDe, pilotables = AUCUNE_PILOTABLE, catalogue = TOUT_LE_REGISTRE, verrou = false, blocsHorsGrille, accordeon, onRetirerFiltres }: ZoneDashboardsProps) {
  const { visibleStats, communeData, speciesData, filters, adminStatsOverrides, adminFeaturesConfig, typesTerritoire, adminStatsLabels, toggleStatVisibility } = useAppStore()
  // Story `backlog-sommaire-11b` (AC4) : la grille lit les GROUPES de l'affichage, jamais `statsOrder`.
  // Le store garde l'ordre de clic brut ; le hook replie (face-à-face des `half`) et découpe selon le
  // layout. Sans section, un seul groupe : le repli global comble le trou laissé par un retrait.
  // Story `backlog-sommaire-13a` (AC1) : `modePage` est LE booléen du noyau, jamais recalculé ici.
  const { groupes, modePage, pilulesDansLaPage } = useGroupesAffichesTerritoire()
  const zoneInfo = communeData?.get(codeZone)
  const nomZone = zoneInfo?.nom ?? codeZone
  // Story backlog-territoires-5 (D5-8) : le libellé de la liste résolue, jamais l'identifiant brut.
  const territoireTypeLabel = libelleType(type, typesTerritoire ?? [], 'singulier')
  const orgName = useOrgName()

  // Story `backlog-vue-tableau-2` (D2-1) : UNE surface ouverte sur tout le tableau de bord, comme le
  // binding fiche (`FicheCrossFilterBindingBase`) : ouvrir un tableau ferme le tableau et les Infos
  // ouverts ailleurs, et inversement. État React LOCAL, jamais Zustand. Sous 1024, le calque de
  // chaque carte garde déjà une surface par stat (`ZoneDashboards.calque.test.tsx`).
  const [openTableKey, setOpenTableKey] = useState<string | null>(null)
  const [openInfoKey, setOpenInfoKey] = useState<string | null>(null)
  const basculerTable = useCallback((key: string) => {
    setOpenInfoKey(null)
    setOpenTableKey(k => (k === key ? null : key))
  }, [])
  const basculerInfo = useCallback((key: string) => {
    setOpenTableKey(null)
    setOpenInfoKey(k => (k === key ? null : key))
  }, [])
  const fermerSurface = useCallback(() => {
    setOpenTableKey(null)
    setOpenInfoKey(null)
  }, [])
  // Changer de territoire referme tout : une clé ouverte ne doit pas se rouvrir sur l'autre zone.
  useEffect(() => { fermerSurface() }, [codeZone, type, fermerSurface])

  // Story `backlog-export-png-1` (AC4, D3) : la période du PNG dit les années FILTRÉES, jamais
  // l'étendue des données complètes seule.
  const { periodeDebut, periodeFin } = useMemo(
    () => periodeExportTerritoire(computePeriodeFromSpecies(speciesData), filters, new Date().getFullYear()),
    [speciesData, filters],
  )
  // Story backlog-sensibilite-11 (AC12) : zone diluée et signal `encart`, comme l'écran.
  const mentionDiffusion = useMentionDiffusionExport(codeZone)

  // Story 19-10 — host d'actions TERRITOIRE monté UNE FOIS (provider ci-dessous). `getExportCardMeta`
  // résout le titre par `chartId` (via `STATS_REGISTRY`) ⇒ un seul host couvre les ~32 cartes + la
  // carte + les tables. `isEnabled` = flags globaux `adminFeaturesConfig.chart_*` (politique encapsulée).
  // `setRenderMode` route vers le store (lu par le pont `ChartRenderStoreBridge` → Contexte, ADR-19-02).
  const territoireActionsHost = useMemo(
    () => createTerritoireChartActionsHost({
      features: adminFeaturesConfig,
      nomZone,
      typeLabel: territoireTypeLabel,
      filtersSummary: formatFiltersForExport(filters),
      filenameTokens: jetonsFiltresTerritoire(filters),
      periodeDebut,
      periodeFin,
      orgName,
      setRenderMode: (mode) => useAppStore.getState().setChartRenderMode(mode),
      // Crédit du PNG de la carte des observations (story backlog-carte-credits-3, AC5) : le fond
      // affiché à l'instant de l'export, lu dans le store à l'appel.
      creditCarte: () => creditCarteDepuisEtat(useAppStore.getState(), 'affiche'),
      // Story backlog-sensibilite-7 (AC8) : la mention sous chaque PNG, comme à l'écran.
      mentionDiffusion,
    }),
    [adminFeaturesConfig, nomZone, territoireTypeLabel, filters, periodeDebut, periodeFin, orgName, mentionDiffusion],
  )

  const componentMap: Partial<Record<string, React.ReactElement>> = {
    GroupBubble: <GroupBubble codeZone={codeZone} />,
    PhenoLine: <PhenoLine codeZone={codeZone} />,
    RedListBar: <RedListBar codeZone={codeZone} />,
    StatusTreemap: <StatusTreemap codeZone={codeZone} />,
    GroupsEvolutionStream: <GroupsEvolutionStream codeZone={codeZone} />,
    ObservationsAnnuellesBar: <ObservationsAnnuellesBar codeZone={codeZone} />,
    BumpFamilles: <BumpFamilles codeZone={codeZone} />,
    AreaBumpFamilles: <AreaBumpFamilles codeZone={codeZone} />,
    CalendarObservations: <CalendarObservations codeZone={codeZone} />,
    FunnelFraicheur: <FunnelFraicheur codeZone={codeZone} />,
    SankeyGroupesStatuts: <SankeyGroupesStatuts codeZone={codeZone} />,
    MarimekkoGroupesStatuts: <MarimekkoGroupesStatuts codeZone={codeZone} />,
    RadialBarPhenologie:     <RadialBarPhenologie codeZone={codeZone} />,
    PieGroupes:              <PieGroupes codeZone={codeZone} />,
    TreeTaxonomique:         <TreeTaxonomique codeZone={codeZone} />,
    AccumulationCurve:       <AccumulationCurve codeZone={codeZone} />,
    EffortRichesseLine:      <EffortRichesseLine codeZone={codeZone} />,
    TopEspecesBar:            <TopEspecesBar codeZone={codeZone} />,
    DecouvertesAnnuellesBar:  <DecouvertesAnnuellesBar codeZone={codeZone} />,
    ScatterRichesseAbondance: <ScatterRichesseAbondance codeZone={codeZone} />,
    NetworkGalaxie: <NetworkGalaxie codeZone={codeZone} />,
    HeatmapMoisGroupe: <HeatmapMoisGroupe codeZone={codeZone} />,
    SunburstTaxonomique: <SunburstTaxonomique codeZone={codeZone} />,
    ChordGroupesStatuts: <ChordGroupesStatuts codeZone={codeZone} />,
    ParallelCoordinatesFamilles: <ParallelCoordinatesFamilles codeZone={codeZone} />,
    WaffleStatutsConservation: <WaffleStatutsConservation codeZone={codeZone} />,
    TreemapTaxonomique: <TreemapTaxonomique codeZone={codeZone} />,
    RichesseAnnuelleBar: <RichesseAnnuelleBar codeZone={codeZone} />,
    BumpStatutsLR: <BumpStatutsLR codeZone={codeZone} />,
    RadarComparaison: <RadarComparaison codeZone={codeZone} />,
    SwarmplotEspeces: <SwarmplotEspeces codeZone={codeZone} />,
  }

  // Une grille par groupe de l'affichage, dans l'ordre affiché. Hors mode page, la grille ne porte
  // que les graphiques (bandeau, carte et tables gardent leur place historique) et un groupe sans
  // graphique ne rend rien. En mode page (story 13b, AC7, AC9), elle porte aussi les blocs hors
  // grille, à leur rang, en pleine largeur.
  const grillesDesGroupes = groupes.map((groupe) => {
    const stats = groupe.cles
      .map(key => STATS_REGISTRY.find(s => s.key === key))
      .filter((s): s is typeof STATS_REGISTRY[number] => s !== undefined && s.component !== null)
    return { id: groupe.id, stats, cles: modePage ? groupe.cles : stats.map((s) => s.key) }
  })
  const grilles = grillesDesGroupes.filter((grille) => grille.stats.length > 0)
  // Story `backlog-sommaire-13b` (AC3, AC4) : ce que le visiteur a allumé, rendu ou non.
  const allumees = useMemo(() => new Set(Object.keys(visibleStats).filter((k) => visibleStats[k as StatsKeys])), [visibleStats])

  // Story `backlog-sommaire-13a` (AC12) : les libellés se calculent sur les groupes affichés.
  const libelles = modePage ? libellesDesGroupes(groupes) : []
  const masquerGroupe = useCallback((cles: readonly string[]) => useAppStore.getState().masquerStats(cles), [])
  const basculer = useCallback((cle: string) => toggleStatVisibility(cle as StatsKeys), [toggleStatVisibility])

  // Retourne la classe col-span d'une stat DANS SON GROUPE : le dernier `half` impair du groupe prend
  // toute la largeur (story `backlog-sommaire-11b`, AC4 : la règle de centrage, appliquée au groupe).
  const getColSpan = (statsDuGroupe: readonly StatDefinition[], statKey: string, width: 'half' | 'full'): string => {
    if (width === 'full') return 'col-span-1 lg:col-span-2'
    const visibleHalfStats = statsDuGroupe.filter(s => s.width === 'half')
    const halfCount = visibleHalfStats.length
    const halfIndex = visibleHalfStats.findIndex(s => s.key === statKey)
    if (halfCount % 2 === 1 && halfIndex === halfCount - 1) {
      return 'col-span-1 lg:col-span-2'
    }
    return 'col-span-1'
  }

  // Une carte de graphique, dans la grille de son groupe : le même rendu dans les deux chemins.
  const rendreCarte = (stat: StatDefinition, statsDuGroupe: readonly StatDefinition[]) => {
    const { title: displayTitle, iconKey } = resolveStatDisplay(stat, adminStatsOverrides)
    const IconComponent = STAT_ICON_REGISTRY[iconKey]
    const element = stat.component ? componentMap[stat.component] : null
    if (!element) return null

    const refHeight = CHART_HEIGHT_REF[stat.key]

    return (
      <ChartCard
        key={stat.key}
        stat={stat}
        element={element}
        colSpan={getColSpan(statsDuGroupe, stat.key, stat.width)}
        section={sectionDe.get(stat.key)}
        height={refHeight ? ZONE_CHART_HEIGHT_CLASS : 'min-h-64 sm:min-h-80'}
        heightStyle={refHeight ? chartHeightStyle(refHeight, 'ch') : undefined}
        IconComponent={IconComponent}
        displayTitle={displayTitle}
        nomZone={nomZone}
        communeData={zoneInfo}
        speciesData={speciesData}
        type={type}
        codeZone={codeZone}
        statInfoOverrides={statInfoOverrides}
        territoireTypeLabel={territoireTypeLabel}
        periodeDebut={periodeDebut}
        periodeFin={periodeFin}
        tableOuverte={openTableKey === stat.key}
        infoOuverte={openInfoKey === stat.key}
        onBasculerTable={basculerTable}
        onBasculerInfo={basculerInfo}
        onFermer={fermerSurface}
      />
    )
  }

  // Carte des observations : UN rendu pour les deux positions (après la grille, ou dans son groupe
  // en mode page, story 13b, AC7). Story 28-3.0 (A2) : rendue HORS de la grille de graphiques, elle
  // porte sa propre ancre, sinon sa section serait grisée à 0 alors qu'elle est à l'écran. Section
  // lue dans la table du layout (story backlog-sommaire-11a), jamais un littéral.
  const rendreCartePointages = () => (
    <div className="w-full" data-section={sectionDe.get('cartePointages')}>
      <MapChartCard
        type={type}
        codeZone={codeZone}
        nomZone={nomZone}
        statInfoOverrides={statInfoOverrides}
        territoireTypeLabel={territoireTypeLabel}
        periodeDebut={periodeDebut}
        periodeFin={periodeFin}
        urlMap={urlMap}
        infoOuverte={openInfoKey === 'cartePointages'}
        onBasculerInfo={basculerInfo}
        onFermer={fermerSurface}
      />
    </div>
  )

  // Un bloc hors grille dans le groupe qui le contient (mode page, story 13b) : le bandeau en
  // `'flux'` seulement (en `'entete'`, la page l'épingle hors des groupes), la carte, les tables.
  const rendreHorsGrille = (cle: string): React.ReactNode => {
    switch (cle) {
      case 'kpiCards': return kpiEpingle ? null : <TerritoireKpiBandeau codeZone={codeZone} cadreStat />
      case 'cartePointages': return rendreCartePointages()
      case 'listeEspeces':
      case 'listePatrimoniale': return blocsHorsGrille?.[cle] ?? null
      default: return null
    }
  }

  // La grille d'un groupe : UN rendu pour les deux chemins (mêmes classes, story 13a, AC9).
  // `data-groupe-affiche` : l'`id` stable du groupe. Clés React : la clé de stat (AC18).
  const rendreGrille = (grille: { id: string; stats: readonly StatDefinition[]; cles: readonly string[] }) => (
    <div key={grille.id} className="grid grid-cols-1 lg:grid-cols-2 lg:grid-flow-dense gap-espace-cadre w-full overflow-hover-safe" data-pile-cadres data-groupe-affiche={grille.id}>
      {grille.cles.map((cle) => {
        const stat = grille.stats.find((s) => s.key === cle)
        if (stat) return rendreCarte(stat, grille.stats)
        const bloc = rendreHorsGrille(cle)
        return bloc ? <div key={cle} className={PLEINE_LARGEUR}>{bloc}</div> : null
      })}
    </div>
  )

  // Hauteur par stat — DÉRIVÉE de la source unique `CHART_HEIGHT_REF` (story prep-postepic16-2,
  // dédup des ex-maps inline). Préfixe `min-height` (classe constante `ZONE_CHART_HEIGHT_CLASS`)
  // pour laisser le CSS Grid `stretch` égaliser 2 cartes côte-à-côte ; px portés par variables
  // CSS inline. Clé absente du REF → défaut littéral `min-h-64 sm:min-h-80` (256/320).

  return (
    // Pont store→mode territoire-land (story 19-6, AC13) : alimente le mode de rendu des ~37
    // graphiques `dashboards/*` + des nœuds batch `[data-chart-key]` (tous descendants de ce
    // return) par CONTEXTE, depuis `useAppStore.chartRenderMode`. Remplace le repli hybride retiré
    // de `ChartRenderContext` (AC12) — la capture PNG/PDF live reste à parité (AC14/AC15).
    <ChartRenderStoreBridge>
    <ChartActionsHostProvider value={territoireActionsHost}>
    {/* Pile de cadres (story `backlog-mobile-4-rythme-vertical-fiches`, D3) : l'écart entre le
        bandeau KPI, la grille et la carte appartient à CE conteneur, jamais à leurs marges. */}
    <div className="w-full flex flex-col gap-espace-cadre" data-pile-cadres>

      {/* KPI Cards — bandeau synthétique, en tête du dashboard.
          ⚠️ Le markup ET son badge de filtres ont été EXTRAITS dans `TerritoireKpiBandeau`
          (story `backlog-kpi-placement-3-admin-et-territoire`, T4) parce qu'ils ont désormais
          DEUX sites de rendu possibles : ici (mode `'flux'`, le statu quo de tout le parc) ou
          épinglé au-dessus des filtres par `TerritoirePageClient` (mode `'entete'`). Recopier
          le JSX aux deux endroits l'aurait fait diverger en silence.
          ⛔ `!kpiEpingle` : les deux sites sont MUTUELLEMENT EXCLUSIFS, et c'est le MÊME booléen
          qui décide de l'insertion là-haut et de l'exclusion ici. `visibleStats.kpiCards`
          continue de gouverner dans les deux modes (AC13). */}
      {/* `cadreStat` : en flux, le bandeau est une stat et perd son cadre sous 640 px
          (backlog-smartphone-12, F2, D6) ; épinglé, il le garde (l'appel de `TerritoirePageClient`
          ne passe pas la prop). */}
      {!modePage && !kpiEpingle && visibleStats.kpiCards && <TerritoireKpiBandeau codeZone={codeZone} cadreStat />}

      {/* Story `backlog-sommaire-13a` : en mode page, chaque groupe rend son en-tête (titre, pilules,
          « Tout effacer ») puis UNE grille, mêmes classes, mêmes cartes, mêmes ancres. Clés React :
          l'`id` du groupe, puis la clé de stat : afficher ou masquer dans un groupe ne remonte rien
          ailleurs (AC18). Story 13b : le bandeau (en `'flux'`), la carte et les tables sont rendus
          DANS leur groupe, à leur rang (AC7, AC9) ; les cas vides suivent `etatVideDuGroupe`
          (AC2 à AC6) : un groupe `'absent'` n'est pas monté. */}
      {/* Story `backlog-bandeau-4` : la ligne du changement de section (règle 6) et celle de
          l'impression (D4-12), en tête de la zone, accordéon actif seulement. */}
      {modePage && accordeon?.actif && <LignesAccordeon changement={accordeon.ligneChangement} impression={accordeon.ligneImpression} />}

      {modePage && grillesDesGroupes.map((grille, i) => {
        const groupe = groupes[i]
        // Accordéon actif (story `backlog-bandeau-4`, D4-7) : une section jamais ouverte n'est pas
        // montée ; un groupe de racine l'est toujours (D4-6).
        const idSection = groupe.section?.id
        if (idSection !== undefined && accordeon?.actif && !accordeon.doitMonter(idSection)) return null
        const vide = etatVideDuGroupe({
          section: groupe.section,
          membres: groupe.membres,
          cles: groupe.cles,
          catalogue,
          pilotables,
          allumees,
          editoriaux: AUCUN_EDITORIAL,
          verrou,
        })
        // Accordéon : une section ouverte n'est jamais absente (sous `?lock=1`, une section sans
        // statistique allumée reste une entrée du sommaire) ; elle se rend vide, et le dit.
        const enAccordeon = idSection !== undefined && accordeon?.actif === true
        if (vide === 'absent' && !enAccordeon) return null
        const pilules = pilulesDuGroupe(groupe.membres, pilotables).map((cle) => ({
          cle,
          libelle: libelleCaseTerritoire(cle, adminStatsLabels),
          active: visibleStats[cle as StatsKeys] === true,
        }))
        return (
          <GroupePage
            key={grille.id}
            id={grille.id}
            section={groupe.section}
            libelles={libelles[i]}
            pilules={pilules}
            onBasculer={basculer}
            onToutEffacer={masquerGroupe}
            pilulesDansLaPage={pilulesDansLaPage}
            vide={vide === 'absent' ? 'garde' : vide}
            accordeon={enAccordeon ? { visible: accordeon!.estVisible(idSection!), ...accordeon!.voisines(idSection!), onOuvrir: accordeon!.ouvrirParGeste, onRetirerFiltres } : undefined}
          >
            {grille.cles.length > 0 && rendreGrille(grille)}
          </GroupePage>
        )
      })}

      {/* Grille principale des graphiques : une par groupe de l'affichage (un seul sans section, ou
          tant que le mode page est verrouillé). `data-groupe-affiche` : l'`id` stable du groupe. */}
      {!modePage && grilles.map(rendreGrille)}

      {/* Carte des observations — rendu externalisé, après la grille hors mode page */}
      {!modePage && visibleStats.cartePointages && rendreCartePointages()}

    </div>
    </ChartActionsHostProvider>
    </ChartRenderStoreBridge>
  )
}
