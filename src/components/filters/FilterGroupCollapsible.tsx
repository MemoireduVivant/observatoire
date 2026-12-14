// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Un GROUPE de filtres repliable dans le panneau plein écran (story 28-3.3, D5).
 *
 * Même patron que `FilterBarShell.tsx:136` : `<button aria-expanded aria-controls>` + une
 * région dont le CONTENU EST DÉMONTÉ au repli (`hidden={collapsed}` ET `{!collapsed && …}`).
 * Le démontage n'est pas une optimisation : un contrôle laissé monté sous `hidden` reste
 * atteignable par la recherche du navigateur et par certains lecteurs d'écran.
 *
 * ⛔ **Ce composant ne décide JAMAIS s'il doit exister.** Un groupe sans membre rendable n'est
 * pas rendu du tout (`grouperFiltres` n'en produit pas) : jamais un en-tête grisé « 0 » qui
 * déplie du vide, doctrine `isCouchesPanelVisible` héritée de `layers_config`.
 *
 * Couche `src/components/filters/` : DUMB, ZÉRO import de store (`storeAgnostic.test.ts`).
 */

import React from 'react'
import { ChevronDown } from 'lucide-react'

export interface FilterGroupCollapsibleProps {
  /** Libellé du groupe (`FILTER_GROUP_LABELS`). */
  label: string
  open: boolean
  onToggle: () => void
  /** Id de la région contrôlée — unique dans la page (préfixé par `useId` chez l'appelant). */
  regionId: string
  /** Nombre de valeurs actives dans ce groupe. `> 0` ⇒ pastille (jamais affichée à 0). */
  activeCount?: number
  /**
   * Pastille SUR MESURE, qui remplace celle d'`activeCount` (story 28-3.4).
   *
   * ⚠️ Deux champs, parce que la pastille visible et ce que le lecteur d'écran entend ne
   * peuvent pas être la même chaîne : le chipset groupé affiche « 4/9 » — mesuré, un
   * « 4 affichés sur 9 » ne tient pas dans les 312 px de large du cadre à 360 px — mais un
   * ratio nu est imprononçable. `texte` est `aria-hidden`, `annonce` est la phrase entière.
   * Absente ⇒ le comportement d'`activeCount` d'aujourd'hui, à l'octet.
   */
  badge?: { readonly texte: string; readonly annonce: string }
  /**
   * Contrôle rendu À CÔTÉ de l'en-tête, hors de son `<button>` (story 28-3.4, D8).
   *
   * ⛔ **Jamais dans le bouton d'en-tête.** Un contrôle qui déplie ET défile la page est une
   * double action que rien n'annonce, sur l'élément le plus cliqué du panneau. Absent ⇒ le
   * markup est byte-identique à celui des call-sites de 28-3.3 (aucune enveloppe ajoutée).
   */
  apresTitre?: React.ReactNode
  children: React.ReactNode
}

export default function FilterGroupCollapsible({
  label,
  open,
  onToggle,
  regionId,
  activeCount = 0,
  badge,
  apresTitre,
  children,
}: FilterGroupCollapsibleProps) {
  const enTete = (
      <h3 className={apresTitre ? 'm-0 min-w-0 flex-1' : 'm-0'}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={regionId}
          /* Cible tactile ≥ 44 px (R4). */
          className="flex min-h-11 w-full items-center justify-between gap-2 px-1 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          {/* ⚠️ Les classes de troncature ne sont posées QUE dans le mode `badge` : sous
              `apresTitre`, l'en-tête partage sa ligne avec un second contrôle et un libellé
              long la ferait déborder. Les call-sites de 28-3.3 gardent leur rendu à l'octet. */}
          <span className={badge ? 'flex min-w-0 items-center gap-2' : 'flex items-center gap-2'}>
            <span className={`text-base font-bold text-gradient${badge ? ' truncate' : ''}`}>{label}</span>
            {(badge ?? activeCount > 0) && (
              <>
                <span
                  aria-hidden="true"
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-(--color-on-accent) text-xs font-bold leading-5 text-center${
                    badge ? ' tabular-nums shrink-0' : ''
                  }`}
                  style={{ background: 'var(--color-accent)' }}
                >
                  {badge ? badge.texte : activeCount}
                </span>
                {/* ⚠️ La pastille est `aria-hidden` (c'est un chiffre nu, illisible hors
                    contexte) : sans cet équivalent, le compte du groupe était MUET pour un
                    lecteur d'écran, alors que le déclencheur, lui, annonce le sien. */}
                <span className="sr-only">
                  {badge
                    ? badge.annonce
                    : `${activeCount} filtre${activeCount > 1 ? 's' : ''} actif${activeCount > 1 ? 's' : ''}`}
                </span>
              </>
            )}
          </span>
          <ChevronDown
            size={18}
            color="var(--color-accent-ink-site)"
            strokeWidth={2.5}
            className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </h3>
  )

  return (
    <section className="border-b border-black/5 last:border-b-0" data-testid="filter-group">
      {/* ⛔ L'enveloppe flex n'est posée QUE si un contrôle adjacent existe : sans elle, le
          markup des call-sites de 28-3.3 change pour rien, et une story en revue ne doit pas
          payer l'ouverture faite pour une autre. */}
      {apresTitre ? (
        <div className="flex items-center gap-1">
          {enTete}
          {apresTitre}
        </div>
      ) : (
        enTete
      )}
      {/* ⛔ La classe de disposition n'est posée QUE lorsque la région est ouverte, et ce
          n'est pas un raffinement : `[hidden] { display: none }` et `.flex { display: flex }`
          ont la MÊME spécificité (0,1,0), et l'utility Tailwind, déclarée après le preflight,
          l'emporte. L'attribut `hidden` était donc INERTE — le contenu étant démonté par
          `{open && children}`, il restait une boîte vide portant `pb-4`, soit une bande de
          16 px sous CHAQUE groupe replié. ⚠️ Le test qui « couvrait » ce point assertait la
          présence de l'attribut, jamais son effet : jsdom n'applique pas la cascade Tailwind,
          il serait resté vert même si le groupe replié avait affiché ses contrôles en clair. */}
      <div id={regionId} hidden={!open} className={open ? 'flex flex-wrap items-center gap-3 pb-4' : undefined}>
        {open && children}
      </div>
    </section>
  )
}
