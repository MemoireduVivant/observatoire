// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Suggestions d'un champ de rang de l'accueil Espèce (backlog-filtres-especes-4, AC1, décision F5).
 *
 * Les rangs ne sont plus des listes déroulantes : le visiteur tape le début d'un nom de famille au
 * lieu de parcourir des centaines de valeurs. Ce noyau pur filtre les options déjà dérivées par
 * `optionsMenusPartage` (catalogue filtré par les AUTRES filtres) : aucune source de données neuve.
 *
 * Recherche sur le libellé français ET sur le latin, comme le champ unifié du territoire, dont la
 * normalisation est réutilisée (`normaliserRecherche`) : le visiteur tape « libellules », le
 * naturaliste tape « Odonata ». Les alias du fichier des noms (« Passériformes » pour Passereaux)
 * sont cherchés aussi ; la ligne les montre par `aliasTrouve` quand la saisie les a trouvés.
 */
import { normaliserRecherche } from '@/lib/filters/rechercheTaxonUnifiee'
import type { OptionMenu } from './catalogueDerivation'

/** Borne d'affichage : au-delà, le champ invite à affiner la saisie. */
export const MAX_SUGGESTIONS_RANG = 50

export function filtrerSuggestionsRang(
  options: readonly OptionMenu[],
  requete: string,
  max = MAX_SUGGESTIONS_RANG,
): { visibles: OptionMenu[]; total: number } {
  // Une valeur sans aucune espèce (portée par des taxons non-espèces seulement, INV-004) ne filtre rien.
  options = options.filter((o) => o.nbEspeces > 0)
  const q = normaliserRecherche(requete)
  if (!q) return { visibles: options.slice(0, max), total: options.length }
  const debut: OptionMenu[] = []
  const milieu: OptionMenu[] = []
  for (const o of options) {
    const termes = [normaliserRecherche(o.label), normaliserRecherche(o.value), ...(o.alias ?? []).map(normaliserRecherche)]
    if (termes.some((t) => t.startsWith(q))) debut.push(o)
    else if (termes.some((t) => t.includes(q))) milieu.push(o)
  }
  const trouvees = [...debut, ...milieu]
  return { visibles: trouvees.slice(0, max), total: trouvees.length }
}
