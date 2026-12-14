// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * État vide NOMMÉ de la fiche (story `backlog-filtres-especes-11-heritage-fiche`, AC7) : branche
 * `FicheEtatVide` (composant pur) sur le store de la fiche. Il lit les filtres posés, en tire la
 * cause (`causeEtatVide`) et câble une sortie par axe ; le bouton principal garde son rôle et son
 * libellé d'avant (`sortie`, story `backlog-fiche-filtre-sous-seuil`).
 *
 * Les retraits passent par `applyFilterEvent` et les actions du store, comme les pastilles de la
 * barre de filtres : jamais une écriture directe de l'état.
 */
import React from 'react'
import FicheEtatVide from './FicheEtatVide'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { causeEtatVide, type AxeSortieEtatVide } from '@/lib/fiches/etatVideCause'
import type { FicheGrain } from '@/lib/fiches/ficheGrainCopy'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

export interface FicheEtatVideFiltresProps {
  nom?: string
  /** Grain `espece` : le nom français de l'espèce, relayé à `FicheEtatVide`. */
  nomFrancais?: string | null
  grain?: FicheGrain
  sortie: 'lieu' | 'tout'
  /** Matière de zone de la fiche : nomme les lieux de la cause (le code à défaut). */
  availableTerritoires: readonly AvailableTerritoire[]
}

const liste = <T,>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v])

export default function FicheEtatVideFiltres({ nom, nomFrancais, grain = 'espece', sortie, availableTerritoires }: FicheEtatVideFiltresProps) {
  const { filters, applyFilterEvent, setAnnee, reset, resetGeographic, clearSelectedAnnees } = useFicheFilters()
  const defautAnneeDebut = useFicheStore((s) => s.adminDefaultAnneeDebut)
  const nomLieu = (code: string) => availableTerritoires.find((t) => t.code_zone === code)?.nom_zone ?? code
  const { phrase, sorties } = causeEtatVide(filters, nomLieu, defautAnneeDebut)

  const source = (axe: AxeSortieEtatVide) => `fiche.etatVide.sortie.${axe}`
  const retirer: Record<AxeSortieEtatVide, () => void> = {
    lieu: resetGeographic,
    mois: () => liste(filters.temporal).forEach((m) => applyFilterEvent({ axis: 'temporal', value: m, source: source('mois') })),
    annees: clearSelectedAnnees,
    periode: () => setAnnee(null, null),
    taxo: () => applyFilterEvent({ axis: 'taxo', value: null, source: source('taxo') }),
    groupe: () => liste(filters.groupe).forEach((g) => applyFilterEvent({ axis: 'groupe', value: g, source: source('groupe') })),
    listeRouge: () =>
      liste(filters.listeRouge).forEach((k) => applyFilterEvent({ axis: 'listeRouge', value: k, source: source('listeRouge') })),
    statutReglementaire: () =>
      liste(filters.statutReglementaire).forEach((t) =>
        applyFilterEvent({ axis: 'statutReglementaire', value: t, source: source('statutReglementaire') })
      ),
  }

  return (
    <FicheEtatVide
      nom={nom}
      nomFrancais={nomFrancais}
      grain={grain}
      sortie={sortie}
      onReset={sortie === 'tout' ? reset : resetGeographic}
      cause={phrase}
      sorties={sorties.map((s) => ({ libelle: s.libelle, onClick: retirer[s.axe] }))}
    />
  )
}
