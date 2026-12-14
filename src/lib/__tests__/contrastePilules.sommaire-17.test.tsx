// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-17` (AC11) : les contrastes des pilules, de la case cochée et du pied de
 * section, MESURÉS sur le thème par défaut (`resolveThemeVars`), jamais un nombre recopié.
 *
 * ⚠️ **Pourquoi c'est muet.** jsdom ne peint pas : une opacité remise sur la pilule, un texte blanc
 * en dur sur un dégradé clair, ne cassent aucun test de rendu. L'opacité est lue sur la pilule rendue
 * (et sur la case cochée) : la remettre à 0,9 compose le dégradé sur blanc et fait rougir le premier
 * critère (3,88:1 à l'extrémité accent).
 *
 * Le dégradé : `color-mix(in srgb, primaire p %, accent)`, égal à `compositeOver(primaire, accent, p)`
 * pour deux couleurs opaques, échantillonné en 21 points (un texte sombre peut avoir son pire point à
 * l'intérieur du mélange).
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { COULEURS_INTERFACE, DEFAULT_THEME, SURFACE_SITE_PUBLIC, resolveTheme, resolveThemeVars } from '@/lib/themeResolve'
import { compositeOver, contrastRatio } from '@/utils/colors'
import PilulesSection from '@/components/navigation/PilulesSection'
import { CaseActive } from '@/components/filters/ChipsetSections'

afterEach(cleanup)

const VARS = resolveThemeVars(resolveTheme(DEFAULT_THEME))
const BLANC = '#ffffff'
const GRIS_INACTIF = COULEURS_INTERFACE.find((c) => c.variable === '--color-stat-inactive')!.defautHex

/** L'opacité peinte d'un élément rendu (vide : 1). */
const opaciteDe = (el: HTMLElement) => (el.style.opacity === '' ? 1 : Number(el.style.opacity))

function opacitePilule(): number {
  render(<PilulesSection titre="S" pilules={[{ cle: 'groupes', libelle: 'Groupes', active: true }]} onBasculer={() => {}} />)
  return opaciteDe(screen.getByTestId('sommaire-pilule'))
}

function opaciteCase(): number {
  render(<CaseActive cas={{ key: 'k', label: 'K' }} position={1} total={2} onRetirer={() => {}} />)
  return opaciteDe(screen.getByTestId('chipset-case-active'))
}

/** Le pire contraste du texte sur le dégradé peint à `opacite` sur la page blanche, en 21 points. */
function pireSurDegrade(opacite: number): number {
  let pire = Infinity
  for (let i = 0; i <= 20; i++) {
    const melange = compositeOver(VARS['--color-primary'], VARS['--color-accent'], i / 20)
    pire = Math.min(pire, contrastRatio(VARS['--color-on-degrade'], compositeOver(melange, BLANC, opacite)))
  }
  return pire
}

describe('AC11 : contrastes mesurés sur le thème par défaut', () => {
  it('`--color-on-degrade` sur le dégradé de la pilule enfoncée, en chaque point : au moins 4,5:1', () => {
    expect(pireSurDegrade(opacitePilule())).toBeGreaterThanOrEqual(4.5)
  })

  it('la même mesure sur la case cochée du chipset (opacité retirée, D17-6)', () => {
    expect(pireSurDegrade(opaciteCase())).toBeGreaterThanOrEqual(4.5)
  })

  it('TÉMOIN : l’ancienne opacité de 0,9 posée sur blanc tomberait sous 4,5:1', () => {
    expect(pireSurDegrade(0.9)).toBeLessThan(4.5)
  })

  it('blanc sur `--color-stat-inactive` (pilule masquée, case décochée) : au moins 4,5:1', () => {
    expect(contrastRatio(BLANC, GRIS_INACTIF)).toBeGreaterThanOrEqual(4.5)
  })

  it('`--color-on-accent` sur `--color-accent` (« Suivante ») : au moins 4,5:1', () => {
    expect(contrastRatio(VARS['--color-on-accent'], VARS['--color-accent'])).toBeGreaterThanOrEqual(4.5)
  })

  it('`--color-accent-ink-site` sur le fond du site (contour de « Précédente », anneaux) : au moins 3:1', () => {
    expect(contrastRatio(VARS['--color-accent-ink-site'], SURFACE_SITE_PUBLIC)).toBeGreaterThanOrEqual(3)
  })
})
