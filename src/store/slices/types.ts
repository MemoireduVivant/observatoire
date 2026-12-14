// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { TypeTerritoireResolu } from '@/lib/typesTerritoire'
import type { FilterState, HoverState, FilterEvent } from '../../types'
import type { CommuneData, SpeciesData } from '../../utils/dataJoiner'
import type { StatsKeys } from '../../lib/statsRegistry'
import type { AdminConfig } from '../../lib/adminConfig'
import type { NotificationSlice } from './notificationSlice'
import type { ChartRenderMode } from '../../lib/chartMargins'
import type { EspeceCatalogue } from '../../types/espece-catalogue'
import type { TaxonRangSupra } from '../../lib/taxonRang'
import type { ChoroplethFiltre, ChoroplethDim } from '../../lib/choroplethTaxo'
import type { ChoroplethStyle } from '../../lib/choroplethColors'
import type { FacteurContour } from '../../lib/polygonOutline'
import type { ChoroplethAnalysisId } from '../../lib/choropleth/analyses'
import type { ResolvedLayersConfig } from '../../lib/layersConfig'
import type { LayoutMondePublic } from '../../lib/layoutMonde'

// Story prep-postepic10-9 — « nœud actif » de la home espèce `/especes` : SOURCE DE
// VÉRITÉ UNIQUE de l'identité du taxon regardé (rang + cd_ref + nom), alimentée
// indifféremment par l'arbre (zone 4) OU la liste (zone 5). Remplace les deux mémoires
// divergentes d'avant (`selected` espèce zone 5 ↔ `promotedTaxon` arbre) qui se
// contredisaient via le canal lossy `selectedFamille`. Union discriminée par `rang` :
//  - `'espece'` : porte l'objet catalogue complet (KPI/header/LR de la card espèce) ;
//  - rang supra (`TaxonRangSupra`) : porte les KPI dérivés du catalogue (`deriveTaxonKpi`).
// La fondation consommée plus tard par le fil d'Ariane (10-10) et la Description (10-12).
export type ActiveNode =
  | { rang: 'espece'; cdRef: number; nom: string; espece: EspeceCatalogue }
  | { rang: TaxonRangSupra; cdRef: number | null; nom: string; nbObs: number; nbEspeces: number }

// Les 5 niveaux taxonomiques hiérarchiques (parcours de l'arbre du vivant `/especes`).
// `setTaxoFocus` n'opère QUE sur ces clés (reset typé du parcours + valeur unique) ;
// `selectedGroup2` (groupe INPN) est orthogonal et volontairement exclu. Type restreint
// (pas `keyof FilterState`) : seules ces clés acceptent le reset `null` du parcours.
export type TaxoLineageKey =
  | 'selectedRegne' | 'selectedPhylum' | 'selectedClasse' | 'selectedOrdre' | 'selectedFamille'

// Une lignée COMPLÈTE telle que le store la porte réellement : les listes déroulantes du panneau
// Filtres sont multi-sélection (`applyFilterEvent`), donc une clé peut valoir un tableau même si
// `FilterState` la type `string | null`. Forme d'entrée de `restaurerLignee` (story
// `backlog-especes-vue-derivee-du-filtre-2`, H5) et de l'entrée d'historique de `/especes`.
export type LigneeFiltre = { [K in TaxoLineageKey]: string | string[] | null }

export interface AppState extends NotificationSlice {
  // État de la carte
  selectedCommune: string | null
  isLoading: boolean
  mapLoading: boolean
  communeDataLoading: boolean
  speciesDataLoading: boolean
  show3D: boolean
  /**
   * Relief (MNT drapé) actif ? — story `backlog-carte-terrain-3d`.
   *
   * ⚠️ **Champ distinct de `show3D`, jamais fusionné en un `mode3D`** : les deux couches ne
   * sont **jamais visibles ensemble** (les bâtiments sont en `minzoom: 15`, le choroplèthe
   * s'éteint à `z 11` — mesure M3), elles n'ont ni la même fenêtre de zoom ni le même effet
   * caméra. Un tri-state les rendrait mutuellement exclusives pour rien.
   */
  terrain3d: boolean
  showCommunes: boolean
  mapStyle: string

