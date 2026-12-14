// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { Metadata } from 'next'
import { libelleType } from '@/lib/typesTerritoire'
import { getAdminConfigForRequest, getMondesPrevisualises } from '@/lib/adminConfigEffective'
import { attributionGeo } from '@/lib/attributionGeo'
import { resolveOutlineWidthFactor } from '@/lib/choroplethStyle'
import { couleursContourTheme } from '@/lib/polygonOutline'
import { getStatInfoOverrides } from '@/lib/statInfo'
import { assertMondeActif } from '@/lib/appMode'
import { resolveBetaFeatures } from '@/lib/betaFeatures'
import { resolveKpiPlacement, territoireKpiEpingle } from '@/lib/kpiPlacement'
import { resolveLayoutConfig } from '@/lib/layoutConfig'
import { parseUrlMapTerritoire } from '@/lib/carteTerritoireDefaut'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import TerritoirePageClient from './TerritoirePageClientLoader'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { regionRefDepuisConfig } from '@/lib/regionRef'
import { resoudreColonnesLr } from '@/lib/nomsListesLr'
import { resolveDiffusionAffichage } from '@/lib/diffusionAffichageCore'
import { lireZoneSansObservation } from '@/lib/zoneSansObservation'

interface PageProps {
  params: Promise<{
    type: string
    code: string
  }>
  /**
   * Story `backlog-perf-carte-mailles-territoire` (B12b, D9) — cette page ne déclarait **aucun**
   * `searchParams` ; il a fallu l'ajouter pour lire `?map=`.
   *
   * ⚠️ **Lu ICI, côté serveur, et jamais par `useSearchParams()`** : c'est le patron de la fiche,
   * et il évite de faire basculer l'arbre de cette page en rendu client pour un paramètre que le
   * serveur connaît déjà.
   */
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { type, code } = await params
  // Story A5a (D-5a-7, AC11) — le titre d'onglet attribuait CHAQUE page territoire de CHAQUE
  // tenant au GON (« Observatoire Geonature GON ») : une fausse provenance, la première chose vue
  // et la plus facile à photographier. Il porte désormais le nom de l'observatoire du tenant, lu
  // par la seule porte autorisée (`previewCablage.test.ts`). ⛔ Repli NEUTRE, jamais une marque.
  const config = await getAdminConfigForRequest()
  const nomObservatoire = config.seo?.title?.trim() || GENERIC_PRODUCT_NAME
  // Story backlog-territoires-5 (D5-8) : le libellé du registre pour un type générique, jamais l'identifiant.
  const label = libelleType(type, await getTypesTerritoire(config.territories_config), 'singulier')

  return {
    title: `${label} ${code} - ${nomObservatoire}`,
    description: `Données naturalistes — ${label} ${code}`,
  }
}

