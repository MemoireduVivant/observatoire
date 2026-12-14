// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * PIED du panneau de filtres plein écran, côté FICHE (story 28-3.3, D8 + correction F19).
 *
 * ⛔ **Pourquoi ces deux wrappers existent, plutôt qu'une prop `nbObsFiltrees: number`
 * descendue des explorables comme le prescrivait D8.**
 *
 * D8 affirme que « les deux explorables disposent déjà de la valeur du bandeau via
 * `useEspeceKpiValues` / `useTaxonKpiValues` ». C'est FAUX, et délibérément : ni
 * `FicheEspeceExplorable` ni `FicheTaxonSupraExplorable` n'appelle ces hooks. Le commentaire de
 * `FicheEspeceExplorable.tsx:298-304` le dit en toutes lettres — « le composant est MONTÉ, la
 * valeur n'est PAS calculée ici (…) un appel de hook au niveau de l'explorable, même gaté par
 * `enabled`, l'y abonnerait quand même » — parce que ces hooks s'abonnent aux slices `rows` /
 * `obsFiltrables` du store fiche et paient un scan `O(n)` à chaque changement de filtre.
 * Suivre D8 à la lettre rouvrirait ce coût **sur tout le parc**, y compris sur les postes de
 * bureau qui ne verront jamais la feuille.
 *
 * ⇒ Le hook est porté par un COMPOSANT monté UNIQUEMENT quand le panneau est ouvert, c'est-à-dire
 * sous `petit`/`moyen` et après un clic. Patron identique à `EspeceKpiEpingle` /
 * `TaxonKpiEpingle` (`FicheKpiSurface.tsx:160` et `:273`), pour la même raison, sans en inventer
 * un second.
 *
 * ⛔ **La valeur reste celle du BANDEAU, jamais `useFicheDerivedData().count`** (F8) : ce dernier
 * compte des COMBINAISONS territoire × période (`territoiresQuery.ts:167`), vaut `null` dans tous
 * les cas nominaux, et n'est posé que sur la branche `tooLarge`.
 *
 * ⚠️ La valeur reste juste même quand le bandeau n'est PAS rendu (chip masqué, KPI épinglé en
 * en-tête) : elle vient du hook, pas du DOM.
 */

import React from 'react'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import { CompteursMenu } from '@/components/navigation/MenuPage'
import {
  useEspeceKpiValues,
  useTaxonKpiValues,
  type UseEspeceKpiValuesInput,
  type UseTaxonKpiValuesInput,
} from './FicheKpiSurface'

interface PiedCallbacks {
  onClose: () => void
  /** Omis ⇒ pas de bouton « Tout effacer » (parité territoire sous verrou). */
  onClearAll?: () => void
  /** `'menu'` : le pied du menu plein écran de la page (story backlog-bandeau-3, D3-11). */
  variante?: 'feuille' | 'menu'
}

export type EspeceFeuillePiedProps = Omit<UseEspeceKpiValuesInput, 'enabled'> & PiedCallbacks

/** Pied de la feuille sur une fiche ESPÈCE. Monté seulement panneau ouvert (cf. ⛔ ci-dessus). */
export function EspeceFeuillePied({ stats, filterable, serverStats = null, onClose, onClearAll, variante }: EspeceFeuillePiedProps) {
  const kpi = useEspeceKpiValues({ stats, filterable, serverStats })
  return <FilterSheetFooter nbObs={kpi.nb_obs} onClose={onClose} onClearAll={onClearAll} variante={variante} />
}

export type TaxonFeuillePiedProps = Omit<UseTaxonKpiValuesInput, 'enabled'> & PiedCallbacks

/** Miroir strict pour la fiche TAXON SUPRA — mêmes règles, même raison. */
export function TaxonFeuillePied({ onClose, onClearAll, variante, ...input }: TaxonFeuillePiedProps) {
  const { kpi } = useTaxonKpiValues(input)
  return <FilterSheetFooter nbObs={kpi.nb_obs} onClose={onClose} onClearAll={onClearAll} variante={variante} />
}

/*
 * LES COMPTEURS DE L'ENTÊTE DU MENU DE LA PAGE, côté fiche (story backlog-bandeau-3, AC9) : même
 * règle que les pieds ci-dessus, pour la même raison. Le hook du bandeau n'est porté que par un
 * composant monté MENU OUVERT (le menu ne rend son entête qu'ouvert) : jamais un scan `O(n)` payé
 * par tout le parc. La valeur est celle du bandeau, jamais `useFicheDerivedData().count`.
 */

/** Espèce : le seul nombre de la tête, les observations (`EspeceStatsKpi` n'a pas de nombre d'espèces). */
export function EspeceCompteursMenu({ stats, filterable, serverStats = null }: Omit<UseEspeceKpiValuesInput, 'enabled'>) {
  const kpi = useEspeceKpiValues({ stats, filterable, serverStats })
  return <CompteursMenu compteurs={[{ n: kpi.nb_obs, singulier: 'observation', pluriel: 'observations' }]} />
}

/** Taxon supra : les espèces et les observations du périmètre affiché. */
export function TaxonCompteursMenu(input: Omit<UseTaxonKpiValuesInput, 'enabled'>) {
  const { kpi } = useTaxonKpiValues(input)
  return (
    <CompteursMenu
      compteurs={[
        { n: kpi.nb_especes, singulier: 'espèce', pluriel: 'espèces' },
        { n: kpi.nb_obs, singulier: 'observation', pluriel: 'observations' },
      ]}
    />
  )
}
