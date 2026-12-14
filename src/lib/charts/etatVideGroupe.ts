// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les trois cas vides d'un groupe en mode « titres dans la page » (story
 * `backlog-sommaire-13b-titres-dans-la-page-cas-limites`, AC2 à AC6, AC8), territoire comme fiche.
 *
 * Module pur : ni React, ni store. Il décide ce que JS sait ; le vide rendu de l'intérieur (un
 * `renderStat` qui rend `null`, un éditorial qui sort vide, un gate de données) n'est connu qu'au
 * rendu, par la règle CSS `[data-groupe-masquable]` de `globals.css`, que seul `'masquable'` pose.
 *
 * | État | Condition | Rendu |
 * |---|---|---|
 * | `absent` (cas 1) | aucun membre au catalogue ; sous `?lock=1`, aucun membre allumé ni éditorial | rien : ni titre, ni pilules |
 * | `toutEteint` (cas 3) | section, au moins une pilule, aucun membre pilotable allumé, aucun éditorial | titre, description, pilules, « Aucune statistique affichée » |
 * | `masquable` (cas 2 possible) | aucun membre pilotable éteint | tout ; caché par CSS si aucun bloc ne rend |
 * | `garde` | un membre pilotable est éteint, ou groupe de racine tout éteint | tout, toujours |
 *
 * ⛔ **Le cas 3 se lit sur les membres allumés, jamais sur `cles.length === 0`** : un graphique
 * allumé mais écarté par ses données vide aussi `cles` (story 6). ⛔ **Un membre pilotable éteint
 * interdit le masquage** : cacher la section cacherait la seule pilule qui le rallume (impasse).
 *
 * Les sections indisponibles sur une fiche (story 7) n'arrivent jamais ici : le noyau de composition
 * les retire, avec leurs graphiques, à l'étape 2 et à l'étape 4.
 */

export type EtatVideGroupe = 'absent' | 'toutEteint' | 'masquable' | 'garde'

export interface EntreeEtatVide {
  /** La section du groupe ; `null` pour un groupe de racine. */
  readonly section: object | null
  /** Les membres du groupe dans le layout (`GroupeAffiche.membres`). */
  readonly membres: readonly string[]
  /** Les clés que le noyau rend dans le groupe (`GroupeAffiche.cles`). */
  readonly cles: readonly string[]
  /** Ce que la surface peut rendre (territoire : registre filtré par l'admin ; fiche : rendables). */
  readonly catalogue: ReadonlySet<string>
  /** Ce qui a une pilule : vide sous `?lock=1`. */
  readonly pilotables: ReadonlySet<string>
  /** Ce que le visiteur a allumé (le store : `visibleStats`, `statsOrder`), rendu ou non. */
  readonly allumees: ReadonlySet<string>
  /** Les éditoriaux de fiche : toujours visibles, jamais pilotables. */
  readonly editoriaux: ReadonlySet<string>
  /** `?lock=1` : rien n'est pilotable, une section sans membre allumé n'a rien à montrer. */
  readonly verrou: boolean
}

export function etatVideDuGroupe(e: EntreeEtatVide): EtatVideGroupe {
  const auCatalogue = e.membres.filter((k) => e.catalogue.has(k))
  if (auCatalogue.length === 0) return 'absent'

  const editorialRendu = e.cles.some((k) => e.editoriaux.has(k))
  const pilotes = auCatalogue.filter((k) => e.pilotables.has(k))
  const pilotesAllumes = pilotes.filter((k) => e.allumees.has(k))

  if (e.verrou) {
    const allumes = auCatalogue.some((k) => !e.editoriaux.has(k) && e.allumees.has(k))
    return allumes || editorialRendu ? 'masquable' : 'absent'
  }
  if (e.section !== null && pilotes.length > 0 && pilotesAllumes.length === 0 && !editorialRendu) return 'toutEteint'
  return pilotesAllumes.length === pilotes.length ? 'masquable' : 'garde'
}
