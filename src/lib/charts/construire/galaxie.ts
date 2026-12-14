// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur de la « Galaxie taxonomique » du territoire (story `backlog-vue-tableau-4`, D4-1,
 * D4-4 ; contrat `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `NetworkGalaxie`
 * l'appelle pour dessiner (il y ajoute couleurs et rayons), l'extracteur de la Vue tableau pour
 * tabuler (famille `network`) : la table lit les nœuds affichés.
 *
 * Familles regroupées par `(groupe, famille)` : une famille présente sous deux groupes est
 * rattachée à chacun (D4-4 ; avant, au premier groupe rencontré, avec la somme des deux). Seuil de
 * 10 observations, puis les 40 premières (repli : les 40 premières si aucune n'atteint le seuil).
 * `selectedFamille` est retirée des données et se lit par APPARTENANCE (filtre multi-valeurs,
 * D4-4 ; avant, une égalité stricte qui vidait le graphique dès deux familles).
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `NetworkGalaxie` (`libelleNoeudGalaxie` rend la VALEUR latine du filtre, pas un nom affiché).
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState, SyntheseInsee } from '@/types'
import { filterObservations } from '@/utils/filterUtils'
import { isValueInFilter } from '@/utils/filterHelpers'

export const MAX_FAMILLES_GALAXIE = 40
export const SEUIL_OBS_GALAXIE = 10

/** Préfixe de l'id d'un nœud groupe (le clic le retire pour filtrer). */
export const PREFIXE_GROUPE = 'groupe:'

/** Id d'un nœud famille : la clé `groupe||famille` (D4-4). */
export function idFamilleGalaxie(groupe: string, famille: string): string {
  return `${groupe}||${famille}`
}

/** Nom affiché d'un nœud, lu dans son id : le groupe, ou la famille de la clé `groupe||famille`. */
export function libelleNoeudGalaxie(id: string): string {
  if (id.startsWith(PREFIXE_GROUPE)) return id.slice(PREFIXE_GROUPE.length)
  const i = id.indexOf('||')
  return i >= 0 ? id.slice(i + 2) : id
}

export interface NoeudGalaxie {
  id: string
  /** Nom affiché (groupe ou famille). */
  libelle: string
  /** Observations du nœud ; pour un groupe, la somme de ses familles AFFICHÉES. */
  nbObs: number
  /** 0 = groupe, 1 = famille. */
  depth: 0 | 1
  groupe: string
}

export interface LienGalaxie {
  source: string
  target: string
}

export interface GalaxieConstruite {
  nodes: NoeudGalaxie[]
  links: LienGalaxie[]
}

interface FamilleClassee {
  groupe: string
  famille: string
  nbObs: number
}

/** Familles par `(groupe, famille)`, par observations décroissantes, `selectedFamille` retirée. */
function famillesClassees(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): FamilleClassee[] {
  const parCle = new Map<string, FamilleClassee>()
  for (const o of filterObservations(observations as SyntheseInsee[], speciesData, { ...filters, selectedFamille: null })) {
    const sp = speciesData.get(o['Cd Ref'])
    if (!sp) continue
    const groupe = sp.groupe || 'Inconnu'
    const famille = sp.famille || 'Inconnu'
    const cle = idFamilleGalaxie(groupe, famille)
    const f = parCle.get(cle) ?? { groupe, famille, nbObs: 0 }
    f.nbObs += o['Nb Obs']
    parCle.set(cle, f)
  }
  return Array.from(parCle.values()).sort((a, b) => b.nbObs - a.nbObs)
}

/** Les nœuds et liens dessinés ; `null` : aucune famille à dessiner. */
export function construireGalaxie(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): GalaxieConstruite | null {
  const classees = famillesClassees(observations, speciesData, filters)
  if (classees.length === 0) return null
  const auDessus = classees.filter((f) => f.nbObs >= SEUIL_OBS_GALAXIE)
  const retenues = (auDessus.length === 0 ? classees : auDessus).slice(0, MAX_FAMILLES_GALAXIE)
  const visibles = filters.selectedFamille
    ? retenues.filter((f) => isValueInFilter(filters.selectedFamille, f.famille))
    : retenues
  if (visibles.length === 0) return null

  const totaux = new Map<string, number>()
  for (const f of visibles) totaux.set(f.groupe, (totaux.get(f.groupe) ?? 0) + f.nbObs)
  const nodes: NoeudGalaxie[] = [
    ...Array.from(totaux, ([groupe, nbObs]) => ({ id: `${PREFIXE_GROUPE}${groupe}`, libelle: groupe, nbObs, depth: 0 as const, groupe })),
    ...visibles.map((f) => ({ id: idFamilleGalaxie(f.groupe, f.famille), libelle: f.famille, nbObs: f.nbObs, depth: 1 as const, groupe: f.groupe })),
  ]
  const links = visibles.map((f) => ({ source: `${PREFIXE_GROUPE}${f.groupe}`, target: idFamilleGalaxie(f.groupe, f.famille) }))
  return { nodes, links }
}

/**
 * Valeurs du territoire comparé pour le miroir de l'infobulle, par id de nœud : les 40 premières
 * familles (sans seuil : le miroir reflète le top effectif) et leurs totaux par groupe. Une famille
 * hors de ce top n'a pas de valeur (« Hors périmètre »).
 */
export function valeursComparaisonGalaxie(
  observations: readonly SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState,
): Map<string, number> {
  const valeurs = new Map<string, number>()
  for (const f of famillesClassees(observations, speciesData, filters).slice(0, MAX_FAMILLES_GALAXIE)) {
    valeurs.set(idFamilleGalaxie(f.groupe, f.famille), f.nbObs)
    const g = `${PREFIXE_GROUPE}${f.groupe}`
    valeurs.set(g, (valeurs.get(g) ?? 0) + f.nbObs)
  }
  return valeurs
}

/** Filtres absents (PDF, CSV hors carte) : aucun filtre posé. */
const SANS_FILTRE = {} as FilterState

/** Props du projecteur (famille `network`) : le réseau dessiné. */
export function proprietesTableGalaxie(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): { data: GalaxieConstruite | null } {
  return { data: construireGalaxie(commune.observations, speciesData, filters ?? SANS_FILTRE) }
}
