// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Ce que le lecteur voit tant qu'il n'a pas approché la carte (story 28-5.2), sur la fiche
 * espèce (`EspeceCarteOccurrenceSection`) comme sur la fiche taxon (`FicheTaxonCrossFilterBinding`,
 * story `backlog-sommaire-2`).
 *
 * ⚠️ **Markup repris de `EspeceMapClientLoader.tsx:24-33`, pas inventé** : même hauteur
 * réservée (`ESPECE_MAP_HEIGHT_CLASSES`, source unique dans `especeMapHeight.ts`,
 * partagée avec le loader et avec la racine d'`EspeceMap`), même
 * `role="status"` + `aria-busy`. Zéro CLS à concevoir, zéro a11y à réinventer, et
 * surtout, la hauteur vient de la CONSTANTE : la recopier en littéral ferait diverger le
 * placeholder de la carte au premier changement de hauteur, silencieusement.
 *
 * ⛔ **Un module à lui, et ce n'est pas du rangement** (story `backlog-sommaire-2`). Il vivait
 * dans `EspeceCarteOccurrenceSection.tsx` ; la fiche taxon en a besoin aussi, or trois fichiers
 * de tests mockent cette section avec sa seule exportation par défaut
 * (`kpiEpingleRendu`, `ficheEspeceFiltresToujoursPresents`, `ficheSections`) : un placeholder
 * importé de là y vaudrait une exportation manquante, au premier rendu, celui qui le montre.
 * Même raison qu'à l'origine pour ne pas l'importer du loader, que onze fichiers mockent.
 */

import { ESPECE_MAP_COINS_CLASSES, propsBoiteCarte } from './especeMapHeight'

export default function PlaceholderCarte() {
  return (
    <div
      {...propsBoiteCarte()}
      role="status"
      aria-busy="true"
      aria-label="Chargement de la carte"
    >
      <div className={`w-full h-full ${ESPECE_MAP_COINS_CLASSES} bg-gray-100 animate-pulse`} />
    </div>
  )
}
