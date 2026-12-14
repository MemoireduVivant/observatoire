// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import FocusLock from 'react-focus-lock'
import { BookOpen, Info, Search } from 'lucide-react'
import EnteteFeuille from '@/components/ui/EnteteFeuille'
import { BoutonMenu, CompteursMenu, DialogueMenu, useEtatMenu } from '@/components/navigation/MenuPage'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import ResumeFiltresEspeces from '@/components/especes/ResumeFiltresEspeces'
import type { AdminConfig } from '@/lib/adminConfig'
import AxeBanner from '@/components/layout/AxeBanner'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { usePreviewHref } from '@/components/PreviewProvider'
import { especeFicheHref } from '@/lib/ficheRoutes'
import { heritageDepuisAccueil } from '@/lib/especes/accueilVersFiche'
import { accueilFiltre, ecrireCompteAccueil } from '@/lib/especes/compteRetourAccueil'
import WelcomePopup, { ESPECE_POPUP_STORAGE_PREFIX } from '@/components/WelcomePopup'
import type { EditorialPopupContent } from '@/lib/editorialPopups'
import Zone5Especes from '@/components/especes/Zone5Especes'
import FiltresPanel from '@/components/especes/FiltresPanel'
import FiltresOverlay from '@/components/especes/FiltresOverlay'
import BreadcrumbTaxonomique from '@/components/especes/BreadcrumbTaxonomique'
import PanneauDescription from '@/components/especes/PanneauDescription'
import CadreTaxonInline, { cadreRendContenu } from '@/components/especes/CadreTaxonInline'
import type { TreeNodeSelection } from '@/components/dashboards/TreeTaxonomique'
import RepresentationHost from '@/components/dashboards/representations/RepresentationHost'
import TreeRepresentation from '@/components/dashboards/representations/TreeRepresentation'
import RepresentationSwitch, { RepresentationCalque, type OuvertureRepresentation } from '@/components/dashboards/representations/RepresentationSwitch'
import { RadialDepthProvider } from '@/components/dashboards/representations/RadialDepthContext'
import { ZoomBoundsProvider } from '@/components/dashboards/representations/ZoomBoundsContext'
import { TreeViewSignalsProvider, type TreeViewSignals } from '@/components/dashboards/representations/TreeViewSignalsContext'
import { OPEN_PARAM, coordDepuisOpenHerite, parseOpenParam, urlSansOpen } from '@/lib/especes/lienOpenHerite'
import {
  RANG_TO_COL,
  RANG_TO_LINEAGE_KEY,
  ecrireLienVueEspeces,
  lireLienVueEspeces,
  resoudreLienVueEspeces,
  urlSansVueLien,
  type LienVueBrut,
} from '@/lib/especes/lienVueEspeces'
import PartagerVueBouton from '@/components/especes/PartagerVueBouton'
import { etatDepuisFiltres, hrefAccueilEspeces, urlAvecFiltres, type TypeLieuAccueil } from '@/lib/especes/filtresAccueilUrl'
import { filtreRaccourcisActif, maintenantDepuis } from '@/lib/especes/raccourcisAccueil'
import { PARAMETRES_RACCOURCIS_DEFAUT, type ParametresRaccourcis } from '@/lib/especes/raccourcisParametres'
import { compterFiltresObservation } from '@/lib/especes/filtresObservationAccueil'
import {
  DELAI_DOUBLE_CLIC_MAX_MS,
  DELAI_INSCRIPTION_MS,
  avecVueHistorique,
  ligneeDepuisFiltres,
  estVueVide,
  lireVueHistorique,
  memeVue,
  type VueArbreHistorique,
} from '@/lib/especes/historiqueVueArbre'
import type { HierarchySource, SupraCoord } from '@/components/dashboards/representations/types'
import { DEFAULT_RADIAL_DEPTH, type RadialDepth } from '@/lib/especes/radialTreeDepth'
import type { StoredMaxZooms } from '@/lib/especes/zoomLimits'
import {
  DEFAULT_REPRESENTATIONS_CONFIG,
  isTableRepr,
  type RepresentationId,
  type RepresentationsConfig,
} from '@/lib/representationsCatalog'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import { buildTaxoTree } from '@/lib/especes/buildTaxoTree'
import {
  coordEteinte,
  libelleArbreReduit,
  resolveFiltrage,
  resoudreModeArbre,
  selectionDepuisCatalogues,
} from '@/lib/especes/arbreFiltre'
import PastilleArbreReduit from '@/components/especes/PastilleArbreReduit'
import { ciblesDepuisFiltre, memeNoeud, racineEffective } from '@/lib/especes/vueArbre'
import { deriveFocusKey } from '@/lib/treeFocus'
import { taxonPathFromActiveNode, type TaxonPathSegment } from '@/lib/taxonPath'
import { filtreLrActif, filtreReglActif, filtresCatalogueDepuisStore } from '@/hooks/useCatalogueEspeces'
import { useCatalogueObservations } from '@/hooks/useSurcoucheObservations'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import type { CatalogueTaxoFilters } from '@/hooks/useCatalogueEspeces'
import { facetHorsLigneePartage, facetPartage } from '@/lib/especes/catalogueDerivation'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { useAppStore } from '@/store/useAppStore'
import { isValueInFilter } from '@/utils/filterHelpers'
import { formatNumberFull } from '@/utils/formatters'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { TaxoLineageKey } from '@/store/slices/types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { FilterState } from '@/types'
import type { AppMode } from '@/lib/appMode'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { addEspeceNum } from '@/lib/especeComptable'
import ProvenanceLigne from '@/components/ProvenanceLigne'
import { useProvenance } from '@/components/ProvenanceProvider'
import { libelleEspeces } from '@/lib/provenance'
import { STATUTS_CARTE_DEFAUT, type StatutsCarte } from '@/lib/statutsCarte'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import type { RegionRef } from '@/lib/especeStatuts'

/* `RANG_TO_COL` et `RANG_TO_LINEAGE_KEY` vivent dans `lienVueEspeces.ts` (module pur) : le lien
 * de vue en a besoin aussi, et une troisième copie divergerait. */

/** Clé `filtersSlice` (chip) correspondant à chaque rang supra. */
const RANG_TO_FILTER_KEY: Record<TaxonRangSupra, keyof FilterState> = {
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
}

/**
 * KPI de la card mise en avant taxon, dérivés du catalogue (Story 10-8, AC3).
 * Grain catalogue = une ligne par `cd_ref` (spike 10-1). `nbEspeces` = nombre
 * d'ESPÈCES distinctes du rang = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, story
 * backlog-cd-ref-sp-comptage-especes) — PAS le nombre de lignes : une sous-espèce
 * et son espèce parente partagent le même `cd_ref_sp` et ne comptent que pour une.
 * Repli `?? e.cd_ref` = dégradation gracieuse quand la VM du tenant ne porte pas
 * encore `cd_ref_sp` (dédup no-op, comptage historique). `nbObs` = somme des
 * observations (inchangé : chaque ligne porte le total DB de son taxon). Pure.
 */
export function deriveTaxonKpi(
  catalogue: EspeceCatalogue[],
  rang: TaxonRangSupra,
  lbNom: string
): { nbObs: number; nbEspeces: number } {
  const col = RANG_TO_COL[rang]
  let nbObs = 0
  const especes = new Set<number>()
  for (const e of catalogue) {
    if (e[col] === lbNom) {
      // ⚠️ `nbObs` juste en-dessous reste accumulé : un taxon au genre garde ses
      // observations, il ne compte simplement pas comme espèce (D4/AC4).
      addEspeceNum(especes, e)
      nbObs += e.nb_obs ?? 0
    }
  }
  return { nbObs, nbEspeces: especes.size }
}

/**
 * KPI header zones 2/3 (Observations / Espèces) dérivés du catalogue **déjà facetté**
 * par les filtres taxo actifs (chips zone 6). Miroir des KPI globaux de la home
 * territoire, mais dynamiques selon le périmètre taxonomique courant. `nbEspeces` =
 * ESPÈCES distinctes = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, story
 * backlog-cd-ref-sp-comptage-especes) — PAS `catalogue.length` : une SSES et son
 * espèce parente partagent `cd_ref_sp` et ne comptent que pour une ; un taxon au genre
 * ou à la famille (`cd_ref_sp` null) ne compte PAS du tout. `nbObs` = somme des observations (chaque
 * `nb_obs` porte déjà le total DB de l'espèce, donc la somme = « toutes les
 * observations du périmètre en base »). Fonction pure.
 */
export function deriveCatalogueKpi(
  catalogue: EspeceCatalogue[]
): { nbObs: number; nbEspeces: number } {
  let nbObs = 0
  const especes = new Set<number>()
  for (const e of catalogue) {
    nbObs += e.nb_obs ?? 0 // ⚠️ volume intouché (D4/AC4)
    addEspeceNum(especes, e)
  }
  return { nbObs, nbEspeces: especes.size }
}

/**
 * Compte les filtres actifs : badge compteur du hamburger mobile (Story prep-postepic10-4,
 * D3b/AC3). Une clé de rang `null` / `undefined` / `[]` ne compte pas ; une string ou un array non
 * vide compte pour 1. Story `backlog-filtres-especes-5` : la Liste rouge compte pour UN filtre, et
 * seulement quand elle filtre (une portée sans catégorie est un choix d'affichage) ; le
 * réglementaire pour un. Fonction pure (testable).
 */
export function countActiveTaxoFilters(filters: CatalogueTaxoFilters): number {
  let n = 0
  for (const v of [
    filters.selectedRegne,
    filters.selectedPhylum,
    filters.selectedClasse,
    filters.selectedOrdre,
    filters.selectedFamille,
    filters.selectedGroup2,
  ]) {
    if (v === null || v === undefined) continue
    if (Array.isArray(v)) {
      if (v.length > 0) n += 1
    } else {
      n += 1
    }
  }
  if (filtreLrActif(filters)) n += 1
  if (filtreReglActif(filters).length > 0) n += 1
  // Story `backlog-filtres-especes-12` : chaque raccourci-filtre a sa pilule, il compte pour un.
  n += filtreRaccourcisActif(filters.selectedRaccourcisEspeces)?.ids.length ?? 0
  return n
}

// Coquille home espèce. Gabarit miroir exact de `HomePageClient` (UX §1.1) :
// header cards zone 1/2/3 (AxeBanner intégré), colonne gauche zone 4 (arbre 10-7),
// sidebar `w-80` zone 5 (cards/recherche 10-6) + zone 6 (filtres taxo 10-8).
// Le catalogue vit hors store (AD4) ; SEUL le `filtersSlice` taxo est partagé
// (chips zone 6), isolé par `clearFilters` au montage/démontage (D1, Story 10-8).

interface SeoConfigEspece {
  title: string
  subtitle: string
  /** Titre du monde territoire (story backlog-toggle-monde-titre, AC12) — libellé
   *  du lien de bascule. Résolu SERVEUR par `resolveTitleForAxe(seo, 'territoire')`. */
  otherTitle?: string
}

interface EspecesPageProps {
  seoConfigEspece: SeoConfigEspece
  logoConfig?: AdminConfig['logo']
  /** Story backlog-apropos-especes-optionnel — SSR-hint `features` (composition de la page).
   *  Lu SERVEUR dans `page.tsx` puis passé en prop : une lecture client au montage ferait
   *  APPARAÎTRE le panneau « À propos » puis disparaître (FOUC), `/especes` étant rendue en
   *  `dynamic({ ssr: false })`. Même patron anti-FOUC que `reprInitial` ci-dessous. */
  featuresConfig?: AdminConfig['features']
  /** Mode d'application (story 12-1). Défaut `'dual'` ⇒ toggle d'axe visible (rétrocompat). */
  appMode?: AppMode
  /** Story 12-5 (AC5) — pop'up éditoriale ciblant /especes, résolue côté serveur (`null` si aucune). */
  especePopup?: EditorialPopupContent | null
  /** Story 12-2b — clés filtres arbre activées/ordonnées par l'admin (SSR-hint `filters_config_arbre`).
   *  `undefined` ⇒ les 6 filtres taxo, ordre du registre (INV-E). */
  arbreFilterKeys?: ArbreFilterKey[]
  /** Story 23-3 — représentation initiale RÉSOLUE SERVEUR (anti-FOUC : `?repr` gaté contre la
   *  config admin dans `page.tsx`). Le container initialise son state à cette valeur, JAMAIS à
   *  `reprConfig.default` (ce serait le FOUC : rendu défaut puis saut). Défaut `'tree'` si un
   *  call-site legacy ne la passe pas (tests d'intégration `/especes` sans provider). */
  reprInitial?: RepresentationId
  /** Story 23-3 — config des représentations RÉSOLUE SERVEUR (`available` ordonné + `default`).
   *  `available` alimente le menu ; `default` décide de l'omission de `?repr` dans l'URL. */
  reprConfig?: RepresentationsConfig
  /** Story 26-11 (D4) — rang SOUHAITÉ du squelette de la Couronne, résolu SERVEUR depuis
   *  `representations_config.radial.default_depth`. Descend par **Context dédié** jusqu'à la seule
   *  repr concernée : ⛔ ne PAS l'ajouter à `RepresentationProps` (ce serait modifier le contrat des
   *  7 représentations pour les besoins d'une seule — axe INV-B), ⛔ ne PAS le forwarder par
   *  `RepresentationHost` (le host devrait savoir QUI en a besoin ⇒ `if (repr === …)` ⇒ INV-A).
   *  Défaut `'famille'` si un call-site legacy ne le passe pas (tests d'intégration `/especes`). */
  radialDepth?: RadialDepth
  /** Story 26-15 — plafonds de zoom TENANT (`representations_config.{repr}.max_zoom`), lus SERVEUR
   *  par `readStoredMaxZooms`. Descendent par **Context dédié** jusqu'aux 5 représentations
   *  zoomables — mêmes trois voies écartées qu'en 26-11 (contrat des 7 reprs / switch au host /
   *  fetch client). ⚠️ **Provider posé aux DEUX sites (desktop ET mobile)** : n'en câbler qu'un
   *  ferait marcher le réglage tenant sur un viewport et pas sur l'autre — le piège déjà rencontré
   *  ici même pour le gate « À propos ». Absent ⇒ contexte vide ⇒ défauts de 26-14. */
  maxZooms?: StoredMaxZooms
  /** Story `backlog-arbre-vivant-plancher-dezoom-admin` : recul maximal STOCKÉ du tenant
   *  (`representations_config.min_zoom`), un seul pour les cinq représentations zoomables, jugé
   *  par `useMinZoom`. ⚠️ Même règle que `maxZooms` : posé sur les DEUX `ZoomBoundsProvider`
   *  (desktop ET mobile). Absent ⇒ ×0,75. Scalaire : aucun défaut gelé nécessaire. */
  minZoom?: number
  /**
   * Ce que la pastille Liste rouge des cards montre (story `backlog-statuts-s6`, réglage (a)
   * + ligne d'en-tête). RÉSOLU serveur : `pilule` (allumée par défaut) et la portée de la
   * liste préférée du tenant, déjà gatée.
   *
   * ⚠️ **Deux points de montage à alimenter** — `Zone5Especes` est rendu DEUX fois (colonne
   * de droite desktop + drawer mobile). N'en câbler qu'un laisse l'autre servir le statu quo,
   * sans qu'aucun test de rendu sur un seul viewport ne le voie. Même piège que les deux
   * `ZoomBoundsProvider` de 26-15 ; garde statique : `statutsCarteCablage.s6.test.ts`.
   */
  statutsCarte?: StatutsCarte
  /**
   * Ce que le tenant a choisi de MONTRER des statuts (story `backlog-statuts-s6`, réglages (c)
   * et (d)), résolu serveur. Destinataire UNIQUE : le bloc « Détail des statuts » du cadre 2.
   *
   * ⚠️ **Distinct de `statutsCarte`, et ce n'est pas une redondance.** `statutsCarte` est un
   * DÉRIVÉ à deux champs (`pilule`, `porteePreferee`) qui ne transporte AUCUN masque : servir
   * le cadre avec lui laisserait une famille masquée par l'admin disparaître de la fiche et
   * rester dans le cadre, sans erreur ni test rouge. Absent ⇒ tout est visible (statu quo).
   */
  statutsConfig?: ResolvedStatutsConfig
  /**
   * Région de référence du tenant (`admin_config['region_ref'].cd_sig`) — SSR-hint.
   *
   * ⚠️ Sans elle, la Liste rouge RÉGIONALE du tenant se classe comme celle d'une autre région
   * dans le bloc de statuts du cadre. Défaut : constante gelée de module (cf. `AUCUN_MAX_ZOOM`),
   * jamais un `[]` inline — son identité alimente le `useMemo` de `construireBlocStatuts`.
   */
  regionRef?: RegionRef
  /** Story `backlog-filtres-especes-9` (AC3) : types de lieu proposés au filtre lieu, résolus
   *  SERVEUR depuis `territories_config` (`typesLieuProposes`). Absent ⇒ aucun contrôle de lieu. */
  typesLieu?: readonly TypeLieuAccueil[]
  /** Story `backlog-filtres-especes-10` (AC4) : mode de l'arbre filtré STOCKÉ du tenant
   *  (`representations_config.filtrage`), jugé ici par `resolveFiltrage`. Absent ⇒ automatique. */
  filtrage?: string
  /** Story `backlog-filtres-especes-12` (AC6) : paramètres N des raccourcis « Non revues » et
   *  « Nouvelles », résolus SERVEUR (`resolveParametresRaccourcis`). Absent ⇒ défauts (10, 2). */
  parametresRaccourcis?: ParametresRaccourcis
}

