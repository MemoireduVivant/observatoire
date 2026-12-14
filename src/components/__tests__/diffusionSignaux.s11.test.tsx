// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-11 (AC9) : le signal `hachures` coupe la trame et sa légende dans les
 * phénologies du territoire. Store RÉEL, conteneur RÉEL : ce qui est prouvé est la chaîne feed →
 * mois non localisés → légende, sous la clé résolue posée en contexte.
 */
import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import PhenoLine from '../dashboards/PhenoLine'
import RadialBarPhenologie from '../dashboards/RadialBarPhenologie'
import HeatmapMoisGroupe from '../dashboards/HeatmapMoisGroupe'
import { useAppStore } from '@/store/useAppStore'
import { DiffusionAffichageProvider } from '@/contexts/DiffusionAffichageContext'
import { DEFAULT_DIFFUSION_AFFICHAGE, type DiffusionAffichage } from '@/lib/diffusionAffichageCore'
import type { SyntheseInsee } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'

const ZONE = '80001'
const ligne = (cdRef: string, mois: number, nb: number, dil: number, grain: string | null): SyntheseInsee => ({
  'Insee (Synthese!Insee)': ZONE, 'An Obs': 2024, 'Mois Obs': mois, 'Cd Ref': cdRef, 'Cd Ref Sp': cdRef,
  'Nb Obs': nb, 'Nb Obs Diluees': dil, 'Nb Obs Signalees': dil, 'Grain Dilue': grain,
})
// Janvier : tout dilué (tramé) ; avril : précis.
const FEED = [ligne('1', 1, 4, 4, 'maille10'), ligne('4', 4, 4, 0, null)]

beforeEach(() => {
  const especes = new Map(['1', '4'].map((c) => [c, {
    cdRef: c, nomValide: c, nomComplet: c, nomVern: '', groupe: 'Oiseaux', group2: 'Oiseaux', regne: 'Animalia',
    phylum: 'Chordata', classe: 'Aves', ordre: 'O', famille: 'F', lrParListe: {}, statuts: [], patrimoniale: false, observations: [],
  } as unknown as SpeciesData]))
  act(() => {
    useAppStore.setState({
      communeData: new Map([[ZONE, { nom: 'Z', observations: FEED, phenologie: [], totalObs: 0, totalEsp: 0 }]]) as never,
      speciesData: especes,
      filters: { ...useAppStore.getState().filters, anneeDebut: null, anneeFin: null, excludeIncompleteYear: false, selectedDiffusion: null, selectedMois: null },
    })
  })
})

const avec = (a: Partial<DiffusionAffichage>, ui: React.ReactElement) => (
  <DiffusionAffichageProvider value={{ ...DEFAULT_DIFFUSION_AFFICHAGE, ...a }}>{ui}</DiffusionAffichageProvider>
)

describe('AC9 : le signal hachures', () => {
  it.each([
    ['PhenoLine', () => <PhenoLine codeZone={ZONE} />],
    ['RadialBarPhenologie', () => <RadialBarPhenologie codeZone={ZONE} />],
    ['HeatmapMoisGroupe', () => <HeatmapMoisGroupe codeZone={ZONE} />],
  ])('%s : légende avec le signal, aucune sans', (_n, ui) => {
    const { unmount } = render(avec({}, ui()))
    expect(screen.getByTestId('legende-non-localise')).toBeTruthy()
    unmount()
    render(avec({ hachures: false }, ui()))
    expect(screen.queryByTestId('legende-non-localise')).toBeNull()
  })
})