export default async function TerritoirePage({ params, searchParams }: PageProps) {
  // Story 12-1 (AC3) — garde du monde Territoires.
  // Story backlog-admin-04a (AC5) — le mode prévisualisé passe EN ARGUMENT (jamais lu dans appMode.ts).
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('territoire', apercuMode)
  const { type, code } = await params
  const sp = await searchParams

  // Story B12b (D9/AC03) — `?map=` honore le VISITEUR sur TOUS les types, y compris ceux dont le
  // défaut est l'autre vue. ⛔ Il ne re-décide PAS du périmètre de D1 : un `?map=mailles` sur une
  // commune sert bien la répartition, parce que c'est ce que le visiteur a demandé — le périmètre
  // gouverne le DÉFAUT, pas ce qu'on autorise.
  // ⚠️ Valeur inconnue ⇒ `undefined` ⇒ repli sur le défaut du produit. Jamais de coercition : un
  // lien forgé ne doit pas pouvoir choisir par accident.
  const urlMap = parseUrlMapTerritoire(Array.isArray(sp?.map) ? sp.map[0] : sp?.map)

  // Story BAS-1 (AC3) — MIGRATION du call-site historique vers la porte unique.
  //
  // Cette page lisait `searchParams.preview` elle-même et mergeait sur
  // `DEFAULT_ADMIN_CONFIG`. Deux choses changent, toutes deux voulues :
  //
  // 1. **La source** est désormais le header `x-preview-config` posé par le middleware —
  //    donc le preview passe par le gate `SANDBOX_ADMIN_ENABLED` (AC4). Sans le flag, un
  //    `?preview=` est INERTE ici comme partout ailleurs. Retrait de fonctionnalité assumé
  //    (AC14) : aucun code ne produit ces liens, et personne ne les écrit à la main.
  // 2. **Le socle du merge** est la configuration LIVE, plus les défauts d'usine — un lien
  //    qui ne porte qu'un thème ne fait plus disparaître le reste de l'instance.
  const adminConfig = await getAdminConfigForRequest()
  // Story backlog-territoires-5 (D5-1, D5-11) : la liste des types, résolue ici, avec la valeur prévisualisée.
  const typesTerritoire = await getTypesTerritoire(adminConfig.territories_config)

  // story 19-15 — overrides désormais indexés par monde ; le dashboard territoire ne consomme
  // que la slice 'territoire' (le câblage de la slice 'fiche' est porté par 19-16).
  const statInfoOverrides = await getStatInfoOverrides()

  // Story 14-4 (D2) — la cascade beta (env > DB > défaut OFF) est résolue ICI, côté serveur,
  // et c'est la valeur RÉSOLUE qui descend au client. Volontairement PAS `adminConfig.beta_features`
  // (état brut DB, réservé à l'écran admin) : l'override `BETA_*` n'existe pas dans le navigateur
  // — un helper server-only dont le résultat ne descendrait pas serait inerte sur la seule
  // surface qu'il pilote.
  // Story BAS-1 (AC12) — court-circuit du bac à sable : la valeur du visiteur, déjà en main
  // dans `adminConfig`, entre AVANT la cascade `BETA_*`. Sans cet argument, un
  // `?preview={"beta_features":…}` serait accepté par Zod, mergé par l'aiguillage, et **lu par
  // personne** : curseur mort dans la démonstration, suite verte.
  // ⚠️ L'oublier ne casse RIEN et ne rougit nulle part (l'argument est optionnel) — c'est le
  // test de câblage qui monte la garde, pas le compilateur.
  const betaFeatures = await resolveBetaFeatures(adminConfig.beta_features)

  // Story `backlog-kpi-placement-3-admin-et-territoire` — PRÉDICAT résolu ici, côté serveur, et
  // c'est LUI qui descend au client, jamais la valeur brute.
  // ⚠️ `resolveKpiPlacement` prend DEUX arguments par contrat (story 1) : l'oublier compilerait
  // et rendrait `'flux'`, c'est-à-dire le statu quo — un câblage manquant qui ne rougirait nulle
  // part. Le prédicat, lui, est unique pour les TROIS décisions de rendu (remontée, exclusion du
  // flux, neutralisation du doublon d'en-tête) : la page ne transmet donc qu'un seul booléen.
  const kpiEpingle = territoireKpiEpingle(resolveKpiPlacement('territoire', adminConfig.kpi_placement))

  // Story `backlog-sommaire-9` (AC1) : le monde `territoire` de `layout_config`, RÉSOLU ici sur la
  // configuration effective (preview du bac à sable compris) : sans ligne, la dérivation historique
  // de `stats_config[].order`. Seule la projection publique descend (`ajoutees` et `inconnus` servent
  // l'éditeur), jamais la valeur brute. Le client la stabilise (`useMondeStable`) et le store en tire
  // l'ordre initial de `statsOrder`. Gardien : `layoutCablage.test.ts`.
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', adminConfig.layout_config, {
    stats_config: adminConfig.stats_config,
    visu_config: adminConfig.visu_config,
  })
  const layoutTerritoire = { blocs, presentation, origine }

  // Story `backlog-lr-territoire-verdict-partage` (AC5) — la Liste rouge de chaque espèce se
  // CHOISIT côté client (`joinSpeciesData`, règle partagée d'INV-007), avec la préférence du
  // tenant et sa région de référence. Valeurs RÉSOLUES ici, depuis la configuration effective
  // (preview du bac à sable compris) : `resolveStatutsConfig` est le seul juge de la clé, et la
  // région est normalisée par la même dérivation que les routes.
  // ⚠️ Les oublier ne casserait rien de visible : chaque badge retomberait sur la règle sans
  // préférence, et la page divergerait de sa fiche. Gardien : `lrVerdictTerritoireCablage.test.ts`.
  const statutsConfig = resolveStatutsConfig(adminConfig.statuts_config)
  const regionRef = regionRefDepuisConfig(adminConfig.region_ref)

  // Story `backlog-liste-patrimoniale-colonnes-lr` (AC3) : colonnes de Listes rouges du tableau
  // patrimonial, en-têtes nommés depuis la base, résolues UNE fois ici : le tableau et son export
  // lisent cette liste. Sans réglage, `[]` et aucune requête. Gardien : `colonnesLrCablage.test.ts`.
  const colonnesLr = await resoudreColonnesLr(adminConfig.stats_config)

  // Story `backlog-zones-vides-2-communes` (AC8) : une zone que l'accueil montre « 0 obs. », ouverte
  // par son URL, dit qu'elle n'a aucune observation au lieu de « Zone non trouvée ». `null` sans le
  // réglage, pour une zone observée ou hors du périmètre : rien ne change.
  const zoneSansObservation = await lireZoneSansObservation(type, code)

  return (
    <TerritoirePageClient
      type={type}
      code={code}
      statsConfig={adminConfig.stats_config}
      typesTerritoire={typesTerritoire}
      featuresConfig={adminConfig.features}
      filtersConfig={adminConfig.filters_config}
      basemapsConfig={adminConfig.basemaps}
      themeConfig={adminConfig.theme}
      shareConfig={adminConfig.share_config}
      shareMenuConfig={adminConfig.share_menu}
      mapConstraintsConfig={adminConfig.map_constraints}
      // Story A3 (AC11) — valeur RÉSOLUE côté serveur (patron `kpiEpingle`). Cette page
      // trace le CONTOUR du territoire : sur l'instance PNR c'est le polygone OSM sous
      // ODbL, dont l'attribution est obligatoire.
      attributionGeo={attributionGeo(adminConfig.seo)}
      betaFeatures={betaFeatures}
      statInfoOverrides={statInfoOverrides.territoire}
      kpiEpingle={kpiEpingle}
      layoutTerritoire={layoutTerritoire}
      statutsConfig={statutsConfig}
      regionRef={regionRef}
      colonnesLr={colonnesLr}
      urlMap={urlMap}
      // Épaisseur des contours réglée par l'admin (backlog-admin-27), preview compris.
      facteurContour={resolveOutlineWidthFactor(adminConfig.choropleth_style)}
      // Couleur des voisins de l'export, celle du thème du tenant (backlog-admin-28, AC4).
      couleursContour={couleursContourTheme(adminConfig.theme)}
      // Le signal des observations diffusées à une échelle plus large (story backlog-sensibilite-7),
      // RÉSOLU ici depuis la configuration effective : l'aperçu du bac à sable le porte.
      diffusionAffichage={resolveDiffusionAffichage(adminConfig.diffusion_affichage)}
      zoneSansObservation={zoneSansObservation}
    />
  )
}
