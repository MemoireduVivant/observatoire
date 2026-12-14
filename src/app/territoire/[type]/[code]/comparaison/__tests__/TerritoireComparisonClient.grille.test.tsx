// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-territoires-7-grilles` (D7-3, AC4) : la comparaison d'une grille (`m5`) ne charge
 * pas la liste des zones de son type, comme `mailles` : sans cela, le sélecteur se remplirait de
 * milliers de codes de mailles. Composant RÉEL, store RÉEL ; chargeurs réseau, en-tête, sélecteur et
 * grille de graphiques simulés (le sélecteur est observé par ses props).
 */
import React from 'react'
import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const csv = vi.hoisted(() => ({
  loadTerritoireSynthese: vi.fn(async () => []),
  loadTerritoirePheno: vi.fn(async () => []),
  loadTerritoireTaxonomie: vi.fn(async () => []),
  loadTerritoireStatuts: vi.fn(async () => ({ listesRouges: [], statuts: [] })),
  loadTerritoireStats: vi.fn(async () => [{ code: 'Z1', nom: 'Zone une', nb_obs: 1, nb_esp: 1 }, { code: 'Z2', nom: 'Zone deux', nb_obs: 1, nb_esp: 1 }]),
}))
const selecteur = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }))
const entete = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }))

vi.mock('@/utils/csvLoader', () => csv)
// La zone de base existe toujours (le code ouvert) : sans elle, la page rend « Zone non trouvée ».
vi.mock('@/utils/dataJoiner', async (orig) => ({
  ...(await orig<typeof import('@/utils/dataJoiner')>()),
  joinCommuneData: () => new Map(['5kmL93E0095N6845', '10kmL93E060N690', 'Z1'].map((c) => [c, { nom: c, observations: [], phenologie: [], totalObs: 0, totalEsp: 0 }])),
  joinSpeciesData: () => new Map(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }))
vi.mock('../ZoneSelector', () => ({
  default: (p: Record<string, unknown>) => { selecteur.props.push(p); return null },
}))
vi.mock('../ComparisonHeader', () => ({
  default: (p: Record<string, unknown>) => { entete.props.push(p); return null },
}))

import TerritoireComparisonClient from '../TerritoireComparisonClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { resolveTypesTerritoire, typesTerritoireStatuQuo, type LigneRegistreType } from '@/lib/typesTerritoire'
import { layoutTerritoireSansLigne } from '@/test/layoutMondeFixture'

const LAYOUT_SANS_LIGNE = layoutTerritoireSansLigne()

const M5: LigneRegistreType = {
  id_type: 'm5', code_source: 'M5', libelle: 'Mailles 5×5 km', libelle_singulier: 'Maille 5×5 km', famille: 'grille',
  construit: true, a_des_observations: true, zones_servies: 21_915,
}
const TYPES = resolveTypesTerritoire({ registre: [M5], accueilHistoriques: null, stocke: [] })

function ouvrir(type: string, codeBase: string, typesTerritoire = TYPES) {
  return render(
    <TerritoireComparisonClient
      type={type} codeBase={codeBase} statsConfig={[]} layoutTerritoire={LAYOUT_SANS_LIGNE} typesTerritoire={typesTerritoire}
      featuresConfig={{} as never} filtersConfig={[] as never} basemapsConfig={{} as never} themeConfig={{} as never}
      statutsConfig={resolveStatutsConfig(undefined)} regionRef={[]} colonnesLr={[]}
    />,
  )
}

/** Les zones passées au sélecteur au dernier rendu (la prop `zones` doit exister : un renommage fait rougir). */
const zonesDuSelecteur = () => {
  const zones = (selecteur.props.at(-1) ?? {}).zones
  expect(Array.isArray(zones)).toBe(true)
  return (zones as Array<{ code: string }>).map((z) => z.code)
}

beforeEach(() => {
  vi.clearAllMocks()
  selecteur.props = []
  entete.props = []
})

describe('AC4 : comparaison d’une grille', () => {
  it('m5 : aucun appel à la liste des zones, sélecteur vide', async () => {
    ouvrir('m5', '5kmL93E0095N6845')
    await waitFor(() => expect(csv.loadTerritoireSynthese).toHaveBeenCalled())
    await waitFor(() => expect(selecteur.props.length).toBeGreaterThan(0))
    expect(csv.loadTerritoireStats).not.toHaveBeenCalled()
    expect(zonesDuSelecteur()).toEqual([])
  })

  it('mailles, liste statu quo : aucun appel, comme avant la story', async () => {
    ouvrir('mailles', '10kmL93E060N690', typesTerritoireStatuQuo())
    await waitFor(() => expect(csv.loadTerritoireSynthese).toHaveBeenCalled())
    expect(csv.loadTerritoireStats).not.toHaveBeenCalled()
  })

  it('com : la liste est chargée et le sélecteur la reçoit', async () => {
    ouvrir('com', 'Z1')
    await waitFor(() => expect(csv.loadTerritoireStats).toHaveBeenCalledWith('com'))
    await waitFor(() => expect(zonesDuSelecteur()).toContain('Z2'))
  })
})
