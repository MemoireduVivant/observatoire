// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import { useAppStore } from '@/store/useAppStore'
import { useTerritoireData } from '@/hooks/useTerritoireData'
import { useMondeStable } from '@/hooks/useMondeStable'
import type { LayoutMondePublic } from '@/lib/layoutConfig'
import { useMentionDiffusionExport } from '@/hooks/useDiffusionTerritoire'
import { MentionDiffusion } from '@/components/MentionDiffusion'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { filterLabel, isDisplayableFilterKey } from '@/lib/filters/filterLabels'
import { libellesValeursFiltre } from '@/lib/filterConfig'
import type { AdminConfig } from '@/lib/adminConfig'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'

// Tous les composants graphiques — SSR désactivé obligatoire
const GroupBubble = dynamic(() => import('@/components/dashboards/GroupBubble'), { ssr: false })
const PhenoLine = dynamic(() => import('@/components/dashboards/PhenoLine'), { ssr: false })
const RedListBar = dynamic(() => import('@/components/dashboards/RedListBar'), { ssr: false })
const StatusTreemap = dynamic(() => import('@/components/dashboards/StatusTreemap'), { ssr: false })
const GroupsEvolutionStream = dynamic(() => import('@/components/dashboards/GroupsEvolutionStream'), { ssr: false })
const ObservationsAnnuellesBar = dynamic(() => import('@/components/dashboards/ObservationsAnnuellesBar'), { ssr: false })
const BumpFamilles = dynamic(() => import('@/components/dashboards/BumpFamilles'), { ssr: false })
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

interface Props {
  type: string
  code: string
  statKey: string
  statsConfig: AdminConfig['stats_config']
  themeConfig?: AdminConfig['theme']
  /**
   * Story `backlog-sommaire-9` (AC1) : le monde `territoire` de `layout_config`, RÉSOLU par la page
   * serveur (projection publique). Le graphique intégré ne lit pas l'ordre : il le reçoit pour que
   * les trois appelants d'`initFromAdminConfig` aient la même signature et la même garde. ⛔ Requise et sans défaut, jamais recomposée ici : elle passe par
   * `useMondeStable`, puis telle quelle à `initFromAdminConfig`. Gardien : `layoutCablage.test.ts`.
   */
  layoutTerritoire: LayoutMondePublic<'territoire'>
  /**
   * Story `backlog-lr-territoire-verdict-partage` (AC5) — `statuts_config` RÉSOLUE et région de
   * référence normalisée, par la page serveur : un graphique Liste rouge embarqué choisit la
   * Liste rouge de chaque espèce comme la page territoire et la fiche.
   */
  statutsConfig: ResolvedStatutsConfig
  regionRef: readonly string[]
}

function formatFilterValue(key: string, value: unknown): string {
  // Rangs taxonomiques : libellés français (registre, `valeursLatines`) ; les autres axes passent tels quels.
  const libelle = libellesValeursFiltre(key, value)
  if (Array.isArray(libelle)) return libelle.join(', ')
  return String(libelle)
}

