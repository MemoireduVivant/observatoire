// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Extracteur d'une stat `projetee` (story `backlog-vue-tableau-6` ; contrat
 * `docs/tables/contrat-vue-tableau.md`, « Porter une stat sur le contrat », étape 4) :
 * `projeterTable(famille, construire(…), contexte)`, le contexte lu dans le DESCRIPTEUR de la stat,
 * jamais recopié à côté. Table, CSV et PDF suivent (C9).
 */
import type { DataExtractorFn, DescripteurTable, EtatVue } from './types'
import type { CommuneData, SpeciesData } from '../../utils/dataJoiner'
import type { FilterState } from '../../types'
import { projeterTable, type ContexteTable } from '../charts/projeterTable'

export type DescripteurProjete = Extract<DescripteurTable, { mode: 'projetee' }>

/** Le contexte du projecteur, lu dans le descripteur `projetee` du registre. */
export function contexteDeDescripteur(d: DescripteurProjete): ContexteTable {
  return {
    mesure: d.mesure,
    ...(d.mesuresAnnexes ? { mesuresAnnexes: d.mesuresAnnexes } : {}),
    ...(d.dimension ? { dimension: d.dimension } : {}),
    ...(d.dimensionCible ? { dimensionCible: d.dimensionCible } : {}),
    ...(d.regroupementAutres !== undefined ? { regroupementAutres: d.regroupementAutres } : {}),
  }
}

/** Ce qu'un constructeur reçoit : les données du territoire, les filtres, l'état de vue du graphique. */
export type ConstruireProps = (
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  etatVue?: EtatVue,
) => unknown

/** Pas d'arbre, pas de série : une table vide (« Aucune donnée à afficher »), jamais `null`. */
const TABLE_VIDE = { headers: [], rows: [] }

export function extracteurProjete(famille: string, construire: ConstruireProps, descripteur: DescripteurProjete): DataExtractorFn {
  const contexte = contexteDeDescripteur(descripteur)
  return (commune, speciesData, filters, etatVue) =>
    projeterTable(famille, construire(commune, speciesData, filters, etatVue), contexte) ?? TABLE_VIDE
}

/**
 * Ce que rend le constructeur d'une stat dont une partie du contexte dépend de l'état affiché
 * (story `backlog-vue-tableau-4`) : le niveau taxonomique d'un graphique à drill nomme sa colonne.
 * `contexte` complète celui du descripteur, jamais l'inverse : la mesure reste celle du registre.
 */
export interface ProjectionConstruite {
  props: unknown
  contexte?: Pick<ContexteTable, 'dimension' | 'ancetres' | 'niveauAffiche' | 'note'>
}

export type ConstruireProjection = (
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  etatVue?: EtatVue,
) => ProjectionConstruite

/** Comme {@link extracteurProjete}, le contexte du descripteur complété par celui du constructeur. */
export function extracteurProjeteContextuel(
  famille: string,
  construire: ConstruireProjection,
  descripteur: DescripteurProjete,
): DataExtractorFn {
  const base = contexteDeDescripteur(descripteur)
  return (commune, speciesData, filters, etatVue) => {
    const { props, contexte } = construire(commune, speciesData, filters, etatVue)
    return projeterTable(famille, props, { ...base, ...contexte }) ?? TABLE_VIDE
  }
}
