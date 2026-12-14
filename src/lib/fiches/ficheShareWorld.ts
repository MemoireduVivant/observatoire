// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `buildFicheShareWorld` — construit le `ShareWorld` de la surface FICHE (story 14-2b).
 *
 * PUR : zéro React, zéro store, zéro I/O, zéro `Date.now()`/`window` (l'`origin` est INJECTÉ).
 * Le pendant React est `FicheShareProvider` (`@/components/share/FicheShareContext`), qui lit le
 * store fiche et passe le résultat au `ShareProvider` existant.
 *
 * CE QUE CE MODULE PERMET (AC1) : le tronc `ShareExportModal` reste world-agnostic. Un onglet
 * propre à une surface n'est PAS un `if (isFiche)` dans le tronc — c'est un onglet absent de la
 * `tabsPolicy` de CET adaptateur.
 *
 * FOYER UNIQUE DE L'URL (AC4) : ce module RÉUTILISE `serializeFicheShareState`, exactement comme
 * le bouton « Lien » (`generateFicheShareLink`). Il ne réimplémente aucune sérialisation. La parité
 * est prouvée par oracle croisé contre ce bouton (`__tests__/ficheShareWorld.test.ts`), pas par un
 * golden de soi-même.
 *
 * DIVERGENCE ASSUMÉE vs territoire (D-DURC.3, héritée de 17-7) : ce module n'importe JAMAIS
 * `@/utils/urlUtils` (axes `taxo`/`lr`/`regl` inexistants côté territoire).
 */
import { serializeFicheShareState } from './ficheShareState'
import { ficheListeRougeCategories } from './ficheChartAdapters'
import { isExcludableFilterKey } from '@/utils/filterHelpers'
import { FILTER_LABELS, gateTabs, gateOptions, nomsAffichesTaxo } from '@/utils/shareExportHelpers'
import type { TaxonANommer } from '@/lib/nomsFr/nomAffichableTaxon'
import type { FicheRepartitionIdentity } from './ficheRepartitionCsv'
import { libellesValeursFiltre } from '@/lib/filterConfig'
// Story 14-5 — mêmes helpers PURS que côté territoire : aucune règle propre à la fiche.
// `betaFlags` (noyau pur) et non `betaFeatures` (qui importe `pool`) : ce builder est client.
import { FICHE_BOUTON_IDS, getShareConfig } from '@/lib/shareConfig'
import { DEFAULT_BETA_FEATURES } from '@/lib/betaFlags'
import type { AdminConfig } from '@/lib/adminConfig'
import type { FicheFilterState } from './types'
import { groupeSousEspecesActif, libellePerimetreEspece } from './perimetreEspece'
import type { TerritoireBreakdownRow } from './territoiresQuery'
import type { FilterState } from '@/types'
import type { ShareWorld, ShareFilterState, ShareMode, ShareNotify } from '@/components/share/shareWorld'

/**
 * `donnees` est-il un onglet autorisé pour la surface fiche ? (story 14-6, T2 — gate du bouton
 * « Télécharger », anti-bouton-inerte AC3).
 *
 * FOYER UNIQUE : réutilise EXACTEMENT les helpers purs de composition (`getShareConfig` + `gateTabs`)
 * que le builder applique à `tabsPolicy` — jamais un `includes` dupliqué qui pourrait dériver. Le
 * call-site `FicheActionsBarConnected` l'appelle avec les mêmes clés admin brutes que le provider.
 *
 * `donnees` n'a aucun flag beta : sa présence dans la composition suffit (le gate à sens unique de
 * `gateTabs` ne l'éteint jamais). Depuis 14-8, les défauts fiche INCLUENT `donnees`
 * (`['partager','pdf','fiche_synthese','donnees']`) ⇒ le résultat est `true` au repos et le bouton
 * « Télécharger » apparaît (allumage mécanique). Un tenant peut le retirer via `share_config`.
 */
export function ficheDonneesTabEnabled(
  adminShareConfig?: AdminConfig['share_config'] | null,
  adminBetaFeatures?: AdminConfig['beta_features'] | null,
): boolean {
  const composition = getShareConfig('fiche', { share_config: adminShareConfig })
  const beta = adminBetaFeatures ?? DEFAULT_BETA_FEATURES
  return gateTabs(composition.tabs, beta).includes('donnees')
}

/** Les boutons de l'en-tête des fiches à rendre, dans l'ordre fixe Télécharger · Partager · Lien. */
export interface BoutonsTeteFiche {
  telecharger: boolean
  partager: boolean
  lien: boolean
}

/**
 * Boutons de l'en-tête des fiches espèce et taxon (story `backlog-fiche-actions-tete-reglables`).
 * SEUL lecteur de `share_config.fiche.boutons` : les deux call-sites (props RSC) et
 * `FicheActionsBarConnected` (store fiche seedé par ces props) l'appellent sur les mêmes valeurs.
 *
 * - Champ absent (ou illisible, écrit en SQL brut) ⇒ les trois : aucune instance ne perd un bouton.
 * - `[]` ⇒ aucun, jamais « réparé » en défauts.
 * - « Télécharger » garde la double condition de 14-6 (parité territoire `features.download &&
 *   tabs.includes('donnees')`) : il n'ouvre jamais la fenêtre sur un onglet absent.
 * - Les flags beta ne touchent ni « Partager » ni « Lien ».
 */
export function getBoutonsTeteFiche(
  adminShareConfig?: AdminConfig['share_config'] | null,
  adminBetaFeatures?: AdminConfig['beta_features'] | null,
): BoutonsTeteFiche {
  const stockes = getShareConfig('fiche', { share_config: adminShareConfig }).boutons
  const boutons: readonly string[] = Array.isArray(stockes) ? stockes : FICHE_BOUTON_IDS
  return {
    telecharger: boutons.includes('telecharger') && ficheDonneesTabEnabled(adminShareConfig, adminBetaFeatures),
    partager: boutons.includes('partager'),
    lien: boutons.includes('lien'),
  }
}

/** `true` si au moins un bouton de l'en-tête est rendu : sinon, aucune case d'actions. */
export function auMoinsUnBoutonTete(b: BoutonsTeteFiche): boolean {
  return b.telecharger || b.partager || b.lien
}

/**
 * Base de projection : TOUTES les clés de `FilterState`, non contraintes.
 *
 * Recopiée (et non importée) depuis `EMPTY_FILTERS` (`@/store/slices/filtersSlice.ts:38-56`),
 * pour deux raisons : cette constante n'y est pas exportée, et l'importer tirerait le store
 * TERRITOIRE dans le graphe de dépendances d'un module fiche — ce qu'interdit l'isolation
 * AD1/CS4 (et que le test-garde statique de ce module vérifie).
 *
 * `excludeIncompleteYear: true` est repris à l'identique de la source mais reste INERTE ici :
 * le tronc l'exclut des pastilles (`ShareExportModal.tsx:855`) et `isExcludableFilterKey`
 * l'exclut de `hasActiveFilters`. Idem pour `activeFilters: []`.
 */
const EMPTY_SHARE_FILTERS: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  selectedDate: null,
  selectedDiffusion: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: true,
  activeFilters: [],
}

