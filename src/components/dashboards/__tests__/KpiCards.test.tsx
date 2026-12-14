// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ────────────────────────────────────────────────
// Helpers factory
// ────────────────────────────────────────────────

const makeFilters = (overrides: Record<string, unknown> = {}) => ({
  selectedMois: null,
  anneeDebut: null,
  anneeFin: null,
  selectedGroupe: null,
  selectedGroup2: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedEspece: null,
  selectedAnnee: null,

  ...overrides,
})

// Mapping code réglementaire → regroupement `v_bdc_status` (story 20-5). Le helper
// `hasProtectionStatut` lit `'REGROUPEMENT TYPE (statuts)'` : sans ce mapping, tous les
// mocks seraient `undefined` → plus aucune espèce « protégée ».
const regroupementFor = (code: string): string => {
  if (code === 'PN' || code === 'PR') return 'Protection'
  if (code === 'DH' || code === 'DO') return 'Directives européennes'
  if (code.startsWith('LR')) return 'Liste rouge'
  if (code === 'ZDET') return 'ZNIEFF'
  return ''
}

const makeSpecies = (
  cdRef: string,
  listeRougeCode?: string,
  statutCodes: string[] = []
) => ({
  cdRef,
  nomValide: `Espèce ${cdRef}`,
  nomComplet: '',
  nomVern: `Vernaculaire ${cdRef}`,
  groupe: 'Oiseaux',
  group2: 'Passereaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Turdidae',
  listeRouge: listeRougeCode
    ? {
        'CD NOM (lists!rouges)': cdRef,
        'Code Statut': listeRougeCode,
        'Label Statut': listeRougeCode,
        'Lb Adm Tr': '',
        'Lb Type Statut': 'Liste rouge',
      }
    : undefined,
  statuts: statutCodes.map(code => ({
    'CD NOM (statuts)': cdRef,
    'CD TYPE STATUT (statuts)': code,
    'CODE STATUT (statuts)': 'PN',
    'LABEL STATUT (statuts)': 'Protection nationale',
    'LB TYPE STATUT (statuts)': code,
    'REGROUPEMENT TYPE (statuts)': regroupementFor(code),
  })),
  observations: [],
})

// ────────────────────────────────────────────────
// Données de test
// ────────────────────────────────────────────────

const mockSpeciesData = new Map([
  // CR — espèce en danger critique
  ['sp-01', makeSpecies('sp-01', 'CR', ['PN'])],
  // EN — en danger
  ['sp-02', makeSpecies('sp-02', 'EN')],
  // VU — vulnérable
  ['sp-03', makeSpecies('sp-03', 'VU', ['DO'])],
  // NT — quasi-menacé (ne doit PAS être compté comme menacé)
  ['sp-04', makeSpecies('sp-04', 'NT')],
  // LC — sans statut particulier
  ['sp-05', makeSpecies('sp-05', 'LC')],
  // Pas de liste rouge
  ['sp-06', makeSpecies('sp-06', undefined, ['PN'])],
  // LR uniquement → protégées = false
  ['sp-07', makeSpecies('sp-07', 'CR', ['LRN', 'LRR'])],
])

const mockObservations = [
  { 'Cd Ref': 'sp-01', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-02', 'Nb Obs': 3, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-03', 'Nb Obs': 7, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-01', 'Nb Obs': 2, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' }, // sp-01 déjà compté
]

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: mockObservations,
    phenologie: [],
    totalObs: 17,
    totalEsp: 3,
  }],
])

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: mockSpeciesData,
  filters: makeFilters(),
}

// ────────────────────────────────────────────────
// Mocks
// ────────────────────────────────────────────────

vi.mock('../../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

// ⚠️ Mock PARTIEL (`importOriginal`), jamais total. Story 28-3.3 : `buildKpiData` consomme
// désormais `sommeNbObs` du même module — un mock total le rendait `undefined` et faisait
// tomber les 23 tests de ce fichier d'un coup. Et le remplacer par un `vi.fn()` serait pire
// que de le laisser réel : « formate totalObs en nombre complet fr-FR » ne prouverait plus
// rien du calcul qu'il prétend vérifier. Seul `filterObservations` est simulé, parce que ce
// fichier teste ce que `buildKpiData` fait DE ses lignes filtrées, pas le filtrage lui-même.
vi.mock('../../../utils/filterUtils', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    filterObservations: vi.fn((_obs: unknown[], _sp: unknown, _f: unknown) => _obs),
  }
})

