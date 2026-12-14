// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `RampGallery` (story `backlog-rampes-librairie-et-selecteur`, T2/T7).
 *
 * ⚠️ **Aucun snapshot.** 35 swatches : un snapshot casserait à chaque ajout de rampe tout
 * en restant muet sur une régression de comportement — le pire des deux mondes (§Tests,
 * « théâtre à NE PAS écrire »).
 *
 * ⚠️ L'assertion la plus mordante du fichier est `aria-selected` ABSENT. Sa violation est
 * SILENCIEUSE : la galerie resterait cliquable, jolie, verte à tout test de comportement —
 * et un lecteur d'écran annoncerait mal, ou pas du tout, la palette cochée. Différence d'un
 * mot entre annoncé et muet (ADR-10).
 */
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import RampGallery from '../RampGallery'
import { getRamp, resolveVisitorRamps, TENANT_RAMP_ID } from '@/lib/choropleth/rampLibrary'

const RAMPES = resolveVisitorRamps() // les 7 par défaut (ADR-05)
const TENANT_STOPS = ['#edf8e9', '#006d2c']

const PINNED = {
  id: TENANT_RAMP_ID,
  label: "Couleurs de l'observatoire",
  description: 'les couleurs choisies par cet observatoire',
  stops: TENANT_STOPS,
}

function monter(props: Partial<React.ComponentProps<typeof RampGallery>> = {}) {
  const onChange = vi.fn()
  const onPreview = vi.fn()
  const onEscape = vi.fn()
  const utils = render(
    <RampGallery
      ramps={RAMPES}
      value={TENANT_RAMP_ID}
      onChange={onChange}
      onPreview={onPreview}
      onEscape={onEscape}
      pinned={PINNED}
      {...props}
    />,
  )
  return { ...utils, onChange, onPreview, onEscape }
}

const cellules = () => screen.getAllByRole('radio')

describe('RampGallery — a11y (ADR-10)', () => {
  it('le conteneur est une `radiogroup` nommée', () => {
    monter()
    expect(screen.getByRole('radiogroup', { name: 'Palette de couleurs de la carte' })).toBeInTheDocument()
  })

  it('chaque cellule porte `aria-checked` — et JAMAIS `aria-selected`', () => {
    const { container } = monter()
    for (const c of cellules()) expect(c).toHaveAttribute('aria-checked')
    // ⚠️ L'assertion qui compte. `aria-selected` appartient aux listbox / onglets / grilles
    // de données ; sur une radiogroup, il est ignoré ou mal restitué.
    expect(container.querySelector('[aria-selected]')).toBeNull()
  })

  it('une seule cellule est cochée : celle dont l\'id est `value`', () => {
    monter({ value: 'viridis' })
    const coches = cellules().filter((c) => c.getAttribute('aria-checked') === 'true')
    expect(coches).toHaveLength(1)
    expect(coches[0]).toHaveAccessibleName(/Contraste maximal/)
  })

  it('UN SEUL tabstop, et il est sur la rampe active', () => {
    // Sans cela, 35 rampes = 35 arrêts de tabulation entre la sidebar et la carte.
    monter({ value: 'viridis' })
    const tabbables = cellules().filter((c) => c.getAttribute('tabindex') === '0')
    expect(tabbables).toHaveLength(1)
    expect(tabbables[0]).toHaveAccessibleName(/Contraste maximal/)
  })

  it('le focus initial entre sur la rampe active', () => {
    monter({ value: 'greens' })
    expect(document.activeElement).toHaveAccessibleName(/Forêt/)
  })

  it('valeur inconnue (curation resserrée depuis) ⇒ le point d\'entrée clavier reste la 1re cellule', () => {
    // Jamais de grille sans tabstop : le clavier doit pouvoir entrer, même sur un état bancal.
    monter({ value: 'rampe-disparue' })
    const tabbables = cellules().filter((c) => c.getAttribute('tabindex') === '0')
    expect(tabbables).toHaveLength(1)
    expect(tabbables[0]).toBe(cellules()[0])
  })

  it('AC11 — nom accessible = « {label} — {description} », blocs de couleur `aria-hidden`', () => {
    const { container } = monter()
    const foret = getRamp('greens')!
    expect(screen.getByRole('radio', { name: `${foret.label} — ${foret.description}` })).toBeInTheDocument()
    for (const s of container.querySelectorAll('[data-testid="ramp-swatch"]')) {
      expect(s).toHaveAttribute('aria-hidden', 'true')
    }
  })
})