/**
 * Normalise un axe fiche en valeur de pastille : un axe non contraint vaut `null`.
 *
 * Le tronc filtre les pastilles sur `val !== null` (`:853`) — un `[]` produirait donc une
 * pastille VIDE, et `ficheHasActiveFilters` compterait un filtre inexistant.
 */
function axisOrNull<T extends number | string>(v: T | T[] | null | undefined): T | T[] | null {
  if (v == null) return null
  if (Array.isArray(v)) return v.length > 0 ? v : null
  return v
}

/**
 * Projette l'état de filtre FICHE sur la forme `ShareFilterState` que le tronc sait rendre (D2).
 *
 * Chaque axe fiche va sur la clé `FilterState` équivalente (déjà libellée dans `FILTER_LABELS`) ;
 * les deux axes sans équivalent territoire (`lieu`, `taxo`) passent par l'index signature de
 * `ShareFilterState` et sont libellés dans `FILTER_LABELS` (commit 2).
 *
 * ENTRÉE = état de filtre LIVE, brut (parité territoire, story epic23) : l'année de début par
 * défaut admin (`{ min: defaut, max: null }`) est un filtre comme un autre — projetée en pastille
 * ET encodée dans le lien, exactement comme `anneeDebut` côté territoire (`encodeFiltersToParams`).
 * Le lien et les pastilles partant de la MÊME source (`filters`), ils restent cohérents.
 *
 * TROIS AXES VOLONTAIREMENT NON PROJETÉS :
 * - `taxoCol` : QUALIFICATIF du set `taxo` (quelle colonne il vise), jamais une contrainte
 *   autonome — le projeter afficherait une pastille fantôme.
 * - `groupe` et `excludeIncompleteYear` : `serializeFicheShareState` ne les sérialise PAS
 *   (`ficheShareState.ts:70-97`). Les afficher promettrait un filtre que le lien partagé ne
 *   restaure pas. (Le réflexe est de mapper `groupe → selectedGroup2` : ne pas le faire.)
 */
