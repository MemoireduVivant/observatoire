// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { SpeciesData, CommuneData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import type { ShareLinkOptions } from '@/utils/urlUtils'
// Story 14-8 — import TYPE-ONLY (effacé au runtime) : le champ `ficheRepartition` transporte la
// matière du builder CSV fiche. Aucun couplage runtime (le monde territoire laisse le champ absent).
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { FicheRepartitionIdentity } from '@/lib/fiches/ficheRepartitionCsv'
// Story 14-5 — la policy ne parle plus le schéma admin brut (`AdminConfig['share_menu']`) mais
// le vocabulaire résolu du noyau pur. `shareConfig.ts` n'importe pas `pool` : sûr côté client.
import type { ShareTabId, ShareOptionId } from '@/lib/shareConfig'
import type {
  FicheStats,
  SignaStats,
  TerrainStats,
  ShareMode,
} from '@/lib/export/territoireShareStats'
import type { ShareLinkMode } from '@/lib/export/territoireShareUrl'
import type { CibleCreditCarte } from '@/lib/carte/creditCarteAffichee'

/**
 * `ShareWorld` — payload injecté agnostique de surface (story 14-2a).
 *
 * *World = ce qu'on transporte ; Context = le tuyau React*. Le tronc
 * `ShareExportModal` importe ce type + `useShareWorld` (jamais un store) ; les adaptateurs
 * (`TerritoireShareProvider`, plus tard `FicheShareProvider`) le construisent en lisant le
 * bon store / helper d'URL / config.
 *
 * Ré-exports pratiques pour que le tronc n'importe plus rien d'`urlUtils` :
 */
export type { ShareLinkOptions } from '@/utils/urlUtils'
export type { ShareLinkMode } from '@/lib/export/territoireShareUrl'
export type { ShareMode } from '@/lib/export/territoireShareStats'

export type ShareSurface = 'territoire' | 'fiche'

/**
 * État de filtre transporté par le world (story 14-2b, D2) — INTERSECTION, pas union.
 *
 * Pourquoi pas `FilterState | FicheFilterState` : le tronc contraint `filters` de deux façons
 * incompatibles avec une union.
 *  - `<PDFDocument filters={filters}>` exige un `FilterState` : une union n'y est pas assignable.
 *  - `removeFilter(key as keyof typeof filters)` : sur une union, `keyof` = intersection des clés
 *    = `never` ⇒ le cast casse.
 * L'intersection résout les deux : elle reste assignable à `FilterState`, et `keyof` s'effondre
 * en `string` (l'index signature absorbe tout), ce qui laisse passer le cast du tronc.
 *
 * Conséquence recherchée : une surface non-territoire (fiche) PROJETTE ses axes sur les clés
 * `FilterState` équivalentes et ajoute ses clés propres (`lieu`/`taxo`) via l'index signature —
 * SANS que le tronc ait à connaître quoi que ce soit de la fiche (AC1 : le tronc n'est pas ouvert).
 */
export type ShareFilterState = FilterState & Record<string, unknown>

/** Notification non couplée au store (mêmes valeurs que `NotificationSlice.notify`). */
export type ShareNotify = (n: {
  type: 'success' | 'error' | 'warning' | 'info'
  message: string
  duration?: number
}) => void

export interface ShareIdentity {
  /** Nom de la zone/du taxon (déjà résolu, ex. « Amiens »). */
  nomZone: string
  /** Libellé pluriel du type (`TERRITOIRE_LABELS[type]`) — pour le nom d'affichage ZIP. */
  typeLabel: string
  /** Libellé singulier du type (`TERRITOIRE_LABELS_SINGULAR[type]`) — pour les cartes PNG. */
  typeLabelSingular: string
}

export interface ShareSnapshot {
  filters: FilterState
  statsOrder: string[]
  /** Résumé lisible des filtres actifs (`selectedGroupe : Oiseaux · …`) — '' si aucun. */
  filterSummary: string
  hasActiveFilters: boolean
}

export interface ShareStats {
  activeSpeciesData: Map<string, SpeciesData> | null
  ficheStats: FicheStats
  signaStats: SignaStats
  terrainStats: TerrainStats
  periodeMin: number
  periodeMax: number
  /** Période fiche corrigée des filtres année (verbatim tronc). */
  fichePeriodeDebut: number
  fichePeriodeFin: number
  /** Résumé filtres injecté dans les fiches PDF (masqué en mode `full`). */
  activeFicheFilterSummary: string
}

/**
 * Policy d'onglets/options **déjà résolue et déjà gatée beta** que le tronc consomme (14-5, D6).
 *
 * La forme est volontairement HYBRIDE, et ce n'est pas une incohérence :
 * - `tabs` reste un **tableau** parce que c'est lui qui porte l'ORDRE d'affichage voulu par
 *   l'exploitant (AC7) — l'ancien objet de booléens ne savait pas l'exprimer.
 * - `options` est **résolu en booléens** (`gateOptions` énumère l'univers des ids, donc chaque
 *   clé existe) : une fois résolue, la présence EST un booléen. Les ~9 consommateurs gardent
 *   leur `partageOptions.qrcode` inchangé ; les passer à `.includes()` serait du bruit.
 *
 * ⚠️ Le tronc ne doit JAMAIS apprendre l'existence de `share_config` ni de `beta_features` : il
 * reçoit cette policy déjà cuite. C'est ce qui le garde world-agnostic (verrouillé par
 * `ShareExportModal.worldAgnostic.test.ts`).
 */
export interface ShareTabsPolicy {
  tabs: ShareTabId[]
  options: Record<ShareOptionId, boolean>
}

