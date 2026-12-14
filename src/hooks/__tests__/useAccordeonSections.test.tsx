// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` : le hook d'hôte de l'accordéon (AC5, AC6, AC10,
 * AC12, AC13, AC16).
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAccordeonSections, type EntreeAccordeonPage } from '@/hooks/useAccordeonSections'
import { fragmentSectionOuverte, useAccordeonStore } from '@/store/accordeonStore'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import type { BlocSection } from '@/lib/layoutMonde'

const section = (id: string, titre: string): BlocSection => ({ type: 'section', id, titre, blocs: [] })
const entree = (id: string, titre: string, affichees: readonly string[]): EntreeSommaire => ({ section: section(id, titre), affichees, pilules: [] })

const ENTREES: readonly EntreeSommaire[] = [
  entree('sec-aaaaaa', 'Espèces', ['GroupBubble']),
  entree('sec-bbbbbb', 'Saisons', []),
  entree('sec-cccccc', 'Carte', ['cartePointages']),
]
const SECTION_DE = new Map([['GroupBubble', 'sec-aaaaaa'], ['PhenoLine', 'sec-bbbbbb'], ['cartePointages', 'sec-cccccc']])

const LATERAL = { disposition: 'lateral' as const, sections_ouvertes: 'visiteur' as const }
const base = (surcharge: Partial<EntreeAccordeonPage> = {}): EntreeAccordeonPage => ({
  presentation: LATERAL,
  entrees: ENTREES,
  sectionDe: SECTION_DE,
  pret: true,
  cle: 'com/80021',
  ...surcharge,
})

const raf = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(undefined))) })

