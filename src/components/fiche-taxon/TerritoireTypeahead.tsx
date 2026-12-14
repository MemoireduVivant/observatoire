// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Typeahead territoire de la fiche explorable (Epic 15, story 15-10a — AC2 / D2 / A.9).
 *
 * UN seul champ, recherche multi-type PAR NOM, résultats **regroupés par type**
 * (Communes, EPCI, ZNIEFF, ENS, PNR, RNN, mailles), sélection **mono-territoire**
 * (donc mono-type). Pas de type-first (péage cognitif évité), pas de présélection
 * (défaut « tous territoires » = vue nationale). Filtre additif, jamais bloquant.
 *
 * ───────────────────────────────────────────────────────────────────────────────
 * DIVERGENCE DE NATURE ASSUMÉE — NE PAS « CORRIGER » PAR SYMÉTRIE (A.9 / D3).
 *
 * Côté territoire, le filtre TAXONOMIQUE est un ARBRE (cascade de dropdowns règne →
 * classe → ordre…), parce que la taxonomie EST un arbre. Ici, le filtre du LIEU est
 * un ANNUAIRE (typeahead plat groupé par type), parce que l'ensemble des territoires
 * n'est pas un arbre mais une liste hétérogène (une commune et une ZNIEFF ne sont pas
 * parent/enfant). *Le filtre épouse la donnée qu'il libère.* Un futur dev pourrait
 * être tenté d'« harmoniser » les deux filtres en cascade par souci de symétrie : ce
 * serait une régression UX. L'asymétrie est intentionnelle et documentée.
 * ───────────────────────────────────────────────────────────────────────────────
 *
 * Combobox WAI-ARIA (`docs/accessibility.md` §5.2) : `role="combobox"` +
 * `aria-expanded` + `aria-controls` + `aria-activedescendant` sur l'input ;
 * `role="listbox"` sur le panneau ; `role="group"` par type ; `role="option"` +
 * `aria-selected` par territoire. Clavier : ↓/↑ déplacent, Entrée sélectionne,
 * Échap ferme.
 */