/**
 * Matière du builder CSV « répartition par territoire » de la surface FICHE (story 14-8).
 *
 * Peuplée UNIQUEMENT par `buildFicheShareWorld` (le monde territoire laisse le champ `undefined`) :
 * `rows` = `ficheStore.rows` (UNION brute, grain A), `filters` = état LIVE (brut, `filterRows` applique
 * lieu/mois/année), `identity` = `cd_ref`/`nom_taxon` de la fiche. C'est UN champ optionnel — le
 * tronc `ShareExportModal` reste world-agnostic ; seule la tab `DonneesTab` le lit (via `world.surface`).
 */
export interface FicheRepartitionExport {
  rows: TerritoireBreakdownRow[]
  filters: FicheFilterState
  identity: FicheRepartitionIdentity
}

export interface SerializeLinkArgs {
  mode: ShareLinkMode
  meta?: object
  options?: ShareLinkOptions
}

/**
 * Le contrat que le tronc consomme via `useShareWorld()`. Tout ce qui touche un store ou
 * `urlUtils`/`territoireConfig` est résolu ici par l'adaptateur — le tronc reste world-agnostic.
 */
export interface ShareWorld {
  surface: ShareSurface
  identity: ShareIdentity

  // ─ État de partage (possédé par l'adaptateur) ─
  shareMode: ShareMode
  setShareMode: (m: ShareMode) => void
  /**
   * Libellés du segmented périmètre — paramétrés PAR SURFACE (§4bis). Foyer de la dette D7 :
   * le tronc rendait « Territoire filtré/entier » en dur, y compris sur une fiche.
   *
   * Un libellé qui NOMME la surface est une donnée du world, pas une constante du tronc — c'est
   * l'extension aux textes du principe §3.1 (« un onglet propre à une surface n'est pas un
   * `if (isFiche)` dans le tronc »). Le grep world-agnostic de 14-2a ne voyait pas ce couplage,
   * parce qu'il est textuel et non structurel.
   */
  scopeLabels: { filtered: string; full: string }
  /**
   * Phrase « Le lien ouvrira … » sous le segmented. `undefined` si aucun filtre actif
   * (§4ter : « grisé/masqué si aucun filtre actif — pas de faux choix »).
   */
  contextLine?: string

  // ─ Lecture d'état ─
  snapshot: () => ShareSnapshot
  /**
   * Lecture *fraîche* de l'état applicatif (pour le ZIP — ex-`useAppStore.getState()`) : l'ordre
   * BRUT (`statsOrder`, l'URL du README) et l'ordre AFFICHÉ (`statsOrderAffiche`, la capture),
   * story `backlog-sommaire-11b`.
   */
  snapshotNow: () => { statsOrder: string[]; statsOrderAffiche: string[]; filters: FilterState }

  // ─ Fabrication d'URL ─
  serializeLink: (args: SerializeLinkArgs) => string
  /** Lien courant `quick` (sans meta/options) — ex-`activeUrl`. */
  activeUrl: string

  // ─ Données agrégées pré-calculées ─
  stats: ShareStats

  // ─ Politique d'onglets/options résolue en amont ─
  tabsPolicy: ShareTabsPolicy

  // ─ Slices brutes nécessaires au PDF/ZIP/chartTableData ─
  speciesData: Map<string, SpeciesData> | null
  communeData: Map<string, CommuneData> | null
  /**
   * ⛔ **Deux ordres, jamais un** (story `backlog-sommaire-11b`, AC4). `statsOrder` est l'ordre BRUT
   * du store (clic sur territoire, admin non replié sur fiche) : tout ce qui fabrique une URL le lit
   * (partage, empreinte, README du ZIP), sinon un lien ne rouvre pas la même page.
   * `statsOrderAffiche` est l'ordre que l'écran rend (face-à-face des `half` replié) : tout export
   * qui montre des graphiques le lit (PDF, PNG, liste « Contenu du rapport », capture du ZIP),
   * sinon un rapport contredit l'écran.
   */
  statsOrder: string[]
  statsOrderAffiche: string[]
  adminStatsLabels: Record<string, string>
  filters: ShareFilterState

  // ─ Capacités injectées ─
  /**
   * Retrait d'un filtre (mute l'état applicatif) — `undefined` côté fiche → pastilles sans croix.
   *
   * Clé en `string` (pas `keyof ShareFilterState`, qui s'effondre de toute façon en `string` via
   * l'index signature) : le tronc appelle `removeFilter(key as keyof typeof filters)` sur les clés
   * énumérées d'un `Object.entries`, qui incluent les clés propres à la surface.
   */
  removeFilter?: (key: string) => void
  notify: ShareNotify

  /**
   * Matière du CSV agrégé fiche (story 14-8). PRÉSENT côté fiche (peuplé par `buildFicheShareWorld`),
   * ABSENT côté territoire. `DonneesTab` branche dessus (`surface === 'fiche' && ficheRepartition`)
   * pour rendre la carte « CSV agrégé » au lieu des 4 cartes territoire — le tronc ne le lit jamais.
   */
  ficheRepartition?: FicheRepartitionExport

  /**
   * Le crédit de la carte d'un export (story `backlog-carte-credits-3`), lu AU MOMENT de la capture :
   * `'affiche'` crédite le fond que la carte dessine à l'écran (capture live), `'horsEcran'` celui
   * de la capture hors écran (`fondCaptureHorsEcran`). Texte de `formaterCreditExport`, mention
   * des contours du tenant comprise.
   *
   * PRÉSENT côté territoire (la carte des observations y vit), ABSENT côté fiche : le tronc replie
   * alors sur le crédit du seul fond hors écran, sans mention de contours.
   */
  creditCarte?: (cible: CibleCreditCarte) => string
}
