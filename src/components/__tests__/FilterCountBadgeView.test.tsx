// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du CŒUR PRÉSENTATIONNEL partagé `FilterCountBadgeView` (story prep-postepic16-5, P7).
 *
 * Le cœur est props-in / events-out, SANS store : c'est lui que réutilisent à l'identique le
 * wrapper territoire (`FilterCountBadge`, couvert par a11y-sweep) et la carte de fiche
 * (`FichePromotedChartCard`). On verrouille ici son contrat : rend `null` à vide/désactivé,
 * compteur = nb de détails, a11y des boutons `×`, et `onRemove` reçoit la bonne `filterKey`.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FilterCountBadgeView, type FilterDetail } from '../FilterCountBadge'

const DETAILS: FilterDetail[] = [
  { filterKey: 'geographic', label: 'Lieu', display: 'Abbeville' },
  { filterKey: 'annee', label: 'Période', display: 'Depuis 2000' },
]

const CLEAR_ALL_SELECTOR = 'button[aria-label="Effacer tous les filtres de la page"]'
/** La pastille entonnoir (un `button` depuis backlog-smartphone-8, D8-4). */
const PASTILLE = 'button[aria-label^="Filtres actifs"]'
const ariaLabelsInDomOrder = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('button[aria-label^="Supprimer le filtre "]'))
    .map((b) => b.getAttribute('aria-label'))

describe('FilterCountBadgeView — cœur présentationnel partagé', () => {
  it('rend null si aucun détail', () => {
    const { container } = render(<FilterCountBadgeView details={[]} onRemove={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })

  it('rend null si disabled (même avec des détails)', () => {
    const { container } = render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} disabled />)
    expect(container.innerHTML).toBe('')
  })

  it('affiche le compteur = nombre de détails', () => {
    render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />)
    expect(screen.getByText('2')).toBeInTheDocument()
  })

  it('chaque ligne porte un bouton × avec aria-label explicite + svg aria-hidden', () => {
    const { container } = render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />)
    const btnLieu = container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')
    expect(btnLieu).not.toBeNull()
    expect(btnLieu?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('button[aria-label="Supprimer le filtre Période"]')).not.toBeNull()
  })

  it('clic × appelle onRemove avec la filterKey de la ligne', () => {
    const onRemove = vi.fn()
    const { container } = render(<FilterCountBadgeView details={DETAILS} onRemove={onRemove} />)
    fireEvent.click(container.querySelector('button[aria-label="Supprimer le filtre Période"]')!)
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith('annee')
  })

  it('affiche label + valeur de chaque filtre', () => {
    render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />)
    expect(screen.getByText('Lieu')).toBeInTheDocument()
    expect(screen.getByText('Abbeville')).toBeInTheDocument()
    expect(screen.getByText('Depuis 2000')).toBeInTheDocument()
  })
})

/**
 * Story hors-Epic `backlog-popover-filtres-ordre-libelles-tout-effacer` — AC4/AC7/AC8/AC9.
 * Tout se joue DANS le cœur : c'est le point d'application unique du tri et le seul endroit
 * qui connaît la pilule. Un test posé chez un appelant raterait l'autre appelant.
 */