export function projectFicheFiltersToShare(
  f: FicheFilterState,
  /**
   * Résolveur code_zone → nom de zone (story 14-6, T4). Injecté par le call-site (qui seul connaît
   * `availableTerritoires`), appliqué ICI — à la PROJECTION, pas dans `formatFilterValue` : la
   * pastille « Lieu » doit afficher « Abbeville », pas « 80004 ». Le LIEN, lui, reste sur le code
   * (il est fabriqué depuis `userFacing`, jamais depuis cette projection). Repli identité si absent.
   */
  resolveLieuLabel?: (code: string) => string,
  /**
   * Nombre de sous-espèces observées (story `backlog-fiche-espece-perimetre-sous-especes`) : accorde
   * le libellé du périmètre (« Avec sa sous-espèce » / « Avec ses sous-espèces »). Absent ⇒ pluriel.
   */
  nbSousEspeces?: number,
): ShareFilterState {
  const lieu = axisOrNull(f.geographic)
  const lieuResolved = resolveLieuLabel && lieu != null
    ? (Array.isArray(lieu) ? lieu.map(resolveLieuLabel) : resolveLieuLabel(lieu))
    : lieu

  const projected: ShareFilterState = {
    ...EMPTY_SHARE_FILTERS,

    // Axes projetés sur leur équivalent territoire (libellés déjà présents).
    selectedMois: axisOrNull(f.temporal),
    // ⚠️ Story `backlog-statuts-s2` — on projette la CATÉGORIE, pas la clé. `selectedRedListCategory`
    // est le vocabulaire TERRITOIRE, qui n'a pas de dimension « portée » : y déverser
    // `'LRN|TERFXFR|VU'` afficherait cette chaîne telle quelle dans la pastille d'un partage.
    selectedRedListCategory: axisOrNull(ficheListeRougeCategories(f.listeRouge)),
    selectedStatutReglementaire: axisOrNull(f.statutReglementaire),
    selectedAnnee: axisOrNull(f.selectedAnnees),
    anneeDebut: f.annee?.min ?? null,
    anneeFin: f.annee?.max ?? null,

    // Axes propres à la fiche — via l'index signature de ShareFilterState (D2).
    lieu: lieuResolved,
    taxo: axisOrNull(f.taxo),
    // Périmètre de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`) : SÉRIALISÉ
    // par le lien (`sse=1`, via `serializeGeoFilters`), donc PROJETÉ ici : une pastille absente
    // cacherait au destinataire que les chiffres incluent les sous-espèces.
    perimetreEspece: groupeSousEspecesActif(f) ? libellePerimetreEspece(nbSousEspeces ?? 2) : null,
  }
  return projected
}

/**
 * `true` si au moins un axe est réellement contraint. Miroir EXACT du prédicat territoire
 * (`ShareContext.tsx:81-85`) : `isExcludableFilterKey` neutralise les clés techniques
 * (`activeFilters`, `excludeIncompleteYear`) que la base de projection pose toujours.
 *
 * Exporté (et pris en entrée le PROJETÉ, pas le `FicheFilterState`) pour que le provider puisse
 * le calculer EN AMONT du world : `shareMode` dépend de `hasActiveFilters`, qui autrement
 * n'existerait que DANS le world, lequel dépend de `shareMode` (dépendance circulaire).
 */
export function ficheHasActiveFilters(projected: ShareFilterState): boolean {
  return Object.entries(projected)
    .filter(([key]) => !isExcludableFilterKey(key))
    .some(([, val]) => val !== null)
}

