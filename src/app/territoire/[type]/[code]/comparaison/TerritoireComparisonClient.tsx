// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { estTypeGrille, libelleType, type TypeTerritoireResolu } from '@/lib/typesTerritoire'
import { useState, useEffect, useLayoutEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
// Story BAS-1bis — porte des NAVIGATIONS IMPÉRATIVES (le décor du prospect doit survivre
// au clic). Hors instance de démonstration, `usePreviewHref()` est l'identité.
import { usePreviewHref } from '@/components/PreviewProvider'
import { AlertTriangle } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import dynamic from 'next/dynamic'
import NoDataAnimation from '@/components/NoDataAnimation'
import { SHARING_COMPARISON_ENABLED } from '@/lib/featureFlags'
import { ComparisonColorProvider } from '@/contexts/ComparisonColorContext'
import { ComparisonScaleProvider } from '@/contexts/ComparisonScaleContext'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useComparisonColorMaps } from '@/hooks/useComparisonColorMaps'
import { useMondeStable } from '@/hooks/useMondeStable'
import { useClesAfficheesTerritoire } from '@/hooks/useGroupesAffichesTerritoire'
import type { LayoutMondePublic } from '@/lib/layoutConfig'
import { deriverDispositif } from '@/lib/layoutMonde'
import { segmentsDeLaSurface } from '@/lib/charts/composerAffichage'
import type { AdminConfig } from '@/lib/adminConfig'
import ComparisonHeader from './ComparisonHeader'
import ZoneSelector from './ZoneSelector'
import {
  ComparisonChartsForCode,
  ComparisonListCard,
  ComparisonStatCardMobile,
  buildComparisonComponentMap,
  useComparisonListStatsOrdered,
} from './ComparisonStatsGrid'
import {
  loadTerritoireSynthese,
  loadTerritoirePheno,
  loadTerritoireTaxonomie,
  loadTerritoireStatuts,
  loadTerritoireStats,
  type TerritoireStats,
} from '@/utils/csvLoader'
import { joinCommuneData, joinSpeciesData } from '@/utils/dataJoiner'
import { gateListePreferee, type ResolvedStatutsConfig } from '@/lib/statutsConfig'
import type { ColonneLr } from '@/lib/colonnesLr'
import { formatNumberFull } from '@/utils/formatters'
import { filterObservations, sommeNbObs } from '@/utils/filterUtils'
import { compteEspecesFeed } from '@/lib/especeComptable'
import { STATS_REGISTRY, type StatDefinition } from '@/lib/statsRegistry'
import { isComparisonGridStat } from '@/lib/comparisonStatsFilters'
import type { SyntheseInsee, PhenoMoisInsee, Taxonomie } from '@/types'
import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'
import { Spinner } from '@/components/ui/Spinner'

const ShareExportModal = dynamic(() => import('@/components/export/ShareExportModal'), { ssr: false })

const FicheIcon = ({ type, code }: { type: string; code: string }) => {
  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  return (
    <button
      onClick={(e) => { e.stopPropagation(); router.push(avecPreviewHref(`/territoire/${type}/${code}`)) }}
      className="shrink-0 p-2 rounded-lg transition-all duration-300 hover:drop-shadow-lg bg-white/20 hover:bg-white/30"
      title="Ouvrir la fiche"
    >
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="2">
        <defs>
          <linearGradient id="gradient-stroke-t" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--color-accent)" />
            <stop offset="100%" stopColor="#2d5016" />
          </linearGradient>
        </defs>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="url(#gradient-stroke-t)" />
        <path d="M14,2 L14,8 L20,8" stroke="url(#gradient-stroke-t)" />
        <path d="M16,13 L8,13 M16,17 L8,17 M10,9 L8,9" stroke="url(#gradient-stroke-t)" strokeWidth="1.5" opacity="0.9" />
      </svg>
    </button>
  )
}