  // Données jointes
  communeData: Map<string, CommuneData> | null
  speciesData: Map<string, SpeciesData> | null

  // Filtres étendus
  filters: FilterState

  // État des interactions croisées
  hoverState: HoverState

  // Story prep-postepic10-9 — nœud actif `/especes` (identité unique arbre+liste).
  // `null` = aucun taxon promu en card mise en avant. Isolé par le montage/démontage
  // de `/especes` (reset avec `clearFilters`). Hors de `FilterState` à dessein :
  // c'est une IDENTITÉ (ce qu'on regarde), pas un filtre (ce qui restreint la liste).
  activeNode: ActiveNode | null

  // Territoire actif
  activeTerritoireType: string
  activeTerritoireCode: string | null
  selectedZone: { type: string; code: string; nom: string } | null

  // Mode clic → fiche commune
  clickToNavigateMode: boolean

  // Panneau de statistiques
  showStatsPanel: boolean
  statsPanelCommune: string | null

  // Statistiques visibles
  visibleStats: Record<StatsKeys, boolean>

  // Ordre d'activation des stats (détermine l'ordre d'affichage dans le dashboard)
  statsOrder: StatsKeys[]

  // Mode de rendu des graphiques Nivo (dashboard / export-capture / export-fullscreen)
  chartRenderMode: ChartRenderMode
  setChartRenderMode: (mode: ChartRenderMode) => void

  // Clés de stats activées en admin (null = pas de restriction / non initialisé ; [] = tout désactivé)
  adminEnabledStats: string[] | null

  // Labels personnalisés des stats (vide = utiliser STATS_REGISTRY.title)
  adminStatsLabels: Record<string, string>

  // Liste résolue des types de territoire (story backlog-territoires-5, D5-11) : les 7 historiques
  // et les types de la base, leur état, ce que l'admin propose, dans son ordre. Résolue serveur
  // (`getTypesTerritoire`), jamais lue dans le registre par le client. `null` = non initialisée :
  // le statu quo (`typesTerritoireStatuQuo()`, les 7 historiques).
  typesTerritoire: TypeTerritoireResolu[] | null

  // Config features admin (null = pas de restriction)
  adminFeaturesConfig: AdminConfig['features'] | null

  // Config filtres admin (null = afficher tous)
  adminFiltersConfig: AdminConfig['filters_config'] | null

  // Config basemaps admin (null = repli `fondsParDefaut`)
  adminBasemapsConfig: AdminConfig['basemaps'] | null

  // Config thème admin (null = valeurs par défaut)
  adminThemeConfig: AdminConfig['theme'] | null

  // Composition du menu de partage par surface (story 14-5) — état BRUT DB.
  // ⚠️ Ne jamais lire ces deux clés directement pour décider d'un rendu : les passer TOUTES LES
  // DEUX à `getShareConfig(surface, …)`, seul module qui sache trancher (cascade share_config >
  // shim share_menu > défauts). null/null = instance vierge ⇒ défauts (fail-open).
  adminShareConfig: AdminConfig['share_config'] | null

  // LEGACY (≤ 14-4), territoire-only. CONSERVÉ : le shim de `getShareConfig` en dépend, et
  // c'est la seule clé que portent 100 % des instances en prod aujourd'hui. Jamais de DROP.
  adminShareMenu: AdminConfig['share_menu'] | null

  // Contraintes de navigation cartographique (null = pas de contrainte / défauts hardcodés)
  adminMapConstraintsConfig: AdminConfig['map_constraints'] | null

  // Flags beta RÉSOLUS côté serveur (story 14-4) — cascade env>DB>défaut déjà appliquée par
  // `resolveBetaFeatures()`, hydratés en prop depuis les RSC. Le client ne voit jamais la
  // cascade, seulement 3 booléens (D2 : l'override env n'existe pas dans le navigateur, un
  // helper server-only dont le résultat ne descendrait pas serait inerte sur la seule surface
  // qu'il pilote).
  // ⚠️ null = non hydraté ⇒ fallback `DEFAULT_BETA_FEATURES` (OFF). Ce fallback est fail-SAFE,
  // à l'inverse du fallback de composition (`DEFAULT_SHARE_CONFIG`, étape 3 de la cascade) qui
  // est fail-open : les deux divergent EXPRÈS — composition vs cycle de vie (D7).
  adminBetaFeatures: AdminConfig['beta_features'] | null