/**
 * Résumé lisible des filtres actifs — même forme que le territoire (`ShareContext.tsx:88-99`),
 * y compris le masquage de `selectedAnnee` quand une plage est posée (D3).
 */
function buildFilterSummary(projected: ShareFilterState): string {
  const hasRange = projected.anneeDebut != null || projected.anneeFin != null
  return Object.entries(projected)
    .filter(([key, val]) => key !== 'activeFilters' && key !== 'excludeIncompleteYear' && key !== 'viewPresent' && val !== null)
    .filter(([key]) => !(hasRange && key === 'selectedAnnee'))
    .map(([key, val]) => {
      const label = FILTER_LABELS[key] ?? key
      // Rangs taxonomiques : libellés français (registre, `valeursLatines`), énumérés en entier.
      // Ce résumé alimente la ligne de contexte de Partager, le badge PNG et la fiche synthèse.
      // L'axe `taxo` (hors registre) lit le même nom que sa pastille (« Taxon : Piéridés »,
      // série `backlog-noms-fr`, story 4) ; seule la chaîne affichée change (D-N2).
      const libelle = key === 'taxo' ? nomsAffichesTaxo(val as string | string[] | null) : libellesValeursFiltre(key, val)
      const display = Array.isArray(libelle) ? libelle.join(', ') : String(libelle)
      return `${label} : ${display}`
    })
    .join(' · ')
}

/** KPI minimal consommé par le world — commun aux fiches espèce et taxon supra. */
export interface FicheShareKpi {
  nb_obs: number
  /** Absent de `EspeceStatsKpi` (qui porte `nb_communes`) — d'où l'optionnalité. */
  nb_especes?: number
  an_min: number | null
  an_max: number | null
}

export interface FicheShareWorldInput {
  /** Chemin canonique — `/espece/60585` | `/taxon/famille/186141`. */
  canonicalPath: string
  /** Nom d'affichage résolu. JAMAIS `undefined` : le fallback se fait au call-site. */
  titre: string
  /** `'Espèce'` | `RANG_LIBELLE[rang]`. */
  rangLabel: string
  /** État LIVE du store fiche (brut — le lien ET les pastilles partent de là, sans strip). */
  filters: FicheFilterState
  /** L'ordre BRUT du store (ordre admin non replié) : le lien le porte, si `statsDirty`. */
  statsOrder: string[]
  /** L'ordre AFFICHÉ par la grille (story `backlog-sommaire-11b`) : les exports le suivent. */
  statsOrderAffiche: string[]
  statsDirty: boolean
  /**
   * Clés admin BRUTES (story 14-5) — seedées par props RSC via le store fiche. Le builder les
   * passe telles quelles à `getShareConfig`/`gateTabs` : l'arbitrage appartient aux helpers.
   * Absentes ⇒ défauts fiche + beta OFF (le rendu au repos, cf. D4).
   *
   * Pas de `share_menu` : le shim de compat est territoire-only (cf. `getShareConfig`).
   */
  adminShareConfig?: AdminConfig['share_config'] | null
  adminBetaFeatures?: AdminConfig['beta_features'] | null
  /** `null` pendant le chargement (`data.stats` est nullable) — D6. */
  kpi?: FicheShareKpi | null
  shareMode: ShareMode
  setShareMode: (m: ShareMode) => void
  snapshotNow: () => { statsOrder: string[]; statsOrderAffiche: string[]; filters: FilterState }
  /** `window.location.origin` — INJECTÉ (pureté AC2 + oracle de test déterministe). */
  origin: string
  /**
   * Notification UI (Toaster) — story 14-6, T3. INJECTÉE par un call-site autorisé (via la prop
   * `notify` du provider), jamais lue d'un store ici (le builder reste pur + isolé AD1/CS4). Absente
   * ⇒ no-op (repli de l'ancienne dette D5). Corrige l'échec de copie SILENCIEUX côté fiche.
   */
  notify?: ShareNotify
  /**
   * Résolveur code_zone → nom de zone pour la pastille « Lieu » — story 14-6, T4. INJECTÉ par le
   * call-site (seul détenteur de `availableTerritoires`), appliqué à la projection. Absent ⇒ code brut.
   */
  resolveLieuLabel?: (code: string) => string
  /**
   * Matière du CSV agrégé fiche (story 14-8) — `ficheStore.rows` (UNION brute, grain A), lue par
   * `FicheShareProvider`. Présente ⇒ le world peuple `ficheRepartition` (même `[]` : la carte se
   * rend désactivée, AC6). Absente (tests legacy) ⇒ `ficheRepartition` reste `undefined`.
   */
  repartitionRows?: TerritoireBreakdownRow[]
  /** Nombre de sous-espèces observées (fiche espèce) : libellé du périmètre dans les pastilles. */
  nbSousEspeces?: number
  /**
   * Le taxon de la fiche, à nommer (série `backlog-noms-fr`, story 4, D-N12) : ses noms latin et
   * français remplissent les colonnes finales du CSV de répartition (`nom_valide`, `nom_francais`).
   * `titre` ne suffit pas : c'est un nom français pour une espèce nommée, un latin pour un supra.
   * Absent ⇒ colonnes vides, jamais un nom deviné depuis `titre`.
   */
  taxon?: TaxonANommer
  /**
   * La colonne `nom_taxon` et le nom du fichier du CSV de répartition, figés par l'AC5 de
   * `backlog-noms-fr-4` quand `titre` passe au nom français (fiche supra : `titre` « Oiseaux »,
   * `nomTaxonExport` « Aves »). Absent ⇒ `titre`, comme avant.
   */
  nomTaxonExport?: string
}

