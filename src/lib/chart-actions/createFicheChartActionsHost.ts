// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `createFicheChartActionsHost` — implémentation FICHE du `ChartActionsHost` (Epic 19, ADR-19-11).
 * Fabrique PURE : le call-site (19-10) fournit l'identité d'export DÉJÀ construite
 * (`buildFicheExportIdentity` — orgName/période/URL déjà calculés au binding de rang), le résumé
 * de filtres déjà formaté, et le setter de mode de Contexte. AUCUNE nouvelle requête.
 *
 *  - `isEnabled(cap)` = cascade fiche EXACTE `flagFiche(features, cap)` = `features.fiche?.[k] ??
 *    features[k] ?? DEFAULT_FICHE[k]` — la SEULE divergence légitime résiduelle (politique de
 *    flags), entièrement encapsulée derrière `isEnabled` (AC11) ;
 *  - `getExportCardMeta(chartId)` : `title` ← `ficheVisuLabel(chartId)` ; `subjectLine` =
 *    « Classe : Mammifères » (taxon supra, `sujetTaxon`) ou « Espèce : Renard roux (Vulpes vulpes) » ;
 *    `subjectName` = le nom seul ; filtres/période/footer depuis l'identité d'export (AC12) ;
 *  - `setRenderMode(mode)` route vers le setter de Contexte injecté (ADR-19-02) — JAMAIS le store
 *    fiche (isolation du store factory préservée, Epic 15).
 *
 * Réconciliation (ADR-19-11, AC14) : on IMPORTE `flagFiche` (cascade) et `ficheVisuLabel` (label),
 * jamais on ne les redéfinit ; `DEFAULT_FICHE` est consommé transitivement par `flagFiche`. La
 * dérivation (`deriveCapabilities`) et l'info-texte (`resolveStatInfo`) restent dans leurs
 * modules d'origine — le host n'owne QUE la politique de flags (`isEnabled`) + la méta. Les anciens
 * hosts ne sont PAS supprimés ici (19-10 les retire/redirige).
 *
 * @see ./chartActionsHost.ts · src/lib/charts/ficheFlags.ts (cascade) · src/lib/fiches/ficheChartHost.ts (identité)
 */
import type { ChartCapability } from '@/lib/charts/ChartHost'
import type { ChartRenderMode } from '@/contexts/ChartRenderContext'
import { flagFiche, type FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { sujetTaxon } from '@/lib/taxonRang'
import { translateTaxonLabel } from '@/utils/formatters'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import type { FicheExportIdentity } from '@/lib/fiches/ficheChartHost'
import type { ChartActionsHost, ChartExportCardMeta } from './chartActionsHost'
import { formatPeriode } from './periodeExport'

export interface FicheChartActionsHostInput {
  /** Flags fiche (`AdminConfig['features']` structurel) — cascade `flagFiche` (par-surface ⊃ global ⊃ défaut). */
  features: FicheFlagFeatures
  /**
   * Identité d'export DÉJÀ construite (`buildFicheExportIdentity`) — vern/scientifique/rang/période/
   * orgName. Son `rang` présent ⇒ fiche taxon supra ; absent ⇒ fiche espèce.
   */
  identity: FicheExportIdentity
  /** Résumé de filtres DÉJÀ formaté par le call-site (store fiche). */
  filtersSummary?: string
  /** Jetons du nom de fichier, de la même source (`jetonsFiltresFiche`, story `backlog-export-png-3`). */
  filenameTokens?: string[]
  /** Setter de mode de Contexte injecté (ADR-19-02) — fiche = Provider éphémère `export-capture`. */
  setRenderMode: (mode: ChartRenderMode) => void
}

/**
 * Story `backlog-export-png-2` (D2/D5) : la ligne de sujet, SEUL point de variation de contenu (AC17).
 *  - taxon supra : `sujetTaxon`, la source de l'en-tête de la fiche (« Classe : Mammifères »), puis
 *    le latin entre parenthèses quand le nom affiché est français, comme pour l'espèce (série
 *    `backlog-noms-fr`, story 4, D-N1) : « Classe : Mammifères (Mammalia) » ;
 *  - espèce : « Espèce : Renard roux (Vulpes vulpes) », sans vernaculaire « Espèce : Vulpes vulpes ».
 * Un nom absent (`'—'`, le repli SSR, ou vide) donne un `subjectName` vide : le nom de fichier
 * se replie alors sur `export`.
 *
 * ⚠️ `subjectName` fait le NOM DU FICHIER (`nomFichierPng`) : il ne change pas (D-N2, AC5 de la
 * story 4). Seule la ligne affichée, `subjectLine`, gagne le latin.
 */
function sujetFiche(identity: FicheExportIdentity): { subjectLine: string; subjectName: string } {
  const nom = identity.nomScientifique && identity.nomScientifique !== '—' ? identity.nomScientifique : ''
  if (identity.rang) {
    const latin = nom ? nomAffichableTaxon({ rang: identity.rang, latin: nom }).secondaire : null
    return {
      subjectLine: `${sujetTaxon(identity.rang, nom)}${latin ? ` (${latin})` : ''}`,
      subjectName: nom ? translateTaxonLabel(nom) : '',
    }
  }
  const vern = identity.nomVernaculaire
  if (vern) return { subjectLine: `Espèce : ${vern}${nom ? ` (${nom})` : ''}`, subjectName: vern }
  return { subjectLine: nom ? `Espèce : ${nom}` : 'Espèce', subjectName: nom }
}

export function createFicheChartActionsHost(
  input: FicheChartActionsHostInput,
): ChartActionsHost {
  const { identity } = input
  const { subjectLine, subjectName } = sujetFiche(identity)
  // Story `backlog-export-png-1` (D4) : `2000–2020`, même écriture que le pied de page PDF. Les
  // bornes arrivent DÉJÀ filtrées (`periodeExportFiche`, au binding).
  const periodSummary = formatPeriode(identity.periodeDebut, identity.periodeFin)

  return {
    world: 'fiche',
    // Cascade fiche EXACTE (jamais redéfinie) — SEULE divergence légitime, derrière isEnabled.
    isEnabled: (cap: ChartCapability): boolean => flagFiche(input.features, cap),
    getExportCardMeta: (chartId: string): ChartExportCardMeta => ({
      title: ficheVisuLabel(chartId),
      subjectLine,
      subjectName,
      filtersSummary: input.filtersSummary,
      filenameTokens: input.filenameTokens,
      periodSummary,
      footerLabel: `${identity.orgName} · ${subjectLine}`,
    }),
    setRenderMode: (mode: ChartRenderMode): void => input.setRenderMode(mode),
  }
}