  // Overrides icône et titre des stats depuis la config admin (null = pas d'override / non initialisé)
  adminStatsOverrides: Map<string, { icone?: string; titre_alt?: string }> | null

  // Signature interne de la dernière config admin appliquée par initFromAdminConfig.
  // Empêche le reset stale de filters/stats lors de transitions territoire ↔ comparaison
  // avec props admin identiques (bug 4-5-4). Invalidée à null par initPublicConfig.
  adminConfigSignature: string | null

  // Année de début par défaut (config admin) — restaurée par clearFilters/resetFiltersOnCommuneChange
  adminDefaultAnneeDebut: number | null

  // Story A3 (AC11) — mention de source GÉOGRAPHIQUE du tenant, déjà RÉSOLUE côté serveur
  // par `attributionGeo(seo)` (patron `kpiEpingle` : un prédicat/valeur résolu, jamais une
  // valeur brute). Lue par les deux cartes qui dessinent des contours (`Map`, `ObsMap`) et
  // posée en `customAttribution` de leur `AttributionControl`.
  // ⚠️ `null` = aucune mention, et c'est le cas de la MAJORITÉ des instances : seules celles
  // dont les contours viennent d'une source à attribution obligatoire (ODbL pour le PNR
  // Livradois-Forez) en posent une. ⛔ Jamais de défaut : cf. `src/lib/attributionGeo.ts`.
  adminAttributionGeo: string | null

  // Story backlog-sommaire-9 (AC1 bis) : le monde `territoire` de `layout_config`, RÉSOLU côté
  // serveur et stabilisé par `useMondeStable` : la référence reçue, écrite seulement quand la
  // signature change. `null` avant hydratation. ⛔ Jamais remis à `null` par
  // `resetAdminFiltersConfig` : entre deux rechargements, le rendu ne voit jamais de layout absent.
  adminLayoutTerritoire: LayoutMondePublic<'territoire'> | null

  // Choroplèthe page d'accueil
  choroplethEnabled: boolean
  // ⚠️ Type DÉRIVÉ du registre `CHOROPLETH_ANALYSES` (story
  // backlog-choroplethe-analyses-generiques) — plus une union recopiée. Une union locale
  // ne suivait pas l'ajout d'une analyse : le store acceptait `'obs' | 'species'` pendant
  // que le panneau en proposait trois.
  choroplethMetric: ChoroplethAnalysisId
  choroplethData: Array<{ code: string; nb_obs: number; nb_esp: number }> | null
  choroplethLoading: boolean
  // null = aucune erreur ; string = message affiché dans le panel. Reset avant
  // chaque fetch ; renseigné uniquement pour les erreurs non-AbortError.
  //
  // ⚠️ Story backlog-choropleth-g1 (AC4) : ce champ ne porte PLUS le « vrai zéro » (une
  // réponse valide sans aucune observation). Il l'a porté, et c'était la confusion à la
  // source : un résultat légitime s'affichait en bandeau ROUGE d'erreur, et aucun organe
  // en aval ne pouvait plus distinguer `empty` d'`error`. Le vide se lit désormais dans la
  // DONNÉE (`choroplethData` sans valeur positive) — n'y remettez pas de message d'absence.
  choroplethError: string | null
  /**
   * Jeton de réessai du chargement choroplèthe — story backlog-choropleth-g1 (AC3).
   * Incrémenté par `retryChoroplethLoad()`, présent dans les deps des deux effets de fetch
   * de `useChoroplethData`. C'est le SEUL levier du bouton « Réessayer » de la légende :
   * avant lui, le message d'erreur demandait au visiteur de « désactiver puis réactiver ».
   */
  choroplethReloadToken: number
  // Style RÉSOLU par métrique (story backlog-choropleth-e) : rampe multi-stop (source de
  // vérité), opacité de base, contours clair/sombre. `color_start`/`color_end` restent
  // présents (dérivés legacy). Consommé par Map (fill + contour) et ChoroplethLegend.
  choroplethColorConfig: Record<ChoroplethAnalysisId, ChoroplethStyle> | null
  // Épaisseur des contours de la carte d'accueil (story backlog-admin-26) : un cran de
  // `FACTEURS_CONTOUR`, posé au bootstrap par `useChoroplethData` depuis `/api/choropleth-ui`.
  // Défaut 1 = l'épaisseur d'avant la story. Réglage ADMIN seul : aucun geste visiteur ne le change.
  choroplethOutlineWidthFactor: FacteurContour
  // Rampes admin BRUTES (par métrique) pour les swatches de la section — story backlog-choropleth-d.
  // Chargées par `useChoroplethData` (couche accueil toujours montée), lues par `ChoroplethSection`
  // (UI pure). null = pas encore chargé / fallback DEFAULT_CHOROPLETH_CONFIG côté section.
  // ⚠️ `ramp` fait PARTIE de la ligne (story backlog-couches-panneau-cosmetique) : la
  // route la renvoyait déjà, seul le type l'avait oubliée — le swatch de la sidebar
  // n'avait donc que les endpoints à peindre, et interpolait une rampe que la carte ne
  // peignait pas. La déclarer ici est ce qui rend la source de vérité ATTEIGNABLE ; elle
  // reste optionnelle (instance non migrée ⇒ repli 2-stops par `styleFromRow`).
  choroplethConfigRows: Array<{
    metric: string
    color_start: string
    color_end: string
    ramp?: readonly string[] | null
  }> | null

