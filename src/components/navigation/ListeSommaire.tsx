// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA LISTE DES SECTIONS DU SOMMAIRE : une entrée par section, dans l'ordre de l'admin, avec sa
 * pastille, sa description et ses pilules selon `presentation.sommaire`.
 *
 * Extraite du panneau de `SectionTOC` (story backlog-bandeau-3, AC13) : le panneau (à partir de
 * 1024 px) et le menu de la page (`MenuPage`, sous 1024 px) la rendent tous deux, jamais une
 * seconde copie. ⛔ Elle ne monte aucun observateur et n'écrit rien : la section courante et le
 * geste de choix viennent de l'appelant. Le bandeau latéral (`SommaireDuBandeau`,
 * `backlog-bandeau-5`) la monte telle quelle.
 *
 * ⛔ Elle porte LE `<nav aria-label="Sections de la page">` : ce nom est unique dans la page (D12 /
 * G9 de 28-3.8). Le bandeau latéral (`max-lg:hidden`), le panneau et le menu ne sont jamais
 * visibles ensemble.
 *
 * Accordéon (story `backlog-bandeau-4-accordeon-sections`, D4-8) : avec `accordeon`, la liste est
 * l'ARBRE de l'accordéon. Chaque entrée est un nœud `aria-expanded` (vrai pour la section ouverte)
 * (motif de divulgation, pas un `role="tree"`) ; seule l'entrée ouverte porte `aria-controls`, vers la
 * région de sa section (`accordeon-<id>`) : une section jamais ouverte n'est pas montée, l'IDREF
 * serait vide. Une entrée à 0 s'ouvre : ni `aria-disabled`, ni opacité réduite (le contraste d'un
 * contrôle actif est dû), sa pastille dit 0. Avec `interrupteur`, la liste commence par
 * l'interrupteur « Une à la fois » (`role="switch"`). Toujours sans store : l'hôte du contenant lit
 * l'accordéon et passe ces deux props.
 *
 * « Tout effacer » de section (correctif D-S37 de `backlog-bandeau-5`, AC12 bis) : avec
 * `onToutEffacer`, que seul le bandeau latéral passe (en `lateral`, la rangée de la page est cachée
 * à partir de 1024 px), chaque nœud dont une pilule est active porte un bouton au dessin de lien,
 * VOISIN du bouton de l'entrée, jamais dedans. Après l'effacement, le focus va sur la première
 * pilule du nœud (comportement de `GroupePage`), sinon sur l'entrée. Sans le rappel (panneau, menu),
 * l'entrée garde sa structure.
 */

import React from 'react'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import { annonceStatsAffichees } from '@/components/filters/ChipsetSections'
import { nomToutEffacerSection } from '@/lib/charts/libellesGroupes'
import PilulesSection from './PilulesSection'

/** Nom accessible du sommaire : ⛔ UNIQUE dans la page (D12 / G9 de 28-3.8). */
export const ETIQUETTE_SOMMAIRE = 'Sections de la page'

export interface ListeSommaireProps {
  /** Les entrées, dans l'ordre du layout (voir `SectionTOCProps.sections`). */
  sections: readonly EntreeSommaire[]
  /** La section courante (`aria-current`), ou `null`. */
  courante: string | null
  /** `presentation.sommaire.description` : la description de chaque section sous son titre. */
  description: boolean
  /** Posé si et seulement si l'admin permet les pilules ET que l'hôte en fournit la bascule. */
  onBasculer?: (cle: string) => void
  /** Le choix d'une entrée. `actif` est faux pour une entrée grisée (0 carte) : l'appelant l'ignore. */
  onChoisir: (section: string, actif: boolean) => void
  /** Préfixe des identifiants de description (un `useId` de l'appelant). */
  idBase: string
  /** Accordéon actif : la section ouverte ; chaque entrée devient un nœud de l'arbre. */
  accordeon?: { ouverte: string | null }
  /** L'interrupteur « Une à la fois / Toutes » (règle « au choix du visiteur ») ; absent, aucun. */
  interrupteur?: { uneALaFois: boolean; onBasculer: () => void }
  /**
   * « Tout effacer » d'une section (le bandeau latéral seul) : reçoit les clés des pilules du nœud,
   * dans leur ordre. Lu seulement avec `onBasculer` (pas de pilule, rien à effacer).
   */
  onToutEffacer?: (cles: readonly string[]) => void
}

/**
 * Le lien « Tout effacer » d'un nœud, peint aux jetons du sommaire : ⛔ jamais un utilitaire
 * `*-toc-*` (garde `sommaireCouleursCompilation`), et une valeur de thème se pose par `style`.
 */
const COULEURS_TOUT_EFFACER = {
  color: 'var(--color-toc-text)',
  outlineColor: 'var(--color-toc-accent)',
} as React.CSSProperties

