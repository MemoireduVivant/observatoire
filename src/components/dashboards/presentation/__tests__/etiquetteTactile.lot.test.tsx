// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, AC6, AC9) : les présentations du lot, au doigt et à la souris.
 *
 * Même méthode que le pilote (`etiquetteTactile.pilote.test.tsx`) : le `pointerdown` est simulé
 * sur la racine, puis le `onClick` Nivo capturé est appelé comme Nivo le fait ; l'ordre réel des
 * événements est prouvé par l'E2E.
 *
 * AC3, « le bouton rejoue le geste » : la présentation reçoit le MÊME `onSelect` en territoire et en
 * fiche, et son conteneur le traduit (inchangé). Prouver que `run` appelle ce `onSelect` avec les
 * arguments exacts du clic souris prouve donc le même événement, avec la même `source`, dans les
 * deux mondes.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))

let barres: any = null
vi.mock('@nivo/bar', () => ({
  Bar: (props: any) => { barres = props; return <div data-testid="bar" /> },
  ResponsiveBar: (props: any) => { barres = props; return <div data-testid="bar" /> },
}))
let ligne: any = null
vi.mock('@nivo/line', () => ({
  ResponsiveLine: (props: any) => { ligne = props; return <div data-testid="line" /> },
  Line: (props: any) => { ligne = props; return <div data-testid="line" /> },
  isPoint: () => true,
}))
let bump: any = null
vi.mock('@nivo/bump', () => ({
  ResponsiveBump: (props: any) => { bump = props; return <div data-testid="bump" /> },
}))
let flux: any = null
vi.mock('@nivo/stream', () => ({
  ResponsiveStream: (props: any) => { flux = props; return <div data-testid="stream" /> },
}))
let corde: any = null
vi.mock('@nivo/chord', () => ({
  ResponsiveChord: (props: any) => { corde = props; return <div data-testid="chord" /> },
}))
let sankey: any = null
vi.mock('@nivo/sankey', () => ({
  ResponsiveSankey: (props: any) => { sankey = props; return <div data-testid="sankey" /> },
}))
let entonnoir: any = null
vi.mock('@nivo/funnel', () => ({
  ResponsiveFunnel: (props: any) => { entonnoir = props; return <div data-testid="funnel" /> },
}))
let secteurs: any = null
vi.mock('@nivo/pie', () => ({
  ResponsivePie: (props: any) => { secteurs = props; return <div data-testid="pie" /> },
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111', '#222', '#333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111', '#222', '#333'][i] ?? '#999'),
}))

import RedListBarPresentation from '../RedListBarPresentation'
import DecouvertesAnnuellesBarPresentation from '../DecouvertesAnnuellesBarPresentation'
import ObservationsAnnuellesBarPresentation from '../ObservationsAnnuellesBarPresentation'
import RichesseAnnuelleBarPresentation from '../RichesseAnnuelleBarPresentation'
import PieGroupesPresentation from '../PieGroupesPresentation'
import EffortRichesseLinePresentation from '../EffortRichesseLinePresentation'
import BumpFamillesPresentation from '../BumpFamillesPresentation'
import GroupsEvolutionStreamPresentation from '../GroupsEvolutionStreamPresentation'
import ChordGroupesStatutsPresentation from '../ChordGroupesStatutsPresentation'
import SankeyPresentation from '../SankeyPresentation'
import FunnelFraicheurPresentation from '../FunnelFraicheurPresentation'
import TopEspecesBarPresentation, { FILTRE_ESPECE_MULTIPLE } from '../TopEspecesBarPresentation'
import { MULTI_FILTERS } from '@/store/reducers/filterReducer'
import { MultipliciteFiltreProvider } from '@/contexts/MultipliciteFiltreContext'
import { dimensionEstMultipleFiche } from '../translators'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { reglerTailleNivo } from '@/test/nivoTaille'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (testId: string, pointerType = 'touch') =>
  fireEvent.pointerDown(screen.getByTestId(testId), { pointerType, clientX: 10, clientY: 10 })

/** Ce que les traces de mise au point montrent de l'argument du `onClick` de `@nivo/bar`. */
const barre = (categorie: string, value = 5) => ({ indexValue: categorie, value, color: '#d3001b' })

