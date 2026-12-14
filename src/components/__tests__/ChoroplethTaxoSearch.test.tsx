// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — ChoroplethTaxoSearch (story backlog-choropleth-b).
 *
 * Verrouille le contrat a11y combobox WAI-ARIA (AC12), le mode découverte au focus
 * (AC2), l'issue de secours de l'état vide (AC6), le chip retirable (AC8) et la
 * ligne secondaire rang · parent (AC5). L'aiguillage 1D est prouvé au niveau panel.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'
import type { ChoroplethSuggestions } from '@/lib/data/choropleth'

const loadChoroplethSuggestions = vi.fn<() => Promise<ChoroplethSuggestions>>()
vi.mock('@/lib/data/choropleth', () => ({
  loadChoroplethSuggestions: (...args: unknown[]) => loadChoroplethSuggestions(...(args as [])),
}))

const setChoroplethFiltre = vi.fn()
const mockState = {
  choroplethFiltre: null as null | { kind: 'espece' | 'supra'; rang: string; id: number | string; label: string },
  choroplethAllowedRanks: ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'],
  activeTerritoireType: 'com',
  setChoroplethFiltre,
}
vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

import ChoroplethTaxoSearch from '../ChoroplethTaxoSearch'

const DISCOVERY: ChoroplethSuggestions = {
  categories: [
    { rang: 'groupe', label: 'Groupes', items: [
      { id: 'Oiseaux', label: 'Oiseaux' },
      { id: 'Mammifères', label: 'Mammifères' },
    ] },
  ],
}
const SEARCH: ChoroplethSuggestions = {
  categories: [
    { rang: 'famille', label: 'Familles', items: [
      { id: 'Orchidaceae', label: 'Ophrys', parent: 'Asparagales' },
    ] },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mockState.choroplethFiltre = null
  mockState.choroplethAllowedRanks = ['groupe', 'regne', 'phylum', 'classe', 'ordre', 'famille', 'espece']
  loadChoroplethSuggestions.mockResolvedValue(DISCOVERY)
})
afterEach(() => cleanup())

describe('ChoroplethTaxoSearch — a11y combobox (AC12)', () => {
  it('le champ est un combobox avec aria-controls + aria-expanded', () => {
    render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveAttribute('aria-controls')
  })

  it('au focus (champ vide) : mode découverte, listbox ouverte sur les GROUPES (AC2)', async () => {
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy())
    // Découverte = pas de q ni parent.
    const params = loadChoroplethSuggestions.mock.calls[0][0] as { q?: string; parent?: string }
    expect(params.q).toBeUndefined()
    expect(params.parent).toBeUndefined()
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true')
  })

  it('les en-têtes de catégorie sont role=group (aria-label), JAMAIS role=option ; les options vivent dedans', async () => {
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(0))
    const group = screen.getByRole('group', { name: /Suggestions : Groupes/ })
    expect(group).toBeTruthy()
    // Les options sont DANS le group (structure ARIA, pas une bouillie à plat).
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(2)
    options.forEach((opt) => expect(group.contains(opt)).toBe(true))
  })
})

