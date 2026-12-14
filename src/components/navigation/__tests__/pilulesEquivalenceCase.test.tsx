// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC12 de la story `backlog-sommaire-12` : la pilule X du sommaire et la case X du chipset font le
 * MÊME geste. À partir d'un même état, chacune donne le même état de store et le même lien de partage,
 * sur les deux mondes, avec les vrais stores.
 *
 * Le chipset est monté par sa primitive `ChipsetSections`, câblée comme ses deux hôtes la câblent
 * (`toggleStatVisibility` sur territoire, `toggleStat` sur fiche) ; la pilule, par `SectionTOC` avec
 * la bascule que passent les trois hôtes. Que les hôtes passent bien ces bascules est gardé
 * statiquement (`sectionTocCablage.test.ts`, motif `onBasculer`).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'
import { useAppStore } from '@/store/useAppStore'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import { deriverDispositif, PRESENTATION_PAR_DEFAUT, type Bloc } from '@/lib/layoutMonde'
import { clesAffichees, entreesDuSommaire, segmentsDeLaSurface } from '@/lib/charts/composerAffichage'
import { generateTerritoireShareLink } from '@/utils/urlUtils'
import { serializeFicheShareState } from '@/lib/fiches/ficheShareState'
import ChipsetSections from '@/components/filters/ChipsetSections'
import type { StatsKeys } from '@/lib/statsRegistry'
import SectionTOC from '../SectionTOC'

const AVEC_PILULES = { sommaire: { ...PRESENTATION_PAR_DEFAUT.territoire.sommaire, pilules: true } }