// Mocks Lucide pour éviter les erreurs SVG dans jsdom
// ⚠️ Les props utiles sont RECOPIÉES sur le `<span>` (story backlog-mobile-5) : sans elles, la
// taille, `shrink-0` et `aria-hidden` des icônes territoire seraient invérifiables ici.
type IconeMock = { size?: number; className?: string; 'aria-hidden'?: string }
const { icone } = vi.hoisted(() => ({
  icone: (testid: string) => function IconeMock(p: IconeMock) {
    return <span data-testid={testid} data-size={p.size} className={p.className} aria-hidden={p['aria-hidden']} />
  },
}))
vi.mock('lucide-react', () => ({
  Leaf: icone('icon-leaf'),
  AlertTriangle: icone('icon-alert'),
  Eye: icone('icon-eye'),
  Calendar: icone('icon-calendar'),
}))

// Pas de mock useChartRamp — les KpiCards utilisent la classe CSS text-gradient

// ────────────────────────────────────────────────
// Imports après les mocks
// ────────────────────────────────────────────────

import KpiCards, { buildKpiData, entreesTerritoire } from '../KpiCards'
import { phraseChiffre } from '@/components/kpi/ChiffresCompacts'
import { useAppStore } from '../../../store/useAppStore'
import { filterObservations } from '../../../utils/filterUtils'
import { ProvenanceProvider } from '@/components/ProvenanceProvider'
import { resolveProvenance } from '@/lib/provenance'

beforeEach(() => {
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  vi.mocked(filterObservations).mockImplementation(
    (_obs: unknown[], _sp: unknown, _f: unknown) => _obs as ReturnType<typeof filterObservations>
  )
})

// ────────────────────────────────────────────────
// Tests buildKpiData
// ────────────────────────────────────────────────