describe('ChoroplethTaxoSearch — comportements (AC5/AC6/AC8)', () => {
  it('recherche ≥ 2 car : ligne secondaire « rang · parent » (AC5)', async () => {
    loadChoroplethSuggestions.mockResolvedValue(SEARCH)
    render(<ChoroplethTaxoSearch />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'oph' } })
    // Le titre porte la portion saisie surlignée (backlog-noms-fr-2) : « Oph » et « rys » sont
    // deux nœuds, on le cherche par le nom accessible de l'option.
    await waitFor(() => expect(screen.getByRole('option', { name: /Ophrys/ })).toBeTruthy())
    expect(screen.getByText(/famille · Asparagales/)).toBeTruthy()
  })

  it('résultat vide : « Aucun taxon » + issue de secours « Parcourir les groupes » (AC6)', async () => {
    loadChoroplethSuggestions.mockResolvedValue({ categories: [] })
    render(<ChoroplethTaxoSearch />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzz' } })
    await waitFor(() => expect(screen.getByText(/Aucun taxon pour/)).toBeTruthy())
    expect(screen.getByRole('button', { name: /Parcourir les groupes/ })).toBeTruthy()
  })

  it('sélection d\'un groupe → setChoroplethFiltre({supra, groupe})', async () => {
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getByText('Oiseaux')).toBeTruthy())
    fireEvent.mouseDown(screen.getByText('Oiseaux'))
    expect(setChoroplethFiltre).toHaveBeenCalledWith({ kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' })
  })

  it('chip du filtre actif : bouton de retrait à aria-label explicite (AC8), au nom français (backlog-noms-fr-2)', () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'classe', id: 'Aves', label: 'Aves' }
    render(<ChoroplethTaxoSearch />)
    expect(screen.getByRole('button', { name: 'Retirer le filtre Oiseaux' })).toBeTruthy()
  })

  it('policy allowed_ranks gate AUSSI la recherche (D2) : une catégorie non autorisée est masquée', async () => {
    mockState.choroplethAllowedRanks = ['groupe'] // famille NON autorisée
    loadChoroplethSuggestions.mockResolvedValue(SEARCH)
    render(<ChoroplethTaxoSearch />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'oph' } })
    await waitFor(() => expect(screen.getByText(/Aucun taxon pour/)).toBeTruthy())
    expect(screen.queryByText('Ophrys')).toBeNull()
  })

  it('découverte vide (allowed_ranks masque le rang affiché) : jamais un cul-de-sac muet, oriente vers la recherche', async () => {
    // La découverte charge les GROUPES, mais la policy n'autorise que l'espèce → tout masqué.
    mockState.choroplethAllowedRanks = ['espece']
    loadChoroplethSuggestions.mockResolvedValue(DISCOVERY) // catégorie 'groupe' → filtrée out
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getByText(/Tapez un nom pour rechercher/)).toBeTruthy())
    // Ni options, ni boîte muette.
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-5 — le dropdown est PORTALISÉ sur `document.body` (D2). Sans ça, il est
// clippé à trois étages une fois la section choroplèthe inline dans la card
// « Couches » (deux `overflow-hidden` + le containing block créé par le
// `backdrop-filter` de `.modern-card`).
//
// ⚠️ Les options ne sont donc PLUS dans `container`. Toute assertion passe par
// `screen` — un `container.querySelector('[role="option"]')` rendrait `null`, et une
// assertion d'ABSENCE écrite ainsi serait verte à tort.
// ─────────────────────────────────────────────────────────────────────────────
describe('ChoroplethTaxoSearch — dropdown portalisé (25-5 / AC4)', () => {
  it('le listbox est monté dans document.body, PAS dans le sous-arbre du composant', async () => {
    const { container } = render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    // ⚠️ Attendre les OPTIONS, pas le listbox : celui-ci est rendu dès `open === true`,
    // donc AVANT que le fetch de suggestions ait résolu. Attendre le listbox puis
    // asserter sur les options passe en isolation (même tick) et échoue sous la charge
    // de la suite complète — un flake à 100 % de reproduction en CI, à 0 % en local.
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(0))

    const listbox = screen.getByRole('listbox')
    // Assertion POSITIVE du portail : le nœud existe et il est hors du container.
    // (Le seul `expect(container.querySelector(…)).toBeNull()` serait vert même si
    //  le portail avait disparu ET le dropdown avec — il ne prouverait rien.)
    expect(container.contains(listbox)).toBe(false)
    expect(document.body.contains(listbox)).toBe(true)
    // …et les options vivent bien dedans, pas ailleurs.
    screen.getAllByRole('option').forEach((o) => expect(listbox.contains(o)).toBe(true))
  })

  it('le contrat combobox TRAVERSE le portail (aria-controls pointe le listbox réel)', async () => {
    render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy())

    // `aria-controls` est une référence d'ID, pas de DOM : le portail ne doit RIEN y
    // changer. Vérifié plutôt que supposé.
    expect(input.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)
  })

  it('cliquer une option applique le filtre ET garde le dropdown ouvert (affinage)', async () => {
    // ⚠️ LE test mordant du portail. Le dropdown n'est plus dans `containerRef` : sans
    // la seconde ref (`dropdownRef`) dans le listener de clic-extérieur, le `mousedown`
    // sur l'option serait vu comme EXTÉRIEUR. React exécute son handler délégué en
    // premier, donc `setChoroplethFiltre` partirait quand même — mais `setOpen(false)`
    // le suivrait et refermerait la liste. L'affinage (taxon supra ⇒ le dropdown reste
    // ouvert sur ses enfants) mourrait SANS erreur, sans type qui bronche, et sans
    // qu'aucune assertion sur `setChoroplethFiltre` ne le voie.
    render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    await waitFor(() => expect(screen.getByText('Oiseaux')).toBeTruthy())

    fireEvent.mouseDown(screen.getByText('Oiseaux'))

    expect(setChoroplethFiltre).toHaveBeenCalledWith(
      { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' },
    )
    // …et la liste est TOUJOURS là (c'est la moitié que le bug emporterait).
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('listbox')).not.toBeNull()
  })

  it('un mousedown réellement extérieur, lui, referme bien le dropdown', async () => {
    // Le témoin inverse du test précédent : élargir l'exclusion jusqu'à ne plus jamais
    // fermer serait tout aussi faux, et le test ci-dessus resterait vert.
    render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy())

    fireEvent.mouseDown(document.body)

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Revue de code 25-5 — le POSITIONNEMENT du dropdown portalisé.
//
// ⚠️ Toute cette logique était livrée sans couverture : en jsdom,
// `getBoundingClientRect()` renvoie des zéros et `innerHeight` vaut 768, donc
// `openUpward` était TOUJOURS faux et aucun test ne pouvait voir la branche de repli.
// Ces tests stubbent le rect ET `innerHeight` — c'est le seul moyen d'exercer un
// calcul de layout dans un environnement qui n'en a pas.
// ─────────────────────────────────────────────────────────────────────────────
describe('ChoroplethTaxoSearch — positionnement du portail (revue 25-5)', () => {
  const stubRect = (r: { top: number; bottom: number; left?: number; width?: number }) =>
    vi.spyOn(HTMLInputElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: r.top, bottom: r.bottom, left: r.left ?? 20, width: r.width ?? 260,
      right: (r.left ?? 20) + (r.width ?? 260), height: r.bottom - r.top, x: r.left ?? 20, y: r.top,
      toJSON: () => ({}),
    } as DOMRect)

  const setVh = (h: number) =>
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true, writable: true })

  const box = () => screen.getByTestId('choropleth-taxo-dropdown')
  const originalVh = window.innerHeight

  afterEach(() => {
    vi.restoreAllMocks()
    setVh(originalVh)
  })

  it('repli vers le haut : `top` en PIXELS + translateY(-100%), jamais `bottom` ni calc(100vh − …)', async () => {
    // ⚠️ Réécrit par la story backlog-smartphone-6 (D3). Il exigeait `bottom` en pixels
    // mesuré sur `innerHeight` : avec un clavier virtuel ouvert, le bas du viewport de mise
    // en page est SOUS le clavier, et `bottom` plaçait la liste contre un bord invisible.
    // Une seule référence pour les deux sens : le haut du viewport de mise en page. Le refus
    // de `calc(100vh − …)` (viewport LARGE, barre d'URL rétractée) reste mordant.
    setVh(700)
    stubRect({ top: 600, bottom: 630 })
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(box()).toBeTruthy())

    // spaceBelow = 700 − 630 − 4 = 66 < 320, spaceAbove = 596 > 66 ⇒ repli vers le haut.
    expect(box().style.top).toBe(`${600 - 4}px`)
    expect(box().style.transform).toBe('translateY(-100%)')
    expect(box().style.bottom).toBe('')
    expect(box().getAttribute('style')).not.toContain('calc(')
  })

  it('place disponible en bas : ouverture vers le bas, sans `bottom`', async () => {
    // Le témoin inverse : sans lui, un repli devenu inconditionnel resterait vert ci-dessus.
    setVh(900)
    stubRect({ top: 100, bottom: 130 })
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(box()).toBeTruthy())

    expect(box().style.top).toBe('134px')
    expect(box().style.bottom).toBe('')
    // Vers le bas, aucun transform résiduel (R-2 : la position d'avant au pixel près).
    expect(box().style.transform).toBe('')
  })

  it('ni le haut ni le bas ne suffisent : la hauteur est BORNÉE à la place réelle', async () => {
    // ⚠️ Le cas que l'ancienne condition (`spaceBelow < e && rect.top > e`) laissait
    // passer entre les deux : les deux côtés trop courts ⇒ ouverture vers le bas avec
    // `maxHeight` figé à 320, donc les dernières options SOUS le pli — inatteignables,
    // un `position: fixed` ne se rattrapant par aucun scroll.
    setVh(500)
    stubRect({ top: 200, bottom: 230 })
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(box()).toBeTruthy())

    // spaceBelow = 500 − 230 − 4 = 266 ⇒ maxHeight = 266 − 4 = 262, et surtout PAS 320.
    expect(box().style.maxHeight).toBe('262px')
  })

  it('le dropdown SUIT le champ quand le chip de filtre le pousse vers le bas', async () => {
    // ⚠️ Le geste central de la story : sélectionner un taxon supra garde le dropdown
    // ouvert (affinage) ET insère le chip du filtre AU-DESSUS du champ, qui descend.
    // Aucun `scroll` ni `resize` ne part ⇒ sans recalcul sur changement de layout, la
    // liste restait 32 px trop haut et recouvrait le champ et le chip qu'elle créait.
    // Mode CONTRÔLÉ (call-site `/admin/carte`) : c'est lui qui rend `value` réactif.
    setVh(900)
    const rect = stubRect({ top: 100, bottom: 130 })
    function Controlled() {
      const [f, setF] = React.useState<Parameters<typeof setChoroplethFiltre>[0] | null>(null)
      return <ChoroplethTaxoSearch value={f} onChange={setF} />
    }
    render(<Controlled />)
    // ⚠️ `.focus()` NATIF, pas `fireEvent.focus` : ce dernier dispatche l'événement sans
    // donner le focus DOM. `selectItem` finit par `inputRef.current?.focus()` — sur un
    // champ qui n'a pas VRAIMENT le focus, jsdom re-déclenche alors `onFocus`, donc
    // `openDropdown()`, donc `computePos()`, et le recalcul semblerait acquis alors
    // qu'aucun code de suivi ne l'aurait produit. En navigateur le champ a déjà le focus
    // (le `mousedown` de l'option fait `preventDefault`) et l'appel est un no-op.
    // Ce test était vert SANS le `useLayoutEffect` avant cette correction.
    screen.getByRole('combobox').focus()
    await waitFor(() => expect(screen.getByText('Oiseaux')).toBeTruthy())
    expect(box().style.top).toBe('134px')
    expect(document.activeElement).toBe(screen.getByRole('combobox'))

    // Le chip apparaît : le champ glisse de 32 px.
    rect.mockReturnValue({
      top: 132, bottom: 162, left: 20, width: 260, right: 280, height: 30, x: 20, y: 132,
      toJSON: () => ({}),
    } as DOMRect)
    fireEvent.mouseDown(screen.getByText('Oiseaux'))

    await waitFor(() => expect(box().style.top).toBe('166px'))
  })
})

