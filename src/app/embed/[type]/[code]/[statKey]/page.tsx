// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Story BAS-1 (AC2) — porte UNIQUE des surfaces publiques (`getAdminConfigCached` un
// pour un). Sans preview : chemin et cache d'aujourd'hui, à l'identique.
import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { resolveLayoutConfig } from '@/lib/layoutConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import EmbedChartClient from './EmbedChartClientLoader'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { regionRefDepuisConfig } from '@/lib/regionRef'
import { resolveDiffusionAffichage } from '@/lib/diffusionAffichageCore'
// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1, D10). Le RootLayout
// remplace déjà le contenu ; ce second filet garantit que le client du graphique (qui appelle les
// API) n'est jamais monté, même si le layout perdait son `x-pathname`.
import { lireEtatSiteAccess } from '@/lib/siteAccessEtat'
import { barriereActive } from '@/lib/siteAccessCore'
import ContenuReserve from '@/components/ContenuReserve'

interface PageProps {
  params: Promise<{
    type: string
    code: string
    statKey: string
  }>
}

export default async function EmbedPage({ params }: PageProps) {
  const { type, code, statKey } = await params
  if (barriereActive(await lireEtatSiteAccess())) return <ContenuReserve />
  const adminConfig = await getAdminConfigForRequest()

  // Feature gate: embed désactivé par l'admin
  if (adminConfig.features.chart_embed === false) {
    return <div className="flex items-center justify-center h-screen text-gray-500 text-sm">Embed désactivé</div>
  }

  // Validation type territoire et statKey. Story backlog-territoires-5 (AC6) : un type de la base,
  // servi par la VM générique, s'intègre comme un historique ; `resolveTerritoireConfig` est la
  // même liste blanche que celle des routes.
  if (!(await resolveTerritoireConfig(type)) || !STATS_REGISTRY.find(s => s.key === statKey)) {
    return <div className="flex items-center justify-center h-screen text-gray-500 text-sm">Paramètres invalides</div>
  }

  // Story `backlog-lr-territoire-verdict-partage` (AC5) — la Liste rouge de chaque espèce se
  // CHOISIT côté client (`joinSpeciesData`, règle partagée d'INV-007), avec la préférence du
  // tenant et sa région de référence. Valeurs RÉSOLUES ici, depuis la configuration effective
  // (preview du bac à sable compris) : `resolveStatutsConfig` est le seul juge de la clé, et la
  // région est normalisée par la même dérivation que les routes.
  // ⚠️ Les oublier ne casserait rien de visible : chaque badge retomberait sur la règle sans
  // préférence, et la page divergerait de sa fiche. Gardien : `lrVerdictTerritoireCablage.test.ts`.
  const statutsConfig = resolveStatutsConfig(adminConfig.statuts_config)
  const regionRef = regionRefDepuisConfig(adminConfig.region_ref)

  // Story `backlog-sommaire-9` (AC1) : même résolution que la page territoire. Le graphique intégré
  // ne lit pas l'ordre ; il reçoit le monde pour que les trois appelants d'`initFromAdminConfig`
  // aient la même signature et la même garde (`layoutCablage.test.ts`).
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', adminConfig.layout_config, {
    stats_config: adminConfig.stats_config,
    visu_config: adminConfig.visu_config,
  })
  const layoutTerritoire = { blocs, presentation, origine }

  return (
    <EmbedChartClient
      type={type}
      code={code}
      statKey={statKey}
      statsConfig={adminConfig.stats_config}
      themeConfig={adminConfig.theme}
      layoutTerritoire={layoutTerritoire}
      statutsConfig={statutsConfig}
      regionRef={regionRef}
      // Story backlog-sensibilite-11 (D11-7) : l'intégration reproduit l'écran, preview compris.
      diffusionAffichage={resolveDiffusionAffichage(adminConfig.diffusion_affichage)}
    />
  )
}
