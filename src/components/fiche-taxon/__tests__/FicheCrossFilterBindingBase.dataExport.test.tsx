// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'INTERACTION — export de données (CSV) « Exporter les données » côté fiche
 * (story 19-11, ADR-19-11 renverse ADR-19-07).
 *
 * « Prouvé par un clic » : on exerce le VRAI câblage `FicheCrossFilterBindingBase.chartActions` →
 * `ChartExportButton` PARTAGÉ → handler `exportChartToCSV` (le MÊME que le territoire, espionné).
 * Ce que ce spec verrouille :
 *   - l'entrée « Exporter les données » est RENDUE quand le flag fiche `chart_data_export` est ON
 *     (cascade `flagFicheDataExport`), ABSENTE quand OFF (défaut) — zéro option morte ;
 *   - le clic déclenche `exportChartToCSV(tableData, label, sujet)` où `tableData` est la MÊME
 *     projection `ChartTableData` que la Vue tableau (`buildFicheTableData`, source unique 19-3) ;
 *   - AUCUNE sérialisation CSV (`Blob`/`createObjectURL`/`text/csv`) n'est dupliquée hors
 *     `@/utils/chartDataExport` (unicité — le handler partagé territoire n'est jamais réécrit).
 *
 * `data_export` n'est PAS une `ChartCapability` (enum fermé inchangé, AC2) : la porte est la présence
 * du callback `onDataExport` (miroir territoire). Mode « données limitées » : le binding n'est jamais
 * monté (bascule `<DonneesLimitees>` en amont, FicheEspeceExplorable:289) ⇒ AC8 par construction.
 */
import React from 'react'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// Le binding appelle `useRouter()` (navigation clic topEspeces) — hors App Router ⇒ stub no-op.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

// Espionne le handler CSV PARTAGÉ (seul lieu de sérialisation — territoire = baseline, NON touché).
vi.mock('@/utils/chartDataExport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/chartDataExport')>()
  return { ...actual, exportChartToCSV: vi.fn() }
})

// Phéno mockée (Nivo indisponible en jsdom). `buildFicheTableData` lit les PROPS de l'élément (pas le
// rendu) ⇒ la projection table/CSV reste réelle malgré le mock visuel.
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: () => <div data-testid="pheno" />,
}))
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', () => ({
  default: () => <div data-testid="radial" />,
}))

import FicheCrossFilterBindingBase from '../FicheCrossFilterBindingBase'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { exportChartToCSV } from '@/utils/chartDataExport'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery', an_obs: 2023, mois_obs: 6, nb_obs: 300 },
]
const PHENO = [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }]
const ORDER = ['phenologie', 'radialBarPheno']
const VISIBLE = { phenologie: true, radialBarPheno: true }
const SUJET = "Loutre d'Europe"

function renderBinding(features: FicheFlagFeatures) {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
      <FicheCrossFilterBindingBase affichage={affichageFicheDeTest('espece')}
        filterable
        statsPheno={PHENO}
        features={features}
        subject={{ primaire: SUJET }}
        renderRangStat={() => null}
      />
    </FicheStoreProvider>,
  )
}

/** Ouvre le dropdown (chevron `Options d'export`) — fullscreen/table ON par défaut ⇒ chevron présent. */
function openMenu(card: ReturnType<typeof screen.getByTestId>) {
  fireEvent.click(within(card).getByLabelText("Options d'export"))
}

beforeEach(() => {
  vi.mocked(exportChartToCSV).mockClear()
})

describe('story 19-11 — entrée « Exporter les données » pilotée par le flag fiche', () => {
  it('flag ON (fiche.chart_data_export) ⇒ entrée RENDUE dans le menu partagé', () => {
    renderBinding({ fiche: { chart_data_export: true } })
    const card = screen.getByTestId('fiche-card-phenologie')
    openMenu(card)
    expect(within(card).getByText('Exporter les données')).toBeInTheDocument()
  })

  it('flag ON via global (chart_data_export) ⇒ entrée RENDUE (cascade niveau 2)', () => {
    renderBinding({ chart_data_export: true })
    const card = screen.getByTestId('fiche-card-phenologie')
    openMenu(card)
    expect(within(card).getByText('Exporter les données')).toBeInTheDocument()
  })

  it('flag OFF (défaut tenant vanilla) ⇒ entrée ABSENTE (zéro option morte)', () => {
    renderBinding({})
    const card = screen.getByTestId('fiche-card-phenologie')
    openMenu(card)
    expect(within(card).queryByText('Exporter les données')).toBeNull()
  })
})

