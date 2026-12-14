// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE BRANCHEMENT DE LA LISTE DU SOMMAIRE, ÉCRIT UNE FOIS (story `backlog-bandeau-5`, D5-6). La même
 * `ListeSommaire` est rendue par trois contenants : le panneau du bouton flottant (`SectionTOC`), le
 * menu plein écran (`MenuPage`) et le bandeau latéral (`SommaireDuBandeau`). Ce qu'ils décident de
 * la même façon vit ici, sans store ni état :
 *
 * - le prédicat « ce contenant montre-t-il un sommaire » (`sommaireRendu`) ;
 * - la section courante (`couranteDuSommaire`) : la section ouverte en accordéon actif, sinon celle
 *   que l'unique observateur de la page publie (D11) ;
 * - les deux props de l'accordéon de la liste (`brancherAccordeon`) ;
 * - le geste « aller à une section » une fois le contenant fermé, s'il y a quelque chose à fermer
 *   (`allerALaSection`), et le focus sur la section atteinte (`focaliserSection`).
 *
 * ⛔ Pas de quatrième copie : un contenant nouveau lit ce module.
 */
import { cibleDuSaut, sauterVersSection } from '@/hooks/useCurrentSection'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'
import { sommaireActif, type DispositifSections } from '@/lib/layoutMonde'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import type { ListeSommaireProps } from './ListeSommaire'

/** Le sommaire d'un contenant : les MÊMES données que `SectionTOC` (dispositif, entrées, bascule). */
export interface SommaireDeLaPage {
  dispositif: DispositifSections
  sections: readonly EntreeSommaire[]
  /** La bascule des cases du chipset ; lue seulement si l'admin permet les pilules. */
  onBasculer?: (cle: string) => void
  /** L'accordéon des sections de la page (story `backlog-bandeau-4`). */
  accordeon?: AccordeonPage
}

/** Le contenant montre un sommaire : au moins une section au monde (D-S4) et une entrée. */
export function sommaireRendu(sommaire: SommaireDeLaPage | undefined): sommaire is SommaireDeLaPage {
  return sommaire !== undefined && sommaireActif(sommaire.dispositif) && sommaire.sections.length > 0
}

/** L'accordéon est-il actif sur cette page ? */
export function enAccordeon(accordeon: AccordeonPage | undefined): accordeon is AccordeonPage {
  return accordeon?.actif === true
}

/** La section courante de la liste (D4-16) : l'ouverte en accordéon actif, sinon l'observée. */
export function couranteDuSommaire(accordeon: AccordeonPage | undefined, observee: string | null): string | null {
  return enAccordeon(accordeon) ? accordeon.ouverte : observee
}

/** Les deux props de l'accordéon de `ListeSommaire` (nœuds `aria-expanded`, interrupteur). */
export function brancherAccordeon(
  accordeon: AccordeonPage | undefined,
  courante: string | null,
): Pick<ListeSommaireProps, 'accordeon' | 'interrupteur'> {
  return {
    accordeon: enAccordeon(accordeon) ? { ouverte: courante } : undefined,
    interrupteur: accordeon?.interrupteur ? { uneALaFois: accordeon.uneALaFois, onBasculer: accordeon.basculerInterrupteur } : undefined,
  }
}

/**
 * Le focus sur la section atteinte (AC14 de `backlog-bandeau-3`) : la cible même du saut
 * (`cibleDuSaut` : son en-tête dans la page, sinon sa première ancre). Un nœud non focalisable
 * reçoit `tabindex="-1"` le temps du focus. `preventScroll` : le défilement est celui du saut.
 */
export function focaliserSection(section: string): void {
  const cible = cibleDuSaut(section)
  if (!cible) return
  if (!cible.hasAttribute('tabindex')) {
    cible.setAttribute('tabindex', '-1')
    cible.addEventListener('blur', () => cible.removeAttribute('tabindex'), { once: true })
  }
  cible.focus({ preventScroll: true })
}

/**
 * Aller à une section : en accordéon actif, elle s'ouvre (l'accordéon remonte en haut de la section
 * et met le focus sur son titre, règle 2) ; sinon la page y saute et le focus va sur elle. Rend
 * `false` s'il n'y avait rien à atteindre (aucune ancre dans la page, fiche en chargement) : le
 * contenant décide alors où rendre le focus.
 */
export function allerALaSection(section: string, accordeon: AccordeonPage | undefined): boolean {
  if (enAccordeon(accordeon)) {
    accordeon.ouvrirParGeste(section)
    return true
  }
  if (!cibleDuSaut(section)) return false
  sauterVersSection(section)
  focaliserSection(section)
  return true
}