let io: ReturnType<typeof mockIntersectionObserver> | null = null
beforeEach(() => {
  document.body.innerHTML = ''
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

/** Les deux surfaces de la page, sur le même état : la case du chipset et la pilule du sommaire. */
function Surfaces({
  blocs,
  cles,
  statsOrder,
  visibles,
  basculer,
}: {
  blocs: Bloc[]
  cles: readonly string[]
  statsOrder: readonly string[]
  visibles: Readonly<Record<string, boolean>>
  basculer: (cle: string) => void
}) {
  const dispositif = deriverDispositif({ blocs, presentation: AVEC_PILULES })
  const segments = segmentsDeLaSurface<string>(blocs, new Set(cles))
  const entrees = entreesDuSommaire(segments, {
    allumees: clesAffichees({ statsOrder, grilleRendue: true }),
    pilotables: new Set(cles),
    libelle: (k) => k,
  })
  return (
    <>
      <ChipsetSections
        actifs={statsOrder.map((key) => ({ key, label: key }))}
        inactifs={cles.filter((k) => !visibles[k]).map((key) => ({ key, label: key }))}
        onRetirer={basculer}
        onAfficher={basculer}
        groupesOuvertsParDefaut
        groupementAutorise
        segments={segments}
      />
      <SectionTOC dispositif={dispositif} sections={entrees} onBasculer={basculer} />
    </>
  )
}

const cliquerCase = (nom: string) => fireEvent.click(screen.getByRole('button', { name: nom }))
function cliquerPilule(cle: string) {
  fireEvent.click(screen.getByTestId('section-toc-trigger'))
  fireEvent.click(screen.getAllByTestId('sommaire-pilule').find((p) => p.getAttribute('data-stat-key') === cle)!)
}

// ─── Territoire ──────────────────────────────────────────────────────────────

const CLES_T = ['kpiCards', 'groupes', 'phenologie', 'annuel'] as const
const BLOCS_T: Bloc[] = [
  { type: 'stat', cle: 'kpiCards' },
  { type: 'section', id: 'sec-terr0001', titre: 'Ce qui vit ici', blocs: [{ type: 'stat', cle: 'groupes' }, { type: 'stat', cle: 'phenologie' }] },
  { type: 'section', id: 'sec-terr0002', titre: 'Au fil du temps', blocs: [{ type: 'stat', cle: 'annuel' }] },
]
const ETAT_T = useAppStore.getState()
const FILTRES = { selectedMois: [], selectedRedListCategory: [], selectedStatutReglementaire: [] }

function HoteTerritoire() {
  const statsOrder = useAppStore((s) => s.statsOrder)
  const visibleStats = useAppStore((s) => s.visibleStats)
  const toggle = useAppStore((s) => s.toggleStatVisibility)
  return (
    <Surfaces
      blocs={BLOCS_T}
      cles={CLES_T}
      statsOrder={statsOrder}
      visibles={visibleStats as Record<string, boolean>}
      basculer={(k) => toggle(k as StatsKeys)}
    />
  )
}

function etatTerritoire(geste: () => void) {
  useAppStore.setState(ETAT_T, true)
  useAppStore.getState().setStatsFromURL(['kpiCards', 'phenologie'] as StatsKeys[])
  render(<HoteTerritoire />)
  geste()
  const { statsOrder, visibleStats } = useAppStore.getState()
  const lien = generateTerritoireShareLink('epci', '200070936', FILTRES, statsOrder)
  cleanup()
  return { statsOrder: [...statsOrder], visibles: CLES_T.map((k) => visibleStats[k as StatsKeys]), lien }
}

describe('AC12, territoire : pilule et case donnent le même état et le même lien', () => {
  afterEach(() => useAppStore.setState(ETAT_T, true))

  it.each([
    ['allumer', 'groupes', 'Afficher groupes'],
    ['éteindre', 'phenologie', 'Retirer phenologie'],
    ['allumer une section éteinte', 'annuel', 'Afficher annuel'],
  ])('%s %s', (_geste, cle, nomCase) => {
    const parCase = etatTerritoire(() => cliquerCase(nomCase))
    const parPilule = etatTerritoire(() => cliquerPilule(cle))
    expect(parPilule).toEqual(parCase)
    expect(parCase.statsOrder.includes(cle), 'anti-tautologie : le geste a changé l’état').toBe(nomCase.startsWith('Afficher'))
  })
})

// ─── Fiche ───────────────────────────────────────────────────────────────────

const BLOCS_F: Bloc[] = [
  { type: 'section', id: 'sec-fiche001', titre: 'Le cycle de l’année', blocs: [{ type: 'stat', cle: 'fiche.pheno' }, { type: 'stat', cle: 'fiche.annuel' }] },
]
const CLES_F = ['fiche.pheno', 'fiche.annuel'] as const

function HoteFiche({ geste, vers }: { geste: { faire?: () => void }; vers: { etat?: unknown } }) {
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const visibleStats = useFicheStore((s) => s.visibleStats)
  const statsDirty = useFicheStore((s) => s.statsDirty)
  const filters = useFicheStore((s) => s.filters)
  const toggleStat = useFicheStore((s) => s.toggleStat)
  vers.etat = {
    statsOrder: [...statsOrder],
    visibles: CLES_F.map((k) => visibleStats[k] ?? false),
    statsDirty,
    lien: serializeFicheShareState(filters, statsOrder).toString(),
  }
  void geste
  return <Surfaces blocs={BLOCS_F} cles={CLES_F} statsOrder={statsOrder} visibles={visibleStats} basculer={toggleStat} />
}

function etatFiche(geste: () => void) {
  const vers: { etat?: unknown } = {}
  render(
    <FicheStoreProvider context="espece" ordreFiche={[...CLES_F]}>
      <HoteFiche geste={{}} vers={vers} />
    </FicheStoreProvider>,
  )
  geste()
  const etat = vers.etat
  cleanup()
  return etat as { statsOrder: string[]; statsDirty: boolean; lien: string }
}

describe('AC12, fiche : pilule et case donnent le même état, le même `statsDirty` et le même lien', () => {
  it.each(CLES_F)('basculer %s', (cle) => {
    const initial = etatFiche(() => {})
    const actif = initial.statsOrder.includes(cle)
    const parCase = etatFiche(() => cliquerCase(`${actif ? 'Retirer' : 'Afficher'} ${cle}`))
    const parPilule = etatFiche(() => cliquerPilule(cle))
    expect(parPilule).toEqual(parCase)
    expect(parCase.statsDirty, 'anti-tautologie : le geste a été pris en compte').toBe(true)
    expect(parCase.statsOrder.includes(cle)).toBe(!actif)
  })
})
