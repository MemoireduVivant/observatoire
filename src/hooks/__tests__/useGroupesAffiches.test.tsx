// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les deux hooks minces de l'affichage (story `backlog-sommaire-11a`, AC6, C0) : une composition par
 * changement réel, jamais par rerendu ; le mode page servi tel quel, en public comme en aperçu (verrou
 * retiré par la story 13b).
 */
import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/charts/composerAffichage', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/charts/composerAffichage')>()
  return { ...reel, composerAffichage: vi.fn(reel.composerAffichage) }
})

import { composerAffichage } from '@/lib/charts/composerAffichage'
import { PRESENTATION_PAR_DEFAUT, type Bloc, type LayoutMondePublic } from '@/lib/layoutConfig'
import { useAppStore } from '@/store/useAppStore'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useMondeStable } from '../useMondeStable'
import { useGroupesAffichesTerritoire } from '../useGroupesAffichesTerritoire'
import { useGroupesAffichesFiche } from '../useGroupesAffichesFiche'
import { PreviewProvider } from '@/components/PreviewProvider'

const espion = vi.mocked(composerAffichage)

const stat = (cle: string): Bloc => ({ type: 'stat', cle })
const section = (id: string, cles: string[]): Bloc => ({ type: 'section', id, titre: id, blocs: cles.map((cle) => ({ type: 'stat', cle })) })

const mondeTerritoire = (blocs: Bloc[], titres: 'page' | 'sommaire' = 'sommaire'): LayoutMondePublic<'territoire'> => ({
  blocs,
  presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres },
  origine: 'reglee',
})
const mondeEspece = (blocs: Bloc[], titres: 'page' | 'sommaire' = 'sommaire'): LayoutMondePublic<'espece'> => ({
  blocs,
  presentation: { ...PRESENTATION_PAR_DEFAUT.espece, titres },
  origine: 'reglee',
})

// ─── Territoire ──────────────────────────────────────────────────────────────

describe('useGroupesAffichesTerritoire', () => {
  const BLOCS = [section('sec-aaaaaa', ['groupes', 'phenologie']), section('sec-bbbbbb', ['listesRouges'])]

  beforeEach(() => {
    espion.mockClear()
    useAppStore.getState().setStatsFromURL(['groupes', 'phenologie', 'listesRouges'])
    useAppStore.setState({ adminLayoutTerritoire: mondeTerritoire(BLOCS) })
  })

  it('compose une fois, puis 0 recalcul sur un rerendu au monde inchangé (identité amont)', () => {
    const { result, rerender } = renderHook(() => useGroupesAffichesTerritoire())
    expect(espion).toHaveBeenCalledTimes(1)
    const avant = result.current
    rerender()
    rerender()
    expect(espion).toHaveBeenCalledTimes(1)
    expect(result.current).toBe(avant)
  })

  it('1 recalcul sur un monde modifié', () => {
    renderHook(() => useGroupesAffichesTerritoire())
    act(() => useAppStore.setState({ adminLayoutTerritoire: mondeTerritoire([...BLOCS, stat('kpiCards')]) }))
    expect(espion).toHaveBeenCalledTimes(2)
  })

  it('rend les segments du layout et les groupes du flux', () => {
    const { result } = renderHook(() => useGroupesAffichesTerritoire())
    expect(result.current.segments.map((s) => s.id)).toEqual(['sec-aaaaaa', 'sec-bbbbbb'])
    expect(result.current.groupes).toHaveLength(1)
    expect(result.current.groupes[0].cles).toEqual(['groupes', 'phenologie', 'listesRouges'])
  })

  it('sans monde hydraté : un groupe, statsOrder replié, aucun segment', () => {
    useAppStore.setState({ adminLayoutTerritoire: null })
    const { result } = renderHook(() => useGroupesAffichesTerritoire())
    expect(result.current.segments).toEqual([])
    expect(result.current.groupes).toHaveLength(1)
  })

  it('story 13b (AC1), verrou retiré : sur le chemin public, titres « page » et une section rendent le mode page', () => {
    useAppStore.setState({ adminLayoutTerritoire: mondeTerritoire(BLOCS, 'page') })
    const { result } = renderHook(() => useGroupesAffichesTerritoire())
    expect(espion.mock.calls[0][0].mode.titres).toBe('page')
    expect(result.current.modePage).toBe(true)
    expect(result.current.groupes.map((g) => g.id)).toEqual(['sec-aaaaaa', 'sec-bbbbbb'])
  })

  it('en aperçu, la même valeur rend aussi le mode page', () => {
    useAppStore.setState({ adminLayoutTerritoire: mondeTerritoire(BLOCS, 'page') })
    const apercu = ({ children }: { children: ReactNode }) => <PreviewProvider valeur="brouillon">{children}</PreviewProvider>
    const { result } = renderHook(() => useGroupesAffichesTerritoire(), { wrapper: apercu })
    expect(espion.mock.calls[0][0].mode.titres).toBe('page')
    expect(result.current.modePage).toBe(true)
    expect(result.current.groupes.map((g) => g.id)).toEqual(['sec-aaaaaa', 'sec-bbbbbb'])
  })

  it('correctif D-S37 (AC12 bis) : la rangée de pilules de la page, partout en classique, sous le seuil en lateral', () => {
    const { result, unmount } = renderHook(() => useGroupesAffichesTerritoire())
    expect(result.current.pilulesDansLaPage).toBe('partout')
    unmount()
    useAppStore.setState({ adminLayoutTerritoire: { ...mondeTerritoire(BLOCS), presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, disposition: 'lateral' } } })
    const lateral = renderHook(() => useGroupesAffichesTerritoire())
    expect(lateral.result.current.pilulesDansLaPage).toBe('sousLeSeuil')
  })
})

