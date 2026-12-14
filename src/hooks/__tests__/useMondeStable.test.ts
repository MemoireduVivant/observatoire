// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-9-bascule-lecteurs-territoire` (AC1 ter, R9-2) : un monde égal en valeur
 * mais neuf en référence garde la référence précédente.
 *
 * Le cas réel : `ObsMap` fait un `router.replace('?map=…')` au premier affichage, le rechargement RSC
 * renvoie des props refaites, et une dépendance d'effet qui change de référence joue le nettoyage
 * (`resetAdminFiltersConfig`) puis réinitialise tout le store, ordre de clic compris.
 */
import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { PRESENTATION_PAR_DEFAUT, type LayoutMondePublic } from '@/lib/layoutConfig'
import { useMondeStable } from '../useMondeStable'

const monde = (cles: string[]): LayoutMondePublic<'territoire'> => ({
  blocs: cles.map((cle) => ({ type: 'stat', cle })),
  presentation: PRESENTATION_PAR_DEFAUT.territoire,
  origine: 'derivee',
})

describe('useMondeStable', () => {
  it('rend la référence reçue au premier rendu', () => {
    const m = monde(['kpiCards'])
    const { result } = renderHook(({ v }) => useMondeStable(v), { initialProps: { v: m } })
    expect(result.current).toBe(m)
  })

  it('garde la référence précédente quand le contenu ne change pas', () => {
    const premier = monde(['kpiCards', 'phenoLine'])
    const { result, rerender } = renderHook(({ v }) => useMondeStable(v), { initialProps: { v: premier } })
    rerender({ v: monde(['kpiCards', 'phenoLine']) })
    expect(result.current).toBe(premier)
    rerender({ v: structuredClone(premier) })
    expect(result.current).toBe(premier)
  })

  it('rend la nouvelle référence quand le contenu change, puis la garde', () => {
    const premier = monde(['kpiCards', 'phenoLine'])
    const { result, rerender } = renderHook(({ v }) => useMondeStable(v), { initialProps: { v: premier } })
    const second = monde(['phenoLine', 'kpiCards'])
    rerender({ v: second })
    expect(result.current).toBe(second)
    rerender({ v: monde(['phenoLine', 'kpiCards']) })
    expect(result.current).toBe(second)
  })

  it('une origine ou une présentation différente compte comme un changement', () => {
    const premier = monde(['kpiCards'])
    const { result, rerender } = renderHook(({ v }) => useMondeStable(v), { initialProps: { v: premier } })
    const regle = { ...monde(['kpiCards']), origine: 'reglee' as const }
    rerender({ v: regle })
    expect(result.current).toBe(regle)
    const titresPage = { ...regle, presentation: { ...regle.presentation, titres: 'page' as const } }
    rerender({ v: titresPage })
    expect(result.current).toBe(titresPage)
  })
})