interface Props {
  type: string
  codeBase: string
  statsConfig: AdminConfig['stats_config']
  /** Story backlog-territoires-5 (D5-11) : la liste résolue serveur (`getTypesTerritoire`). */
  typesTerritoire: TypeTerritoireResolu[]
  featuresConfig: AdminConfig['features']
  filtersConfig: AdminConfig['filters_config']
  basemapsConfig: AdminConfig['basemaps']
  themeConfig: AdminConfig['theme']
  shareConfig?: AdminConfig['share_config']
  shareMenuConfig?: AdminConfig['share_menu']
  mapConstraintsConfig?: AdminConfig['map_constraints']
  // Story 14-4 — flags beta déjà RÉSOLUS par le Server Component (cascade env>DB>défaut).
  betaFeatures?: AdminConfig['beta_features']
  /**
   * Story `backlog-sommaire-9` (AC1) : le monde `territoire` de `layout_config`, RÉSOLU par la page
   * serveur (projection publique). ⛔ Requise et sans défaut, jamais recomposée ici : elle passe par
   * `useMondeStable`, puis telle quelle à `initFromAdminConfig`. Gardien : `layoutCablage.test.ts`.
   */
  layoutTerritoire: LayoutMondePublic<'territoire'>
  /**
   * Story `backlog-lr-territoire-verdict-partage` (AC5) — `statuts_config` RÉSOLUE et région de
   * référence normalisée, par la page serveur. La Liste rouge de chaque espèce des DEUX zones
   * comparées se choisit avec elles (`joinSpeciesData`). Requises : un câblage coupé rendrait la
   * comparaison muette sur la préférence du tenant, sans rien casser.
   */
  statutsConfig: ResolvedStatutsConfig
  regionRef: readonly string[]
  /**
   * Story `backlog-liste-patrimoniale-colonnes-lr` (AC6) : colonnes de Listes rouges du tableau
   * patrimonial, résolues par la page serveur (en-têtes compris), transmises aux deux zones.
   */
  colonnesLr: readonly ColonneLr[]
}

