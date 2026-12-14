// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-11 (AC3, D3, D8) : les graphiques territoire branchés directement sur le
 * store, au doigt et à la souris.
 *
 * Ici, le bouton de l'étiquette rejoue l'appel EXACT du clic souris à `applyFilterEvent` (même
 * événement, même `source`) : la preuve compare les appels du store, souris contre doigt.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const filtresVides = {
  selectedMois: null, anneeDebut: null, anneeFin: null,
  selectedGroupe: null, selectedGroup2: null, selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null, selectedFamille: null,
  selectedRedListCategory: null, selectedStatutReglementaire: null, selectedDate: null, selectedAnnee: null,
}

const mkObs = (cdRef: string) => ({ 'Cd Ref': cdRef, 'An Obs': 2023, 'Mois Obs': 3, 'Nb Obs': 1 })

const etat = {
  communeData: new Map([['80021', { nom: 'Abbeville', observations: [mkObs('4001'), mkObs('4002'), mkObs('4003')], phenologie: [] }]]),
  speciesData: new Map([
    ['4001', { cdRef: '4001', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Turdidae', listeRouge: { 'Code Statut': 'VU' }, statuts: [] }],
    ['4002', { cdRef: '4002', groupe: 'Insectes', group2: 'Coléoptères', ordre: 'Coleoptera', famille: 'Carabidae', listeRouge: { 'Code Statut': 'LC' }, statuts: [] }],
    ['4003', { cdRef: '4003', groupe: 'Oiseaux', group2: 'Passereaux', ordre: 'Passeriformes', famille: 'Corvidae', listeRouge: { 'Code Statut': 'EN' }, statuts: [] }],
  ]),
  filters: { ...filtresVides } as Record<string, unknown>,
  applyFilterEvent: vi.fn(),
}

vi.mock('../../../store/useAppStore', () => ({ useAppStore: vi.fn(() => etat) }))
vi.mock('../../../utils/filterUtils', () => ({ filterObservations: (obs: unknown[]) => obs }))
vi.mock('../../../hooks/useDrillBack', () => ({ useDrillBack: () => {} }))
vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

let mekko: any = null
vi.mock('@nivo/marimekko', () => ({
  ResponsiveMarimekko: (props: any) => { mekko = props; return <div data-testid="marimekko" /> },
}))
let reseau: any = null
vi.mock('@nivo/network', () => ({
  ResponsiveNetwork: (props: any) => { reseau = props; return <div data-testid="network" /> },
}))
let paralleles: any = null
vi.mock('@nivo/parallel-coordinates', () => ({
  ResponsiveParallelCoordinates: (props: any) => {
    paralleles = props
    return (
      <svg data-testid="parallel">
        {props.data.map((d: { id: string }) => <path key={d.id} data-test-id={`pcf.line_${d.id}`} stroke="#abc" />)}
      </svg>
    )
  },
}))

import MarimekkoGroupesStatuts from '../MarimekkoGroupesStatuts'
import NetworkGalaxie from '../NetworkGalaxie'
import ParallelCoordinatesFamilles from '../ParallelCoordinatesFamilles'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'

const ouverte = () => useEtiquetteTactileStore.getState().ouverte
const toucher = (el: Element, pointerType = 'touch') => fireEvent.pointerDown(el, { pointerType, clientX: 5, clientY: 5 })

beforeEach(() => {
  useEtiquetteTactileStore.setState({ ouverte: null })
  etat.filters = { ...filtresVides }
  etat.applyFilterEvent = vi.fn()
  mekko = null
  reseau = null
  paralleles = null
})

describe('étiquette tactile : MarimekkoGroupesStatuts (cellule à deux dimensions, D3, D8)', () => {
  const cellule = (groupe: string, statut: string) => ({
    color: '#c00', id: statut,
    datum: { id: groupe, value: 2, data: { VU: 1, LC: 1, EN: 0 } as Record<string, number> },
  })
  const rendre = async () => {
    render(<MarimekkoGroupesStatuts codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('marimekko')).toBeDefined())
  }

  it('doigt : étiquette « Filtrer sur G et LR », aucun filtre ; le bouton rejoue les DEUX appels, à l\'identique', async () => {
    await rendre()
    toucher(screen.getByTestId('marimekko'), 'mouse')
    act(() => mekko.onClick(cellule('Oiseaux', 'VU')))
    const souris = etat.applyFilterEvent.mock.calls
    expect(souris).toEqual([
      [{ filterKey: 'selectedGroupe', value: 'Oiseaux', source: 'MarimekkoGroupesStatuts' }],
      [{ filterKey: 'selectedRedListCategory', value: 'VU', source: 'MarimekkoGroupesStatuts' }],
    ])
    cleanup()

    etat.applyFilterEvent = vi.fn()
    await rendre()
    toucher(screen.getByTestId('marimekko'))
    act(() => mekko.onClick(cellule('Oiseaux', 'VU')))
    expect(etat.applyFilterEvent).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({ value: 1, unit: 'espèce(s)', context: { key: 'Total groupe' } })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux et VU')
    ouverte()!.action!.run()
    expect(etat.applyFilterEvent.mock.calls).toEqual(souris)
  })

  it('une des deux valeurs déjà filtrée : aucun bouton (le clic la retirerait)', async () => {
    etat.filters = { ...filtresVides, selectedRedListCategory: 'VU' }
    await rendre()
    toucher(screen.getByTestId('marimekko'))
    act(() => mekko.onClick(cellule('Oiseaux', 'VU')))
    expect(ouverte()?.action).toBeNull()
    expect(etat.applyFilterEvent).not.toHaveBeenCalled()
  })

  it('infobulle vide au doigt ; halo sur la cellule étiquetée', async () => {
    await rendre()
    toucher(screen.getByTestId('marimekko'))
    expect(render(mekko.tooltip({ bar: cellule('Oiseaux', 'VU') })).container.textContent).toBe('')
    act(() => mekko.onClick(cellule('Oiseaux', 'VU')))
    const Halo = mekko.layers.find((l: unknown) => typeof l === 'function')
    const bars = [{ x: 1, y: 2, width: 30, height: 20, id: 'VU', datum: { id: 'Oiseaux' } }]
    expect(render(<svg><Halo bars={bars} /></svg>).container.querySelector('[data-halo-etiquette]')).not.toBeNull()
  })
})

describe('étiquette tactile : NetworkGalaxie (nœud groupe ou famille)', () => {
  const rendre = () => render(<NetworkGalaxie codeZone="80021" />)

  it('famille au doigt : étiquette, aucun filtre ; le bouton rejoue l\'appel du clic souris', () => {
    rendre()
    toucher(screen.getByTestId('network'), 'mouse')
    act(() => reseau.onClick({ id: 'Turdidae', color: '#123' }))
    const souris = etat.applyFilterEvent.mock.calls
    expect(souris).toEqual([[{ filterKey: 'selectedFamille', value: 'Turdidae', source: 'NetworkGalaxie' }]])
    cleanup()

    etat.applyFilterEvent = vi.fn()
    rendre()
    toucher(screen.getByTestId('network'))
    act(() => reseau.onClick({ id: 'Turdidae', color: '#123' }))
    expect(etat.applyFilterEvent).not.toHaveBeenCalled()
    // Série `backlog-noms-fr` (story 4) : l'étiquette nomme la famille en français, latin en surtitre ;
    // le bouton rejoue le MÊME filtre latin (D-N2, assertion `souris` ci-dessous).
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Turdidés', surtitre: { texte: 'Turdidae', italique: false }, context: { key: 'Type', value: 'Famille' },
    })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
    ouverte()!.action!.run()
    expect(etat.applyFilterEvent.mock.calls).toEqual(souris)
  })

  it('groupe : scalaire au territoire (remplace) ; famille : multiple (s\'ajoute)', () => {
    etat.filters = { ...filtresVides, selectedGroupe: 'Insectes', selectedFamille: 'Carabidae' }
    rendre()
    toucher(screen.getByTestId('network'))
    act(() => reseau.onClick({ id: 'groupe:Oiseaux', color: '#123' }))
    expect(ouverte()?.action?.label).toBe('Filtrer sur Oiseaux')
    toucher(screen.getByTestId('network'))
    act(() => reseau.onClick({ id: 'Turdidae', color: '#123' }))
    expect(ouverte()?.action?.label).toBe('Ajouter Turdidés au filtre')
  })

  it('infobulle vide au doigt ; halo autour du nœud étiqueté', () => {
    rendre()
    toucher(screen.getByTestId('network'))
    expect(render(reseau.nodeTooltip({ node: { id: 'Turdidae', color: '#123' } })).container.textContent).toBe('')
    act(() => reseau.onClick({ id: 'Turdidae', color: '#123' }))
    const Halo = reseau.layers.find((l: unknown) => typeof l === 'function')
    const nodes = [{ id: 'Turdidae', x: 50, y: 60, size: 20 }]
    expect(render(<svg><Halo nodes={nodes} /></svg>).container.querySelector('[data-halo-etiquette] circle')).not.toBeNull()
  })
})

