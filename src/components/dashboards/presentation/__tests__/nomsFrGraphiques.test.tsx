// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Série `backlog-noms-fr`, story 4 (lot A) : les graphiques nomment un taxon en FRANÇAIS.
 *
 * Une famille de graphiques par bloc. Pour chacune, trois verrous :
 *  - D4-1 : le libellé POSÉ (nœud, série, légende, axe, début/fin) dit le nom français seul
 *    (« Oiseaux » pour *Aves*, « Piéridés » pour *Pieridae*), un nom absent du fichier reste latin ;
 *  - D-N11 : l'INFOBULLE met le français en titre, le latin en surtitre (italique pour une espèce,
 *    romain pour un rang supra, D-N10) ;
 *  - D-N2 : la valeur que pose un clic (filtre, drill) reste LATINE. C'est le zèle à craindre :
 *    traduire un `id` casserait les filtres et les liens partagés sans qu'aucun rendu ne rougisse.
 *
 * Les composants Nivo sont remplacés par des captures de props : on lit ce que la présentation
 * leur remet, sans moteur de rendu.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

vi.mock('@/components/NoDataAnimation', () => ({
  default: ({ message }: { message: string }) => <div data-testid="no-data">{message}</div>,
}))
vi.mock('@/hooks/useChartRamp', () => ({ useChartRamp: () => ['#111111', '#222222', '#333333'] }))
vi.mock('@/hooks/useStableColors', () => ({
  useStableColors: (items: string[]) => items.map((_, i) => ['#111111', '#222222', '#333333'][i] ?? '#999999'),
}))

// `vi.hoisted` : les fabriques de `vi.mock` sont remontées en tête de fichier, avant toute déclaration.
const { captures, capture } = vi.hoisted(() => {
  // Props Nivo capturées, lues par champ.
  const captures: Record<string, any> = {}
  const capture = (nom: string) => (props: any) => { captures[nom] = props; return null }
  return { captures, capture }
})

vi.mock('@nivo/core', async (orig) => ({
  ...(await orig<typeof import('@nivo/core')>()),
  ResponsiveWrapper: (await import('@/test/nivoTaille')).ResponsiveWrapperFactice,
}))
vi.mock('@nivo/sankey', () => ({ ResponsiveSankey: capture('sankey') }))
vi.mock('@nivo/bump', () => ({ ResponsiveBump: capture('bump'), ResponsiveAreaBump: capture('areaBump') }))
vi.mock('@nivo/circle-packing', () => ({ ResponsiveCirclePacking: capture('bulles') }))
vi.mock('@nivo/pie', () => ({ ResponsivePie: capture('camembert') }))
vi.mock('@nivo/heatmap', () => ({ ResponsiveHeatMap: capture('heatmap') }))
vi.mock('@nivo/stream', () => ({ ResponsiveStream: capture('stream') }))
vi.mock('@nivo/bar', () => ({ Bar: capture('barres'), ResponsiveBar: capture('topEspeces') }))
vi.mock('@nivo/marimekko', () => ({ ResponsiveMarimekko: capture('marimekko') }))
vi.mock('@nivo/radar', () => ({ ResponsiveRadar: capture('radar') }))
vi.mock('@nivo/sunburst', () => ({ ResponsiveSunburst: capture('sunburst') }))

import SankeyPresentation from '../SankeyPresentation'
import BumpFamillesPresentation from '../BumpFamillesPresentation'
import AreaBumpFamillesPresentation from '../AreaBumpFamillesPresentation'
import GroupBubblePresentation from '../GroupBubblePresentation'
import PieGroupesPresentation from '../PieGroupesPresentation'
import HeatmapMoisGroupePresentation from '../HeatmapMoisGroupePresentation'
import GroupsEvolutionStreamPresentation from '../GroupsEvolutionStreamPresentation'
import ObservationsAnnuellesBarPresentation from '../ObservationsAnnuellesBarPresentation'
import RichesseAnnuelleBarPresentation from '../RichesseAnnuelleBarPresentation'
import TopEspecesBarPresentation from '../TopEspecesBarPresentation'
import MarimekkoGroupesStatutsPresentation from '../MarimekkoGroupesStatutsPresentation'
import RadarComparaisonPresentation from '../RadarComparaisonPresentation'
import SunburstTaxonomiquePresentation from '../SunburstTaxonomiquePresentation'
import type { MarimekkoEntry } from '@/lib/charts/construire/marimekko'

