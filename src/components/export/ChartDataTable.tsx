// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useMemo, useEffect, useRef } from 'react'
import { formatNumberFull } from '@/utils/formatters'
import { X, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react'
import { texteCellule, type ChartTableData } from '@/utils/chartDataExport'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'

interface ChartDataTableProps {
  data: ChartTableData
  title: string
  onClose: () => void
  /**
   * Story backlog-smartphone-8 : `boite` (défaut) : le panneau d'ordinateur, inchangé (P7-2).
   * `calque` : table et pagination seules, sans en-tête ni croix ni positionnement :
   * `StatOverlay` porte le titre et la sortie (aucune double croix, AC11).
   */
  variante?: 'boite' | 'calque'
  /**
   * Story `backlog-vue-tableau-2` (D2-3, contrat C7) : la ligne de contexte au-dessus de la table,
   * le même texte que la ligne « Filtres » du CSV. Absente ou vide ⇒ aucune ligne.
   */
  contexte?: string
}

const ITEMS_PER_PAGE = 50

export default function ChartDataTable({ data, title, onClose, variante = 'boite', contexte }: ChartDataTableProps) {
  const [sortCol, setSortCol] = useState<number | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)

  const sortedRows = useMemo(() => {
    if (sortCol === null || sortCol >= data.headers.length) return data.rows
    return [...data.rows].sort((a, b) => {
      const av = a[sortCol] ?? ''
      const bv = b[sortCol] ?? ''
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av
      }
      const as = String(av).toLowerCase()
      const bs = String(bv).toLowerCase()
      return sortDir === 'asc' ? as.localeCompare(bs) : bs.localeCompare(as)
    })
  }, [data.rows, data.headers.length, sortCol, sortDir])

  const totalPages = Math.ceil(sortedRows.length / ITEMS_PER_PAGE)
  // La table recalculée à chaud (filtre) peut devenir plus courte que la page retenue : on borne.
  const pageCourante = Math.min(page, Math.max(1, totalPages))
  const pageRows = sortedRows.slice((pageCourante - 1) * ITEMS_PER_PAGE, pageCourante * ITEMS_PER_PAGE)

  const handleSort = (col: number) => {
    if (sortCol === col) {
      setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortCol(col)
      setSortDir('desc')
    }
    setPage(1)
  }

  const SortIcon = ({ col }: { col: number }) => {
    if (sortCol !== col) return <ArrowUpDown size={12} className="opacity-40" aria-hidden="true" />
    return sortDir === 'asc' ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />
  }

  const enCalque = variante === 'calque'

  // Story `backlog-vue-tableau-2` (AC3) : dans la boîte d'ordinateur, la table prend le focus à
  // l'ouverture et le rend à l'élément qui l'avait (le déclencheur) quand on la ferme par Échap ou
  // par la croix. En variante `calque`, c'est `StatOverlay` qui porte le focus et Échap : rien ici.
  // ⚠️ Le focus n'est rendu qu'à une fermeture DEMANDÉE : une table refermée parce qu'une autre
  // s'ouvre (une seule à la fois, D2-1) ne vole pas le focus de la nouvelle.
  const refBoite = useRef<HTMLDivElement>(null)
  const refDeclencheur = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (enCalque) return
    const actif = document.activeElement
    // ⚠️ En développement, StrictMode rejoue cet effet : au second passage, l'élément actif est
    // la table elle-même. On ne retient donc jamais un élément de la table comme déclencheur.
    if (actif instanceof HTMLElement && actif !== document.body && !refBoite.current?.contains(actif)) {
      refDeclencheur.current = actif
    }
    refBoite.current?.focus()
  }, [enCalque])
  const fermer = () => {
    const declencheur = refDeclencheur.current
    onClose()
    if (declencheur?.isConnected) declencheur.focus()
  }

  return (
    <div
      ref={enCalque ? undefined : refBoite}
      role={enCalque ? undefined : 'region'}
      aria-label={enCalque ? undefined : title}
      tabIndex={enCalque ? undefined : -1}
      onKeyDown={enCalque ? undefined : (e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        fermer()
      }}
      className={enCalque
        ? 'flex h-full flex-col'
        : 'absolute inset-0 z-10 backdrop-blur-xl rounded-lg flex flex-col overflow-hidden fade-in-scale border border-white/30 focus:outline-none'}
      style={enCalque ? undefined : { background: 'rgba(255, 255, 255, 0.92)' }}
    >
      {/* Header */}
      {!enCalque && (
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 shrink-0">
        <h4 className="text-sm font-semibold text-gray-700 truncate">{title}</h4>
        <button
          type="button"
          onClick={fermer}
          aria-label="Fermer le tableau"
          className={`p-1 rounded-full hover:bg-black/10 transition-colors text-gray-400 hover:text-gray-600 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      )}

      {contexte && (
        <p data-contexte-table className="px-4 py-1.5 border-b border-gray-200 text-xs text-gray-500 shrink-0">
          {contexte}
        </p>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-gray-50/95 backdrop-blur-sm">
            <tr>
              {/* Tri au clavier (AC3, `docs/accessibility.md` § tableaux triables) : un bouton par
                  en-tête, `aria-sort` sur le `<th>`, les flèches sont décoratives. */}
              {data.headers.map((h, i) => (
                <th
                  key={i}
                  scope="col"
                  aria-sort={sortCol !== i ? 'none' : sortDir === 'asc' ? 'ascending' : 'descending'}
                  className="p-0 text-left font-semibold text-gray-600 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => handleSort(i)}
                    className="flex w-full items-center gap-1 px-3 py-2 text-left font-semibold cursor-pointer hover:bg-gray-100 transition-colors select-none"
                  >
                    {h}
                    <SortIcon col={i} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Le bouton Tableau suit le descripteur, plus le calcul (D2-2) : une table vide le dit. */}
            {pageRows.length === 0 && (
              <tr>
                <td colSpan={Math.max(1, data.headers.length)} className="px-3 py-4 text-center text-gray-500">
                  Aucune donnée à afficher.
                </td>
              </tr>
            )}
            {pageRows.map((row, ri) => (
              <tr key={ri} className="border-t border-gray-100 hover:bg-gray-50/60 transition-colors">
                {row.map((cell, ci) => (
                  <td key={ci} className="px-3 py-1.5 text-gray-700 whitespace-nowrap">
                    {texteCellule(cell, data.headers[ci], formatNumberFull)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-200 text-xs text-gray-500 shrink-0">
          <span>{sortedRows.length} lignes</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(Math.max(1, pageCourante - 1))}
              disabled={pageCourante === 1}
              className="px-2 py-1 rounded hover:bg-gray-100 disabled:opacity-30 transition-colors"
            >
              ←
            </button>
            <span>{pageCourante} / {totalPages}</span>
            <button
              onClick={() => setPage(Math.min(totalPages, pageCourante + 1))}
              disabled={pageCourante === totalPages}
              className="px-2 py-1 rounded hover:bg-gray-100 disabled:opacity-30 transition-colors"
            >
              →
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
