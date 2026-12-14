// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Filter, X } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { getFilterDisplayValue } from '../utils/filterHelpers'
import { filterLabel } from '../lib/filters/filterLabels'
import { sortFilterDetails } from '../lib/filters/filterDisplayOrder'
import ClearAllButton from './filters/ClearAllButton'
import { useDernierGeste } from '../lib/responsive/geste'
import { CIBLE_TACTILE_GROUPEE } from '../lib/responsive/touchTargets'
import { useStatCalqueHote } from './visu/StatCalqueHote'
import { ATTR_ENTONNOIR_STAT, EVT_OUVRIR_FILTRES_STAT } from './visu/entonnoirDeLaStat'
import StatOverlay from './visu/StatOverlay'
import type { FilterState } from '../types'
import { nomFrancaisEspece } from '../lib/nomVernaculaire'

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

/**
 * Détail d'un filtre actif affiché dans le popover (une ligne = un filtre).
 * `filterKey` est une chaîne OPAQUE pour le cœur présentationnel (il ne fait que la
 * relayer à `onRemove`) — côté territoire c'est une `keyof FilterState`, côté fiche un
 * axe (`geographic`/`temporal`/`annee`). Découplage volontaire (story prep-postepic16-5).
 */
export interface FilterDetail {
  filterKey: string
  label: string
  display: string
}

export interface FilterCountBadgeViewProps {
  /** Filtres actifs affectant la carte/le chart. Vide ⇒ le cœur rend `null`. */
  details: FilterDetail[]
  /** Vidage d'un seul filtre (par `filterKey`). Le mappage clé→action vit chez l'appelant. */
  onRemove: (filterKey: string) => void
  /** Désactive le chip (rend `null`) — territoire : `isViewLocked` ; fiche : `!filterable`. */
  disabled?: boolean
  /**
   * Vidage de TOUS les filtres — portée **PAGE**, arbitrée (D7). La PRÉSENCE du callback EST le
   * signal d'affichage de la pilule : pas de callback ⇒ pas de pilule ⇒ pas de bouton mort. Ne
   * PAS ajouter un `showClearAll` séparé — deux props pour un concept, qui peuvent se contredire.
   *
   * ⚠️ Le call-site du badge KPI (`ZoneDashboards`) ne le fournit VOLONTAIREMENT pas : il ne passe
   * pas `disabled`, donc il rend son popover même en vue verrouillée (`?lock=1`), et `clearFilters`
   * — contrairement à `removeFilter` — n'honore PAS la garde `isViewLocked`. Lui câbler la pilule
   * offrirait en un clic ce que la garde interdit de faire en sept. Trou neutralisé par
   * CONSTRUCTION (on ne fournit pas le callback), pas réparé : cf. `deferred-work.md`.
   */
  onClearAll?: () => void
}

/**
 * CŒUR PRÉSENTATIONNEL PARTAGÉ du chip « entonnoir » + popover vidable (story
 * prep-postepic16-5, P7). PROPS-IN / EVENTS-OUT, **sans aucun store** : c'est ce
 * découplage qui permet de réutiliser EXACTEMENT le même markup/a11y côté territoire
 * (`useAppStore`, wrapper ci-dessous) ET côté fiche (`useFicheFilters`, store isolé
 * AD1/CS4 — `useAppStore` y est INTERDIT, et un hook ne peut être conditionnel).
 *
 * Le DOM rendu conserve les points d'ancrage historiques (bouton
 * `aria-label^="Supprimer le filtre"`, `svg aria-hidden`, popover hover + focus-within)
 * → la non-régression territoire (a11y-sweep + axe-core) tient sans retoucher d'assertion.
 *
 * ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` — le DOM n'est plus STRICTEMENT
 * identique à l'origine : l'en-tête « Filtres : » est devenu une rangée flex (pour accueillir la
 * pilule optionnelle).
 * ⚠️ story `backlog-smartphone-8` : la pastille est devenue un `button` (`aria-expanded`,
 * `aria-controls`) qui lit le GESTE (D8-4), et la liste s'ouvre en calque au doigt. Les
 * sélecteurs des ✕ et de la pilule, eux, sont inchangés.
 */
