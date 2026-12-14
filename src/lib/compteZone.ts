// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le second chiffre d'une zone dans les listes (accueil, sélecteur de la comparaison) : son nombre
 * d'espèces, ou son nombre de taxons quand elle n'a aucune espèce identifiée
 * (story `backlog-zones-taxons-sans-espece`).
 *
 * Une zone dont toutes les observations sont identifiées au-dessus de l'espèce (genre, famille…)
 * compte 0 espèce : le chiffre est juste (`COUNT(DISTINCT cd_ref_sp)`, INV-004), mais « 1 obs.
 * 0 esp. » se lit comme un bug. La route `/api/territoires/stats` sert alors `nb_taxons` sur ces
 * zones-là seulement, et ce module est la règle UNIQUE qui choisit le libellé, pour que les deux
 * surfaces ne divergent pas.
 *
 * ⚠️ Une zone sans observation (`nb_obs = 0`) garde « 0 esp. » : c'est une zone vide du
 * référentiel, pas une zone observée au-dessus de l'espèce. `nb_obs` et `nb_esp` peuvent arriver
 * en chaîne selon le pilote `pg` : comparaison par `Number(...)`.
 */

export interface CompteZone {
  nb_obs: number | string
  nb_esp: number | string
  nb_taxons?: number | string
}

export interface LibelleCompte {
  valeur: number
  unite: 'esp.' | 'taxon' | 'taxons'
}

export function libelleCompteEspeces(zone: CompteZone): LibelleCompte {
  const nbEsp = Number(zone.nb_esp)
  const nbTaxons = Number(zone.nb_taxons ?? 0)
  if (Number(zone.nb_obs) > 0 && nbEsp === 0 && nbTaxons > 0) {
    return { valeur: nbTaxons, unite: nbTaxons > 1 ? 'taxons' : 'taxon' }
  }
  return { valeur: nbEsp, unite: 'esp.' }
}