export default function TerritoireComparisonClient({ type, codeBase, statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareConfig, shareMenuConfig, mapConstraintsConfig, betaFeatures, layoutTerritoire, statutsConfig, regionRef, colonnesLr }: Props) {
  // Préférence GATÉE (une liste masquée n'est pas honorée, règle S6).
  const listePreferee = gateListePreferee(statutsConfig)
  const router = useRouter()
  const avecPreviewHrefPage = usePreviewHref()
  const {
    communeData,
    updateCommuneData,
    speciesData,
    updateSpeciesData,
    filters,
    resetMapView,
    visibleStats,
    initFromAdminConfig,
    resetAdminFiltersConfig,
    adminEnabledStats,
  } = useAppStore()

  // Story `backlog-sommaire-9` (AC1 ter) : le monde gardé par valeur, comme sur la page territoire :
  // une référence refaite par un rechargement RSC rejouerait le nettoyage et réinitialiserait le store.
  const layoutStable = useMondeStable(layoutTerritoire)
  // Story `backlog-sommaire-11a` : le dispositif de sections, dérivé une fois sur la valeur stable.
  const dispositif = useMemo(() => deriverDispositif(layoutStable), [layoutStable])
  // Story `backlog-sommaire-12` (AC15) : la sortie unique, sur le catalogue de la page territoire
  // (registre filtré par l'admin), pour les trois chipsets de l'en-tête. Aucun sommaire ici.
  const segmentsSurface = useMemo(
    () =>
      segmentsDeLaSurface<string>(
        dispositif.blocs,
        new Set(STATS_REGISTRY.filter((s) => adminEnabledStats === null || adminEnabledStats.includes(s.key)).map((s) => s.key)),
      ),
    [dispositif.blocs, adminEnabledStats],
  )

  useLayoutEffect(() => {
    initFromAdminConfig(statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareMenuConfig, mapConstraintsConfig, betaFeatures, shareConfig, layoutStable)
    return () => { resetAdminFiltersConfig() }
  }, [statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareConfig, shareMenuConfig, mapConstraintsConfig, betaFeatures, layoutStable, initFromAdminConfig, resetAdminFiltersConfig])

  const hasVisibleFilters = filtersConfig.length > 0 && filtersConfig.some(f => f.enabled)

  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [selectedCode, setSelectedCode] = useState<string>('')
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingComparison, setIsLoadingComparison] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [allZones, setAllZones] = useState<TerritoireStats[]>([])
  const [nomBase, setNomBase] = useState<string>(codeBase)
  const [nomComparison, setNomComparison] = useState<string>('')

  const chartRamp = useChartRamp()
  // Story backlog-territoires-5 (D5-8) : le libellé du registre pour un type générique.
  const typeLabel = libelleType(type, typesTerritoire, 'pluriel')
  const typeLabelSingular = libelleType(type, typesTerritoire, 'singulier')

  const listStatsOrdered = useComparisonListStatsOrdered()

  const comparisonColorMaps = useComparisonColorMaps(codeBase, selectedCode, communeData, speciesData, chartRamp)

  const handleReturnHome = () => {
    resetMapView()
    router.push(avecPreviewHrefPage('/territoires'))
  }

  useEffect(() => {
    loadBaseData()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (selectedCode) loadComparisonData(selectedCode)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCode])

  const loadBaseData = async () => {
    setIsLoading(true)
    setError(null)
    try {
      // Pour une grille (`mailles`, `m5`…, famille `grille`, story backlog-territoires-7, D7-3), on
      // saute l'appel : une maille n'a ni nom propre (le code suffit comme label de base) ni liste
      // latérale, et le sélecteur de comparaison reste vide (cohérent avec la Sidebar pour ce
      // type). La vue `territoire_stats_summary` les porte pourtant (la choroplèthe en dépend) :
      // c'est un choix d'interface, pas un manque de données.
      const statsPromise: Promise<TerritoireStats[]> = estTypeGrille(type, typesTerritoire)
        ? Promise.resolve([])
        : loadTerritoireStats(type)
      const [syntheseData, phenoData, taxonomieData, statutsPayload, statsData] = await Promise.all([
        loadTerritoireSynthese(type, codeBase) as Promise<SyntheseInsee[]>,
        loadTerritoirePheno(type, codeBase) as Promise<PhenoMoisInsee[]>,
        loadTerritoireTaxonomie(type, codeBase) as Promise<Taxonomie[]>,
        loadTerritoireStatuts(type, codeBase),
        statsPromise,
      ])

      const communeDataMap = joinCommuneData(syntheseData, phenoData)
      const speciesDataMap = joinSpeciesData(
        syntheseData,
        taxonomieData,
        statutsPayload.listesRouges ?? [],
        statutsPayload.statuts ?? [],
        regionRef,
        listePreferee,
        statutsConfig.patrimoniale
      )

      const zoneStat = statsData.find((s: TerritoireStats) => s.code === codeBase)
      const nom = zoneStat?.nom ?? codeBase
      setNomBase(nom)
      setAllZones(statsData)

      const zoneDetail = communeDataMap.get(codeBase)
      if (zoneDetail) {
        zoneDetail.nom = nom
        updateCommuneData(codeBase, zoneDetail)
      }
      updateSpeciesData(speciesDataMap)
    } catch (err) {
      console.error('❌ Erreur chargement données territoire de base:', err)
      setError('Erreur lors du chargement des données')
    } finally {
      setIsLoading(false)
    }
  }

  const loadComparisonData = async (code: string) => {
    setIsLoadingComparison(true)
    try {
      const [syntheseData, phenoData, taxonomieData, statutsPayload] = await Promise.all([
        loadTerritoireSynthese(type, code) as Promise<SyntheseInsee[]>,
        loadTerritoirePheno(type, code) as Promise<PhenoMoisInsee[]>,
        loadTerritoireTaxonomie(type, code) as Promise<Taxonomie[]>,
        loadTerritoireStatuts(type, code),
      ])

      const communeDataMap = joinCommuneData(syntheseData, phenoData)
      const speciesDataMap = joinSpeciesData(
        syntheseData,
        taxonomieData,
        statutsPayload.listesRouges ?? [],
        statutsPayload.statuts ?? [],
        regionRef,
        listePreferee,
        statutsConfig.patrimoniale
      )

      const zoneStat = allZones.find((s: TerritoireStats) => s.code === code)
      const nom = zoneStat?.nom ?? code
      setNomComparison(nom)

      const zoneDetail = communeDataMap.get(code)
      if (zoneDetail) {
        zoneDetail.nom = nom
        updateCommuneData(code, zoneDetail)
      }
      updateSpeciesData(speciesDataMap)
    } catch (err) {
      console.error('❌ Erreur chargement données territoire de comparaison:', err)
    } finally {
      setIsLoadingComparison(false)
    }
  }

  const filteredZones = allZones
    .filter(z => z.code !== codeBase && (z.nom ?? z.code ?? '').toLowerCase().includes(searchTerm.toLowerCase()))
    .sort((a, b) => (a.nom ?? a.code ?? '').localeCompare(b.nom ?? b.code ?? ''))

  const getFilteredStats = (code: string) => {
    const zone = communeData?.get(code)
    if (!zone || !speciesData) return { totalObs: 0, totalEsp: 0 }

    const filtered = filterObservations(zone.observations, speciesData, { ...filters, selectedDiffusion: null })

    // story 28-3.3 (AC10) — source UNIQUE `sommeNbObs` (cf. `KpiCards` / `TerritoirePageClient`).
    const totalObs = sommeNbObs(filtered)
    // Comme le bandeau (`compteEspecesFeed`) : les espèces, pas les taxons.
    const totalEsp = compteEspecesFeed(filtered)

    return { totalObs, totalEsp }
  }

  const filteredStatsBase = getFilteredStats(codeBase)
  const filteredStatsComparison = selectedCode ? getFilteredStats(selectedCode) : null

  // Mobile interleaved : stats à rendre + componentMaps mémoïsés (placés avant tout early
  // return pour respecter Rules of Hooks — ne se recalcule que si une dépendance change).
  // Story `backlog-sommaire-11b` (AC4) : l'ordre AFFICHÉ (groupes du hook, aplatis), jamais
  // `statsOrder` brut, comme la grille de bureau (`ComparisonChartsForCode`).
  const ordreAffiche = useClesAfficheesTerritoire()
  const mobileRegularStats: StatDefinition[] = useMemo(
    () => ordreAffiche
      .map(key => STATS_REGISTRY.find(s => s.key === key))
      .filter((s): s is StatDefinition => s !== undefined && isComparisonGridStat(s, visibleStats)),
    [ordreAffiche, visibleStats]
  )
  const mobileBaseMap = useMemo(
    () => buildComparisonComponentMap(codeBase, selectedCode, nomBase, nomComparison),
    [codeBase, selectedCode, nomBase, nomComparison]
  )
  const mobileCompMap = useMemo(
    () => selectedCode ? buildComparisonComponentMap(selectedCode, codeBase, nomComparison, nomBase) : {},
    [codeBase, selectedCode, nomBase, nomComparison]
  )

  if (isLoading) {
    return <FicheLoadingScreen />
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="modern-card shadow-xl rounded-2xl p-12 text-center">
          <div className="mb-6 flex justify-center"><AlertTriangle size={60} color="var(--color-accent-ink-site)" /></div>
          <h2 className="text-2xl font-bold text-gradient mb-4">Erreur</h2>
          <p className="data-label-unified text-lg mb-6">{error}</p>
          <button onClick={handleReturnHome} className="modern-card hover:shadow-lg transition-all duration-200 px-6 py-3 rounded-xl">
            <span className="data-label-unified font-medium">Retour à l&apos;accueil</span>
          </button>
        </div>
      </div>
    )
  }

  if (!communeData?.get(codeBase)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="modern-card shadow-xl rounded-2xl p-12 text-center">
          <NoDataAnimation message={`Aucune donnée disponible pour ${codeBase}`} size="large" />
          <h2 className="text-2xl font-bold text-gradient mb-6 mt-6">Zone non trouvée</h2>
          <button onClick={handleReturnHome} className="modern-card hover:shadow-lg transition-all duration-200 px-6 py-3 rounded-xl">
            <span className="data-label-unified font-medium">Retour à l&apos;accueil</span>
          </button>
        </div>
      </div>
    )
  }

  // ⚠️ Story 28-4.4 (D5) : la hauteur de `ZoneSelector` arrive en CLASSE, plus en `style={{ height }}`.
  // Une chaîne de hauteur qui traverse une frontière de composant est opaque à toute garde
  // statique : elle vaut `'50vh'` au call-site et `height` ici, donc le marcheur de G4 ne
  // voit ni l'un ni l'autre si la valeur transite un jour par une variable.
  // ⚠️ Les valeurs arbitraires Tailwind n'admettent pas d'espace : `h-[calc(100dvh_-_200px)]`.
  // Un espace produit une classe silencieusement non générée, donc une hauteur `auto`.
  // ⛔ `ZoneSelector` est un composant de MODULE (backlog-smartphone-14, D14-2) : déclaré ici, il
  // remontait à chaque lettre et le champ perdait le focus. Ses valeurs passent en props.
  const selecteurProps = {
    typeLabel,
    type,
    zones: filteredZones,
    searchTerm,
    onSearchChange: setSearchTerm,
    selectedCode,
    onSelect: setSelectedCode,
  }

  const ZoneHeader = ({ code, nom, stats, showFiche, stretch }: { code: string; nom: string; stats: { totalObs: number; totalEsp: number }; showFiche?: boolean; stretch?: boolean }) => (
    <div className={`modern-card shadow-xl fade-in-up${stretch ? ' h-full flex flex-col justify-center' : ''}`}>
      <div className="p-4 text-center">
        <p className="data-label-unified text-xs mb-0.5">{typeLabelSingular}</p>
        <h2 className="text-xl font-bold mb-3 leading-snug">
          <span className="text-gradient">{nom}</span>
        </h2>
        <div className="flex justify-center gap-4 items-center">
          <div className="text-center">
            <div className="text-lg font-bold text-gradient">{formatNumberFull(stats.totalObs)}</div>
            <div className="data-label-unified">Observations</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-gradient">{formatNumberFull(stats.totalEsp)}</div>
            <div className="data-label-unified">Espèces</div>
          </div>
          {showFiche && <FicheIcon type={type} code={code} />}
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen w-full full-width-layout pt-[env(safe-area-inset-top)]">
      <main className="w-full full-width-layout px-6 py-8">
        <ComparisonHeader
          type={type}
          codeBase={codeBase}
          hasVisibleFilters={hasVisibleFilters}
          dispositif={dispositif}
          segments={segmentsSurface}
          onOpenShareModal={() => setShareModalOpen(true)}
        />

        <ComparisonScaleProvider resetKey={selectedCode || ''}>
        <ComparisonColorProvider maps={comparisonColorMaps}>
        {/* Desktop : côte à côte */}
        <div className="hidden lg:block">
          {selectedCode && !isLoadingComparison && filteredStatsComparison && communeData?.get(selectedCode) ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <ZoneHeader code={codeBase} nom={nomBase} stats={filteredStatsBase} stretch />
                <ZoneHeader code={selectedCode} nom={nomComparison} stats={filteredStatsComparison} showFiche stretch />
              </div>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-6"><ComparisonChartsForCode code={codeBase} nom="" compCode={selectedCode} currentLabel={nomBase} compLabel={nomComparison} /></div>
                <div className="space-y-6"><ComparisonChartsForCode code={selectedCode} nom="" compCode={codeBase} currentLabel={nomComparison} compLabel={nomBase} /></div>
              </div>
              {/* Listes en bas — grille côte à côte avec items-stretch pour hauteur équilibrée */}
              {listStatsOrdered.map(stat => (
                <div key={stat.key} className="grid grid-cols-2 gap-6 items-stretch">
                  <ComparisonListCard code={codeBase} nom="" stat={stat} fromHref={`/territoire/${type}/${codeBase}`} colonnesLr={colonnesLr} />
                  <ComparisonListCard code={selectedCode} nom="" stat={stat} fromHref={`/territoire/${type}/${selectedCode}`} colonnesLr={colonnesLr} />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-6">
                <ZoneHeader code={codeBase} nom={nomBase} stats={filteredStatsBase} />
                {selectedCode && <ComparisonChartsForCode code={codeBase} nom="" />}
              </div>
              <div className="space-y-6">
                {selectedCode && isLoadingComparison ? (
                  <div className="modern-card shadow-xl rounded-2xl p-12 text-center">
                    <Spinner taille={64} surface="comparaison" className="mx-auto mb-4" />
                    <p className="data-label-unified text-lg">Chargement des données...</p>
                  </div>
                ) : (
                  <ZoneSelector {...selecteurProps} hauteurClasse="h-[calc(100dvh_-_200px)]" />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Mobile : empilé */}
        <div className="lg:hidden space-y-6">
          <ZoneHeader code={codeBase} nom={nomBase} stats={filteredStatsBase} />

          {selectedCode && isLoadingComparison ? (
            <div className="modern-card shadow-xl rounded-2xl p-8 text-center">
              <Spinner taille={48} surface="comparaison" className="mx-auto mb-3" />
              <p className="data-label-unified">Chargement des données...</p>
            </div>
          ) : selectedCode && filteredStatsComparison && communeData?.get(selectedCode) ? (
            <ZoneHeader code={selectedCode} nom={nomComparison} stats={filteredStatsComparison} showFiche />
          ) : (
            // D14-1 (backlog-smartphone-14) : la hauteur de l'écran, CONSTANTE. `svh` est la hauteur
            // barre d'URL déployée : le cadre ne bouge pas sous le doigt quand la page défile et que
            // la barre se rétracte (F2, l'ancien `h-[50dvh]` suivait la barre). Repli écrit si le
            // gate iPhone montre une bande vide gênante barre rétractée : `h-dvh`, et la secousse
            // devient une dette acceptée. Jamais `vh` nu, jamais `h-screen` (G4).
            <ZoneSelector {...selecteurProps} hauteurClasse="h-svh" />
          )}

          {selectedCode && !isLoadingComparison && communeData?.get(selectedCode) && (
            <div className="space-y-6">
              {/* Graphiques standards interleaved (base, comparaison, base, comparaison…) */}
              {mobileRegularStats.flatMap(stat => [
                <ComparisonStatCardMobile key={`${stat.key}-${codeBase}`} stat={stat} code={codeBase} nom={nomBase} componentMap={mobileBaseMap} />,
                <ComparisonStatCardMobile key={`${stat.key}-${selectedCode}`} stat={stat} code={selectedCode} nom={nomComparison} componentMap={mobileCompMap} />,
              ])}
              {/* Listes en dernier, dans l'ordre dérivé tableOrder */}
              {listStatsOrdered.flatMap(stat => [
                <ComparisonListCard key={`${stat.key}-${codeBase}`} code={codeBase} nom={nomBase} stat={stat} fromHref={`/territoire/${type}/${codeBase}`} colonnesLr={colonnesLr} />,
                <ComparisonListCard key={`${stat.key}-${selectedCode}`} code={selectedCode} nom={nomComparison} stat={stat} fromHref={`/territoire/${type}/${selectedCode}`} colonnesLr={colonnesLr} />,
              ])}
            </div>
          )}
        </div>
        </ComparisonColorProvider>
        </ComparisonScaleProvider>
      </main>

      {SHARING_COMPARISON_ENABLED && (
        <ShareExportModal
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          type={type}
          code={codeBase}
          nomZone={nomBase}
          initialTab="partager"
        />
      )}
    </div>
  )
}
