// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Constructeur du Sunburst taxonomique du territoire (story `backlog-vue-tableau-6`, T4 ; contrat
 * `docs/tables/contrat-vue-tableau.md`, D-VT2). Le conteneur `SunburstTaxonomique` l'appelle pour
 * dessiner, l'extracteur de la Vue tableau pour tabuler.
 *
 * Arbre `règne → classe → ordre → famille`, mesure = Σ `Nb Obs` aux familles, `level` sur TOUS les
 * nœuds (la table lit le rang, la présentation le lisait déjà quand il est présent), `nbEspeces`
 * sur chaque nœud (D6-3, INV-004 par `especeKeyFeed`). Pas de drill : l'arbre dessiné est l'arbre
 * entier, filtres appliqués.
 *
 * Module PUR : aucun React, store, DB ni réseau.
 */
// noms-fr-exempt: donnée brute par contrat (D-N2) : les `id`, séries et valeurs de clic restent
// latins ; le nom affiché est calculé au rendu par `SunburstTaxonomiquePresentation`.
import type { CommuneData, SpeciesData } from '@/utils/dataJoiner'
import type { FilterState } from '@/types'
import type { SunburstNode } from '@/components/dashboards/presentation/SunburstTaxonomiquePresentation'
import { filterObservations } from '@/utils/filterUtils'
import { especeKeyFeed } from '@/lib/especeComptable'

/** Jeton du rang vide (la table l'écrit « Non renseigné »). */
const RANG_VIDE = 'Inconnu'

/**
 * Couleur stable pour un libellé, décalée par un `offset` (le rang) pour que parent et enfant
 * n'aient pas la même teinte.
 */
function pickColor(label: string, offset: number, palette: string[]): string {
  let hash = offset * 17
  for (let i = 0; i < label.length; i++) {
    hash = Math.imul(31, hash) + label.charCodeAt(i) | 0
  }
  return palette[(Math.abs(hash) * 5) % palette.length]
}

interface Brut {
  id: string
  nbObs: number
  especes: Set<string>
  enfants: Map<string, Brut>
}

function brut(id: string): Brut {
  return { id, nbObs: 0, especes: new Set(), enfants: new Map() }
}

const NIVEAUX = ['regne', 'classe', 'ordre', 'famille'] as const

/**
 * L'arbre du Sunburst, filtres appliqués (sans filtres : toutes les observations). Une
 * observation dont le taxon est absent du catalogue est écartée. `chartRamp` absent ou vide : pas
 * de couleur (la table n'en a pas besoin). `null` : aucune observation retenue.
 */
export function construireSunburstTaxo(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  chartRamp: string[] = [],
): SunburstNode | null {
  const observations = filters ? filterObservations(commune.observations, speciesData, filters) : commune.observations
  if (observations.length === 0) return null

  const racine = brut('root')
  for (const o of observations) {
    const sp = speciesData.get(o['Cd Ref'])
    if (!sp) continue
    const cle = especeKeyFeed(o)
    const noms = NIVEAUX.map((n) => sp[n] || RANG_VIDE)
    // Ids historiques : règne et classe au nom brut, ordre et famille préfixés de leur lignée.
    const ids = [noms[0], noms[1], `${noms[2]}|${noms[1]}|${noms[0]}`, `${noms[3]}|${noms[2]}|${noms[1]}|${noms[0]}`]
    if (cle !== null) racine.especes.add(cle)
    let courant = racine
    for (const id of ids) {
      let enfant = courant.enfants.get(id)
      if (!enfant) {
        enfant = brut(id)
        courant.enfants.set(id, enfant)
      }
      if (cle !== null) enfant.especes.add(cle)
      courant = enfant
    }
    courant.nbObs += o['Nb Obs']
  }
  if (racine.enfants.size === 0) return null

  const versNoeud = (b: Brut, profondeur: number): SunburstNode => {
    const noeud: SunburstNode = { id: b.id, level: NIVEAUX[profondeur], nbEspeces: b.especes.size }
    if (chartRamp.length > 0) noeud.color = pickColor(b.id.split('|')[0], profondeur, chartRamp)
    if (profondeur === NIVEAUX.length - 1) noeud.value = b.nbObs
    else noeud.children = Array.from(b.enfants.values(), (e) => versNoeud(e, profondeur + 1))
    return noeud
  }
  return {
    id: 'root',
    level: 'root',
    nbEspeces: racine.especes.size,
    children: Array.from(racine.enfants.values(), (e) => versNoeud(e, 0)),
  }
}

/** Props du projecteur (famille `sunburst`) : l'arbre dessiné, sans couleur. */
export function proprietesTableSunburstTaxo(
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
): { data: SunburstNode | null } {
  return { data: construireSunburstTaxo(commune, speciesData, filters) }
}