describe('étiquette tactile : RedListBar (barre, territoire et fiche taxon)', () => {
  const LR = [
    { id: 'Vulnérable', category: 'Vulnérable', value: 5 },
    { id: 'En danger', category: 'En danger', value: 2 },
  ]
  const rendre = (props: Partial<React.ComponentProps<typeof RedListBarPresentation>> = {}) =>
    render(<RedListBarPresentation data={LR} {...props} />)

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); barres = null; reglerTailleNivo() })

  it('doigt : le clic ouvre l\'étiquette, aucun filtre ; le bandeau lit ce que lit l\'infobulle', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()?.valeur).toBe('Vulnérable')
    expect(ouverte()?.contenu).toMatchObject({ label: 'Vulnérable', value: 5, unit: 'espèces', isFiltered: false })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur Vulnérable')
  })

  it('AC3 : le bouton rejoue exactement le geste du clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('bar', 'mouse')
    act(() => barres.onClick(barre('Vulnérable')))
    cleanup()

    useEtiquetteTactileStore.setState({ ouverte: null })
    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    ouverte()!.action!.run()

    expect(doigt).toHaveBeenCalledTimes(1)
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'Vulnérable' })
  })

  it('Liste rouge est multiple : une autre catégorie posée ⇒ « Ajouter … au filtre »', () => {
    rendre({ onSelect: vi.fn(), activeSelection: { dim: 'redListCategory', value: ['En danger'] } })
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(ouverte()?.action?.label).toBe('Ajouter Vulnérable au filtre')
  })

  it('catégorie déjà filtrée : aucun bouton qui bascule, `onSelect` jamais appelé', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'redListCategory', value: ['Vulnérable'] } })
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(ouverte()?.action).toBeNull()
    expect(ouverte()?.contenu.isFiltered).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC6, souris : filtre direct, aucune étiquette ; clavier (aucun pointerdown) : idem', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('bar', 'mouse')
    act(() => barres.onClick(barre('Vulnérable')))
    act(() => barres.onClick(barre('En danger')))
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(ouverte()).toBeNull()
  })

  it('infobulle Nivo : rien au doigt, son pied « Cliquez pour… » à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('bar', 'mouse')
    const souris = render(barres.tooltip({ indexValue: 'Vulnérable', value: 5, color: '#d3001b' }))
    expect(souris.container.textContent).toContain('Cliquez pour filtrer par statut de liste rouge')
    souris.unmount()
    toucher('bar')
    const doigt = render(<>{barres.tooltip({ indexValue: 'Vulnérable', value: 5, color: '#d3001b' })}</>)
    expect(doigt.container.innerHTML).toBe('')
  })

  it('re-toucher la même barre ferme ; une autre déplace ; le fond du graphique ferme', () => {
    rendre({ onSelect: vi.fn() })
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(ouverte()).toBeNull()

    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    toucher('bar')
    act(() => barres.onClick(barre('En danger', 2)))
    expect(ouverte()?.valeur).toBe('En danger')

    toucher('bar')
    fireEvent.click(screen.getByTestId('bar'))
    expect(ouverte()).toBeNull()
  })

  it('sans `onSelect` : aucun geste, aucune étiquette', () => {
    rendre()
    expect(barres.onClick).toBeUndefined()
  })

  it('halo : autour de la barre étiquetée, au tableau de bord seulement, retiré à la fermeture', () => {
    const couches = () => barres.layers.filter((l: unknown) => typeof l === 'function')
    rendre({ onSelect: vi.fn() })
    expect(couches()).toHaveLength(1) // la couche des valeurs hors barre, seule
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(couches()).toHaveLength(2)
    const halo = couches()[1]
    const bars = [
      { key: 'a', x: 10, y: 20, width: 30, height: 60, data: { indexValue: 'Vulnérable' } },
      { key: 'b', x: 50, y: 50, width: 30, height: 30, data: { indexValue: 'En danger' } },
    ]
    const { container } = render(<svg>{halo({ bars })}</svg>)
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.getAttribute('pointer-events')).toBe('none')
    const rects = g.querySelectorAll('rect')
    expect(rects).toHaveLength(2)
    // L'anneau entoure la barre, il ne la recouvre pas (AN2) : plus large qu'elle, sans remplissage.
    expect(Number(rects[0].getAttribute('width'))).toBeGreaterThan(30)
    expect(rects[0].getAttribute('fill')).toBe('none')

    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(couches()).toHaveLength(1)
  })

  it('halo absent d\'une capture PNG', () => {
    render(
      <ChartRenderProvider value={{ mode: 'export-capture' }}>
        <RedListBarPresentation data={LR} onSelect={vi.fn()} />
      </ChartRenderProvider>,
    )
    toucher('bar')
    act(() => barres.onClick(barre('Vulnérable')))
    expect(barres.layers.filter((l: unknown) => typeof l === 'function')).toHaveLength(1)
  })
})

describe('étiquette tactile : DecouvertesAnnuellesBar (barre par année, territoire et fiche taxon)', () => {
  const POINTS = [
    { année: '2020', 'Nouvelles espèces': 12 },
    { année: '2021', 'Nouvelles espèces': 3 },
  ]
  const rendre = (props: Partial<React.ComponentProps<typeof DecouvertesAnnuellesBarPresentation>> = {}) =>
    render(<DecouvertesAnnuellesBarPresentation points={POINTS} {...props} />)
  const annee = (a: string, value = 12) => ({ indexValue: a, value, color: '#123456' })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); barres = null; reglerTailleNivo() })

  it('doigt : étiquette « Filtrer sur 2020 », aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('bar', 'mouse')
    act(() => barres.onClick(annee('2020')))
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher('bar')
    act(() => barres.onClick(annee('2020')))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: 'Nouvelles espèces', value: 12, context: { key: 'Année', value: '2020' } })
    expect(ouverte()?.contenu).not.toHaveProperty('actions')
    expect(ouverte()?.action?.label).toBe('Filtrer sur 2020')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'annee', value: 2020 })
  })

  it('année est multiple : 2021 posée ⇒ « Ajouter 2020 au filtre » ; 2020 posée ⇒ aucun bouton', () => {
    rendre({ onSelect: vi.fn(), activeSelection: { dim: 'annee', value: [2021] } })
    toucher('bar')
    act(() => barres.onClick(annee('2020')))
    expect(ouverte()?.action?.label).toBe('Ajouter 2020 au filtre')
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })

    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'annee', value: [2020] } })
    toucher('bar')
    act(() => barres.onClick(annee('2020')))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('souris : filtre direct ; infobulle vide au doigt, avec son pied à la souris', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('bar', 'mouse')
    act(() => barres.onClick(annee('2021', 3)))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'annee', value: 2021 })
    expect(ouverte()).toBeNull()
    const s = render(barres.tooltip({ indexValue: '2021', value: 3, color: '#123456' }))
    expect(s.container.textContent).toContain('Cliquez pour filtrer par année')
    s.unmount()
    toucher('bar')
    const d = render(<>{barres.tooltip({ indexValue: '2021', value: 3, color: '#123456' })}</>)
    expect(d.container.innerHTML).toBe('')
  })

  it('re-toucher ferme ; halo autour de la barre étiquetée, retiré à la fermeture', () => {
    rendre({ onSelect: vi.fn() })
    const couches = () => barres.layers.filter((l: unknown) => typeof l === 'function')
    expect(couches()).toHaveLength(0)
    toucher('bar')
    act(() => barres.onClick(annee('2020')))
    expect(couches()).toHaveLength(1)
    const { container } = render(<svg>{couches()[0]({ bars: [{ x: 5, y: 5, width: 20, height: 40, data: { indexValue: '2020' } }] })}</svg>)
    expect(container.querySelector('[data-halo-etiquette]')).not.toBeNull()
    toucher('bar')
    act(() => barres.onClick(annee('2020')))
    expect(ouverte()).toBeNull()
    expect(couches()).toHaveLength(0)
  })
})