/** Le libellé visible de l'interrupteur de l'accordéon. */
export const LIBELLE_INTERRUPTEUR = 'Une à la fois'

export default function ListeSommaire({ sections, courante, description, onBasculer, onChoisir, idBase, accordeon, interrupteur, onToutEffacer }: ListeSommaireProps) {
  return (
    <nav aria-label={ETIQUETTE_SOMMAIRE}>
      {interrupteur && (
        <button
          type="button"
          role="switch"
          aria-checked={interrupteur.uneALaFois}
          onClick={interrupteur.onBasculer}
          data-testid="accordeon-interrupteur"
          className="sommaire-interrupteur flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          <span>{LIBELLE_INTERRUPTEUR}</span>
          <span aria-hidden="true" className="sommaire-interrupteur-piste inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5">
            <span className="sommaire-interrupteur-pouce block h-3.5 w-3.5 rounded-full" />
          </span>
        </button>
      )}
      <ul className="flex flex-col gap-1 py-1">
        {sections.map(({ section, affichees, pilules }) => {
          const { id, titre } = section
          /* La pastille compte ce que la page MONTRE de la section (fourni par l'hôte, même
             source que les pilules), jamais les ancres du DOM : `useCurrentSection` ne sert
             plus qu'au saut et à la section courante. */
          const n = affichees.length
          // Accordéon : une entrée à 0 s'ouvre (règle 9, D4-5) ; elle garde son grisé.
          const actif = n > 0 || accordeon !== undefined
          const texteDescription = description ? section.description?.trim() : undefined
          const idDescription = texteDescription ? `${idBase}-description-${id}` : undefined
          /* Couleurs (story backlog-sommaire-3a) : `.sommaire-entree` peint le texte,
             l'anneau de focus, le survol (entrées actives non courantes seulement) et la
             ligne courante (fond et barre), tous lus sur `aria-current` et
             `aria-disabled`. Repère sans couleur (WCAG 1.4.1) : les actives en
             semi-gras, la courante en gras par la variante `aria-[current=true]:`.
             ⚠️ L'entrée grisée (`opacity-45`) ne tient pas 4,5:1 : WCAG 1.4.3 exempte un
             composant inactif, écart assumé. ⛔ L'opacité se pose sur le BOUTON, jamais sur
             le `<li>` : les pilules dessous restent à plein contraste (AC7).
             ⛔ Titre et description passent à la ligne, jamais tronqués (AC18). */
          const effacer = onToutEffacer && onBasculer && pilules.some((p) => p.active) ? onToutEffacer : undefined
          const entree = (
            <button
              type="button"
              onClick={() => onChoisir(id, actif)}
              aria-disabled={actif ? undefined : true}
              aria-current={courante === id ? 'true' : undefined}
              aria-expanded={accordeon ? accordeon.ouverte === id : undefined}
              aria-controls={accordeon && accordeon.ouverte === id ? `accordeon-${id}` : undefined}
              aria-describedby={idDescription}
              data-testid="section-toc-entry"
              data-section-id={id}
              data-section-count={n}
              className={`sommaire-entree flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 aria-[current=true]:font-bold ${
                n > 0 ? 'font-semibold' : actif ? '' : 'cursor-default opacity-45 focus-visible:opacity-100'
              }`}
            >
              <span className="min-w-0 break-words">{titre}</span>
              <span
                aria-hidden="true"
                className="sommaire-pastille shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums"
              >
                {n}
              </span>
              <span className="sr-only">{annonceStatsAffichees(n)}</span>
            </button>
          )
          return (
            <li key={id}>
              {onToutEffacer ? (
                <div className="flex items-start gap-1">
                  {entree}
                  {effacer && (
                    <button
                      type="button"
                      aria-label={nomToutEffacerSection(titre)}
                      onClick={(e) => {
                        const noeud = e.currentTarget.closest('li')
                        effacer(pilules.map((p) => p.cle))
                        // Les pilules restent montées (clé React = clé de stat) : le focus les rejoint.
                        const premiere = noeud?.querySelector<HTMLElement>('[data-testid="sommaire-pilule"]')
                        ;(premiere ?? noeud?.querySelector<HTMLElement>('[data-testid="section-toc-entry"]'))?.focus()
                      }}
                      data-testid="sommaire-tout-effacer"
                      className="min-h-11 shrink-0 rounded-full px-2 text-xs font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-1"
                      style={COULEURS_TOUT_EFFACER}
                    >
                      Tout effacer
                    </button>
                  )}
                </div>
              ) : (
                entree
              )}
              {texteDescription && (
                <p
                  id={idDescription}
                  data-testid="section-toc-description"
                  className="sommaire-description px-3 pb-1 text-xs break-words"
                >
                  {texteDescription}
                </p>
              )}
              {onBasculer && <PilulesSection titre={titre} pilules={pilules} onBasculer={onBasculer} />}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
