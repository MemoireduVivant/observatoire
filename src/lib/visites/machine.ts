// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La machine d'étapes d'une visite, story `backlog-visites-1-moteur` (D1-3).
 *
 * `(etat, evenement) → etat`, sans DOM, sans store, sans horloge (garde `visitesCablage.test.ts`).
 * Tout ce qui touche au monde (chercher l'ancre, brancher l'attente, naviguer, afficher) est fait
 * par l'orchestrateur, qui lit l'état produit ici.
 *
 * Un événement qui n'a pas de sens dans la phase courante rend l'état INCHANGÉ (même référence) :
 * une attente remplie en retard, après un « Passer », ne fait pas sauter une étape.
 */
import type { Etape, Parcours } from './types'

export type EtatVisite =
  | { phase: 'inactive' }
  /**
   * L'étape `index` porte un signal `pret` (story `backlog-visites-10-etape-resultat`, D10-2) :
   * l'orchestrateur attend que la page ait peint le changement, aucune bulle n'est affichée (D10-6).
   * `aller` : naviguer d'abord là, comme en recherche.
   */
  | { phase: 'preparation'; parcours: Parcours; index: number; aller?: string }
  /** L'étape `index` cherche son ancre. `aller` : naviguer d'abord là (un « Passer » avec `siPasse`). */
  | { phase: 'recherche'; parcours: Parcours; index: number; aller?: string }
  /**
   * L'étape `index` est affichée : sur sa cible (`ancre`), centrée parce que la cible manque
   * (`introuvable`), ou sans cible par nature (`aucune` : une carte, ou une bulle sans ancre).
   */
  | { phase: 'etape'; parcours: Parcours; index: number; cible: 'ancre' | 'introuvable' | 'aucune' }
  | { phase: 'terminee'; parcours: Parcours }
  | { phase: 'quittee'; parcours: Parcours; index: number }

export type EvenementVisite =
  | { type: 'demarrer'; parcours: Parcours; index?: number }
  /** Le signal `pret` de l'étape est vrai et la page est peinte (ou le délai de secours a tranché). */
  | { type: 'pret' }
  | { type: 'ancreTrouvee' }
  | { type: 'ancreIntrouvable' }
  | { type: 'attenteRemplie' }
  /**
   * La cible de l'étape `index` a quitté la page : la chercher de nouveau (story
   * `backlog-visites-13-retours-2026-10-29`, D13-5). Sans effet si la visite n'affiche plus cette
   * étape : une relance en retard (l'effet de route lié à l'ancien index) ne défait jamais une
   * avance. C'était `demarrer`, accepté en toute phase : mesuré le 2026-10-29, l'étape remplie par sa
   * route revenait en arrière et attendait 8 s une cible restée sur la page d'avant.
   */
  | { type: 'rechercher'; index: number }
  | { type: 'passer' }
  | { type: 'quitter' }
  | { type: 'terminer' }

export const ETAT_INITIAL: EtatVisite = { phase: 'inactive' }

function entrer(parcours: Parcours, index: number, aller?: string): EtatVisite {
  const etape = parcours.etapes[index]
  if (!etape) return { phase: 'terminee', parcours }
  if (etape.forme === 'bulle' && etape.pret !== undefined) {
    return aller === undefined
      ? { phase: 'preparation', parcours, index }
      : { phase: 'preparation', parcours, index, aller }
  }
  return entrerPret(parcours, index, aller)
}

/** L'étape, page prête : rien à chercher, ou la recherche de sa cible. */
function entrerPret(parcours: Parcours, index: number, aller?: string): EtatVisite {
  const etape = parcours.etapes[index]
  if (!etape) return { phase: 'terminee', parcours }
  // Une carte, ou une bulle sans ancre (D6-4) : rien à chercher.
  if (etape.forme === 'carte' || etape.ancre === undefined) return { phase: 'etape', parcours, index, cible: 'aucune' }
  return aller === undefined
    ? { phase: 'recherche', parcours, index }
    : { phase: 'recherche', parcours, index, aller }
}

function indexDeDepart(parcours: Parcours, index: number | undefined): number {
  return index !== undefined && Number.isInteger(index) && index >= 0 && index < parcours.etapes.length
    ? index
    : 0
}

/** L'étape suivante, ou celle que `reprendreA` nomme si elle vient après (D5-4) ; jamais un retour en arrière. */
function indexDeReprise(parcours: Parcours, index: number, reprendreA: string | undefined): number {
  if (reprendreA === undefined) return index + 1
  const cible = parcours.etapes.findIndex((e) => e.id === reprendreA)
  return cible > index ? cible : index + 1
}

export function transition(etat: EtatVisite, evt: EvenementVisite): EtatVisite {
  if (evt.type === 'demarrer') return entrer(evt.parcours, indexDeDepart(evt.parcours, evt.index))
  if (etat.phase !== 'preparation' && etat.phase !== 'recherche' && etat.phase !== 'etape') return etat

  switch (evt.type) {
    case 'pret':
      if (etat.phase !== 'preparation') return etat
      // La navigation d'un « Passer » a déjà eu lieu pendant la préparation : jamais deux fois.
      return entrerPret(etat.parcours, etat.index)
    case 'ancreTrouvee':
    case 'ancreIntrouvable':
      if (etat.phase !== 'recherche') return etat
      return {
        phase: 'etape',
        parcours: etat.parcours,
        index: etat.index,
        cible: evt.type === 'ancreTrouvee' ? 'ancre' : 'introuvable',
      }
    case 'attenteRemplie':
      if (etat.phase !== 'etape') return etat
      return entrer(etat.parcours, etat.index + 1)
    case 'passer': {
      // Pendant la préparation, l'étape n'est pas affichée : rien à passer (AC2). Un « Passer »
      // tardif de la bulle d'avant ne doit pas sauter l'étape résultat.
      if (etat.phase === 'preparation') return etat
      const etape = etat.parcours.etapes[etat.index]
      const siPasse = etape?.forme === 'bulle' ? etape.siPasse : undefined
      return entrer(etat.parcours, indexDeReprise(etat.parcours, etat.index, siPasse?.reprendreA), siPasse?.aller)
    }
    case 'rechercher':
      if (etat.phase !== 'etape' || etat.index !== evt.index) return etat
      return entrer(etat.parcours, etat.index)
    case 'quitter':
      return { phase: 'quittee', parcours: etat.parcours, index: etat.index }
    case 'terminer':
      return { phase: 'terminee', parcours: etat.parcours }
  }
}

/** L'étape en cours, ou `null` hors d'une phase active. */
export function etapeCourante(etat: EtatVisite): Etape | null {
  if (etat.phase !== 'preparation' && etat.phase !== 'recherche' && etat.phase !== 'etape') return null
  return etat.parcours.etapes[etat.index] ?? null
}