/**
 * `cd_ref` du taxon depuis le chemin canonique (`/espece/60585` → `'60585'`,
 * `/taxon/famille/186141` → `'186141'`). Le dernier segment est TOUJOURS le `cd_ref` (convention
 * structurelle des routes fiche/taxon, cf. docs/routing-fiches.md). Repli `''` si chemin vide.
 */
function cdRefFromCanonicalPath(canonicalPath: string): string {
  const segs = canonicalPath.split('/').filter(Boolean)
  return segs[segs.length - 1] ?? ''
}

/**
 * Identité du CSV de répartition (story 14-8) : `cd_ref` du chemin, `nomTaxon` = titre (colonne
 * `nom_taxon` et nom du fichier, inchangés), et le taxon à nommer quand le montage le fournit
 * (D-N12, `FicheRepartitionIdentity.taxon`).
 */
function identiteRepartition(canonicalPath: string, titre: string, taxon: TaxonANommer | undefined): FicheRepartitionIdentity {
  const identite: FicheRepartitionIdentity = { cdRef: cdRefFromCanonicalPath(canonicalPath), nomTaxon: titre }
  return taxon ? { ...identite, taxon } : identite
}

export function buildFicheShareWorld(input: FicheShareWorldInput): ShareWorld {
  const {
    canonicalPath, titre, rangLabel, filters, statsOrder, statsOrderAffiche, statsDirty,
    adminShareConfig, adminBetaFeatures,
    kpi, shareMode, setShareMode, snapshotNow, origin, notify, resolveLieuLabel,
    repartitionRows,
  } = input

  // FOYER UNIQUE : l'état LIVE brut est partagé par le lien ET les pastilles. C'est ce qui garantit
  // que la modale ne montre jamais un filtre absent du lien. Aucun strip : l'année-défaut admin est
  // un filtre comme un autre (parité territoire).
  const userFacing = filters
  // `resolveLieuLabel` n'entre QUE dans la projection (pastilles/résumé) — le lien plus bas repart
  // de `userFacing` (codes), donc l'URL n'hérite jamais du nom résolu (T4, AC7).
  const projected = projectFicheFiltersToShare(userFacing, resolveLieuLabel, input.nbSousEspeces)
  const hasActiveFilters = ficheHasActiveFilters(projected)
  const filterSummary = buildFilterSummary(projected)

  const serializeLink: ShareWorld['serializeLink'] = () => {
    // `meta` et `options` (cite/view/lock/expires/pin/action) sont IGNORÉS à dessein :
    // `parseFicheShareState` ne les restaure pas, donc les encoder produirait un lien qui MENT
    // (promesse de vue figée/expiration/PIN non tenue). Leurs call-sites sont les Étages 1+2 de
    // `PartagerTab`, que la `tabsPolicy` fiche masque via `tabs.lien: false` (D3 de 14-2b, D2 de
    // 14-3) — donc rien ne les produit côté fiche v1.
    //
    // `mode` est ignoré de même (il ne vaut plus que `'quick'` depuis 14-3 / D11).
    //
    // `full` ⇒ URL canonique nue : c'est la règle de parité territoire (« tout le territoire »
    // = aucun paramètre), pas une divergence fiche.
    if (shareMode === 'full') return `${origin}${canonicalPath}`
    const params = serializeFicheShareState(userFacing, statsDirty ? statsOrder : [])
    const query = params.toString()
    const base = `${origin}${canonicalPath}`
    return query ? `${base}?${query}` : base
  }

  // Parité `ShareContext.tsx:162` : hors navigateur, pas d'URL absolue à afficher.
  const activeUrl = origin === '' ? '' : serializeLink({ mode: 'quick' })

  // Période fiche corrigée des filtres année — miroir `ShareContext.tsx:128-148`, transposé sur
  // `filters.annee` (plage) / `filters.selectedAnnees` (set cliqué).
  const periodeMin = kpi?.an_min ?? 0
  const periodeMax = kpi?.an_max ?? 0
  const annees = userFacing.selectedAnnees
  const hasRange = userFacing.annee?.min != null || userFacing.annee?.max != null

  let fichePeriodeDebut = periodeMin
  let fichePeriodeFin = periodeMax
  if (shareMode === 'filtered') {
    if (hasRange && userFacing.annee?.min != null) fichePeriodeDebut = userFacing.annee.min
    else if (!hasRange && annees && annees.length > 0) fichePeriodeDebut = Math.min(...annees)

    if (hasRange && userFacing.annee?.max != null) fichePeriodeFin = userFacing.annee.max
    else if (!hasRange && annees && annees.length > 0) fichePeriodeFin = Math.max(...annees)
  }

  return {
    surface: 'fiche',
    identity: { nomZone: titre, typeLabel: rangLabel, typeLabelSingular: rangLabel },

    shareMode,
    setShareMode,

    // D3 (14-3) — LE correctif de la dette D7 de cette story : le tronc rendait « Territoire
    // filtré »/« Territoire entier » en dur, y compris ici, sur une fiche. Ces libellés sont
    // désormais une donnée du world, donc paramétrés par surface. Aucun `if (isFiche)` n'entre
    // dans le tronc pour autant : c'est la même frontière qu'au §3.1, étendue aux textes.
    scopeLabels: { filtered: 'Vue filtrée', full: 'Fiche complète' },
    contextLine: hasActiveFilters ? `Le lien ouvrira cette fiche avec : ${filterSummary}` : undefined,

    snapshot: () => ({ filters: projected, statsOrder, filterSummary, hasActiveFilters }),
    snapshotNow,

    serializeLink,
    activeUrl,

    // D6 — neutres. Aucune source fiche n'existe pour ces agrégats territoire, et AUCUN n'est LU
    // hors des onglets masqués par la tabsPolicy : le tronc dégrade déjà (`:578` rend {} sans
    // speciesData, `:694` sort tôt sur le ZIP). Ne pas inventer de valeurs plausibles ici : elles
    // seraient fausses et invisibles, donc indétectables.
    stats: {
      activeSpeciesData: null,
      ficheStats: {
        nbObs: kpi?.nb_obs ?? 0,
        // `EspeceStatsKpi` n'a pas `nb_especes` (une fiche espèce EST une espèce) ; et
        // `obsFiltrables` est vide côté espèce (mono-cd_ref, jamais fetché) — donc rien à
        // dériver. Valeur non rendue de toute façon (blocs « Intégrer »/PDF masqués).
        nbEspeces: kpi?.nb_especes ?? 1,
        anneeRecente: kpi?.an_max ?? 0,
        groupeDominant: '',
        top5: [],
      },
      signaStats: { topGroupes: [], phenoMensuelle: [] },
      // NON nullable dans le contrat (`shareWorld.ts:60`) ⇒ neutre STRUCTURÉ obligatoire. Le tronc
      // le neutralise ensuite en `:406` (`[].every(…)` = true ⇒ document null).
      terrainStats: { topEspecesMois: [], phenoParMois: [], periodePic: '', moisCourant: 1, topGroupesMois: [] },
      // Coalescence EXPLICITE : `an_min`/`an_max` sont nullables côté KPI alors que
      // `periodeMin`/`periodeMax` ne le sont pas. Surtout PAS `new Date().getFullYear()` : ce
      // serait impur (AC2) — et ces valeurs ne sont pas rendues (D6).
      periodeMin,
      periodeMax,
      fichePeriodeDebut,
      fichePeriodeFin,
      activeFicheFilterSummary: shareMode === 'filtered' ? filterSummary : '',
    },

    // Composition PILOTABLE par surface (14-5) — le littéral v1 a vécu.
    //
    // ⚠️ **Le gate beta est ici OBLIGATOIRE, pas décoratif (D4).** `share_config.fiche.tabs`
    // contient `pdf` et `fiche_synthese` (délibérément : un tableau écrit remplace le défaut,
    // les omettre les rendrait inatteignables le jour où ils sortent de beta). La composition
    // les AUTORISE donc — et sans `gateTabs`, ils RENDRAIENT, exposant sur la fiche des onglets
    // PDF territoire-couplés. C'est le point de rebranchement que 14-4 (D12) avait nommé en le
    // différant : « le gate fiche prendra son sens quand la policy cessera d'être un littéral ».
    //
    // Aucune règle nouvelle : `gateTabs` est appelé EXACTEMENT comme côté territoire, avec le
    // même sens unique (beta n'allume jamais ce que la composition n'expose pas). Au repos
    // (beta OFF, défauts) la fiche rend donc exactement 1 onglet « Partager » — parité stricte
    // avec l'état livré par 14-2b/14-3.
    //
    // Territoire-only absents des défauts fiche (§4ter) : « Fiche officielle »/« Intégrer »
    // (pas de faux choix), « Mode présentation », et `composition` — cette dernière parce que
    // les Étages 1+2 exposent `?meta=`/`?expires=`/`?pin=`/`?view=` que `parseFicheShareState`
    // ne lit pas (le lien mentirait). « Données » est livré par 14-8 (CSV agrégé fiche) et
    // désormais présent dans les défauts fiche.
    tabsPolicy: (() => {
      const composition = getShareConfig('fiche', { share_config: adminShareConfig })
      const beta = adminBetaFeatures ?? DEFAULT_BETA_FEATURES
      return {
        tabs: gateTabs(composition.tabs, beta),
        options: gateOptions(composition.options.partager, beta),
      }
    })(),

    speciesData: null,
    communeData: null,
    statsOrder,
    statsOrderAffiche,
    adminStatsLabels: {},
    filters: projected,

    // D4 — pastilles en LECTURE SEULE : la modale de partage ne doit pas muter l'exploration
    // derrière l'utilisateur. Le tronc ne rend la croix que si `removeFilter` existe (`:867-870`).
    removeFilter: undefined,
    // T3 (14-6) — dette D5 CORRIGÉE. `PartagerTab` notifie via `world.notify` (le défork 14-3 lui a
    // retiré son `useAppStore.getState().notify` privé). Avant 14-6, ce no-op rendait l'échec de
    // copie SILENCIEUX sur une fiche. Le `notify` est désormais INJECTÉ en prop du provider par un
    // call-site autorisé (via `useNotify`, qui encapsule le Toaster global) : le builder reste pur
    // et isolé (AD1/CS4 — il ne nomme jamais `useAppStore`). Repli no-op si la prop est absente
    // (le composant brut hors provider, ou un test).
    notify: notify ?? (() => {}),

    // Story 14-8 — matière du CSV agrégé fiche. `filters` = état LIVE BRUT (le builder CSV applique
    // `filterRows` lui-même : lieu/mois/année) ; l'identité vient du montage (cd_ref du chemin, nom =
    // titre). Présent SEULEMENT si `repartitionRows` est fourni (le provider passe toujours `rows`,
    // même `[]`) — le monde territoire n'appelle pas ce builder, le champ y reste absent.
    ficheRepartition: repartitionRows !== undefined
      ? { rows: repartitionRows, filters, identity: identiteRepartition(canonicalPath, input.nomTaxonExport ?? titre, input.taxon) }
      : undefined,
  }
}
