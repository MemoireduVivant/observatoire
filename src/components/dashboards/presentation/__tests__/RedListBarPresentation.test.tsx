// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC2/AC3/AC7 — `<RedListBarPresentation>` props-only (@nivo/bar).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))

interface CapturedBar {
  data: any[]; onClick?: (d: any) => void; colors: any; tooltip?: (arg: any) => any; borderWidth?: number; borderColor?: any
  margin: { bottom: number }
  gridYValues?: number[]
  axisBottom: { tickRotation: number; format: (v: string) => string }
  axisLeft: { tickValues: number[]; format: (v: number) => string }
}
let captured: CapturedBar | null = null
// backlog-mobile-6 — la présentation mesure par `ResponsiveWrapper` : taille fournie par le factice.
vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))
vi.mock('@nivo/bar', () => ({
  Bar: (props: CapturedBar) => { captured = props; return <div data-testid="bar" /> },
}))

import RedListBarPresentation from '../RedListBarPresentation'
import { LR_COLORS } from '@/utils/colors'
import { trierSelonOrdreUicn } from '@/lib/charts/codeUicnAxe'
import { reglerTailleNivo } from '@/test/nivoTaille'
import { ChartRenderProvider } from '@/contexts/ChartRenderContext'

const FIXTURE = [
  { id: 'Vulnérable', category: 'Vulnérable', value: 5 },
  { id: 'Préoccupation mineure', category: 'Préoccupation mineure', value: 9 },
]

