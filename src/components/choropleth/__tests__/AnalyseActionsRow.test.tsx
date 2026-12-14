// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — AnalyseActionsRow (story backlog-choroplethe-analyses-generiques, T3).
 *
 * ⚠️ Aucun snapshot ici (§Tests → Théâtre) : un snapshot de cette ligne rougirait à chaque
 * ajustement de classe utilitaire sans jamais rien prouver.
 *
 * ⚠️ Aucun test de media-query non plus — jsdom n'évalue ni `md:` ni `@md:`. Le responsive
 * se vérifie en revue navigateur. Ce qui SE teste, c'est l'ADR-03 : **un seul arbre DOM**,
 * la mise en page seule change. On l'atteste par l'absence de rendu conditionnel (un seul
 * sous-arbre porte les deux régimes de classes) et par l'ordre de lecture unique.
 *
 * ⚠️ Le test « container query et non media query » N'EST PAS cosmétique : un `md:` rendu
 * à 768 px de VIEWPORT écrasait les trois zones dans une sidebar de 250 px (constaté en
 * revue navigateur, corrigé en `@container` + `@md:`). jsdom ne peut pas voir l'écrasement,
 * mais il peut voir le PRÉFIXE — c'est la seule prise automatisable sur cette régression.
 */
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import AnalyseActionsRow from '../AnalyseActionsRow'

const STOPS = ['#edf8e9', '#006d2c']

const renderRow = (props: Partial<React.ComponentProps<typeof AnalyseActionsRow>> = {}) =>
  render(
    <AnalyseActionsRow
      stops={STOPS}
      analyseLabel="Nombre d'observations"
      onDisable={props.onDisable ?? vi.fn()}
      {...props}
    />,
  )

describe('AnalyseActionsRow — trois zones, un seul arbre DOM (ADR-03 / AC4)', () => {
  it('la ligne porte les DEUX régimes de mise en page (`flex-col` + `@md:flex-row`)', () => {
    const { container } = renderRow()
    const racine = container.querySelector('[data-testid="analyse-actions-row"]')!
    const flex = racine.querySelector('.flex')!
    expect(flex.className).toContain('flex-col')
    expect(flex.className).toContain('@md:flex-row')
  })

  it('la bascule est mesurée sur le CONTENEUR, pas sur le viewport', () => {
    // ⚠️ La racine ÉTABLIT le conteneur (`@container`) et aucun préfixe `md:` de media
    // query ne subsiste : c'est la largeur de la boîte qui décide, pas celle de l'écran.
    // Un `md:` ici écraserait les trois zones dans la sidebar de ~250 px dès qu'un écran
    // dépasse 768 px — le bug attrapé en revue navigateur.
    const { container } = renderRow({ onOpenRampPicker: vi.fn() })
    const racine = container.querySelector('[data-testid="analyse-actions-row"]')!
    expect(racine.className).toContain('@container')
    // ⚠️ `getAttribute('class')` et NON `el.className` : sur un élément SVG (les icônes
    // lucide ne sont pas mockées dans ce fichier), `className` est un `SVGAnimatedString`,
    // que `join(' ')` sérialise en `[object SVGAnimatedString]`. Le garde-fou était donc
    // AVEUGLE à tout `md:` porté par une icône — silencieusement.
    const classesDuSousArbre = Array.from(racine.querySelectorAll('*'))
      .map((el) => el.getAttribute('class') ?? '')
      .join(' ')
    expect(`${racine.className} ${classesDuSousArbre}`).not.toMatch(/(^|\s)(sm|md|lg|xl):/)
  })

  it('une seule racine de ligne est rendue (pas deux blocs alternés mobile/desktop)', () => {
    // ⚠️ C'est l'assertion qui mord si quelqu'un « simplifie » en dupliquant le bloc :
    // deux arbres désynchroniseraient l'ordre de tabulation et doubleraient les tests.
    const { container } = renderRow({ filtres: <div data-testid="filtres" /> })
    expect(container.querySelectorAll('[data-testid="analyse-actions-row"]')).toHaveLength(1)
    expect(screen.getAllByTestId('filtres')).toHaveLength(1)
  })

  it('l\'ordre de lecture est rampe → filtres → sortie', () => {
    // ⚠️ Le chevron est monté ici À DESSEIN, et la sortie est désignée par son NOM
    // accessible — pas par un `querySelector('button')` nu. Ce sélecteur-là renvoyait
    // « Désactiver » PAR ACCIDENT (chevron absent) ; dès que la story aval branche le
    // chevron, il aurait renvoyé le chevron — situé AVANT les filtres — et le test
    // rougissait sur un ordre pourtant correct.
    const { container } = renderRow({
      filtres: <div data-testid="filtres" />,
      onOpenRampPicker: vi.fn(),
    })
    const racine = container.querySelector('[data-testid="analyse-actions-row"]')!
    const noeuds = Array.from(racine.querySelectorAll('*'))
    const rang = (el: Element) => noeuds.indexOf(el)
    const swatch = racine.querySelector('[data-testid="ramp-swatch"]')!
    const filtres = racine.querySelector('[data-testid="filtres"]')!
    const sortie = screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' })
    expect(rang(swatch)).toBeLessThan(rang(filtres))
    expect(rang(filtres)).toBeLessThan(rang(sortie))
    // Le chevron reste dans la zone RAMPE : il ne s'intercale pas entre filtres et sortie.
    expect(rang(screen.getByRole('button', { name: /Changer la rampe/ }))).toBeLessThan(rang(filtres))
  })
})

describe('AnalyseActionsRow — chevron (AC6)', () => {
  it('sans handler d\'ouverture, le chevron n\'est PAS rendu (aucun contrôle mort)', () => {
    renderRow()
    expect(screen.queryByRole('button', { name: /Changer la rampe/ })).toBeNull()
    // Témoin : la ligne rend bien son autre bouton.
    expect(screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' })).toBeTruthy()
  })

  it('avec handler, le chevron est rendu, porte `aria-expanded` et nomme l\'analyse', () => {
    const onOpenRampPicker = vi.fn()
    renderRow({ onOpenRampPicker })
    const chevron = screen.getByRole('button', { name: /Changer la rampe/ })
    expect(chevron.getAttribute('aria-expanded')).toBe('false')
    expect(chevron.getAttribute('aria-label')).toContain("Nombre d'observations")
  })
})

describe('AnalyseActionsRow — composant présentationnel pur', () => {
  it('la sortie passe par le handler reçu, jamais par le store', () => {
    const onDisable = vi.fn()
    renderRow({ onDisable })
    screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' }).click()
    expect(onDisable).toHaveBeenCalledTimes(1)
  })

  it('peint les stops reçus (la ligne ne recalcule aucune rampe)', () => {
    const { container } = renderRow()
    const blocs = container.querySelectorAll('[data-swatch-stop]')
    expect(blocs).toHaveLength(STOPS.length)
  })
})
