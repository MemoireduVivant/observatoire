// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE NOYAU DE L'ACCORDÉON DES SECTIONS (story `backlog-bandeau-4-accordeon-sections`, D4-2, D4-4,
 * AC2, AC3, AC9). Module pur : ni React, ni store, ni DOM.
 *
 * En disposition `lateral`, la page ne montre qu'une section à la fois, choisie dans le sommaire
 * (règles de l'accordéon, compte rendu du 2026-10-17, §3). Ce module décide :
 *
 * - si l'accordéon est actif, et si l'interrupteur « Une à la fois / Toutes » est proposé
 *   (`regleAccordeon`) ;
 * - quelle section s'ouvre à l'arrivée (`sectionInitiale`), dans l'ordre de priorité du §3 ;
 * - les voisines d'une section, pour « Précédente » et « Suivante » (`voisines`) ;
 * - la section qui porte la carte d'une ancre interne (`sectionDeLAncre`, story `backlog-bandeau-5`).
 *
 * Les entrées sont celles du sommaire (`entreesDuSommaire`, la sortie unique de la surface) : une
 * section indisponible sur cette fiche ou sans membre au catalogue n'en est pas une, elle ne peut
 * donc être ni ouverte ni comptée.
 */
import { FORME_ID_SECTION, type Disposition, type SectionsOuvertes } from '@/lib/layoutMonde'
import { ANCRE_ESPECES_DU_TAXON, ANCRE_STATUTS_ESPECE } from '@/lib/ficheRoutes'
import type { EntreeSommaire } from './composerAffichage'

export interface EntreeRegleAccordeon {
  readonly disposition: Disposition
  readonly sectionsOuvertes: SectionsOuvertes
  /** Le nombre d'entrées du sommaire (sections de la sortie unique). */
  readonly nbEntrees: number
  /** Fiche sous `donneesLimitees` : la page reste en flux (règle 1). */
  readonly donneesLimitees: boolean
  /** Mode présentation (`?view=present`) : il parcourt toutes les cartes du DOM. */
  readonly presentation: boolean
  /** L'interrupteur du visiteur, lu seulement sous `sectionsOuvertes === 'visiteur'`. */
  readonly uneALaFois: boolean
}

export interface RegleAccordeon {
  /** Une seule section à la fois : les autres sont fermées. */
  readonly actif: boolean
  /** L'interrupteur « Une à la fois / Toutes » est proposé au visiteur. */
  readonly interrupteur: boolean
}

const INACTIF: RegleAccordeon = Object.freeze({ actif: false, interrupteur: false })

/**
 * La règle de l'accordéon (D4-2). Il faut au moins deux sections pour qu'en ouvrir une en ferme une
 * autre (règle 1) ; `classique` reste en flux (règle 0) ; `toutes` ne propose rien (D-S25).
 */
export function regleAccordeon(e: EntreeRegleAccordeon): RegleAccordeon {
  if (e.disposition !== 'lateral' || e.sectionsOuvertes === 'toutes') return INACTIF
  if (e.nbEntrees < 2 || e.donneesLimitees || e.presentation) return INACTIF
  if (e.sectionsOuvertes === 'une') return { actif: true, interrupteur: false }
  return { actif: e.uneALaFois, interrupteur: true }
}

/** L'`id` de section porté par un fragment (`#sec-…` ou `sec-…`), ou `null` s'il n'en est pas un. */
export function idDuFragment(fragment: string): string | null {
  const id = fragment.startsWith('#') ? fragment.slice(1) : fragment
  return FORME_ID_SECTION.test(id) ? id : null
}

/**
 * Les ancres internes visées par un fragment ou un lien, et la clé de stat dont la carte les porte
 * (story `backlog-bandeau-5`, D5-12). En accordéon, une carte d'une section jamais ouverte n'est
 * pas montée : son ancre n'existe pas dans le DOM, et rien n'y saute. Arriver sur
 * `/espece/…#statuts-espece` (pilule des cards de `/especes`) ou suivre le lien « voir les N
 * espèces » ouvre donc d'abord la section de la clé.
 *
 * ⛔ Une ancre interne nouvelle qui vise une carte d'une section entre ici. Les `id` sont posés par
 * `BlocStatutsEspece` et `TaxonEspecesTable`, depuis les constantes de `src/lib/ficheRoutes.ts`.
 */
export const CLE_DE_L_ANCRE: Readonly<Record<string, string>> = Object.freeze({
  [ANCRE_STATUTS_ESPECE]: 'fiche.statutsDetail',
  [ANCRE_ESPECES_DU_TAXON]: 'fiche.especes',
})

/** La section qui porte la carte d'une ancre interne (`#…` ou nu), ou `null`. */
export function sectionDeLAncre(fragment: string, sectionDe: ReadonlyMap<string, string>): string | null {
  const id = fragment.startsWith('#') ? fragment.slice(1) : fragment
  const cle = Object.prototype.hasOwnProperty.call(CLE_DE_L_ANCRE, id) ? CLE_DE_L_ANCRE[id] : undefined
  return cle === undefined ? null : sectionDe.get(cle) ?? null
}

/**
 * La section de la première clé de `?stats=` (brut, `a,b,c`) qui en a une ; les clés de racine
 * sont passées. `null` si aucune.
 */
export function sectionDeLaPremiereStat(statsUrl: string | null, sectionDe: ReadonlyMap<string, string>): string | null {
  if (!statsUrl) return null
  for (const cle of statsUrl.split(',')) {
    const section = sectionDe.get(cle.trim())
    if (section !== undefined) return section
  }
  return null
}

export interface EntreeSectionInitiale {
  readonly entrees: readonly EntreeSommaire[]
  /** `location.hash` à l'arrivée. */
  readonly fragment: string
  /** `?stats=` brut à l'arrivée. */
  readonly statsUrl: string | null
  readonly sectionDe: ReadonlyMap<string, string>
  /** `presentation.section_initiale` (déjà écarté par le résolveur s'il ne désigne aucune section). */
  readonly reglee: string | undefined
  /** La section ouverte avant une navigation client (règle 6), sinon `null`. */
  readonly precedente: string | null
}

export interface SectionInitiale {
  readonly ouverte: string | null
  /**
   * La section précédente qu'on n'a pas pu garder parce qu'elle n'affiche rien sur cette page
   * (règle 6) : la page le dit. `null` sinon.
   */
  readonly remplacee: string | null
}

/**
 * La section ouverte à l'arrivée (D4-4) : le fragment (une section, ou une ancre interne, story
 * `backlog-bandeau-5`), puis la section de la première stat de
 * `?stats=`, puis la section déjà ouverte avant une navigation client (règle 6 ; si elle n'affiche
 * rien ici, la première qui affiche), puis le réglage de l'admin, puis la première entrée qui
 * affiche quelque chose, puis la première.
 * Chaque candidat doit être une entrée ; sinon on passe au suivant, sans erreur (D-S23).
 */
export function sectionInitiale(e: EntreeSectionInitiale): SectionInitiale {
  const parId = new Map(e.entrees.map((x) => [x.section.id, x] as const))
  const entree = (id: string | null | undefined) => (id ? parId.get(id) : undefined)

  const parFragment = entree(idDuFragment(e.fragment)) ?? entree(sectionDeLAncre(e.fragment, e.sectionDe))
  if (parFragment) return { ouverte: parFragment.section.id, remplacee: null }
  const parStats = entree(sectionDeLaPremiereStat(e.statsUrl, e.sectionDe))
  if (parStats) return { ouverte: parStats.section.id, remplacee: null }

  const premiere = e.entrees.find((x) => x.affichees.length > 0) ?? e.entrees[0]
  // Règle 6 : la section ouverte avant la navigation reste ouverte, avant le réglage de l'admin
  // (sinon chaque changement de territoire rouvrirait la section réglée) ; vide ici, la première
  // qui affiche quelque chose, et la page le dit.
  const precedente = entree(e.precedente)
  if (precedente) {
    if (precedente.affichees.length > 0 || premiere === precedente) return { ouverte: precedente.section.id, remplacee: null }
    return { ouverte: premiere.section.id, remplacee: precedente.section.id }
  }
  const parReglage = entree(e.reglee)
  if (parReglage) return { ouverte: parReglage.section.id, remplacee: null }
  return { ouverte: premiere?.section.id ?? null, remplacee: null }
}

/** Les entrées voisines d'une section, pour « Précédente » et « Suivante » (règle 7). */
export function voisines(
  entrees: readonly EntreeSommaire[],
  id: string,
): { readonly precedente: EntreeSommaire | null; readonly suivante: EntreeSommaire | null } {
  const i = entrees.findIndex((x) => x.section.id === id)
  if (i === -1) return { precedente: null, suivante: null }
  return { precedente: entrees[i - 1] ?? null, suivante: entrees[i + 1] ?? null }
}
