// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le SAUT SANS OBSERVATEUR — story 28-3.4, T1 / D6 / D7 (AC9).
 *
 * ⚠️ **Ce que ce fichier protège n'est pas le saut, c'est son ABSENCE DE COÛT.** Le chipset
 * groupé a besoin du geste, jamais de l'observation. Un `useCurrentSection()` appelé pour n'en
 * tirer que `sauterVers` monterait un SECOND `IntersectionObserver` sur une page de 26 000 px :
 * rien ne casse, rien ne rougit, et deux sections courantes différentes s'affichent par
 * intermittence pendant un défilement rapide — le mode d'échec silencieux de la Phase 3.
 *
 * ⛔ Les 14 tests de `useCurrentSection.test.ts` ne sont PAS repris ici, et ils n'ont pas été
 * touchés : leur vert **est** la preuve que l'extraction n'a rien changé au comportement (D6).
 * Ce fichier ne couvre que ce qui n'existait pas — l'appel hors hook, et le prédicat de D7.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import {
  useCurrentSection,
  sauterVersSection,
  sectionAAncreMesurable,
  CLASSE_SURBRILLANCE,
} from '../useCurrentSection'

let io: ReturnType<typeof mockIntersectionObserver> | null = null

function poserAncres(specs: Array<{ section: string; hauteur?: number }>): HTMLElement[] {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  return specs.map(({ section, hauteur }) => {
    const el = document.createElement('div')
    el.setAttribute('data-section', section)
    if (hauteur !== undefined) {
      el.getBoundingClientRect = () =>
        ({ height: hauteur, width: 0, top: 0, left: 0, right: 0, bottom: hauteur, x: 0, y: 0,
          toJSON: () => ({}) }) as DOMRect
    }
    el.scrollIntoView = vi.fn()
    hote.appendChild(el)
    return el
  })
}

beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
})
afterEach(() => {
  io?.restaurer()
  io = null
  vi.useRealTimers()
})