describe('étiquette tactile : ObservationsAnnuellesBar et RichesseAnnuelleBar (barre empilée et légende, D4)', () => {
  const DATA = [
    { year: '2020', Oiseaux: 10, Insectes: 4 },
    { year: '2021', Oiseaux: 6, Insectes: 2 },
  ]
  const KEYS = ['Oiseaux', 'Insectes']
  const segment = (groupe: string, year: string, value: number) => ({ id: groupe, value, color: '#222', indexValue: year, data: { year } })
  const legende = () => barres.legends[0].onClick

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); barres = null; reglerTailleNivo() })

  for (const [nom, Composant] of [
    ['ObservationsAnnuellesBar', ObservationsAnnuellesBarPresentation],
    ['RichesseAnnuelleBar', RichesseAnnuelleBarPresentation],
  ] as const) {
    describe(nom, () => {
      const rendre = (props: Record<string, unknown> = {}) =>
        render(<Composant data={DATA} keys={KEYS} legendDim="group2" {...(props as object)} />)

      it('barre au doigt : étiquette de l\'année, aucun filtre ; le bouton rejoue le clic souris', () => {
        const souris = vi.fn()
        rendre({ onSelect: souris })
        toucher('bar', 'mouse')
        act(() => barres.onClick(segment('Insectes', '2021', 2)))
        cleanup()

        const doigt = vi.fn()
        rendre({ onSelect: doigt })
        toucher('bar')
        act(() => barres.onClick(segment('Insectes', '2021', 2)))
        expect(doigt).not.toHaveBeenCalled()
        expect(ouverte()?.contenu).toMatchObject({ label: 'Insectes', value: 2, context: { key: 'Année', value: '2021' } })
        expect(ouverte()?.action?.label).toBe('Filtrer sur 2021')
        ouverte()!.action!.run()
        expect(doigt.mock.calls).toEqual(souris.mock.calls)
        expect(doigt).toHaveBeenCalledWith({ dim: 'annee', value: 2021 })
      })

      it('D4, légende au doigt : étiquette du groupe, aucun filtre ; le bouton rejoue le clic souris', () => {
        const souris = vi.fn()
        rendre({ onSelect: souris })
        toucher('bar', 'mouse')
        act(() => legende()({ id: 'Oiseaux', color: '#111' }))
        expect(souris).toHaveBeenCalledWith({ dim: 'group2', value: 'Oiseaux' })
        expect(ouverte()).toBeNull()
        cleanup()

        const doigt = vi.fn()
        rendre({ onSelect: doigt })
        toucher('bar')
        act(() => legende()({ id: 'Oiseaux', color: '#111' }))
        expect(doigt).not.toHaveBeenCalled()
        expect(ouverte()?.contenu).toMatchObject({ label: 'Oiseaux', color: '#111' })
        expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
        ouverte()!.action!.run()
        expect(doigt.mock.calls).toEqual(souris.mock.calls)
      })

      it('infobulle vide au doigt, avec ses deux pieds à la souris', () => {
        rendre({ onSelect: vi.fn() })
        toucher('bar', 'mouse')
        const s = render(barres.tooltip(segment('Oiseaux', '2020', 10)))
        expect(s.container.textContent).toContain('Cliquez sur la barre pour filtrer par année')
        expect(s.container.textContent).toContain('Cliquez sur la légende pour filtrer par groupe')
        s.unmount()
        toucher('bar')
        const d = render(<>{barres.tooltip(segment('Oiseaux', '2020', 10))}</>)
        expect(d.container.innerHTML).toBe('')
      })

      it('halo autour de la colonne d\'une année étiquetée ; aucun pour une entrée de légende', () => {
        rendre({ onSelect: vi.fn() })
        const couches = () => barres.layers.filter((l: unknown) => typeof l === 'function')
        toucher('bar')
        act(() => barres.onClick(segment('Oiseaux', '2020', 10)))
        expect(couches()).toHaveLength(1)
        toucher('bar')
        act(() => legende()({ id: 'Oiseaux', color: '#111' }))
        expect(ouverte()?.valeur).toBe('Oiseaux')
        expect(couches()).toHaveLength(0)
      })
    })
  }

  it('ObservationsAnnuellesBar, légende : la somme des années ; RichesseAnnuelleBar : la dernière année', () => {
    render(<ObservationsAnnuellesBarPresentation data={DATA} keys={KEYS} legendDim="group2" onSelect={vi.fn()} />)
    toucher('bar')
    act(() => legende()({ id: 'Oiseaux', color: '#111' }))
    expect(ouverte()?.contenu).toMatchObject({ value: 16, unit: 'observations' })
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })

    render(<RichesseAnnuelleBarPresentation data={DATA} keys={KEYS} legendDim="group2" onSelect={vi.fn()} />)
    toucher('bar')
    act(() => legende()({ id: 'Oiseaux', color: '#111' }))
    expect(ouverte()?.contenu).toMatchObject({ value: 6, unit: 'espèce(s)', context: { key: 'Année', value: '2021' } })
  })

  it('RichesseAnnuelleBar, légende déjà filtrée : aucun bouton qui bascule', () => {
    const onSelect = vi.fn()
    render(<RichesseAnnuelleBarPresentation data={DATA} keys={KEYS} legendDim="group2" legendActiveValue={['Oiseaux']} onSelect={onSelect} />)
    toucher('bar')
    act(() => legende()({ id: 'Oiseaux', color: '#111' }))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('RichesseAnnuelleBar, légende `ordre` avec un autre ordre posé : « Ajouter » au territoire, « Filtrer sur » en fiche', () => {
    const props = { data: DATA, keys: KEYS, legendDim: 'ordre' as const, legendActiveValue: ['Passeriformes'], onSelect: vi.fn() }
    render(<RichesseAnnuelleBarPresentation {...props} />)
    toucher('bar')
    act(() => legende()({ id: 'Oiseaux', color: '#111' }))
    expect(ouverte()?.action?.label).toBe('Ajouter Oiseaux au filtre')
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })

    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <RichesseAnnuelleBarPresentation {...props} />
      </MultipliciteFiltreProvider>,
    )
    toucher('bar')
    act(() => legende()({ id: 'Oiseaux', color: '#111' }))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
  })
})

