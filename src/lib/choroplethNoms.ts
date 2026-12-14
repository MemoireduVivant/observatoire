// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les noms de la recherche du choroplèthe (série `backlog-noms-fr`, story 2, D2-2, D2-4, D2-5).
 *
 * La route `/api/choropleth/suggestions` rend de la DONNÉE : `id` et `label` latins (`nom_valide`,
 * `lb_nom`), `vern` brut, `parent` latin. Ce module la nomme pour l'affichage, par le helper
 * unique `nomAffichableTaxon` : un seul endroit traduit. Le filtre posé garde son `id` (D-N2).
 */
import type { ChoroplethDim, ChoroplethFiltre } from './choroplethTaxo'
import { aliasCorrespondant, nomAffichableTaxon, type NomAffichable } from './nomsFr/nomAffichableTaxon'
import { segmentCorrespondant } from './nomVernaculaire'
import type { TaxonRangSupra } from './taxonRang'

/** Rang du `parent` que la route joint à un item (famille d'une espèce, ordre d'une famille…). */
const RANG_DU_PARENT: Partial<Record<ChoroplethDim, TaxonRangSupra>> = {
  espece: 'famille',
  famille: 'ordre',
  ordre: 'classe',
  classe: 'phylum',
  phylum: 'regne',
}

export interface ItemSuggestionChoroplethe {
  id: number | string
  label: string
  vern?: string | null
  parent?: string | null
}

export interface LigneSuggestionChoroplethe {
  /** Le nom à lire : français s'il existe, sinon latin. */
  titre: string
  /** Le latin en sous-ligne quand le titre est français ; `null` sinon (jamais deux fois). */
  latin: { texte: string; italique: boolean } | null
  /** Le parent, traduit s'il a un nom français. */
  parent: string | null
  /** Le nom secondaire (espèce) ou l'alias (rang supra) que la saisie a trouvé (« aussi : X », D-N6), ou `null`. */
  aussi: string | null
}

export function ligneSuggestionChoroplethe(
  rang: ChoroplethDim,
  item: ItemSuggestionChoroplethe,
  saisie = '',
): LigneSuggestionChoroplethe {
  const rangDuParent = RANG_DU_PARENT[rang]
  const parent = item.parent
    ? rangDuParent ? nomAffichableTaxon({ rang: rangDuParent, latin: item.parent }).principal : item.parent
    : null
  // Un groupe INPN (`group2_inpn`) est déjà un nom français.
  if (rang === 'groupe') return { titre: item.label, latin: null, parent, aussi: null }
  const cdRef = rang === 'espece' && typeof item.id === 'number' ? item.id : null
  const nom = nomAffichableTaxon({ rang, latin: item.label, nomVern: item.vern, cdRef })
  return {
    titre: nom.principal,
    latin: nom.secondaire === null ? null : { texte: nom.secondaire, italique: nom.italique },
    parent,
    aussi: rang === 'espece' ? segmentCorrespondant(item.vern, saisie, cdRef, item.label) : aliasCorrespondant(rang, item.label, saisie),
  }
}

/**
 * Le libellé AFFICHÉ d'un filtre posé (pastille, légende, « Affiner dans … »). Un rang supra se
 * recalcule depuis son `id` à chaque rendu : un lien ancien qui porte `choroLabel=Amphibia`
 * s'affiche « Amphibiens » sans migration. Une espèce garde son `label`, posé au choix (le client
 * ne peut pas renommer un `cd_ref_sp`) ; un groupe INPN est déjà français.
 */
export function libelleFiltreChoroplethe(filtre: ChoroplethFiltre): string {
  return nomAffichableFiltreChoroplethe(filtre).principal
}

/**
 * Le nom complet d'un filtre posé, pour l'admin (« Oiseaux (Aves) », D-N13). Une espèce n'a que son
 * `cd_ref_sp` et son libellé : son latin n'est pas connu du client, elle s'affiche par son libellé.
 */
export function nomAffichableFiltreChoroplethe(filtre: ChoroplethFiltre): NomAffichable {
  if (filtre.rang === 'espece' || filtre.rang === 'groupe') {
    return { principal: filtre.label, secondaire: null, nature: 'latin', italique: false }
  }
  return nomAffichableTaxon({ rang: filtre.rang, latin: String(filtre.id) })
}
