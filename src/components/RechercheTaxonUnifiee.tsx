// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Champ « Groupe taxonomique » de la barre de filtres territoire
 * (backlog-filtre-taxo-unifie-territoire). Une saisie, six sections de suggestions (groupes
 * INPN, puis règne → famille), sans savoir à l'avance à quel rang appartient le mot tapé.
 *
 * ⛔ **ADDITIF** (décision D4) : il ne masque ni ne remplace aucun des six menus déroulants ni
 * le champ espèce. ⛔ **Une SAISIE, jamais un état** : il ne connaît pas le store, il remonte
 * `(cle, valeur)` et `FilterBar` l'écrit par `applyFilterEvent` dans le `stateKey` EXISTANT du
 * rang choisi. La valeur posée apparaît donc aussi, cochée, dans le menu de ce rang.
 *
 * Tout le domaine (index, recherche français + latin, découverte) vit dans le noyau pur
 * `src/lib/filters/rechercheTaxonUnifiee.ts`. Ce composant ne fait que le rendu et le clavier.
 *
 * A11y : combobox WAI-ARIA, listbox multi-sélection, un `role="group"` labellisé par section
 * (patron `ChoroplethTaxoSearch`). Le focus RESTE dans le champ (`aria-activedescendant`, options
 * en `onMouseDown` + `preventDefault`) : c'est ce qui rend le portail compatible avec le
 * `FocusLock` du panneau plein écran (`FilterSheet`, mesure T0/D6).
 */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import TypeaheadSearchInput, { TypeaheadHint } from './filters/TypeaheadShell'
import {
  PUCE_TAXO_UNIFIE,
  type CleTaxoUnifiee,
  type DisponiblesTaxo,
  type EntreeTaxo,
  type EspeceIndexable,
  type NbEspecesTaxo,
} from '@/lib/filters/rechercheTaxonUnifiee'
import { formatNumberFull } from '@/utils/formatters'
import { libelleValeurFiltre } from '@/lib/filterConfig'
import { resumeLigne } from '@/lib/filters/ecranDeChoix'
import { useEcranSuivant } from './filters/FeuilleEcranSuivant'
import LigneDeChoix from './filters/LigneDeChoix'
import { aussiTaxo, secondaireTaxo, useSourceTaxoUnifie } from './useSourceTaxoUnifie'
import { styleDePosition } from '@/lib/responsive/positionListeFlottante'
import { usePositionListeFlottante } from '@/hooks/usePositionListeFlottante'

/** Nom accessible du champ. ⚠️ Distinct de tout autre combobox de la barre (AC13). */
export const LIBELLE_RECHERCHE_TAXO_UNIFIEE = 'Rechercher un groupe taxonomique'

/** Plafond de hauteur et largeur minimale de la liste ; le reste du placement : `usePositionListeFlottante`. */
const MAX_DROPDOWN_H = 360
const LARGEUR_MIN = 320

interface RechercheTaxonUnifieeProps {
  /** Espèces du territoire (volumes et parents). `null` tant que les données chargent. */
  especes: Iterable<EspeceIndexable> | null
  /** Valeurs proposables par clé : les `available*` de `FilterBar`, bornées au territoire. */
  disponibles: DisponiblesTaxo
  /**
   * Espèces par valeur (accueil Espèce, backlog-filtres-especes-4, AC3). Fourni : chaque
   * suggestion affiche son compteur (« Odonates (64) »). Absent (territoire) : aucun compteur.
   */
  nbEspeces?: NbEspecesTaxo
  /** Valeurs déjà posées dans le store, par clé (pour cocher les suggestions). */
  selection: Partial<Record<CleTaxoUnifiee, readonly string[]>>
  onToggle: (cle: CleTaxoUnifiee, valeur: string) => void
  /** Nom du territoire consulté, pour que le « rien trouvé » dise OÙ. Absent (comparaison) ⇒ « ici ». */
  nomTerritoire?: string
  /** D'autres filtres bornent les suggestions : le « rien trouvé » doit le dire. */
  autresFiltresActifs?: boolean
  className?: string
  /**
   * Pied de l'écran de choix, dans une feuille (backlog-smartphone-5, D6) : le libellé du nombre
   * de la feuille hôte (« 1 204 espèces » du menu Espèce). Absent : celui que publie le pied de la
   * feuille (feuille de filtres du territoire), ou rien.
   */
  compteEcran?: string | null
}