describe('étiquette tactile : PieGroupes (secteur, infobulle ad hoc, AC9)', () => {
  const DATA = [{ id: 'Oiseaux', value: 60 }, { id: 'Insectes', value: 39 }, { id: 'Mousses', value: 1 }]
  const rendre = (props: Partial<React.ComponentProps<typeof PieGroupesPresentation>> = {}) =>
    render(<PieGroupesPresentation data={DATA} colorKey="groupe" levelLabel="groupe" selectDim="group2" {...props} />)
  const secteur = (id: string, value: number) => ({ id, label: id, value, color: '#222' })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); secteurs = null })

  it('doigt : étiquette, aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('pie', 'mouse')
    act(() => secteurs.onClick(secteur('Insectes', 39)))
    expect(ouverte()).toBeNull()
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher('pie')
    act(() => secteurs.onClick(secteur('Insectes', 39)))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: 'Insectes', value: 39, unit: 'observations', color: '#222' })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Insectes')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'group2', value: 'Insectes' })
  })

  it('« Autres » (composite) reste inerte, au doigt comme à la souris', () => {
    const onSelect = vi.fn()
    rendre({ onSelect })
    toucher('pie')
    act(() => secteurs.onClick(secteur('Autres', 1)))
    toucher('pie', 'mouse')
    act(() => secteurs.onClick(secteur('Autres', 1)))
    expect(onSelect).not.toHaveBeenCalled()
    expect(ouverte()).toBeNull()
  })

  it('le monde décide : `groupe` (scalaire au territoire) remplace, `group2` (multiple) s\'ajoute', () => {
    rendre({ onSelect: vi.fn(), selectDim: 'groupe', activeGroupe: 'Oiseaux' })
    toucher('pie')
    act(() => secteurs.onClick(secteur('Insectes', 39)))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Insectes')
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })
    rendre({ onSelect: vi.fn(), selectDim: 'group2', activeGroupe: ['Oiseaux'] })
    toucher('pie')
    act(() => secteurs.onClick(secteur('Insectes', 39)))
    expect(ouverte()?.action?.label).toBe('Ajouter Insectes au filtre')
  })

  it('AC9 : l\'infobulle ad hoc ne s\'affiche pas au doigt, inchangée à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('pie', 'mouse')
    const Infobulle = secteurs.tooltip
    const s = render(<Infobulle datum={secteur('Oiseaux', 60)} />)
    expect(s.container.textContent).toContain('Cliquez pour filtrer par groupe')
    s.unmount()
    toucher('pie')
    const d = render(<Infobulle datum={secteur('Oiseaux', 60)} />)
    expect(d.container.innerHTML).toBe('')
  })

  it('halo : le contour de l\'arc étiqueté, au tableau de bord ; re-toucher ferme et le retire', () => {
    rendre({ onSelect: vi.fn() })
    const couches = () => secteurs.layers.filter((l: unknown) => typeof l === 'function')
    expect(couches()).toHaveLength(0)
    toucher('pie')
    act(() => secteurs.onClick(secteur('Oiseaux', 60)))
    expect(couches()).toHaveLength(1)
    const Halo = couches()[0]
    const { container } = render(
      <svg><Halo dataWithArc={[{ id: 'Oiseaux', arc: {} }]} arcGenerator={() => 'M0,0L1,1Z'} centerX={50} centerY={60} /></svg>,
    )
    const g = container.querySelector('[data-halo-etiquette]')!
    expect(g.querySelector('path')!.getAttribute('transform')).toBe('translate(50,60)')
    toucher('pie')
    act(() => secteurs.onClick(secteur('Oiseaux', 60)))
    expect(ouverte()).toBeNull()
    expect(couches()).toHaveLength(0)
  })
})

describe('étiquette tactile : EffortRichesseLine (points, infobulle ad hoc, AC9)', () => {
  const SERIES = [
    { id: 'Espèces', data: [{ an_obs: 2020, value: 12 }, { an_obs: 2021, value: 8 }] },
    { id: 'Observations', data: [{ an_obs: 2020, value: 1500 }, { an_obs: 2021, value: 900 }] },
  ]
  const rendre = (props: Partial<React.ComponentProps<typeof EffortRichesseLinePresentation>> = {}) =>
    render(<EffortRichesseLinePresentation series={SERIES} {...props} />)
  const point = (x: number) => ({ data: { x } })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); ligne = null })

  it('doigt : étiquette de l\'année (espèces en valeur, observations en contexte) ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('line', 'mouse')
    act(() => ligne.onClick(point(2020)))
    expect(ouverte()).toBeNull()
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher('line')
    act(() => ligne.onClick(point(2020)))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: '2020', value: 12, unit: 'espèces', context: { key: 'Observations' } })
    expect(String(ouverte()?.contenu.context?.value).replace(/\s/g, '')).toBe('1500')
    expect(ouverte()?.action?.label).toBe('Filtrer sur 2020')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'annee', value: 2020 })
  })

  it('année déjà filtrée : aucun bouton qui bascule', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'annee', value: [2020] } })
    toucher('line')
    act(() => ligne.onClick(point(2020)))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('AC9 : l\'infobulle ad hoc ne s\'affiche pas au doigt, inchangée à la souris', () => {
    rendre({ onSelect: vi.fn() })
    const Infobulle = ligne.tooltip
    toucher('line', 'mouse')
    const s = render(<Infobulle point={point(2021)} />)
    expect(s.container.textContent).toContain('Cliquez pour filtrer par année')
    s.unmount()
    toucher('line')
    const d = render(<Infobulle point={point(2021)} />)
    expect(d.container.innerHTML).toBe('')
  })

  it('halo : les deux points de l\'année étiquetée ; re-toucher ferme et le retire', () => {
    rendre({ onSelect: vi.fn() })
    const couches = () => ligne.layers.filter((l: unknown) => typeof l === 'function')
    expect(couches()).toHaveLength(0)
    toucher('line')
    act(() => ligne.onClick(point(2021)))
    expect(couches()).toHaveLength(1)
    const Halo = couches()[0]
    const pts = [
      { id: 'a', x: 1, y: 2, data: { x: 2021 } },
      { id: 'b', x: 1, y: 9, data: { x: 2021 } },
      { id: 'c', x: 5, y: 2, data: { x: 2020 } },
    ]
    const { container } = render(<svg><Halo points={pts} /></svg>)
    expect(container.querySelectorAll('[data-halo-etiquette]')).toHaveLength(2)
    toucher('line')
    act(() => ligne.onClick(point(2021)))
    expect(ouverte()).toBeNull()
    expect(couches()).toHaveLength(0)
  })
})