export function FilterCountBadgeView({ details, onRemove, disabled, onClearAll }: FilterCountBadgeViewProps) {
  // D8 — le popover n'est visible qu'en `group-hover/badge` OU `group-focus-within/badge` (ce
  // dernier étant un correctif WCAG 2.1.1 : sans lui les croix ✕ étaient inatteignables au clavier).
  // Un clic sur la pilule vide les filtres ⇒ l'élément qui portait le focus est DÉMONTÉ ⇒ le focus
  // retombe sur `<body>`, ce qu'aucun sweep axe-core ne voit (jsdom ne gère pas le focus perdu au
  // démontage). On le rend explicitement à la pastille entonnoir.
  // ⚠️ LIMITE STRUCTURELLE, assumée : quand le vidage ne laisse AUCUN filtre, le cœur rend `null`
  // et la pastille elle-même n'existe plus — il n'y a alors rien à focaliser. Le cas nominal
  // territoire laisse justement une ligne (`clearFilters` réinjecte `adminDefaultAnneeDebut`).
  const pastilleRef = useRef<HTMLButtonElement>(null)
  const shouldRestoreFocus = useRef(false)
  useEffect(() => {
    if (!shouldRestoreFocus.current) return
    shouldRestoreFocus.current = false
    pastilleRef.current?.focus()
  })
  const handleClearAll = useCallback(() => {
    shouldRestoreFocus.current = true
    onClearAll?.()
  }, [onClearAll])

  // Story backlog-smartphone-8 (D8-4, R-1) : L'ENTONNOIR OBÉIT AU GESTE, à toute largeur.
  //   souris  : le survol gouverne, comme avant ; le clic ne fait rien de neuf ;
  //   doigt   : bascule le calque Filtres de la stat (le survol n'existe pas au doigt : Tailwind 4
  //             enveloppe `hover:` dans `@media (hover: hover)`, le popover ne s'ouvrait JAMAIS) ;
  //   clavier : (clic sans `pointerdown`) épingle le popover existant, Échap le referme.
  // Sans hôte de calque (site non converti), le doigt ÉPINGLE le popover : jamais un entonnoir mort.
  const calque = useStatCalqueHote()
  const geste = useDernierGeste()
  const [epingle, setEpingle] = useState(false)
  // Après un toucher, le survol « collant » d'un navigateur tactile rouvrirait le popover sous le
  // doigt : on ne réarme le survol qu'au retour d'une vraie souris.
  const [survolActif, setSurvolActif] = useState(true)
  const idPopover = useId()
  const idCalque = useId()
  // ⚠️ PROPRIÉTÉ du calque : une stat peut porter DEUX entonnoirs (la carte de fiche rend
  // `FicheChipBadge`, vide, à côté de celui de son slot). Un entonnoir ne rend et ne ferme que le
  // calque Filtres qu'IL a ouvert, reconnu à son déclencheur. Sans cela, l'entonnoir vide voyait
  // « calque Filtres ouvert » et le refermait à l'instant même où l'autre l'ouvrait.
  const monDeclencheur = useRef<HTMLElement | null>(null)
  const calqueOuvert = calque?.etat?.contenu === 'filtres'
    && monDeclencheur.current !== null
    && calque.etat.declencheur === monDeclencheur.current
  const vide = details.length === 0 || !!disabled
  const racineRef = useRef<HTMLSpanElement | null>(null)

  // Popover épinglé : `onMouseDown preventDefault` du bouton l'empêche de prendre le focus, donc
  // `onBlur` ne le referme jamais après un toucher. Un `pointerdown` hors de l'entonnoir le ferme.
  useEffect(() => {
    if (!epingle) return
    const dehors = (e: PointerEvent) => {
      if (e.target instanceof Node && racineRef.current?.contains(e.target)) return
      setEpingle(false)
    }
    document.addEventListener('pointerdown', dehors, true)
    return () => document.removeEventListener('pointerdown', dehors, true)
  }, [epingle])

  // Le dernier filtre retiré depuis le calque démonte la pastille : le calque se ferme avec elle,
  // sinon l'hôte garderait son plancher de 240 px sans rien dedans.
  const fermerCalque = calque?.fermer
  useEffect(() => {
    if (vide && calqueOuvert) fermerCalque?.()
  }, [vide, calqueOuvert, fermerCalque])

  // Story backlog-smartphone-10 (F4) : « Voir les filtres » d'une étiquette tactile demande à la
  // pastille d'ouvrir ses filtres, comme au doigt (`entonnoirDeLaStat.ts`). Un `ouvrir` et pas un
  // `basculer` : la demande n'est jamais une fermeture.
  useEffect(() => {
    const pastille = pastilleRef.current
    if (!pastille) return
    const surDemande = () => {
      setSurvolActif(false)
      if (calque?.zone) {
        setEpingle(false)
        if (calque.etat?.contenu === 'filtres' && !calqueOuvert) calque.fermer()
        monDeclencheur.current = pastille
        calque.ouvrir('filtres', pastille)
        return
      }
      setEpingle(true)
    }
    pastille.addEventListener(EVT_OUVRIR_FILTRES_STAT, surDemande)
    return () => pastille.removeEventListener(EVT_OUVRIR_FILTRES_STAT, surDemande)
  }, [vide, calque, calqueOuvert])

  if (vide) return null

  // D3 — l'ordre canonique s'applique ICI, dans le cœur partagé, UNE SEULE FOIS : c'est ce qui
  // fait que le call-site direct du badge KPI (`ZoneDashboards`), qui ne passe pas par le wrapper
  // territoire, en hérite sans qu'on y pense. Ne pas trier chez les appelants.
  const ordered = sortFilterDetails(details)

  const surClic = (e: React.MouseEvent<HTMLButtonElement>) => {
    const g = geste.consommer()
    if (g === 'souris') return
    if (g === 'doigt') {
      setSurvolActif(false)
      if (calque?.zone) {
        setEpingle(false)
        // Un calque Filtres ouvert par un AUTRE entonnoir de la stat est remplacé, pas refermé.
        if (calque.etat?.contenu === 'filtres' && !calqueOuvert) calque.fermer()
        monDeclencheur.current = e.currentTarget
        calque.basculer('filtres', e.currentTarget)
        return
      }
    }
    setEpingle((v) => !v)
  }

  const popoverVisible = epingle
    ? 'opacity-100 pointer-events-auto'
    : `opacity-0 pointer-events-none${survolActif ? ' group-hover/badge:opacity-100 group-hover/badge:pointer-events-auto' : ''} group-focus-within/badge:opacity-100 group-focus-within/badge:pointer-events-auto`

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- délégation : Échap et la sortie du focus remontent de la pastille `<button>` et du popover, seuls focalisables
    <span
      ref={racineRef}
      className="relative group/badge"
      onKeyDown={(e) => { if (e.key === 'Escape' && epingle) { e.preventDefault(); setEpingle(false); pastilleRef.current?.focus() } }}
      onBlur={(e) => { if (epingle && !e.currentTarget.contains(e.relatedTarget as Node | null)) setEpingle(false) }}
    >
      <button
        ref={pastilleRef}
        type="button"
        // Un vrai bouton (D8-4) : un lecteur d'écran y voit enfin quelque chose d'activable, et le
        // clavier l'atteint. Le nom dit ce qu'il ouvre ; le compteur visible y est contenu
        // (WCAG 2.5.3, « label in name »).
        aria-label={`Filtres actifs : ${details.length}`}
        {...{ [ATTR_ENTONNOIR_STAT]: '' }}
        // L'état EXPLICITE (calque ouvert ou popover épinglé), jamais le survol.
        aria-expanded={calqueOuvert || epingle}
        aria-controls={calqueOuvert ? idCalque : idPopover}
        onPointerDown={geste.onPointerDown}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') setSurvolActif(true) }}
        // ⚠️ Conservé : sans ce `preventDefault`, un simple CLIC SOURIS focalisait la pastille ⇒
        // `group-focus-within/badge` restait vrai après que la souris s'éloigne ⇒ le popover
        // 280 px demeurait ouvert, `pointer-events-auto` et `z-50`, RECOUVRANT la représentation
        // qu'il décrit et interceptant ses clics (AC9 de la story popover-filtres). Le focus
        // PROGRAMMATIQUE (D8) et le focus au CLAVIER ne passent pas par mousedown.
        onMouseDown={(e) => e.preventDefault()}
        onClick={surClic}
        // `focus-visible:` (et non `focus:`) : la pastille ne s'entoure qu'au clavier, jamais au
        // survol ni au clic souris (WCAG 2.4.7 sans anneau parasite).
        className={`inline-flex items-center justify-center gap-1 h-6 ${CIBLE_TACTILE_GROUPEE} text-xs font-medium rounded-full px-2 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2`}
        style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
      >
        <Filter size={12} aria-hidden="true" />
        {details.length}
      </button>
      {/* Dropdown : visuellement caché (opacity-0 + pointer-events-none) mais
          présent dans le DOM pour rester focusable au clavier. Visible quand le
          badge est survolé (group-hover) OU quand un de ses enfants a le focus
          (group-focus-within) — sans cela, les boutons X étaient inatteignables
          au clavier (WCAG 2.1.1 keyboard fail). Épinglé au clavier (D8-4).
          ⛔ Absent pendant que le calque Filtres est ouvert : une seule liste à l'écran, et
          jamais deux boutons « Supprimer le filtre X » homonymes (AC5). */}
      {!calqueOuvert && (
        <div id={idPopover} className={`absolute top-full right-0 z-50 pt-2 transition-opacity duration-150 ${popoverVisible}`}>
          <div className="bg-white rounded-lg shadow-lg border border-gray-200 px-3 py-2 text-xs text-gray-700 w-[280px]">
            <ListeFiltres variante="popover" ordered={ordered} onRemove={onRemove} onClearAll={onClearAll ? handleClearAll : undefined} />
          </div>
        </div>
      )}
      {calqueOuvert && calque?.zone && createPortal(
        <StatOverlay
          id={idCalque}
          panneau="Filtres"
          etiquetteFermer="Fermer les filtres"
          onFermer={calque.fermer}
          declencheur={calque.etat?.declencheur ?? null}
          focusInitial="premier-controle"
        >
          <ListeFiltres variante="calque" ordered={ordered} onRemove={onRemove} onClearAll={onClearAll ? handleClearAll : undefined} />
        </StatOverlay>,
        calque.zone,
      )}
    </span>
  )
}

