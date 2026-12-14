// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC7 — VERROU DE L'ADR-02 (story backlog-choroplethe-analyses-generiques).
 *
 * Décision PO, contre la proposition initiale de deux transitions
 * distinctes (« vider l'analyse » ≠ « éteindre la couche ») : *« pas forcément intuitif
 * pour l'utilisateur moyen »*. Trois affordances — re-cliquer l'analyse active, la croix,
 * « Désactiver la carte choroplèthe » — **un seul chemin d'état**.
 *
 * ⚠️ Fichier SÉPARÉ de `ChoroplethControls.test.tsx` parce qu'il utilise le VRAI store :
 * `vi.mock` est hissé au niveau du module, on ne peut pas le désactiver pour un seul
 * `describe`. Or l'AC exige une égalité d'ÉTAT, pas une égalité de handler — un test qui
 * comparerait deux `vi.fn()` serait vert le jour où quelqu'un introduit un second
 * réducteur qui aboutit ailleurs.
 *
 * ⚠️ C'est aussi la raison pour laquelle on compare TOUT le sous-état choroplèthe et pas
 * seulement `choroplethEnabled` : un second chemin qui remettrait en plus le filtre,
 * l'opacité ou la métrique à zéro passerait sous un test mono-champ.
 */
import React from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import ChoroplethControls, { type ChoroplethConfig } from '../ChoroplethControls'
import { useAppStore } from '../../store/useAppStore'

// Le champ de filtre est mocké : il fetch au focus et n'a rien à voir avec l'ADR-02.
vi.mock('../ChoroplethTaxoSearch', () => ({
  default: () => <div data-testid="taxo-search-mock" />,
}))

const RAMP = ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c']
const configs: ChoroplethConfig[] = [
  { metric: 'obs', color_start: RAMP[0], color_end: RAMP[4], ramp: RAMP },
  { metric: 'species', color_start: RAMP[0], color_end: RAMP[4], ramp: RAMP },
]

/** Sous-état choroplèthe complet — la comparaison porte sur TOUT, pas sur un champ. */
const etatChoropleth = () => {
  const s = useAppStore.getState()
  return {
    choroplethEnabled: s.choroplethEnabled,
    choroplethMetric: s.choroplethMetric,
    choroplethFiltre: s.choroplethFiltre,
    choroplethOpacity: s.choroplethOpacity,
    choroplethData: s.choroplethData,
    choroplethError: s.choroplethError,
    choroplethLoading: s.choroplethLoading,
  }
}

const etatDepart = () => {
  useAppStore.setState({
    choroplethEnabled: true,
    choroplethMetric: 'obs',
    choroplethFiltre: { kind: 'supra', rang: 'classe', id: 'Aves', label: 'Aves' },
    choroplethOpacity: 0.7,
    choroplethError: null,
  })
}

beforeEach(() => {
  etatDepart()
})

afterEach(() => {
  cleanup()
})

describe('ADR-02 — croix et re-clic aboutissent au MÊME état (AC7)', () => {
  it('la croix et le re-clic sur l\'analyse active produisent un état identique', () => {
    // Chemin 1 — la croix.
    render(<ChoroplethControls configs={configs} defaultConfigs={configs} />)
    fireEvent.click(screen.getByRole('button', { name: /Désactiver l'analyse/ }))
    const apresCroix = etatChoropleth()
    cleanup()

    // Chemin 2 — re-cliquer l'analyse active, depuis le MÊME état de départ.
    etatDepart()
    render(<ChoroplethControls configs={configs} defaultConfigs={configs} />)
    fireEvent.click(screen.getByRole('button', { name: "Nombre d'observations" }))
    const apresReclic = etatChoropleth()

    expect(apresCroix).toEqual(apresReclic)
    // Témoin : les deux ont bien ÉTEINT quelque chose (sinon l'égalité serait celle de
    // deux no-op, et le test serait vert sur deux boutons morts).
    expect(apresCroix.choroplethEnabled).toBe(false)
  })

  it('« Désactiver la carte choroplèthe » emprunte le même chemin', () => {
    render(<ChoroplethControls configs={configs} defaultConfigs={configs} />)
    fireEvent.click(screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' }))
    const apresLien = etatChoropleth()
    cleanup()

    etatDepart()
    render(<ChoroplethControls configs={configs} defaultConfigs={configs} />)
    fireEvent.click(screen.getByRole('button', { name: /Désactiver l'analyse/ }))
    expect(apresLien).toEqual(etatChoropleth())
  })

  it('la croix hérite de la sémantique EXISTANTE de `setChoroplethEnabled(false)`', () => {
    // ⚠️ Ce test dit ce que la croix NE DOIT PAS inventer. Le réducteur existant vide le
    // filtre (sinon il réapparaît silencieusement au ré-enable) mais PRÉSERVE l'opacité
    // (réglage d'affichage, AC6 de `backlog-choropleth-c`) et la métrique. Un second
    // chemin d'état « vider l'analyse », même bien intentionné, dériverait de l'un de ces
    // trois points — et c'est exactement ce que l'ADR-02 interdit.
    render(<ChoroplethControls configs={configs} defaultConfigs={configs} />)
    fireEvent.click(screen.getByRole('button', { name: /Désactiver l'analyse/ }))
    const s = etatChoropleth()
    expect(s.choroplethFiltre).toBeNull()
    expect(s.choroplethOpacity).toBe(0.7)
    expect(s.choroplethMetric).toBe('obs')
  })
})