  // Filtre taxonomique choroplèthe — modèle 1D UNIQUE (story backlog-choropleth-b).
  // Remplace les 5 champs cascade défunts (group2/ordre/famille/cd_ref/especeNom) :
  // corrélation redondante → une seule paire `{ rang, id }` + libellé d'affichage.
  // null = aucun filtre. Aiguillage toujours via `isChoroplethFiltre` (AC11).
  choroplethFiltre: ChoroplethFiltre | null
  // Policy tenant : dimensions filtrables autorisées (D1/D2), résolue depuis
  // /api/choropleth-ui (allowed_ranks | shim max_filter_level | défaut all-dims).
  choroplethAllowedRanks: ChoroplethDim[]
  // Opacité du remplissage choroplèthe (fraction [0.5, 1]) — story backlog-choropleth-c.
  // C'est un réglage d'AFFICHAGE, pas un état de filtre : le disable NE le remet PAS
  // au défaut (AC6, contraste voulu avec le reset de choroplethFiltre). Défaut 1 =
  // valeur historique en dur de Map.tsx (rendu par défaut inchangé). Le partage URL de
  // cette valeur est différé à la story de wiring URL accueil (deferred-work:2211).
  choroplethOpacity: number
  // Le VISITEUR a-t-il touché le curseur d'opacité ? (story backlog-choropleth-g2, AC2.)
  //
  // ⚠️ Ce drapeau existe pour que le réglage admin reste une **valeur initiale** et ne devienne
  // jamais une valeur imposée en continu : le seed de `useChoroplethData` est gaté dessus. Un
  // curseur qui remonte tout seul pendant qu'on l'utilise est le défaut que la story supprime.
  // Patron `show3DTouched` : armé DANS le setter (`setChoroplethOpacityByUser`), pas au
  // call-site — sinon le seed lui-même se prendrait pour une interaction utilisateur.
  //
  // ⚠️ **Volontairement NON persisté** (AC2c) — ni URL, ni storage. Il vaut pour la session de
  // la vue ; un rechargement repart du réglage admin. Ce n'est pas un oubli à « corriger » :
  // persister un drapeau invisible ferait qu'une instance servirait à un visiteur revenu le
  // lendemain une opacité que l'admin a changée depuis, sans que personne puisse le reproduire.
  choroplethOpacityTouched: boolean
  // Le zoom courant masque-t-il le choroplèthe ? (story backlog-choropleth-g2, AC7.)
  //
  // ⚠️ Publié dans le store PARCE QUE les contrôles de la sidebar ne peuvent pas le déduire :
  // l'état vit dans `useChoroplethZoomMasked`, monté par la légende (au-dessus de la carte),
  // et il porte une hystérésis à mémoire. Sans ce canal, le curseur d'opacité resterait actif
  // et sans effet visible au-delà du seuil — un contrôle qui ment.
  choroplethZoomMasked: boolean