describe('étiquette tactile : BumpFamilles (ligne, pied d\'infobulle ad hoc, AC9)', () => {
  const SERIES = [
    { id: 'Turdidae', data: [{ x: 2019, y: 1 }, { x: 2020, y: 2 }, { x: 2021, y: null }] },
    { id: 'Corvidae', data: [{ x: 2019, y: 2 }, { x: 2020, y: 1 }, { x: 2021, y: 1 }] },
  ]
  const rendre = (props: Partial<React.ComponentProps<typeof BumpFamillesPresentation>> = {}) =>
    render(<BumpFamillesPresentation series={SERIES} {...props} />)
  const ligneDe = (id: string) => ({ id, color: '#333' })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); bump = null })

  it('doigt : étiquette du dernier rang connu, aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucher('bump', 'mouse')
    act(() => bump.onClick(ligneDe('Turdidae')))
    expect(ouverte()).toBeNull()
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucher('bump')
    act(() => bump.onClick(ligneDe('Turdidae')))
    expect(doigt).not.toHaveBeenCalled()
    // Série `backlog-noms-fr` (story 4) : « Turdidés » affiché, latin en surtitre ; la valeur du
    // geste reste le `lb_nom` latin (D-N2).
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Turdidés', surtitre: { texte: 'Turdidae', italique: false }, value: 2, unit: '(rang)', context: { key: 'Année', value: '2020' },
    })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt).toHaveBeenCalledWith({ dim: 'famille', value: 'Turdidae' })
  })

  it('famille : « Ajouter » au territoire, « Filtrer sur » en fiche (axe taxo, le clic remplace)', () => {
    rendre({ onSelect: vi.fn(), activeFamille: ['Corvidae'] })
    toucher('bump')
    act(() => bump.onClick(ligneDe('Turdidae')))
    expect(ouverte()?.action?.label).toBe('Ajouter Turdidés au filtre')
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <BumpFamillesPresentation series={SERIES} onSelect={vi.fn()} activeFamille="Corvidae" />
      </MultipliciteFiltreProvider>,
    )
    toucher('bump')
    act(() => bump.onClick(ligneDe('Turdidae')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
  })

  it('AC9 : aucune des deux infobulles au doigt ; le pied ad hoc inchangé à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucher('bump', 'mouse')
    const s = render(bump.lineTooltip({ serie: ligneDe('Turdidae') }))
    expect(s.container.textContent).toContain('Cliquez pour filtrer par famille')
    // Série `backlog-noms-fr` (story 4) : le pied ad hoc nomme aussi la famille en français, latin en surtitre.
    expect(s.container.textContent).toContain('Turdidés')
    expect(s.getByTestId('chart-tooltip-surtitre').textContent).toBe('Turdidae')
    s.unmount()
    toucher('bump')
    expect(bump.lineTooltip({ serie: ligneDe('Turdidae') })).toBeNull()
    expect(bump.pointTooltip({ point: { serie: ligneDe('Turdidae'), data: { x: 2020, y: 2 } } })).toBeNull()
  })

  it('halo : la ligne étiquetée, au tableau de bord ; re-toucher ferme et le retire', () => {
    rendre({ onSelect: vi.fn() })
    const couches = () => bump.layers.filter((l: unknown) => typeof l === 'function')
    expect(couches()).toHaveLength(0)
    toucher('bump')
    act(() => bump.onClick(ligneDe('Corvidae')))
    expect(couches()).toHaveLength(1)
    const Halo = couches()[0]
    const { container } = render(
      <svg><Halo series={[{ id: 'Corvidae', linePoints: [[0, 1], [5, 2]] }]} lineGenerator={() => 'M0,1L5,2'} /></svg>,
    )
    expect(container.querySelector('[data-halo-etiquette] path')!.getAttribute('d')).toBe('M0,1L5,2')
    toucher('bump')
    act(() => bump.onClick(ligneDe('Corvidae')))
    expect(couches()).toHaveLength(0)
  })

  it('la mesure de largeur garde son `ref` : la racine de l\'étiquette est le graphique seul', () => {
    const { container } = rendre({ onSelect: vi.fn() })
    const racine = container.querySelector('[data-etiquette-tactile]')!
    expect(racine.contains(screen.getByTestId('bump'))).toBe(true)
    expect(racine.parentElement!.className).toContain('flex-col')
  })
})

describe('étiquette tactile : GroupsEvolutionStream (zone de tracé = année, légende = groupe, D4)', () => {
  const DATA = [
    { Oiseaux: 10, Insectes: 4 },
    { Oiseaux: 6, Insectes: 2 },
    { Oiseaux: 3, Insectes: 7 },
  ]
  const YEARS = [2019, 2020, 2021]
  const rendre = (props: Partial<React.ComponentProps<typeof GroupsEvolutionStreamPresentation>> = {}) =>
    render(<GroupsEvolutionStreamPresentation data={DATA} keys={['Oiseaux', 'Insectes']} years={YEARS} colorKey="group2" {...props} />)
  /** La zone de tracé : 1000 px, marges 60 (gauche) et 180 (légende) ⇒ le milieu tombe sur 2020. */
  const zone = () => {
    const el = screen.getByTestId('stream').parentElement!
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 400, right: 1000, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
    return el
  }
  const toucherAnnee = (pointerType = 'touch') => {
    const el = zone()
    fireEvent.pointerDown(el, { pointerType, clientX: 440, clientY: 10 })
    fireEvent.click(el, { clientX: 440, clientY: 10 })
  }
  const legende = () => flux.legends[0].onClick

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); flux = null })

  it('année au doigt : étiquette, aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelectYear: souris, onSelectGroupe: vi.fn() })
    toucherAnnee('mouse')
    expect(souris).toHaveBeenCalledWith({ dim: 'annee', value: 2020 })
    expect(ouverte()).toBeNull()
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelectYear: doigt, onSelectGroupe: vi.fn() })
    toucherAnnee()
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: '2020', value: 8, unit: 'observation(s)' })
    expect(ouverte()?.action?.label).toBe('Filtrer sur 2020')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('année déjà en valeur : aucun bouton ; re-toucher la même année ferme', () => {
    const onSelectYear = vi.fn()
    rendre({ onSelectYear, highlightedYears: [2020] })
    toucherAnnee()
    expect(ouverte()?.action).toBeNull()
    toucherAnnee()
    expect(ouverte()).toBeNull()
    expect(onSelectYear).not.toHaveBeenCalled()
  })

  it('D4, légende au doigt : étiquette du groupe ; le bouton rejoue le clic souris ; groupe filtré ⇒ aucun bouton', () => {
    const souris = vi.fn()
    rendre({ onSelectGroupe: souris })
    fireEvent.pointerDown(screen.getByTestId('stream'), { pointerType: 'mouse' })
    act(() => legende()({ id: 'Insectes', color: '#444' }))
    expect(souris).toHaveBeenCalledWith({ dim: 'group2', value: 'Insectes' })
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelectGroupe: doigt })
    fireEvent.pointerDown(screen.getByTestId('stream'), { pointerType: 'touch' })
    act(() => legende()({ id: 'Insectes', color: '#444' }))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: 'Insectes', value: 13, color: '#444' })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Insectes')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })

    rendre({ onSelectGroupe: vi.fn(), activeGroupe: ['Insectes'] })
    fireEvent.pointerDown(screen.getByTestId('stream'), { pointerType: 'touch' })
    act(() => legende()({ id: 'Insectes', color: '#444' }))
    expect(ouverte()?.action).toBeNull()
  })

  it('infobulles : vides au doigt, inchangées à la souris', () => {
    rendre({ onSelectYear: vi.fn(), onSelectGroupe: vi.fn() })
    fireEvent.pointerDown(screen.getByTestId('stream'), { pointerType: 'mouse' })
    const s = render(flux.tooltip({ layer: { id: 'Oiseaux', color: '#111', data: [{ value: 1 }] } }))
    expect(s.container.textContent).toContain('Cliquez sur la légende pour explorer')
    s.unmount()
    fireEvent.pointerDown(screen.getByTestId('stream'), { pointerType: 'touch' })
    expect(flux.tooltip({ layer: { id: 'Oiseaux', color: '#111', data: [{ value: 1 }] } })).toBeNull()
    expect(flux.stackTooltip({ slice: { index: 0, stack: [] } })).toBeNull()
  })

  it('halo : un cadre sur la bande de l\'année étiquetée, rien sans étiquette', () => {
    rendre({ onSelectYear: vi.fn() })
    const Halo = () => flux.layers[4]
    const echelles = { xScale: (i: number) => i * 100, yScale: { range: () => [300, 0] } }
    expect(render(<svg>{Halo()(echelles)}</svg>).container.querySelector('[data-halo-etiquette]')).toBeNull()
    toucherAnnee()
    const { container } = render(<svg>{Halo()(echelles)}</svg>)
    const rect = container.querySelector('[data-halo-etiquette] rect')!
    // Bande de 40 px centrée sur l'année (index 1 ⇒ x = 100), plus l'écart du cadre (4 px).
    expect(Number(rect.getAttribute('x'))).toBe(100 - 20 - 4)
  })
})

