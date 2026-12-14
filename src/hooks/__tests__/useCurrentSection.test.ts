// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `useCurrentSection` — l'observateur de section courante (story 28-3.2, T2 / AC7, AC8).
 *
 * ⚠️ **Ce hook n'importe RIEN de `src/lib/charts/sections.ts`, et c'est une décision** (D3,
 * piège n°2). Il lit un ATTRIBUT DOM, dont la valeur est déjà une chaîne : typer son état
 * `SectionId` en ferait un septième référent du module, et la garde de câblage de 28-3.0
 * rougirait sur un fichier qui n'est ni une ancre, ni un afficheur de libellé. Le typage fort
 * appartient au composant.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { useCurrentSection, CLASSE_SURBRILLANCE } from '../useCurrentSection'

let io: ReturnType<typeof mockIntersectionObserver> | null = null

/** Pose des ancres dans le document, avec une hauteur MESURÉE optionnelle. */
function poserAncres(specs: Array<{ section: string; hauteur?: number }>): HTMLElement[] {
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  return specs.map(({ section, hauteur }) => {
    const el = document.createElement('div')
    el.setAttribute('data-section', section)
    if (hauteur !== undefined) {
      // jsdom ne fait aucune mise en page : la hauteur se pose par un stub de mesure.
      el.getBoundingClientRect = () => ({ height: hauteur, width: 0, top: 0, left: 0, right: 0,
        bottom: hauteur, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    }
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

describe('AC7 — entrée, sortie, frontière sans bascule', () => {
  it('une ancre qui ENTRE dans la bande devient la section courante', () => {
    const [a, b] = poserAncres([{ section: 'phenologie' }, { section: 'conservation' }])
    const { result } = renderHook(() => useCurrentSection())
    expect(result.current.courante).toBeNull()
    act(() => io!.emettre([{ cible: b, visible: true }]))
    expect(result.current.courante).toBe('conservation')
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(result.current.courante).toBe('phenologie')
  })

  it('une ancre qui SORT sans qu’aucune n’entre ne change RIEN', () => {
    const [a, b] = poserAncres([{ section: 'phenologie' }, { section: 'conservation' }])
    const { result } = renderHook(() => useCurrentSection())
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(result.current.courante).toBe('phenologie')
    act(() => io!.emettre([{ cible: a, visible: false }, { cible: b, visible: false }]))
    expect(
      result.current.courante,
      'sans cette règle, la courante clignoterait à vide entre deux sections — c’est ' +
        'exactement la désorientation que la story existe pour supprimer.',
    ).toBe('phenologie')
  })

  it('la DERNIÈRE ancre entrée gagne quand plusieurs entrent d’un coup', () => {
    const [a, b] = poserAncres([{ section: 'phenologie' }, { section: 'conservation' }])
    const { result } = renderHook(() => useCurrentSection())
    act(() => io!.emettre([{ cible: a, visible: true }, { cible: b, visible: true }]))
    expect(result.current.courante).toBe('conservation')
  })

  it('une entrée PENDANT les 600 ms d’un saut programmatique est IGNORÉE', () => {
    vi.useFakeTimers()
    const [a, b] = poserAncres([{ section: 'phenologie' }, { section: 'conservation' }])
    b.scrollIntoView = vi.fn()
    const { result } = renderHook(() => useCurrentSection())
    act(() => io!.emettre([{ cible: a, visible: true }]))
    act(() => result.current.sauterVers('conservation'))
    expect(result.current.courante, 'le saut pose la courante immédiatement').toBe('conservation')
    // Le défilement animé traverse `phenologie` : sans le gel, le sommaire clignote.
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(result.current.courante).toBe('conservation')
    act(() => vi.advanceTimersByTime(601))
    act(() => io!.emettre([{ cible: a, visible: true }]))
    expect(result.current.courante, 'le gel doit EXPIRER — sinon l’observateur est mort').toBe('phenologie')
  })

  it('la bande de lecture est au TIERS HAUT et le seuil à 0 (anti-clignotement, D11)', () => {
    poserAncres([{ section: 'phenologie' }])
    renderHook(() => useCurrentSection())
    const inst = io!.seul()
    expect(inst.options?.rootMargin).toMatch(/^-\d+% 0px -\d+% 0px$/)
    expect(inst.options?.threshold).toBe(0)
  })

  it('UN SEUL observateur, et il est DÉCONNECTÉ au démontage (D11)', () => {
    poserAncres([{ section: 'phenologie' }, { section: 'conservation' }])
    const { unmount } = renderHook(() => useCurrentSection())
    const inst = io!.seul() // lève si ≥ 2
    expect(inst.observes).toHaveLength(2)
    unmount()
    expect(inst.deconnecte).toBe(true)
  })

  it('sans `IntersectionObserver` dans l’environnement, le hook ne LÈVE PAS', () => {
    io!.restaurer()
    io = null
    poserAncres([{ section: 'phenologie' }])
    expect(() => renderHook(() => useCurrentSection())).not.toThrow()
    io = mockIntersectionObserver() // pour l'afterEach
  })
})

describe('AC8 — une ancre de boîte NULLE ne compte pas (D8, ferme 28-3.0-B)', () => {
  it('exclut l’ancre de hauteur 0 quand d’AUTRES sont mesurées', () => {
    poserAncres([
      { section: 'presentation', hauteur: 140 },
      { section: 'presentation', hauteur: 0 },
      { section: 'presentation', hauteur: 463 },
    ])
    const { result } = renderHook(() => useCurrentSection())
    expect(
      result.current.comptes.presentation,
      'le cas est MESURÉ sur la fiche taxon supra : hauteurs [140, 0, 463] (T0).',
    ).toBe(2)
  })

  it('TÉMOIN — sous jsdom, où TOUTES les boîtes sont nulles, le repli documenté compte tout', () => {
    poserAncres([{ section: 'temporel' }, { section: 'temporel' }, { section: 'liste' }])
    const { result } = renderHook(() => useCurrentSection())
    expect(
      result.current.comptes,
      'un repli inverse rendrait TOUS les tests verts sur un sommaire vide (D8).',
    ).toEqual({ temporel: 2, liste: 1 })
  })

  it('une ancre de hauteur nulle n’est ni observée, ni cible d’un saut', () => {
    // ⚠️ Les deux noms étaient INVERSÉS ici (relevé en revue adverse, 2026-09-06) : `pleine`
    // désignait l'ancre de hauteur 0. Les assertions restaient justes par accident, et la
    // prochaine personne à ajouter un cas aurait inversé la preuve sans que rien ne rougisse.
    // L'ordre DOM est [creuse, peinte] : la cible correcte est la SECONDE.
    const [creuse, peinte] = poserAncres([
      { section: 'conservation', hauteur: 0 },
      { section: 'conservation', hauteur: 300 },
    ])
    creuse.scrollIntoView = vi.fn()
    peinte.scrollIntoView = vi.fn()
    const { result } = renderHook(() => useCurrentSection())
    expect(io!.seul().observes).toEqual([peinte])
    act(() => result.current.sauterVers('conservation'))
    expect(creuse.scrollIntoView).not.toHaveBeenCalled()
    expect(peinte.scrollIntoView).toHaveBeenCalledTimes(1)
  })
})

describe('AC10 — le saut n’écrit RIEN (preuve en négatif de D6 de l’Epic)', () => {
  it('ne touche ni l’URL, ni l’historique', () => {
    const [a] = poserAncres([{ section: 'liste', hauteur: 200 }])
    a.scrollIntoView = vi.fn()
    const push = vi.spyOn(window.history, 'pushState')
    const replace = vi.spyOn(window.history, 'replaceState')
    const urlAvant = window.location.href
    const { result } = renderHook(() => useCurrentSection())
    act(() => result.current.sauterVers('liste'))
    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(window.location.href).toBe(urlAvant)
    push.mockRestore()
    replace.mockRestore()
  })
})

describe('surbrillance — toutes les ancres de la section, 1,2 s (D7)', () => {
  it('marque les TROIS ancres non contiguës, puis les démarque', () => {
    vi.useFakeTimers()
    const els = poserAncres([
      { section: 'conservation', hauteur: 100 },
      { section: 'temporel', hauteur: 100 },
      { section: 'conservation', hauteur: 100 },
      { section: 'cartographie', hauteur: 100 },
      { section: 'conservation', hauteur: 100 },
    ])
    for (const e of els) e.scrollIntoView = vi.fn()
    const { result } = renderHook(() => useCurrentSection())
    act(() => result.current.sauterVers('conservation'))
    const marquees = els.filter((e) => e.classList.contains(CLASSE_SURBRILLANCE))
    expect(marquees).toEqual([els[0], els[2], els[4]])
    act(() => vi.advanceTimersByTime(1200))
    expect(els.some((e) => e.classList.contains(CLASSE_SURBRILLANCE))).toBe(false)
  })

  /**
   * ⚠️ **Ce cas n'était couvert par AUCUN test à la livraison** (revue adverse 2026-09-06), et
   * c'est le geste NOMINAL : on ouvre le sommaire, on choisit, on rouvre, on change d'avis.
   * Les minuteurs n'étaient jamais annulés, donc le saut précédent démarquait celui-ci et
   * dégelait l'observateur au milieu de son défilement.
   */
  it('DEUX SAUTS RAPPROCHÉS — le premier n’écourte ni la surbrillance ni le gel du second', () => {
    vi.useFakeTimers()
    const els = poserAncres([
      { section: 'conservation', hauteur: 100 },
      { section: 'cartographie', hauteur: 100 },
    ])
    for (const e of els) e.scrollIntoView = vi.fn()
    const { result } = renderHook(() => useCurrentSection())

    act(() => result.current.sauterVers('conservation'))
    act(() => vi.advanceTimersByTime(500))
    act(() => result.current.sauterVers('cartographie'))

    // t = 600 depuis le PREMIER saut : son minuteur de gel devait être annulé.
    act(() => vi.advanceTimersByTime(150))
    act(() => io!.emettre([{ cible: els[0], visible: true }]))
    expect(
      result.current.courante,
      'le gel du SECOND saut court encore : une entrée traversée ne doit rien changer.',
    ).toBe('cartographie')

    // t = 1 200 depuis le PREMIER : son `demarquer` devait être annulé lui aussi.
    act(() => vi.advanceTimersByTime(560))
    expect(
      els[1].classList.contains(CLASSE_SURBRILLANCE),
      'la surbrillance du SECOND saut doit tenir ses 1 200 ms pleines, pas le reliquat du premier.',
    ).toBe(true)

    // Et elle finit bien par tomber, à SON heure.
    act(() => vi.advanceTimersByTime(700))
    expect(els.some((e) => e.classList.contains(CLASSE_SURBRILLANCE))).toBe(false)
  })

  it('la surbrillance est RETIRÉE au démontage — pas d’anneau orphelin', () => {
    vi.useFakeTimers()
    const [a] = poserAncres([{ section: 'liste', hauteur: 200 }])
    a.scrollIntoView = vi.fn()
    const { result, unmount } = renderHook(() => useCurrentSection())
    act(() => result.current.sauterVers('liste'))
    expect(a.classList.contains(CLASSE_SURBRILLANCE)).toBe(true)
    unmount()
    expect(a.classList.contains(CLASSE_SURBRILLANCE)).toBe(false)
  })
})

describe('Story backlog-sommaire-13a (AC16) : le saut vise l’en-tête de la section quand il existe', () => {
  /** Un en-tête de groupe, comme le rend `GroupePage` en mode page. */
  function poserEnTete(id: string): HTMLElement {
    const el = document.createElement('div')
    el.setAttribute('data-section-entete', id)
    el.scrollIntoView = vi.fn()
    document.body.prepend(el)
    return el
  }

  it('mode page : l’en-tête reçoit le défilement, l’ancre non ; la surbrillance reste sur les ancres', () => {
    const [a] = poserAncres([{ section: 'sec-saisons', hauteur: 200 }])
    a.scrollIntoView = vi.fn()
    const autre = poserEnTete('sec-autre')
    const entete = poserEnTete('sec-saisons')
    const { result } = renderHook(() => useCurrentSection())
    act(() => result.current.sauterVers('sec-saisons'))
    expect(entete.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(autre.scrollIntoView).not.toHaveBeenCalled()
    expect(a.scrollIntoView).not.toHaveBeenCalled()
    expect(a.classList.contains(CLASSE_SURBRILLANCE)).toBe(true)
    expect(entete.classList.contains(CLASSE_SURBRILLANCE)).toBe(false)
  })

  it('un `id` avec un point se compare par `getAttribute`, jamais par un sélecteur construit', () => {
    const [a] = poserAncres([{ section: 'racine:fiche.kpi', hauteur: 200 }])
    a.scrollIntoView = vi.fn()
    const entete = poserEnTete('racine:fiche.kpi')
    const { result } = renderHook(() => useCurrentSection())
    act(() => result.current.sauterVers('racine:fiche.kpi'))
    expect(entete.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('sans en-tête : la première ancre, comme avant ; l’en-tête n’est pas une ancre comptée', () => {
    const [a] = poserAncres([{ section: 'conservation', hauteur: 200 }])
    a.scrollIntoView = vi.fn()
    poserEnTete('autre')
    const { result } = renderHook(() => useCurrentSection())
    act(() => result.current.sauterVers('conservation'))
    expect(a.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(result.current.comptes).not.toHaveProperty('autre')
  })
})