describe('FilterCountBadgeView — ordre canonique (AC4/D3)', () => {
  it('trie les lignes selon FILTER_DISPLAY_ORDER, quel que soit l\'ordre reçu', () => {
    const { container } = render(
      <FilterCountBadgeView
        onRemove={vi.fn()}
        details={[
          { filterKey: 'anneeDebut', label: 'Depuis', display: '2000' },
          { filterKey: 'selectedGroup2', label: 'Groupe INPN', display: 'Oiseaux' },
          { filterKey: 'selectedRegne', label: 'Règne', display: 'Animalia' },
          { filterKey: 'selectedFamille', label: 'Famille', display: 'Falconidae' },
        ]}
      />,
    )
    // L'entonnoir ne se rouvre plus : Groupe INPN AVANT Famille (défaut d'origine de la story).
    expect(ariaLabelsInDomOrder(container)).toEqual([
      'Supprimer le filtre Règne',
      'Supprimer le filtre Groupe INPN',
      'Supprimer le filtre Famille',
      'Supprimer le filtre Depuis',
    ])
  })

  it('l\'ordre relatif des clés communes est le MÊME côté fiche (condition d\'arrêt)', () => {
    const { container } = render(
      <FilterCountBadgeView
        onRemove={vi.fn()}
        details={[
          { filterKey: 'temporal', label: 'Mois', display: 'Mai' },
          { filterKey: 'annee', label: 'Période', display: 'Depuis 2000' },
          { filterKey: 'listeRouge', label: 'Liste rouge', display: 'Vulnérable' },
          { filterKey: 'groupe', label: 'Groupe', display: 'Oiseaux' },
        ]}
      />,
    )
    expect(ariaLabelsInDomOrder(container)).toEqual([
      'Supprimer le filtre Groupe',       // QUOI
      'Supprimer le filtre Liste rouge',  // STATUT
      'Supprimer le filtre Période',      // QUAND (cadre)
      'Supprimer le filtre Mois',         // QUAND (pointe)
    ])
  })

  it('une clé inconnue du cœur reste rendue, en dernier (AC5 vu depuis le rendu)', () => {
    const { container } = render(
      <FilterCountBadgeView
        onRemove={vi.fn()}
        details={[
          { filterKey: 'filtreDuFutur', label: 'Futur', display: '?' },
          { filterKey: 'selectedRegne', label: 'Règne', display: 'Animalia' },
        ]}
      />,
    )
    expect(ariaLabelsInDomOrder(container)).toEqual([
      'Supprimer le filtre Règne',
      'Supprimer le filtre Futur',
    ])
  })
})

describe('FilterCountBadgeView — pilule « Tout effacer » (AC7/AC9/D7)', () => {
  it('SANS onClearAll : aucune pilule (pas de bouton mort)', () => {
    const { container } = render(<FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} />)
    expect(container.querySelector(CLEAR_ALL_SELECTOR)).toBeNull()
    expect(screen.queryByText('Tout effacer')).toBeNull()
  })

  it('AVEC onClearAll : pilule rendue, libellé visible « Tout effacer »', () => {
    const { container } = render(
      <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} onClearAll={vi.fn()} />,
    )
    const pilule = container.querySelector(CLEAR_ALL_SELECTOR)
    expect(pilule).not.toBeNull()
    expect(pilule?.textContent).toBe('Tout effacer')
  })

  it('le nom accessible ET l\'infobulle disent la PORTÉE (« de la page »)', () => {
    // Sans le suffixe, on créerait un TROISIÈME homonyme : `FicheFiltres` porte déjà
    // aria-label="Effacer tous les filtres" sur la même page, et `FicheStatsToggle` un
    // « Tout effacer » visible.
    const { container } = render(
      <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} onClearAll={vi.fn()} />,
    )
    const pilule = container.querySelector(CLEAR_ALL_SELECTOR)!
    expect(pilule.getAttribute('title')).toBe('Effacer tous les filtres de la page')
    expect(pilule.getAttribute('type')).toBe('button')
  })

  it('clic sur la pilule appelle onClearAll une fois, et JAMAIS onRemove', () => {
    const onClearAll = vi.fn()
    const onRemove = vi.fn()
    const { container } = render(
      <FilterCountBadgeView details={DETAILS} onRemove={onRemove} onClearAll={onClearAll} />,
    )
    fireEvent.click(container.querySelector(CLEAR_ALL_SELECTOR)!)
    expect(onClearAll).toHaveBeenCalledTimes(1)
    expect(onRemove).not.toHaveBeenCalled()
  })

  it('disabled ⇒ ni popover ni pilule, même avec onClearAll (vue verrouillée)', () => {
    const { container } = render(
      <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} onClearAll={vi.fn()} disabled />,
    )
    expect(container.innerHTML).toBe('')
  })

  it('AC9 (partiel) — la classe w-[280px] est toujours posée sur le popover', () => {
    // ⚠️ CE QUE CE TEST NE PROUVE PAS : que rien ne déborde. jsdom ne calcule AUCUN layout et
    // Tailwind n'est pas chargé — l'assertion passerait à l'identique si la pilule poussait le
    // titre sur deux lignes ou si le `w-full` de la primitive débordait. Elle vérifie une seule
    // chose : que personne n'a RETIRÉ la classe. La preuve d'AC9 est la revue navigateur
    // (AC-NAV), pas ce fichier — c'est le gate visuel de la rétro Epic 23.
    const { container } = render(
      <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} onClearAll={vi.fn()} />,
    )
    expect(container.querySelector('.w-\\[280px\\]')).not.toBeNull()
  })

  it('AC9 — un clic SOURIS sur la pastille ne la focalise pas (popover non collant)', () => {
    // Régression attrapée en revue : `tabIndex={-1}` retire de la TABULATION, pas du focus au
    // mousedown. Sans `preventDefault`, cliquer la pastille la focalisait ⇒ `:focus-within`
    // gardait le popover ouvert après le mouse-out, recouvrant la représentation décrite.
    // jsdom n'a pas `:focus-within` : on verrouille la CAUSE (le focus au mousedown), seule
    // chose observable ici.
    const { container } = render(
      <FilterCountBadgeView details={DETAILS} onRemove={vi.fn()} onClearAll={vi.fn()} />,
    )
    // backlog-smartphone-8 (D8-4) : la pastille est devenue un `button` (elle était un `span`
    // `tabindex="-1"`) : seul le sélecteur change, la cause verrouillée reste la même.
    const pastille = container.querySelector(PASTILLE) as HTMLElement
    // `fireEvent.mouseDown` respecte `preventDefault` : jsdom ne focalisera pas si l'appel est
    // fait. On vérifie ET le drapeau de l'événement ET l'absence de focus effectif.
    const evt = fireEvent.mouseDown(pastille)
    expect(evt).toBe(false) // `false` ⇒ preventDefault() a bien été appelé
    expect(document.activeElement).not.toBe(pastille)
  })
})