describe('RedListBarPresentation', () => {
  beforeEach(() => { captured = null; reglerTailleNivo() })

  it('rend les barres LR (props-only)', () => {
    render(<RedListBarPresentation data={FIXTURE} />)
    expect(captured!.data.length).toBe(2)
  })

  it('data vide → NoDataAnimation', () => {
    render(<RedListBarPresentation data={[]} />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  it('sans onSelect : onClick absent (affordance gated)', () => {
    render(<RedListBarPresentation data={FIXTURE} />)
    expect(captured!.onClick).toBeUndefined()
  })

  it('clic barre → ChartSelection {dim:redListCategory, value:indexValue}', () => {
    const onSelect = vi.fn()
    render(<RedListBarPresentation data={FIXTURE} onSelect={onSelect} />)
    captured!.onClick!({ indexValue: 'Vulnérable' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'Vulnérable' })
  })

  // story 18-31 (AC5) — renfort de contraste : hors-sélection au retrait franc (35 % = suffixe '59',
  // était '40' = 25 %) ; l'actif reste pleine couleur. Présentation PARTAGÉE → vaut territoire + fiche.
  it('activeSelection : barre sélectionnée pleine couleur, autres atténuées (35 % = suffixe 59)', () => {
    render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} activeSelection={{ dim: 'redListCategory', value: 'Vulnérable' }} />)
    const selected = captured!.colors({ indexValue: 'Vulnérable', index: 0 }) as string
    const other = captured!.colors({ indexValue: 'Préoccupation mineure', index: 1 }) as string
    expect(other.endsWith('59')).toBe(true)
    expect(selected.endsWith('59')).toBe(false)
  })

  // Bug rapporté 2026-10-02 : au clic, la barre active repassait au vert de la rampe générique.
  // Le filtre met en valeur ou en retrait, il ne repeint jamais : chaque barre garde sa couleur LR.
  it('activeSelection : chaque barre garde sa couleur LR, l\'actif plein, le reste à 35 %', () => {
    render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} activeSelection={{ dim: 'redListCategory', value: 'Vulnérable' }} />)
    expect(captured!.colors({ indexValue: 'Vulnérable', index: 0 })).toBe(LR_COLORS.VU)
    expect(captured!.colors({ indexValue: 'Préoccupation mineure', index: 1 })).toBe(LR_COLORS.LC + '59')
  })

  // story 18-31 (AC5) — poids visuel : en mode filtré, liseré accentué (borderWidth>0) UNIQUEMENT
  // sur la catégorie active ; le hors-sélection a un bord transparent → l'actif domine à 2 catégories.
  it('activeSelection : liseré accentué sur l\'actif seul, transparent sur le hors-sélection', () => {
    render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} activeSelection={{ dim: 'redListCategory', value: 'Vulnérable' }} />)
    expect(captured!.borderWidth).toBeGreaterThan(0)
    expect(typeof captured!.borderColor).toBe('function')
    const selBorder = captured!.borderColor({ data: { indexValue: 'Vulnérable' } }) as string
    const otherBorder = captured!.borderColor({ data: { indexValue: 'Préoccupation mineure' } }) as string
    expect(selBorder).not.toBe('transparent')
    expect(otherBorder).toBe('transparent')
  })

  // Hors filtre : aucun liseré ajouté (comportement historique préservé, non-régression territoire).
  it('sans activeSelection : borderWidth 0 + borderColor objet (modifier darker historique)', () => {
    render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} />)
    expect(captured!.borderWidth).toBe(0)
    expect(typeof captured!.borderColor).toBe('object')
  })

  // 16-4 — tooltip standardisé via ChartTooltipContent
  const tipArg = { indexValue: 'Vulnérable', value: 5, color: '#2d5016' }

  it('tooltip rend label + value + action ssi filterable (16-4)', () => {
    render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Vulnérable')).toBeInTheDocument()
    expect(getByText(/Cliquez pour filtrer par statut de liste rouge/)).toBeInTheDocument()
  })

  it('tooltip sans onSelect → AUCUNE action (affordance gated — 16-4)', () => {
    render(<RedListBarPresentation data={FIXTURE} />)
    const { queryByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(queryByText(/Cliquez/)).not.toBeInTheDocument()
  })

  it('tooltip : badge "Filtré" quand catégorie sélectionnée (AC5)', () => {
    render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} activeSelection={{ dim: 'redListCategory', value: 'Vulnérable' }} />)
    const { getByText } = render(<>{captured!.tooltip!(tipArg)}</>)
    expect(getByText('Filtré')).toBeInTheDocument()
  })

  it('tooltip : pastille = couleur survol (AC2)', () => {
    render(<RedListBarPresentation data={FIXTURE} />)
    const { container } = render(<>{captured!.tooltip!({ ...tipArg, color: '#123456' })}</>)
    const dot = container.querySelector('.w-3.h-3') as HTMLElement
    expect(dot.style.backgroundColor).toBe('rgb(18, 52, 86)')
  })

  // Bug rapporté 2026-09-11 : la barre ne reprenait pas la palette LR officielle
  // (`LR_COLORS`/`iucnColors.ts`) utilisée partout ailleurs (Bump/Sankey/Chord/Marimekko),
  // mais une rampe générique par index (`useStableColors`) sans rapport avec la catégorie.
  describe('couleurs = palette LR officielle (LR_COLORS), pas une rampe générique par index', () => {
    it('associe chaque catégorie à SA couleur LR_COLORS, quel que soit l\'ordre/index des barres', () => {
      render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} />)
      const vulnerable = captured!.colors({ indexValue: 'Vulnérable', index: 0 }) as string
      const preoccupationMineure = captured!.colors({ indexValue: 'Préoccupation mineure', index: 1 }) as string
      expect(vulnerable).toBe('#f46d43') // LR_COLORS.VU
      expect(preoccupationMineure).toBe('#74c476') // LR_COLORS.LC
    })

    it('« Non applicable » → LR_COLORS.NA, « Non évalué » → LR_COLORS[\'Non évalué\']', () => {
      render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} />)
      expect(captured!.colors({ indexValue: 'Non applicable', index: 0 })).toBe('#cccccc')
      expect(captured!.colors({ indexValue: 'Non évalué', index: 1 })).toBe('#999999')
    })

    // Les deux variantes de genre issues des sources LR (cf. `lrMapping.ts` / `BumpStatutsLR.tsx`)
    // désignent la MÊME catégorie NT et doivent porter la MÊME couleur.
    it('« Quasi menacé » et « Quasi menacée » (variantes de genre) portent la même couleur NT', () => {
      render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} />)
      const masculin = captured!.colors({ indexValue: 'Quasi menacé', index: 0 })
      const feminin = captured!.colors({ indexValue: 'Quasi menacée', index: 1 })
      expect(masculin).toBe('#fdae61') // LR_COLORS.NT
      expect(feminin).toBe('#fdae61')
    })

    it('catégorie inconnue → repli LR_COLORS[\'Non évalué\'] (jamais de crash)', () => {
      render(<RedListBarPresentation data={FIXTURE} onSelect={vi.fn()} />)
      expect(captured!.colors({ indexValue: 'Zzz inconnu', index: 0 })).toBe('#999999')
    })
  })
  // backlog-mobile-6 (D7, D8, AC4) — capture 10 : libellés pivotés coupés, tracé écrasé.
  describe('axes lisibles (backlog-mobile-6)', () => {
    const DIX = [
      'Non évalué', 'Préoccupation mineure', 'Non applicable', 'Quasi menacée', 'Vulnérable',
      'Données insuffisantes', 'En danger critique', 'En danger', 'Disparue au niveau régional',
      "On ne sait pas si l'espèce n'est pas éteinte ou disparue",
    ].map((c, i) => ({ id: c, category: c, value: 600 - i * 50 }))

    it('AC4 : téléphone (450 px), 10 catégories → codes partout, à plat, RE et CR* rendus', () => {
      reglerTailleNivo({ width: 450, height: 256 })
      render(<RedListBarPresentation data={DIX} />)
      expect(captured!.axisBottom.tickRotation).toBe(0)
      expect(DIX.map(d => captured!.axisBottom.format(d.category)))
        .toEqual(['NE', 'LC', 'NA', 'NT', 'VU', 'DD', 'CR', 'EN', 'RE', 'CR*'])
    })

    it('AC4 : assez de place → libellés complets, jamais mélangés avec des codes', () => {
      reglerTailleNivo({ width: 1400, height: 360 })
      render(<RedListBarPresentation data={FIXTURE} />)
      expect(FIXTURE.map(d => captured!.axisBottom.format(d.category))).toEqual(['Vulnérable', 'Préoccupation mineure'])
    })

    it('D8 : marge basse 40 dans les trois modes de rendu, le tracé prend la hauteur du cadre', () => {
      for (const mode of ['dashboard', 'export-capture', 'export-fullscreen'] as const) {
        render(<ChartRenderProvider value={{ mode }}><RedListBarPresentation data={FIXTURE} /></ChartRenderProvider>)
        expect(captured!.margin.bottom).toBe(40)
      }
    })

    it('AC2/AC5 : valeurs espacées sur la hauteur rendue, avec séparateur, grille alignée', () => {
      reglerTailleNivo({ width: 450, height: 360 }) // fiche : 360 − 10 − 40 = 310 px
      render(<RedListBarPresentation data={[{ id: 'a', category: 'Vulnérable', value: 2400 }]} />)
      expect(captured!.axisLeft.tickValues).toEqual([0, 500, 1000, 1500, 2000])
      expect(captured!.axisLeft.format(1500)).toBe('1\u202f500')
      expect(captured!.gridYValues).toEqual([0, 500, 1000, 1500, 2000])
    })
  })

  // Story backlog-lr-badge-disparues-infobulle (AC6) : la barre d'une disparue porte la couleur de
  // la rampe, plus le gris « Non évalué » ; `CR*` (« Peut-être disparue ») se range entre CR et RE.
  it('AC6 : les disparues ont la couleur de la rampe, et `CR*` se range entre CR et RE', () => {
    const data = [
      { id: 'Disparue au niveau régional', category: 'Disparue au niveau régional', value: 1 },
      { id: 'Peut-être disparue', category: 'Peut-être disparue', value: 2 },
      { id: 'En danger critique', category: 'En danger critique', value: 3 },
    ]
    render(<RedListBarPresentation data={data} />)
    expect(captured!.colors({ indexValue: 'Disparue au niveau régional', index: 0 })).toBe(LR_COLORS.RE)
    expect(captured!.colors({ indexValue: 'Peut-être disparue', index: 1 })).toBe(LR_COLORS['CR*'])
    expect(captured!.colors({ indexValue: 'Disparue au niveau régional', index: 0 })).not.toBe(LR_COLORS['Non évalué'])
    expect(trierSelonOrdreUicn(data, (d) => d.category).map((d) => d.id))
      .toEqual(['En danger critique', 'Peut-être disparue', 'Disparue au niveau régional'])
  })
})