describe('buildKpiData', () => {
  const filters = makeFilters() as any
  const obs3 = [
    { 'Cd Ref': 'sp-01', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
    { 'Cd Ref': 'sp-02', 'Nb Obs': 3, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
    { 'Cd Ref': 'sp-01', 'Nb Obs': 2, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' }, // sp-01 déjà compté
  ]

  // Test 1 — totalEspeces : 3 obs avec 2 cd_ref distincts → 2
  it('calcule totalEspeces = nombre de cd_ref distincts', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(obs3 as any)
    const result = buildKpiData(obs3 as any, mockSpeciesData, filters)
    expect(result.totalEspeces).toBe(2) // sp-01 + sp-02
  })

  // Test 1b — [20-2] repli sous-espèce → espèce : SSES + ES même espèce → totalEspeces = 1
  it('replie sous-espèce + espèce sur cd_ref_sp pour le dénombrement (SSES + ES → 1)', () => {
    // sp-01 = espèce ES ; sp-01-sses = sous-espèce dont le cd_ref_sp pointe sp-01.
    const obsFold = [
      { 'Cd Ref': 'sp-01',      'Cd Ref Sp': 'sp-01', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-01-sses', 'Cd Ref Sp': 'sp-01', 'Nb Obs': 3, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsFold as any)
    const result = buildKpiData(obsFold as any, mockSpeciesData, filters)
    // Sans repli : 2 cd_ref distincts. Avec repli 20-2 : 1 seule espèce (cd_ref_sp = sp-01).
    expect(result.totalEspeces).toBe(1)
    // Divergence assumée (§Bornes 20-2) : nbMenacees lit le STATUT sur le cd_ref RÉEL —
    // sp-01 (CR) compté ; sp-01-sses absent de speciesData → ignoré. Reste 1.
    expect(result.nbMenacees).toBe(1)
  })

  // Test 1c — [20-2] fallback : sans 'Cd Ref Sp' (CSV statique), comptage inchangé (par cd_ref)
  it('sans Cd Ref Sp (fallback CSV), compte par cd_ref (comportement pré-20-2)', () => {
    const obsNoSp = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-02', 'Nb Obs': 3, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsNoSp as any)
    const result = buildKpiData(obsNoSp as any, mockSpeciesData, filters)
    expect(result.totalEspeces).toBe(2)
  })

  // Test 2 — totalObs : somme de Nb Obs
  it('calcule totalObs = somme de Nb Obs', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(obs3 as any)
    const result = buildKpiData(obs3 as any, mockSpeciesData, filters)
    expect(result.totalObs).toBe(10) // 5 + 3 + 2
  })

  // Test 3 — nbMenacees CR compté
  it('compte les espèces CR dans nbMenacees', () => {
    const obsWithCR = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsWithCR as any)
    const result = buildKpiData(obsWithCR as any, mockSpeciesData, filters)
    expect(result.nbMenacees).toBe(1) // sp-01 est CR
  })

  // Test 4 — nbMenacees EN compté
  it('compte les espèces EN dans nbMenacees', () => {
    const obsEN = [
      { 'Cd Ref': 'sp-02', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsEN as any)
    const result = buildKpiData(obsEN as any, mockSpeciesData, filters)
    expect(result.nbMenacees).toBe(1) // sp-02 est EN
  })

  // Test 5 — nbMenacees VU compté
  it('compte les espèces VU dans nbMenacees', () => {
    const obsVU = [
      { 'Cd Ref': 'sp-03', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsVU as any)
    const result = buildKpiData(obsVU as any, mockSpeciesData, filters)
    expect(result.nbMenacees).toBe(1) // sp-03 est VU
  })

  // Test 6 — NT non compté dans nbMenacees
  it('ne compte pas les espèces NT dans nbMenacees', () => {
    const obsNT = [
      { 'Cd Ref': 'sp-04', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsNT as any)
    const result = buildKpiData(obsNT as any, mockSpeciesData, filters)
    expect(result.nbMenacees).toBe(0) // sp-04 est NT → non menacée
  })

  // Test 7 — Espèce sans listeRouge non comptée
  it('ne compte pas les espèces sans listeRouge dans nbMenacees', () => {
    const obsNoLR = [
      { 'Cd Ref': 'sp-06', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsNoLR as any)
    const result = buildKpiData(obsNoLR as any, mockSpeciesData, filters)
    expect(result.nbMenacees).toBe(0) // sp-06 n'a pas de listeRouge
  })

  // Test 8 — pctMenacees : 1 menacée sur 4 espèces → 25%
  it('calcule pctMenacees correctement', () => {
    const obs4 = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // CR
      { 'Cd Ref': 'sp-04', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // NT
      { 'Cd Ref': 'sp-05', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // LC
      { 'Cd Ref': 'sp-06', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // no LR
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obs4 as any)
    const result = buildKpiData(obs4 as any, mockSpeciesData, filters)
    expect(result.totalEspeces).toBe(4)
    expect(result.nbMenacees).toBe(1) // sp-01 CR
    expect(result.pctMenacees).toBe(25) // Math.round(1/4*100)
  })

  // Test 9 — pctMenacees = 0 si totalEspeces = 0 (pas de division par zéro)
  it('retourne pctMenacees = 0 quand totalEspeces = 0', () => {
    vi.mocked(filterObservations).mockReturnValueOnce([] as any)
    const result = buildKpiData([] as any, mockSpeciesData, filters)
    expect(result.totalEspeces).toBe(0)
    expect(result.pctMenacees).toBe(0)
  })

  // Test 10 — nbProtegees : seul un statut de regroupement Protection (PN/PR) compte (story 20-5).
  it('compte les espèces avec statut Protection (PN) dans nbProtegees', () => {
    const obsPN = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // statuts: ['PN'] → Protection
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsPN as any)
    const result = buildKpiData(obsPN as any, mockSpeciesData, filters)
    expect(result.nbProtegees).toBe(1) // sp-01 a statut PN (regroupement Protection)
  })

  // Test 10bis — story 20-5 bug B : une directive (DO/DH) n'est PLUS comptée « protégée ».
  it('ne compte PAS une espèce dont le seul statut non-LR est une directive (DO)', () => {
    const obsDO = [
      { 'Cd Ref': 'sp-03', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // statuts: ['DO'] → Directives européennes
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsDO as any)
    const result = buildKpiData(obsDO as any, mockSpeciesData, filters)
    expect(result.nbProtegees).toBe(0) // sous l'ancienne logique « non-LR » → comptait à tort
  })

  // Test 11 — nbProtegees : statuts LR uniquement → non compté
  it('ne compte pas les espèces avec statuts LR uniquement dans nbProtegees', () => {
    const obsLR = [
      { 'Cd Ref': 'sp-07', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' }, // statuts: ['LRN', 'LRR']
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsLR as any)
    const result = buildKpiData(obsLR as any, mockSpeciesData, filters)
    expect(result.nbProtegees).toBe(0) // sp-07 n'a que des statuts LR*
  })

  // Test 12 — lastYear : max des An Obs
  it('retourne lastYear = max des An Obs', () => {
    vi.mocked(filterObservations).mockReturnValueOnce(obs3 as any)
    const result = buildKpiData(obs3 as any, mockSpeciesData, filters)
    expect(result.lastYear).toBe(2022) // max(2020, 2021, 2022)
  })

  // Test 13 — lastYear null si 0 observations filtrées
  it('retourne lastYear = null quand aucune observation filtrée', () => {
    vi.mocked(filterObservations).mockReturnValueOnce([] as any)
    const result = buildKpiData([] as any, mockSpeciesData, filters)
    expect(result.lastYear).toBeNull()
  })

  // Test 14 — Réactivité filtre : filterObservations appelé avec les bons arguments
  it('appelle filterObservations avec observations, speciesData et filters', () => {
    const obs = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 1, 'An Obs': 2020, 'Insee (Synthese!insee)': '80021' },
    ]
    const filteredObs = obs.filter(o => o['Cd Ref'] === 'sp-01')
    vi.mocked(filterObservations).mockReturnValueOnce(filteredObs as any)
    buildKpiData(obs as any, mockSpeciesData, filters)
    expect(filterObservations).toHaveBeenCalledWith(obs, mockSpeciesData, filters)
  })

  // Test 15 — Données vides → valeurs à zéro et lastYear null
  it('retourne valeurs neutres quand observations vides', () => {
    vi.mocked(filterObservations).mockReturnValueOnce([] as any)
    const result = buildKpiData([] as any, mockSpeciesData, filters)
    expect(result).toEqual({
      totalEspeces: 0,
      nbMenacees: 0,
      pctMenacees: 0,
      totalObs: 0,
      nbProtegees: 0,
      lastYear: null,
      lastMonth: null,
    })
  })

  // Test 15b — lastMonth calculé depuis les observations (champ Mois Obs)
  it('calcule lastMonth depuis les observations avec Mois Obs', () => {
    const obsWithMonth = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 5, 'An Obs': 2022, 'Mois Obs': 3, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-01', 'Nb Obs': 2, 'An Obs': 2022, 'Mois Obs': 9, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-02', 'Nb Obs': 1, 'An Obs': 2021, 'Mois Obs': 12, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsWithMonth as any)
    const result = buildKpiData(obsWithMonth as any, mockSpeciesData, filters)
    expect(result.lastYear).toBe(2022)
    expect(result.lastMonth).toBe(9) // max mois de l'année max (2022)
  })

  // Test 15c — lastMonth null quand Mois Obs absent (données legacy)
  it('retourne lastMonth null quand Mois Obs est absent', () => {
    const obsNoMonth = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 5, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(filterObservations).mockReturnValueOnce(obsNoMonth as any)
    const result = buildKpiData(obsNoMonth as any, mockSpeciesData, filters)
    expect(result.lastYear).toBe(2022)
    expect(result.lastMonth).toBeNull()
  })
})

// ────────────────────────────────────────────────
// Tests composant KpiCards
// ────────────────────────────────────────────────

describe('KpiCards (composant)', () => {
  // Test 16 — Render null si communeData null
  it('retourne null si communeData est null', () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)

    const { container } = render(<KpiCards codeZone="80021" />)
    expect(container.firstChild).toBeNull()
  })

  // Test 17 — Render null si commune non trouvée
  it('retourne null si codeZone inconnu dans communeData', () => {
    const { container } = render(<KpiCards codeZone="INCONNU" />)
    expect(container.firstChild).toBeNull()
  })

  // Test 18 — 4 icônes affichées quand données disponibles (Protégées fusionné avec Observations)
  it('affiche les 4 icônes KPI quand données disponibles', () => {
    render(<KpiCards codeZone="80021" />)
    expect(screen.getByTestId('icon-leaf')).toBeInTheDocument()
    expect(screen.getByTestId('icon-alert')).toBeInTheDocument()
    expect(screen.getByTestId('icon-eye')).toBeInTheDocument()
    expect(screen.getByTestId('icon-calendar')).toBeInTheDocument()
  })

  // Test 19 — totalObs affiché en nombre complet (pas de compact)
  it('formate totalObs en nombre complet fr-FR', () => {
    const bigObs = [
      { 'Cd Ref': 'sp-01', 'Nb Obs': 12345, 'An Obs': 2022, 'Insee (Synthese!insee)': '80021' },
    ]
    const bigCommuneData = new Map([
      ['80021', {
        nom: 'Amiens',
        observations: bigObs,
        phenologie: [],
        totalObs: 12345,
        totalEsp: 1,
      }],
    ])
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: bigCommuneData,
    } as ReturnType<typeof useAppStore>)
    vi.mocked(filterObservations).mockReturnValueOnce(bigObs as any)

    render(<KpiCards codeZone="80021" />)
    // Nombre complet avec séparateur de milliers fr-FR
    expect(screen.getByText((_, el) => el?.textContent === '12\u202f345' || el?.textContent === '12 345')).toBeInTheDocument()
  })

  // Test 20 — lastYear null → affiche '—'
  it('affiche "—" quand lastYear est null (aucune observation)', () => {
    vi.mocked(filterObservations).mockReturnValueOnce([] as any)
    render(<KpiCards codeZone="80021" />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

// ────────────────────────────────────────────────
// Story A5a (S4, AC1/AC6) — qualificatif DÉCLARÉ du compteur d'espèces
// ────────────────────────────────────────────────

describe('KpiCards — qualificatif du compteur d’espèces (story A5a)', () => {
  it('AC1 — sans provenance : libellé « Espèces » seul, aucun sous-libellé ajouté', () => {
    render(<KpiCards codeZone="80021" />)
    expect(screen.getByText('Espèces')).toBeInTheDocument()
    expect(screen.queryByText('tous règnes')).toBeNull()
  })

  it('AC6 — avec qualificatif : libellé inchangé, qualificatif en sous-libellé', () => {
    render(
      <ProvenanceProvider valeur={resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })}>
        <KpiCards codeZone="80021" />
      </ProvenanceProvider>,
    )
    expect(screen.getByText('Espèces')).toBeInTheDocument()
    expect(screen.getByText('tous règnes')).toBeInTheDocument()
  })

  it('⛔ KpiCards ne rend AUCUNE ligne de provenance (elle vit dans TerritoireKpiBandeau, sinon deux lignes en comparaison)', () => {
    render(
      <ProvenanceProvider valeur={resolveProvenance({ source: 'GBIF' })}>
        <KpiCards codeZone="80021" />
      </ProvenanceProvider>,
    )
    expect(screen.queryByTestId('provenance-ligne')).toBeNull()
  })
})

// ────────────────────────────────────────────────
// Story backlog-mobile-5 (D1, T3) — le territoire monte LA carte partagée, variant `fiche`
// ────────────────────────────────────────────────

describe('KpiCards — carte partagée avec les fiches espèce et taxon (backlog-mobile-5)', () => {
  it('AC1 · KpiCards.tsx ne déclare plus sa propre carte et importe celle de src/components/kpi', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const source = fs.readFileSync(path.join(process.cwd(), 'src/components/dashboards/KpiCards.tsx'), 'utf8')
    expect(source).not.toMatch(/function\s+KpiCard\b/)
    expect(source).toMatch(/from '@\/components\/kpi\/KpiCard'/)
  })

  it('D4 · rangée `flex flex-wrap gap-3`, cartes en moitié puis quart, sans `min-w-0`', () => {
    const { container } = render(<KpiCards codeZone="80021" />)
    const rangee = container.querySelector('.modern-card')!.firstElementChild!
    expect([...rangee.classList]).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'gap-3']))
    expect(rangee.className).not.toContain('gap-4')
    const cartes = [...rangee.children]
    expect(cartes).toHaveLength(4)
    for (const c of cartes) {
      expect([...c.classList]).toEqual(expect.arrayContaining(['flex-1', 'basis-[calc(50%-0.375rem)]', 'justify-start']))
      expect([...c.classList]).not.toContain('min-w-0')
    }
  })

  it('D2 · D4 · quatre valeurs `[data-kpi-valeur]` en `text-lg sm:text-2xl whitespace-nowrap`', () => {
    const { container } = render(<KpiCards codeZone="80021" />)
    const valeurs = [...container.querySelectorAll('[data-kpi-valeur]')]
    expect(valeurs).toHaveLength(4)
    for (const v of valeurs) {
      expect([...v.classList]).toEqual(expect.arrayContaining(['text-lg', 'sm:text-2xl', 'whitespace-nowrap']))
    }
  })

  it('D3 · icônes de 16 px, `shrink-0` et `aria-hidden` (elles n’en avaient pas)', () => {
    render(<KpiCards codeZone="80021" />)
    for (const id of ['icon-leaf', 'icon-alert', 'icon-eye', 'icon-calendar']) {
      const i = screen.getByTestId(id)
      expect(i.getAttribute('data-size')).toBe('16')
      expect(i.className).toContain('shrink-0')
      expect(i.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('D1 · sous-libellé en `text-gray-600` (le `gray-400` ne tenait pas 4,5:1 sur le verre)', () => {
    render(<KpiCards codeZone="80021" />)
    const sous = screen.getByText(/% des espèces$/)
    expect(sous.className).toContain('text-gray-600')
    expect(sous.className).not.toContain('text-gray-400')
  })

  it('D6 · libellés en casse de phrase, sans `uppercase`', () => {
    render(<KpiCards codeZone="80021" />)
    const libelle = screen.getByText('Menacées')
    expect(libelle.className).not.toContain('uppercase')
    expect(libelle.className).toContain('leading-tight')
  })
})

// ────────────────────────────────────────────────
// Story backlog-bandeau-8 (D8-1, D8-3, AC1, AC2) — la forme compacte du bandeau latéral
// ────────────────────────────────────────────────

describe('KpiCards — forme compacte du bandeau latéral (backlog-bandeau-8)', () => {
  const FINE = String.fromCharCode(0x202f)

  it('AC1 · sans la prop, le HTML est celui de `dansLeBandeauLateral={false}`, sans grille compacte', () => {
    const sans = render(<KpiCards codeZone="80021" />).container.innerHTML
    const faux = render(<KpiCards codeZone="80021" dansLeBandeauLateral={false} />).container.innerHTML
    expect(faux).toBe(sans)
    expect(sans).not.toContain('data-kpi-compact')
    expect(sans).not.toContain('/bandeau')
  })

  it('AC2 · avec la prop : la forme d’aujourd’hui enveloppée, la grille compacte en plus, rembourrage du bandeau latéral', () => {
    const { container } = render(<KpiCards codeZone="80021" dansLeBandeauLateral />)
    const carte = container.firstElementChild as HTMLElement
    expect(carte.className).toContain('modern-card')
    expect(carte.className).toContain('@max-md/bandeau:p-3')
    expect(carte.className).toContain('has-[[data-bulle-chiffre]]:transition-none')
    expect(carte.className).not.toContain('pt-10')
    const enveloppe = carte.firstElementChild as HTMLElement
    expect(enveloppe.className).toBe('@max-md/bandeau:hidden')
    expect(enveloppe.querySelectorAll('[data-kpi-valeur]')).toHaveLength(4)
    expect(carte.querySelector('[data-kpi-compact]')).toBeTruthy()
    // 3 espèces (CR, EN, VU), 17 observations, une protégée, dernière année 2023 sans mois.
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '3EspècesEspèces : 3',
      '3MenacéesMenacées : 3 (100% des espèces)',
      '17Obs.Observations : 17 (1 protégées)',
      '2023Dernière obs.Dernière observation : 2023',
    ])
  })

  it('D8-6 · le badge rendu laisse une bande en tête de carte compacte, et seulement lui', () => {
    const { container } = render(<KpiCards codeZone="80021" dansLeBandeauLateral coinOccupe />)
    expect((container.firstElementChild as HTMLElement).className).toContain('@max-md/bandeau:pt-10')
  })

  it('D8-3 · les entrées : format court, libellés courts et complets, précisions de la carte d’aujourd’hui', () => {
    const kpi = { totalEspeces: 12_380, nbMenacees: 28, pctMenacees: 23, totalObs: 672, nbProtegees: 58, lastYear: 2026, lastMonth: 8 }
    const entrees = entreesTerritoire(kpi, { libelle: 'Espèces', qualificatif: 'tous règnes' })
    expect(entrees.map((e) => [e.valeur.court, e.libelleCourt])).toEqual([
      [`12,3${FINE}k`, 'Espèces'],
      ['28', 'Menacées'],
      ['672', 'Obs.'],
      ['08/26', 'Dernière obs.'],
    ])
    expect(entrees.map(phraseChiffre)).toEqual([
      `Espèces : 12${FINE}380 (tous règnes)`,
      'Menacées : 28 (23% des espèces)',
      'Observations : 672 (58 protégées)',
      'Dernière observation : août 2026',
    ])
    // Sans provenance, sans mois, sans observation.
    const sansMois = entreesTerritoire({ ...kpi, lastMonth: null }, { libelle: 'Espèces', qualificatif: null })
    expect(phraseChiffre(sansMois[0])).toBe(`Espèces : 12${FINE}380`)
    expect(sansMois[3].valeur).toEqual({ court: '2026', exact: '2026' })
    expect(entreesTerritoire({ ...kpi, lastYear: null, lastMonth: null }, { libelle: 'Espèces', qualificatif: null })[3].valeur).toEqual({ court: '—', exact: 'Aucune observation' })
  })
})