/** Le surtitre de l'infobulle standard (`ChartTooltipContent`), ou `null`. */
const surtitre = () => screen.queryByTestId('chart-tooltip-surtitre')

beforeEach(() => {
  for (const k of Object.keys(captures)) delete captures[k]
})

describe('Sankey : nœuds, infobulles, clic', () => {
  const nodes = [{ id: 'Aves' }, { id: 'Succineidae' }, { id: 'VU' }]
  const links = [{ source: 'Aves', target: 'VU', value: 3 }, { source: 'Succineidae', target: 'VU', value: 1 }]

  it('libellé posé : « Oiseaux » ; une famille absente du fichier et une catégorie LR restent telles quelles', () => {
    render(<SankeyPresentation nodes={nodes} links={links} />)
    expect(captures.sankey.label({ id: 'Aves' })).toBe('Oiseaux')
    expect(captures.sankey.label({ id: 'Succineidae' })).toBe('Succineidae')
    expect(captures.sankey.label({ id: 'VU' })).toBe('VU')
  })

  it('infobulle de lien : « Oiseaux → VU », « Aves » en surtitre ; le clic pose le latin', () => {
    const onSelect = vi.fn()
    render(<SankeyPresentation nodes={nodes} links={links} onSelect={onSelect} />)
    const lien = { source: { id: 'Aves', color: '#111' }, target: { id: 'VU' }, value: 3 }
    render(captures.sankey.linkTooltip({ link: lien }))
    expect(screen.getByText('Oiseaux → VU')).toBeInTheDocument()
    expect(surtitre()?.textContent).toBe('Aves')
    captures.sankey.onClick({ id: 'Aves', color: '#111', value: 3, sourceLinks: [] })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'groupe', value: 'Aves' })
  })
})

describe('Familles au fil des années (bump, area bump)', () => {
  const series = [
    { id: 'Pieridae', data: [{ x: 2019, y: 1 }, { x: 2020, y: 1 }, { x: 2021, y: 2 }] },
    { id: 'Succineidae', data: [{ x: 2019, y: 2 }, { x: 2020, y: 2 }, { x: 2021, y: 1 }] },
  ]

  it('bump : la légende posée dit « Piéridés » ; le clic d\'une ligne pose « Pieridae »', () => {
    const onSelect = vi.fn()
    render(<BumpFamillesPresentation series={series} onSelect={onSelect} />)
    expect(screen.getByText(/Piéridés/)).toBeInTheDocument()
    expect(screen.queryByText(/Pieridae/)).toBeNull()
    expect(screen.getByText(/Succineidae/)).toBeInTheDocument()
    captures.bump.onClick({ id: 'Pieridae', color: '#111' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'famille', value: 'Pieridae' })
  })

  it('area bump : libellés de début et de fin en français, infobulle « Piéridés » sur « Pieridae »', () => {
    const areaSeries = series.map((s) => ({ id: s.id, data: s.data.map((d) => ({ x: d.x, y: d.y * 10 })) }))
    render(<AreaBumpFamillesPresentation series={areaSeries} />)
    expect(captures.areaBump.startLabel({ id: 'Pieridae' })).toBe('Piéridés')
    expect(captures.areaBump.endLabel({ id: 'Succineidae' })).toBe('Succineidae')
    render(captures.areaBump.tooltip({ serie: { id: 'Pieridae', color: '#111' } }))
    expect(screen.getByText('Piéridés')).toBeInTheDocument()
    expect(surtitre()?.textContent).toBe('Pieridae')
    expect(surtitre()?.className).not.toContain('italic')
  })
})

