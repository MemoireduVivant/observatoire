// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE LIBELLÉ DU BOUTON DE L'ÉTIQUETTE TACTILE (story backlog-smartphone-10, D5), fonction pure.
 *
 * Au doigt, le premier toucher d'un graphique ouvre une étiquette (bandeau) au lieu de filtrer ;
 * le bouton de l'étiquette rejoue le MÊME `onSelect` que le clic souris. Or ce geste est un
 * BASCULE (`applyFilterEvent` → `toggleMultiValue` / `toggleScalarValue`) : sur une valeur déjà
 * dans le filtre, il la RETIRERAIT. D'où trois cas :
 *
 * - rien de posé                         ⇒ « Filtrer sur {valeur} » ;
 * - la valeur est déjà dans le filtre    ⇒ `null` : **aucun bouton qui bascule** (F4, P3-3 : on
 *                                          retire par l'entonnoir, jamais depuis l'étiquette) ;
 * - une AUTRE valeur est posée           ⇒ « Ajouter {valeur} au filtre » si le filtre est multiple
 *                                          (le bascule empile), « Filtrer sur {valeur} » sinon (le
 *                                          scalaire remplace).
 */
import { isValueInFilter } from '@/utils/filterHelpers'

type Valeur = string | number

/** Marqueur de la racine d'une présentation à étiquette : le bandeau n'y ferme rien lui-même. */
export const ATTR_RACINE_ETIQUETTE = 'data-etiquette-tactile'
export const SELECTEUR_RACINE_ETIQUETTE = `[${ATTR_RACINE_ETIQUETTE}]`

/**
 * LE FAIT PUBLIÉ PAR LE BANDEAU (story backlog-visites-11-telephone-bandeau, D11-2) : posé sur
 * `<html>` tant qu'une étiquette est ouverte, il vaut la position du bandeau (`bas` ou `haut`).
 * Un fait neutre : le bandeau ne sait pas qui le lit (la feuille d'une visite guidée s'y replie).
 */
export const ATTR_ETIQUETTE_OUVERTE = 'data-etiquette-ouverte'

/**
 * Variable CSS de la hauteur que le bandeau occupe en bas d'écran, posée sur `<html>` (absente
 * quand il est fermé ou en haut). Le Toaster et la languette d'une visite s'y posent, au-dessus.
 */
export const VAR_HAUTEUR_BANDEAU = '--bandeau-etiquette-bas'

/** Le marqueur du bouton du bandeau qui rejoue le geste (« Filtrer sur … », « Ajouter … au filtre »). */
export const ATTR_ACTION_ETIQUETTE = 'data-etiquette-action'

/**
 * LE CONTRAT D'ACTION DE L'ÉTIQUETTE (story backlog-smartphone-11, D1) : le bouton du bandeau.
 *
 * Forme B, « l'action dérivée du geste » : `ChartTooltipContent.actions` reste le TEXTE du survol
 * (« Cliquez pour… »), et l'action du doigt est ce `{ label, run }`, remis à l'étiquette par
 * `useEtiquetteTactile`. Plutôt que la forme A (l'infobulle porterait des `{ label, run }`), pour
 * trois raisons :
 *
 * 1. le libellé est CALCULÉ (valeur touchée, état du filtre, multiplicité, `libelleActionTactile`) :
 *    aucun texte écrit d'avance par graphique ne le porte, chaque infobulle devrait le recalculer ;
 * 2. le geste neutre `ChartSelection` existe déjà dans toutes les présentations, et sa traduction
 *    appartient au conteneur : `run` rejoue `onSelect(sel)` sans rien apprendre à l'infobulle,
 *    composant de rendu que Nivo re-rend à chaque image de survol ;
 * 3. le pilote (story 10) a déjà cette forme ; la forme A l'aurait réécrit.
 *
 * ⛔ `run` REJOUE le geste existant, il ne l'imite jamais : pas d'`applyFilterEvent` écrit à côté
 * (`docs/store-reference.md`), sans quoi la souris et le doigt divergeraient en silence.
 */
export interface ActionEtiquette {
  label: string
  run: () => void
}

export interface EntreeLibelleAction {
  /** La valeur que le geste émet, comparée au filtre courant (`5` pour mai). */
  valeur: Valeur
  /** Ce que lit le visiteur (« Mai »). Défaut : la valeur. */
  libelle?: string
  /** Le filtre courant de la dimension, tel que la présentation le reçoit pour son surlignage. */
  courant: Valeur | Valeur[] | null | undefined
  /** Le filtre de la dimension empile-t-il ? (`dimensionEstMultiple`) */
  multiple: boolean
}

export function libelleActionTactile({ valeur, libelle, courant, multiple }: EntreeLibelleAction): string | null {
  const nom = libelle ?? String(valeur)
  const pose = courant ?? null
  if (isValueInFilter<Valeur>(pose, valeur)) return null
  const autreValeur = pose !== null && pose !== '' && !(Array.isArray(pose) && pose.length === 0)
  return autreValeur && multiple ? `Ajouter ${nom} au filtre` : `Filtrer sur ${nom}`
}

/**
 * L'aide unique de la famille 1 (story backlog-smartphone-11, T1) : du geste neutre au bouton.
 * `rejouer` est le geste du clic souris (`() => onSelect(sel)`), appelé tel quel par le bouton.
 * `null` quand la valeur est déjà filtrée (F4) : le geste basculerait, aucun bouton ne le porte.
 */
export function actionDeGeste(entree: EntreeLibelleAction & { rejouer: () => void }): ActionEtiquette | null {
  const label = libelleActionTactile(entree)
  return label === null ? null : { label, run: entree.rejouer }
}