describe('étiquette tactile : ChordGroupesStatuts (arc, libellé, légende, ruban à deux dimensions, D8)', () => {
  const KEYS = ['Oiseaux', 'Insectes', 'VU', 'LC']
  const MATRIX = [
    [0, 0, 3, 5],
    [0, 0, 1, 2],
    [3, 1, 0, 0],
    [5, 2, 0, 0],
  ]
  const rendre = (props: Partial<React.ComponentProps<typeof ChordGroupesStatutsPresentation>> = {}) =>
    render(<ChordGroupesStatutsPresentation matrix={MATRIX} keys={KEYS} colorKey="group2" {...props} />)
  const arc = (id: string) => ({ id, color: '#123' })
  const ruban = (g: string, lr: string) => ({ source: { id: g, color: '#123', value: 3 }, target: { id: lr, color: '#c00' } })
  const toucherCorde = (pointerType = 'touch') => fireEvent.pointerDown(screen.getByTestId('chord'), { pointerType })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); corde = null })

  it('arc au doigt : étiquette (valeur = somme de sa ligne), aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucherCorde('mouse')
    act(() => corde.onArcClick(arc('VU')))
    expect(souris).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucherCorde()
    act(() => corde.onArcClick(arc('VU')))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: 'VU', value: 4, unit: 'espèces' })
    expect(ouverte()?.action?.label).toBe('Filtrer sur VU')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('D8, ruban au doigt : un seul bouton « Filtrer sur G et LR » qui rejoue les DEUX gestes, dans l\'ordre', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucherCorde('mouse')
    act(() => corde.onRibbonClick(ruban('Oiseaux', 'VU')))
    expect(souris.mock.calls).toEqual([[{ dim: 'group2', value: 'Oiseaux' }], [{ dim: 'redListCategory', value: 'VU' }]])
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucherCorde()
    act(() => corde.onRibbonClick(ruban('Oiseaux', 'VU')))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux et VU')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('D8, ruban dont une valeur est déjà filtrée : aucun bouton (le clic la retirerait)', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeLR: ['VU'] })
    toucherCorde()
    act(() => corde.onRibbonClick(ruban('Oiseaux', 'VU')))
    expect(ouverte()?.action).toBeNull()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('feuille groupe : l\'arc de groupe reste inerte, le ruban ne porte que le statut', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, groupeDrillLeaf: true })
    toucherCorde()
    act(() => corde.onArcClick(arc('Oiseaux')))
    expect(ouverte()).toBeNull()
    act(() => corde.onRibbonClick(ruban('Oiseaux', 'VU')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur VU')
    ouverte()!.action!.run()
    expect(onSelect.mock.calls).toEqual([[{ dim: 'redListCategory', value: 'VU' }]])
  })

  it('libellé et entrée de légende (couche maison) : même étiquette que l\'arc', () => {
    rendre({ onSelect: vi.fn() })
    const Libelles = corde.layers[3]
    const arcs = KEYS.map((id, i) => ({ id, label: id, value: 1, color: '#123', index: i, startAngle: i, endAngle: i + 0.5, formattedValue: 1 }))
    const { container } = render(<svg><Libelles arcs={arcs} center={[200, 200]} radius={100} /></svg>)
    const texte = Array.from(container.querySelectorAll('text')).find((t) => t.textContent === 'Insectes')!
    toucherCorde()
    fireEvent.click(texte)
    expect(ouverte()?.valeur).toBe('Insectes')
    expect(ouverte()?.contenu.value).toBe(3)
  })

  it('infobulles : vides au doigt, avec leur pied à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucherCorde('mouse')
    const s = render(corde.arcTooltip({ arc: { id: 'VU', color: '#c00', value: 4 } }))
    expect(s.container.textContent).toContain('Cliquez pour filtrer par statut liste rouge')
    s.unmount()
    toucherCorde()
    expect(corde.arcTooltip({ arc: { id: 'VU', color: '#c00', value: 4 } })).toBeNull()
    expect(corde.ribbonTooltip({ ribbon: ruban('Oiseaux', 'VU') })).toBeNull()
  })

  it('halo : l\'arc, puis le ruban étiqueté, centrés ; rien sans étiquette', () => {
    rendre({ onSelect: vi.fn() })
    const Halo = () => corde.layers[2]
    const props = {
      arcs: [{ id: 'VU', startAngle: 0, endAngle: 1 }],
      ribbons: [{ source: { id: 'Oiseaux' }, target: { id: 'VU' } }],
      arcGenerator: () => 'M0,0A1,1Z',
      ribbonGenerator: () => 'M0,0Q1,1Z',
      center: [120, 80],
    }
    expect(render(<svg>{Halo()(props)}</svg>).container.querySelector('[data-halo-etiquette]')).toBeNull()
    toucherCorde()
    act(() => corde.onArcClick(arc('VU')))
    const a = render(<svg>{Halo()(props)}</svg>).container.querySelector('[data-halo-etiquette] path')!
    expect(a.getAttribute('d')).toBe('M0,0A1,1Z')
    expect(a.getAttribute('transform')).toBe('translate(120,80)')
    toucherCorde()
    act(() => corde.onRibbonClick(ruban('Oiseaux', 'VU')))
    const r = render(<svg>{Halo()(props)}</svg>).container.querySelector('[data-halo-etiquette] path')!
    expect(r.getAttribute('d')).toBe('M0,0Q1,1Z')
  })
})

