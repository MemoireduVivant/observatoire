// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook de remontée d'UN cran de la chaîne de drill taxonomique d'une fiche taxon
 * (Epic 18, story 18-64 — ADR-18D-02/-03/-04/-06/-09).
 *
 * MIROIR STRUCTUREL de `useDrillBack` (territoire) — JAMAIS son réemploi :
 *  - il lit/écrit le **ficheStore** isolé (`useFicheStore`, context-scoped), JAMAIS le
 *    singleton territoire `useAppStore` (interdiction dure AD1/CS4, garde grep §8.1) ;
 *  - il n'importe NI `useDrillBack` (miroir, pas réemploi) NI `useRouter`/`router.push`
 *    (drill IN-PLACE pur store, ADR-18D-09 : zéro navigation, zéro re-fetch) ;
 *  - le « niveau courant » est dérivé par l'UNIQUE point de verrou `getFicheDrillLevel`
 *    (18-63, ADR-18D-01) — jamais une notion de cran réinventée ici.
 *
 * BORNE NON NÉGOCIABLE (ADR-18D-02) : la remontée ne dépasse JAMAIS le rang de la fiche.
 * C'est `popTaxoChain`/`getFicheDrillLevel` (chaîne tronquée sous `rangFiche`) qui le
 * garantit structurellement — ici on ne fait que LIRE leur résultat. Le franchissement
 * au-dessus du taxon de la fiche est le rôle exclusif du fil d'Ariane, pas de la pilule.
 *
 * Signature (cadrage §5.3) : `useFicheDrillBack(rangFiche, nomFiche) → { pilule, popOneLevel }`.
 *  - `pilule === null` AU PLANCHER (`currentCol === null`) ⇒ AUCUNE pilule rendue (la
 *    PRÉSENCE d'une pilule EST l'unique signal qu'on a quitté le départ, ADR-18D-06) ;
 *  - sinon `{ labelParent, depth }` où `labelParent` nomme le niveau où le clic RAMÈNE (parité
 *    `useDrillBack`) : la valeur du maillon courant APRÈS `popTaxoChain`, sinon le taxon de la
 *    fiche (`nomFiche`) au retour au plancher, traduite ; `depth` est le nombre de crans jusqu'au
 *    plancher (jauge de profondeur, Q3). Lu après la remontée, jamais « un cran au-dessus dans la
 *    chaîne » : l'axe `taxo` est unique, poser `famille` écrase `ordre`, et le retour depuis la
 *    famille ramène au `group2` ou au plancher.
 */
import { useCallback, useMemo } from 'react'
import {
  getFicheDrillLevel,
  popTaxoChain,
  MAILLON_STORE_AXIS,
  TAXO_CHAIN,
} from '@/lib/fiches/ficheDrillLevel'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { translateTaxonLabel } from '@/utils/formatters'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'

/** Données de rendu de la pilule mono-cran (ADR-18D-04). */
export interface FicheDrillPilule {
  /** Libellé après « ← » : le niveau où le clic ramène (maillon après remontée, sinon la fiche). */
  labelParent: string
  /** Profondeur de drill (≥ 1) = nombre de crans jusqu'au plancher → jauge (Q3). */
  depth: number
}

export interface UseFicheDrillBack {
  /** `null` au plancher (aucune pilule rendue, ADR-18D-06) ; sinon données de la pilule. */
  pilule: FicheDrillPilule | null
  /** Remonte d'EXACTEMENT un cran (borné au rang fiche). No-op sûr au plancher. */
  popOneLevel: () => void
}

/** Première valeur d'un axe (scalaire ou tableau) — `null` si vide. */
function firstAxisValue(v: string | string[] | null | undefined): string | null {
  if (v == null) return null
  if (Array.isArray(v)) return v.length > 0 ? v[0] : null
  return v
}

export function useFicheDrillBack(rangFiche: TaxonRang, nomFiche: string): UseFicheDrillBack {
  const filters = useFicheStore((s) => s.filters)
  const popDrillChain = useFicheStore((s) => s.popDrillChain)

  const pilule = useMemo<FicheDrillPilule | null>(() => {
    const { currentCol } = getFicheDrillLevel(rangFiche, filters)
    if (currentCol === null) return null // plancher ⇒ aucune pilule (ADR-18D-06)

    // Destination du clic : le maillon courant de l'état APRÈS remontée, lu sur le bon axe store
    // (table déclarative 18-63) ; au plancher, le taxon de la fiche.
    const apres = popTaxoChain(rangFiche, filters)
    const colApres = getFicheDrillLevel(rangFiche, apres).currentCol
    const destination = colApres === null
      ? nomFiche
      : firstAxisValue(MAILLON_STORE_AXIS[colApres] === 'groupe' ? apres.groupe : apres.taxo)
    if (!destination) return null // axe incohérent (ne devrait pas arriver) ⇒ pas de pilule
    const labelParent = translateTaxonLabel(destination)

    // Profondeur = nombre de pops jusqu'au plancher. Dérivée via la SEULE API publique 18-63
    // (`popTaxoChain`/`getFicheDrillLevel`) — pas de ré-implémentation de la logique « actif ».
    // Garde de terminaison `TAXO_CHAIN.length` (la boucle converge : chaque pop retire le
    // maillon le plus profond ; la garde n'est qu'un filet anti-boucle).
    let depth = 0
    let cursor = filters
    while (getFicheDrillLevel(rangFiche, cursor).currentCol !== null && depth < TAXO_CHAIN.length) {
      cursor = popTaxoChain(rangFiche, cursor)
      depth++
    }

    return { labelParent, depth }
  }, [rangFiche, nomFiche, filters])

  const popOneLevel = useCallback(() => {
    popDrillChain(rangFiche)
  }, [popDrillChain, rangFiche])

  return { pilule, popOneLevel }
}
