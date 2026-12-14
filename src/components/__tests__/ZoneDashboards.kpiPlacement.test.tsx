// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — l'AUTRE site de rendu du bandeau KPI
 * (AC11, AC13, AC16).
 *
 * ⚠️ **Le mode `'flux'` est l'état de TOUT LE PARC**, et c'est ce que ce fichier protège : le
 * bandeau reste rendu en tête du dashboard, sous les filtres, exactement comme avant la story.
 * Le jumeau (`TerritoirePageClient.kpiPlacement.test.tsx`) prouve l'autre moitié — que le parent
 * ne l'insère PAS en mode `'flux'`. Les deux moitiés ensemble prouvent « une fois et une
 * seule » (AC9) : ni deux bandeaux, ni zéro.
 *
 * ⚠️ **`statsOrder` vide, à dessein** : c'est lui, et non `visibleStats`, qui pilote la grille de
 * graphiques. Le laisser vide évite de monter les ~37 dashboards Nivo sans rien retirer à ce qui
 * est mesuré ici — le bandeau ne fait pas partie de la grille (`component: null` dans le
 * registre : rendu externalisé, hors `dashboardStats`).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
vi.mock('../dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import ZoneDashboards from '../ZoneDashboards'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'

const CODE = '80021'

function monter(opts: { kpiEpingle?: boolean; kpiVisible?: boolean } = {}) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    statsOrder: [],
    visibleStats: { ...useAppStore.getState().visibleStats, kpiCards: opts.kpiVisible ?? true },
  })
  return render(
    <ZoneDashboards sectionDe={DISPOSITIF_PROPOSE.sectionDe}
      codeZone={CODE}
      type="com"
      {...(opts.kpiEpingle === undefined ? {} : { kpiEpingle: opts.kpiEpingle })}
    />,
  )
}

const bandeaux = () => screen.queryAllByTestId('territoire-kpi-bandeau')

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('ZoneDashboards — site de rendu « en flux » du bandeau KPI', () => {
  /**
   * ⚠️ **La prop OMISE, pas `false`.** C'est le contrat du défaut : tout appelant futur qui
   * ignore le placement garde le rendu d'avant la story. Un défaut mal choisi (`true`) retirerait
   * le bandeau à des surfaces qui n'ont jamais entendu parler du réglage.
   *
   * ⛔ **Ne PAS citer `ComparisonStatsGrid` ici** (rectification de la revue adverse 2026-09-03) :
   * il n'appelle pas `ZoneDashboards`, il importe `KpiCards` directement — le seul appelant est
   * `TerritoirePageClient`, qui passe TOUJOURS la prop. Cette branche est donc aujourd'hui morte
   * en production, et ce cas protège un contrat, pas un call-site existant. L'AC16 est tenu par
   * l'absence de modification de `ComparisonStatsGrid`, pas par ce test — le lui faire dire
   * revenait à croire couvert un composant que rien ici ne monte.
   */
  it('AC11/AC16 — prop ABSENTE ⇒ bandeau rendu, comme avant la story', () => {
    monter({})
    expect(bandeaux()).toHaveLength(1)
  })

  it('AC11 — mode `flux` explicite ⇒ bandeau rendu', () => {
    monter({ kpiEpingle: false })
    expect(bandeaux()).toHaveLength(1)
  })

  /**
   * ⛔ L'exclusion. Sans elle, le bandeau serait rendu DEUX fois en mode `'entete'` : une fois
   * remonté par le parent, une fois ici — la panne que l'AC9 nomme « une fois et une seule ».
   */
  it('AC9 — mode `entete` ⇒ le dashboard ne le rend PAS (il est remonté par le parent)', () => {
    monter({ kpiEpingle: true })
    expect(bandeaux()).toHaveLength(0)
  })

  it('AC13 — stat masquée ⇒ aucun bandeau, même en flux', () => {
    monter({ kpiVisible: false })
    expect(bandeaux()).toHaveLength(0)
  })
})
