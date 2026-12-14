// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

import WelcomePopup from '../WelcomePopup'

/**
 * Garde du défilement : une image et un texte plus hauts que l'écran restent lisibles en entier,
 * bouton « Fermer » compris. jsdom n'a pas de mise en page : la garde porte sur les classes qui
 * décident du comportement, mesuré dans Chromium, WebKit et Firefox. Le voile est un conteneur
 * flex qui défile ; la carte se centre par `m-auto`, dont les marges tombent à zéro quand elle
 * dépasse. Sans `m-auto`, un centrage posé sur le voile (`items-center`, `place-items-center`)
 * rogne le haut, même avec le défilement. Une hauteur posée sur la carte la borne et rogne le bas.
 */

const popup = {
  title: 'Atlas des oiseaux nicheurs',
  content: 'Un paragraphe assez long pour dépasser la hauteur d’un petit écran. '.repeat(60),
  image: '/logos-partenaires.png',
}

function voile(): HTMLElement {
  return screen.getByRole('dialog')
}

function classes(el: Element): string[] {
  return el.className.split(/\s+/)
}

describe('WelcomePopup : contenu plus haut que l’écran', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('fait défiler le voile, en conteneur flex pour que les marges automatiques jouent', () => {
    render(<WelcomePopup popup={popup} />)
    expect(classes(voile())).toContain('overflow-y-auto')
    expect(classes(voile())).toContain('flex')
  })

  it('ne centre pas la carte depuis le voile', () => {
    render(<WelcomePopup popup={popup} />)
    expect(classes(voile())).not.toContain('items-center')
    expect(classes(voile())).not.toContain('place-items-center')
  })

  it('centre la carte par ses marges automatiques, sans hauteur posée sur elle', () => {
    render(<WelcomePopup popup={popup} />)
    const carte = voile().firstElementChild!
    expect(classes(carte)).toContain('m-auto')
    expect(carte.className).not.toMatch(/(^|\s)(max-)?h-/)
  })
})