describe('D6 — le saut s’appelle SANS monter quoi que ce soit', () => {
  it('surligne et défile alors qu’AUCUN hook n’est monté, et n’ouvre AUCUN observateur', () => {
    const [a, b] = poserAncres([
      { section: 'conservation', hauteur: 100 },
      { section: 'conservation', hauteur: 100 },
    ])

    sauterVersSection('conservation')

    expect(a.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(b.scrollIntoView, 'seule la PREMIÈRE ancre en ordre DOM est la cible').not.toHaveBeenCalled()
    expect(a.classList.contains(CLASSE_SURBRILLANCE)).toBe(true)
    expect(b.classList.contains(CLASSE_SURBRILLANCE), 'toutes les ancres de la section').toBe(true)
    expect(
      io!.instances,
      "c'est TOUTE la raison d'être de l'extraction : un chipset qui saute ne doit pas " +
        'faire naître un second observateur sur une page de 26 000 px.',
    ).toHaveLength(0)
  })

  it('un saut vers une section SANS ancre ne fait rien et ne lève pas', () => {
    poserAncres([{ section: 'liste', hauteur: 100 }])
    expect(() => sauterVersSection('cartographie')).not.toThrow()
    expect(document.querySelectorAll(`.${CLASSE_SURBRILLANCE}`)).toHaveLength(0)
  })

  it('AC9 — un saut EXTERNE met à jour le hook monté, sans second observateur', () => {
    poserAncres([
      { section: 'phenologie', hauteur: 100 },
      { section: 'temporel', hauteur: 100 },
    ])
    const { result } = renderHook(() => useCurrentSection())
    expect(io!.instances).toHaveLength(1)

    // Le geste vient d'AILLEURS (le chipset), pas de `result.current.sauterVers`.
    act(() => sauterVersSection('temporel'))

    expect(
      result.current.courante,
      'sans l’abonnement, le sommaire continuerait d’annoncer la section d’avant le saut : ' +
        'deux contrôles de la même page diraient deux choses différentes.',
    ).toBe('temporel')
    expect(io!.instances, 'toujours UN SEUL observateur (D11)').toHaveLength(1)
  })

  it('le GEL vaut aussi pour un saut externe : la traversée n’écrase pas la cible', () => {
    vi.useFakeTimers()
    const [a] = poserAncres([
      { section: 'phenologie', hauteur: 100 },
      { section: 'liste', hauteur: 100 },
    ])
    const { result } = renderHook(() => useCurrentSection())

    act(() => sauterVersSection('liste'))
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(result.current.courante, 'le défilement traverse `phenologie` : gel actif').toBe('liste')

    act(() => vi.advanceTimersByTime(601))
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(result.current.courante, 'le gel doit EXPIRER — sinon l’observateur est mort').toBe('phenologie')
  })

  it('le démontage du hook relâche le gel posé par un saut EXTERNE', () => {
    vi.useFakeTimers()
    const [a] = poserAncres([{ section: 'liste', hauteur: 100 }])
    const { unmount } = renderHook(() => useCurrentSection())
    act(() => sauterVersSection('liste'))
    expect(a.classList.contains(CLASSE_SURBRILLANCE)).toBe(true)

    unmount()

    // ⚠️ Sans cette remise à zéro, l'état de MODULE survivrait au démontage : l'observateur
    // suivant (navigation douce, remontage des deux formes d'un hôte) naîtrait gelé, et rien
    // ne le dégèlerait jamais.
    expect(a.classList.contains(CLASSE_SURBRILLANCE), 'plus d’anneau orphelin').toBe(false)
    const { result } = renderHook(() => useCurrentSection())
    // ⚠️ Instance CIBLÉE : `emettre()` sans cible passe par `seul()`, qui lève ici puisque le
    // contrôleur garde aussi l'instance DÉCONNECTÉE du hook démonté. Deux observateurs
    // successifs ne sont pas deux observateurs concurrents — l'assertion de D11 est faite plus
    // haut, sur des hooks vivants.
    const neuf = io!.instances[io!.instances.length - 1]
    act(() => io!.emettre([{ cible: a, visible: true }], neuf))
    expect(result.current.courante, 'l’observateur neuf n’est PAS né gelé').toBe('liste')
  })
})

describe('D7 — le prédicat d’ancre réelle, celui qui décide si le saut est PROPOSÉ', () => {
  it('vrai quand la section a une ancre, faux sinon', () => {
    poserAncres([{ section: 'temporel', hauteur: 100 }])
    expect(sectionAAncreMesurable('temporel')).toBe(true)
    expect(sectionAAncreMesurable('cartographie')).toBe(false)
  })

  it('FAUX PARTOUT sur une page sans aucune ancre — le cas MESURÉ de la comparaison', () => {
    // T0.3, 2026-09-07 : `/territoire/{type}/{code}/comparaison` rend deux chipsets complets
    // et ZÉRO `[data-section]`. Un en-tête de groupe qui y proposerait « aller à la section »
    // serait une affordance inerte, ce qui est pire que pas d'affordance.
    document.body.innerHTML = '<div class="pas-une-ancre"></div>'
    for (const s of ['taxonomie', 'phenologie', 'conservation', 'temporel', 'cartographie', 'liste']) {
      expect(sectionAAncreMesurable(s), `${s} ne doit proposer aucun saut ici`).toBe(false)
    }
  })

  it('ignore une ancre de boîte NULLE quand d’autres sont mesurées (même règle que les comptes, D8)', () => {
    poserAncres([
      { section: 'presentation', hauteur: 0 },
      { section: 'temporel', hauteur: 300 },
    ])
    expect(
      sectionAAncreMesurable('presentation'),
      'une ancre qui ne peint rien n’est pas une destination : y sauter ne bouge pas l’écran.',
    ).toBe(false)
    expect(sectionAAncreMesurable('temporel')).toBe(true)
  })
})
