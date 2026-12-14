// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA SOURCE de `CustomSelect` (story backlog-smartphone-5, D1, D2, D4) : ses options, ses valeurs
 * posées et son écriture, exposées en `SourceChoix`. La liste flottante (grand gabarit) et l'écran
 * de choix (feuille plein écran) la lisent toutes deux : ⛔ jamais une seconde implémentation
 * « mobile » de la même liste.
 *
 * Liste fermée : pas de recherche dans la liste flottante (`avecRecherche: false`, toutes les
 * options, aucun plafond, comme avant). Dans l'écran, recherche locale au-delà du seuil
 * (`SEUIL_LISTE_COURTE`, 12) et plafond d'affichage (`PLAFOND_AFFICHAGE`, 50), D2.
 */

import { useState } from 'react'
import {
  avecRecherche,
  filtrerListeFermee,
  PLAFOND_AFFICHAGE,
  type OptionChoix,
  type SourceChoix,
} from '@/lib/filters/ecranDeChoix'

/** Valeur de l'option de remise à zéro (D4) : ne peut pas être une valeur de données. */
export const VALEUR_TOUS = '\u0000tous'

export interface EntreeSourceListe {
  options: readonly { value: string; label: string }[]
  multiple: boolean
  /** Valeurs posées (multiple : `selected` ; simple : `selectedSingle`). */
  valeurs: readonly string[]
  /** Écriture inchangée : `onToggle` en multiple, `onChange` en simple. */
  onChoisir: (valeur: string) => void
  /**
   * D4 : un choix simple qui accepte le vide porte, dans l'écran, une option de remise à zéro en
   * tête (« Tous les territoires »). Absent : aucune (« Fonds de plan », il y a toujours un fond).
   */
  remiseAZero?: { libelle: string; onClear: () => void }
  /** `true` dans l'écran de choix, `false` pour la liste flottante (aucune recherche). */
  ecran: boolean
  /** Libellé d'une valeur posée mais absente de `options` (facette croisée) : voir `libelleHorsOptions`. */
  libelleHorsOptions?: (valeur: string) => string
}

export function useSourceListe({ options, multiple, valeurs, onChoisir, remiseAZero, ecran, libelleHorsOptions }: EntreeSourceListe): {
  source: SourceChoix
  recherche: boolean
} {
  const [requete, setRequete] = useState('')
  // Le champ reste tant qu'une saisie existe : une facette croisée peut ramener la liste sous le
  // seuil en plein milieu d'une frappe, et démonter le champ fermerait le clavier.
  const recherche = ecran && (avecRecherche({ taille: options.length }) || requete !== '')
  const { options: trouvees, reste } = recherche
    ? filtrerListeFermee(options, requete, PLAFOND_AFFICHAGE)
    : { options: options as readonly OptionChoix[], reste: 0 }

  const tete: OptionChoix[] = ecran && !multiple && remiseAZero && !requete.trim()
    ? [{ value: VALEUR_TOUS, label: remiseAZero.libelle }]
    : []

  // Une valeur cochée que les autres filtres ont retirée des options reste décochable : sans
  // elle, l'écran n'offrirait aucune case pour s'en défaire (la liste flottante avait le ×).
  const orphelines: OptionChoix[] = ecran && multiple && !requete.trim()
    ? valeurs
        .filter((v) => !options.some((o) => o.value === v))
        .map((v) => ({ value: v, label: libelleHorsOptions?.(v) ?? v }))
    : []

  return {
    recherche,
    source: {
      requete: recherche ? requete : '',
      setRequete,
      options: tete.length || orphelines.length ? [...tete, ...orphelines, ...trouvees] : trouvees,
      chargement: false,
      valeurs: tete.length && valeurs.length === 0 ? [VALEUR_TOUS] : valeurs,
      onChoisir: (v) => {
        if (v === VALEUR_TOUS) remiseAZero?.onClear()
        else onChoisir(v)
      },
      multiple,
      reste,
    },
  }
}