beforeEach(() => {
  useAccordeonStore.setState({ actif: false, ouverte: null, montees: new Set(), uneALaFois: true, toutMonter: false, exports: 0 })
  window.history.replaceState(null, '', '/territoire/com/80021?stats=PhenoLine,GroupBubble')
})
afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('useAccordeonSections', () => {
  it('classique : inerte (rien d’ouvert, tout monté et visible, aucun fragment)', () => {
    const spy = vi.spyOn(window.history, 'replaceState')
    const { result } = renderHook(() => useAccordeonSections(base({ presentation: { disposition: 'classique', sections_ouvertes: 'visiteur' } })))
    expect(result.current.actif).toBe(false)
    expect(result.current.interrupteur).toBe(false)
    expect(result.current.doitMonter('sec-bbbbbb')).toBe(true)
    expect(result.current.estVisible('sec-bbbbbb')).toBe(true)
    expect(result.current.ligneImpression).toBeNull()
    expect(spy).not.toHaveBeenCalled()
    expect(useAccordeonStore.getState().ouverte).toBeNull()
  })

  it('lateral : l’arrivée ouvre la section de la première stat de ?stats=, sans rien écrire', () => {
    const spy = vi.spyOn(window.history, 'replaceState')
    const { result } = renderHook(() => useAccordeonSections(base()))
    expect(result.current.actif).toBe(true)
    expect(result.current.ouverte).toBe('sec-bbbbbb')
    expect(result.current.doitMonter('sec-bbbbbb')).toBe(true)
    expect(result.current.doitMonter('sec-aaaaaa')).toBe(false)
    expect(result.current.estVisible('sec-cccccc')).toBe(false)
    expect(spy).not.toHaveBeenCalled()
    expect(fragmentSectionOuverte()).toBe('#sec-bbbbbb')
  })

  it('le fragment gagne à l’arrivée', () => {
    window.history.replaceState(null, '', '/territoire/com/80021?stats=PhenoLine#sec-cccccc')
    const { result } = renderHook(() => useAccordeonSections(base()))
    expect(result.current.ouverte).toBe('sec-cccccc')
  })

  it('pas prêt : rien n’est décidé', () => {
    const { result } = renderHook(() => useAccordeonSections(base({ pret: false })))
    expect(result.current.ouverte).toBeNull()
  })

  it('un geste ouvre, garde montée la section quittée, écrit le fragment sans entrée d’historique', async () => {
    const { result } = renderHook(() => useAccordeonSections(base()))
    const longueur = window.history.length
    const push = vi.spyOn(window.history, 'pushState')
    act(() => result.current.ouvrirParGeste('sec-cccccc'))
    expect(result.current.ouverte).toBe('sec-cccccc')
    expect(result.current.doitMonter('sec-bbbbbb')).toBe(true)
    expect(result.current.estVisible('sec-bbbbbb')).toBe(false)
    expect(window.location.hash).toBe('#sec-cccccc')
    expect(window.location.search).toBe('?stats=PhenoLine,GroupBubble')
    expect(window.history.length).toBe(longueur)
    expect(push).not.toHaveBeenCalled()
    await raf()
  })

  it('« Toutes » : tout est visible, le fragment est retiré ; retour sur « Une à la fois » : la même section', () => {
    const { result } = renderHook(() => useAccordeonSections(base()))
    act(() => result.current.ouvrirParGeste('sec-cccccc'))
    act(() => result.current.basculerInterrupteur())
    expect(result.current.actif).toBe(false)
    expect(result.current.interrupteur).toBe(true)
    expect(result.current.estVisible('sec-aaaaaa')).toBe(true)
    expect(window.location.hash).toBe('')
    expect(fragmentSectionOuverte()).toBe('')
    act(() => result.current.basculerInterrupteur())
    expect(result.current.ouverte).toBe('sec-cccccc')
  })

  it('règle « une » : actif sans interrupteur ; règle « toutes » : rien', () => {
    expect(renderHook(() => useAccordeonSections(base({ presentation: { disposition: 'lateral', sections_ouvertes: 'une' } }))).result.current).toMatchObject({ actif: true, interrupteur: false })
    expect(renderHook(() => useAccordeonSections(base({ presentation: { disposition: 'lateral', sections_ouvertes: 'toutes' } }))).result.current).toMatchObject({ actif: false, interrupteur: false })
  })

  it('voisines et ligne d’impression', () => {
    const { result } = renderHook(() => useAccordeonSections(base()))
    expect(result.current.voisines('sec-bbbbbb')).toEqual({
      precedente: { id: 'sec-aaaaaa', titre: 'Espèces', n: 1 },
      suivante: { id: 'sec-cccccc', titre: 'Carte', n: 1 },
    })
    expect(result.current.ligneImpression).toBe('Section imprimée : Saisons. Autres sections : Espèces, Carte.')
  })

  it('règle 3 : allumer une stat d’une section fermée ouvre sa section ; éteindre ne l’ouvre pas', () => {
    const { result } = renderHook(() => useAccordeonSections(base()))
    const basculer = vi.fn()
    act(() => result.current.envelopperBascule(basculer, () => false)('cartePointages'))
    expect(basculer).toHaveBeenCalledWith('cartePointages')
    expect(result.current.ouverte).toBe('sec-cccccc')
    act(() => result.current.envelopperBascule(basculer, () => true)('GroupBubble'))
    expect(result.current.ouverte).toBe('sec-cccccc')
  })

  it('règle 6 : une nouvelle page garde la section si elle affiche quelque chose, sinon le dit', () => {
    const { result, rerender } = renderHook((p: EntreeAccordeonPage) => useAccordeonSections(p), { initialProps: base() })
    act(() => result.current.ouvrirParGeste('sec-cccccc'))
    window.history.replaceState(null, '', '/territoire/com/80022')
    rerender(base({ cle: 'com/80022' }))
    expect(result.current.ouverte).toBe('sec-cccccc')
    expect(result.current.ligneChangement).toBeNull()

    act(() => result.current.ouvrirParGeste('sec-bbbbbb'))
    window.history.replaceState(null, '', '/territoire/com/80023')
    rerender(base({ cle: 'com/80023' }))
    expect(result.current.ouverte).toBe('sec-aaaaaa')
    expect(result.current.ligneChangement).toBe('La section « Saisons » n’a rien à afficher ici : « Espèces » est ouverte.'.replace('’', "'"))
  })

  it('une section ouverte sortie des entrées laisse la place à la première qui affiche quelque chose', () => {
    const { result, rerender } = renderHook((p: EntreeAccordeonPage) => useAccordeonSections(p), { initialProps: base() })
    act(() => result.current.ouvrirParGeste('sec-cccccc'))
    rerender(base({ entrees: ENTREES.filter((x) => x.section.id !== 'sec-cccccc') }))
    expect(result.current.ouverte).toBe('sec-aaaaaa')
    expect(result.current.estVisible('sec-aaaaaa')).toBe(true)
  })

  it('retour de « Toutes » : les sections rendues en « Toutes » restent montées (MapLibre jamais réinitialisé)', () => {
    const { result } = renderHook(() => useAccordeonSections(base()))
    expect(result.current.doitMonter('sec-cccccc')).toBe(false)
    act(() => result.current.basculerInterrupteur())
    act(() => result.current.basculerInterrupteur())
    expect(result.current.actif).toBe(true)
    expect(result.current.doitMonter('sec-aaaaaa')).toBe(true)
    expect(result.current.doitMonter('sec-cccccc')).toBe(true)
  })

  it('AC15 : pendant un export, toutes les sections sont montées et visibles, et le restent montées après', () => {
    const { result } = renderHook(() => useAccordeonSections(base()))
    expect(result.current.doitMonter('sec-cccccc')).toBe(false)
    act(() => useAccordeonStore.getState().monterTout())
    for (const id of ['sec-aaaaaa', 'sec-bbbbbb', 'sec-cccccc']) {
      expect(result.current.doitMonter(id)).toBe(true)
      expect(result.current.estVisible(id)).toBe(true)
    }
    expect(result.current.ligneImpression).toBeNull()
    act(() => useAccordeonStore.getState().relacher())
    expect(result.current.estVisible('sec-cccccc')).toBe(false)
    expect(result.current.doitMonter('sec-cccccc')).toBe(true)
  })

  it('démonté : l’accordéon n’est plus publié', () => {
    const { unmount } = renderHook(() => useAccordeonSections(base()))
    expect(useAccordeonStore.getState().actif).toBe(true)
    unmount()
    expect(useAccordeonStore.getState().actif).toBe(false)
  })
})