/**
 * LA LISTE DES FILTRES ACTIFS, écrite une fois (story backlog-smartphone-8, T6) : rendue par le
 * popover d'ordinateur (variante `popover`, DOM et classes d'avant la story) et par le calque
 * Filtres (variante `calque` : lignes « {filtre} : {valeur} », croix de 44 px, D8-6).
 */
function ListeFiltres({ variante, ordered, onRemove, onClearAll }: {
  variante: 'popover' | 'calque'
  ordered: FilterDetail[]
  onRemove: (filterKey: string) => void
  onClearAll?: () => void
}) {
  // D7 — le libellé VISIBLE reste le mot du porteur ; le nom accessible et l'infobulle disent la
  // PORTÉE. Le suffixe « de la page » est OBLIGATOIRE, pas décoratif : `FicheFiltres` porte déjà
  // `aria-label="Effacer tous les filtres"` sur la MÊME page — sans lui on créerait un troisième
  // homonyme.
  const toutEffacer = onClearAll && (
    /* La primitive porte `w-full sm:w-auto` (forme barre de filtres, story 18-20). Dans un popover
       de 280 px ce `w-full` déborderait sous le breakpoint `sm`. Ce conteneur shrink-to-fit résout
       le pourcentage contre la largeur intrinsèque du bouton — sans forker la primitive ni la
       surcharger d'un `!important`. */
    <span className="inline-flex shrink-0">
      <ClearAllButton
        onClick={onClearAll}
        type="button"
        aria-label="Effacer tous les filtres de la page"
        title="Effacer tous les filtres de la page"
      />
    </span>
  )

  if (variante === 'calque') {
    return (
      <div className="flex flex-col">
        {toutEffacer && <div className="flex justify-end px-4 py-2">{toutEffacer}</div>}
        {ordered.map(({ filterKey, label, display }) => (
          <div key={filterKey} className="flex min-h-11 items-center justify-between gap-2 border-t border-black/5 pl-4 pr-1 first:border-t-0">
            <p className="min-w-0 py-2 text-sm text-gray-700 wrap-break-word">
              <span className="font-medium" style={{ color: 'var(--color-accent-ink-site)' }}>{label}</span>
              {` : ${display}`}
            </p>
            <button
              type="button"
              onClick={() => onRemove(filterKey)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:-outline-offset-2"
              style={{ color: 'var(--color-accent-ink-site)' }}
              aria-label={`Supprimer le filtre ${label}`}
              title={`Supprimer le filtre ${label}`}
            >
              <X size={16} strokeWidth={3} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    )
  }

  return (
    <>
      {/* AC9 — largeur figée à `w-[280px]` : la pilule s'installe DANS l'en-tête existant, à
          droite de « Filtres : », sans élargir le popover ni pousser de ligne sur deux lignes.
          `text-gradient` reste sur le SEUL titre (il applique un background-clip: text qui
          effacerait le libellé du bouton s'il portait sur le conteneur). */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-sm font-bold text-gradient">Filtres :</span>
        {toutEffacer}
      </div>
      {ordered.map(({ filterKey, label, display }) => (
        <div key={filterKey} className="py-1 border-t border-gray-100 first:border-t-0 first:pt-0">
          <div className="flex items-center justify-between gap-1">
            <span className="font-medium" style={{ color: 'var(--color-accent-ink-site)' }}>{label}</span>
            <button
              onClick={() => onRemove(filterKey)}
              className="shrink-0 p-0.5 rounded-full opacity-60 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 transition-opacity"
              style={{ color: 'var(--color-accent-ink-site)' }}
              aria-label={`Supprimer le filtre ${label}`}
              title={`Supprimer le filtre ${label}`}
            >
              <X size={12} strokeWidth={3} aria-hidden="true" />
            </button>
          </div>
          <span className="text-gray-500 wrap-break-word">{display}</span>
        </div>
      ))}
    </>
  )
}

interface FilterCountBadgeProps {
  affectedByFilters: string[]
}

/**
 * Wrapper TERRITOIRE (signature publique INCHANGÉE `{ affectedByFilters }`). Lit le store
 * territoire (`useAppStore`), calcule l'intersection `affectedByFilters` ∩ filtres actifs,
 * puis DÉLÈGUE le rendu au cœur présentationnel partagé. Le DOM produit est identique à
 * l'historique → assertions a11y-sweep/axe-core vertes sans modification (story prep-postepic16-5).
 */
export default function FilterCountBadge({ affectedByFilters }: FilterCountBadgeProps) {
  const filters = useAppStore(s => s.filters)
  const removeFilter = useAppStore(s => s.removeFilter)
  const clearFilters = useAppStore(s => s.clearFilters)
  const speciesData = useAppStore(s => s.speciesData)
  const isViewLocked = useAppStore(s => s.isViewLocked)
  const adminDefaultAnneeDebut = useAppStore(s => s.adminDefaultAnneeDebut)

  /**
   * Le vidage changerait-il QUELQUE CHOSE ? Sans cette garde, la pilule est un BOUTON MORT sur
   * le chemin le plus fréquenté : un tenant qui pose une année par défaut atterrit avec
   * `anneeDebut = adminDefaultAnneeDebut` ⇒ la pastille affiche « 1 » ⇒ la pilule s'affiche ⇒ le
   * clic appelle `clearFilters`, qui RÉINJECTE la même valeur (`filtersSlice.ts`) ⇒ rien ne
   * bouge, à l'écran comme dans le popover. C'est exactement le « bouton mort » que la prop
   * `onClearAll?` dit empêcher — la présence du callback EST le signal, donc c'est ICI, à la
   * source du signal, que ça se règle (D7), pas par un `disabled` dans le cœur présentationnel.
   *
   * ⚠️ Balaie TOUT le store, pas les seules lignes de CE popover : la portée est la PAGE (D7),
   * donc un filtre actif hors `affectedByFilters` rend le clic utile même si le popover n'affiche
   * que la borne admin.
   * ⚠️ `excludeIncompleteYear` et `activeFilters` sont exclus parce que `clearFilters` les
   * PRÉSERVE — les compter rendrait la garde toujours vraie, donc inerte.
   * ⛔ Ne touche PAS `clearFilters` (ses trois effets de bord restent hors périmètre, cf.
   * `deferred-work.md`) : on décide seulement de FOURNIR ou non le callback.
   */
  const clearWouldChangeSomething = useMemo(() => {
    return (Object.keys(filters) as (keyof FilterState)[]).some(key => {
      if (key === 'activeFilters' || key === 'excludeIncompleteYear') return false
      const val = filters[key]
      if (key === 'anneeDebut') return val !== adminDefaultAnneeDebut
      if (val === null || val === undefined) return false
      if (Array.isArray(val) && val.length === 0) return false
      return true
    })
  }, [filters, adminDefaultAnneeDebut])

  const activeFilterDetails = useMemo<FilterDetail[]>(() => {
    return affectedByFilters
      .filter(filterKey => {
        const val = filters[filterKey as keyof FilterState]
        if (val === null || val === undefined) return false
        if (Array.isArray(val) && val.length === 0) return false
        return true
      })
      .map(filterKey => {
        const label = filterLabel(filterKey)
        const val = filters[filterKey as keyof FilterState]
        let display: string
        if (filterKey === 'selectedEspece' && speciesData) {
          const values = Array.isArray(val) ? val as string[] : [String(val)]
          // Série `backlog-noms-fr` (D-N4) : le nom français de l'espèce, jamais la liste
          // `nom_vern` brute ; la valeur du filtre reste le `cd_ref` (D-N2).
          const names = values.map(cdRef => {
            const sp = speciesData.get(String(cdRef))
            return nomFrancaisEspece(Number(cdRef), sp?.nomVern) || sp?.nomValide || String(cdRef)
          })
          display = names.length <= 2 ? names.join(', ') : `${names.slice(0, 2).join(', ')} et ${names.length - 2} autres`
        } else {
          const monthNames = filterKey === 'selectedMois' ? MONTH_NAMES : undefined
          display = getFilterDisplayValue(val as string | number | string[] | number[] | null, monthNames, filterKey)
        }
        return { filterKey, label, display }
      })
  }, [affectedByFilters, filters, speciesData])

  return (
    <FilterCountBadgeView
      details={activeFilterDetails}
      onRemove={(filterKey) => removeFilter(filterKey as keyof FilterState)}
      // D7 — portée PAGE assumée : `clearFilters` est l'action que le bouton « Tout effacer » de
      // la barre de filtres câble déjà. En construire une troisième, locale au popover, donnerait
      // au même libellé deux comportements selon l'endroit du clic. Deux effets de bord ASSUMÉS,
      // non réparés ici (cf. `deferred-work.md`) : la borne admin du tenant revient
      // (`adminDefaultAnneeDebut`) — c'est le bon comportement produit, l'utilisateur retrouve la
      // page telle qu'elle s'est présentée à lui ; et `clearFilters` n'honore pas `isViewLocked` —
      // inatteignable par ce chemin, puisque `disabled` rend `null` avant.
      // `undefined` quand le vidage serait un no-op ⇒ pas de pilule, pas de bouton mort (cf.
      // `clearWouldChangeSomething` ci-dessus).
      onClearAll={clearWouldChangeSomething ? clearFilters : undefined}
      disabled={isViewLocked}
    />
  )
}