/**
 * ## Dans une feuille plein écran, une LIGNE et un ÉCRAN DE CHOIX (story backlog-smartphone-5)
 *
 * Quand la feuille fournit son contexte (feuille de filtres du territoire, menu Espèce), le champ
 * est une ligne « Groupe taxonomique : Tous › » qui ouvre un écran de choix, clavier ouvert dans
 * le geste ; ailleurs, la liste flottante d'avant. Même source (`useSourceTaxoUnifie`), même
 * écriture (`onToggle`, donc `applyFilterEvent` dans le `stateKey` du rang chez l'appelant).
 */
export default function RechercheTaxonUnifiee(props: RechercheTaxonUnifieeProps) {
  return useEcranSuivant() ? <RechercheTaxonUnifieeEnLigne {...props} /> : <RechercheTaxonUnifieeFlottante {...props} />
}

function RechercheTaxonUnifieeEnLigne({
  especes,
  disponibles,
  nbEspeces,
  selection,
  onToggle,
  nomTerritoire,
  autresFiltresActifs = false,
  compteEcran,
}: RechercheTaxonUnifieeProps) {
  const [actif, setActif] = useState(false)
  const { source, enRecherche } = useSourceTaxoUnifie({ especes, disponibles, nbEspeces, selection, onToggle, actif })
  const posees = Object.entries(selection).flatMap(([cle, vs]) => (vs ?? []).map((v) => libelleValeurFiltre(cle, v)))
  const ou = nomTerritoire ? `sur ${nomTerritoire}` : 'ici'
  return (
    <LigneDeChoix
      titre="Groupe taxonomique"
      valeur={resumeLigne('Groupe taxonomique', posees, (l) => l, 'Tous').valeur}
      source={source}
      recherche
      invite="Groupe taxonomique…"
      compteEspeces={compteEcran}
      onOuvrir={() => setActif(true)}
      onFermer={() => setActif(false)}
      messageVide={
        enRecherche
          ? `Aucun groupe portant « ${source.requete.trim()} » n'est observé ${ou}${autresFiltresActifs ? ' avec les filtres en cours' : ''}.`
          : 'Saisir au moins 2 caractères pour voir les suggestions'
      }
    />
  )
}

