// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useMemo } from 'react'
import { useChartRamp } from '../hooks/useChartRamp'
import { hexToRgb } from '../utils/colors'
import { ClipboardList, MousePointerClick } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { isValueInFilter } from '../utils/filterHelpers'
import { formatNumberFull } from '../utils/formatters'
import { libellesValeursFiltre } from '../lib/filterConfig'
import { comparerNomsAffiches, nomAffichableTaxon, type NomAffichable } from '../lib/nomsFr/nomAffichableTaxon'
import { nomsVernaculairesSecondaires } from '../lib/nomVernaculaire'
import { useFilteredSpecies, type SpeciesTableRow } from '../hooks/useFilteredSpecies'
import SpeciesTableSortIcon from './SpeciesTableSortIcon'
import NoDataAnimation from '@/components/NoDataAnimation'
import { FicheTaxonLink } from '@/components/FicheTaxonLink'
import { EtiquetteDiffusion } from '@/components/EtiquetteDiffusion'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { pilulesDiffusionVisible } from '@/lib/diffusionAffichageCore'
import { LIBELLE_AFFICHER_ICI, LIBELLE_TOUT_AFFICHER } from '@/lib/sensibilite/textesDiffusion'

/**
 * Le nom de la colonne « Espèce » (série `backlog-noms-fr`, D-N1, D-N4, D-N11) : le français en
 * principal, le latin en sous-ligne ; sans nom français, le latin seul.
 */
function nomDeLigne(row: SpeciesTableRow): NomAffichable {
  const cdRefNum = Number(row.cdRef)
  return nomAffichableTaxon({
    rang: 'espece',
    latin: row.nomComplet,
    nomVern: row.nomVern,
    cdRef: Number.isFinite(cdRefNum) ? cdRefNum : null,
  })
}

interface SpeciesTableProps {
  codeZone: string
  noCard?: boolean
  actionsSlot?: React.ReactNode
  fromHref?: string | null
}

