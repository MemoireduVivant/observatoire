// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'ÉCRAN DE CHOIX d'un filtre, dans une feuille plein écran (story backlog-smartphone-4, P6-1 à
 * P6-5, 2026-10-07).
 *
 * Un écran suivant de la feuille (`EcranSuivant`) qui consomme une `SourceChoix`
 * (`src/lib/filters/ecranDeChoix.ts`) : en-tête « ← Retour » + titre, champ de recherche si la
 * ligne le veut (D4), liste à coches (multiple) ou à sélection (simple), pied « ← Retour · N
 * espèces » en multiple. Il est rendu par `LigneDeChoix`, qui garde l'état « ouvert ».
 *
 * A11y (`docs/accessibility.md` §5.2) :
 *  - avec recherche, le champ est un combobox dont le focus ne quitte pas (`aria-activedescendant`,
 *    `preventDefault` au `mousedown` de la liste, motif de `ChampRangSuggestions`) ; le nombre de
 *    valeurs trouvées est annoncé (`aria-live="polite"`) ;
 *  - sans recherche, la liste elle-même est focalisable : flèches, Début, Fin, Espace et Entrée ;
 *  - les messages (« Aucune valeur… », « … et N autres ») sont HORS du listbox : un message
 *    n'est pas une option.
 *
 * ⛔ Le champ de recherche est à 16 px (`text-base!`, F2) : sous 16 px, iOS zoome la page à chaque
 * ouverture. ⛔ Aucun écouteur d'Escape ici : Escape appartient à la feuille, qui dépile (D6).
 * ⛔ Couche sans store (`storeAgnostic.test.ts`) : la source arrive par props.
 */

