// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useRef, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check, X } from 'lucide-react'
import { useEcranSuivant } from './filters/FeuilleEcranSuivant'
import LigneDeChoix from './filters/LigneDeChoix'
import { resumeLigne } from '@/lib/filters/ecranDeChoix'
import { useSourceListe } from './useSourceListe'
import { styleDePosition } from '@/lib/responsive/positionListeFlottante'
import { usePositionListeFlottante } from '@/hooks/usePositionListeFlottante'
import type { AncreVisite } from '@/lib/visites/types'

interface CustomSelectProps {
  placeholder: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
  className?: string
  maxDropdownHeight?: number
  dropdownMinWidth?: number
  // --- Mode multi-sélection ---
  multi?: boolean
  selected?: (string | number)[]
  onToggle?: (value: string) => void
  onClear?: () => void
  countLabel?: string
  // --- Mode single avec reflet de la sélection ---
  selectedSingle?: string | null
  /**
   * Libellé d'une valeur SÉLECTIONNÉE absente de `options` (restaurée depuis l'URL, ou sortie
   * de la facette par un filtre croisé). Défaut : la valeur brute. Sans lui, un menu à valeurs
   * latines afficherait « Oiseaux, Amphibia » pendant que la chip dit « Amphibiens ».
   */
  libelleHorsOptions?: (value: string) => string
  /**
   * Dans une feuille plein écran (backlog-smartphone-5), le nom de la LIGNE et le titre de
   * l'écran (« Familles »). Défaut : `placeholder` (« Fonds de plan », « Mois d'observation »).
   */
  titreLigne?: string
  /** Résumé de la ligne sans valeur (D10 de la story 4) : « Toutes » (« Familles : Toutes »). Défaut « Tous ». */
  videLigne?: string
  /**
   * Ancre de visite guidée (story `backlog-visites-3-ancres`, D3-2) : posée sur le déclencheur, ou
   * sur la ligne dans une feuille. Une prop nommée, jamais un étalement d'attributs : les props de
   * ce composant restent fermées.
   */
  dataTour?: AncreVisite
}

const MAX_TRIGGER_CHARS = 35

function getCondensedLabel(
  selected: (string | number)[],
  options: { value: string; label: string }[],
  placeholder: string,
  countLabel?: string,
  libelleHorsOptions: (value: string) => string = (v) => v
): string {
  if (selected.length === 0) return placeholder

  const labels = selected.map(v => {
    const opt = options.find(o => o.value === String(v))
    return opt ? opt.label : libelleHorsOptions(String(v))
  })

  if (labels.length === 1) return labels[0]
  if (labels.length === 2) return `${labels[0]}, ${labels[1]}`
  return `${labels.length} ${countLabel || 'sélections'}`
}

function truncateTriggerLabel(label: string): string {
  if (label.length <= MAX_TRIGGER_CHARS) return label
  return label.slice(0, MAX_TRIGGER_CHARS).trimEnd() + '…'
}

/**
 * ## Dans une feuille plein écran, une LIGNE et un ÉCRAN DE CHOIX (story backlog-smartphone-5)
 *
 * La règle suit le contenant (P6-2) : quand la feuille fournit son contexte
 * (`useEcranSuivant()` non `null`), le menu est une ligne « Familles : Toutes › » qui ouvre un
 * écran de choix dans la même feuille ; ailleurs (barre en ligne du grand gabarit, `Sidebar` de
 * bureau), la liste flottante d'avant. Les deux lisent la même source (`useSourceListe`, D1) et
 * écrivent par le même appel (`onToggle` / `onChange`, donc `applyFilterEvent` chez l'appelant).
 */
export default function CustomSelect(props: CustomSelectProps) {
  return useEcranSuivant() ? <CustomSelectEnLigne {...props} /> : <CustomSelectFlottant {...props} />
}

