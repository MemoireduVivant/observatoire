// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Champ à suggestions d'un rang taxonomique de l'accueil Espèce (backlog-filtres-especes-4, AC1,
 * AC3, décision F5). Remplace la liste déroulante à cases : le visiteur tape le début d'un nom de
 * famille au lieu de parcourir des centaines de valeurs.
 *
 * ⛔ **Une SAISIE, jamais un état** : il ne connaît pas le store. Il remonte la valeur choisie,
 * et `FiltresTaxoDropdowns` l'écrit par `applyFilterEvent` (AC6) dans la clé existante du rang.
 *
 * A11y : combobox WAI-ARIA (`docs/accessibility.md` §5.2), listbox multi-sélection. Le focus
 * RESTE dans le champ (`aria-activedescendant`, `preventDefault` au `mousedown` de la liste).
 *
 * ⚠️ **La liste est rendue EN FLUX, sous le champ, et non en portail.** Le champ vit dans le
 * panneau Filtres qui recouvre l'arbre (`FiltresDialog`, `FocusLock` et fermeture au clic
 * extérieur) et dans le panneau plein écran du gabarit étroit : un portail sur `document.body`
 * sortirait du panneau, et un clic dans ses marges le fermerait.
 *
 * Le nom accessible du champ et de sa liste reste celui de l'ancien menu (« Toutes les
 * familles ») : un champ vide filtre en effet sur toutes les familles.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import TypeaheadSearchInput from '@/components/filters/TypeaheadShell'
import { filtrerSuggestionsRang } from '@/lib/especes/suggestionsRang'
import { aliasTrouve } from '@/lib/nomsFr/nomAffichableTaxon'
import type { OptionMenu } from '@/lib/especes/catalogueDerivation'
import { formatNumberFull } from '@/utils/formatters'

// noms-fr-exempt: les options arrivent nommées par `optionsMenusPartage` (`optionsValeursFiltre`,
// latin en `detail`, série `backlog-noms-fr`) ; ce champ les dispose, il ne nomme rien.

export interface ChampRangSuggestionsProps {
  /** Nom accessible, placeholder et nom de la liste (« Toutes les familles »). */
  nom: string
  /** Nom du rang (« Famille »), pour nommer la liste des valeurs posées. */
  rang: string
  /** Options du rang, avec leur nombre d'espèces (`optionsMenusPartage`). */
  options: readonly OptionMenu[]
  /** Valeurs posées (latin). */
  selection: readonly string[]
  /** Libellé d'une valeur posée absente des options (filtre posé par l'arbre, par l'URL). */
  libelleHorsOptions: (valeur: string) => string
  onToggle: (valeur: string) => void
  /**
   * Nombre d'espèces après chaque option (« Odonates (64) »). `false` pour une liste dont le compte
   * ne suit pas les filtres posés : les zones du filtre lieu (story `backlog-filtres-especes-9`)
   * n'ont qu'un total toutes périodes, qui contredirait la liste filtrée.
   */
  avecComptes?: boolean
}