  // ─── Palette choisie par le VISITEUR (story backlog-rampes-librairie-et-selecteur) ───
  //
  // ⚠️ CALQUE DE SESSION, jamais une écriture en base (ADR-07/AC13). `choropleth_config`
  // reste le défaut TENANT ; le visiteur ne pose qu'un champ par-dessus : la rampe.
  // Pas de `localStorage` non plus — état invisible, non partageable, qui survivrait au
  // changement de tenant dans le même navigateur et ferait diverger ce que voit le visiteur
  // de ce que l'admin a réglé, sans que personne ne puisse le reproduire. Pour un gain nul.
  //
  // `null` = aucun choix ⇒ la rampe du tenant est peinte. Un id INCONNU ou DÉCURÉ retombe
  // sur le tenant à la RÉSOLUTION (`rampStopsFor`), jamais par une « réparation » du store.
  choroplethRamp: string | null
  // Aperçu à chaud (ADR-09) : la rampe survolée ou focusée au clavier. `null` = aucun
  // aperçu en cours. ⚠️ Champ SÉPARÉ de `choroplethRamp`, et pas une valeur temporaire
  // écrite dedans : sortir de la grille doit RESTAURER le choix, ce qui suppose de ne
  // jamais l'avoir perdu.
  choroplethRampPreview: string | null
  // Curation tenant résolue (`layers_config.ramps.allowed` via /api/choropleth-ui).
  // ⚠️ `null` = aucune curation ⇒ sélection par défaut (7 rampes) ; `[]` = aucun sélecteur
  // (AC7). Les deux sont des états légitimes et DIFFÉRENTS — ne jamais coercer `null` en `[]`.
  choroplethRampsAllowed: string[] | null

  // ─── Composition du panneau « Couches » (story backlog-couches-composition-admin) ───
  //
  // Valeur RÉSOLUE servie par /api/choropleth-ui (`enabled`/`blocks`/`defaults`).
  // ⚠️ `null` = « le bootstrap n'a pas encore parlé », et surtout PAS « rien n'est exposé » :
  // les consommateurs replient sur le STATU QUO (`resolveLayersConfig(undefined)`) tant que
  // la valeur n'est pas arrivée. Coercer `null` en « panneau vide » ferait clignoter la
  // sidebar de TOUTE instance — y compris celles qui n'ont jamais rien configuré.
  layersConfig: ResolvedLayersConfig | null
  setLayersConfig: (c: ResolvedLayersConfig) => void

  // Le visiteur a-t-il TOUCHÉ au toggle « Bâtiments 3D » ? (ADR-08)
  // ⚠️ Armé par `setShow3D` LUI-MÊME, et pas au call-site : c'est ce qui fait qu'un état
  // explicitement partagé par URL l'emporte aussi sur le défaut tenant, sans qu'aucun futur
  // émetteur n'ait à s'en souvenir. Sans ce drapeau, l'utilisateur décoche « Bâtiments 3D »,
  // le panneau se remonte, le toggle se recoche tout seul — il conclura que c'est cassé.
  show3DTouched: boolean

  // Le visiteur a-t-il TOUCHÉ au toggle « Relief 3D » ? (story `backlog-carte-terrain-3d`, D6)
  // ⚠️ Jumeau exact de `show3DTouched` ci-dessus, et pour un symptôme PIRE : sans lui, le
  // visiteur décoche, la réponse d'`/api/choropleth-ui` arrive, et la carte se RE-INCLINE
  // toute seule — le pitch n'étant pas restauré au décochage (D9), il se retrouve dans une
  // vue qu'il vient explicitement de refuser. Dépend du timing réseau ⇒ irreproductible en
  // local ⇒ jamais corrigé. Armé DANS `setTerrain3D`, jamais au call-site.
  terrain3dTouched: boolean