// ─── Fiche ───────────────────────────────────────────────────────────────────

describe('useGroupesAffichesFiche', () => {
  const BLOCS = [section('sec-aaaaaa', ['fiche.kpi', 'phenologie']), section('sec-bbbbbb', ['fiche.apropos'])]
  const RENDABLES: ReadonlySet<string> = new Set(['fiche.kpi', 'phenologie', 'fiche.apropos'])
  const EDITORIAUX: readonly string[] = ['fiche.apropos']

  const wrapper = ({ children }: { children: ReactNode }) => (
    <FicheStoreProvider statsOrder={['fiche.kpi', 'phenologie']} visibleStats={{ 'fiche.kpi': true, phenologie: true }}>
      {children}
    </FicheStoreProvider>
  )

  /** Le monde passe par `useMondeStable`, comme au premier maillon client de la fiche (story 10). */
  const rendre = (monde: LayoutMondePublic<'espece'>) =>
    renderHook(({ m }) => useGroupesAffichesFiche(useMondeStable(m), 'espece', null, RENDABLES, EDITORIAUX), {
      initialProps: { m: monde },
      wrapper,
    })

  beforeEach(() => {
    espion.mockClear()
  })

  it('0 recalcul sur un monde égal en valeur mais neuf en référence ; 1 sur un monde modifié', () => {
    const { rerender } = rendre(mondeEspece(BLOCS))
    expect(espion).toHaveBeenCalledTimes(1)
    rerender({ m: structuredClone(mondeEspece(BLOCS)) })
    expect(espion).toHaveBeenCalledTimes(1)
    rerender({ m: mondeEspece([...BLOCS, stat('groupes')]) })
    expect(espion).toHaveBeenCalledTimes(2)
  })

  it('les éditoriaux rendables entrent dans le flux, toujours visibles', () => {
    const { result } = rendre(mondeEspece(BLOCS))
    expect(result.current.groupes[0].cles).toEqual(['fiche.kpi', 'phenologie', 'fiche.apropos'])
  })

  it('une section indisponible sur la fiche espèce sort des segments et du flux', () => {
    const blocs: Bloc[] = [
      section('sec-aaaaaa', ['fiche.kpi', 'phenologie']),
      { type: 'section', id: 'sec-bbbbbb', titre: 'b', blocs: [{ type: 'stat', cle: 'fiche.apropos' }], disponibilite: 'taxon' } as Bloc,
    ]
    const { result } = rendre(mondeEspece(blocs))
    expect(result.current.segments.map((s) => s.id)).toEqual(['sec-aaaaaa'])
    expect(result.current.groupes[0].cles).toEqual(['fiche.kpi', 'phenologie'])
  })

  it('story 13b (AC1), verrou retiré : sur le chemin public, titres « page » rendent le mode page, ordre de l’admin', () => {
    const { result } = rendre(mondeEspece(BLOCS, 'page'))
    expect(result.current.modePage).toBe(true)
    expect(espion.mock.calls[0][0].mode).toEqual({ titres: 'page', ordre: 'admin' })
  })

  it('correctif D-S37 (AC12 bis) : la rangée de pilules de la page, partout en classique, sous le seuil en lateral', () => {
    expect(rendre(mondeEspece(BLOCS)).result.current.pilulesDansLaPage).toBe('partout')
    const lateral = { ...mondeEspece(BLOCS), presentation: { ...PRESENTATION_PAR_DEFAUT.espece, disposition: 'lateral' as const } }
    expect(rendre(lateral).result.current.pilulesDansLaPage).toBe('sousLeSeuil')
  })
})