/**
 * ⚠️ **Constante de module, PAS un littéral `= {}` en position de défaut de prop.** Un `{}` inline
 * est recréé à chaque rendu : l'identité de `value` du `ZoomBoundsProvider` changerait à chaque fois,
 * et les cinq consommateurs `useMaxZoom` (× deux providers, desktop + mobile) re-rendraient sans
 * raison. `radialDepth` n'a pas ce problème — c'est un scalaire.
 */
const AUCUN_MAX_ZOOM: StoredMaxZooms = Object.freeze({})

/** Même raison que `AUCUN_MAX_ZOOM` : un `[]` inline changerait d'identité à chaque rendu et
 *  ferait recomposer le bloc statuts du cadre à chaque frame (`useMemo` sur `regionRef`). */
const AUCUNE_REGION_REF: RegionRef = Object.freeze([])

/** `id` du calque du menu Représentation du site étroit (`aria-controls` de son bouton). */
const ID_CALQUE_REPRESENTATION = 'especes-representation-calque'

export default function EspecesPageClient({ seoConfigEspece, logoConfig, featuresConfig, appMode = 'dual', especePopup = null, arbreFilterKeys, reprInitial = 'tree', reprConfig = DEFAULT_REPRESENTATIONS_CONFIG, radialDepth = DEFAULT_RADIAL_DEPTH, maxZooms = AUCUN_MAX_ZOOM, minZoom, statutsCarte = STATUTS_CARTE_DEFAUT, statutsConfig, regionRef = AUCUNE_REGION_REF, typesLieu, filtrage, parametresRaccourcis = PARAMETRES_RACCOURCIS_DEFAUT }: EspecesPageProps) {
  const avecPreviewHref = usePreviewHref()
  // Story 12-1 (AC6) — en mono-monde, la nav publique masque le toggle d'axe.
  const showAxeToggle = appMode === 'dual'
  // Story backlog-apropos-especes-optionnel — panneau « À propos » de la colonne de droite.
  // ⚠️ `!== false` et JAMAIS `=== true` : le fail-open est le STATU QUO (visible). Absent /
  // `undefined` / clé jamais écrite / valeur illisible ⇒ visible. Sens INVERSE de
  // `resolveBetaFeatures` (repli OFF partout, INV-001) : copier ce réflexe ici ferait
  // disparaître, sur un hoquet DB, un bloc que tous les tenants voient aujourd'hui.
  // Même idiome que `featuresConfig?.show_header_kpis !== false` (TerritoirePageClient).
  const showApropos = featuresConfig?.show_apropos_especes !== false
  // Story backlog-toggle-monde-titre (AC12) — titre du monde d'en face, résolu
  // SERVEUR (`resolveTitleForAxe(seo, 'territoire')`). Fallback ultime unique si
  // un call-site legacy ne le passe pas encore.
  const otherTitle = seoConfigEspece.otherTitle || GENERIC_PRODUCT_NAME
  // Story 10-7 — catalogue chargé une seule fois ici (zone 4). Zone 5 garde son
  // propre hook (hors scope) ; le cache HTTP (revalidate 86400) sert la 2ᵉ requête.
  // ⚠️ `facet` n’est plus consommé ici depuis B3 : la dérivation passe par `facetPartage`,
  // qui partage le calcul avec les deux autres consommateurs de la page.
  // Story `backlog-filtres-especes-7` : le catalogue ENTIER (structure de l'arbre, domaines) et le
  // catalogue SOUS OBSERVATION (années, mois, lieux du store), dont les comptes viennent de la
  // surcouche serveur. ⛔ Tout compte affiché (KPI de l'en-tête, KPI d'un nœud) lit `catalogueObs`.
  const observation = useCatalogueObservations()
  const { catalogue, catalogueObs, loading, error } = observation
  // Adapter catalogue → TreeSource calculé une fois (mémo), partagé desktop/mobile.
  const treeSource = useMemo(() => buildTreeSource(catalogue), [catalogue])

  // Story 23-3 — représentation active. Initialisée à `reprInitial` (RÉSOLUE SERVEUR, anti-FOUC),
  // JAMAIS à `reprConfig.default` + relecture client (ce serait le FOUC : rendu défaut puis saut).
  const [repr, setRepr] = useState<RepresentationId>(reprInitial)
  // Code-review 23-3 — resynchronise le state si la PROP SERVEUR change SANS remount (soft-nav
  // App Router sur le même segment, ex. clic nav « Espèces » depuis /especes?repr=table : le
  // serveur re-résout `reprInitial`, mais `useState` ignore sa valeur initiale après montage).
  // On suit la prop (résolue serveur), on ne relit JAMAIS l'URL côté client. `setState` avec une
  // valeur identique est un bail-out React → aucun re-render parasite au montage.
  useEffect(() => {
    setRepr(reprInitial)
  }, [reprInitial])
  // Changement de repr : met à jour le state ET l'URL. On utilise `window.history.replaceState`
  // (pas `useRouter().replace`) pour NE PAS coupler ce container au provider App Router — les
  // tests d'intégration `/especes` le rendent sans provider (même raison que `handleNavigateSpecies`
  // → `window.location.assign`). `replaceState` = pas d'entrée d'historique (comme `router.replace`,
  // jamais `push`) et ne scrolle pas. `?repr` OMIS si `= reprConfig.default` (URL propre). L'URL
  // SUIT le state après montage — jamais relue côté client (le serveur l'a déjà résolue).
  const handleReprChange = useCallback(
    (next: RepresentationId) => {
      setRepr(next)
      if (typeof window === 'undefined') return
      const url = new URL(window.location.href)
      if (next === reprConfig.default) url.searchParams.delete('repr')
      else url.searchParams.set('repr', next)
      // Story `backlog-especes-vue-derivee-du-filtre-2` (C4) : plus personne n'ÉCRIT `?open=`, la
      // page le LIT une fois (lien hérité de 26-11) et le retire aussitôt. Ce `delete` reste la
      // seconde porte de sortie, inoffensive, et utile si le catalogue n'a pas pu charger (la
      // lecture de compatibilité attend l'arbre, elle n'a alors jamais eu lieu).
      url.searchParams.delete(OPEN_PARAM)
      try {
        // preview-lien-exempt: l'URL DÉRIVE de `window.location` — elle porte donc DÉJÀ le
        // preview de la requête courante (BAS-1bis, D8, vérifié par lecture). ⛔ Ne PAS la
        // décorer : le doublon `?preview=a&preview=b` est refusé EN BLOC par le middleware
        // (`getAll().length !== 1`) et tuerait le preview sur la page ET toutes les suivantes.
        window.history.replaceState(window.history.state, '', url)
      } catch {
        // Code-review 23-3 — Safari throttle `replaceState` (~100 appels/30 s : atteignable en
        // maintenant une flèche dans le radiogroup) et jette SecurityError. Le state React est
        // déjà à jour ; l'URL rattrapera au prochain changement. Jamais de crash pour du chrome.
      }
    },
    [reprConfig.default]
  )

  /**
   * ⭐ **Retour navigateur : la représentation suit l'adresse de l'entrée restaurée** (code-review
   * 26-11). Les gestes de navigation de l'arbre empilent des entrées d'historique (story
   * `backlog-especes-vue-derivee-du-filtre-2`, C5) ; changer de représentation, lui, réécrit
   * l'entrée courante (`replaceState`). Une entrée empilée avant un changement de représentation
   * porte donc l'ANCIEN `?repr=` : sans cet écouteur, Précédent restaurerait la vue de l'arbre sous
   * une représentation qui n'est plus celle de l'adresse.
   *
   * ⚠️ **Il cohabite avec l'écouteur de la vue de l'arbre** (plus bas, `obsVueArbre`) : l'un lit
   * l'adresse, l'autre `history.state`. Aucun des deux n'empêche l'autre.
   *
   * ⚠️ **C'est une exception, pas une doctrine** : ailleurs sur cette page *« l'URL SUIT le state,
   * jamais relue côté client »* (le serveur l'a résolue, anti-FOUC). Ici l'URL est la source parce
   * que c'est le NAVIGATEUR qui l'a changée — le state doit la rattraper, jamais l'inverse.
   * ⛔ Toujours pas de `useRouter()` (D3) : `window.history` + `popstate`, comme le reste du fichier.
   */
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onPop = () => {
      const brut = new URL(window.location.href).searchParams.get('repr')
      // Même gate qu'au serveur : un id absent ou non exposé par le tenant retombe sur le défaut.
      setRepr(
        brut && (reprConfig.available as readonly string[]).includes(brut)
          ? (brut as RepresentationId)
          : reprConfig.default
      )
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [reprConfig.available, reprConfig.default])

  // Story 10-8 — isolation d'axe (D1 / AD4) : reset des filtres au montage ET au
  // démontage de `/especes` → bascule d'axe pure, aucun report territoire↔espèce.
  // Story prep-postepic10-9 — le nœud actif est réinitialisé dans le même cycle
  // (identité isolée à la page, comme les filtres). Le catalogue (hors store, AD4)
  // n'est PAS affecté.
  const clearFilters = useAppStore((s) => s.clearFilters)
  const clearTaxoLineage = useAppStore((s) => s.clearTaxoLineage)
  const setActiveNode = useAppStore((s) => s.setActiveNode)
  // Story 10-10 — clic d'un segment-ancêtre du fil d'Ariane : `setLineageFocus`
  // (sœur idempotente de `setTaxoFocus`, JAMAIS de toggle-off → un ancêtre draille
  // toujours vers lui, ne se désélectionne pas). Re-dérive la `focusKey` → l'arbre
  // illumine/repositionne sur la lignée (même canal que le clic de nœud).
  const setLineageFocus = useAppStore((s) => s.setLineageFocus)
  const restaurerLignee = useAppStore((s) => s.restaurerLignee)
  const setFilter = useAppStore((s) => s.setFilter)
  useEffect(() => {
    clearFilters()
    setActiveNode(null)
    return () => {
      clearFilters()
      setActiveNode(null)
    }
  }, [clearFilters, setActiveNode])

  // Story prep-postepic10-9 — nœud actif = SOURCE DE VÉRITÉ UNIQUE (arbre + liste).
  // Le clic d'un nœud d'arbre pose un taxon supra ; le chip est posé par l'arbre
  // lui-même (`setTaxoFocus`, 10-7). Remplace l'ancien `promotedTaxon` local (mémoire
  // dédoublée). La liste (zone 5) écrit le MÊME `activeNode` (rang `'espece'`).
  const activeNode = useAppStore((s) => s.activeNode)
  const filters = useAppStore((s) => s.filters)

  const handleNodeSelect = useCallback(
    (sel: TreeNodeSelection) => {
      const { nbObs, nbEspeces } = deriveTaxonKpi(catalogueObs, sel.rang, sel.lbNom)
      setActiveNode({ rang: sel.rang, cdRef: sel.cdRef, nom: sel.lbNom, nbObs, nbEspeces })
    },
    [catalogueObs, setActiveNode]
  )

  // Story du 2026-06-08 — le panneau « À propos » est alimenté UNIQUEMENT
  // par le nœud actif épinglé (clic arbre / sélection liste). Le hover-preview
  // (ex-story prep-postepic10-12) a été retiré : survol non déterministe (race
  // debounce × events Nivo) et perturbant. Le survol garde son seul highlight
  // visuel interne à `TreeTaxonomique` (affordance « cliquable »).

  // Épingle un ancêtre cliqué dans le mini-fil d'héritage du panneau (rang supra) →
  // même chemin qu'un clic de segment du fil d'Ariane (draille l'arbre + pose l'actif).
  const handlePinTaxon = useCallback(
    (sel: { rang: TaxonRangSupra; cdRef: number | null; nom: string }) => {
      setLineageFocus(RANG_TO_LINEAGE_KEY[sel.rang], sel.nom)
      const { nbObs, nbEspeces } = deriveTaxonKpi(catalogueObs, sel.rang, sel.nom)
      setActiveNode({ rang: sel.rang, cdRef: sel.cdRef, nom: sel.nom, nbObs, nbEspeces })
    },
    [catalogueObs, setActiveNode, setLineageFocus]
  )

  // Story 23-2 — ADAPTATEUR store ↔ contrat `RepresentationProps` (le cœur de valeur : 1er
  // consommateur du contrat 23-1). Dérivé UNE fois ici et injecté dans `RepresentationHost`
  // → la TABLE (backbone a11y) round-trip le cross-filter via le MÊME store que l'arbre nivo,
  // le KPI header et la Zone 5 (source de vérité unique, patron 10-3/10-9). La représentation
  // n'importe JAMAIS `useAppStore` (INV-A) : tout entre/sort par le contrat.
  //
  // IN — `activeSelection` : le nœud actif supra (rang `'espece'` exclu → la table ne cross-
  // filtre que du supra ; le type `SupraCoord | null` l'impose).
  const activeSelection = useMemo<SupraCoord | null>(
    () =>
      activeNode && activeNode.rang !== 'espece'
        ? { kind: 'supra', rang: activeNode.rang, lbNom: activeNode.nom }
        : null,
    [activeNode]
  )
  /**
   * IN (canal SÉPARÉ, `TreeViewSignalsContext`) — l'espèce active de la zone 5, pour que la
   * TABLE révèle sa lignée jusqu'à la famille.
   *
   * ⚠️ **Ne peut PAS passer par `activeSelection`** : le contrat 23-1 la type `SupraCoord | null`,
   * et c'est le compilateur — pas une convention — qui interdit d'y loger une espèce. D'où deux
   * canaux : `activeSelection` FILTRE (supra), celui-ci RÉVÈLE (espèce). Ils ne sont jamais tous
   * les deux peuplés, `activeNode` étant l'un ou l'autre.
   */
  const selectedSpeciesCdRef = useMemo<number | null>(
    () => (activeNode?.rang === 'espece' ? activeNode.cdRef : null),
    [activeNode]
  )
  /**
   * Époque du geste « remets tout à zéro » — avancée par `handleClearAll` (ci-dessous), lue par
   * la table pour revenir à sa position de base.
   *
   * ⚠️ **Un état de la PAGE, pas un dérivé.** Rien dans le store ne distingue « l'utilisateur a
   * visé la poubelle » d'« un toggle-off a remis `activeNode` à null » — et l'inférence replierait
   * l'arbre sur le second, un geste ordinaire que personne n'a demandé.
   */
  const [resetVueNonce, setResetVueNonce] = useState(0)
  /**
   * Story `backlog-especes-vue-derivee-du-filtre-1` (D1) : **d'où le dessin est regardé.**
   *
   * Le filtre (store) dit CE QUE je regarde ; `racineZoom` dit D'OÙ. Elle n'est écrite que par
   * trois gestes : le double clic (et Maj+Entrée), le clic sur un ancêtre du fil principal quand
   * un zoom existe, et la remise à `null`. Tout le reste la LIT à travers `racineVue`.
   *
   * ⚠️ **Un état de la PAGE, pas des représentations** : `RepresentationHost` les remonte à chaque
   * bascule (`key={repr}`), et le zoom doit survivre au changement de représentation (M5). Et pas
   * dans Zustand : c'est de la présentation, jamais une sélection (INV-A).
   *
   * ⛔ Pas de booléen « zoomé » à côté : la racine EST l'information. Et pas d'autre effet de
   * synchronisation que la normalisation de l'effet §6.4 ci-dessous.
   */
  const [racineZoom, setRacineZoom] = useState<SupraCoord | null>(null)
  /**
   * Story `backlog-especes-vue-derivee-du-filtre-2` (C5) : la racine de zoom **décidée**, lue par
   * les gestes qui empilent une entrée d'historique. Ils doivent y inscrire l'état RÉSULTANT, que le
   * `setState` ne rend visible qu'au rendu suivant : une fermeture lirait l'ancienne valeur (même
   * leçon que `handleBreadcrumbSelect`, qui décidait déjà sur la valeur courante).
   * ⛔ Toute écriture de la racine passe par `poserRacineZoom`, jamais par `setRacineZoom` seul :
   * la ref et l'état ne doivent jamais diverger.
   */
  const racineZoomRef = useRef<SupraCoord | null>(null)
  const poserRacineZoom = useCallback((valeur: SupraCoord | null) => {
    racineZoomRef.current = valeur
    setRacineZoom(valeur)
  }, [])
  /**
   * Arbre de la PAGE, uniquement pour résoudre l'ascendance (« Passériformes est-il sous
   * Oiseaux ? ») : le filtre ne la porte pas, `setLineageFocus` ne pose qu'une clé. Même
   * construction que celle des représentations, donc la même chaîne que celle qu'elles re-rootent.
   */
  const arbreTaxo = useMemo(
    () => buildTaxoTree(treeSource.speciesData, treeSource.observedCdRefs, treeSource.cdRefByNode),
    [treeSource]
  )
  const ciblesFiltre = useMemo(() => ciblesDepuisFiltre(filters), [filters])
  /**
   * Story `backlog-filtres-especes-10` (F8) — **l'arbre réagit aux filtres de l'accueil.**
   *
   * La sélection est la dérivation de la liste (catalogue sous observation, facetté) MOINS la
   * lignée (`filtresHorsLignee`) : un clic dans l'arbre ne doit pas éteindre ses frères (AC6 rendrait
   * l'arbre inutilisable). Facetté par `facetHorsLigneePartage`, dont le cache est séparé de celui
   * de la liste (une seconde clé dans `facetPartage` l'évincerait à chaque rendu).
   */
  const selectionArbre = useMemo(
    () =>
      loading || error
        ? null
        : selectionDepuisCatalogues(catalogue, facetHorsLigneePartage(catalogueObs, filtresCatalogueDepuisStore(filters))),
    [loading, error, catalogue, catalogueObs, filters]
  )
  /** L'arbre ENTIER annoté par la sélection : décide du mode, compte les groupes masqués, juge un clic. */
  const arbreAnnote = useMemo(
    () =>
      selectionArbre
        ? buildTaxoTree(treeSource.speciesData, treeSource.observedCdRefs, treeSource.cdRefByNode, {
            selection: selectionArbre,
          })
        : null,
    [treeSource, selectionArbre]
  )
  /**
   * Mode de l'arbre (AC2, AC4). ⚠️ **Le mode précédent est une MÉMOIRE, pas un état** : l'hystérésis
   * le lit pour ne pas basculer dans la bande autour du seuil. Une ref, écrite après le rendu ; le
   * retour à `complet` (plus aucun filtre) l'efface, le filtre suivant repart du seuil seul.
   */
  const choixFiltrage = resolveFiltrage(filtrage)
  const modePrecedentRef = useRef<'griser' | 'retirer' | null>(null)
  const modeArbre = useMemo(
    () => resoudreModeArbre(choixFiltrage, arbreAnnote, modePrecedentRef.current),
    [choixFiltrage, arbreAnnote]
  )
  useEffect(() => {
    modePrecedentRef.current = modeArbre === 'complet' ? null : modeArbre
  }, [modeArbre])
  /**
   * La source des sept représentations, aux DEUX sites (bureau et mobile). `treeSource` reste la
   * source de la page (ascendance, KPI d'un nœud, cd_ref) : le filtrage ne change que ce qui est
   * DESSINÉ. ⛔ Rien de ceci n'entre dans `ZoomBoundsProvider` (AC5) : les bornes de zoom sont des
   * réglages du tenant, jamais une fonction de la sélection.
   */
  const sourceArbre = useMemo<HierarchySource>(
    () =>
      modeArbre === 'complet' || !selectionArbre
        ? treeSource
        : { ...treeSource, filtrage: { selection: selectionArbre, mode: modeArbre } },
    [treeSource, modeArbre, selectionArbre]
  )
  /**
   * Gate visuel du 2026-10-02 : **choisir un rang dans le panneau Filtres
   * zoome l'arbre dessus**, comme un double clic. Le simple clic dans l'arbre reste un surlignage
   * sans mouvement (décision du 2026-09-24, inchangée) : seul le panneau appelle ce rappel.
   *
   * ⚠️ Lu dans le store à l'instant (le panneau vient d'écrire). Une seule cible, et forable :
   * `racineEffective` refuse une racine sans enfant (famille), donc une famille ne zoome pas. Un
   * retrait de valeur ne fait rien ici, la normalisation §6.4 rend la vue globale.
   */
  const handleRangChoisi = useCallback(() => {
    const cibles = ciblesDepuisFiltre(useAppStore.getState().filters)
    if (cibles.length !== 1) return
    const racine = racineEffective(arbreTaxo, cibles[0], cibles)
    if (racine && !memeNoeud(racine, racineZoomRef.current)) poserRacineZoom(racine)
  }, [arbreTaxo, poserRacineZoom])
  /** AC3 (amendé au gate du 2026-10-02) : la pastille du mode retirer, en espèces retenues. */
  const pastilleArbre = modeArbre === 'retirer' && arbreAnnote ? libelleArbreReduit(arbreAnnote) : null
  /** Racine EFFECTIVE (`null` = vue globale). Non nulle ⇒ un filtre est posé dans son sous-arbre. */
  const racineVue = useMemo(
    () => racineEffective(arbreTaxo, racineZoom, ciblesFiltre),
    [arbreTaxo, racineZoom, ciblesFiltre]
  )
  // OUT — `onFilterNode` : MIROIR EXACT de `handlePinTaxon` (supra → setLineageFocus +
  // setActiveNode KPI-dérivé). Le TOGGLE (re-cliquer le nœud actif efface) est porté par la
  // TABLE (elle émet `null` quand la ligne active est ré-activée). ⚠️ `null` = toggle-off d'une
  // LIGNÉE → `clearTaxoLineage` (les 5 clés de lignée seules), miroir comportemental EXACT du
  // toggle-off du dendrogramme (`setTaxoFocus`, `TreeTaxonomique`) : les filtres NON-lignée déjà
  // posés (ex. `selectedGroup2` via le panneau) SURVIVENT. `clearFilters` (clear TOTAL) est
  // réservé au « retour racine » du fil d'Ariane (`handleBreadcrumbSelect` seg racine) — la
  // TABLE n'a pas de racine, elle ne le déclenche jamais. Sinon un toggle-off effacerait
  // silencieusement les filtres non-lignée (divergence avec le dendrogramme, code-review 23-2).
  const handleFilterNode = useCallback(
    (coord: SupraCoord | null) => {
      if (coord === null) {
        clearTaxoLineage()
        setActiveNode(null)
        return
      }
      setLineageFocus(RANG_TO_LINEAGE_KEY[coord.rang], coord.lbNom)
      const { nbObs, nbEspeces } = deriveTaxonKpi(catalogueObs, coord.rang, coord.lbNom)
      const cdRef = treeSource.cdRefByNode.get(`${coord.rang}:${coord.lbNom}`) ?? null
      setActiveNode({ rang: coord.rang, cdRef, nom: coord.lbNom, nbObs, nbEspeces })
    },
    [catalogueObs, treeSource, clearTaxoLineage, setActiveNode, setLineageFocus]
  )
  /**
   * Story `backlog-especes-vue-derivee-du-filtre-1` (M3) : geste « sélectionne ET explore »
   * (double clic d'un nœud forable, Maj+Entrée dans la table). POSE le filtre, jamais un toggle,
   * puis pose la racine de zoom.
   *
   * ⚠️ **Le SET est sauté quand le taxon est déjà posé**, lu dans le store et pas dans une
   * fermeture : sur un vrai double clic, le premier `click` vient de poser ce même filtre, et le
   * reposer écrirait deux fois la même valeur (AC2 : une seule pose). Le cas « déjà filtré avant
   * le geste » passe, lui, par un retrait au premier `click` puis par cette pose (AC3).
   */
  const zoomerSansEmpiler = useCallback(
    (coord: SupraCoord) => {
      const { activeNode: actif, filters: filtres } = useAppStore.getState()
      // ⚠️ Filtre à valeur UNIQUE : sur une multi-sélection (listes déroulantes) qui commence par
      // ce taxon, sauter la pose laisserait les autres valeurs filtrées, et M3 dit « pose ».
      const cibles = ciblesDepuisFiltre(filtres)
      const dejaPose =
        !!actif &&
        actif.rang === coord.rang &&
        actif.nom === coord.lbNom &&
        cibles.length === 1 &&
        memeNoeud(cibles[0], coord)
      if (!dejaPose) handleFilterNode(coord)
      poserRacineZoom(coord)
    },
    [handleFilterNode, poserRacineZoom]
  )

  /**
   * Story `backlog-especes-vue-derivee-du-filtre-2` (C5) : **le bouton Précédent défait un geste de
   * navigation de l'arbre.** Trois pièces, toutes à la page (H3/H4 valent pour les trois
   * représentations navigables) :
   *  - H2 : l'entrée COURANTE reflète toujours l'écran, réécrite (`replaceState`) après chaque
   *    changement de lignée, de nœud actif ou de racine, quelle qu'en soit la source ;
   *  - H3 : trois gestes EMPILENT une entrée (`pushState`) : double clic / Maj+Entrée, clic dans le
   *    fil principal, corbeille ;
   *  - H4 : `popstate` restaure ce que porte l'entrée, sans rien empiler.
   * ⛔ Aucun paramètre d'URL : tout vit dans `history.state` (`obsVueArbre`).
   * ⛔ Tout appel part de `window.history.state` (Next.js recharge la page au Précédent sur une
   * entrée sans `__NA`), garde statique dans `historiqueVueArbre.page.test.tsx`.
   * ⚠️ Safari limite l'API History (~100 appels / 30 s, `SecurityError`) : `try/catch` partout, et
   * aucune écriture quand l'entrée porte déjà la même vue (`memeVue`).
   */
  const vueCourante = useCallback((): VueArbreHistorique => {
    const { filters: f, activeNode: actif } = useAppStore.getState()
    return { v: 1, lignee: ligneeDepuisFiltres(f), activeNode: actif, racineZoom: racineZoomRef.current }
  }, [])
  /** Écriture différée en attente (H2) : une seule à la fois. */
  const inscriptionRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const annulerInscription = useCallback(() => {
    if (inscriptionRef.current === null) return
    clearTimeout(inscriptionRef.current)
    inscriptionRef.current = null
  }, [])
  const remplacerEntree = useCallback((vue: VueArbreHistorique) => {
    if (typeof window === 'undefined') return
    if (memeVue(lireVueHistorique(window.history.state), vue)) return
    try {
      // preview-lien-exempt: aucune URL passée, l'entrée garde son adresse (preview compris) ;
      // l'état part de `window.history.state` (clés internes de Next.js conservées).
      window.history.replaceState(avecVueHistorique(window.history.state, vue), '')
    } catch {
      // Safari (`SecurityError`) : l'écran est juste, seule l'entrée décroche. Jamais de crash.
    }
  }, [])
  /**
   * Empile l'état RÉSULTANT d'un geste. ⚠️ Rien si l'entrée courante porte déjà la même vue (lue
   * dans `history.state`, pas dans le store : c'est elle que Précédent rendra) : aucune entrée
   * morte que le visiteur devrait « dépiler » pour rien.
   */
  const empiler = useCallback(() => {
    if (typeof window === 'undefined') return
    const vue = vueCourante()
    if (memeVue(lireVueHistorique(window.history.state), vue)) return
    try {
      // preview-lien-exempt: aucune URL passée, la nouvelle entrée garde l'adresse courante
      // (preview compris, jamais dupliqué) ; l'état part de `window.history.state`.
      window.history.pushState(avecVueHistorique(window.history.state, vue), '')
    } catch {
      // Safari (`SecurityError`) : l'écran est juste, l'historique rattrapera au geste suivant.
    }
  }, [vueCourante])

  /**
   * H3 : avant d'empiler, l'entrée COURANTE reçoit la vue d'AVANT le geste, que l'écriture
   * différée ait eu lieu ou non. Deux défauts fermés en revue de code (2026-09-29) : une entrée
   * sans vue (effacée par le routeur de Next, `replaceState` refusé par Safari) rendait le
   * Précédent suivant inerte ; et une écriture différée en attente appartenant à un geste ANTÉRIEUR
   * était perdue.
   */
  const inscrireAvantGeste = useCallback(
    (avant: VueArbreHistorique) => {
      annulerInscription()
      remplacerEntree(avant)
    },
    [annulerInscription, remplacerEntree]
  )

  /**
   * Dernier simple clic sur un nœud (coordonnée, vue d'AVANT ce clic, instant). Lu par
   * `handleZoomNode` : quand le double clic vise le même nœud, le premier `click` fait partie du
   * geste, et c'est la vue d'avant CE clic que Précédent doit retrouver (AC17).
   * ⛔ **Ne dépend PAS du délai d'inscription** (revue de code, 2026-09-29) : un délai de double
   * clic système supérieur à `DELAI_INSCRIPTION_MS` (réglage d'accessibilité courant) laissait
   * l'écriture différée inscrire l'état intermédiaire « filtré, non zoomé » avant le `dblclick`.
   */
  const dernierClicRef = useRef<{ coord: SupraCoord; avant: VueArbreHistorique; t: number } | null>(null)
  const handleFilterNodeGeste = useCallback(
    (coord: SupraCoord | null) => {
      // Story `backlog-filtres-especes-10` (AC6) : un clic sur un nœud éteint ne fait rien, quelle
      // que soit la représentation qui l'émet. Garde de PAGE, en plus de l'affordance de chaque
      // représentation : une représentation qui oublierait la sienne resterait inerte, pas fausse.
      if (coord !== null && modeArbre === 'griser' && coordEteinte(arbreAnnote, coord)) return
      dernierClicRef.current = coord === null ? null : { coord, avant: vueCourante(), t: Date.now() }
      handleFilterNode(coord)
    },
    [handleFilterNode, vueCourante, modeArbre, arbreAnnote]
  )

  /**
   * Geste « sélectionne ET explore » (double clic, Maj+Entrée) : inscrit la vue d'avant le geste,
   * pose, puis empile (H3). La vue d'avant est celle d'avant le premier `click` quand ce clic visait
   * le même nœud (double clic), la vue courante sinon (Maj+Entrée, pas de clic préalable).
   */
  const handleZoomNode = useCallback(
    (coord: SupraCoord) => {
      // AC6 : le double clic sur un nœud éteint ne zoome pas non plus.
      if (modeArbre === 'griser' && coordEteinte(arbreAnnote, coord)) return
      const clic = dernierClicRef.current
      dernierClicRef.current = null
      const memeGeste = clic !== null && memeNoeud(clic.coord, coord) && Date.now() - clic.t < DELAI_DOUBLE_CLIC_MAX_MS
      inscrireAvantGeste(memeGeste ? clic.avant : vueCourante())
      zoomerSansEmpiler(coord)
      empiler()
    },
    [inscrireAvantGeste, vueCourante, zoomerSansEmpiler, empiler, modeArbre, arbreAnnote]
  )
  /**
   * ⚠️ **`useMemo` obligatoire** : un littéral d'objet inline changerait d'identité à chaque rendu
   * et re-rendrait les consommateurs pour rien (même leçon que `AUCUN_MAX_ZOOM`).
   */
  const treeViewSignals = useMemo<TreeViewSignals>(
    () => ({
      selectedSpecies: selectedSpeciesCdRef,
      resetNonce: resetVueNonce,
      racineVue,
      onZoomNode: handleZoomNode,
    }),
    [selectedSpeciesCdRef, resetVueNonce, racineVue, handleZoomNode]
  )
  // OUT — `onNavigateSpecies` : câblé pour le contrat commun (règle d'or A6 « naviguer ≠
  // filtrer »), mais JAMAIS appelé par la table (elle n'affiche pas d'espèces — les espèces
  // vivent en Zone 5). `window.location.assign` plutôt que `useRouter` : évite de coupler ce
  // container au provider App Router (les tests d'intégration `/especes` le rendent sans
  // provider) — inoffensif puisque la table ne l'exerce jamais.
  // La provenance est jointe même si ce chemin dort : le jour où la table l'exercera,
  // l'omission serait MUETTE (la fiche s'ouvrirait normalement, avec « Toutes les
  // espèces » là où la card de Zone 5 écrit « Retour aux espèces »). Même constante
  // que `Zone5Especes` — c'est la page COURANTE, pas une provenance héritée.
  // Story BAS-1bis — le preview se pose SUR le href produit, jamais dans la fabrique (D6).
  // `usePreviewHref()` n'exige aucun provider (D11) : le commentaire ci-dessus reste vrai,
  // les tests d'intégration `/especes` continuent de rendre ce container sans en envelopper un.
  // Story `backlog-filtres-especes-1-etat-url` (AC5) : la provenance est l'adresse COMPLÈTE de
  // l'accueil, lue dans le store au moment du geste (même valeur que `hrefAccueil`, plus bas).
  const handleNavigateSpecies = useCallback((cdRef: number) => {
    if (typeof window === 'undefined') return
    const from = hrefAccueilEspeces(etatDepuisFiltres(useAppStore.getState().filters), { courante: repr, defaut: reprConfig.default })
    // Story `backlog-filtres-especes-11-heritage-fiche` : la fiche hérite des filtres d'observation.
    window.location.assign(avecPreviewHref(especeFicheHref(cdRef, from, null, heritageDepuisAccueil(from, { rang: 'espece' }))))
  }, [avecPreviewHref, repr, reprConfig.default])

  // Story 10-10 — fil d'Ariane taxonomique (zone 1). Le chemin DÉRIVE du nœud actif
  // (10-9), source de vérité unique — surtout pas un état parallèle. Pure (mémo).
  const breadcrumbSegments = useMemo(
    () => taxonPathFromActiveNode(activeNode, catalogue),
    [activeNode, catalogue]
  )

  // « Remets tout à zéro » — SOURCE UNIQUE des deux gestes de vidage total de la zone 1 :
  // le segment racine « Vivant » du fil d'Ariane ET la poubelle du header arbre. Filtres
  // ET nœud actif, tous rangs confondus.
  // ⚠️ `setActiveNode(null)` est INDISPENSABLE ici, on ne peut pas se reposer sur l'effet
  // de cohérence §6.4 (ci-dessous) : il est gardé au rang supra (`rang === 'espece'` →
  // return), donc une espèce sélectionnée en zone 5 SURVIVRAIT au vidage — arbre vide,
  // card espèce toujours surlignée, panneau « À propos » toujours peuplé.
  // ⚠️ `clearFilters` (clear TOTAL) et non `clearTaxoLineage` : contrairement au toggle-off
  // d'une lignée (geste ordinaire, cf. `handleFilterNode`), ces deux-là sont des contrôles
  // qu'on vise délibérément — ils ont le droit d'emporter les filtres non-lignée.
  // ⚠️ Le nonce est avancé ICI, et nulle part ailleurs : ces deux gestes sont les seuls qu'on
  // VISE délibérément, donc les seuls à avoir le droit d'emporter aussi l'état de VUE de l'arbre
  // (dépliage manuel compris). Vider les filtres sans remettre la vue laissait l'écran à
  // mi-chemin : « Sélectionnez un taxon » au centre, et l'arbre encore ouvert jusqu'à l'ordre.
  const handleClearAll = useCallback(() => {
    // H3 : l'entrée courante reçoit la vue d'avant le geste (écriture en attente comprise).
    inscrireAvantGeste(vueCourante())
    clearFilters()
    setActiveNode(null)
    setResetVueNonce((n) => n + 1)
    // M4 : la vue globale revient avec le vidage. La normalisation §6.4 l'obtiendrait aussi, un
    // rendu plus tard : l'écrire ici évite ce rendu intermédiaire, zoomé sur rien.
    poserRacineZoom(null)
    // H3 : la corbeille empile. Sans elle, zoomé sur Oiseaux puis vidé, Précédent ramènerait à
    // l'état d'avant le double clic, un écran identique : le visiteur croirait le bouton cassé.
    empiler()
  }, [clearFilters, setActiveNode, inscrireAvantGeste, vueCourante, poserRacineZoom, empiler])

  // Clic d'un segment du fil d'Ariane (D1=A : actif + drill). Racine « Vivant » →
  // efface le focus (retour vue complète) ; ancêtre supra → draille l'arbre dessus
  // + pose le nœud actif ; segment courant (espèce / nœud actif) = inerte (jamais
  // rendu cliquable, garde défensive).
  const handleBreadcrumbSelect = useCallback(
    (seg: TaxonPathSegment) => {
      if (seg.isCurrent) return
      if (seg.rang === 'racine') {
        // « Vivant » DÉLÈGUE à la corbeille, qui empile une fois : ne pas empiler une seconde fois.
        handleClearAll()
        return
      }
      if (seg.rang === 'espece') return
      inscrireAvantGeste(vueCourante()) // H3 : la vue d'avant le geste, avant d'empiler
      setLineageFocus(RANG_TO_LINEAGE_KEY[seg.rang], seg.nom)
      const { nbObs, nbEspeces } = deriveTaxonKpi(catalogueObs, seg.rang, seg.nom)
      setActiveNode({ rang: seg.rang, cdRef: seg.cdRef, nom: seg.nom, nbObs, nbEspeces })
      // M2 (story `backlog-especes-vue-derivee-du-filtre-1`) : zoomé, remonter dans le fil re-roote
      // aussi la vue sur l'ancêtre ; sans zoom actif, le clic remonte le filtre et ne zoome pas.
      // ⚠️ Décider sur la valeur COURANTE (la ref), pas sur une fermeture.
      // ⛔ D2 : une FAMILLE ne devient jamais racine de vue (elle n'a aucun enfant dessiné, le
      // dessin serait vide). Elle n'est un segment cliquable que sous une espèce active : la vue
      // reste alors où elle est, et le filtre remonte sur la famille comme un simple clic (M1).
      const ancetre: SupraCoord = { kind: 'supra', rang: seg.rang, lbNom: seg.nom }
      const forable = seg.rang !== 'famille'
      const z = racineZoomRef.current
      poserRacineZoom(z === null ? null : forable ? ancetre : z)
      empiler() // H3 : tout segment actif du fil principal est un geste de navigation
    },
    [catalogueObs, handleClearAll, setActiveNode, setLineageFocus, inscrireAvantGeste, vueCourante, poserRacineZoom, empiler]
  )

  // §6.4 — retrait du chip (✕ chip / « Tout effacer » / toggle nœud) ⇒ ferme la card
  // mise en avant TAXON si elle correspondait au filtre retiré. Couvre aussi le
  // `clearFilters` mount/unmount. Gardé au rang supra (rang `'espece'` exclu : la
  // fermeture d'une espèce active est pilotée par la liste, zone 5). La zone 6 reste
  // la source de vérité du filtrage.
  //
  // Story `backlog-especes-vue-derivee-du-filtre-1` (D1) : même effet, second état dérivé du
  // filtre : quand la racine effective retombe à `null` (filtre vidé ou posé hors du sous-arbre
  // zoomé), la racine STOCKÉE l'est aussi. Sans ça, un filtre revenu plus tard dans l'ancien
  // sous-arbre ferait « ressauter » la vue sur une racine oubliée. ⛔ Placée AVANT la garde de
  // rang : elle vaut aussi quand l'actif est une espèce ou qu'il n'y en a pas.
  // ⚠️ Rien tant que l'arbre n'est pas construit (revue de code, 2026-09-29) : `racineVue` y vaut
  // `null` par construction, et un Précédent restauré pendant le chargement perdait sa racine,
  // puis l'écriture différée la retirait de l'entrée, Suivant compris.
  useEffect(() => {
    if (racineZoom !== null && racineVue === null && arbreTaxo !== null) poserRacineZoom(null)
    if (!activeNode || activeNode.rang === 'espece') return
    const key = RANG_TO_FILTER_KEY[activeNode.rang]
    const value = filters[key] as string | string[] | null
    if (!isValueInFilter(value, activeNode.nom)) {
      setActiveNode(null)
    }
  }, [filters, activeNode, setActiveNode, racineZoom, racineVue, arbreTaxo, poserRacineZoom])

  /**
   * Story `backlog-especes-partage-vue-filtree` (D6) : **capture du lien de vue AU MONTAGE**, SANS
   * attendre le catalogue. La vue est APPLIQUÉE plus bas, une fois le catalogue chargé.
   *
   * Story `backlog-filtres-especes-1-etat-url` (décision « converger », 2026-10-01) : les FILTRES
   * restent dans l'adresse, qui est leur source de vérité ; seuls `zoom` (paramètre de lien) et
   * `open` la quittent ici. Tant que le catalogue n'a pas confronté les filtres de l'arrivée,
   * l'écriture de l'adresse est SUSPENDUE (`filtresUrlPretsRef`) : sinon le store encore vide
   * effacerait les filtres que la page s'apprête à poser.
   *
   * ⚠️ **Déclaré AVANT l'effet `?open=` et l'effet d'application** : React exécute les effets d'un
   * composant dans l'ordre de déclaration, et les deux lisent `lienVueRef.current`.
   * ⚠️ `undefined` = pas encore lu ; `null` = lu, aucun paramètre de vue. La garde tient le double
   * montage du mode strict de React en développement : la seconde exécution relirait une adresse
   * déjà nettoyée et perdrait le lien.
   */
  const lienVueRef = useRef<LienVueBrut | null | undefined>(undefined)
  /**
   * Story `backlog-filtres-especes-1-etat-url` (AC4) : l'adresse peut-elle recevoir l'état des
   * filtres ? Vrai dès le montage sans lien, ou une fois le lien de l'arrivée appliqué. Reste faux
   * si le catalogue échoue : les filtres de l'adresse sont gardés, un rechargement les reprendra.
   */
  const filtresUrlPretsRef = useRef(false)
  /** Chemin de la page au montage : aucune écriture de filtres dans l'entrée d'une autre page. */
  const cheminFiltresRef = useRef<string | null>(null)
  /**
   * Story `backlog-filtres-especes-1-etat-url` (AC4, AC6) : **l'adresse reçoit l'état des filtres
   * du store**, par `replaceState` (un filtre posé ne crée pas d'entrée d'historique, comme
   * `router.replace` ; ⛔ toujours pas de `useRouter()`, D3). Lue dans le store à l'instant, jamais
   * dans une fermeture.
   * ⚠️ Rien tant que l'arrivée n'est pas résolue (`filtresUrlPretsRef`), ni hors de la page.
   * ⚠️ Safari limite l'API History (~100 appels / 30 s) : `try/catch`, et aucune écriture quand
   * l'adresse porte déjà cet état.
   */
  const ecrireFiltresDansAdresse = useCallback(() => {
    if (typeof window === 'undefined' || !filtresUrlPretsRef.current) return
    if (window.location.pathname !== cheminFiltresRef.current) return
    const cible = urlAvecFiltres(window.location.href, etatDepuisFiltres(useAppStore.getState().filters))
    if (cible === window.location.href) return
    try {
      // preview-lien-exempt: l'URL DÉRIVE de `window.location` (`urlAvecFiltres` ne remplace QUE les
      // paramètres de filtre) : le preview y reste présent et unique (BAS-1bis, D8, AC6). ⛔ Ne PAS
      // la décorer : le doublon `?preview=a&preview=b` est refusé en bloc par le middleware.
      window.history.replaceState(window.history.state, '', cible)
    } catch {
      // Safari (`SecurityError`) : l'écran est juste, l'adresse rattrapera au changement suivant.
    }
  }, [])
  useEffect(() => {
    if (lienVueRef.current !== undefined || typeof window === 'undefined') return
    const brut = lireLienVueEspeces(window.location.search)
    lienVueRef.current = brut
    cheminFiltresRef.current = window.location.pathname
    if (!brut) {
      filtresUrlPretsRef.current = true
      return
    }
    try {
      // preview-lien-exempt: l'URL DÉRIVE de `window.location` et n'en retire QUE `zoom` et `open`
      // (`urlSansVueLien`, `urlSansOpen`) : le preview y reste présent et unique (BAS-1bis, D8),
      // `repr` et les filtres aussi. ⛔ Ne PAS la décorer : le doublon est refusé en bloc.
      window.history.replaceState(window.history.state, '', urlSansOpen(urlSansVueLien(window.location.href)))
    } catch {
      // Safari (`SecurityError`) : les paramètres restent dans l'adresse ; ils ne sont plus relus.
    }
  }, [])

  /**
   * Story `backlog-especes-vue-derivee-du-filtre-2` (C4) : **lecture de compatibilité d'un lien
   * `?open=`** hérité de 26-11. Une seule fois, dès que l'arbre de la page est construit (le
   * catalogue arrive de façon asynchrone : lire avant résoudrait le chemin dans un arbre vide et
   * perdrait le lien). Chemin résolu ⇒ filtre ET racine (l'invariant « vue zoomée ⇒ filtre posé »
   * l'exige, l'ancien lien ne filtrait pas), SANS empiler d'entrée : ce n'est pas un geste du
   * visiteur. Dans tous les cas, `open=` quitte l'adresse par `replaceState`.
   *
   * ⚠️ **Déclaré APRÈS l'effet d'isolation d'axe** (`clearFilters` au montage) : sinon ce dernier
   * effacerait, dans le même commit, le filtre posé ici.
   * ⛔ Jamais rejoué : ni un nouveau catalogue, ni un Précédent (garde `useRef`).
   */
  const lienOpenTraiteRef = useRef(false)
  useEffect(() => {
    if (lienOpenTraiteRef.current || typeof window === 'undefined') return
    if (loading || error) return
    lienOpenTraiteRef.current = true
    const url = new URL(window.location.href)
    if (!url.searchParams.has(OPEN_PARAM)) return
    const chemin = parseOpenParam(url.search)
    // Story `backlog-especes-partage-vue-filtree` (D6, AC17) : un lien de vue GAGNE sur `open=`,
    // retiré sans être résolu (la capture l'a déjà ôté ; ce retrait-ci n'est qu'un filet).
    const coord = chemin && !lienVueRef.current ? coordDepuisOpenHerite(arbreTaxo, chemin) : null
    if (coord) zoomerSansEmpiler(coord)
    try {
      // preview-lien-exempt: l'URL DÉRIVE de `window.location` et n'en retire QUE `open`
      // (`urlSansOpen`) : le preview y reste présent et unique (BAS-1bis, D8). ⛔ Ne PAS la
      // décorer : le doublon est refusé en bloc par le middleware.
      window.history.replaceState(window.history.state, '', urlSansOpen(window.location.href))
    } catch {
      // Safari (`SecurityError`) : `open=` restera dans l'adresse ; il n'est plus relu.
    }
    // L'entrée d'arrivée porte TOUT DE SUITE la vue ouverte par le lien (revue de code,
    // 2026-09-29) : par la voie différée, un double clic dans les 500 ms l'aurait laissée sur la
    // vue globale, et Précédent n'aurait jamais ramené à la vue du lien.
    if (coord) {
      annulerInscription()
      remplacerEntree(vueCourante())
    }
  }, [loading, error, arbreTaxo, zoomerSansEmpiler, annulerInscription, remplacerEntree, vueCourante])

  /**
   * Story `backlog-especes-partage-vue-filtree` (D4 à D6) : **application du lien de vue**, une
   * fois, dès que le catalogue est chargé. Tout ce qui ne se résout pas contre le catalogue
   * disparaît en silence (`resoudreLienVueEspeces`) : un lien périmé ouvre la vue globale, jamais
   * un écran vide. Catalogue en erreur : rien n'est appliqué (les paramètres ont déjà quitté
   * l'adresse, et l'erreur du catalogue a son propre état à l'écran).
   *
   * ⚠️ **Déclaré APRÈS l'effet d'isolation d'axe** (`clearFilters` au montage) : sinon ce dernier
   * effacerait, dans le même commit, la vue posée ici (même contrainte que `?open=`).
   * ⚠️ Le groupe est posé AVANT la lignée : `restaurerLignee` recalcule `activeFilters` sur l'état
   * complet, `setFilter` ne le fait pas.
   * ⛔ Aucun `pushState` : ce n'est pas un geste du visiteur. ⛔ `poserRacineZoom`, jamais
   * `setRacineZoom` seul (la ref et l'état ne doivent pas diverger).
   */
  const lienVueAppliqueRef = useRef(false)
  useEffect(() => {
    if (lienVueAppliqueRef.current || typeof window === 'undefined') return
    if (loading || error) return
    const brut = lienVueRef.current
    if (!brut) return
    lienVueAppliqueRef.current = true
    const vue = resoudreLienVueEspeces(brut, {
      catalogue,
      arbreTaxo,
      arbreFilterKeys,
      typesLieu,
      raccourcis: { params: parametresRaccourcis, maintenant: maintenantDepuis(new Date()) },
    })
    // Cast assumé, comme `restaurerLignee` : `FilterState` type le groupe `string | null`, le store
    // y porte déjà des tableaux (liste déroulante multi-sélection).
    if (vue.groupe !== null) setFilter('selectedGroup2', vue.groupe as FilterState['selectedGroup2'])
    // Story `backlog-filtres-especes-5` (AC10) : Liste rouge et réglementaire RÉSOLUS (portée
    // proposée, valeurs présentes). La portée avant les catégories : une catégorie sans portée ne
    // filtre rien, l'ordre inverse ferait passer un rendu par cet état.
    if (vue.lr !== null) {
      setFilter('selectedLrPortee', vue.lr.portee)
      setFilter('selectedLrRegion', vue.lr.region)
      setFilter('selectedRedListCategory', vue.lr.categories)
    }
    if (vue.regl !== null) setFilter('selectedStatutReglementaire', vue.regl)
    // Story `backlog-filtres-especes-6` (AC5) : le tri, retenu seulement si l'admin l'active.
    if (vue.tri !== null) setFilter('selectedTriEspeces', vue.tri)
    // Story `backlog-filtres-especes-7` : années, mois, lieux, retenus si l'admin active leur entrée.
    // Ils déclenchent la surcouche ; le KPI du nœud ci-dessous est recalculé quand elle arrive.
    if (vue.observation !== null) setFilter('selectedObservationEspeces', vue.observation)
    // Story `backlog-filtres-especes-12` (AC5) : les raccourcis-filtres proposés, seuils du jour.
    if (vue.raccourcis !== null) setFilter('selectedRaccourcisEspeces', vue.raccourcis)
    restaurerLignee(vue.lignee)
    if (vue.noeudActif) {
      // D5 : l'état que produit un clic. KPI RECALCULÉS, jamais lus du lien (il ne les porte pas).
      const { rang, nom } = vue.noeudActif
      const { nbObs, nbEspeces } = deriveTaxonKpi(catalogueObs, rang, nom)
      const cdRef = treeSource.cdRefByNode.get(`${rang}:${nom}`) ?? null
      setActiveNode({ rang, cdRef, nom, nbObs, nbEspeces })
    }
    poserRacineZoom(vue.racineZoom)
    // L'entrée d'arrivée porte TOUT DE SUITE la vue ouverte (même correctif que `?open=`) : par la
    // voie différée, un double clic dans les 500 ms l'aurait laissée sur la vue globale.
    annulerInscription()
    remplacerEntree(vueCourante())
    // Story `backlog-filtres-especes-1-etat-url` : l'adresse reprend l'état RÉSOLU, tout de suite.
    // Une valeur périmée en disparaît même quand le store n'a pas bougé (aucun rendu ne relancerait
    // l'écriture : lien entièrement périmé ⇒ store vide avant comme après).
    filtresUrlPretsRef.current = true
    ecrireFiltresDansAdresse()
  }, [
    loading, error, catalogue, catalogueObs, arbreTaxo, treeSource, setFilter, restaurerLignee, setActiveNode, poserRacineZoom,
    annulerInscription, remplacerEntree, vueCourante, ecrireFiltresDansAdresse, arbreFilterKeys, typesLieu,
    parametresRaccourcis,
  ])

  /**
   * Story `backlog-filtres-especes-1-etat-url` (AC4) : **l'adresse suit les filtres**, quelle que
   * soit la source du changement (arbre, listes déroulantes, card, fil d'Ariane, corbeille).
   * Immédiate, contrairement à l'inscription de la vue dans `history.state` (H2) : l'adresse ne
   * porte que les filtres, et un double clic qui les pose deux fois écrit deux fois la même chose.
   */
  useEffect(() => {
    ecrireFiltresDansAdresse()
  }, [filters, ecrireFiltresDansAdresse])
  /**
   * Précédent / Suivant : le navigateur rend l'adresse de l'entrée restaurée, mais H4 ne restaure
   * que la lignée, le nœud actif et la racine (les filtres hors lignée ne bougent pas). L'adresse
   * est donc réécrite depuis le store APRÈS cette restauration (micro-tâche : l'ordre des écouteurs
   * `popstate` n'a pas à compter), même quand aucun filtre n'a changé : sinon elle montrerait un
   * groupe que l'écran n'applique pas.
   */
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onPop = () => queueMicrotask(ecrireFiltresDansAdresse)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [ecrireFiltresDansAdresse])
  /**
   * Story `backlog-filtres-especes-1-etat-url` (AC5) : la provenance des liens vers une fiche (cards,
   * périmètre, panneau « À propos », cadre), l'adresse COMPLÈTE de l'accueil. Dérivée du store et de
   * `repr`, jamais de `window.location` (ni `preview` ni paramètre inconnu, voir `hrefAccueilEspeces`).
   */
  const hrefAccueil = useMemo(
    () => hrefAccueilEspeces(etatDepuisFiltres(filters), { courante: repr, defaut: reprConfig.default }),
    [filters, repr, reprConfig.default]
  )

  /**
   * Le lien de la vue COURANTE, calculé AU CLIC (AC24) : filtres lus dans le store à l'instant,
   * racine EFFECTIVE recalculée depuis la ref (la vue que voit l'émetteur, pas la racine stockée).
   * ⛔ Depuis `window.location.origin`, jamais `.href` ni `.search` (D7) : ni `preview`, ni `open`,
   * ni un paramètre inconnu ne peuvent fuir dans le lien.
   */
  const lireLienVue = useCallback(() => {
    const { filters: f } = useAppStore.getState()
    return ecrireLienVueEspeces({
      origin: window.location.origin,
      filtres: f,
      racineVue: racineEffective(arbreTaxo, racineZoomRef.current, ciblesDepuisFiltre(f)),
      repr,
      reprDefaut: reprConfig.default,
    })
  }, [arbreTaxo, repr, reprConfig.default])

  /**
   * H2 : l'entrée COURANTE suit l'écran, quelle que soit la source du changement (simple clic,
   * listes déroulantes, card d'espèce, « Tout effacer » du panneau, normalisation §6.4).
   *
   * ⛔ **Différée de `DELAI_INSCRIPTION_MS`, et c'est structurel** : le premier `click` d'un double
   * clic pose le filtre ; inscrit aussitôt, Précédent ramènerait à « filtré, non zoomé ». Le double
   * clic qui suit ANNULE l'écriture (`handleZoomNode`). Filtre, dessin et KPI restent instantanés.
   * ⚠️ Au MONTAGE seulement, l'inscription est immédiate : aucun clic n'est en cours, et un geste
   * dans les 500 ms laisserait sinon l'entrée d'arrivée sans vue (Précédent n'y restaurerait rien).
   * ⚠️ Déclaré après la compatibilité `?open=` : l'entrée d'arrivée porte la vue qu'elle a ouverte.
   * ⛔ H6 : au montage on ÉCRIT l'entrée, on ne RESTAURE jamais depuis elle (isolation d'axe).
   */
  const lignee = useMemo(() => ligneeDepuisFiltres(filters), [filters])
  const arriveeInscriteRef = useRef(false)
  /** Chemin de la page au montage : garde de l'écriture différée (voir ci-dessous). */
  const cheminMontageRef = useRef<string | null>(null)
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!arriveeInscriteRef.current) {
      arriveeInscriteRef.current = true
      cheminMontageRef.current = window.location.pathname
      remplacerEntree(vueCourante())
      return
    }
    annulerInscription()
    inscriptionRef.current = setTimeout(() => {
      inscriptionRef.current = null
      // ⚠️ Revue de code (2026-09-29) : sur une navigation douce, Next pousse l'entrée de la page
      // suivante en phase de mutation, AVANT le nettoyage passif qui annule ce minuteur. Sans
      // cette garde, la vue de l'arbre pouvait s'écrire dans l'entrée d'une autre page.
      if (window.location.pathname !== cheminMontageRef.current) return
      remplacerEntree(vueCourante())
    }, DELAI_INSCRIPTION_MS)
  }, [lignee, activeNode, racineZoom, annulerInscription, remplacerEntree, vueCourante])
  // Au démontage, aucune écriture ne doit partir dans l'entrée de la page suivante.
  useEffect(() => annulerInscription, [annulerInscription])

  /**
   * H4 : Précédent / Suivant. L'entrée porte une vue valide ⇒ on la restaure (lignée, nœud actif,
   * racine de zoom) SANS rien empiler. Absente ou invalide (entrée d'avant l'arrivée sur la page,
   * version inconnue, clé effacée par une navigation du routeur) ⇒ AUCUNE action : ne jamais
   * deviner un état. Les filtres hors lignée (groupe, statuts, années) ne sont pas touchés.
   * ⚠️ Une écriture différée en attente est ANNULÉE : elle porterait un état périmé dans l'entrée
   * qu'on vient de restaurer.
   */
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onPop = () => {
      annulerInscription()
      dernierClicRef.current = null
      const vue = lireVueHistorique(window.history.state)
      if (!vue) return
      const avant = vueCourante()
      restaurerLignee(vue.lignee)
      setActiveNode(vue.activeNode)
      poserRacineZoom(vue.racineZoom)
      // Revue de code (2026-09-29) : revenir à une vue VIDE depuis une vue qui ne l'était pas est
      // l'équivalent de la corbeille, et la table doit se replier comme elle (`resetVueNonce`),
      // sinon l'écran reste « à mi-chemin » : filtres vides, table encore dépliée jusqu'à l'ordre.
      if (estVueVide(vue) && !estVueVide(avant)) setResetVueNonce((n) => n + 1)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [annulerInscription, vueCourante, restaurerLignee, setActiveNode, poserRacineZoom])

  // KPI header zones 2/3 — dynamiques selon le périmètre taxo courant (chips zone 6).
  // Même sous-ensemble de `filters` que la liste zone 5 (`facet`), donc le compteur
  // « Espèces » du KPI = le périmètre filtré (ex. Classe Aves → toutes les espèces
  // d'oiseaux en base). `nbObs` = somme des observations DB du périmètre.
  // Story `backlog-filtres-especes-5` (AC10) : la Liste rouge et le réglementaire y entrent par la
  // même projection que la liste (`filtresCatalogueDepuisStore`), donc les KPI les suivent.
  const taxoFilters = useMemo(() => filtresCatalogueDepuisStore(filters), [filters])
  // Story B3 (AC08) — `facetPartage` : ce facettage est byte-identique à celui des deux
  // `Zone5Especes`, et il était refait une fois par consommateur. Il est désormais calculé
  // une fois par `(catalogue, filtres)` et servi trois fois.
  const kpi = useMemo(() => deriveCatalogueKpi(facetPartage(catalogueObs, taxoFilters)), [catalogueObs, taxoFilters])
  // Story `backlog-filtres-especes-7` (AC6) : sous filtre d'observation, l'en-tête dit la PART, « 1 204
  // espèces sur 9 553 », le total étant celui du périmètre taxonomique courant, toutes périodes.
  const kpiTotal = useMemo(
    () => (observation.comptesFiltres ? deriveCatalogueKpi(facetPartage(catalogue, taxoFilters)) : null),
    [observation.comptesFiltres, catalogue, taxoFilters]
  )

  /**
   * Story `backlog-filtres-especes-7` (AC5) : les KPI d'un nœud de l'arbre (bloc de périmètre de la
   * liste) sont calculés au clic. Quand la surcouche change sous un nœud déjà posé, ils sont
   * recalculés sur le catalogue sous observation : sinon le bloc garderait les comptes d'une autre
   * période. Lu dans le store à l'instant ; rien n'est écrit si les comptes n'ont pas bougé.
   */
  useEffect(() => {
    if (loading || error) return
    const actif = useAppStore.getState().activeNode
    if (!actif || actif.rang === 'espece') return
    const { nbObs, nbEspeces } = deriveTaxonKpi(catalogueObs, actif.rang, actif.nom)
    if (nbObs !== actif.nbObs || nbEspeces !== actif.nbEspeces) setActiveNode({ ...actif, nbObs, nbEspeces })
  }, [catalogueObs, loading, error, setActiveNode])

  // Story 10-3 (D-source) — clé focus dérivée du filtre taxo actif (source UNIQUE,
  // bidirectionnelle) : clic arbre → pose le chip → re-dérive ici → focus-map ;
  // dropdown/chip panneau → même chemin. Un seul état (le filtre), aucun parallèle.
  const focusKey = useMemo(() => deriveFocusKey(taxoFilters), [taxoFilters])
  // Pendant le chargement / en erreur, on garde le placeholder « — » (pas de faux 0).
  // Story `backlog-filtres-especes-7` (AC5, AC8) : sous un filtre d'observation, « — » aussi tant
  // qu'aucun compte filtré n'est là (premier calcul, échec) : jamais le total du catalogue sous un
  // filtre « mai 2020 ». Pendant un calcul suivant, l'état précédent reste, atténué (AC7).
  const kpiReady = !loading && !error && (!observation.filtreObservation || observation.comptesFiltres)
  const kpiAttenue = observation.enCalcul ? ' opacity-50' : ''
  const kpiSur = kpiReady && kpiTotal ? `sur ${formatNumberFull(kpiTotal.nbEspeces)}` : null
  // Story A5a — tout libellé de compteur d'espèces passe par `libelleEspeces` (garde
  // `provenanceCablage.test.ts`). Sans provenance, libellé inchangé et aucun qualificatif (AC1).
  const libEspeces = libelleEspeces('Espèces', useProvenance())
  const kpiText = (n: number) => (kpiReady ? formatNumberFull(n) : '—')
  /**
   * Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : le compte d'espèces affiché, mémorisé
   * sous l'adresse que portent les liens vers une fiche, pour que le retour dise « Retour aux 23
   * espèces ». Seulement sous filtre (le tri n'en est pas un) et sur un compte FINAL : ni « — », ni
   * l'état atténué d'un calcul en cours (INV-010 : jamais un compte que l'écran ne présente pas comme
   * filtré). Sinon l'entrée est retirée.
   */
  // Adresse repliée sur `/especes` (filtres trop longs) : le retour mènerait à un accueil non filtré.
  const nbEspecesRetour = kpiReady && !observation.enCalcul && hrefAccueil !== '/especes' && accueilFiltre(etatDepuisFiltres(filters)) ? kpi.nbEspeces : null
  useEffect(() => {
    if (typeof window === 'undefined') return
    let stockage: Storage | null = null
    try {
      stockage = window.sessionStorage
    } catch {
      return
    }
    ecrireCompteAccueil(stockage, hrefAccueil, nbEspecesRetour)
  }, [hrefAccueil, nbEspecesRetour])

  // Story prep-postepic10-4 — drawer hamburger mobile (zones 5/6). Le contenu (Zone5 + filtres)
  // est monté CONDITIONNELLEMENT (D5) → 0 instance `useCatalogueEspeces` ajoutée au repos. État
  // métier préservé hors drawer (`activeNode` store + chips `filtersSlice`) : le drawer est une vue.
  // Story backlog-smartphone-2 (D4) : le titre « Espèces » du tiroir vit dans son en-tête de
  // feuille, plus dans la carte `Zone5Especes` ; il reste la cible de la reprise de focus
  // quand le visiteur désélectionne le périmètre supra (`refTitreExterne`).
  const tiroirTitreRef = useRef<HTMLHeadingElement>(null)
  // Badge compteur (D3b/AC3) : nb de facettes taxo actives ; 0 ⇒ pas de badge. Story
  // `backlog-filtres-especes-9` : années, mois et lieux posés comptent chacun pour un.
  const activeTaxoCount = useMemo(
    () => countActiveTaxoFilters(taxoFilters) + compterFiltresObservation(filters.selectedObservationEspeces),
    [taxoFilters, filters.selectedObservationEspeces]
  )
  // Story backlog-bandeau-7 (D7-1, D7-7) : le drawer est le dialogue du menu de la page
  // (`DialogueMenu`), qui porte tout le contrat de modale : portail, `FocusLock`, retours des
  // écrans en pile (menu, puis « Filtres », puis un écran de choix), `CloseWatcher` et repli
  // Escape, fermeture au passage en large (qu'il n'avait pas). ⛔ Toujours aucun `useGabarit` ici
  // (G10) : c'est le dialogue qui le lit. L'accordéon liste/filtres de backlog-mobile-2 a disparu :
  // la liste a le premier niveau, les filtres leur écran (`ResumeFiltresEspeces`).
  const { ouvert: menuOuvert, ouvrir: ouvrirMenu, fermer: fermerMenu } = useEtatMenu(activeTaxoCount)

  // Story backlog-smartphone-4 (D7) : le pied des écrans de choix dit le chiffre de la cellule
  // « Espèces » de l'en-tête (`kpiText(kpi.nbEspeces)`), ou rien tant qu'elle dit « — ».
  // ⛔ Jamais `0` par défaut (revue de 28-3.3, « Fermer · 0 observation »).
  const compteEspecesPied = kpiReady ? `${formatNumberFull(kpi.nbEspeces)} ${kpi.nbEspeces > 1 ? 'espèces' : 'espèce'}` : null

  // Story 28-4.3a (D8/D9) — feuille « À propos », gabarits ÉTROITS uniquement (petit ET
  // moyen). Feuille basse à l'origine, plein écran et opaque depuis backlog-mobile-7 (M6).
  //
  // ⚠️ **Ce n'est PAS une composition dépendante du viewport au sens de D6 de l'Epic**, et
  // la raison doit rester écrite ici, sans quoi la prochaine relecture rouvrira le débat.
  // D6 interdit qu'un écran montre AUTRE CHOSE qu'un autre, parce que `visibleStats` et
  // `statsOrder` voyagent dans l'URL de partage : ce qui est replié disparaît alors du
  // produit pour celui qui reçoit le lien. Ici, rien n'entre ni ne sort : le CONTENU est
  // identique sur tous les écrans, seule sa PRÉSENTATION change — dans le flux en large,
  // derrière un bouton en étroit —, `showApropos` reste le SEUL gate de présence (identique
  // partout, résolu serveur), et aucun état de composition n'est encodé nulle part. Le
  // corollaire de D6 (« replier des sections seulement sur mobile est une composition
  // viewport-dépendante déguisée ») vise le repli d'un contenu qui DISPARAÎT ; celui-ci est
  // joignable en un tap aux deux endroits.
  //
  // ⚠️ Ce que ce déplacement rend au héros : **205 px mesurés à 390 × 844** (item `28-1.2-B`
  // du travail différé, clos par cette story). C'est la plus grosse des cinq reprises du
  // budget, et aucune des cinq n'était optionnelle.
  const [isAproposOpen, setIsAproposOpen] = useState(false)

  // Story `backlog-smartphone-9` (D9-1, F2) : le menu Représentation du site ÉTROIT s'ouvre DANS
  // la boîte de la vue. Le bouton vit dans l'en-tête, la vue dans la carte plus bas : deux
  // sous-arbres, d'où l'état ici, au parent commun. ⛔ Pas de Zustand (état d'un composant), et
  // ⛔ pas de `useGabarit` (garde G10) : le site étroit est étroit par construction (`lg:hidden`),
  // il reçoit `presentation="calque"` ; le site large garde son panneau flottant.
  const [ouvertureRepr, setOuvertureRepr] = useState<OuvertureRepresentation | null>(null)
  const fermerCalqueRepr = useCallback(() => setOuvertureRepr(null), [])
  // backlog-smartphone-15 : le watcher ferme À propos ; l'écouteur Escape n'est que le repli.
  useFermetureFeuille(isAproposOpen, () => setIsAproposOpen(false))
  useEffect(() => {
    if (!isAproposOpen || closeWatcherDisponible()) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsAproposOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [isAproposOpen])

  return (
    <main className="h-svh flex flex-col overflow-hidden pt-[env(safe-area-inset-top)]">
      {/* Pop'up d'accueil éditoriale — surface espèce (composant partagé, T3/AC5) */}
      <WelcomePopup popup={especePopup} storagePrefix={ESPECE_POPUP_STORAGE_PREFIX} />
      {/* Layout bureau — gabarit `large` (≥ 1024px, miroir HomePageClient) */}
      <div className="hidden lg:flex flex-1 min-h-0 p-2 pb-3 gap-3 overflow-hidden">
        {/* Colonne gauche : header (zones 1/2/3) + zone 4 (arbre, 10-7).
            `min-w-0` : sans lui, un flex item `flex-1` ne peut pas rétrécir sous la largeur
            min-content de son contenu — l'arbre élargi (familles dépliées) poussait alors la
            sidebar `w-80` hors de l'écran. `min-w-0` laisse la colonne se borner à l'espace
            disponible ; l'arbre (viewport `overflow-hidden`) est simplement rogné.
            Pas de marge basse ici : le conteneur externe (`pb-3`) en est le seul propriétaire,
            et l'arbre finit au niveau d'« À propos » (spec alignement-bas-de-page-deux-mondes). */}
        <div data-testid="accueil-colonne-principale" className="flex-1 min-w-0 flex flex-col min-h-0 fade-in-up gap-2" style={{ animationDelay: '0.1s' }}>
          {/* Header moderne */}
          <div className="shrink-0">
            <div className="flex items-stretch gap-3 fade-in-up">
              {/* Zone 1 — Titre principal + lien de bascule de monde (AxeBanner, D10) */}
              <AxeBanner
                variant="desktop"
                title={seoConfigEspece.title}
                subtitle={seoConfigEspece.subtitle}
                otherTitle={otherTitle}
                logoConfig={logoConfig}
                showAxeToggle={showAxeToggle}
              />

              {/* Zone 2 — KPI Observations (périmètre taxo courant) */}
              <div className="modern-card shadow-xl">
                <div className="p-2 h-full flex flex-col items-center justify-center min-w-[100px]">
                  <div
                    className={`text-lg font-bold mb-0.5 ${kpiReady ? 'text-gradient' : 'text-gray-400'}${kpiAttenue}`}
                    aria-live="polite"
                  >
                    {kpiText(kpi.nbObs)}
                  </div>
                  <div className="data-label-unified text-sm">Observations</div>
                </div>
              </div>

              {/* Zone 3 — KPI Espèces (périmètre taxo courant) */}
              <div className="modern-card shadow-xl">
                <div className="p-2 h-full flex flex-col items-center justify-center min-w-[100px] max-w-[160px]">
                  <div
                    className={`text-lg font-bold mb-0.5 ${kpiReady ? 'text-gradient' : 'text-gray-400'}${kpiAttenue}`}
                    aria-live="polite"
                  >
                    {kpiText(kpi.nbEspeces)}
                  </div>
                  <div className="data-label-unified text-sm">{libEspeces.libelle}</div>
                  {/* Story `backlog-filtres-especes-7` (AC6) : la part, sous filtre d'observation. */}
                  {kpiSur && <div data-kpi-sur className="text-xs text-gray-600 text-center leading-tight">{kpiSur}</div>}
                  {/* Qualificatif DÉCLARÉ (story A5a, AC6), jamais déduit du périmètre de règnes. */}
                  {libEspeces.qualificatif && (
                    <div className="text-xs text-gray-600 text-center leading-tight">
                      {libEspeces.qualificatif}
                    </div>
                  )}
                </div>
              </div>
            </div>
            {/* Provenance des chiffres (story A5a, S5 bureau) — `null` sans provenance déclarée. */}
            <ProvenanceLigne className="mt-1 px-1" />
          </div>

          {/* Zone 4 — card arbre (10-7) avec header interne resserré (Story
              prep-postepic10-13, V5a/V5b) : le fil d'Ariane (10-10) est FUSIONNÉ dans
              le header de la card (plus de card Zone 1b séparée) + le trigger « Filtres »
              (entonnoir + pastille, remplace « + Nouveau filtre »). L'arbre remplit le
              reste (`flex-1 min-h-0`).
              `relative` sur le wrapper : l'overlay-dialog des filtres (`FiltresOverlay`
              → `FiltresDialog absolute inset-0`) se positionne contre lui, couvrant la
              card. Pas d'`overflow-hidden` : l'infobulle Nivo déborde le haut de la card
              pour les nœuds hauts (le SVG est déjà en retrait par le padding interne de
              Zone4Arbre). */}
          <div className="flex-1 relative min-h-0">
            <div className="h-full modern-card shadow-xl flex flex-col">
              {/* Header interne : fil d'Ariane + trigger Filtres (overlay auto-géré) */}
              <div className="shrink-0 px-3 py-2 flex items-center gap-3 border-b border-field-border/30">
                <BreadcrumbTaxonomique segments={breadcrumbSegments} onSelect={handleBreadcrumbSelect} />
                <div className="ml-auto shrink-0 flex items-center gap-3">
                  {/* Story 23-3 — menu de représentation, frère de « Filtres » (dégradation par
                      contenu : rendu SEULEMENT si ≥2 reprs activées). */}
                  <RepresentationSwitch available={reprConfig.available} value={repr} onChange={handleReprChange} />
                  <FiltresOverlay count={activeTaxoCount} onClearAll={handleClearAll} arbreFilterKeys={arbreFilterKeys} typesLieu={typesLieu} onRangChoisi={handleRangChoisi} parametresRaccourcis={parametresRaccourcis} />
                  {/* Story `backlog-especes-partage-vue-filtree`, site 1/2 (bureau), à droite de
                      « Filtres ». Le jumeau étroit est dans la barre de sélection plus bas :
                      n'en câbler qu'un laisserait un gabarit sans partage. */}
                  <PartagerVueBouton lireLien={lireLienVue} variant="large" />
                </div>
              </div>
              {/* Story `backlog-visites-13-retours-2026-10-29` : la visite V2 y montre la couronne
                  grisée, puis le tableau (ancre `especes.vue`, site 1/2). */}
              <div className="flex-1 min-h-0 relative" data-tour="especes.vue">
                {/* Story `backlog-filtres-especes-10` (AC3), site 1/2 (bureau) : arbre réduit, mode retirer. */}
                <PastilleArbreReduit libelle={pastilleArbre} />
                {/* Story 23-3 — RepresentationHost : repr active par lookup d'id (`repr`) + TABLE
                    backbone a11y inconditionnel (.sr-only). Le dendrogramme legacy `tree` est câblé
                    via le slot `children` (`TreeRepresentation`, ses besoins hors contrat
                    loading/error/focusKey/onNodeSelect). Adaptateur store ↔ contrat injecté ici. */}
                {/* Story 26-11 (D4) — le provider enveloppe le host SANS le modifier : la Couronne
                    consomme le Context, les 6 autres reprs l'ignorent. Site 1/2 (desktop) — le
                    jumeau mobile est plus bas ; n'en câbler qu'un ferait marcher le réglage tenant
                    sur un viewport et pas sur l'autre (même piège que le gate « À propos »). */}
                {/* Story 26-12 — « cadre 2 » : la fiche taxon inline, rendue par le host
                    UNIQUEMENT en mode Tableau. ⚠️ Site DESKTOP seulement — le jumeau mobile
                    plus bas ne reçoit PAS cette prop (le cadre est mesuré à ~1250 px, la card
                    arbre mobile en fait ~330 : un split y donnerait deux colonnes de 160 px).
                    ⚠️ Créer cet élément JSX n'exécute AUCUN hook ; seul son rendu le fait —
                    c'est ce qui garantit zéro fetch en Rayonnement/Galaxie/Mosaïque (D2). */}
                <ZoomBoundsProvider maxZooms={maxZooms} minZoom={minZoom}>
                <RadialDepthProvider depth={radialDepth}>
                <TreeViewSignalsProvider signals={treeViewSignals}>
                  <RepresentationHost
                    repr={repr}
                    source={sourceArbre}
                    activeSelection={activeSelection}
                    onFilterNode={handleFilterNodeGeste}
                    onNavigateSpecies={handleNavigateSpecies}
                    detailPanel={
                      <CadreTaxonInline
                        node={activeNode}
                        catalogue={catalogue}
                        fromHref={hrefAccueil}
                        onPinTaxon={handlePinTaxon}
                        statutsConfig={statutsConfig}
                        regionRef={regionRef}
                        definitionPatrimoniale={parametresRaccourcis.patrimoniale}
                      />
                    }
                  >
                    <TreeRepresentation
                      source={sourceArbre}
                      activeSelection={activeSelection}
                      onFilterNode={handleFilterNodeGeste}
                      onNavigateSpecies={handleNavigateSpecies}
                      loading={loading}
                      error={error}
                      onNodeSelect={handleNodeSelect}
                      focusKey={focusKey}
                    />
                  </RepresentationHost>
                </TreeViewSignalsProvider>
                </RadialDepthProvider>
                </ZoomBoundsProvider>
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar droite : gabarit miroir « Sidebar » home territoire (Story
            prep-postepic10-13, V5) — liste (zone 5, `flex-1`) + panneau « À propos »
            (10-12) au slot bas « Couches » (`shrink-0`). La card « Filtres » a quitté
            la sidebar : son rôle (chips + dropdowns) vit dans l'overlay-dialog ouvert
            par le trigger entonnoir (header de la card arbre). */}
        <div
          data-testid="accueil-sidebar"
          className="slide-in-right w-72 xl:w-80 shrink-0 h-full flex flex-col gap-3" /* gabarit-exempt: largeur-sidebar-28-4-3b */
          style={{ animationDelay: '0.2s' }}
        >
          {/* Zone 5 — cards espèces + recherche + liste virtualisée (Story 10-6/10-8) */}
          <div className="flex-1 min-h-0">
            <Zone5Especes statutsCarte={statutsCarte} fromHref={hrefAccueil} arbreFilterKeys={arbreFilterKeys} />
          </div>
          {/* Story prep-postepic10-12/10-13 — panneau « À propos » au slot « Couches »
              (V5d), `shrink-0` + hauteur intrinsèque bornée (D3, `max-h` ≤ panneau
              Couches territoire). Compagnon d'exploration : survol=preview / clic=pin.
              La signature « Une production Mémoire du Vivant » est en pied (V5e,
              `showSignature` → slot `footer` du wrapper repliable depuis 25-3, donc
              lisible card repliée). Wrappé dans DashboardErrorBoundary (AC5).
              Story 25-3 (D4) — `max-h-72` est déjà un PLAFOND : la card rétrécit d'elle
              même au repli et `Zone5Especes` (`flex-1`) récupère la hauteur libérée. */}
          {/* Story backlog-apropos-especes-optionnel (ADR-02) — ce gate porte sur CETTE
              INSTANCE du panneau dans la colonne de droite, JAMAIS sur `PanneauDescription`
              lui-même : la story 26-12 réutilisera le composant via une prop `variant` pour
              le « cadre 2 » (fiche taxon inline), où « À propos » et « Apparu en… » sont 2
              des 6 blocs d'une liste FERMÉE. Un flag lu DANS le composant amputerait cette
              liste en silence. ⚠️ Site 1/2 (desktop) — le jumeau mobile est plus bas ; n'en
              gater qu'un ferait marcher le réglage sur un viewport et pas sur l'autre.
              La condition englobe le wrapper EXTERNE, pas le `modern-card` : une card vide
              rend une carte fantôme, et le parent porte `gap-3` (12 px orphelins). */}
          {/* ⭐ Story 26-12 (D7) — `&& !isTableRepr(repr)` : en mode Tableau, le cadre 2 rend
              déjà « À propos » (bloc 5 de sa liste fermée). Sans ce retrait, DEUX
              `<section aria-label="À propos du taxon">` seraient VISIBLES simultanément à
              40 cm d'écart, affichant le même texte — et le locator strict `:visible` de
              `e2e/fiches-especes/panneau-description.spec.ts` casserait.
              Ce n'est pas un 7ᵉ bloc : c'est le retrait d'un doublon créé par cette story, et
              la charge revient à celui qui l'introduit. La colonne de droite n'est pas
              « poussée » (exigence porteur) : sa largeur `w-80` ne bouge pas, `Zone5Especes`
              (`flex-1`) récupère simplement la hauteur libérée — comportement déjà acquis en
              25-3 (D4) au repli de la card.
              ⛔ Le site MOBILE (plus bas) n'est PAS touché : il n'a pas de cadre 2, son panneau
              reste son seul accès à la description.
              ⚠️ `isTableRepr()` et non `repr === 'table'` : la divergence entre ce plancher et
              celui du host serait MUETTE (cadre 2 monté avec le doublon toujours là, ou
              l'inverse) — d'où la source unique du prédicat (D3).
              ⚠️⚠️ **Et `cadreRendContenu(activeNode)` en plus du mode Tableau** (correctif de
              revue) : le retrait D7 retire un DOUBLON, or le doublon n'existe que quand le
              cadre 2 rend effectivement le panneau. Il ne le rend PAS pour `activeNode === null`
              (il affiche l'invite). Gaté sur le seul `!isTableRepr(repr)`, le cadre au repos
              supprimait quand même la sidebar ET n'affichait rien à la place : plus aucun accès
              à la description, avec une invite demandant de sélectionner ce qui venait d'être
              sélectionné.
              ⚠️ Story `backlog-cadre-2` (D2) — le prédicat s'appelait `cadreRendPanneauApropos`
              et excluait les **espèces** ; depuis le mode espèce, le cadre 2 rend le panneau
              pour une espèce AUSSI, donc le doublon existe aussi dans ce cas et le retrait doit
              suivre (AC-B7). Le renommage a bougé les DEUX call-sites dans le même commit : un
              alias sur l'ancien nom aurait créé un troisième plancher, exactement ce que la
              source unique existe pour empêcher. */}
          {showApropos && !(isTableRepr(repr) && cadreRendContenu(activeNode)) && (
            <div className="shrink-0" data-testid="panneau-apropos-slot">
              <div className="modern-card shadow-xl flex flex-col max-h-72 overflow-hidden">
                <DashboardErrorBoundary statKey="panneauDescription">
                  <PanneauDescription node={activeNode} catalogue={catalogue} fromHref={hrefAccueil} onPinTaxon={handlePinTaxon} showSignature />
                </DashboardErrorBoundary>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Layout étroit — gabarits `petit` et `moyen` (< 1024px, miroir HomePageClient) */}
      <div className="flex lg:hidden flex-col h-full">
        {/* Cadre 1 — l'en-tête étroit, UNE `.modern-card` (story backlog-mobile-1, D1/D2/D9).
            Story 28-4.3a (D1/D5/D7) — `p-2`, SANS variante : cette branche couvre PETIT **ET**
            MOYEN (deux branches dans ce shell, pas trois), et l'AC de ratio est exigé à 768 px,
            où plus aucun `max-sm:` ne s'applique.
            Depuis backlog-mobile-1 (décision M1 du porteur) : titre, bascule, KPI, déclencheur
            du tiroir ET barre de sélection vivent dans `AxeBanner variant="mobile"`, sur trois
            lignes à hauteur FIXE. Les ex-cadres « rangée KPI » (28-4.3a) et « barre de
            sélection `h-10` » (28-4.3a, D10) n'existent plus séparément ; leurs raisons
            demeurent, portées par les lignes de l'en-tête (voir `AxeBanner.tsx`).
            ⚠️ `annonceValeurs` est posé ICI et pas côté territoire (28-4.3a, D5) : ces chiffres
            changent à chaque tap dans l'arbre, l'annonce est le seul retour du geste pour un
            lecteur d'écran. En petit, les cellules sont `sr-only` (D4), l'annonce demeure.
            ⛔ Le `p-3` et le `min-w-[60px]` du BOUTON ne sont pas touchés (28-4.3a, D6) ; le
            badge de filtres est conservé tel quel.
            La ligne `provenance` (story A5a, S5 mobile) a quitté l'en-tête (D10) : elle est
            rendue dans le tiroir, sous le sous-titre, texte intégral. */}
        <div className="shrink-0 p-2">
          <AxeBanner
            variant="mobile"
            title={seoConfigEspece.title}
            subtitle={seoConfigEspece.subtitle}
            otherTitle={otherTitle}
            logoConfig={logoConfig}
            showAxeToggle={showAxeToggle}
            annonceValeurs
            cellulesKpi={[
              {
                valeur: kpiText(kpi.nbObs),
                libelle: 'Observations',
                valeurClassName: `${kpiReady ? 'text-gradient' : 'text-gray-400'}${kpiAttenue}`,
              },
              {
                valeur: kpiText(kpi.nbEspeces),
                // Story `backlog-filtres-especes-7` (AC6) : la part, sous filtre d'observation.
                libelle: kpiSur ? `${libEspeces.libelle} ${kpiSur}` : libEspeces.libelle,
                valeurClassName: `${kpiReady ? 'text-gradient' : 'text-gray-400'}${kpiAttenue}`,
              },
            ]}
            declencheur={
              <BoutonMenu
                nbFiltres={activeTaxoCount}
                ouvert={menuOuvert}
                onOuvrir={ouvrirMenu}
                idDialogue="especes-mobile-drawer"
                apparence="entete"
                dataTour="especes.tiroir"
                className="relative p-3 min-w-[60px] h-full flex flex-row items-center justify-center gap-1.5"
              />
            }
            ligneContexte={
              /* Ligne 3 — fil d'Ariane (replié en « ‹ parent » en petit, D8, exception D6-bis),
                 bouton « i », représentation, partage (D9 : dans l'en-tête, pas en flottant
                 sur le héros, où ils entreraient en collision avec le « Tri » de la
                 représentation Tableau et le cluster de zoom). La LIGNE porte sa hauteur
                 (`h-10`, `AxeBanner`), jamais ses occupants : `RepresentationSwitch` rend `null`
                 quand le tenant n'expose qu'une représentation, et le « i » n'existe pas quand
                 `showApropos` est `false`.
                 ⛔ PAS d'`overflow-hidden` sur cette ligne ni sur la card, et c'est une
                 RÉGRESSION RÉPARÉE (mesurée le 2026-09-07) : un clip y rognait à 40 px le
                 panneau de 378,6 px que `RepresentationSwitch` ouvrait alors ici, et rien ne
                 rougissait. Depuis `backlog-smartphone-9`, ce menu s'ouvre dans la carte de la
                 vue (calque) ; la pastille du nudge, elle, déborde encore sous le bouton.
                 Le confinement HORIZONTAL du fil, lui, est porté par le fil. */
              <>
                <BreadcrumbTaxonomique segments={breadcrumbSegments} onSelect={handleBreadcrumbSelect} variant="etroit" />
                <div className="ml-auto shrink-0 flex items-center gap-1">
                  {/* Bouton « i » — story 28-4.3a (D8). ⛔ PRÉSENT DÈS L'OUVERTURE, jamais
                      conditionné à une sélection. Son seul gate est `showApropos`, le MÊME que
                      celui du slot desktop (ADR-02 : le gate porte sur le site de rendu). */}
                  {showApropos && (
                    <button
                      type="button"
                      onClick={() => setIsAproposOpen(true)}
                      aria-expanded={isAproposOpen}
                      aria-controls="especes-apropos-sheet"
                      aria-label="À propos du taxon"
                      className="shrink-0 w-9 h-9 flex items-center justify-center rounded-full hover:bg-black/5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light)"
                    >
                      <Info size={18} color="var(--color-accent-ink-site)" aria-hidden="true" />
                    </button>
                  )}
                  {/* Story 23-3 — menu de représentation mobile (même dégradation par contenu).
                      Libellé `sr-only` en petit (story backlog-mobile-1, D9), nom accessible
                      inchangé : même précédent que `PartagerVueBouton variant="etroit"`.
                      Story backlog-smartphone-9 (D9-1) : il ne rend plus de panneau, il ouvre
                      `RepresentationCalque` dans la carte de la vue, plus bas. */}
                  <RepresentationSwitch
                    available={reprConfig.available}
                    value={repr}
                    onChange={handleReprChange}
                    presentation="calque"
                    open={ouvertureRepr !== null}
                    onOpenChange={setOuvertureRepr}
                    idCalque={ID_CALQUE_REPRESENTATION}
                  />
                  {/* Story `backlog-especes-partage-vue-filtree`, site 2/2 (gabarits étroits),
                      icône seule. Zone tactile en pseudo-élément : la ligne a une hauteur FIXE. */}
                  <PartagerVueBouton lireLien={lireLienVue} variant="etroit" />
                </div>
              </>
            }
          />
        </div>

        {/* Zone 4 mobile — arbre (10-7). onNodeSelect → pose le `activeNode` (taxon)
            dans le store (card visible dans le drawer). Le clic N'OUVRE PAS le menu
            (D3b/AC3 — pas d'auto-ouverture). */}
        {/* Story 28-4.3a (D1/D5) — le SEUL nœud `flex-1 min-h-0` de cette branche, et `p-0`
            sur sa card : `.modern-card` porte `1rem` sous 640 et `1.5rem` au-delà
            (`globals.css:268`, `:655`), soit 32 à 48 px de hauteur pris à une card dont le
            contenu unique est une figure qui doit remplir son cadre. Le padding d'une card
            sans texte EST du chrome (D5). ⚠️ Ici il vaut plus qu'ailleurs : sans lui le
            ratio tombe à 0,650 pour un seuil de 0,65 — il tiendrait à un demi-pixel près,
            donc il ne tiendrait pas. */}
        <div className="flex-1 relative min-h-0 px-2 pb-2">
          <div className="h-full modern-card shadow-xl overflow-hidden p-0 relative">
            {/* Story `backlog-filtres-especes-10` (AC3), site 2/2 (gabarits étroits). */}
            <PastilleArbreReduit libelle={pastilleArbre} />
            {/* Story 23-3 — RepresentationHost (mobile) : même backbone TABLE + repr par lookup d'id. */}
            {/* Story 26-11 (D4) — site 2/2 (mobile), jumeau du bloc desktop. */}
            {/* Story backlog-smartphone-9 (AC2) : la vue reste MONTÉE sous le calque du menu
                Représentation : zoom, racine explorée et sélection survivent à une ouverture sans
                choix. `inert` la sort de l'interaction et de la tabulation pendant ce temps.
                ⚠️ `h-full` : l'enveloppe relaie la hauteur de la carte à `RepresentationHost`. */}
            <div className="h-full" inert={ouvertureRepr !== null} data-vue-representation="" data-tour="especes.vue">
            <ZoomBoundsProvider maxZooms={maxZooms} minZoom={minZoom}>
            <RadialDepthProvider depth={radialDepth}>
            <TreeViewSignalsProvider signals={treeViewSignals}>
              <RepresentationHost
                repr={repr}
                source={sourceArbre}
                activeSelection={activeSelection}
                onFilterNode={handleFilterNodeGeste}
                onNavigateSpecies={handleNavigateSpecies}
              >
                <TreeRepresentation
                  source={sourceArbre}
                  activeSelection={activeSelection}
                  onFilterNode={handleFilterNodeGeste}
                  onNavigateSpecies={handleNavigateSpecies}
                  loading={loading}
                  error={error}
                  onNodeSelect={handleNodeSelect}
                  focusKey={focusKey}
                />
              </RepresentationHost>
            </TreeViewSignalsProvider>
            </RadialDepthProvider>
            </ZoomBoundsProvider>
            </div>
            {/* Story backlog-smartphone-9 (consensus, AC1) : le menu prend EXACTEMENT la boîte de
                la vue, par le calque des stats (`StatOverlay`, `absolute inset-0` contre cette
                carte `relative overflow-hidden`). */}
            {ouvertureRepr && (
              <RepresentationCalque
                id={ID_CALQUE_REPRESENTATION}
                available={reprConfig.available}
                value={repr}
                onChange={handleReprChange}
                ouverture={ouvertureRepr}
                onFermer={fermerCalqueRepr}
              />
            )}
          </div>
        </div>

        {/* Story prep-postepic10-12/10-13 — panneau « À propos ».
            ── Story 28-4.3a (D8/D9) — il a QUITTÉ LE FLUX en gabarits étroits ──────────
            Il y occupait **205 px mesurés à 390 × 844** (item `28-1.2-B`), c'est-à-dire la
            plus grosse des cinq reprises du budget de hauteur : sans elle, aucun des deux
            accueils n'atteint 65 %. Il est désormais une FEUILLE, ouverte par le bouton « i »
            de la barre de sélection (toujours présent, jamais conditionné à une sélection).
            Le slot du FLUX ne subsiste qu'en gabarit large, où la place existe et où la
            question ne se pose pas.
            ── Story backlog-mobile-7 (revirement M6, 2026-09-30) — PLEIN ÉCRAN et OPAQUE ──
            28-4.3a l'avait livrée en feuille BASSE (`max-h-[85dvh]`, ancrée par `justify-end`)
            sur une carte `.modern-card` et un voile `rgba(15, 23, 42, 0.45)`. Capture 5
            à 390 px : l'arbre et l'en-tête transparaissaient, flous, derrière le texte,
            et l'en-tête du site restait visible au-dessus. Règle du
            30/09 : en gabarit étroit, une feuille = plein écran, opaque. On reprend la FORME
            de `FilterSheet` (28-3.3), pas le composant (il pose son propre scroller, ce qui
            doublerait l'ascenseur de `PanneauDescription`).
            ── Story backlog-smartphone-2 (P5-1, P5-2) — EN-TÊTE DE FEUILLE ──────────────────
            Le bouton « Fermer » en dégradé, seul sur sa ligne (D6 de backlog-mobile-7), est
            remplacé par `EnteteFeuille` : titre « À propos » à gauche, X rond de 44 px à droite,
            comme toute feuille plein écran. `PanneauDescription` reçoit `masquerTitre` : il ne
            rend plus son propre titre ni le chevron de repli, qui aurait vidé la feuille.
            ⚠️ Surface `sidebar-overlay-solid` (autonome, tenant-aware), celle de `FilterSheet`
            et de `SectionTOC`. ⛔ Pas `.modern-card` : son fond est un dégradé blanc de 20 %
            à 5 % d'opacité sous `backdrop-filter`, c'est la transparence de la capture. ⛔ Pas
            `.modern-card-solid` : c'est un sélecteur COMPOSÉ (`globals.css`, piège écrit dans
            `SectionTOC.tsx`) qui n'agit qu'avec `.modern-card`, donc qui en ramène le padding,
            le rayon et le `backdrop-filter`. ⛔ Pas de dégradé inline : le tiroir en portait un, aux
            couleurs codées en dur, pas celles du tenant (retiré par backlog-bandeau-7).
            ⛔ Pas de scroll-lock (D7 de 28-3.3) : la page derrière est inatteignable parce que
            la feuille est opaque et plein écran, et le chaînage du défilement est coupé par
            `overscroll-contain` sur le seul scroller, la `<section>` de `PanneauDescription`.
            ⚠️ Le contrat modal est celui du drawer d'avant backlog-bandeau-7 (`FocusLock
            returnFocus` + `role=dialog` + `aria-modal` + `aria-label` + `id` référencé par
            l'`aria-controls` du bouton + Escape + X de l'en-tête + réserves `safe-area` haute,
            portée par l'en-tête, et basse). ⛔ PAS sur celui de `HomePageClient.tsx`, dont le tiroir n'a NI
            `FocusLock`, NI Escape, NI `role="dialog"`, NI `aria-modal` (mesuré par 28-3.3).
            ⚠️ `PanneauDescription` est réutilisé avec `showSignature` et `masquerTitre` : le gate
            `showApropos` porte sur ce site de rendu, jamais sur le composant (ADR-02). Le
            plafond `max-h-52` de 25-3 disparaît AVEC la cause qui le justifiait — il existait
            pour ne pas prendre 208 px à l'arbre ; dans une feuille, la hauteur disponible est
            celle de l'écran, et c'est `overflow-y-auto` qui borne. */}
        {showApropos && isAproposOpen && (
          <FocusLock returnFocus>
            <div
              id="especes-apropos-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="À propos du taxon"
              // Story backlog-mobile-7 (D2, D3) : la surface opaque est posée sur la RACINE,
              // qui couvre le viewport (`inset-0` + `h-[100dvh]`, forme de `FilterSheet`).
              // `dvh` est légitime ici : la feuille ne monte aucun viewport pan/zoom (la raison
              // du `svh` des coquilles, errata (4) de 28-4.4). La réserve HAUTE de zone sûre est
              // portée par l'en-tête de feuille, jamais ici en plus (backlog-smartphone-2, D3).
              className="fixed inset-0 z-50 flex h-[100dvh] flex-col sidebar-overlay-solid"
            >
              <div
                className="flex-1 min-h-0 flex flex-col pb-[calc(0.5rem_+_env(safe-area-inset-bottom))] overflow-hidden"
                data-testid="panneau-apropos-feuille"
              >
                {/* Story backlog-smartphone-2 (D6) : le X de 44 px est la seule sortie visible
                    d'un écran plein (règle des contrôles isolés de 28-1.6) ; son nom dit ce
                    qu'il ferme. */}
                <EnteteFeuille
                  titre="À propos"
                  icone={BookOpen}
                  etiquetteFermer="Fermer À propos du taxon"
                  onFermer={() => setIsAproposOpen(false)}
                />
                {/* ⛔ PAS d'`overflow-y-auto` ici — corrigé en revue adverse le 2026-09-07.
                    `PanneauDescription` est rendu dans son variant par défaut `'sidebar'`,
                    dont la `<section>` porte DÉJÀ `h-full … overflow-y-auto` **et** un
                    `tabIndex={0}` qui n'existe que parce qu'elle est le scroller (WCAG 2.1.1).
                    Un second `overflow-y-auto` ici faisait exactement ce que le composant
                    interdit en toutes lettres (`PanneauDescription.tsx:163-164` : « pas de
                    `h-full` ni d'`overflow-y-auto` … Deux scrollers imbriqués = double
                    ascenseur ») : l'ascenseur externe ne défilait jamais, et l'utilisateur
                    clavier récupérait un arrêt de tabulation sur un conteneur défilant
                    imbriqué dans un autre. `flex-1 min-h-0` borne la hauteur ; le composant
                    fait défiler. ⚠️ Ce n'est PAS un passage à `variant='cadre'` : celui-ci
                    déplacerait le lien « Voir la fiche complète » et ignorerait
                    `showSignature`, c'est-à-dire un changement de rendu — une décision de
                    T5, pas un correctif de revue. */}
                <div className="flex-1 min-h-0 px-2 pb-2">
                  <DashboardErrorBoundary statKey="panneauDescription">
                    <PanneauDescription node={activeNode} catalogue={catalogue} fromHref={hrefAccueil} onPinTaxon={handlePinTaxon} showSignature masquerTitre />
                  </DashboardErrorBoundary>
                </div>
              </div>
            </div>
          </FocusLock>
        )}

        {/* Drawer plein écran (zones 5 + 6). Story backlog-bandeau-7 (D7-1, D7-7, D7-9) : le
            dialogue du menu de la page, monté menu ouvert seulement (D5/AC5 de prep-postepic10-4 :
            au repos, 0 instance `useCatalogueEspeces` ajoutée). Titre « Espèces », compteurs de
            l'en-tête au format court, rien tant qu'ils disent « — ». Ni sous-titre du tenant ni
            ligne `provenance` (story `backlog-mobile-10-retrait-i-tiroirs`, D1 à D3).
            Premier niveau : le résumé des filtres (une ligne, « Modifier les filtres » et son
            compte), puis la liste (`Zone5Especes`, recherche,
            périmètre, liste virtualisée), qui prend le reste de la hauteur et défile seule
            (`defilement="contenu"`). « Modifier les filtres » ouvre l'écran « Filtres », dont le
            corps est le MÊME `FiltresPanel` que l'overlay du gabarit large (convergence V6 de
            prep-postepic10-13) ; ses lignes ouvrent leurs écrans de choix au niveau 3.
            Pied : « Voir N espèces », le chiffre de la cellule « Espèces » de l'en-tête (D7 de
            backlog-smartphone-4), publié aussi pour le pied des écrans de choix. */}
        <DialogueMenu
          ouvert={menuOuvert}
          onFermer={fermerMenu}
          id="especes-mobile-drawer"
          titre="Espèces" /* provenance-libelle-exempt: titre de la feuille, pas un compteur */
          icone={Search}
          compteurs={
            kpiReady ? (
              <CompteursMenu
                compteurs={[
                  { n: kpi.nbEspeces, singulier: 'espèce', pluriel: 'espèces' },
                  { n: kpi.nbObs, singulier: 'observation', pluriel: 'observations' },
                ]}
              />
            ) : undefined
          }
          etiquetteFermer="Fermer le menu"
          refTitre={tiroirTitreRef}
          defilement="contenu"
          pied={(fermer) => (
            <FilterSheetFooter
              variante="menu"
              compte={kpiReady && compteEspecesPied !== null ? { n: kpi.nbEspeces, libelle: compteEspecesPied } : undefined}
              onClose={fermer}
              onClearAll={activeTaxoCount > 0 ? clearFilters : undefined}
            />
          )}
        >
          <div className="flex-1 min-h-0 flex flex-col gap-3 px-3 py-3">
            <ResumeFiltresEspeces nb={activeTaxoCount}>
              <FiltresPanel arbreFilterKeys={arbreFilterKeys} typesLieu={typesLieu} onRangChoisi={handleRangChoisi} parametresRaccourcis={parametresRaccourcis} compteEspeces={compteEspecesPied} />
            </ResumeFiltresEspeces>
            <div className="flex-1 min-h-0">
              <Zone5Especes statutsCarte={statutsCarte} fromHref={hrefAccueil} arbreFilterKeys={arbreFilterKeys} masquerTitre refTitreExterne={tiroirTitreRef} />
            </div>
          </div>
        </DialogueMenu>
      </div>
    </main>
  )
}
