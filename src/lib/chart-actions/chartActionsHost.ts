// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `ChartActionsHost` — frontière UNIQUE du défork de la couche actions/export des cartes
 * graphiques (Epic 19, ADR-19-11). C'est le SEUL point de variation entre les deux mondes
 * (territoire / fiche) pour les composants partagés `ChartExportButton`/`ChartExportCard`/
 * `captureChartWithExportCard` (branchés en 19-10).
 *
 * ADR-19-11 renverse la stratégie ADR-19-09/-07 : la couche actions/export devient du CODE
 * PARTAGÉ (source unique). Les composants partagés lisent une instance de `ChartActionsHost`
 * via `useChartActionsHost()` et ignorent :
 *   - « comment » un flag est résolu (territoire = global `!== false` ; fiche = cascade
 *     `flagFiche`) — encapsulé derrière {@link ChartActionsHost.isEnabled} ;
 *   - « quel » monde les appelle — le champ {@link ChartActionsHost.world} est DISCRIMINANT
 *     INERTE (diagnostic / tests / télémétrie), JAMAIS un `if (world === …)` dans le partagé (AC3).
 *
 * La SEULE divergence légitime résiduelle est la politique de flags, entièrement derrière
 * `isEnabled`. La seule variation de CONTENU est `subjectLine`/`subjectName`, modélisée
 * comme DONNÉE plate dans {@link ChartExportCardMeta} (pas une branche de code).
 *
 * ⚠️ `setRenderMode` passe par le **Contexte de rendu** React (ADR-19-02 RÉAFFIRMÉ, ne pas
 * régresser 19-6) — JAMAIS `useAppStore.chartRenderMode`. Le setter concret est injecté par le
 * call-site (territoire = `<ChartRenderStoreBridge>` ; fiche = Provider éphémère `export-capture`).
 *
 * Garde-fou 19-9 : ce module DÉFINIT le contrat ; AUCUN composant ne le consomme encore
 * (branchement = 19-10).
 *
 * Principes : frontière unique, mode porté par un Contexte React, port `ChartHost`.
 */
import type { ChartCapability } from '@/lib/charts/ChartHost'
import type { ChartRenderMode } from '@/contexts/ChartRenderContext'

/**
 * Méta d'export PLAT — AUCUNE branche de code, seulement de la DONNÉE. Pilote
 * `ChartExportCard` (19-10) sans qu'il sache de quel monde la donnée provient. Champs dérivés
 * des en-têtes/footer ACTUELS de `ChartExportCard` (titre/filtres/période/footer org+suffixe) :
 *
 *  - `title` ← `STATS_REGISTRY[chartId].title` (territoire) **ou** `ficheVisuLabel(chartId)` (fiche) ;
 *  - `subjectLine` ← la ligne de sujet « Type : Nom », écrite par le host et affichée telle quelle
 *    (story `backlog-export-png-2`, D1/D2) ; `subjectName` ← le nom seul, pour le nom de fichier ;
 *  - `filtersSummary` ← résumé filtres déjà formaté par le call-site (`formatFiltersForExport`) ;
 *  - `periodSummary` ← `${periodeDebut}–${periodeFin}` (ou millésime simple si égal), période filtrée ;
 *  - `footerLabel` ← `orgName · subjectLine` (D4) ; la carte y ajoute `· Exporté le …`.
 */
export interface ChartExportCardMeta {
  title: string
  /**
   * Ligne de sujet AFFICHÉE TELLE QUELLE sous le titre (story `backlog-export-png-2`, D1) :
   * « Parc naturel régional : PNR … », « Classe : Mammifères », « Espèce : Renard roux (Vulpes
   * vulpes) ». Le host l'écrit ; la carte n'assemble rien et n'a aucun séparateur à choisir.
   */
  subjectLine: string
  /** Le nom seul (sans type ni rang), pour le nom de fichier du PNG (D5). */
  subjectName: string
  filtersSummary?: string
  /**
   * Jetons de filtres du nom de fichier (story `backlog-export-png-3`, D2/D4/D5), dans l'ordre des
   * pastilles, tirés de la MÊME source que `filtersSummary` : valeurs seules, bornes d'année
   * fusionnées, code de catégorie pour la Liste rouge. Lus par `nomFichierPng`, jamais par la carte.
   */
  filenameTokens?: string[]
  periodSummary?: string
  footerLabel: string
  /**
   * Crédit du fond de plan et des contours, pour une CARTE seulement (story
   * `backlog-carte-credits-3`, AC5) : `formaterCreditExport` du fond affiché au moment de l'export.
   * Absent pour un graphique ou quand rien n'est à créditer.
   */
  creditCarte?: string
  /**
   * La mention de la diffusion (story `backlog-sensibilite-7`, AC4/AC8), identique à l'écran
   * (`MENTION_DIFFUSION`) : présente si le territoire porte une observation non précise.
   */
  mentionDiffusion?: string
}

/**
 * Contrat unique injecté par chaque surface (territoire / fiche). Interface MINCE : toute la
 * variation de comportement passe par `isEnabled` (flags) et `getExportCardMeta` (contenu meta).
 * `ChartCapability` est importé du port `ChartHost` (jamais redéfini, ADR-19-01) ;
 * `ChartRenderMode` du Contexte de rendu (ré-export `@/lib/chartMargins`).
 */
export interface ChartActionsHost {
  /** Discriminant INERTE côté composant partagé — diagnostic / tests / télémétrie, jamais une branche (AC3). */
  world: 'territoire' | 'fiche'
  /** Politique de flags ENCAPSULÉE (SEULE divergence légitime) — territoire `!== false`, fiche cascade `flagFiche`. */
  isEnabled(cap: ChartCapability): boolean
  /** Méta d'export PLATE pour `chartId` — DONNÉE, jamais une branche (AC2). */
  getExportCardMeta(chartId: string): ChartExportCardMeta
  /** Bascule le mode de rendu via le Contexte React (ADR-19-02) — JAMAIS via le store. */
  setRenderMode(mode: ChartRenderMode): void
}