describe('étiquette tactile : Sankey (nœud, lien à deux dimensions, D8)', () => {
  const NODES = [{ id: 'Oiseaux' }, { id: 'VU' }]
  const LINKS = [{ source: 'Oiseaux', target: 'VU', value: 3 }]
  const rendre = (props: Partial<React.ComponentProps<typeof SankeyPresentation>> = {}) =>
    render(<SankeyPresentation nodes={NODES} links={LINKS} {...props} />)
  const noeud = (id: string) => ({ id, color: '#123', value: 3, sourceLinks: [], targetLinks: [] })
  const lien = { source: { id: 'Oiseaux', color: '#123' }, target: { id: 'VU' }, value: 3 }
  const toucherSankey = (pointerType = 'touch') => fireEvent.pointerDown(screen.getByTestId('sankey'), { pointerType })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); sankey = null })

  it('nœud au doigt : étiquette, aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucherSankey('mouse')
    act(() => sankey.onClick(noeud('VU')))
    expect(souris).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucherSankey()
    act(() => sankey.onClick(noeud('VU')))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: 'VU', value: 3, unit: 'espèces' })
    expect(ouverte()?.action?.label).toBe('Filtrer sur VU')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('nœud de groupe : `groupe` remplace au territoire, s\'ajoute en fiche', () => {
    rendre({ onSelect: vi.fn(), activeGroupe: 'Mammifères' })
    toucherSankey()
    act(() => sankey.onClick(noeud('Oiseaux')))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })
    render(
      <MultipliciteFiltreProvider value={dimensionEstMultipleFiche}>
        <SankeyPresentation nodes={NODES} links={LINKS} onSelect={vi.fn()} activeGroupe={['Mammifères']} />
      </MultipliciteFiltreProvider>,
    )
    toucherSankey()
    act(() => sankey.onClick(noeud('Oiseaux')))
    expect(ouverte()?.action?.label).toBe('Ajouter Oiseaux au filtre')
  })

  it('D8, lien : un bouton « Filtrer sur G et LR » qui rejoue les deux gestes ; déjà filtré ⇒ aucun bouton', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucherSankey('mouse')
    act(() => sankey.onClick(lien))
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucherSankey()
    act(() => sankey.onClick(lien))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux et VU')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
    expect(doigt.mock.calls).toEqual([[{ dim: 'groupe', value: 'Oiseaux' }], [{ dim: 'redListCategory', value: 'VU' }]])
    cleanup()
    useEtiquetteTactileStore.setState({ ouverte: null })

    rendre({ onSelect: vi.fn(), activeGroupe: 'Oiseaux' })
    toucherSankey()
    act(() => sankey.onClick(lien))
    expect(ouverte()?.action).toBeNull()
  })

  it('infobulles vides au doigt, avec leur pied à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucherSankey('mouse')
    const s = render(sankey.linkTooltip({ link: lien }))
    expect(s.container.textContent).toContain('Cliquez pour filtrer les deux dimensions')
    s.unmount()
    toucherSankey()
    expect(sankey.linkTooltip({ link: lien })).toBeNull()
    expect(sankey.nodeTooltip({ node: noeud('VU') })).toBeNull()
  })

  it('halo : cadre autour du nœud, contour du lien, au tableau de bord', () => {
    rendre({ onSelect: vi.fn() })
    const couche = () => sankey.layers.find((l: unknown) => typeof l === 'function')
    expect(couche()).toBeUndefined()
    const props = {
      nodes: [{ id: 'VU', x: 10, y: 20, width: 12, height: 40 }],
      links: [{ source: { id: 'Oiseaux', x1: 0 }, target: { id: 'VU', x0: 100 }, pos0: 10, pos1: 30, thickness: 6 }],
    }
    toucherSankey()
    act(() => sankey.onClick(noeud('VU')))
    const Halo = couche()
    expect(render(<svg><Halo {...props} /></svg>).container.querySelector('[data-halo-etiquette] rect')).not.toBeNull()
    toucherSankey()
    act(() => sankey.onClick(lien))
    const HaloLien = couche()
    const d = render(<svg><HaloLien {...props} /></svg>).container.querySelector('[data-halo-etiquette] path')!.getAttribute('d')!
    expect(d.startsWith('M0,7C')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
  })
})