function CustomSelectEnLigne({
  placeholder,
  options,
  onChange,
  multi = false,
  selected = [],
  onToggle,
  onClear,
  selectedSingle,
  libelleHorsOptions,
  titreLigne,
  videLigne = 'Tous',
  dataTour,
}: CustomSelectProps) {
  const valeurs = multi ? selected.map(String) : selectedSingle != null ? [String(selectedSingle)] : []
  const titre = titreLigne ?? placeholder
  const { source, recherche } = useSourceListe({
    options,
    multiple: multi,
    valeurs,
    onChoisir: (v) => (multi ? onToggle?.(v) : onChange(v)),
    // D4 : un choix SIMPLE qui accepte le vide offre sa remise à zéro en tête de l'écran.
    remiseAZero: !multi && onClear ? { libelle: placeholder, onClear } : undefined,
    ecran: true,
    libelleHorsOptions,
  })
  const libelleDe = (v: string) => options.find((o) => o.value === v)?.label ?? libelleHorsOptions?.(v) ?? v
  return (
    <LigneDeChoix
      titre={titre}
      valeur={resumeLigne(titre, valeurs, libelleDe, videLigne).valeur}
      source={source}
      recherche={recherche}
      invite={placeholder}
      dataTour={dataTour}
    />
  )
}