describe('story 19-11 — clic ⇒ handler CSV partagé nourri de buildFicheTableData', () => {
  it('clic ⇒ exportChartToCSV(tableData, label, sujet) — MÊME matière que la Vue tableau', () => {
    renderBinding({ fiche: { chart_data_export: true } })
    const card = screen.getByTestId('fiche-card-phenologie')
    openMenu(card)
    fireEvent.click(within(card).getByText('Exporter les données'))

    expect(exportChartToCSV).toHaveBeenCalledTimes(1)
    const [data, title, sujet, filterDesc] = vi.mocked(exportChartToCSV).mock.calls[0]
    // arg0 = ChartTableData projeté par buildFicheTableData (headers + rows non vides).
    expect(Array.isArray(data.headers)).toBe(true)
    expect(data.headers.length).toBeGreaterThan(0)
    expect(Array.isArray(data.rows)).toBe(true)
    expect(data.rows.length).toBeGreaterThan(0)
    // arg1 = libellé de la visu (ficheVisuLabel) ; arg2 = sujet (taxon) ; arg3 = undefined (AC5).
    expect(title).toBe(ficheVisuLabel('phenologie'))
    expect(sujet).toBe(SUJET)
    expect(filterDesc).toBeUndefined()
  })
})

describe('story backlog-vue-tableau-1 — contrat de colonnes au site d’appel fiche (AC5)', () => {
  function exporter(key: string) {
    const card = screen.getByTestId(`fiche-card-${key}`)
    openMenu(card)
    fireEvent.click(within(card).getByText('Exporter les données'))
  }

  it('Phénologie : en-têtes du contrat (N° du mois, Mois, Nb d’observations), mois en toutes lettres', () => {
    renderBinding({ fiche: { chart_data_export: true } })
    exporter('phenologie')
    const [data] = vi.mocked(exportChartToCSV).mock.calls[0]
    expect(data.headers).toEqual(['N° du mois', 'Mois', "Nb d'observations"])
    expect(data.rows[0]).toEqual([1, 'Janvier', 0])
    expect(data.rows[4]).toEqual([5, 'Mai', 200])
    expect(data.rows).toHaveLength(12)
  })

  it('Phénologie et Phénologie (cadran) rendent la MÊME table (« Jan » du cadran ⇒ « Janvier »)', () => {
    renderBinding({ fiche: { chart_data_export: true } })
    exporter('phenologie')
    exporter('radialBarPheno')
    const [pheno] = vi.mocked(exportChartToCSV).mock.calls[0]
    const [cadran] = vi.mocked(exportChartToCSV).mock.calls[1]
    expect(cadran).toEqual(pheno)
  })
})

describe('story 19-11 — unicité de la sérialisation CSV (aucun handler dupliqué, AC13)', () => {
  function walk(dir: string): string[] {
    const out: string[] = []
    for (const entry of readdirSync(dir)) {
      if (entry === '__tests__') continue
      const p = join(dir, entry)
      if (statSync(p).isDirectory()) out.push(...walk(p))
      else if (/\.tsx?$/.test(entry)) out.push(p)
    }
    return out
  }

  // ⚠️ EXEMPTION DOCUMENTÉE (story 14-8) : `ficheRepartitionCsv.ts` sérialise un CSV `Blob`, mais
  // ce N'EST PAS le handler CSV PAR-GRAPHIQUE que cet invariant (19-11) protège. C'est un export d'un
  // GRAIN DISTINCT — la « répartition par territoire » agrégée servie par la modale de partage
  // (`DonneesTab` fiche-aware) — au grain `(type_territoire, code_zone)`, sans `cd_ref`. Il réutilise
  // la PRIMITIVE partagée `escapeCsvValue` (`@/utils/dataExport`), pas le handler `exportChartToCSV`.
  // L'unicité que 19-11 verrouille (« l'entrée `Exporter les données` d'une CARTE ne réécrit jamais
  // la sérialisation ») reste vraie : aucun binding de chart ne duplique `chartDataExport`.
  const ALLOWLIST = new Set(['src/lib/fiches/ficheRepartitionCsv.ts'])

  it('aucun fichier fiche ne réimplémente Blob/createObjectURL/text-csv (seul chartDataExport + l\'export agrégé 14-8)', () => {
    const roots = ['src/components/fiche-taxon', 'src/lib/fiches']
    const offenders: string[] = []
    // APPELS réels uniquement (paren / littéral mime) — pas les mentions en commentaire (ex. l'en-tête
    // de buildFicheTableData liste `URL.createObjectURL` en PROSE pour affirmer son ABSENCE, AC1).
    const SERIALIZATION = /new Blob\(|URL\.createObjectURL\(|['"]text\/csv/
    for (const root of roots) {
      for (const file of walk(root)) {
        if (ALLOWLIST.has(file.replace(/\\/g, '/'))) continue
        const src = readFileSync(file, 'utf8')
        if (SERIALIZATION.test(src)) offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })
})