export default function SpeciesTable({ codeZone, noCard = false, actionsSlot, fromHref }: SpeciesTableProps) {
  const chartRamp = useChartRamp()
  const { communeData, filters, applyFilterEvent } = useAppStore()
  const [sortField, setSortField] = useState<keyof SpeciesTableRow>('nombreObservations')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc')
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50

  const currentCommune = communeData?.get(codeZone)
  const { rows, maxObservations } = useFilteredSpecies(codeZone)
  // Stories backlog-sensibilite-7 (AC2) puis -11 (AC10) : l'étiquette selon le signal `pilules`.
  const etiquetteVisible = pilulesDiffusionVisible(useDiffusionAffichage())
  const observeesIci = filters.selectedDiffusion === 'ici'

  // Le nom que la colonne « Espèce » montre, un par ligne : la ligne et son tri ne divergent pas.
  const noms = useMemo(() => new Map(rows.map((row) => [row, nomDeLigne(row)])), [rows])

  // Tri
  const sortedData = useMemo(() => {
    const sorted = [...rows].sort((a, b) => {
      const aValue = a[sortField]
      const bValue = b[sortField]

      let ordre: number
      if (sortField === 'nomComplet') {
        // Série `backlog-noms-fr`, suite « tris » : sur le nom AFFICHÉ, le latin départage.
        const parNom = comparerNomsAffiches(noms.get(a) ?? nomDeLigne(a), noms.get(b) ?? nomDeLigne(b))
        ordre = sortDirection === 'asc' ? parNom : -parNom
      } else if (typeof aValue === 'number' && typeof bValue === 'number') {
        ordre = sortDirection === 'asc' ? aValue - bValue : bValue - aValue
      } else {
        const aStr = String(aValue).toLowerCase()
        const bStr = String(bValue).toLowerCase()
        ordre = sortDirection === 'asc'
          ? aStr.localeCompare(bStr)
          : bStr.localeCompare(aStr)
      }
      // Story backlog-sensibilite-7 (D-R21) : à égalité de tri, une ligne dont TOUTES les
      // observations sont signalées (aucune faite ici) passe après une ligne qui en a. Quel que soit
      // le sens du tri. Le booléen dédié, jamais la présence de l'étiquette : un taxon mixte est
      // étiqueté sans être signalé en entier (story backlog-diffusion-etiquette-compte, D6).
      return ordre !== 0 || !etiquetteVisible
        ? ordre
        : Number(a.etiquette?.toutesSignalees === true) - Number(b.etiquette?.toutesSignalees === true)
    })
    return sorted
  }, [rows, noms, sortField, sortDirection, etiquetteVisible])

  // Pagination
  const totalPages = Math.ceil(sortedData.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const paginatedData = sortedData.slice(startIndex, startIndex + itemsPerPage)

  const getObservationColor = (count: number, maxCount: number): string => {
    if (maxCount === 0) return chartRamp[0]
    const ratio = count / maxCount
    const s = hexToRgb(chartRamp[chartRamp.length - 1])
    const e = hexToRgb(chartRamp[0])
    const r = Math.round(s.r + (e.r - s.r) * (1 - ratio))
    const g = Math.round(s.g + (e.g - s.g) * (1 - ratio))
    const b = Math.round(s.b + (e.b - s.b) * (1 - ratio))
    return `rgb(${r}, ${g}, ${b})`
  }

  const handleSort = (field: keyof SpeciesTableRow) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('desc')
    }
    setCurrentPage(1)
  }

  // Story 28-3.6 : `aria-sort` porte la sémantique du tri (docs/accessibility.md §5.3) ;
  // l'icône est décorative (`aria-hidden`). Valeur indépendante du gabarit (D3) : les deux
  // colonnes que le petit gabarit masque en CSS restent le MÊME nœud, et un nœud en
  // `display: none` est déjà hors de l'arbre d'accessibilité.
  const ariaSortFor = (field: keyof SpeciesTableRow): 'none' | 'ascending' | 'descending' => {
    if (field !== sortField) return 'none'
    return sortDirection === 'asc' ? 'ascending' : 'descending'
  }

  // Story backlog-sensibilite-11 (D11-3, AC8) : la commande « Afficher » vit dans l'encart
  // « Diffusion des observations » (`EncartDiffusionTerritoire`), seule. La liste n'en garde qu'un
  // rappel quand « Observées ici seulement » est posé, y compris sur la liste vide : un lien partagé
  // dont le résultat est vide doit pouvoir être défait d'ici aussi.
  const filtreAfficher = observeesIci ? (
      <span className="inline-flex items-center gap-1 text-xs text-gray-700" data-testid="rappel-diffusion-ici">
        <span>{LIBELLE_AFFICHER_ICI}</span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => applyFilterEvent({ filterKey: 'selectedDiffusion', value: null, source: 'SpeciesTable' })}
          className="underline hover:no-underline"
          style={{ color: 'var(--color-accent-ink-site)' }}
        >
          {LIBELLE_TOUT_AFFICHER}
        </button>
      </span>
  ) : null

  if (!currentCommune || rows.length === 0) {
    const content = (
      <>
        {!noCard && (
          <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
            <ClipboardList size={20} color="var(--color-accent-ink-site)" />
            <span className="text-gradient">Liste des espèces</span>
          </h3>
        )}
        {filtreAfficher && <div className="mb-2">{filtreAfficher}</div>}
        <div className="py-8">
          <NoDataAnimation message="Aucune donnée d'espèce disponible pour cette commune" />
        </div>
      </>
    )

    return noCard ? (
      <div className="fade-in-up">{content}</div>
    ) : (
      <div className="modern-card z-bottom shadow-xl fade-in-up">{content}</div>
    )
  }

  const mainContent = (
    <>
      <div className="flex justify-between items-center mb-6">
        {(!noCard || actionsSlot) && (
          <h3 className="text-xl font-semibold flex items-center gap-2">
            <ClipboardList size={20} color="var(--color-accent-ink-site)" />
            <span className="text-gradient">Liste des espèces</span>
          </h3>
        )}
        <div className={`flex items-center gap-3 flex-wrap ${noCard && !actionsSlot ? 'w-full justify-center' : ''}`}>
          <span className="species-count-title hidden sm:inline">
            {(() => {
              const displayRows = filters.selectedEspece
                ? rows.filter(row => isValueInFilter(filters.selectedEspece, row.cdRef))
                : rows
              return <>{formatNumberFull(displayRows.length)} espèces • {formatNumberFull(displayRows.reduce((sum, row) => sum + row.nombreObservations, 0))} observations</>
            })()}
            {filters.selectedRegne && <span className="ml-2 text-green-600">• Filtre: {[libellesValeursFiltre('selectedRegne', filters.selectedRegne as string | string[])].flat().join(', ')}</span>}
          </span>
          {filtreAfficher}
          <span
            className="desktop-only-inline-flex items-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap"
            style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
          >
            <MousePointerClick size={12} />
            <span>Cliquez sur une ligne pour filtrer par espèce</span>
          </span>
          {actionsSlot}
        </div>
      </div>

      {/* Tableau responsive */}
      <div className="overflow-x-auto">
        <div className="min-w-full">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200/50">
                <th
                  aria-sort={ariaSortFor('group2Inpn')}
                  className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded hidden sm:table-cell"
                  onClick={() => handleSort('group2Inpn')}
                >
                  <div className="flex items-center gap-2">
                    Groupe
                    <SpeciesTableSortIcon field="group2Inpn" sortField={sortField} sortDirection={sortDirection} />
                  </div>
                </th>
                <th
                  aria-sort={ariaSortFor('nomComplet')}
                  className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                  onClick={() => handleSort('nomComplet')}
                >
                  {/* Série `backlog-noms-fr` (D-N1) : la colonne nomme l'espèce, le français d'abord,
                      et trie sur ce qu'elle montre (suite « tris »). */}
                  <div className="flex items-center gap-2">
                    Espèce
                    <SpeciesTableSortIcon field="nomComplet" sortField={sortField} sortDirection={sortDirection} />
                  </div>
                </th>
                <th
                  aria-sort={ariaSortFor('nomVern')}
                  className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded hidden lg:table-cell"
                  onClick={() => handleSort('nomVern')}
                >
                  {/* Les autres noms TaxRef (la liste `nom_vern` moins le nom principal) : aucun nom
                      vernaculaire ne disparaît de la table. Tri inchangé, sur `nom_vern` brut. */}
                  <div className="flex items-center gap-2">
                    Aussi appelé
                    <SpeciesTableSortIcon field="nomVern" sortField={sortField} sortDirection={sortDirection} />
                  </div>
                </th>
                <th
                  aria-sort={ariaSortFor('nombreObservations')}
                  className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                  onClick={() => handleSort('nombreObservations')}
                >
                  <div className="flex items-center gap-2">
                    <span className="hidden sm:inline">Observations</span>
                    <span className="sm:hidden">Obs.</span>
                    <SpeciesTableSortIcon field="nombreObservations" sortField={sortField} sortDirection={sortDirection} />
                  </div>
                </th>
                <th className="text-left py-3 px-2 font-medium text-gray-700 w-20">
                  Fiche
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((row, index) => {
                const isSelected = filters.selectedEspece !== null && isValueInFilter(filters.selectedEspece, row.cdRef)
                const isDimmed = !isSelected && (
                  (filters.selectedEspece && !isValueInFilter(filters.selectedEspece, row.cdRef)) ||
                  (filters.selectedGroupe && !isValueInFilter(filters.selectedGroupe, row.group1Inpn))
                )
                const selBg = isSelected ? 'bg-(--color-accent)' : ''
                // Série `backlog-noms-fr` (D-N1, D-N4, D-N11) : le nom français en principal, le
                // latin en sous-ligne ; sans nom français, le latin seul, une fois, en italique.
                // Le clic pose toujours le `cd_ref` (D-N2).
                const cdRefNum = Number(row.cdRef)
                const nom = noms.get(row) ?? nomDeLigne(row)
                const autresNoms = nomsVernaculairesSecondaires(row.nomVern, Number.isFinite(cdRefNum) ? cdRefNum : null)
                return (
                  <tr
                    key={row.cdRef}
                    onClick={() => applyFilterEvent({ filterKey: 'selectedEspece', value: row.cdRef, source: 'SpeciesTable' })}
                    className={`transition-colors cursor-pointer ${
                      isSelected
                        ? 'text-(--color-on-accent)'
                        : isDimmed
                          ? 'text-gray-300 hover:bg-white/10 border-b border-gray-100/30'
                          : 'hover:bg-white/10 border-b border-gray-100/30'
                    } ${!isSelected && index % 2 === 0 ? 'bg-white/5' : ''}`}
                  >
                    <td className={`py-3 px-2 text-sm hidden sm:table-cell ${isSelected ? `text-(--color-on-accent) ${selBg} sm:rounded-l-lg` : 'text-gray-700'}`}>
                      {row.group2Inpn || '-'}
                    </td>
                    <td className={`py-3 px-2 text-sm ${isSelected ? selBg + ' rounded-l-lg sm:rounded-l-none' : ''}`}>
                      <div>
                        <div
                          data-nom-principal
                          className={`font-medium${nom.secondaire === null && nom.italique ? ' italic' : ''} ${isSelected ? 'text-(--color-on-accent)' : 'text-gray-800'}`}
                        >
                          {nom.principal || '-'}
                        </div>
                        {nom.secondaire !== null && (
                          <div
                            data-nom-latin
                            className={`text-xs mt-0.5${nom.italique ? ' italic' : ''} ${isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-500'}`}
                          >
                            {nom.secondaire}
                          </div>
                        )}
                        <div className={`text-xs mt-1 sm:hidden ${isSelected ? 'text-(--color-on-accent)/80' : 'text-gray-500'}`}>
                          {row.group2Inpn || '-'}
                        </div>
                        {etiquetteVisible && row.etiquette && (
                          <EtiquetteDiffusion etiquette={row.etiquette} inverse={isSelected} />
                        )}
                      </div>
                    </td>
                    <td className={`py-3 px-2 text-sm hidden lg:table-cell ${isSelected ? `text-(--color-on-accent) ${selBg}` : 'text-gray-600'}`}>
                      {autresNoms.length > 0 ? autresNoms.join(', ') : '-'}
                    </td>
                    <td className={`py-3 px-2 text-sm ${isSelected ? selBg : ''}`}>
                      <span
                        className="font-bold"
                        style={{ color: isSelected ? 'white' : getObservationColor(row.nombreObservations, maxObservations) }}
                      >
                        {formatNumberFull(row.nombreObservations)}
                      </span>
                    </td>
                    <td className={`py-3 px-2 ${isSelected ? selBg + ' rounded-r-lg' : ''}`}>
                      <FicheTaxonLink
                        cdRef={row.cdRef}
                        ariaLabel={`Ouvrir la fiche de ${nom.principal || row.cdRef}`}
                        variant="icon"
                        fromHref={fromHref}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination responsive */}
      {totalPages > 1 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mt-4 pt-4 border-t border-gray-200/30">
          <div className="text-sm text-gray-600 text-center sm:text-left">
            Page {currentPage} sur {totalPages} •{' '}
            Affichage {startIndex + 1}-{Math.min(startIndex + itemsPerPage, sortedData.length)} sur {sortedData.length}
          </div>

          <div className="flex gap-2 justify-center sm:justify-end">
            <button
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 bg-white/20 hover:bg-white/30 disabled:bg-gray-200/20 disabled:text-gray-400 text-gray-700 rounded-lg transition-colors text-sm"
            >
              <span className="hidden sm:inline">← Précédent</span>
              <span className="sm:hidden">←</span>
            </button>

            <div className="flex gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum
                if (totalPages <= 5) {
                  pageNum = i + 1
                } else if (currentPage <= 3) {
                  pageNum = i + 1
                } else if (currentPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i
                } else {
                  pageNum = currentPage - 2 + i
                }

                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`px-3 py-1 rounded-lg transition-colors text-sm ${
                      currentPage === pageNum
                        ? 'bg-gradient-primary text-(--color-on-degrade) font-medium shadow-md'
                        : 'bg-white/20 hover:bg-white/30 text-gray-700'
                    }`}
                  >
                    {pageNum}
                  </button>
                )
              })}
            </div>

            <button
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 bg-white/20 hover:bg-white/30 disabled:bg-gray-200/20 disabled:text-gray-400 text-gray-700 rounded-lg transition-colors text-sm"
            >
              <span className="hidden sm:inline">Suivant →</span>
              <span className="sm:hidden">→</span>
            </button>
          </div>
        </div>
      )}
    </>
  )

  return noCard ? (
    <div className="fade-in-up">{mainContent}</div>
  ) : (
    <div className="modern-card z-bottom shadow-xl fade-in-up">{mainContent}</div>
  )
}