import React, { useEffect, useId, useMemo, useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import TypeaheadSearchInput from './TypeaheadShell'
import { EcranSuivant, useEcranSuivant } from './FeuilleEcranSuivant'
import type { OptionChoix, SourceChoix } from '@/lib/filters/ecranDeChoix'
import { formatNumberFull } from '@/utils/formatters'

export interface EcranDeChoixProps {
  /** Titre de l'écran (« Famille ») : son nom accessible et celui de la liste. */
  titre: string
  source: SourceChoix
  /** Un champ de recherche en tête de l'écran (D4). */
  recherche: boolean
  /** Le champ de recherche, que `LigneDeChoix` focalise dans le geste (D5). */
  champRef?: React.Ref<HTMLInputElement>
  /** Invite et nom accessible du champ (« Toutes les familles »). */
  invite?: string
  onRetour: () => void
  /**
   * Pied des écrans multiples : le libellé du nombre d'espèces (« 1 204 espèces »), ou `null`
   * tant qu'il n'est pas connu : le pied dit alors « Retour » seul (D7, ⛔ jamais « 0 espèce »).
   * Ignoré en choix simple, qui n'a pas de pied.
   *
   * Absent (`undefined`) : le libellé que publie le pied de la feuille hôte (backlog-smartphone-5,
   * D6, « 1 234 observations »), ou rien.
   */
  compteEspeces?: string | null
  /** Contenu au-dessus de la liste (sémantique du filtre, plafond, confirmation). */
  avant?: React.ReactNode
  /**
   * Message quand la liste est vide, à la place des deux messages par défaut : l'invite d'une
   * source qui n'interroge qu'à partir de deux caractères, ou son « rien trouvé » qui dit où.
   */
  messageVide?: React.ReactNode
}

/** Les options rangées par section, dans l'ordre d'arrivée ; une seule section sans nom sinon. */
function sections(options: readonly OptionChoix[]): { groupe: string | undefined; options: { o: OptionChoix; idx: number }[] }[] {
  const out: { groupe: string | undefined; options: { o: OptionChoix; idx: number }[] }[] = []
  options.forEach((o, idx) => {
    const derniere = out[out.length - 1]
    if (derniere && derniere.groupe === o.groupe) derniere.options.push({ o, idx })
    else out.push({ groupe: o.groupe, options: [{ o, idx }] })
  })
  return out
}

export default function EcranDeChoix({
  titre,
  source,
  recherche,
  champRef,
  invite,
  onRetour,
  compteEspeces,
  avant,
  messageVide,
}: EcranDeChoixProps) {
  const compteFeuille = useEcranSuivant()?.compte ?? null
  const comptePied = compteEspeces !== undefined ? compteEspeces : compteFeuille
  const { requete, setRequete, options, chargement, valeurs, onChoisir, multiple, reste = 0 } = source
  const [actif, setActif] = useState(-1)
  const listboxId = useId()
  const optBaseId = useId()

  // Une nouvelle liste invalide l'option active (jamais d'index fantôme).
  useEffect(() => {
    setActif(-1)
  }, [requete])
  useEffect(() => {
    setActif((i) => (i >= options.length ? options.length - 1 : i))
  }, [options.length])

  const idActif = actif >= 0 && options[actif] ? `${optBaseId}-${actif}` : undefined
  useEffect(() => {
    if (idActif) document.getElementById(idActif)?.scrollIntoView?.({ block: 'nearest' })
  }, [idActif])

  const choisir = (o: OptionChoix | undefined) => {
    if (!o || o.inerte) return
    const resultat = onChoisir(o.value)
    // Simple : le toucher applique et revient (P6-5), sauf confirmation en attente.
    if (!multiple && resultat !== false) onRetour()
  }

  const clavier = (e: React.KeyboardEvent) => {
    const n = options.length
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActif((i) => (n === 0 ? -1 : Math.min(i + 1, n - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActif((i) => (n === 0 ? -1 : Math.max(i - 1, 0)))
    } else if (e.key === 'Home' && !recherche) {
      e.preventDefault()
      setActif(n === 0 ? -1 : 0)
    } else if (e.key === 'End' && !recherche) {
      e.preventDefault()
      setActif(n - 1)
    } else if (e.key === 'Enter' || (e.key === ' ' && !recherche)) {
      if (e.nativeEvent.isComposing) return
      if (actif >= 0) {
        e.preventDefault()
        choisir(options[actif])
      }
    }
  }

  const q = requete.trim()
  const total = options.length + reste
  const annonce = `${formatNumberFull(total)} valeur${total > 1 ? 's' : ''} trouvée${total > 1 ? 's' : ''}`
  const blocs = useMemo(() => sections(options), [options])

  const rendreOption = ({ o, idx }: { o: OptionChoix; idx: number }) => {
    const coche = valeurs.includes(o.value)
    return (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- liste `aria-activedescendant` : le clavier vit sur le champ ou la liste (flèches, Entrée, Espace), l’option ne prend jamais le focus
      <li
        key={o.value}
        id={`${optBaseId}-${idx}`}
        role="option"
        aria-selected={coche}
        aria-disabled={o.inerte ? true : undefined}
        onClick={() => choisir(o)}
        className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-base ${
          o.inerte ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:bg-amber-50/40'
        } ${idx === actif ? 'bg-amber-50/70' : ''}`}
      >
        {multiple ? (
          <span
            aria-hidden="true"
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 ${
              coche ? 'border-(--color-accent) bg-(--color-accent)' : 'border-(--color-accent)'
            }`}
          >
            {coche && <Check size={12} className="text-(--color-on-accent)" />}
          </span>
        ) : (
          <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center">
            {coche && <Check size={18} strokeWidth={2.5} color="var(--color-accent-ink-site)" />}
          </span>
        )}
        {o.couleur && (
          <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: o.couleur }} />
        )}
        {o.detail ? (
          <span className="flex min-w-0 flex-1 flex-col py-1">
            <span className={`truncate ${coche ? 'font-semibold' : 'font-medium'}${o.labelItalique ? ' italic' : ''}`}>{o.label}</span>
            <span className={`truncate text-sm text-gray-500${o.detailRomain ? '' : ' italic'}`}>{o.detail}</span>
          </span>
        ) : (
          <span className={`min-w-0 flex-1 truncate ${coche ? 'font-semibold' : 'font-medium'}${o.labelItalique ? ' italic' : ''}`}>{o.label}</span>
        )}
        {o.compte !== undefined && (
          <span className="shrink-0 text-sm tabular-nums text-gray-500">{formatNumberFull(o.compte)}</span>
        )}
      </li>
    )
  }

  // Pied SOBRE, celui de la feuille Partager (backlog-smartphone-3) : ⛔ aucun bouton en dégradé
  // dans une feuille (backlog-smartphone-2, garde du tiroir sur `button.bg-gradient-primary`).
  const pied = multiple ? (
    <button
      type="button"
      onClick={onRetour}
      className="flex min-h-11 w-full items-center justify-center gap-1 rounded-full border border-black/10 bg-white/80 px-5 text-sm font-medium text-(--color-accent-ink-site) transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-1"
    >
      <ChevronLeft size={18} strokeWidth={2.5} aria-hidden="true" />
      {comptePied ? `Retour · ${comptePied}` : 'Retour'}
    </button>
  ) : undefined

  return (
    <EcranSuivant titre={titre} onRetour={onRetour} pied={pied} testId="ecran-de-choix">
      {avant}
      {recherche && (
        <>
          <TypeaheadSearchInput
            inputRef={champRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={idActif}
            aria-label={invite ?? titre}
            placeholder={invite ?? titre}
            enterKeyHint="search"
            value={requete}
            onChange={(e) => setRequete(e.target.value)}
            onKeyDown={clavier}
            className="text-base!"
          />
          <p aria-live="polite" className="sr-only">
            {chargement ? '' : annonce}
          </p>
        </>
      )}
      {chargement ? (
        <p role="status" className="text-sm italic text-gray-500">
          Chargement…
        </p>
      ) : (
        <>
          {/* `preventDefault` au `mousedown` (avec recherche) : un toucher dans la liste ne retire
              pas le focus du champ, donc ne referme pas le clavier entre deux coches. */}
          <ul
            id={listboxId}
            role="listbox"
            aria-label={titre}
            aria-multiselectable={multiple ? true : undefined}
            aria-activedescendant={recherche ? undefined : idActif}
            tabIndex={recherche ? undefined : 0}
            onKeyDown={recherche ? undefined : clavier}
            onFocus={recherche ? undefined : () => setActif((i) => (i < 0 && options.length > 0 ? 0 : i))}
            onMouseDown={recherche ? (e) => e.preventDefault() : undefined}
            className="flex flex-col gap-0.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {blocs.map((b) =>
              b.groupe === undefined ? (
                b.options.map(rendreOption)
              ) : (
                <li key={`groupe-${b.groupe}`} role="presentation">
                  <p aria-hidden="true" className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {b.groupe}
                  </p>
                  <ul role="group" aria-label={b.groupe} className="flex flex-col gap-0.5">
                    {b.options.map(rendreOption)}
                  </ul>
                </li>
              ),
            )}
          </ul>
          {options.length === 0 && (
            <p role="status" className="px-3 py-2 text-center text-sm text-gray-500">
              {messageVide ?? (q ? <>Aucune valeur ne contient «&nbsp;{q}&nbsp;».</> : 'Aucune valeur avec les filtres en cours.')}
            </p>
          )}
          {reste > 0 && (
            <p role="status" className="px-3 py-2 text-center text-sm text-gray-500">
              … et {formatNumberFull(reste)} autres : précisez la saisie.
            </p>
          )}
        </>
      )}
    </EcranSuivant>
  )
}
