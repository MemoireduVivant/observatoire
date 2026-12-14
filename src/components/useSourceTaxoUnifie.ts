// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA SOURCE du champ « Groupe taxonomique » (`RechercheTaxonUnifiee`, story backlog-smartphone-5,
 * D1) : l'index du noyau pur `src/lib/filters/rechercheTaxonUnifiee.ts`, sa recherche (français et
 * latin, six sections) et sa découverte (« Les plus observés ici »), exposés en `SourceChoix`. La
 * liste flottante et l'écran de choix la lisent toutes deux : ⛔ jamais un second index.
 *
 * L'index n'est construit que source ACTIVE (liste ouverte, écran ouvert) : la barre se re-rend à
 * chaque filtre posé, et un champ fermé n'a rien à indexer.
 *
 * Une option de l'écran porte la clé ET la valeur (`valeurOption`) : une même valeur pourrait
 * exister sous deux rangs, et l'écriture doit savoir lequel.
 */

import { useMemo, useState } from 'react'
import { TYPEAHEAD_MIN_CHARS } from './filters/TypeaheadShell'
import {
  construireIndexTaxoUnifie,
  decouverteTaxoUnifie,
  PUCE_TAXO_UNIFIE,
  rechercherTaxoUnifie,
  type CleTaxoUnifiee,
  type DisponiblesTaxo,
  type EntreeTaxo,
  type EspeceIndexable,
  type NbEspecesTaxo,
} from '@/lib/filters/rechercheTaxonUnifiee'
import type { SourceChoix } from '@/lib/filters/ecranDeChoix'
import { aliasTrouve } from '@/lib/nomsFr/nomAffichableTaxon'

export type GroupeTaxoUnifie = { id: string; titre: string; entrees: EntreeTaxo[] }

const SEP = '\u0000'
/** La valeur d'une option de l'écran : la clé et la valeur, inséparables. */
export const valeurOption = (cle: CleTaxoUnifiee, valeur: string) => `${cle}${SEP}${valeur}`
const lireOption = (v: string) => {
  const i = v.indexOf(SEP)
  return { cle: v.slice(0, i) as CleTaxoUnifiee, valeur: v.slice(i + 1) }
}

/**
 * La seconde ligne d'une suggestion : le nom latin s'il diffère, puis le parent. Toutes les clés
 * sont des rangs supra ou le groupe INPN : la ligne s'écrit en ROMAIN (D-N10, série `backlog-noms-fr`).
 *
 * noms-fr-exempt: le libellé (`e.libelle`) et celui du parent arrivent nommés par l'index du noyau
 * pur (`rechercheTaxonUnifiee.ts`, `libelleValeurFiltre`) ; ce module les dispose, il ne nomme rien.
 */
export function secondaireTaxo(e: EntreeTaxo): string {
  return [e.libelle !== e.valeur ? e.valeur : null, e.parent ? `dans ${e.parent.libelle}` : null]
    .filter(Boolean)
    .join(' · ')
}

/** L'alias que la saisie a trouvé (« aussi : Lépidoptères »), troisième étage de la suggestion, ou `null`. */
export function aussiTaxo(e: EntreeTaxo, requete: string): string | null {
  return aliasTrouve(e.alias, requete, [e.libelle, e.valeur])
}

export interface EntreeSourceTaxoUnifie {
  especes: Iterable<EspeceIndexable> | null
  disponibles: DisponiblesTaxo
  nbEspeces?: NbEspecesTaxo
  selection: Partial<Record<CleTaxoUnifiee, readonly string[]>>
  onToggle: (cle: CleTaxoUnifiee, valeur: string) => void
  /** Liste ou écran ouvert : l'index n'est construit qu'à cette condition. */
  actif: boolean
}

export function useSourceTaxoUnifie({ especes, disponibles, nbEspeces, selection, onToggle, actif }: EntreeSourceTaxoUnifie): {
  source: SourceChoix
  query: string
  setQuery: (q: string) => void
  groupes: GroupeTaxoUnifie[]
  entrees: EntreeTaxo[]
  enRecherche: boolean
} {
  const [query, setQuery] = useState('')

  const index = useMemo(
    () => (actif && especes ? construireIndexTaxoUnifie(especes, disponibles, nbEspeces) : []),
    [actif, especes, disponibles, nbEspeces],
  )

  const enRecherche = query.trim().length >= TYPEAHEAD_MIN_CHARS
  const groupes: GroupeTaxoUnifie[] = useMemo(() => {
    if (!actif) return []
    if (enRecherche) {
      return rechercherTaxoUnifie(index, query).map((s) => ({ id: s.cle, titre: s.titre, entrees: s.entrees }))
    }
    const decouverte = decouverteTaxoUnifie(index, disponibles)
    return decouverte.length > 0 ? [{ id: 'decouverte', titre: 'Les plus observés ici', entrees: decouverte }] : []
  }, [actif, enRecherche, index, query, disponibles])

  const entrees = useMemo(() => groupes.flatMap((g) => g.entrees), [groupes])

  const valeurs = useMemo(
    () => Object.entries(selection).flatMap(([cle, vs]) => (vs ?? []).map((v) => valeurOption(cle as CleTaxoUnifiee, v))),
    [selection],
  )

  return {
    query,
    setQuery,
    groupes,
    entrees,
    enRecherche,
    source: {
      requete: query,
      setRequete: setQuery,
      options: groupes.flatMap((g) =>
        g.entrees.map((e) => {
          const secondaire = secondaireTaxo(e)
          const detail = secondaire ? `${PUCE_TAXO_UNIFIE[e.cle]} · ${secondaire}` : PUCE_TAXO_UNIFIE[e.cle]
          // L'écran porte un `detail` texte : l'alias trouvé s'y ajoute, comme au choroplèthe.
          const aussi = aussiTaxo(e, query)
          return {
            value: valeurOption(e.cle, e.valeur),
            label: e.libelle,
            groupe: g.titre,
            detail: aussi ? `${detail} · aussi : ${aussi}` : detail,
            // D-N10 : rangs supra et groupes INPN seulement, aucun latin d'espèce : romain.
            detailRomain: true,
            ...(e.nbEspeces !== undefined ? { compte: e.nbEspeces } : {}),
          }
        }),
      ),
      chargement: false,
      valeurs,
      onChoisir: (v) => {
        const { cle, valeur } = lireOption(v)
        onToggle(cle, valeur)
      },
      multiple: true,
    },
  }
}