  setChoroplethRamp: (id: string | null) => void
  setChoroplethRampPreview: (id: string | null) => void
  setChoroplethRampsAllowed: (ids: string[] | null) => void

  setChoroplethEnabled: (v: boolean) => void
  setChoroplethMetric: (m: ChoroplethAnalysisId) => void
  setChoroplethData: (d: Array<{ code: string; nb_obs: number; nb_esp: number }> | null) => void
  setChoroplethLoading: (v: boolean) => void
  setChoroplethError: (msg: string | null) => void
  /**
   * Redemande le chargement de l'analyse courante (bouton « Réessayer » de la légende).
   * ⚠️ Une ACTION, pas un setter : le call-site n'a aucune raison de connaître le jeton,
   * et surtout aucune raison de pouvoir le remettre à une valeur arbitraire.
   */
  retryChoroplethLoad: () => void
  setChoroplethColorConfig: (c: Record<ChoroplethAnalysisId, ChoroplethStyle> | null) => void
  setChoroplethOutlineWidthFactor: (f: FacteurContour) => void
  setChoroplethConfigRows: (rows: Array<{ metric: string; color_start: string; color_end: string }> | null) => void
  setChoroplethFiltre: (f: ChoroplethFiltre | null) => void
  setChoroplethAllowedRanks: (r: ChoroplethDim[]) => void
  setChoroplethOpacity: (v: number) => void
  /**
   * Écrit l'opacité **ET** arme `choroplethOpacityTouched` (story backlog-choropleth-g2, AC2).
   *
   * ⚠️ **C'est le setter que tout contrôle visiteur doit appeler** — curseur, bouton
   * « aperçu ». `setChoroplethOpacity` reste le setter plat, réservé aux écritures qui ne sont
   * PAS une intention du visiteur (le seed admin). Se tromper de setter ne casse rien
   * visiblement : ça rend simplement au seed le droit d'écraser un réglage manuel, plus tard,
   * sur un changement de métrique — c'est-à-dire le défaut même que la story supprime.
   */
  setChoroplethOpacityByUser: (v: number) => void
  setChoroplethZoomMasked: (v: boolean) => void

  // Actions carte
  setSelectedCommune: (insee: string | null) => void
  setLoading: (loading: boolean) => void
  setMapLoading: (v: boolean) => void
  setCommuneDataLoading: (v: boolean) => void
  setSpeciesDataLoading: (v: boolean) => void
  setShow3D: (show: boolean) => void
  /**
   * Setter du toggle « Relief 3D » — **il arme `terrain3dTouched` lui-même** (D6).
   * ⚠️ Le seed tenant, lui, écrit en DIRECT (`setState`) : passer par ce setter ferait que le
   * défaut se prendrait pour une interaction et se verrouillerait au premier passage.
   */
  setTerrain3D: (show: boolean) => void
  setShowCommunes: (show: boolean) => void
  setMapStyle: (style: string) => void
  setCommuneData: (data: Map<string, CommuneData>) => void
  updateCommuneData: (insee: string, data: CommuneData) => void
  setSpeciesData: (data: Map<string, SpeciesData>) => void
  updateSpeciesData: (data: Map<string, SpeciesData>) => void
  resetMapView: () => void

  // Vue figée (lecture seule — ?lock=1)
  isViewLocked: boolean
  setIsViewLocked: (v: boolean) => void