import React, { useId, useMemo, useRef, useState, useEffect, useCallback } from 'react'
import { MapPin } from 'lucide-react'
import TypeaheadSearchInput, { TypeaheadHint, TYPEAHEAD_HINT, TYPEAHEAD_MIN_CHARS } from '@/components/filters/TypeaheadShell'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'
import { useEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import LigneDeChoix from '@/components/filters/LigneDeChoix'
import type { SourceChoix } from '@/lib/filters/ecranDeChoix'
import { useSourceTerritoires } from './useSourceTerritoires'

/** Valeur de l'option de remise à zéro de l'écran (D4 de backlog-smartphone-5). */
const TOUS_LES_TERRITOIRES = '\u0000tous'

// Chrome partagé du popover (listbox + invite) — identique fiche↔territoire (story 18-39).
const POPOVER_CLASS =
  'sidebar-overlay-solid absolute z-50 mt-1 w-full max-h-72 overflow-y-auto rounded-xl border border-field-border/40 py-1 shadow-lg'

export interface TerritoireTypeaheadProps {
  /** Territoires présents dans la matière (15-9), une entrée par `code_zone`. */
  territoires: AvailableTerritoire[]
  /** `code_zone` sélectionné (mono-sélection) ou `null`. */
  selectedCode: string | null
  /** Sélection d'un territoire (toggle géographique côté parent). */
  onSelect: (code: string) => void
  /** Efface la sélection courante. */
  onClear: () => void
}

/**
 * ## Dans une feuille plein écran, une LIGNE et un ÉCRAN DE CHOIX (story backlog-smartphone-5)
 *
 * Dans la feuille de filtres des fiches, le champ est une ligne « Territoire : Tous › » qui ouvre
 * un écran de choix, clavier ouvert dans le geste. Choix SIMPLE : toucher un territoire l'applique
 * et revient (P6-5) ; « Tous les territoires », en tête de l'écran, retire le filtre (D4). Ailleurs,
 * la liste en place d'avant. Même source (`useSourceTerritoires`), même écriture.
 */
export default function TerritoireTypeahead(props: TerritoireTypeaheadProps) {
  return useEcranSuivant() ? <TerritoireTypeaheadEnLigne {...props} /> : <TerritoireTypeaheadEnPlace {...props} />
}

function TerritoireTypeaheadEnLigne({ territoires, selectedCode, onSelect, onClear }: TerritoireTypeaheadProps) {
  const { source } = useSourceTerritoires({ territoires, selectedCode, onSelect, onClear })
  const q = source.requete.trim()
  const sousLeSeuil = q.length < TYPEAHEAD_MIN_CHARS
  const selected = territoires.find((t) => t.code_zone === selectedCode) ?? null
  const ecran: SourceChoix = sousLeSeuil
    ? {
        ...source,
        options: [{ value: TOUS_LES_TERRITOIRES, label: 'Tous les territoires' }],
        valeurs: selectedCode ? [] : [TOUS_LES_TERRITOIRES],
        onChoisir: () => onClear(),
      }
    : source
  return (
    <LigneDeChoix
      titre="Territoire"
      valeur={selected ? selected.nom_zone : selectedCode ?? 'Tous'}
      source={ecran}
      recherche
      invite="Commune, EPCI, ZNIEFF…"
      avant={() => (sousLeSeuil ? <TypeaheadHint /> : null)}
      messageVide={sousLeSeuil ? TYPEAHEAD_HINT : <>Aucun territoire trouvé pour «&nbsp;{q}&nbsp;»</>}
    />
  )
}

function TerritoireTypeaheadEnPlace({
  territoires,
  selectedCode,
  onSelect,
  onClear,
}: TerritoireTypeaheadProps) {
  const { query, setQuery, groups, flatOptions, choisir } = useSourceTerritoires({ territoires, selectedCode, onSelect, onClear })
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const optionIdPrefix = useId()

  // Territoire sélectionné (pour le libellé du champ replié).
  const selected = useMemo(
    () => territoires.find((t) => t.code_zone === selectedCode) ?? null,
    [territoires, selectedCode],
  )

  // Ferme au clic extérieur.
  useEffect(() => {
    if (!isOpen) return
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setIsOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [isOpen])

  // Réinitialise l'option active quand la liste change.
  useEffect(() => { setActiveIndex(-1) }, [query])

  // prep-postEpic15-5 (AC2) — sémantique radio : re-commit du territoire déjà
  // sélectionné = désélection (toggle), sinon remplacement ; fermeture dans les 2 cas.
  const commit = useCallback((code: string) => {
    choisir(code)
    setQuery('')
    setIsOpen(false)
    setActiveIndex(-1)
    inputRef.current?.blur()
  }, [choisir, setQuery])

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!isOpen) setIsOpen(true)
      setActiveIndex((i) => (flatOptions.length === 0 ? -1 : (i + 1) % flatOptions.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) =>
        flatOptions.length === 0 ? -1 : (i - 1 + flatOptions.length) % flatOptions.length,
      )
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && activeIndex < flatOptions.length) {
        e.preventDefault()
        commit(flatOptions[activeIndex].code_zone)
      }
    } else if (e.key === 'Escape') {
      // Liste ouverte : Escape la referme, elle seule. `preventDefault` ⇒ le `CloseWatcher` de la
      // feuille de filtres n'est pas touché (backlog-smartphone-15, D5).
      if (isOpen) e.preventDefault()
      setIsOpen(false)
      setActiveIndex(-1)
    }
  }, [isOpen, flatOptions, activeIndex, commit])

  const activeOptionId =
    activeIndex >= 0 && activeIndex < flatOptions.length
      ? `${optionIdPrefix}-${flatOptions[activeIndex].code_zone}`
      : undefined

  const trimmedLen = query.trim().length
  const showPanel = isOpen && trimmedLen >= TYPEAHEAD_MIN_CHARS
  // story 18-39 — invite « 2 caractères » sous le seuil (parité « Rechercher une espèce », AC7).
  // Rendue dès la 1ʳᵉ frappe (`>= 1`) dans un conteneur SANS `role=listbox` → la garde
  // historique « aucun panneau [listbox] tant que < 2 caractères » reste vraie.
  const showHint = isOpen && trimmedLen >= 1 && trimmedLen < TYPEAHEAD_MIN_CHARS

  return (
    // story 18-62 (Décision A/C) — typeahead CONTENT-SIZED, aligné sur le modèle exact du
    // `SpeciesAutocomplete` territoire (`shrink-0 min-w-max`). On revient assumé sur l'invite
    // large « façon Rechercher une espèce » de prep-postEpic15-5 : le `w-full sm:max-w-xl`
    // gourmand grossissait jusqu'à 576px, mangeait la largeur de la barre de filtres fiche et
    // poussait « Statuts réglementaires » seul/centré au wrap (orphelin). Le territoire n'a pas
    // ce souci car tous ses contrôles sont content-sized.
    // ⚠️ DIVERGENCE LOCALE FICHE ASSUMÉE — profil de contenu différent (la fiche a un typeahead
    // gourmand que la barre territoire n'a pas). NE PAS « ré-unifier » : ne pas toucher
    // `FILTER_CONTROLS_ROW_CLASS`/`FilterControlsRow` (recette partagée, verrous 18-39) — un
    // `justify-start` y déplacerait le problème vers une barre territoire qui ne l'a pas.
    <div ref={rootRef} className="relative shrink-0 min-w-max">
      <label htmlFor={`${listboxId}-input`} className="sr-only">
        Filtrer par territoire
      </label>
      {/* story 18-39 — champ loupe partagé `TypeaheadSearchInput` (chrome unifié fiche↔territoire) ;
          l'a11y combobox + le clavier (index d'option = domaine) restent câblés ICI. */}
      <TypeaheadSearchInput
        id={`${listboxId}-input`}
        inputRef={inputRef}
        type="text"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeOptionId}
        value={query}
        placeholder={selected ? selected.nom_zone : 'Filtrer par territoire (commune, EPCI, ZNIEFF…)'}
        onChange={(e) => { setQuery(e.target.value); setIsOpen(true) }}
        onFocus={() => { if (query.trim().length >= TYPEAHEAD_MIN_CHARS) setIsOpen(true) }}
        onKeyDown={handleKeyDown}
        onClear={selected ? () => { onClear(); setQuery(''); inputRef.current?.focus() } : undefined}
        clearLabel={selected ? `Effacer le filtre territoire (${selected.nom_zone})` : undefined}
      />

      {showHint && (
        <div className={POPOVER_CLASS}>
          <TypeaheadHint />
        </div>
      )}

      {showPanel && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Territoires correspondants"
          className={POPOVER_CLASS}
        >
          {flatOptions.length === 0 ? (
            <p className="px-4 py-3 text-xs text-gray-400 text-center">
              Aucun territoire trouvé pour «&nbsp;{query.trim()}&nbsp;»
            </p>
          ) : (
            groups.map((group) => (
              <div key={group.type} role="group" aria-label={group.label}>
                <div className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-400 select-none">
                  {group.label}
                </div>
                {group.items.map((opt) => {
                  const isActive = opt.flatIndex === activeIndex
                  const isSelected = opt.code_zone === selectedCode
                  // items-start + wrap : noms longs (ZNIEFF…) sur plusieurs lignes,
                  // jamais truncate (prep-postEpic15-5 AC2).
                  return (
                    <button
                      key={opt.code_zone}
                      id={`${optionIdPrefix}-${opt.code_zone}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      // mousedown (pas click) pour devancer le blur de l'input.
                      onMouseDown={(e) => { e.preventDefault(); commit(opt.code_zone) }}
                      onMouseEnter={() => setActiveIndex(opt.flatIndex)}
                      className={`w-full text-left px-4 py-2 text-sm flex items-start gap-2 transition-colors ${
                        isActive ? 'bg-amber-50/60' : 'hover:bg-amber-50/40'
                      }`}
                    >
                      <MapPin size={13} aria-hidden="true" className="shrink-0 mt-0.5 opacity-50" style={{ color: 'var(--color-accent-ink-site)' }} />
                      <span className="whitespace-normal break-words min-w-0 font-medium text-gradient">{opt.nom_zone}</span>
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