export default function EmbedChartClient({ type, code, statKey, statsConfig, themeConfig, layoutTerritoire, statutsConfig, regionRef }: Props) {
  const { initFromAdminConfig, filters } = useAppStore()
  const layoutStable = useMondeStable(layoutTerritoire)

  useEffect(() => {
    // Positions 7 à 10 absentes : l'embed ne lit ni `statsOrder` ni `visibleStats`, le layout est
    // passé pour l'uniformité de la signature et de la garde (AC2 bis).
    initFromAdminConfig(statsConfig, [], undefined, undefined, undefined, themeConfig, undefined, undefined, undefined, undefined, layoutStable)
  }, [statsConfig, themeConfig, layoutStable, initFromAdminConfig])

  // ⚠️ Le prédicat remplace un `key !== 'activeFilters'` écrit à la main, qui ratait la SECONDE
  // clé d'état interne : `excludeIncompleteYear` est un BOOLÉEN dont le défaut est `true`, donc
  // il survivait au test `!== null && !== undefined` et le bandeau affichait, sur 100 % des
  // embeds et même sans aucun filtre posé, « excludeIncompleteYear : true » (clé brute, faute de
  // libellé). Seul call-site à itérer `FilterState` EN ENTIER — les autres partent d'une liste
  // `affectedByFilters` déjà filtrée, d'où le fait que la fuite n'existait qu'ici.
  const activeFilterSummary = Object.entries(filters)
    .filter(([key, value]) => isDisplayableFilterKey(key) && value !== null && value !== undefined)
    .map(([key, value]) => `${filterLabel(key)}\u00a0: ${formatFilterValue(key, value)}`)
    .join(' · ')

  const { loading, error } = useTerritoireData(type, code, statutsConfig, regionRef, false)
  // Story backlog-sensibilite-7 (AC8) : la mention de l'écran, au caractère près, sous le graphique intégré.
  // Story backlog-sensibilite-11 (D11-7) : l'intégration reproduit l'écran, mention sous le signal `encart`.
  const mentionDiffusion = useMentionDiffusionExport(code)

  const stat = STATS_REGISTRY.find(s => s.key === statKey)

  // Lazy lookup : seul le composant demandé est instancié
  const componentFactory: Partial<Record<string, (codeZone: string) => React.ReactElement>> = {
    GroupBubble: (c) => <GroupBubble codeZone={c} />,
    PhenoLine: (c) => <PhenoLine codeZone={c} />,
    RedListBar: (c) => <RedListBar codeZone={c} />,
    StatusTreemap: (c) => <StatusTreemap codeZone={c} />,
    GroupsEvolutionStream: (c) => <GroupsEvolutionStream codeZone={c} />,
    ObservationsAnnuellesBar: (c) => <ObservationsAnnuellesBar codeZone={c} />,
    BumpFamilles: (c) => <BumpFamilles codeZone={c} />,
    ScatterRichesseAbondance: (c) => <ScatterRichesseAbondance codeZone={c} />,
    NetworkGalaxie: (c) => <NetworkGalaxie codeZone={c} />,
    HeatmapMoisGroupe: (c) => <HeatmapMoisGroupe codeZone={c} />,
    SunburstTaxonomique: (c) => <SunburstTaxonomique codeZone={c} />,
    ChordGroupesStatuts: (c) => <ChordGroupesStatuts codeZone={c} />,
    ParallelCoordinatesFamilles: (c) => <ParallelCoordinatesFamilles codeZone={c} />,
    WaffleStatutsConservation: (c) => <WaffleStatutsConservation codeZone={c} />,
    TreemapTaxonomique: (c) => <TreemapTaxonomique codeZone={c} />,
    RichesseAnnuelleBar: (c) => <RichesseAnnuelleBar codeZone={c} />,
    BumpStatutsLR: (c) => <BumpStatutsLR codeZone={c} />,
    RadarComparaison: (c) => <RadarComparaison codeZone={c} />,
    SwarmplotEspeces: (c) => <SwarmplotEspeces codeZone={c} />,
  }

  if (!stat || !stat.component) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-500 text-sm">
        Graphique introuvable
      </div>
    )
  }

  const factory = componentFactory[stat.component]
  if (!factory) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-500 text-sm">
        Composant introuvable
      </div>
    )
  }

  const element = factory(code)

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-400 text-sm">
        Chargement…
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen text-red-400 text-sm">
        Erreur de chargement
      </div>
    )
  }

  return (
    <div className="w-screen h-screen p-4 flex flex-col">
      <div className="flex-1 min-h-0">
        <DashboardErrorBoundary statKey={stat.key}>
          {element}
        </DashboardErrorBoundary>
      </div>
      <div className="mt-2 shrink-0 text-center">
        <h3
          className="text-sm font-semibold truncate"
          style={{ color: 'var(--color-primary-ink-site)' }}
        >
          {stat.title}
        </h3>
        {activeFilterSummary && (
          <p className="text-xs italic mt-0.5 truncate" style={{ color: 'var(--color-primary-ink-site)', opacity: 0.65 }}>
            Filtres : {activeFilterSummary}
          </p>
        )}
        <MentionDiffusion visible={mentionDiffusion} className="mt-0.5" />
      </div>
    </div>
  )
}