  // Actions de filtres étendues
  // Generic type-safe : pour chaque clé K, la valeur doit respecter `FilterState[K]`
  // (couvre `string | string[]`, `number | number[]`, `boolean`, etc. sans `as any`).
  // Garde `isViewLocked` (?lock=1) : par défaut `setFilter` est inerte sous lock.
  // Les call-sites de bootstrap (URL, reset territoire, init admin) passent
  // `{ force: true }` pour contourner la garde.
  setFilter: <K extends keyof FilterState>(
    filterType: K,
    value: FilterState[K],
    opts?: { force?: boolean }
  ) => void
  // Garde `isViewLocked` symétrique à `setFilter` : par défaut inerte sous `?lock=1`.
  // Les call-sites de bootstrap (cleanup auto FilterBar post-applyFiltersFromURL,
  // reset territoire, init admin) passent `{ force: true }` pour contourner.
  removeFilter: (filterType: keyof FilterState, opts?: { force?: boolean }) => void
  clearFilters: () => void
  resetFiltersOnCommuneChange: () => void
  applyFilterEvent: (event: FilterEvent) => void
  // Pose un parcours taxonomique UNIQUE (focus-map arbre du vivant `/especes`) :
  // vide les 5 niveaux hiérarchiques (regne→famille) puis fixe `filterKey = value`
  // en valeur unique. Re-cliquer le nœud déjà seul focus = toggle off (vide les 5).
  // Distinct d'`applyFilterEvent` (multi-sélection cumulative des dropdowns zone 6) :
  // un clic d'arbre est une NAVIGATION (un seul parcours), pas un cumul de facettes.
  setTaxoFocus: (filterKey: TaxoLineageKey, value: string) => void
  // Pose un parcours taxonomique UNIQUE de façon IDEMPOTENTE (set, jamais toggle) :
  // vide les 5 niveaux hiérarchiques (regne→famille) puis fixe `filterKey = value`.
  // Sœur de `setTaxoFocus` sans le toggle-off : utilisée quand l'origine de la
  // sélection n'est PAS le nœud d'arbre lui-même (ex. clic d'une CardEspece zone 5 →
  // surligne la lignée de l'espèce dans l'arbre + facette la liste à sa famille). Le
  // toggle de `setTaxoFocus` effacerait le focus en cliquant une 2ᵉ espèce de la
  // même famille (liste facettée) — `setLineageFocus` re-pose toujours le parcours.
  setLineageFocus: (filterKey: TaxoLineageKey, value: string) => void
  // Vide les 5 clés de la lignée taxonomique (selectedRegne→selectedFamille) sans
  // toucher aux autres filtres (protectionStatus, territory…). Appelé par le ✕ de la
  // card taxon supra — l'effet §6.4 d'EspecesPageClient ferme ensuite la card.
  clearTaxoLineage: () => void
  // Story `backlog-especes-vue-derivee-du-filtre-2` (H5) : pose les 5 clés de la lignée d'un
  // coup, telles quelles (multi-valuées comprises), sans toucher aux autres filtres. Jumelle de
  // `clearTaxoLineage` ; seul appelant : le bouton Précédent de `/especes` (`popstate`), qui
  // restaure la lignée d'une entrée d'historique. `setLineageFocus` ne suffit pas : il pose UNE clé.
  // Inerte sous `isViewLocked`, comme `setLineageFocus`.
  restaurerLignee: (lignee: LigneeFiltre) => void
  // Transition atomique du duo (anneeDebut, anneeFin) — utilisée par FunnelFraicheur
  // pour respecter docs/store-reference.md (jamais de setFilter direct dans un handler
  // de clic graphique) et garantir 1 seul re-render Zustand par transition.
  // `anneeFin` est toujours réinitialisée à `null` : aucun call-site ne pose une
  // borne supérieure (cf. backlog-cleanup-filter-slice-coherence AC2).
  applyYearRangeEvent: (anneeDebut: number | null) => void

  // Actions d'interaction
  setHoverState: (state: HoverState) => void
  clearHoverState: () => void

  // Story prep-postepic10-9 — pose (ou efface avec `null`) le nœud actif `/especes`.
  // Écrivain UNIQUE de l'identité active : appelé par la liste (clic CardEspece, rang
  // `espece`) ET par l'arbre (clic nœud, rang supra). Ne touche JAMAIS les filtres :
  // l'illumination de la lignée reste portée par le canal `selectedFamille`/`setTaxoFocus`
  // (décision D3=B, bas risque — identité et filtre restent deux écritures distinctes).
  setActiveNode: (node: ActiveNode | null) => void