describe('FilterCountBadgeView — focus rendu après vidage (AC8/D8)', () => {
  /** Harnais contrôlé : le clic sur la pilule retire les lignes que le parent décide. */
  function Harness({ restant }: { restant: FilterDetail[] }) {
    const [details, setDetails] = useState<FilterDetail[]>(DETAILS)
    return (
      <FilterCountBadgeView
        details={details}
        onRemove={vi.fn()}
        onClearAll={() => setDetails(restant)}
      />
    )
  }

  it('le focus revient sur la pastille entonnoir, pas sur <body>', () => {
    // Cas NOMINAL territoire : `clearFilters` réinjecte la borne admin du tenant ⇒ une ligne
    // subsiste ⇒ la pastille survit et redevient le point de focus.
    const { container } = render(<Harness restant={[DETAILS[1]]} />)
    const pilule = container.querySelector(CLEAR_ALL_SELECTOR)!
    ;(pilule as HTMLElement).focus()
    expect(document.activeElement).toBe(pilule)

    fireEvent.click(pilule)

    const pastille = container.querySelector(PASTILLE)
    expect(pastille).not.toBeNull()
    expect(document.activeElement).toBe(pastille)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('vidage TOTAL : le cœur se démonte proprement (limite structurelle assumée)', () => {
    // Quand plus AUCUN filtre ne reste, le cœur rend `null` : la pastille elle-même n'existe
    // plus, il n'y a donc rien à focaliser. Ce test fige la limite pour qu'elle soit LUE, et
    // vérifie qu'on ne crashe pas en tentant de focaliser une ref détachée.
    const { container } = render(<Harness restant={[]} />)
    fireEvent.click(container.querySelector(CLEAR_ALL_SELECTOR)!)
    expect(container.innerHTML).toBe('')
  })
})
