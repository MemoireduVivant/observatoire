// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de « Évolution espèces menacées » du territoire (story `backlog-vue-tableau-7`,
 * D7-1 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `BumpStatutsLR`
 * l'appelle pour dessiner (et pour le territoire comparé), l'extracteur de la Vue tableau pour
 * tabuler.
 *
 * Tous les filtres sauf `selectedRedListCategory`, que la courbe surligne. Par année, le nombre
 * d'espèces comptables (INV-004) de chaque catégorie UICN : une espèce repliée compte dans UNE
 * catégorie par année, celle de son `cd_ref` représentant ; une espèce sans liste rouge n'est pas
 * dessinée. La mesure dessinée est ce nombre d'espèces (axe « Nb espèces », échelle log), jamais
 * un rang.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import type { BumpLineSerie } from '@/components/dashboards/presentation/BumpStatutsLRPresentation'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'
import { LABEL_TO_CODE } from '@/utils/lrMapping'

// Story backlog-lr-badge-disparues-infobulle (AC6) : les disparues ont leur trajectoire. Avant,
// `resolveLRCategory` rendait `null` pour `RE`, `EX`, `EW` et `CR*`, et l'espèce était RETIRÉE du
// graphique ; la phrase source de `CR*` était même lue comme `DD`. La table des libellés est
// désormais celle du filtre (`LABEL_TO_CODE`), plus une copie locale qui divergeait. Une série
// n'existe que si une année au moins la porte : pas d'entrée de légende vide (AC7).
const LR_CATEGORIES = ['EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA']
export function resolveLRCategory(codeStatut: string | undefined, labelStatut: string | undefined): string | null {
  const code = (codeStatut ?? '').toUpperCase()
  if (LR_CATEGORIES.includes(code)) return code
  const label = (labelStatut ?? '').trim().toUpperCase()
  return LABEL_TO_CODE[label] ?? null
}

/** Nombre d'espèces comptables par (année, catégorie LR), sur les observations dessinées. */
export function especesParAnneeEtLR(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): Map<number, Map<string, number>> {
  const dessinees = filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedRedListCategory: null })
  // [20-2 fix] un seul cd_ref représentant par (année × cd_ref_sp replié), le premier rencontré.
  const representants = new Map<number, Map<string, string>>()
  for (const o of dessinees) {
    const sp = especeKeyFeed(o)
    if (sp === null) continue // non-espèce : hors comptage d'espèces (D2)
    const annee = o['An Obs']
    if (!Number.isFinite(annee)) continue
    const parEspece = representants.get(annee) ?? new Map<string, string>()
    if (!parEspece.has(sp)) parEspece.set(sp, o['Cd Ref'])
    representants.set(annee, parEspece)
  }
  const comptes = new Map<number, Map<string, number>>()
  representants.forEach((parEspece, annee) => {
    parEspece.forEach((cdRef) => {
      // La catégorie LR reste lue sur le cd_ref RÉEL ; seul le dénombrement est replié.
      const lr = speciesData.get(cdRef)?.listeRouge
      if (!lr) return
      const cat = resolveLRCategory(lr['Code Statut'], lr['Label Statut'])
      if (!cat) return
      const parCat = comptes.get(annee) ?? new Map<string, number>()
      parCat.set(cat, (parCat.get(cat) ?? 0) + 1)
      comptes.set(annee, parCat)
    })
  })
  return comptes
}

/** Pourquoi rien n'est dessiné : aucune liste rouge, ou moins de deux années. */
export type RaisonBumpVide = 'noLR' | 'insufficientYears' | null

export interface BumpStatutsLRConstruit {
  series: BumpLineSerie[]
  raison: RaisonBumpVide
}

/** Une série par catégorie présente au moins une année ; `y: null` les années sans espèce. */
export function construireBumpStatutsLR(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): BumpStatutsLRConstruit {
  const comptes = especesParAnneeEtLR(observations, speciesData, filters)
  if (comptes.size === 0) return { series: [], raison: 'noLR' }
  const annees = Array.from(comptes.keys()).sort((a, b) => a - b)
  if (annees.length < 2) return { series: [], raison: 'insufficientYears' }
  const series = LR_CATEGORIES
    .filter((cat) => annees.some((a) => (comptes.get(a)?.get(cat) ?? 0) > 0))
    .map((cat) => ({ id: cat, data: annees.map((a) => ({ x: a, y: comptes.get(a)?.get(cat) || null })) }))
  return { series, raison: null }
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `bump`). */
export function proprietesTableBumpStatutsLR(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): unknown {
  return { series: construireBumpStatutsLR(commune.observations, speciesData, filters ?? SANS_FILTRE).series }
}