describe('Graphiques à niveau de drill (bulles, camembert, heatmap, stream, barres annuelles)', () => {
  it('bulles : « Papillons » posé, un groupe INPN tel quel ; le clic pose « Lepidoptera »', () => {
    const onSelect = vi.fn()
    const bubbles = [{ id: 'Lepidoptera', value: 9 }, { id: 'Oiseaux', value: 4 }]
    render(<GroupBubblePresentation bubbles={bubbles} colorKey="ordre" levelLabel="ordre" selectDim="ordre" onSelect={onSelect} />)
    expect(captures.bulles.label({ id: 'Lepidoptera' })).toBe('Papillons')
    expect(captures.bulles.label({ id: 'Oiseaux' })).toBe('Oiseaux')
    captures.bulles.onClick({ id: 'Lepidoptera', value: 9, color: '#111' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'ordre', value: 'Lepidoptera' })
  })

  it('camembert : libellé du secteur en français, `id` latin ; infobulle avec le latin en surtitre', () => {
    const onSelect = vi.fn()
    render(
      <PieGroupesPresentation
        data={[{ id: 'Lepidoptera', value: 60 }, { id: 'Oiseaux', value: 40 }]}
        colorKey="ordre" levelLabel="ordre" selectDim="ordre" onSelect={onSelect}
      />,
    )
    const secteur = captures.camembert.data.find((d: { id: string }) => d.id === 'Lepidoptera')
    expect(secteur.label).toBe('Papillons')
    render(captures.camembert.tooltip({ datum: { ...secteur, color: '#111' } }))
    expect(screen.getByText('Papillons')).toBeInTheDocument()
    expect(surtitre()?.textContent).toBe('Lepidoptera')
    captures.camembert.onClick({ ...secteur, color: '#111' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'ordre', value: 'Lepidoptera' })
  })

  it('heatmap : l\'axe des lignes nomme « Oiseaux » (la ligne reste « Aves »)', () => {
    const rows = [{ id: 'Aves', data: [{ x: 'Mai', y: 1, rawY: 3 }] }]
    render(<HeatmapMoisGroupePresentation rows={rows} />)
    expect(captures.heatmap.data[0].id).toBe('Aves')
    expect(captures.heatmap.axisLeft.format('Aves')).toBe('Oiseaux')
    expect(captures.heatmap.axisLeft.format('Succineidae')).toBe('Succineidae')
  })

  it('stream : la légende et l\'infobulle disent « Oiseaux » ; le clic de légende pose « Aves »', () => {
    const onSelectGroupe = vi.fn()
    render(
      <GroupsEvolutionStreamPresentation
        data={[{ Aves: 3, Insecta: 2 }, { Aves: 4, Insecta: 1 }]}
        keys={['Aves', 'Insecta']}
        years={[2020, 2021]}
        colorKey="classe"
        onSelectGroupe={onSelectGroupe}
      />,
    )
    expect(captures.stream.label({ id: 'Aves' })).toBe('Oiseaux')
    expect(captures.stream.label({ id: 'Insecta' })).toBe('Insectes')
    captures.stream.legends[0].onClick({ id: 'Aves', color: '#111' })
    expect(onSelectGroupe).toHaveBeenCalledWith({ dim: 'group2', value: 'Aves' })
  })

  it.each([
    ['observations annuelles', ObservationsAnnuellesBarPresentation],
    ['richesse annuelle', RichesseAnnuelleBarPresentation],
  ] as const)('%s : légende « Oiseaux », infobulle sur « Aves » ; le clic de légende pose « Aves »', (_nom, Presentation) => {
    const onSelect = vi.fn()
    render(
      <Presentation
        data={[{ year: '2020', Aves: 3, Insecta: 2 }, { year: '2021', Aves: 4, Insecta: 1 }]}
        keys={['Aves', 'Insecta']}
        legendDim="classe"
        onSelect={onSelect}
      />,
    )
    expect(captures.barres.legendLabel({ id: 'Aves' })).toBe('Oiseaux')
    expect(captures.barres.legendLabel({ id: 'Succineidae' })).toBe('Succineidae')
    render(captures.barres.tooltip({ id: 'Aves', value: 3, color: '#111', data: { year: '2020' } }))
    expect(screen.getByText('Oiseaux')).toBeInTheDocument()
    expect(surtitre()?.textContent).toBe('Aves')
    captures.barres.legends[0].onClick({ id: 'Aves', color: '#111' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'classe', value: 'Aves' })
  })
})

describe('Top espèces : le nom de l\'espèce, jamais la liste `nom_vern` brute', () => {
  const bars = [
    { cdRef: '54383', nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nomValide: 'Gonepteryx rhamni', groupe: 'Papillons', nbObs: 12 },
    { cdRef: '999', nomVern: 'Xus yus', nomValide: 'Xus yus', groupe: 'Papillons', nbObs: 3 },
  ]

  it('axe : « Citron » ; une espèce sans nom français : son latin', () => {
    render(<TopEspecesBarPresentation bars={bars} />)
    const especes = captures.topEspeces.data.map((d: { nomAxe: string }) => d.nomAxe)
    expect(especes).toContain('Citron')
    expect(especes).toContain('Xus yus')
    expect(especes.join(' ')).not.toContain('Limon')
  })

  it('infobulle : « Citron » en titre, « Gonepteryx rhamni » en surtitre italique ; sans nom : le latin seul, en italique', () => {
    render(<TopEspecesBarPresentation bars={bars} />)
    const [xus, citron] = captures.topEspeces.data
    const vue = render(captures.topEspeces.tooltip({ data: citron, color: '#111' }))
    expect(vue.getByText('Citron')).toBeInTheDocument()
    expect(vue.getByTestId('chart-tooltip-surtitre').textContent).toBe('Gonepteryx rhamni')
    expect(vue.getByTestId('chart-tooltip-surtitre').className).toContain('italic')
    vue.unmount()
    const sansNom = render(captures.topEspeces.tooltip({ data: xus, color: '#111' }))
    expect(sansNom.getByText('Xus yus').className).toContain('italic')
    expect(sansNom.queryByTestId('chart-tooltip-surtitre')).toBeNull()
  })

  it('le clic porte la barre (son `cdRef`), jamais le nom affiché', () => {
    const onSelect = vi.fn()
    render(<TopEspecesBarPresentation bars={bars} onSelect={onSelect} />)
    captures.topEspeces.onClick({ data: { cdRef: '54383' }, color: '#111' })
    expect(onSelect).toHaveBeenCalledWith(bars[0])
  })
})

