// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Filtres à valeur unique (backlog-filtres-especes-4, AC4, décision F11).
 *
 * ⛔ La valeur unique n'est plus dite à côté du titre de la liste (story `backlog-filtres-especes-13`,
 * décision PO du 2026-10-06, amende l'AC5 de la story 4) : le verdict ne sert qu'à masquer.
 *
 * Un filtre dont le domaine a au plus une valeur ne filtre rien : il n'est pas rendu. Sur
 * biodivhdf, le menu Règne ne proposait qu'« Animaux », à cause du périmètre de règnes du tenant.
 *
 * ⛔ **La règle est GÉNÉRALE** : aucune clé n'y est nommée, le règne la suit comme les autres.
 *
 * ⛔ **Le verdict se calcule sur le catalogue ENTIER, jamais sur le catalogue filtré**, et c'est
 * pourquoi `verdictValeurUnique` ne reçoit aucun filtre. Sur le catalogue filtré, poser « Classe =
 * Oiseaux » ramènerait le domaine des classes à une valeur : le champ disparaîtrait sous les doigts
 * du visiteur, avec la pilule qui permet de retirer le filtre. Le catalogue servi a déjà traversé
 * le périmètre de règnes du tenant (`getPerimetreRegnes`, côté route) : c'est bien « après le
 * périmètre » que la cardinalité est lue. Le calcul partagé vit dans `catalogueDerivation.ts`
 * (`verdictTaxoPartage`), une fois par catalogue chargé.
 *
 * ⚠️ **Un domaine INCONNU n'est pas un domaine vide.** Catalogue en cours de chargement, colonne
 * absente d'une VM d'ancien schéma : pas de verdict, donc rien de masqué. Masquer tous les champs
 * pendant le chargement les ferait clignoter à chaque visite.
 */
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { ARBRE_TAXO_KEYS, type ArbreTaxoKey } from '@/lib/filterConfig'

export interface VerdictValeurUnique<K extends string> {
  /** Clés dont le domaine connu a au plus une valeur : leur champ n'est pas rendu. */
  masquees: ReadonlySet<K>
}

/** La règle F11, sans aucune connaissance des clés. */
export function verdictValeurUnique<K extends string>(
  domaines: Partial<Record<K, readonly string[]>>,
  cles: readonly K[],
): VerdictValeurUnique<K> {
  const masquees = new Set<K>()
  for (const cle of cles) {
    const domaine = domaines[cle]
    if (!domaine) continue
    if (domaine.length <= 1) masquees.add(cle)
  }
  return { masquees }
}

/**
 * Domaine de chaque rang taxonomique sur un catalogue : ses valeurs non vides, distinctes, sans
 * ordre garanti (seule la cardinalité compte). Catalogue vide ⇒ `{}` (aucun domaine connu).
 */
export function domainesTaxoCatalogue(
  catalogue: readonly EspeceCatalogue[],
): Partial<Record<ArbreTaxoKey, string[]>> {
  if (catalogue.length === 0) return {}
  const ensembles = new Map<ArbreTaxoKey, Set<string>>(ARBRE_TAXO_KEYS.map((k) => [k, new Set()]))
  for (const e of catalogue) {
    for (const cle of ARBRE_TAXO_KEYS) {
      const v = e[cle]
      if (typeof v === 'string' && v) ensembles.get(cle)!.add(v)
    }
  }
  // Colonne sans aucune valeur (VM d'ancien schéma) : domaine INCONNU, donc absent du résultat.
  return Object.fromEntries(
    ARBRE_TAXO_KEYS.filter((k) => ensembles.get(k)!.size > 0).map((k) => [k, [...ensembles.get(k)!]]),
  ) as Partial<Record<ArbreTaxoKey, string[]>>
}