describe('ChoroplethTaxoSearch — navigation clavier (AC12)', () => {
  it('Tab referme le dropdown (il n\'est plus clippé : il flotterait sur toute la page)', async () => {
    // Le portail a changé l'enjeu : un dropdown resté ouvert après le départ du focus
    // était tolérable clippé dans la sidebar, il ne l'est plus en `fixed` z-99999
    // par-dessus la carte, avec un `aria-expanded` qui ment.
    render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy())

    fireEvent.keyDown(input, { key: 'Tab' })

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(input).toHaveAttribute('aria-expanded', 'false')
  })

  it('ArrowUp sur une liste fermée : ouvre le dropdown sans poser d\'aria-activedescendant fantôme', async () => {
    render(<ChoroplethTaxoSearch />)
    const input = screen.getByRole('combobox')
    // Pas de focus → dropdown fermé. ArrowUp doit l'ouvrir, pas indexer dans le vide.
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(input).not.toHaveAttribute('aria-activedescendant')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Revue de code 25-5 — a11y du contenu PORTALISÉ.
//
// ⚠️ Les audits `expectNoA11yViolations(container)` de `ChoroplethSection` et de
// `Sidebar` ne verront JAMAIS ce dropdown : il vit sur `document.body`, hors du
// `container` de RTL. L'audit doit donc porter sur `document.body`, dropdown OUVERT —
// sinon la structure la plus complexe du composant est la seule à n'être jamais auditée.
// ─────────────────────────────────────────────────────────────────────────────
describe('ChoroplethTaxoSearch — a11y du dropdown portalisé (revue 25-5)', () => {
  it('le listbox ouvert ne contient QUE des options et des groupes', async () => {
    // ⚠️ Les messages d'état vide vivaient DANS le `role="listbox"` : un `<button>`
    // (« Parcourir les groupes ») y est un `nested-interactive`, et tout enfant qui
    // n'est ni `option` ni `group` y viole `aria-required-children`. Ils sont désormais
    // rendus dans le dropdown mais HORS de la liste d'options.
    loadChoroplethSuggestions.mockResolvedValue({ categories: [] })
    render(<ChoroplethTaxoSearch />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzz' } })
    await waitFor(() => expect(screen.getByRole('button', { name: /Parcourir les groupes/ })).toBeTruthy())

    const listbox = screen.getByRole('listbox')
    expect(listbox.contains(screen.getByRole('button', { name: /Parcourir les groupes/ }))).toBe(false)
    // …et le message reste bien affiché (témoin : le sortir du DOM passerait aussi).
    expect(screen.getByText(/Aucun taxon pour/)).toBeTruthy()
  })

  it('dropdown OUVERT : aucune violation axe sur le document entier', async () => {
    render(<ChoroplethTaxoSearch />)
    fireEvent.focus(screen.getByRole('combobox'))
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(0))

    await expectNoA11yViolations(document.body)
  })
})
