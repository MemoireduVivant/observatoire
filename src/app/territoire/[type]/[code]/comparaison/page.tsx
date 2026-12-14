// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Story BAS-1 (AC2) — porte UNIQUE des surfaces publiques (`getAdminConfigCached` un
// pour un). Sans preview : chemin et cache d'aujourd'hui, à l'identique.
import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
import { resolveBetaFeatures } from '@/lib/betaFeatures'
import { resolveLayoutConfig } from '@/lib/layoutConfig'
import { resolveOutlineWidthFactor } from '@/lib/choroplethStyle'
import { couleursContourTheme } from '@/lib/polygonOutline'
import TerritoireComparisonClient from './TerritoireComparisonClientLoader'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { regionRefDepuisConfig } from '@/lib/regionRef'
import { resoudreColonnesLr } from '@/lib/nomsListesLr'
import { resolveDiffusionAffichage } from '@/lib/diffusionAffichageCore'

interface Props {
  params: Promise<{
    type: string
    code: string
  }>
}

export default async function TerritoireComparisonPage({ params }: Props) {
  const { type, code } = await params
  const adminConfig = await getAdminConfigForRequest()
  // Story backlog-territoires-5 (D5-1, D5-11) : la liste des types, résolue ici, avec la valeur prévisualisée.
  const typesTerritoire = await getTypesTerritoire(adminConfig.territories_config)
  // Story 14-4 (D2) — valeur RÉSOLUE (cascade env>DB>défaut OFF), pas l'état brut DB : cette
  // page monte elle aussi la modale de partage, dont les onglets beta sont gatés en amont.
  // Story BAS-1 (AC12) — court-circuit du bac à sable : la valeur du visiteur, déjà en main
  // dans `adminConfig`, entre AVANT la cascade `BETA_*`. Sans cet argument, un
  // `?preview={"beta_features":…}` serait accepté par Zod, mergé par l'aiguillage, et **lu par
  // personne** : curseur mort dans la démonstration, suite verte.
  // ⚠️ L'oublier ne casse RIEN et ne rougit nulle part (l'argument est optionnel) — c'est le
  // test de câblage qui monte la garde, pas le compilateur.
  const betaFeatures = await resolveBetaFeatures(adminConfig.beta_features)

  // Story `backlog-lr-territoire-verdict-partage` (AC5) — la Liste rouge de chaque espèce se
  // CHOISIT côté client (`joinSpeciesData`, règle partagée d'INV-007), avec la préférence du
  // tenant et sa région de référence. Valeurs RÉSOLUES ici, depuis la configuration effective
  // (preview du bac à sable compris) : `resolveStatutsConfig` est le seul juge de la clé, et la
  // région est normalisée par la même dérivation que les routes.
  // ⚠️ Les oublier ne casserait rien de visible : chaque badge retomberait sur la règle sans
  // préférence, et la page divergerait de sa fiche. Gardien : `lrVerdictTerritoireCablage.test.ts`.
  const statutsConfig = resolveStatutsConfig(adminConfig.statuts_config)
  const regionRef = regionRefDepuisConfig(adminConfig.region_ref)
  // Story `backlog-liste-patrimoniale-colonnes-lr` (AC6) : même résolution que la page territoire.
  const colonnesLr = await resoudreColonnesLr(adminConfig.stats_config)
  // Story `backlog-sommaire-9` (AC1) : le monde `territoire` de `layout_config`, RÉSOLU ici sur la
  // configuration effective (preview du bac à sable compris) : sans ligne, la dérivation historique
  // de `stats_config[].order`. Seule la projection publique descend (`ajoutees` et `inconnus` servent
  // l'éditeur), jamais la valeur brute. Le client la stabilise (`useMondeStable`) et le store en tire
  // l'ordre initial de `statsOrder`, comme sur la page territoire. Gardien : `layoutCablage.test.ts`.
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', adminConfig.layout_config, {
    stats_config: adminConfig.stats_config,
    visu_config: adminConfig.visu_config,
  })
  const layoutTerritoire = { blocs, presentation, origine }
  return (
    <TerritoireComparisonClient
      type={type}
      codeBase={code}
      statsConfig={adminConfig.stats_config}
      typesTerritoire={typesTerritoire}
      featuresConfig={adminConfig.features}
      filtersConfig={adminConfig.filters_config}
      basemapsConfig={adminConfig.basemaps}
      themeConfig={adminConfig.theme}
      shareConfig={adminConfig.share_config}
      shareMenuConfig={adminConfig.share_menu}
      mapConstraintsConfig={adminConfig.map_constraints}
      betaFeatures={betaFeatures}
      layoutTerritoire={layoutTerritoire}
      statutsConfig={statutsConfig}
      regionRef={regionRef}
      colonnesLr={colonnesLr}
      // Épaisseur des contours de l'export (backlog-admin-27), preview compris.
      facteurContour={resolveOutlineWidthFactor(adminConfig.choropleth_style)}
      // Couleur des voisins de l'export, celle du thème du tenant (backlog-admin-28, AC4).
      couleursContour={couleursContourTheme(adminConfig.theme)}
      // Story backlog-sensibilite-11 (D11-13) : hachures et compteur de carte suivent la clé, preview compris.
      diffusionAffichage={resolveDiffusionAffichage(adminConfig.diffusion_affichage)}
    />
  )
}