export default function ChampRangSuggestions({
  nom,
  rang,
  options,
  selection,
  libelleHorsOptions,
  onToggle,
  avecComptes = true,
}: ChampRangSuggestionsProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(-1)
  const listboxId = useId()
  const optBaseId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const { visibles, total } = useMemo(
    () => (open ? filtrerSuggestionsRang(options, query) : { visibles: [], total: 0 }),
    [open, options, query],
  )

  // Une nouvelle liste d'options invalide l'option active (jamais d'index fantôme).
  useEffect(() => { setActiveIdx(-1) }, [query])
  useEffect(() => {
    setActiveIdx((i) => (i >= visibles.length ? visibles.length - 1 : i))
  }, [visibles.length])

  const activeOptId = open && activeIdx >= 0 ? `${optBaseId}-${activeIdx}` : undefined
  useEffect(() => {
    if (activeOptId) document.getElementById(activeOptId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeOptId])

  const choisir = (valeur: string) => {
    onToggle(valeur)
    setQuery('')
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) { setOpen(true); return }
      setActiveIdx((i) => Math.min(i + 1, visibles.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) { setOpen(true); return }
      setActiveIdx((i) => (visibles.length === 0 ? -1 : Math.max(i - 1, 0)))
    } else if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing) return
      if (open && activeIdx >= 0 && visibles[activeIdx]) {
        e.preventDefault()
        choisir(visibles[activeIdx].value)
      }
    } else if (e.key === 'Escape') {
      // Premier Escape : ferme la liste, pas le panneau (l'écouteur du panneau est sur `document`).
      if (open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  const libelleDe = (valeur: string) => options.find((o) => o.value === valeur)?.label ?? libelleHorsOptions(valeur)
  const estPosee = (valeur: string) => selection.includes(valeur)
  const reste = total - visibles.length

  return (
    <div className="flex flex-col gap-1.5">
      <TypeaheadSearchInput
        inputRef={inputRef}
        type="text"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeOptId}
        aria-label={nom}
        placeholder={nom}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />

      {open && (
        // `preventDefault` au `mousedown` : un clic dans la liste (option, marge, barre de
        // défilement) ne retire pas le focus du champ, donc ne ferme pas la liste.
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- aucun geste propre : garde le focus sur le champ combobox, qui porte le clavier
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="rounded-xl border border-field-border/50 bg-white/80 max-h-60 overflow-y-auto py-1"
        >
          <ul role="listbox" id={listboxId} aria-label={nom} aria-multiselectable="true">
            {visibles.map((o, idx) => {
              const coche = estPosee(o.value)
              const aussi = aliasTrouve(o.alias, query, [o.label, o.value])
              return (
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- combobox `aria-activedescendant` : le clavier vit sur le champ (flèches, Entrée), l’option ne prend jamais le focus
                <li
                  key={o.value}
                  id={`${optBaseId}-${idx}`}
                  role="option"
                  aria-selected={coche}
                  onClick={() => choisir(o.value)}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`px-3 py-1.5 cursor-pointer flex items-center gap-2 text-sm ${
                    idx === activeIdx ? 'bg-amber-50/70' : 'hover:bg-amber-50/40'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${
                      coche ? 'bg-(--color-accent) border-(--color-accent)' : 'border-(--color-accent)'
                    }`}
                  >
                    {coche && <Check size={10} className="text-(--color-on-accent)" />}
                  </span>
                  {/* Série `backlog-noms-fr` (D-N11) : le latin en sous-ligne quand le libellé est
                      français, en romain (rang supra, D-N10), puis l'alias que la saisie a trouvé
                      (« aussi : Lépidoptères »). Ni l'un ni l'autre : le libellé seul. */}
                  {o.detail || aussi ? (
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span className="truncate font-medium">{o.label}</span>
                      {o.detail && <span data-testid="suggestion-rang-latin" className="truncate text-xs text-gray-500">{o.detail}</span>}
                      {aussi && <span data-testid="suggestion-rang-aussi" className="truncate text-xs text-gray-500">aussi : {aussi}</span>}
                    </span>
                  ) : (
                    <span className="flex-1 min-w-0 truncate font-medium">{o.label}</span>
                  )}
                  {avecComptes && (
                    <span className="shrink-0 text-xs text-gray-500 tabular-nums">({formatNumberFull(o.nbEspeces)})</span>
                  )}
                </li>
              )
            })}
          </ul>
          {/* Messages HORS du listbox : un message n'est pas une option. */}
          {total === 0 && (
            <p role="status" className="px-3 py-2 text-xs text-gray-500 text-center">
              {query.trim() ? <>Aucune valeur ne contient «&nbsp;{query.trim()}&nbsp;».</> : 'Aucune valeur avec les filtres en cours.'}
            </p>
          )}
          {reste > 0 && (
            <p role="status" className="px-3 py-2 text-xs text-gray-500 text-center">
              … et {formatNumberFull(reste)} autres : précisez la saisie.
            </p>
          )}
        </div>
      )}

      {selection.length > 0 && (
        <ul aria-label={`${rang} : valeurs posées`} className="flex flex-wrap gap-1.5">
          {selection.map((valeur) => {
            const libelle = libelleDe(valeur)
            return (
              <li
                key={valeur}
                className="inline-flex items-center gap-1 rounded-full border border-field-border/60 bg-white/70 pl-2.5 pr-1 py-0.5 text-xs font-medium max-w-full"
              >
                <span className="truncate" title={libelle}>{libelle}</span>
                <button
                  type="button"
                  onClick={() => onToggle(valeur)}
                  aria-label={`Retirer ${libelle}`}
                  className="shrink-0 rounded-full p-0.5 hover:bg-black/10 transition-colors"
                  style={{ color: 'var(--color-accent-ink-site)' }}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