function RechercheTaxonUnifieeFlottante({
  especes,
  disponibles,
  nbEspeces,
  selection,
  onToggle,
  nomTerritoire,
  autresFiltresActifs = false,
  className = '',
}: RechercheTaxonUnifieeProps) {
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(-1)
  const [mounted, setMounted] = useState(false)

  const conteneurRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const optBaseId = useId()

  useEffect(() => { setMounted(true) }, [])

  // La source partagée avec l'écran de choix (backlog-smartphone-5, D1) : l'index n'est construit
  // que liste OUVERTE.
  const { query, setQuery, groupes, entrees: options, enRecherche } = useSourceTaxoUnifie({
    especes, disponibles, nbEspeces, selection, onToggle, actif: open,
  })

  // Placée sur la partie VISIBLE de l'écran, clavier virtuel compris (story backlog-smartphone-6).
  const { position: pos, recalculer } = usePositionListeFlottante(conteneurRef, open, {
    hauteurMax: MAX_DROPDOWN_H,
    largeurMin: LARGEUR_MIN,
  })

  const ouvrir = () => {
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (open) recalculer()
  }, [open, options.length, recalculer])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (conteneurRef.current?.contains(t) || dropdownRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Une nouvelle liste d'options invalide l'option active (jamais d'index fantôme).
  useEffect(() => { setActiveIdx(-1) }, [query])
  useEffect(() => {
    setActiveIdx((i) => (i >= options.length ? options.length - 1 : i))
  }, [options.length])

  const activeOptId = open && activeIdx >= 0 ? `${optBaseId}-${activeIdx}` : undefined
  useEffect(() => {
    if (activeOptId) document.getElementById(activeOptId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeOptId])

  const estCochee = (e: EntreeTaxo) => (selection[e.cle] ?? []).includes(e.valeur)

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) { ouvrir(); return }
      setActiveIdx((i) => Math.min(i + 1, options.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) { ouvrir(); return }
      setActiveIdx((i) => (options.length === 0 ? -1 : Math.max(i - 1, 0)))
    } else if (e.key === 'Enter') {
      if (open && activeIdx >= 0 && options[activeIdx]) {
        e.preventDefault()
        onToggle(options[activeIdx].cle, options[activeIdx].valeur)
      }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  const ou = nomTerritoire ? `sur ${nomTerritoire}` : 'ici'
  const rienTrouve = open && enRecherche && options.length === 0
  const annonce = !open
    ? ''
    : enRecherche
      ? `${options.length} suggestion${options.length > 1 ? 's' : ''}`
      : options.length > 0 ? `${options.length} groupes parmi les plus observés` : ''

  const renderDropdown = () => {
    let running = -1
    return (
      <div
        ref={dropdownRef}
        data-testid="recherche-taxo-unifiee-dropdown"
        className="rounded-xl border border-field-border/30 shadow-lg overflow-hidden sidebar-overlay-solid"
        style={{ ...styleDePosition(pos), zIndex: 99999, maxHeight: pos.maxHeight }}
      >
        <div className="overflow-y-auto py-1" style={{ maxHeight: pos.maxHeight }}>
          {!enRecherche && options.length === 0 && <TypeaheadHint />}
          {rienTrouve && (
            // HORS du listbox : un message n'est pas une option (`aria-required-children`).
            <p className="px-4 py-3 text-xs text-gray-500 text-center">
              Aucun groupe portant «&nbsp;{query.trim()}&nbsp;» n&apos;est observé {ou}
              {autresFiltresActifs ? ' avec les filtres en cours' : ''}.
            </p>
          )}
          <ul role="listbox" id={listboxId} aria-multiselectable="true" aria-label="Groupes taxonomiques">
            {groupes.map((g) => (
              <li key={g.id} role="group" aria-label={g.titre}>
                <div className="px-3 pt-2 pb-1 text-xs font-bold uppercase tracking-wide text-gray-400" aria-hidden="true">
                  {g.titre}
                </div>
                {g.entrees.map((e) => {
                  const idx = ++running
                  const actif = idx === activeIdx
                  const coche = estCochee(e)
                  const secondaire = secondaireTaxo(e)
                  const aussi = aussiTaxo(e, query)
                  return (
                    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- combobox `aria-activedescendant` : le clavier vit sur le champ (flèches, Entrée), l’option ne prend jamais le focus
                    <div
                      key={`${e.cle}-${e.valeur}`}
                      id={`${optBaseId}-${idx}`}
                      role="option"
                      aria-selected={coche}
                      data-cle={e.cle}
                      onMouseDown={(ev) => { ev.preventDefault(); onToggle(e.cle, e.valeur) }}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`px-3 py-2 cursor-pointer flex items-center gap-3 ${actif ? 'bg-amber-50/50' : 'hover:bg-amber-50/30'}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${
                          coche ? 'bg-(--color-accent) border-(--color-accent)' : 'border-(--color-accent)'
                        }`}
                      >
                        {coche && <Check size={10} className="text-(--color-on-accent)" />}
                      </span>
                      <span className="flex flex-col min-w-0 flex-1">
                        <span className="text-sm font-semibold text-gradient leading-tight truncate">
                          {e.libelle}
                          {e.nbEspeces !== undefined && (
                            <span className="ml-1 text-xs font-normal text-gray-500 tabular-nums">({formatNumberFull(e.nbEspeces)})</span>
                          )}
                        </span>
                        {secondaire && (
                          // D-N10 (série `backlog-noms-fr`) : le latin d'un rang supra s'écrit en romain.
                          <span data-testid="recherche-taxo-secondaire" className="text-xs opacity-60 truncate" style={{ color: 'var(--color-accent-ink-site)' }}>
                            {secondaire}
                          </span>
                        )}
                        {aussi && (
                          // L'alias que la saisie a trouvé (nom savant, « aussi : Lépidoptères ») : jamais ailleurs.
                          <span data-testid="recherche-taxo-aussi" className="text-xs opacity-70 truncate" style={{ color: 'var(--color-accent-ink-site)' }}>
                            aussi : {aussi}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs font-semibold rounded-full px-2 py-0.5 border border-field-border/60 text-gray-500">
                        {PUCE_TAXO_UNIFIE[e.cle]}
                      </span>
                    </div>
                  )
                })}
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  return (
    <div ref={conteneurRef} className={`relative w-60 ${className}`.trim()}>
      <TypeaheadSearchInput
        inputRef={inputRef}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={activeOptId}
        aria-label={LIBELLE_RECHERCHE_TAXO_UNIFIEE}
        value={query}
        placeholder="Groupe taxonomique…"
        onChange={(e) => { setQuery(e.target.value); if (!open) ouvrir() }}
        onFocus={() => { if (!open) ouvrir() }}
        onKeyDown={handleKeyDown}
        // Pas d'`onClear` : omis le 2026-09-30 parce que la croix de `TypeaheadSearchInput`
        // tombait sous le champ (TYPEAHEAD-CROIX-RELATIVE). Défaut corrigé dans la primitive
        // (story `backlog-typeahead-croix-relative`) ; rendre la croix ici est une décision à part.
      />
      <span className="sr-only" aria-live="polite">{annonce}</span>
      {open && mounted && createPortal(renderDropdown(), document.body)}
    </div>
  )
}
