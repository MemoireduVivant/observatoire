// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useRef, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check, X } from 'lucide-react'
import TypeaheadSearchInput, { TypeaheadHint, TYPEAHEAD_HINT, TYPEAHEAD_MIN_CHARS } from './filters/TypeaheadShell'
import type { SpeciesData } from '../utils/dataJoiner'
import { useEcranSuivant } from './filters/FeuilleEcranSuivant'
import LigneDeChoix from './filters/LigneDeChoix'
import { resumeLigne, type SourceChoix } from '@/lib/filters/ecranDeChoix'
import { MAX_SUGGESTIONS_ESPECES as MAX_SUGGESTIONS, nomAffichableEspece, nomEspece, useSourceEspeces } from './useSourceEspeces'
// noms-fr-exempt: le nom d'une espèce est calculé par `useSourceEspeces` (`nomAffichableEspece`,
// série `backlog-noms-fr`), source unique de la liste flottante et de l'écran de choix.
import { segmentCorrespondant } from '@/lib/nomVernaculaire'
import { styleDePosition } from '@/lib/responsive/positionListeFlottante'
import { usePositionListeFlottante } from '@/hooks/usePositionListeFlottante'

interface SpeciesAutocompleteProps {
  speciesData: Map<string, SpeciesData> | null
  selected: string[]
  onToggle: (cdRef: string) => void
  onClear: () => void
  className?: string
}

/**
 * ## Dans une feuille plein écran, une LIGNE et un ÉCRAN DE CHOIX (story backlog-smartphone-5)
 *
 * Quand la feuille fournit son contexte, le champ est une ligne « Espèces : Toutes › » qui ouvre
 * un écran de choix, clavier ouvert dans le geste (D5 de la story 4) ; ailleurs, la liste
 * flottante d'avant (dont le focus différé de 40 ms reste une dette du grand gabarit, F5). Même
 * source (`useSourceEspeces`), même écriture (`onToggle`).
 */
export default function SpeciesAutocomplete(props: SpeciesAutocompleteProps) {
  return useEcranSuivant() ? <SpeciesAutocompleteEnLigne {...props} /> : <SpeciesAutocompleteFlottant {...props} />
}

function SpeciesAutocompleteEnLigne({ speciesData, selected, onToggle }: SpeciesAutocompleteProps) {
  const { source, sousLeSeuil } = useSourceEspeces({ speciesData, selected, onToggle })
  const libelleDe = (cdRef: string) => {
    const sp = speciesData?.get(cdRef)
    return sp ? nomEspece(sp) : cdRef
  }
  // Sous le seuil, rien n'est cherché : l'écran montre les espèces déjà choisies, pour qu'on
  // puisse les décocher (la liste flottante les montrait en pastilles sous la liste).
  const ecran: SourceChoix = sousLeSeuil
    ? {
        ...source,
        options: selected.map((cdRef) => {
          const sp = speciesData?.get(cdRef)
          const nom = sp ? nomAffichableEspece(sp) : null
          return {
            value: cdRef, label: libelleDe(cdRef), groupe: 'Espèces choisies',
            ...(nom && nom.secondaire !== null ? { detail: nom.secondaire } : nom ? { labelItalique: nom.italique } : {}),
          }
        }),
        reste: 0,
      }
    : source
  const q = source.requete.trim()
  return (
    <LigneDeChoix
      titre="Espèces"
      titreEcran="Rechercher une espèce"
      valeur={resumeLigne('Espèces', selected, libelleDe, 'Toutes').valeur}
      source={ecran}
      recherche
      invite="Nom vernaculaire ou scientifique…"
      messageVide={sousLeSeuil ? TYPEAHEAD_HINT : <>Aucune espèce trouvée pour «&nbsp;{q}&nbsp;»</>}
    />
  )
}