function CustomSelectFlottant({
  placeholder,
  options,
  onChange,
  className = '',
  maxDropdownHeight = 256,
  dropdownMinWidth,
  multi = false,
  selected = [],
  onToggle,
  onClear,
  countLabel,
  selectedSingle,
  libelleHorsOptions,
  dataTour,
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  // La source partagée avec l'écran de choix (D1) : liste fermée, sans recherche ici.
  const { source } = useSourceListe({
    options,
    multiple: multi,
    valeurs: multi ? selected.map(String) : selectedSingle != null ? [String(selectedSingle)] : [],
    onChoisir: (v) => (multi ? onToggle?.(v) : onChange(v)),
    ecran: false,
  })

  // R7 AC7 : id stable pour relier le combobox button au listbox via aria-controls.
  // useId() garantit un id unique par instance, SSR-safe.
  const listboxId = React.useId()

  useEffect(() => { setMounted(true) }, [])

  // Déterminer le label affiché (tronqué pour le trigger) et le titre complet pour tooltip
  const { displayLabel, displayTitle } = useMemo(() => {
    let full: string
    if (multi) {
      full = getCondensedLabel(selected, options, placeholder, countLabel, libelleHorsOptions)
    } else if (selectedSingle != null) {
      const opt = options.find(o => o.value === String(selectedSingle))
      full = opt ? opt.label : libelleHorsOptions ? libelleHorsOptions(String(selectedSingle)) : String(selectedSingle)
    } else {
      full = placeholder
    }
    return { displayLabel: truncateTriggerLabel(full), displayTitle: full }
  }, [multi, selected, options, placeholder, countLabel, selectedSingle, libelleHorsOptions])

  // Y a-t-il une sélection active ? (pour afficher le ×)
  const hasSelection = onClear ? (multi ? selected.length > 0 : selectedSingle != null) : false

  // Texte servant à dimensionner le bouton : max(placeholder, mot le plus long des options, condensedLabel potentiel)
  const sizeText = useMemo(() => {
    if (options.length === 0) return placeholder

    const candidates = [placeholder]

    // Mot le plus long des options
    const longestWord = options
      .flatMap(o => o.label.split(/\s+/))
      .reduce((a, b) => a.length > b.length ? a : b, '')
    candidates.push(longestWord)

    // En mode multi, prévoir la place pour "99 {countLabel}" + ×
    if (multi && countLabel) {
      candidates.push(`99 ${countLabel}`)
    }

    return candidates.reduce((a, b) => a.length > b.length ? a : b, '')
  }, [options, placeholder, multi, countLabel])

  // Placée sur la partie VISIBLE de l'écran, clavier virtuel compris (story backlog-smartphone-6) ;
  // la hauteur de la liste est bornée à la place visible du côté choisi, plancher 120.
  const { position } = usePositionListeFlottante(buttonRef, isOpen, {
    hauteurMax: maxDropdownHeight,
    largeurMin: dropdownMinWidth,
  })

  const handleToggleDropdown = () => {
    setIsOpen(v => !v)
  }

  // Échap ferme la liste ouverte et rend le focus au bouton (motif combobox WAI-ARIA). Consommé :
  // une modale autour, ou la visite guidée, ne le reçoit pas (story backlog-visites-5-v1-pnr).
  const fermerSurEchap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || !isOpen) return
    e.preventDefault()
    e.stopPropagation()
    setIsOpen(false)
    buttonRef.current?.focus()
  }

  useEffect(() => {
    if (!isOpen) return

    function onOutside(e: MouseEvent) {
      const t = e.target as Node
      if (
        buttonRef.current && !buttonRef.current.contains(t) &&
        dropdownRef.current && !dropdownRef.current.contains(t)
      ) setIsOpen(false)
    }

    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [isOpen])

  const dropdown = (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- widget composite : les options sont des boutons focalisables, la liste n’écoute qu’Échap qui remonte d’eux
    <div
      ref={dropdownRef}
      id={listboxId}
      role="listbox"
      aria-label={placeholder}
      aria-multiselectable={multi || undefined}
      onKeyDown={fermerSurEchap}
      className="sidebar-overlay-solid"
      style={{
        ...styleDePosition(position),
        zIndex: 99999,
        borderRadius: '12px',
        boxShadow: '0 4px 16px rgba(45, 80, 22, 0.12), 0 1px 4px rgba(0,0,0,0.06)',
        overflow: 'hidden',
      }}
    >
      <div className="overflow-y-auto overflow-x-hidden py-2" style={{ maxHeight: position.maxHeight }}>
        {source.options.map((option) => {
          if (multi) {
            const isChecked = source.valeurs.includes(option.value)
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isChecked}
                onClick={() => source.onChoisir(option.value)}
                className="w-full text-left px-5 py-3 text-sm font-semibold transition-colors duration-150 hover:bg-amber-50/40 flex items-center gap-3"
              >
                <span
                  className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${
                    isChecked ? 'bg-(--color-accent) border-(--color-accent)' : 'border-(--color-accent)'
                  }`}
                  aria-hidden="true"
                >
                  {isChecked && <Check size={10} className="text-(--color-on-accent)" />}
                </span>
                <span className="text-gradient whitespace-normal">{option.label}</span>
              </button>
            )
          }

          // Mode single-select classique
          const isSelected = source.valeurs.includes(option.value)
          return (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => { source.onChoisir(option.value); setIsOpen(false) }}
              className="w-full text-left px-5 py-3 text-sm font-semibold transition-colors duration-150 hover:bg-amber-50/40 text-gradient whitespace-normal"
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    // inline-grid : le span caché et le bouton occupent la même cellule.
    // La cellule s'élargit à max(sizeText, placeholder) → bouton dimensionné automatiquement.
    <div className={`relative ${className}`} style={{ display: 'inline-grid' }}>
      {/* Span invisible qui force la largeur min du bouton */}
      <span
        className="invisible whitespace-nowrap text-sm font-medium pointer-events-none select-none"
        style={{ gridArea: '1/1', padding: '0.5rem 2.25rem 0.5rem 0.75rem' }}
        aria-hidden="true"
      >
        {sizeText}
      </span>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={placeholder}
        data-tour={dataTour}
        onClick={handleToggleDropdown}
        onKeyDown={fermerSurEchap}
        title={displayTitle !== displayLabel ? displayTitle : undefined}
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
            aria-label="Effacer le filtre"
            onClick={(e) => { e.stopPropagation(); onClear?.() }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); onClear?.() } }}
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
