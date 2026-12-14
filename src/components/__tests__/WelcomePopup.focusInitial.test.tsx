// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

import WelcomePopup from '../WelcomePopup'

/**
 * Garde du FOCUS INITIAL des pop'ups d'accueil — spec
 * `spec-bouton-fermer-anneau-focus-popups`.
 *
 * Symptôme corrigé : `react-focus-lock`, faute d'ancre explicite, pose le focus sur le premier
 * élément tabbable du piège. Ici le bouton « Fermer » est le SEUL tabbable : il le recevait à
 * chaque ouverture et s'affichait cerclé de l'anneau de l'agent utilisateur, comme s'il était
 * déjà sélectionné.
 *
 * ⚠️ Ce fichier teste les ATTRIBUTS RENDUS, pas `document.activeElement`. jsdom ne reproduit
 * pas fidèlement le déplacement de focus de `react-focus-lock` (pas de layout, pas d'ordre de
 * tabulation calculé) : une assertion sur l'élément actif y passerait au vert sans rien
 * prouver du comportement navigateur. Le contrat vérifiable ici est donc l'ANCRE — c'est elle
 * qui décide où le focus atterrit, et c'est elle qu'une régression retirerait. Le symptôme
 * lui-même se contrôle à l'œil dans un navigateur (§Verification de la spec).
 */

const popup = { title: 'Bienvenue', content: "Message d'accueil de l'observatoire." }

/**
 * Chaîne d'anneau attendue, en UN SEUL morceau et VOLONTAIREMENT non factorisée entre les deux
 * fichiers de garde. Asserter la chaîne entière (et non le seul fragment `outline-2`) est ce qui
 * fait mordre la garde sur une DIVERGENCE : changer la couleur dans une seule des deux pop'ups
 * laisserait le fragment commun intact et la suite verte.
 */
const ANNEAU_FOCUS_CLAVIER =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]'

describe('WelcomePopup — focus initial', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('ancre le focus initial sur le dialogue', () => {
    render(<WelcomePopup popup={popup} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.hasAttribute('data-autofocus')).toBe(true)
    expect(dialog.getAttribute('tabindex')).toBe('-1')
    // Le conteneur, lui, n'a pas à porter d'indicateur visible : il est `fixed inset-0`, et
    // l'anneau de l'agent utilisateur cernerait tout le viewport à l'ouverture.
    expect(dialog.className).toContain('focus:outline-none')
  })

  it('rend le dialogue à l’intérieur d’un FocusLock ACTIF', () => {
    // Sans cette garde, l'ancre pourrait rester en place pendant que le piège disparaît
    // (FocusLock retiré, ou passé `disabled`) : les attributs seraient intacts, la suite verte,
    // et le focus ne serait plus jamais déplacé — le symptôme d'origine, non détecté.
    // `data-focus-lock-disabled` est l'attribut que react-focus-lock pose sur son wrapper.
    render(<WelcomePopup popup={popup} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.closest('[data-focus-lock-disabled="false"]')).not.toBeNull()
  })

  it('ne pose PAS l’ancre sur le bouton « Fermer »', () => {
    render(<WelcomePopup popup={popup} />)
    const fermer = screen.getByText('Fermer').closest('button')!
    expect(fermer.hasAttribute('data-autofocus')).toBe(false)
  })

  it('laisse le bouton « Fermer » dans le tab-order avec un anneau au focus CLAVIER', () => {
    render(<WelcomePopup popup={popup} />)
    const fermer = screen.getByText('Fermer').closest('button')!
    // Pas de tabIndex négatif : le bouton reste atteignable au clavier.
    expect(fermer.getAttribute('tabindex')).toBeNull()
    expect(fermer.className).toContain(ANNEAU_FOCUS_CLAVIER)
    // Aucune suppression d'indicateur, sous AUCUNE forme : `outline-none` nu,
    // `focus:outline-none`, `focus-visible:outline-none` et `outline-0` retireraient tous le
    // focus clavier d'un élément interactif (WCAG 2.4.7). Une assertion sur la seule chaîne
    // `focus:outline-none` laisserait passer les trois autres.
    expect(fermer.className).not.toMatch(/outline-none|outline-0(?![.\d])/)
  })

  it('ferme la pop’up au clic sur « Fermer » (comportement inchangé)', () => {
    render(<WelcomePopup popup={popup} />)
    fireEvent.click(screen.getByText('Fermer').closest('button')!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('ferme la pop’up sur Escape (WCAG 2.1.2, comportement inchangé)', () => {
    render(<WelcomePopup popup={popup} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
