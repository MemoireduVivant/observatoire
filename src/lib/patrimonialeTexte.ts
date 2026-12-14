// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce qu'on DIT de la définition patrimoniale de l'instance (story
 * `backlog-patrimoniale-definition-instance`, AC7) : la phrase de méthode du cadre d'information
 * de la stat « Espèces patrimoniales » et le libellé de la pastille de l'accueil Espèce.
 *
 * ⛔ **Aucun texte public n'énumère les catégories en dur** : il se génère ici, depuis la
 * définition RÉSOLUE. Un texte figé dirait « CR, EN, VU, NT ou DD » à une instance qui a réglé
 * autre chose, et la liste contredirait son propre mode d'emploi.
 *
 * Module pur, client comme serveur.
 */
import { LR_DISPARU_CATEGORIES, LR_SEVERITY_RANK } from './especeStatuts'
import type { DefinitionPatrimoniale } from './patrimoniale'

const DISPARUES: ReadonlySet<string> = new Set(LR_DISPARU_CATEGORIES)

/** Codes retenus, dans l'ordre de gravité, séparés entre menaces (et autres) et disparues. */
function codesParFamille(definition: DefinitionPatrimoniale): { autres: string[]; disparues: string[] } {
  const tries = [...definition.categoriesLr].sort(
    (a, b) => (LR_SEVERITY_RANK[a] ?? Number.MAX_SAFE_INTEGER) - (LR_SEVERITY_RANK[b] ?? Number.MAX_SAFE_INTEGER)
  )
  return { autres: tries.filter((c) => !DISPARUES.has(c)), disparues: tries.filter((c) => DISPARUES.has(c)) }
}

/** « A », « A ou B », « A, B ou C ». */
function joindreOu(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} ou ${items[items.length - 1]}`
}

/** La part Liste rouge d'une phrase, ou `null` si aucune catégorie n'est retenue. */
function partListeRouge(definition: DefinitionPatrimoniale, disparues: 'disparue' | 'disparues'): string | null {
  const { autres, disparues: codesDisparues } = codesParFamille(definition)
  const items = [...autres]
  if (codesDisparues.length > 0) items.push(`${disparues} (${codesDisparues.join(', ')})`)
  if (items.length === 0) return null
  return autres.length > 0 ? `classées ${joindreOu(items)}` : joindreOu(items)
}

/**
 * Phrase de méthode, en tête du cadre d'information de la stat (territoire). Le texte saisi par
 * l'admin, s'il y en a un, vient APRÈS : il ne la remplace pas.
 */
export function phraseMethodePatrimoniale(definition: DefinitionPatrimoniale): string {
  const lr = partListeRouge(definition, 'disparues')
  if (lr === null) {
    return definition.protection
      ? 'Sont retenues les espèces protégées. La Liste rouge n’entre pas dans la définition.'
      : 'Aucune catégorie de Liste rouge n’est retenue, ni la protection : aucune espèce n’est patrimoniale sur cet observatoire.'
  }
  const base = `Sont retenues les espèces ${lr} dans la Liste rouge qui fait foi sur cet observatoire`
  return definition.protection ? `${base}, et les espèces protégées.` : `${base}. La protection seule ne suffit pas.`
}

/** Résumé court, pour la pastille « Patrimoniales : … » de l'accueil Espèce. */
export function resumeDefinitionPatrimoniale(definition: DefinitionPatrimoniale): string {
  const { autres, disparues } = codesParFamille(definition)
  const items = [...autres]
  if (disparues.length > 0) items.push(`disparue (${disparues.join(', ')})`)
  const lr = items.length > 0 ? `Liste rouge ${joindreOu(items)}` : null
  if (lr && definition.protection) return `${lr}, ou protégée`
  if (lr) return lr
  return definition.protection ? 'protégée' : 'aucune catégorie retenue'
}

/** « A », « A et B », « A, B et C ». */
function joindreEt(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`
}

const SELECTION_SUIT_LE_VERDICT = 'la sélection des espèces suit toujours la Liste rouge qui fait foi sur cet observatoire.'

/**
 * Phrase du cadre « Méthode » quand des colonnes de Listes rouges sont affichées (story
 * `backlog-liste-patrimoniale-colonnes-lr`, AC8), après {@link phraseMethodePatrimoniale}. Elle
 * nomme les colonnes par leurs en-têtes, dit que la première trie le tableau (elles remplacent
 * « Statut LR », amendement du 2026-10-11) et que la sélection n'en dépend pas (D-LR1). `null` sans
 * colonne : aucune phrase de plus.
 */
export function phraseColonnesLr(colonnes: ReadonlyArray<{ libelle: string }>): string | null {
  if (colonnes.length === 0) return null
  const noms = joindreEt(colonnes.map((c) => c.libelle))
  return colonnes.length === 1
    ? `La colonne ${noms} montre le statut de chaque espèce dans cette liste et trie le tableau ; ${SELECTION_SUIT_LE_VERDICT}`
    : `Les colonnes ${noms} montrent le statut de chaque espèce dans ces listes, le tableau est trié sur la première ; ${SELECTION_SUIT_LE_VERDICT}`
}
