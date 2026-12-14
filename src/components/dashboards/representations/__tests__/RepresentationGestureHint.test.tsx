// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import RepresentationGestureHint from '../RepresentationGestureHint'
import { GESTE_AMORCE_STORAGE_KEY, GESTE_AMORCE_DISMISS_MS } from '../gestureAffordance'

/**
 * Story 26-7 (AC-7d) — chip d'amorce ONE-SHOT. Les trois pièges du nudge 23-3 sont ici des
 * ASSERTIONS, pas des commentaires : flag écrit à l'affichage (pas au geste), double instance
 * desktop/mobile neutralisée, `localStorage` indisponible ⇒ pas de crash.
 */
beforeEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('RepresentationGestureHint — one-shot', () => {
  it('s’affiche la 1ʳᵉ fois, et POSE le flag dès l’affichage (pas au geste)', () => {
    const { getByTestId } = render(<RepresentationGestureHint />)
    expect(getByTestId('repr-gesture-hint').textContent).toMatch(/double-clic/i)
    // ⭐ Le flag est écrit À L'AFFICHAGE : sinon un visiteur qui ne double-clique jamais reverrait
    // le chip à CHAQUE visite — « unique » deviendrait mensonger (leçon code-review 23-3).
    expect(window.localStorage.getItem(GESTE_AMORCE_STORAGE_KEY)).toBe('1')
  })

  it('annonce LES DEUX gestes en une phrase (volet A drill + volet B zoom)', () => {
    const { getByTestId } = render(<RepresentationGestureHint />)
    const texte = getByTestId('repr-gesture-hint').textContent ?? ''
    expect(texte).toMatch(/double-clic/i)
    expect(texte).toMatch(/molette/i)
  })

  it('flag déjà posé (visite suivante) → AUCUN rendu', () => {
    window.localStorage.setItem(GESTE_AMORCE_STORAGE_KEY, '1')
    const { queryByTestId } = render(<RepresentationGestureHint />)
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
  })

  it('DOUBLE INSTANCE desktop/mobile → une seule affichée (la 2ᵉ lit le flag posé par la 1ʳᵉ)', () => {
    // Deux `Zone4Arbre` sont montées SIMULTANÉMENT sur /especes (layout par visibilité CSS,
    // `deferred-work.md` l.1820). Sans écriture immédiate, le chip s'afficherait deux fois.
    const { container } = render(
      <>
        <RepresentationGestureHint />
        <RepresentationGestureHint />
      </>
    )
    expect(container.querySelectorAll('[data-testid="repr-gesture-hint"]')).toHaveLength(1)
  })

  it('auto-dismiss : disparaît après le délai, sans aucun bouton pour le fermer', () => {
    vi.useFakeTimers()
    const { queryByTestId } = render(<RepresentationGestureHint />)
    expect(queryByTestId('repr-gesture-hint')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(GESTE_AMORCE_DISMISS_MS + 1)
    })
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
  })

  // `backlog-especes-vue-derivee-du-filtre-1`, « vue drillée » se lit désormais `racineVue !== null`
  // (racine de la PAGE) ; le contrat du chip, lui, est inchangé.
  it('`suppressed` (vue rootée, `racineVue !== null`) → rien, et le flag n’est PAS consommé pour rien', () => {
    const { queryByTestId } = render(<RepresentationGestureHint suppressed />)
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
    expect(window.localStorage.getItem(GESTE_AMORCE_STORAGE_KEY)).toBeNull()
  })

  it('réserve la bande droite du cadre au cluster de zoom (non-recouvrement PAR CONSTRUCTION)', () => {
    // Les deux chromes vivent au BAS du même cadre : ce chip à gauche, le cluster « ×1,4 · recadrer »
    // à droite. Sans réserve, la phrase de deux gestes passe SOUS le cluster dès que le cadre se
    // resserre — un échec purement visuel, qu'aucune capture d'une seule largeur n'attrape.
    const { getByTestId } = render(<RepresentationGestureHint />)
    expect(getByTestId('repr-gesture-hint').style.maxWidth).toBe('calc(100% - 140px)')
  })

  it('AUCUN focusable dedans (le chip vit sous aria-hidden — pas de bouton « fermer », WCAG 4.1.2)', () => {
    const { container } = render(<RepresentationGestureHint />)
    expect(
      container.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')
    ).toHaveLength(0)
  })

  it('`localStorage` indisponible (mode privé strict) → pas de chip, AUCUN crash', () => {
    const spy = vi.spyOn(window.localStorage.__proto__, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const { queryByTestId } = render(<RepresentationGestureHint />)
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
    // ⚠️ Restauration EXPLICITE : `vi.restoreAllMocks()` ne vit que dans le `beforeEach`, donc un
    // spy posé sur `Storage.prototype` par le DERNIER test du fichier survivrait à celui qu'on
    // ajouterait après lui (code-review 26-7).
    spy.mockRestore()
  })

  /**
   * ⚠️ **Les trois régressions trouvées par la code-review 26-7.** Chacune était MUETTE : rien ne
   * cassait, le chip se comportait simplement mal — exactement la classe de défaut que cette story
   * corrige ailleurs.
   */
  // ⛔ RETOURNÉ par `backlog-especes-vue-derivee-du-filtre-1` (M7) : le retour ne se fait plus par un
  // fil secondaire, mais par le fil PRINCIPAL ou le vidage du filtre (M4). Même séquence de props.
  it('double clic puis RETOUR à la vue globale (fil principal, corbeille) → le chip ne revient JAMAIS', () => {
    vi.useFakeTimers()
    const { queryByTestId, rerender } = render(<RepresentationGestureHint />)
    expect(queryByTestId('repr-gesture-hint')).not.toBeNull()
    // Drill avant l'auto-dismiss : le cleanup de l'effet annule le timer en vol.
    act(() => {
      vi.advanceTimersByTime(2000)
    })
    rerender(<RepresentationGestureHint suppressed />)
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
    // Retour au niveau racine : sans la garde `dejaMontre`, `visible` valait encore `true` ⇒ le chip
    // se réaffichait, et AUCUN timer ne pouvait plus le fermer (il n'a pas de bouton).
    rerender(<RepresentationGestureHint suppressed={false} />)
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(GESTE_AMORCE_DISMISS_MS * 2)
    })
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
  })

  it('effet rejoué (StrictMode dev) → l’auto-dismiss reste armé', () => {
    vi.useFakeTimers()
    const { queryByTestId, rerender } = render(<RepresentationGestureHint />)
    // Un re-render du parent rejoue l'effet (cleanup + re-run) : le timer doit être RÉARMÉ, sinon
    // le chip ne se fermait plus jamais en dev, où React double-invoque les effets.
    rerender(<RepresentationGestureHint />)
    expect(queryByTestId('repr-gesture-hint')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(GESTE_AMORCE_DISMISS_MS + 1)
    })
    expect(queryByTestId('repr-gesture-hint')).toBeNull()
  })

  it('`setItem` qui throw (quota plein / Safari privé) → le chip s’affiche QUAND MÊME', () => {
    // `getItem` réussit, `setItem` lève : écrire le flag AVANT de décider l'affichage faisait avaler
    // le chip par le `catch`, et il n'apparaissait jamais sur ces navigateurs.
    const spy = vi.spyOn(window.localStorage.__proto__, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    const { queryByTestId } = render(<RepresentationGestureHint />)
    expect(queryByTestId('repr-gesture-hint')).not.toBeNull()
    spy.mockRestore()
  })
})