  // Actions territoire
  setActiveTerritoireType: (type: string) => void
  setActiveTerritoireCode: (code: string | null) => void
  setSelectedZone: (zone: { type: string; code: string; nom: string } | null) => void
  setClickToNavigateMode: (mode: boolean) => void
  setShowStatsPanel: (show: boolean) => void
  setStatsPanelCommune: (insee: string | null) => void

  // Actions pour les statistiques visibles
  toggleStatVisibility: (statKey: keyof AppState['visibleStats']) => void
  setStatVisibility: (statKey: keyof AppState['visibleStats'], visible: boolean) => void
  setStatsFromURL: (keys: string[]) => void
  clearAllStats: () => void
  /** Story backlog-sommaire-11a (AC7) : éteint ces clés en UN `set()` (« tout effacer » d'une
   * section, story 13a). Muette pour la mesure d'audience, comme `clearAllStats`. */
  masquerStats: (cles: readonly string[]) => void

  // Initialiser le store depuis la config admin (stats + territoires + features + filtres +
  // basemaps + theme + share_config/share_menu + map_constraints + beta)
  // ⚠️ Signature POSITIONNELLE — ajouter un paramètre, jamais une clé d'objet.
  initFromAdminConfig: (
    statsConfig: AdminConfig['stats_config'],
    // Story backlog-territoires-5 : la liste RÉSOLUE, jamais la valeur brute ; `[]` ne change rien.
    typesTerritoire: TypeTerritoireResolu[],
    featuresConfig?: AdminConfig['features'],
    filtersConfig?: AdminConfig['filters_config'],
    basemapsConfig?: AdminConfig['basemaps'],
    themeConfig?: AdminConfig['theme'],
    shareMenuConfig?: AdminConfig['share_menu'],
    mapConstraintsConfig?: AdminConfig['map_constraints'],
    // Story 14-4 — flags beta déjà RÉSOLUS serveur (jamais l'état brut DB, jamais la cascade).
    betaFeatures?: AdminConfig['beta_features'],
    // Story 14-5 — composition par surface. Ajouté en QUEUE (10ᵉ) pour ne pas décaler les
    // 9 arguments existants aux 3 call-sites.
    shareConfig?: AdminConfig['share_config'],
    // Story backlog-sommaire-9 (AC2 bis) : le monde `territoire` résolu (`resolveLayoutConfig`),
    // stabilisé par `useMondeStable`, source de l'ordre de `statsOrder`. Optionnel parce qu'il
    // suit des optionnels (TS1016) ; les trois clients le passent toujours (prop requise, garde
    // `layoutCablage.test.ts`). Absent : `statsOrder` suit l'ordre du TABLEAU `stats_config`.
    layoutTerritoire?: LayoutMondePublic<'territoire'>
  ) => void

  // Initialiser uniquement les configs publiques (page d'accueil)
  // ⚠️ Signature POSITIONNELLE. Oublier d'y câbler `shareConfig` = clé jamais hydratée sur
  // `/territoires` : échec MUET (la cascade retombe sur le shim ou les défauts, rien ne casse).
  initPublicConfig: (
    basemapsConfig: AdminConfig['basemaps'],
    featuresConfig: AdminConfig['features'],
    typesTerritoire?: TypeTerritoireResolu[],
    themeConfig?: AdminConfig['theme'],
    shareMenuConfig?: AdminConfig['share_menu'],
    mapConstraintsConfig?: AdminConfig['map_constraints'],
    shareConfig?: AdminConfig['share_config']
  ) => void

  // Story A3 (AC11) — pose la mention de source géographique RÉSOLUE.
  // ⛔ Setter DÉDIÉ, et non un 11e paramètre d'`initFromAdminConfig` : ces deux signatures
  // sont POSITIONNELLES et leur commentaire dit déjà qu'y oublier une entrée est un échec
  // MUET. Une méthode indépendante ne peut pas être décalée d'un cran.
  setAttributionGeo: (valeur: string | undefined) => void

  // Réinitialiser adminFiltersConfig à null (appelé au démontage des pages territoire)
  resetAdminFiltersConfig: () => void
}