describe('RampGallery — clavier (sélection MANUELLE, pas « selection follows focus »)', () => {
  it('les flèches déplacent le focus et déclenchent l\'aperçu, SANS cocher', () => {
    const { onPreview, onChange } = monter({ value: TENANT_RAMP_ID })
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(onPreview).toHaveBeenCalled()
    // ⚠️ Cocher au passage rendrait Échap-restaure sans objet : le visiteur ne pourrait plus
    // traverser la grille pour comparer sans s'engager.
    expect(onChange).not.toHaveBeenCalled()
  })

  it('grille 2D : haut/bas sautent d\'une LIGNE (2 colonnes), pas d\'une cellule', () => {
    const { onPreview } = monter({ value: TENANT_RAMP_ID, pinned: undefined })
    // Focus initial sur `greens` (index 0). ArrowDown ⇒ index 2 = `ylgn` (Prairie).
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(onPreview).toHaveBeenLastCalledWith('ylgn')
  })

  it('haut/bas suivent la grille RÉELLEMENT rendue — une par section (revue de code)', () => {
    // ⚠️ Le DOM rend un `grid-cols-2` PAR SECTION, chacun repartant en colonne 0. Sauter de
    // ±2 sur la liste PLATE est donc faux dès qu'une section a un nombre IMPAIR de cellules —
    // et l'entrée épinglée du tenant en a exactement UNE. Depuis elle, ArrowDown atterrissait
    // sur `blues` alors que la cellule visuellement en dessous est `greens`. Le focus (donc
    // l'aperçu, donc la CARTE) partait sur une palette sans rapport avec le geste.
    //
    // ⚠️ Le test précédent monte SANS `pinned` : c'est exactement la configuration où le bug
    // ne se voit pas. Celui-ci monte la galerie telle que la sidebar publique la rend.
    const { onPreview } = monter({ value: TENANT_RAMP_ID })
    expect(document.activeElement).toHaveAccessibleName(/^Couleurs de l'observatoire/)
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(onPreview).toHaveBeenLastCalledWith('greens')
    // Et le retour : depuis `greens` (1re cellule de la section suivante), ArrowUp remonte
    // sur l'épinglée, pas dans le vide.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' })
    expect(document.activeElement).toHaveAccessibleName(/^Couleurs de l'observatoire/)
  })

  it('le tabstop SUIT le focus (roving réel), il ne reste pas sur la cellule cochée', () => {
    // Le motif WAI-ARIA veut un tabstop qui suit le focus. Dérivé de `value` seul — qui ne
    // bouge qu'à la confirmation, la sélection étant MANUELLE — sortir en `Tab` puis revenir
    // en `Shift+Tab` ramenait le visiteur au début de la grille, en ré-émettant un aperçu.
    monter({ value: TENANT_RAMP_ID })
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    const tabbables = cellules().filter((c) => c.getAttribute('tabindex') === '0')
    expect(tabbables).toHaveLength(1)
    expect(tabbables[0]).toBe(document.activeElement)
  })

  it('la navigation ne sort JAMAIS de la grille (pas de wrap, pas de crash aux bords)', () => {
    const { onPreview } = monter({ value: TENANT_RAMP_ID })
    // ⚠️ Le focus INITIAL a déjà émis un aperçu (il passe par `onFocus`, comme toute arrivée
    // au clavier) : on repart donc du compteur d'appels, pas de zéro. C'est le comportement
    // voulu — cet aperçu-là peint la rampe DÉJÀ cochée, donc ne change rien à l'écran.
    const avant = onPreview.mock.calls.length
    // Focus sur la 1re cellule : reculer ne doit ni bouger le focus, ni ré-émettre.
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(onPreview.mock.calls.length).toBe(avant)
    expect(document.activeElement).toBe(cellules()[0])
  })

  it('Espace et Entrée confirment le choix', () => {
    for (const key of [' ', 'Enter']) {
      const { onChange, unmount } = monter({ value: TENANT_RAMP_ID, pinned: undefined })
      fireEvent.keyDown(document.activeElement!, { key })
      expect(onChange).toHaveBeenCalledWith('greens')
      unmount()
    }
  })

  it('Échap met fin à l\'aperçu PUIS referme — dans cet ordre', () => {
    const { onPreview, onEscape } = monter()
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onPreview).toHaveBeenCalledWith(null)
    expect(onEscape).toHaveBeenCalled()
  })
})

describe('RampGallery — aperçu à chaud (ADR-09)', () => {
  it('le survol d\'une cellule annonce SON id', () => {
    const { onPreview } = monter()
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Contraste maximal/ }))
    expect(onPreview).toHaveBeenLastCalledWith('viridis')
  })

  it('sortir de la grille met fin à l\'aperçu', () => {
    // Sans cela, la carte resterait peinte avec une rampe que personne n'a choisie.
    const { onPreview } = monter()
    fireEvent.mouseLeave(screen.getByRole('radiogroup'))
    expect(onPreview).toHaveBeenLastCalledWith(null)
  })

  it('le clic confirme et remonte l\'id', () => {
    const { onChange } = monter()
    fireEvent.click(screen.getByRole('radio', { name: /Océan/ }))
    expect(onChange).toHaveBeenCalledWith('blues')
  })

  it('le DÉMONTAGE met fin à l\'aperçu (revue de code)', () => {
    // ⚠️ Les trois annulations d'origine (souris qui sort, Échap, confirmation) sont toutes
    // des ÉVÉNEMENTS : aucune ne se produit quand le composant DISPARAÎT sous le doigt —
    // choroplèthe désactivé, changement d'analyse, curation vide arrivant après l'ouverture.
    // `choroplethRampPreview` vit dans le store Zustand (singleton module) qui SURVIT au
    // composant, et `effectiveRampId` le fait gagner sur le choix confirmé : la carte, la
    // légende et le swatch restaient peints sur une palette que personne n'avait validée.
    const { onPreview, unmount } = monter()
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Contraste maximal/ }))
    expect(onPreview).toHaveBeenLastCalledWith('viridis')
    unmount()
    expect(onPreview).toHaveBeenLastCalledWith(null)
  })

  it('sortir de la grille au CLAVIER met fin à l\'aperçu', () => {
    // Le jumeau clavier de `onMouseLeave`. Un seul tabstop ⇒ `Tab` sort du premier coup, et
    // l'aperçu posé par `onFocus` n'était retiré par rien.
    const { onPreview } = monter()
    const dehors = document.createElement('button')
    document.body.appendChild(dehors)
    fireEvent.blur(document.activeElement!, { relatedTarget: dehors })
    expect(onPreview).toHaveBeenLastCalledWith(null)
    dehors.remove()
  })

  it('une fenêtre qui perd le focus ne touche PAS à l\'aperçu', () => {
    // `relatedTarget: null` = le navigateur qui passe en arrière-plan, pas un geste du
    // visiteur. Repeindre la carte à ce moment-là serait un effet de bord invisible.
    const { onPreview } = monter()
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Contraste maximal/ }))
    fireEvent.blur(document.activeElement!, { relatedTarget: null })
    expect(onPreview).toHaveBeenLastCalledWith('viridis')
  })
})