describe('étiquette tactile : ParallelCoordinatesFamilles (ligne, écouteur natif)', () => {
  const ligne = (famille: string) => document.querySelector(`path[data-test-id="pcf.line_${famille}"]`)!
  const rendre = async () => {
    render(<ParallelCoordinatesFamilles codeZone="80021" />)
    await waitFor(() => expect(screen.getByTestId('parallel')).toBeDefined())
  }

  it('doigt : étiquette, aucun filtre ; le bouton rejoue l\'appel du clic souris ; re-toucher ferme', async () => {
    await rendre()
    toucher(ligne('Turdidae'), 'mouse')
    fireEvent.click(ligne('Turdidae'))
    const souris = etat.applyFilterEvent.mock.calls
    expect(souris).toEqual([[{ filterKey: 'selectedFamille', value: 'Turdidae', source: 'ParallelCoordinatesFamilles' }]])
    expect(ouverte()).toBeNull()
    cleanup()

    etat.applyFilterEvent = vi.fn()
    await rendre()
    toucher(ligne('Turdidae'))
    fireEvent.click(ligne('Turdidae'))
    expect(etat.applyFilterEvent).not.toHaveBeenCalled()
    expect(ouverte()?.contenu).toMatchObject({
      label: 'Turdidés', surtitre: { texte: 'Turdidae', italique: false }, color: '#abc', unit: 'observations',
    })
    expect(ouverte()?.action?.label).toBe('Filtrer sur Turdidés')
    ouverte()!.action!.run()
    expect(etat.applyFilterEvent.mock.calls).toEqual(souris)

    toucher(ligne('Corvidae'))
    fireEvent.click(ligne('Corvidae'))
    toucher(ligne('Corvidae'))
    fireEvent.click(ligne('Corvidae'))
    expect(ouverte()).toBeNull()
  })

  it('toucher le fond (hors ligne) ferme l\'étiquette sans filtrer', async () => {
    await rendre()
    toucher(ligne('Turdidae'))
    fireEvent.click(ligne('Turdidae'))
    expect(ouverte()).not.toBeNull()
    toucher(screen.getByTestId('parallel'))
    fireEvent.click(screen.getByTestId('parallel'))
    expect(ouverte()).toBeNull()
    expect(etat.applyFilterEvent).not.toHaveBeenCalled()
  })

  it('infobulle vide au doigt ; halo sur la ligne de la famille étiquetée', async () => {
    await rendre()
    toucher(ligne('Turdidae'))
    expect(paralleles.tooltip({ datum: { id: 'Turdidae', data: {}, color: '#abc' } })).toBeNull()
    fireEvent.click(ligne('Turdidae'))
    const Halo = paralleles.layers[1]
    const props = { computedData: [{ id: 'Turdidae', points: [[0, 1], [5, 2]] }], lineGenerator: () => 'M0,1L5,2' }
    expect(render(<svg><Halo {...props} /></svg>).container.querySelector('[data-halo-etiquette] path')!.getAttribute('d')).toBe('M0,1L5,2')
  })
})