function SpeciesAutocompleteFlottant({
  speciesData,
  selected,
  onToggle,
  onClear,
  className = '',
}: SpeciesAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [mounted, setMounted] = useState(false)

  const buttonRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setMounted(true) }, [])

  // La source partagée avec l'écran de choix (backlog-smartphone-5, D1) : même moteur.
  const { source, suggestions } = useSourceEspeces({ speciesData, selected, onToggle })
  const query = source.requete
  const setQuery = source.setRequete

  // Placée sur la partie VISIBLE de l'écran, clavier virtuel compris (story backlog-smartphone-6).
  // `hauteurMax` décide du sens (la boîte entière fait environ 320 px : champ, liste, pastilles).
  const { position } = usePositionListeFlottante(buttonRef, isOpen, { hauteurMax: 320, largeurMin: 320 })

  const handleOpen = () => {
    if (!isOpen) {
      setIsOpen(true)
      setTimeout(() => inputRef.current?.focus(), 40)
    } else {
      setIsOpen(false)
    }
  }

  useEffect(() => {
    if (!isOpen) { setQuery(''); return }

    const onOutside = (e: MouseEvent) => {
      const t = e.target as Node
      if (
        buttonRef.current && !buttonRef.current.contains(t) &&
        dropdownRef.current && !dropdownRef.current.contains(t)
      ) setIsOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
    // `setQuery` est le setter d'état de la source : stable.
  }, [isOpen, setQuery])

  const displayLabel = useMemo(() => {
    if (selected.length === 0) return 'Rechercher une espèce'
    if (selected.length === 1 && speciesData) {
      const sp = speciesData.get(selected[0])
      return (sp && nomEspece(sp)) || '1 espèce'
    }
    return `${selected.length} espèces`
  }, [selected, speciesData])

  const hasSelection = selected.length > 0

  // ⚠️ La boîte est bornée par `place` (la hauteur visible du côté choisi, sans plafond) et non par
  // `maxHeight` : champ, liste et pastilles dépassent ensemble les 320 px. Quand la place manque,
  // seule la liste rétrécit (`min-h-0`) ; quand elle ne manque pas, rien ne bouge (R-2).
  const dropdown = (
    <div
      ref={dropdownRef}
      className="sidebar-overlay-solid flex flex-col"
      style={{
        ...styleDePosition(position),
        maxHeight: position.place,
        zIndex: 99999,
        borderRadius: '12px',
        boxShadow: '0 4px 16px rgba(45, 80, 22, 0.12), 0 1px 4px rgba(0,0,0,0.06)',
        overflow: 'hidden',
      }}
    >
      {/* Champ de recherche — champ loupe partagé `TypeaheadSearchInput` (chrome unifié fiche↔territoire, story 18-39). */}
      <div className="shrink-0 px-3 pt-3 pb-2 border-b border-field-border/20">
        <TypeaheadSearchInput
          inputRef={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Nom vernaculaire ou scientifique…"
          onClear={query ? () => setQuery('') : undefined}
          clearLabel="Effacer la recherche"
        />
      </div>

      {/* Liste de suggestions */}
      <div className="min-h-0 overflow-y-auto overflow-x-hidden py-1" style={{ maxHeight: 256 }}>
        {query.trim().length < TYPEAHEAD_MIN_CHARS && <TypeaheadHint />}
        {query.trim().length >= TYPEAHEAD_MIN_CHARS && suggestions.length === 0 && (
          <p className="px-4 py-3 text-xs text-gray-400 text-center">
            Aucune espèce trouvée pour «&nbsp;{query}&nbsp;»
          </p>
        )}
        {suggestions.map(sp => {
          const isChecked = source.valeurs.includes(sp.cdRef)
          // Série `backlog-noms-fr` (D-N1, D-N11) : le nom français en titre, le latin en
          // sous-ligne ; sans nom français, le latin seul, en italique (D-N10). « aussi : X »
          // quand la saisie n'a trouvé qu'un nom secondaire (D-N6) : la ligne dit pourquoi elle
          // est là, puisque la recherche porte toujours sur le `nom_vern` complet.
          const nom = nomAffichableEspece(sp)
          const cdRefNum = Number(sp.cdRef)
          const aussi = segmentCorrespondant(sp.nomVern, query, Number.isFinite(cdRefNum) ? cdRefNum : null, sp.nomValide)
          return (
            <button
              key={sp.cdRef}
              type="button"
              onClick={() => source.onChoisir(sp.cdRef)}
              className="w-full text-left px-4 py-2.5 text-sm transition-colors duration-150 hover:bg-amber-50/40 flex items-center gap-3"
            >
              <span
                className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${
                  isChecked ? 'bg-(--color-accent) border-(--color-accent)' : 'border-(--color-accent)'
                }`}
              >
                {isChecked && <Check size={10} className="text-(--color-on-accent)" />}
              </span>
              <span className="flex flex-col min-w-0">
                <span className={`font-semibold text-gradient leading-tight truncate${nom.secondaire === null && nom.italique ? ' italic' : ''}`}>
                  {nom.principal}
                </span>
                {nom.secondaire !== null && (
                  <span className={`text-xs opacity-60 truncate${nom.italique ? ' italic' : ''}`} style={{ color: 'var(--color-accent-ink-site)' }}>
                    {nom.secondaire}
                  </span>
                )}
                {aussi && (
                  <span className="text-xs opacity-70 truncate" style={{ color: 'var(--color-accent-ink-site)' }}>
                    aussi : {aussi}
                  </span>
                )}
              </span>
            </button>
          )
        })}
        {suggestions.length === MAX_SUGGESTIONS && (
          <p className="px-4 py-2 text-xs text-gray-500 text-center border-t border-field-border/20">
            Affichage limité à {MAX_SUGGESTIONS} résultats — préciser la recherche
          </p>
        )}
      </div>

      {/* Espèces sélectionnées */}
      {selected.length > 0 && speciesData && (
        <div className="shrink-0 border-t border-field-border/20 px-3 py-2 flex flex-wrap gap-1.5">
          {selected.map(cdRef => {
            const sp = speciesData.get(cdRef)
            const name = (sp && nomEspece(sp)) || cdRef
            return (
              <span
                key={cdRef}
                className="inline-flex items-center gap-1 text-xs rounded-md px-2 py-0.5 text-(--color-on-primary)"
                style={{ background: 'var(--color-primary)', opacity: 0.9 }}
              >
                <span className="truncate max-w-[160px]" title={name}>{name}</span>
                <button
                  type="button"
                  onClick={() => onToggle(cdRef)}
                  className="shrink-0 hover:opacity-70 transition-opacity"
                >
                  <X size={10} />
                </button>
              </span>
            )
          })}
        </div>
      )}
    </div>
  )

  return (
    <div className={`relative ${className}`} style={{ display: 'inline-grid' }}>
      {/* Span fantôme pour la largeur minimale */}
      <span
        className="invisible whitespace-nowrap text-sm font-medium pointer-events-none select-none"
        style={{ gridArea: '1/1', padding: '0.5rem 2.25rem 0.5rem 0.75rem' }}
        aria-hidden="true"
      >
        Rechercher une espèce
      </span>

      <button
        ref={buttonRef}
        type="button"
        onClick={handleOpen}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-field-border/50 px-3 py-2 text-sm font-medium input-commune"
        style={{
          gridArea: '1/1',
          background: 'linear-gradient(135deg, color-mix(in srgb, var(--color-accent) 10%, transparent), color-mix(in srgb, var(--color-primary) 10%, transparent))',
          color: 'var(--color-accent-ink-site)',
        }}
      >
        <span className="truncate">{displayLabel}</span>
        {hasSelection && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Effacer le filtre espèce"
            onClick={e => { e.stopPropagation(); onClear() }}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); onClear() } }}
            className="shrink-0 p-0.5 rounded-full hover:bg-black/10 transition-colors"
          >
            <X size={12} />
          </span>
        )}
        <ChevronDown
          size={14}
          className={`shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && mounted && createPortal(dropdown, document.body)}
    </div>
  )
}