describe('RampGallery — épinglage tenant (ADR-08)', () => {
  it('AC8 — la rampe du tenant est PREMIÈRE et marquée « Couleurs de l\'observatoire »', () => {
    monter()
    expect(cellules()[0]).toHaveAccessibleName(/^Couleurs de l'observatoire —/)
    expect(screen.getByText("Couleurs de l'observatoire")).toBeInTheDocument()
  })

  it('l\'entrée épinglée peint les stops du TENANT, pas ceux d\'une rampe du catalogue', () => {
    const { container } = monter()
    const blocs = container
      .querySelectorAll('[data-testid="ramp-swatch"]')[0]
      .querySelectorAll('[data-swatch-stop]')
    expect(blocs).toHaveLength(TENANT_STOPS.length)
  })

  it('sans `pinned`, la galerie ne rend que le catalogue', () => {
    monter({ pinned: undefined })
    expect(cellules()).toHaveLength(RAMPES.length)
  })
})

describe('RampGallery — badges (admin seulement)', () => {
  it('côté public, aucun badge « déconseillée » ni code technique', () => {
    // On ne demande pas à un visiteur d'arbitrer une propriété colorimétrique.
    monter({ ramps: resolveVisitorRamps(['rainbow']), value: TENANT_RAMP_ID })
    expect(screen.queryByText(/déconseillée/)).toBeNull()
    expect(screen.queryByText('Rainbow')).toBeNull()
  })

  it('côté admin, la rampe déconseillée porte son ⚠️ et son code technique', () => {
    monter({
      ramps: resolveVisitorRamps(['rainbow']),
      value: TENANT_RAMP_ID,
      variant: 'admin',
      showBadges: true,
    })
    expect(screen.getByText(/déconseillée/)).toBeInTheDocument()
    expect(screen.getByText('Rainbow')).toBeInTheDocument()
  })

  it('le badge CVD est QUALIFIÉ — jamais un « accessible » nu', () => {
    monter({ ramps: resolveVisitorRamps(['viridis', 'ylgnbu']), value: TENANT_RAMP_ID, variant: 'admin', showBadges: true })
    expect(screen.getByText('daltonisme : les 3 types')).toBeInTheDocument()
    expect(screen.getByText('sauf tritanopie')).toBeInTheDocument()
  })
})