describe('étiquette tactile : FunnelFraicheur (tranche ; « Historique » retire, D6)', () => {
  const DATA = { total_historique: 100, depuis_10_ans: 60, depuis_5_ans: 40, cette_annee: 10 }
  const rendre = (props: Partial<React.ComponentProps<typeof FunnelFraicheurPresentation>> = {}) =>
    render(<FunnelFraicheurPresentation data={DATA as never} {...props} />)
  const tranche = (id: string, value: number) => ({ data: { id, value, label: id }, color: '#2d5016' })
  const toucherEntonnoir = (pointerType = 'touch') => fireEvent.pointerDown(screen.getByTestId('funnel'), { pointerType })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); entonnoir = null })

  it('période au doigt : « Filtrer sur 5 dernières années », aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    rendre({ onSelect: souris })
    toucherEntonnoir('mouse')
    act(() => entonnoir.onClick(tranche('5a-40', 40)))
    expect(souris).toHaveBeenCalledWith({ dim: 'freshnessPeriod', value: '5a' })
    cleanup()

    const doigt = vi.fn()
    rendre({ onSelect: doigt })
    toucherEntonnoir()
    act(() => entonnoir.onClick(tranche('5a-40', 40)))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: '5 dernières années', value: 40, unit: 'espèces' })
    expect(ouverte()?.action?.label).toBe('Filtrer sur 5 dernières années')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('une autre période active : « Filtrer sur » (scalaire, remplace) ; la même : aucun bouton (bascule)', () => {
    rendre({ onSelect: vi.fn(), activeSelection: { dim: 'freshnessPeriod', value: '10a' } })
    toucherEntonnoir()
    act(() => entonnoir.onClick(tranche('5a-40', 40)))
    expect(ouverte()?.action?.label).toBe('Filtrer sur 5 dernières années')
    toucherEntonnoir()
    act(() => entonnoir.onClick(tranche('10a-60', 60)))
    expect(ouverte()?.action).toBeNull()
  })

  it('D6 : « Historique » n\'a jamais de bouton (il retire le filtre) ; la souris le garde direct', () => {
    const onSelect = vi.fn()
    rendre({ onSelect, activeSelection: { dim: 'freshnessPeriod', value: '5a' } })
    toucherEntonnoir()
    act(() => entonnoir.onClick(tranche('hist-100', 100)))
    expect(ouverte()?.action).toBeNull()
    // Lecture seule : le bandeau ne dit pas « Déjà filtré » pour une tranche qui n'est pas un filtre.
    expect(ouverte()?.lecture).toBe(true)
    expect(onSelect).not.toHaveBeenCalled()
    toucherEntonnoir('mouse')
    act(() => entonnoir.onClick(tranche('hist-100', 100)))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'freshnessPeriod', value: 'hist' })
  })

  it('infobulle vide au doigt, avec son pied à la souris', () => {
    rendre({ onSelect: vi.fn() })
    toucherEntonnoir('mouse')
    const s = render(entonnoir.tooltip({ part: tranche('ya-10', 10) }))
    expect(s.container.textContent).toContain('Cliquez pour filtrer sur cette année')
    s.unmount()
    toucherEntonnoir()
    expect(entonnoir.tooltip({ part: tranche('ya-10', 10) })).toBeNull()
  })

  it('halo : le contour de la tranche étiquetée ; les couches par défaut sont gardées', () => {
    rendre({ onSelect: vi.fn() })
    expect(entonnoir.layers.filter((l: unknown) => typeof l === 'string')).toEqual(['separators', 'parts', 'labels', 'annotations'])
    const Halo = () => entonnoir.layers[2]
    const parts = [{ data: { id: '10a-60' }, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 8, y: 5 }] }]
    expect(render(<svg>{Halo()({ parts })}</svg>).container.querySelector('[data-halo-etiquette]')).toBeNull()
    toucherEntonnoir()
    act(() => entonnoir.onClick(tranche('10a-60', 60)))
    const d = render(<svg>{Halo()({ parts })}</svg>).container.querySelector('[data-halo-etiquette] path')!.getAttribute('d')
    expect(d).toBe('M0,0L10,0L8,5Z')
  })
})

describe('étiquette tactile : TopEspecesBar (barre : filtre au territoire, navigation en fiche taxon, D5)', () => {
  const BARS = [
    { cdRef: '4001', nomVern: 'Merle noir', nomValide: 'Turdus merula', groupe: 'Oiseaux', nbObs: 50 },
    { cdRef: '4002', nomVern: 'Moineau domestique', nomValide: 'Passer domesticus', groupe: 'Oiseaux', nbObs: 20 },
  ]
  const barre = (cdRef: string) => ({ color: '#222', data: { cdRef } })

  beforeEach(() => { useEtiquetteTactileStore.setState({ ouverte: null }); barres = null })

  it('le filtre espèce empile au territoire : la constante de la présentation suit `MULTI_FILTERS`', () => {
    expect(FILTRE_ESPECE_MULTIPLE).toBe(MULTI_FILTERS.includes('selectedEspece'))
  })

  it('territoire, doigt : « Filtrer sur Merle noir », aucun filtre ; le bouton rejoue le clic souris', () => {
    const souris = vi.fn()
    render(<TopEspecesBarPresentation bars={BARS} onSelect={souris} actions={['Cliquez pour filtrer par espèce']} />)
    toucher('bar', 'mouse')
    act(() => barres.onClick(barre('4001')))
    expect(souris).toHaveBeenCalledWith(BARS[0])
    cleanup()

    const doigt = vi.fn()
    render(<TopEspecesBarPresentation bars={BARS} onSelect={doigt} actions={['Cliquez pour filtrer par espèce']} />)
    toucher('bar')
    act(() => barres.onClick(barre('4001')))
    expect(doigt).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ label: 'Merle noir', value: 50, context: { key: 'Groupe', value: 'Oiseaux' } })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Merle noir')
    ouverte()!.action!.run()
    expect(doigt.mock.calls).toEqual(souris.mock.calls)
  })

  it('territoire : une autre espèce filtrée ⇒ « Ajouter … au filtre » ; la même ⇒ aucun bouton', () => {
    render(<TopEspecesBarPresentation bars={BARS} onSelect={vi.fn()} activeEspece={['4002']} />)
    toucher('bar')
    act(() => barres.onClick(barre('4001')))
    expect(ouverte()?.action?.label).toBe('Ajouter Merle noir au filtre')
    toucher('bar')
    act(() => barres.onClick(barre('4002')))
    expect(ouverte()?.action).toBeNull()
  })

  it('fiche taxon (`navigation`) : pas de navigation au premier toucher ; « Voir la fiche de … » navigue', () => {
    const naviguer = vi.fn()
    render(<TopEspecesBarPresentation bars={BARS} onSelect={naviguer} navigation actions={['Cliquez pour voir la fiche de l\'espèce']} />)
    toucher('bar')
    act(() => barres.onClick(barre('4002')))
    expect(naviguer).not.toHaveBeenCalled()
    expect(ouverte()?.action?.label).toBe('Voir la fiche de Moineau domestique')
    ouverte()!.action!.run()
    expect(naviguer).toHaveBeenCalledWith(BARS[1])
  })

  it('infobulle vide au doigt, avec son pied à la souris ; halo autour de la barre de l\'espèce', () => {
    render(<TopEspecesBarPresentation bars={BARS} onSelect={vi.fn()} actions={['Cliquez pour filtrer par espèce']} />)
    toucher('bar', 'mouse')
    const s = render(barres.tooltip({ data: { nomVern: 'Merle noir', Observations: 50, groupe: 'Oiseaux' }, color: '#222' }))
    expect(s.container.textContent).toContain('Cliquez pour filtrer par espèce')
    s.unmount()
    toucher('bar')
    expect(barres.tooltip({ data: { nomVern: 'Merle noir', Observations: 50, groupe: 'Oiseaux' }, color: '#222' })).toBeNull()
    act(() => barres.onClick(barre('4001')))
    const couche = barres.layers.find((l: unknown) => typeof l === 'function')
    const bars = [{ x: 0, y: 10, width: 80, height: 12, data: { indexValue: 'Merle noir', data: { cdRef: '4001' } } }]
    expect(render(<svg>{couche({ bars })}</svg>).container.querySelector('[data-halo-etiquette]')).not.toBeNull()
  })
})