describe('Marimekko : colonne nommée en français, geste latin', () => {
  const vide = { EX: 0, EW: 0, RE: 0, 'CR*': 0, CR: 0, EN: 0, VU: 0, NT: 0, LC: 0, DD: 0, NA: 0, 'Non évalué': 0 }
  const data: MarimekkoEntry[] = [{ id: 'Aves', thickness: 4, ...vide, VU: 1, LC: 3 }]

  it('infobulle « Oiseaux : VU », « Aves » en surtitre ; le clic pose (« Aves », « VU »)', () => {
    const onSelect = vi.fn()
    render(<MarimekkoGroupesStatutsPresentation data={data} motAction="classe" onSelect={onSelect} />)
    const bar = { id: 'VU', color: '#111', datum: { id: 'Aves', value: 4, data: data[0] } }
    const Infobulle = captures.marimekko.tooltip
    render(<Infobulle bar={bar} />)
    expect(screen.getByText('Oiseaux : VU')).toBeInTheDocument()
    expect(surtitre()?.textContent).toBe('Aves')
    captures.marimekko.onClick(bar)
    expect(onSelect).toHaveBeenCalledWith('Aves', 'VU')
  })
})

describe('Radar de la fiche : séries de familles', () => {
  it('la légende nomme « Piéridés », la clé de série reste « Pieridae »', () => {
    render(
      <RadarComparaisonPresentation
        data={[{ axe: 'nb_obs', Pieridae: 100, Succineidae: 50 }]}
        keys={['Pieridae', 'Succineidae']}
        axisLabels={{ nb_obs: 'Abondance' }}
        colors={['#111', '#222']}
        rawValuesByKey={{ Pieridae: { nb_obs: 10 }, Succineidae: { nb_obs: 5 } }}
        enableLegend
      />,
    )
    expect(captures.radar.keys).toEqual(['Pieridae', 'Succineidae'])
    expect(captures.radar.legends[0].data).toEqual([
      { id: 'Pieridae', label: 'Piéridés' },
      { id: 'Succineidae', label: 'Succineidae' },
    ])
  })
})

describe('Sunburst de la fiche : feuille espèce', () => {
  it('infobulle d\'une feuille : « Citron », latin en surtitre italique ; un ordre : « Papillons », latin romain', () => {
    const data = {
      id: 'root', level: 'root',
      children: [{ id: 'Lepidoptera', level: 'ordre', children: [
        { id: 'Gonepteryx rhamni|Pieridae|Lepidoptera|#54383', level: 'espece', value: 3, nomVern: 'Citron (Le), Limon (Le)' },
      ] }],
    }
    render(<SunburstTaxonomiquePresentation data={data} />)
    const Infobulle = captures.sunburst.tooltip
    const feuille = render(<Infobulle id={data.children[0].children[0].id} value={3} color="#111" data={data.children[0].children[0]} />)
    expect(feuille.getByText('Citron')).toBeInTheDocument()
    expect(feuille.getByTestId('chart-tooltip-surtitre').textContent).toBe('Gonepteryx rhamni')
    expect(feuille.getByTestId('chart-tooltip-surtitre').className).toContain('italic')
    feuille.unmount()
    const ordre = render(<Infobulle id="Lepidoptera" value={3} color="#111" data={data.children[0]} />)
    expect(ordre.getByText('Papillons')).toBeInTheDocument()
    expect(ordre.getByTestId('chart-tooltip-surtitre').className).not.toContain('italic')
  })
})
