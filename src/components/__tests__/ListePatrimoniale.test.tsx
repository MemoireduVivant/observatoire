// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DEFINITION_PATRIMONIALE_DEFAUT, estPatrimoniale, type DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { hasProtectionStatut } from '@/lib/statutProtection'
import type { Statut } from '@/types'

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

// Mapping code réglementaire → regroupement `v_bdc_status` (story 20-5). `hasProtectionStatut`
// lit `'REGROUPEMENT TYPE (statuts)'` — sans ce mapping, plus aucune espèce protégée.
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
  statutCodes: string[] = [],
  nomVern = '',
  group2 = 'Passereaux'
) => ({
  cdRef,
  nomValide: `Espèce ${cdRef}`,
  nomComplet: `Espèce ${cdRef} L.`,
  nomVern: nomVern || `Vernaculaire ${cdRef}`,
  groupe: 'Oiseaux',
  group2,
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
    'CODE STATUT (statuts)': code,
    'LABEL STATUT (statuts)': code,
    'LB TYPE STATUT (statuts)': code,
    'REGROUPEMENT TYPE (statuts)': regroupementFor(code),
  })),
  observations: [],
})


/**
 * Story `backlog-patrimoniale-definition-instance` : le verdict `patrimoniale` est tranché par
 * `joinSpeciesData`. Les fixtures fabriquées à la main le reçoivent ici, par la même règle, avec
 * la définition par défaut de l'instance (ou celle que le test passe).
 */
function verdicts<T extends { listeRouge?: { 'Code Statut': string }; statuts: Statut[] }>(
  map: Map<string, T>,
  def: DefinitionPatrimoniale = DEFINITION_PATRIMONIALE_DEFAUT
): Map<string, T & { patrimoniale: boolean }> {
  return new Map(
    [...map].map(([k, sp]) => [
      k,
      { ...sp, patrimoniale: estPatrimoniale({ lrCode: sp.listeRouge?.['Code Statut'], protegee: hasProtectionStatut(sp.statuts) }, def) },
    ])
  )
}

// ────────────────────────────────────────────────
// Données de test
// ────────────────────────────────────────────────

const mockSpeciesData = new Map([
  // CR — patrimoniale LR + protégée PN
  ['sp-CR', makeSpecies('sp-CR', 'CR', ['PN'], 'Espèce CR vern', 'Oiseaux')],
  // EN — patrimoniale LR, non protégée
  ['sp-EN', makeSpecies('sp-EN', 'EN', [], 'Espèce EN vern')],
  // VU — patrimoniale LR, non protégée
  ['sp-VU', makeSpecies('sp-VU', 'VU', [], 'Espèce VU vern')],
  // NT — patrimoniale LR, non protégée
  ['sp-NT', makeSpecies('sp-NT', 'NT', [], 'Espèce NT vern')],
  // DD — non protégée : hors de la définition par défaut (D-LR3)
  ['sp-DD', makeSpecies('sp-DD', 'DD', [], 'Espèce DD vern')],
  // LC — non patrimoniale (doit être exclue)
  ['sp-LC', makeSpecies('sp-LC', 'LC')],
  // Protégée sans LR — incluse (isProtected=true, statutLR=null)
  ['sp-PN', makeSpecies('sp-PN', undefined, ['PN'], 'Espèce PN vern')],
  // Story 20-4 — LC protégée : incluse via isProtected (PAS via membership LR),
  // rang de sévérité 4 → doit s'ordonner APRÈS les menacées et AVANT la NA.
  ['sp-LCp', makeSpecies('sp-LCp', 'LC', ['PN'], 'Espèce LCp vern', 'Oiseaux')],
  // Story 20-4 — NA protégée : incluse via isProtected, rang de sévérité 6 → APRÈS la LC.
  ['sp-NAp', makeSpecies('sp-NAp', 'NA', ['PN'], 'Espèce NAp vern', 'Oiseaux')],
  // Statuts LR uniquement → non protégée
  ['sp-LR', makeSpecies('sp-LR', 'CR', ['LRN', 'LRR'])],
  // Sans LR et sans statut réglementaire → exclue
  ['sp-NONE', makeSpecies('sp-NONE')],
])

const mockObservations = [
  { 'Cd Ref': 'sp-CR', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-CR', 'Nb Obs': 3, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-EN', 'Nb Obs': 2, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-VU', 'Nb Obs': 10, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-NT', 'Nb Obs': 1, 'An Obs': 2019, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-DD', 'Nb Obs': 4, 'An Obs': 2018, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-LC', 'Nb Obs': 8, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-PN', 'Nb Obs': 6, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-LCp', 'Nb Obs': 7, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-NAp', 'Nb Obs': 9, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-LR', 'Nb Obs': 2, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
  { 'Cd Ref': 'sp-NONE', 'Nb Obs': 1, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
]

const mockCommuneData = new Map([
  ['80021', {
    nom: 'Amiens',
    observations: mockObservations,
    phenologie: [],
    totalObs: 42,
    totalEsp: 10,
  }],
])

const mockApplyFilterEvent = vi.fn()

const defaultStoreState = {
  communeData: mockCommuneData,
  speciesData: verdicts(mockSpeciesData),
  filters: makeFilters(),
  applyFilterEvent: mockApplyFilterEvent,
}

// ────────────────────────────────────────────────
// Mocks
// ────────────────────────────────────────────────

vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => defaultStoreState),
}))

// filterObservations retourne toutes les obs par défaut (identité)
vi.mock('../../utils/filterUtils', () => ({
  filterObservations: vi.fn((obs: unknown[]) => obs),
}))

vi.mock('../NoDataAnimation', () => ({
  default: ({ message, portee }: { message: string; portee?: string }) => (
    <div data-testid="no-data" data-portee={portee ?? ''}>{message}</div>
  ),
}))

vi.mock('lucide-react', () => ({
  Shield: ({ size }: { size: number }) => (
    <span data-testid="icon-shield" data-size={size} />
  ),
  MousePointerClick: ({ size }: { size: number }) => (
    <span data-testid="icon-mouse-pointer" data-size={size} />
  ),
  FileText: ({ size }: { size?: number }) => (
    <span data-testid="icon-file-text" data-size={size} />
  ),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: { href: string; children: React.ReactNode; onClick?: (e: React.MouseEvent) => void } & Record<string, unknown>) => (
    <a href={href} onClick={onClick} {...rest}>{children}</a>
  ),
}))

// ────────────────────────────────────────────────
// Import après mocks
// ────────────────────────────────────────────────

import ListePatrimoniale from '../ListePatrimoniale'
import { useAppStore } from '../../store/useAppStore'
import { filterObservations } from '../../utils/filterUtils'
import { LR_DASHBOARD_RAMP } from '../../lib/iucnColors'

beforeEach(() => {
  mockApplyFilterEvent.mockClear()
  vi.mocked(useAppStore).mockReturnValue(defaultStoreState as ReturnType<typeof useAppStore>)
  vi.mocked(filterObservations).mockImplementation((obs: unknown[]) => obs as ReturnType<typeof filterObservations>)
})

// ────────────────────────────────────────────────
// Tests
// ────────────────────────────────────────────────

describe('ListePatrimoniale', () => {
  // Test 1 — Null guard communeData null
  it('affiche NoDataAnimation si communeData est null', () => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: null,
    } as ReturnType<typeof useAppStore>)
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
    expect(screen.getByText('Aucune espèce patrimoniale identifiée')).toBeInTheDocument()
  })

  // Test 2 — Null guard commune non trouvée
  it('affiche NoDataAnimation si codeZone inconnu dans communeData', () => {
    render(<ListePatrimoniale codeZone="INCONNU" />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
  })

  // Test 3 — Espèce LC exclue
  it("n'affiche pas les espèces LC", () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.queryByText('Vernaculaire sp-LC')).not.toBeInTheDocument()
  })

  // Test 4 — Espèce CR incluse
  it('affiche les espèces CR', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText('Espèce CR vern')).toBeInTheDocument()
  })

  // Test 5 — Espèce EN incluse
  it('affiche les espèces EN', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText('Espèce EN vern')).toBeInTheDocument()
  })

  // Test 6 — Espèce VU incluse
  it('affiche les espèces VU', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText('Espèce VU vern')).toBeInTheDocument()
  })

  // Test 7 — Espèce NT incluse
  it('affiche les espèces NT', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText('Espèce NT vern')).toBeInTheDocument()
  })

  // Test 8 — Espèce DD incluse
  // D-LR3 (story backlog-patrimoniale-definition-instance) : DD n'est plus patrimoniale par défaut.
  it('n’affiche plus une DD non protégée avec la définition par défaut', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.queryByText('Espèce DD vern')).not.toBeInTheDocument()
  })

  it('affiche la DD quand la définition de l’instance la retient', () => {
    const avecDD = { categoriesLr: new Set(['DD']), protection: true }
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      speciesData: verdicts(mockSpeciesData, avecDD),
    } as ReturnType<typeof useAppStore>)
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText('Espèce DD vern')).toBeInTheDocument()
    // Et la VU, hors de cette définition, sort.
    expect(screen.queryByText('Espèce VU vern')).not.toBeInTheDocument()
  })

  // Test 9 — Espèce protégée sans LR incluse, pas de badge LR
  it('affiche les espèces protégées sans LR (pas de badge LR)', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText('Espèce PN vern')).toBeInTheDocument()
  })

  // Test 10 — Tri par défaut LR : CR avant EN avant VU
  it('affiche CR avant EN avant VU dans le tri par défaut', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const rows = screen.getAllByRole('row')
    // rows[0] = thead, rows[1] = première ligne data
    const rowTexts = rows.slice(1).map(r => r.textContent || '')
    const crIdx = rowTexts.findIndex(t => t.includes('Espèce CR vern'))
    const enIdx = rowTexts.findIndex(t => t.includes('Espèce EN vern'))
    const vuIdx = rowTexts.findIndex(t => t.includes('Espèce VU vern'))
    expect(crIdx).toBeLessThan(enIdx)
    expect(enIdx).toBeLessThan(vuIdx)
  })

  // Test 10bis — Story 20-4 AC3/AC7 : tri UICN complet, LC protégée < NA protégée,
  // toutes deux après les menacées (le bug A les mettait à égalité en bas de tableau).
  it('ordonne LC protégée avant NA protégée, toutes deux après les menacées (bug A)', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const rows = screen.getAllByRole('row')
    const rowTexts = rows.slice(1).map(r => r.textContent || '')
    const ntIdx = rowTexts.findIndex(t => t.includes('Espèce NT vern'))
    const lcIdx = rowTexts.findIndex(t => t.includes('Espèce LCp vern'))
    const naIdx = rowTexts.findIndex(t => t.includes('Espèce NAp vern'))
    // Les deux protégées non-menacées sont présentes (incluses via isProtected).
    expect(lcIdx).toBeGreaterThanOrEqual(0)
    expect(naIdx).toBeGreaterThanOrEqual(0)
    // Après la dernière menacée (NT), et LC avant NA — plus d'égalité « mélangée ».
    expect(ntIdx).toBeLessThan(lcIdx)
    expect(lcIdx).toBeLessThan(naIdx)
  })

  // Test 11 — Nb obs calculé : 2 obs pour sp-CR → somme = 8
  it('calcule le total nbObs en sommant les obs du cdRef', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    // sp-CR a 5 + 3 = 8 obs
    expect(screen.getByText('8')).toBeInTheDocument()
  })

  // Test 12 — Dernière année : max(An Obs) = 2023 pour sp-CR
  it('affiche la dernière année = max(An Obs) pour le cdRef', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    // sp-CR a obs 2020 et 2023 → max = 2023
    expect(screen.getByText('2023')).toBeInTheDocument()
  })

  // Test 13 — Espèce sans LR et sans statut réglementaire exclue
  it('exclut les espèces sans LR et sans statut réglementaire', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.queryByText('Vernaculaire sp-NONE')).not.toBeInTheDocument()
  })

  // Test 14 — Badge LR CR → couleur #8b0000
  it('affiche le badge CR avec la couleur #8b0000', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const badges = screen.getAllByTitle('CR')
    expect(badges.length).toBeGreaterThan(0)
    expect(badges[0]).toHaveStyle({ backgroundColor: '#8b0000' })
  })

  // Test 15 — isProtected=false → pas d'icône Shield pour sp-EN
  it("n'affiche pas l'icône Shield pour les espèces non protégées", () => {
    // sp-EN n'a pas de statuts réglementaires non-LR
    // On vérifie que le nombre de Shield est < nombre total de lignes
    render(<ListePatrimoniale codeZone="80021" />)
    const shields = screen.queryAllByTestId('icon-shield')
    // sp-CR (PN) et sp-PN (PN) et sp-LR (LRN,LRR → non-LR absent) → sp-CR + sp-PN = 2 boucliers
    // sp-LR a LRN et LRR qui commencent par LR → isProtected=false
    expect(shields.length).toBeGreaterThan(0)
    // EN, VU, NT, DD n'ont pas de Shield
    const rows = screen.getAllByRole('row')
    // On peut juste vérifier que shields < rows-1 (il y a des lignes sans shield)
    expect(shields.length).toBeLessThan(rows.length - 1)
  })

  // Test 16 — isProtected=true → icône Shield présente pour sp-CR
  it("affiche l'icône Shield pour les espèces protégées", () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const shields = screen.queryAllByTestId('icon-shield')
    expect(shields.length).toBeGreaterThan(0)
  })

  // Test 16bis — story 20-5 bug B : une espèce dont le seul statut non-LR est une
  // directive (DO) et sans LR patrimonial → pas de Shield ET hors liste (membership).
  it("exclut (pas de Shield, hors liste) une espèce directive-seule sans LR patrimonial", () => {
    const speciesDir = new Map([
      // Directive-seule (DO), aucune LR → doit sortir de la liste.
      ['sp-DIR', makeSpecies('sp-DIR', undefined, ['DO'], 'Espèce DIR vern')],
      // Un vrai protégé PN pour garantir qu'au moins une ligne existe.
      ['sp-PNok', makeSpecies('sp-PNok', undefined, ['PN'], 'Espèce PNok vern')],
    ])
    const obsDir = [
      { 'Cd Ref': 'sp-DIR', 'Nb Obs': 5, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-PNok', 'Nb Obs': 3, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
    ]
    const communeDir = new Map([
      ['80021', { nom: 'Test', observations: obsDir, phenologie: [], totalObs: 8, totalEsp: 2 }],
    ])
    vi.mocked(useAppStore).mockReturnValueOnce({
      ...defaultStoreState,
      communeData: communeDir,
      speciesData: verdicts(speciesDir),
    } as ReturnType<typeof useAppStore>)
    vi.mocked(filterObservations).mockImplementationOnce((obs: unknown[]) => obs as ReturnType<typeof filterObservations>)
    render(<ListePatrimoniale codeZone="80021" />)
    // sp-DIR (directive-seule) hors liste ; sp-PNok (Protection) présent avec 1 Shield de cellule.
    expect(screen.queryByText('Espèce DIR vern')).not.toBeInTheDocument()
    expect(screen.getByText('Espèce PNok vern')).toBeInTheDocument()
    // Les Shields d'en-tête/légende sont en size=20 ; les icônes de cellule en size=16.
    const cellShields = screen.queryAllByTestId('icon-shield').filter(el => el.getAttribute('data-size') === '16')
    expect(cellShields).toHaveLength(1)
  })

  // Test 17 — no-data → NoDataAnimation avec le bon message
  it('affiche NoDataAnimation avec le bon message quand aucune espèce patrimoniale', () => {
    // Toutes les obs filtrées à zéro
    vi.mocked(filterObservations).mockReturnValueOnce([] as ReturnType<typeof filterObservations>)
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByTestId('no-data')).toBeInTheDocument()
    expect(screen.getByText('Aucune espèce patrimoniale identifiée')).toBeInTheDocument()
  })

  // Test 18 — Tri interactif nbObs : après clic sur "Nb obs", tri modifié
  it("modifie le tri en cliquant sur l'en-tête Nb obs", () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const nbObsHeader = screen.getByText(/Nb obs/)
    fireEvent.click(nbObsHeader)
    // Après clic, le tri passe sur nbObs asc
    // Vérifie qu'aucune erreur n'est levée et que le composant reste monté
    expect(screen.getByText(/Nb obs/)).toBeInTheDocument()
  })

  // Test 19 — Clique deux fois sur un en-tête alterne asc/desc
  it('alterne asc/desc en cliquant deux fois sur le même en-tête', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const nbObsHeader = screen.getByText(/Nb obs/)
    fireEvent.click(nbObsHeader)
    // Premier clic → asc, flèche ↑
    expect(nbObsHeader.textContent).toContain('↑')
    fireEvent.click(nbObsHeader)
    // Deuxième clic → desc, flèche ↓
    expect(nbObsHeader.textContent).toContain('↓')
  })

  // Test 19bis — R7 AC7 (W4 deferred-work) : aria-sort sémantique sur les <th>
  it('expose aria-sort=ascending|descending|none selon le tri actif (R7 AC7)', () => {
    render(<ListePatrimoniale codeZone="80021" />)

    // Le tri par défaut est sur statutLR (sévérité LR). Les autres colonnes
    // triables doivent avoir aria-sort="none" tant qu'on n'a pas cliqué dessus.
    const nbObsHeader = screen.getByText(/Nb obs/).closest('th')!
    expect(nbObsHeader.getAttribute('aria-sort')).toBe('none')

    // Premier clic → asc
    fireEvent.click(nbObsHeader)
    expect(nbObsHeader.getAttribute('aria-sort')).toBe('ascending')

    // Deuxième clic → desc
    fireEvent.click(nbObsHeader)
    expect(nbObsHeader.getAttribute('aria-sort')).toBe('descending')

    // Cliquer sur une autre colonne remet la première sur 'none'
    const groupeHeader = screen.getByText(/Groupe/).closest('th')!
    fireEvent.click(groupeHeader)
    expect(groupeHeader.getAttribute('aria-sort')).toBe('ascending')
    expect(nbObsHeader.getAttribute('aria-sort')).toBe('none')
  })

  // Test 20 — Guard NaN : An Obs null → cellule Dernière année affiche '—'
  it("affiche '—' pour la dernière année quand An Obs est null", () => {
    // Espèce LR CR avec une seule obs dont An Obs est null
    const speciesWithNull = new Map([
      ['sp-NULL', makeSpecies('sp-NULL', 'CR', [], 'Espèce NULL vern')],
    ])
    const obsWithNull = [
      { 'Cd Ref': 'sp-NULL', 'Nb Obs': 1, 'An Obs': null as unknown as number, 'Insee (Synthese!Insee)': '80021' },
    ]
    const communeWithNull = new Map([
      ['80021', { nom: 'Test', observations: obsWithNull, phenologie: [], totalObs: 1, totalEsp: 1 }],
    ])
    vi.mocked(useAppStore).mockReturnValueOnce({
      ...defaultStoreState,
      communeData: communeWithNull,
      speciesData: verdicts(speciesWithNull),
    } as ReturnType<typeof useAppStore>)
    vi.mocked(filterObservations).mockImplementationOnce((obs: unknown[]) => obs as ReturnType<typeof filterObservations>)
    render(<ListePatrimoniale codeZone="80021" />)
    // La cellule Dernière année doit afficher '—' et non 'NaN' ni '0'
    expect(screen.queryByText('NaN')).not.toBeInTheDocument()
    expect(screen.queryByText('0')).not.toBeInTheDocument()
    const dashes = screen.getAllByText('—')
    expect(dashes.length).toBeGreaterThan(0)
  })

  // Test 21 — noCard=true → pas de wrapper modern-card propre
  it('retourne le contenu sans wrapper modern-card quand noCard=true', () => {
    const { container } = render(<ListePatrimoniale codeZone="80021" noCard={true} />)
    // Vérifie que fade-in-up est présent (wrapper noCard)
    expect(container.querySelector('.fade-in-up')).toBeInTheDocument()
  })

  // ─────────────────────────────────────────────────────────────────────────
  // Story 20-9 — repli cd_ref_sp (SSES + ES → 1 ligne) via taxon représentant
  // ─────────────────────────────────────────────────────────────────────────

  // Test 20-9.1 — Une SSES et son espèce (même `Cd Ref Sp`) sont regroupées sur UNE
  // ligne : nbObs sommé, nom/cdRef = représentant (l'ES, préférée `cdRef === cd_ref_sp`),
  // statut = celui de l'ES.
  it('20-9 — replie SSES + ES sur une ligne (nbObs sommé, nom = ES représentant)', () => {
    const speciesFold = new Map([
      // ES patrimoniale (EN) — représentante (cd_ref === cd_ref_sp).
      ['sp-ES', makeSpecies('sp-ES', 'EN', [], 'Espèce ES vern', 'Oiseaux')],
      // SSES du même cd_ref_sp — présente dans speciesData (sinon la garde ignore son obs).
      ['sp-SSES', makeSpecies('sp-SSES', 'CR', [], 'Espèce SSES vern', 'Oiseaux')],
    ])
    const obsFold = [
      { 'Cd Ref': 'sp-ES', 'Cd Ref Sp': 'sp-ES', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-SSES', 'Cd Ref Sp': 'sp-ES', 'Nb Obs': 3, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' },
    ]
    const communeFold = new Map([
      ['80021', { nom: 'Test', observations: obsFold, phenologie: [], totalObs: 8, totalEsp: 1 }],
    ])
    vi.mocked(useAppStore).mockReturnValueOnce({
      ...defaultStoreState,
      communeData: communeFold,
      speciesData: verdicts(speciesFold),
    } as ReturnType<typeof useAppStore>)
    vi.mocked(filterObservations).mockImplementationOnce((obs: unknown[]) => obs as ReturnType<typeof filterObservations>)
    render(<ListePatrimoniale codeZone="80021" />)

    // Une seule ligne de données (l'ES représentante).
    const dataRows = screen.getAllByRole('row').slice(1)
    expect(dataRows).toHaveLength(1)
    // Nom = représentant (ES), pas la SSES.
    expect(screen.getByText('Espèce ES vern')).toBeInTheDocument()
    expect(screen.queryByText('Espèce SSES vern')).not.toBeInTheDocument()
    // nbObs sommé = 5 + 3.
    expect(screen.getByText('8')).toBeInTheDocument()
    // maxYear = 2023 (max ES/SSES).
    expect(screen.getByText('2023')).toBeInTheDocument()
    // Statut LR = celui de l'ES (EN), pas de la SSES (CR).
    expect(screen.getAllByTitle('EN').length).toBeGreaterThan(0)
    expect(screen.queryByTitle('CR')).not.toBeInTheDocument()
  })

  // Test 20-9.2 — Faux négatif de membership VOULU (D2) : une SSES protégée foldée sous
  // un représentant ES non patrimonial (LC + non protégé) SORT de la liste. Le statut est
  // lu sur le SEUL représentant (cd_ref réel) — jamais mergé (verrou anti faux-positif 20-5).
  it('20-9 — SSES protégée foldée sous ES LC non protégé → hors liste (faux négatif voulu D2)', () => {
    const speciesFold = new Map([
      // ES représentante : LC non protégée → l'espèce foldée sort de la liste.
      ['sp-ES2', makeSpecies('sp-ES2', 'LC', [], 'Espèce ES2 vern', 'Oiseaux')],
      // SSES protégée (PN) du même cd_ref_sp — son statut n'est PAS hérité par l'ES.
      ['sp-SSES2', makeSpecies('sp-SSES2', undefined, ['PN'], 'Espèce SSES2 vern', 'Oiseaux')],
      // Un vrai protégé indépendant pour garantir qu'au moins une ligne existe.
      ['sp-PNok', makeSpecies('sp-PNok', undefined, ['PN'], 'Espèce PNok vern', 'Oiseaux')],
    ])
    const obsFold = [
      { 'Cd Ref': 'sp-ES2', 'Cd Ref Sp': 'sp-ES2', 'Nb Obs': 5, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-SSES2', 'Cd Ref Sp': 'sp-ES2', 'Nb Obs': 3, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-PNok', 'Cd Ref Sp': 'sp-PNok', 'Nb Obs': 2, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
    ]
    const communeFold = new Map([
      ['80021', { nom: 'Test', observations: obsFold, phenologie: [], totalObs: 10, totalEsp: 2 }],
    ])
    vi.mocked(useAppStore).mockReturnValueOnce({
      ...defaultStoreState,
      communeData: communeFold,
      speciesData: verdicts(speciesFold),
    } as ReturnType<typeof useAppStore>)
    vi.mocked(filterObservations).mockImplementationOnce((obs: unknown[]) => obs as ReturnType<typeof filterObservations>)
    render(<ListePatrimoniale codeZone="80021" />)

    // L'espèce foldée (ES2 LC) est hors liste — ni son nom ni celui de la SSES.
    expect(screen.queryByText('Espèce ES2 vern')).not.toBeInTheDocument()
    expect(screen.queryByText('Espèce SSES2 vern')).not.toBeInTheDocument()
    // Seul le protégé indépendant reste.
    expect(screen.getByText('Espèce PNok vern')).toBeInTheDocument()
    // Un seul Shield de cellule (sp-PNok) — pas de faux positif hérité de la SSES.
    const cellShields = screen.queryAllByTestId('icon-shield').filter(el => el.getAttribute('data-size') === '16')
    expect(cellShields).toHaveLength(1)
  })

  // Test 20-9.3 — Une espèce foldée s'insère au bon rang UICN (le tri opère sur le statut
  // du représentant, une valeur réelle de la nomenclature → pas de NaN, ordre préservé).
  it("20-9 — l'espèce foldée s'insère au bon rang UICN (VU repliée entre CR et NT)", () => {
    const speciesFold = new Map([
      ['sp-CR', makeSpecies('sp-CR', 'CR', [], 'Espèce CRx vern', 'Oiseaux')],
      // ES VU représentante + sa SSES (CR) foldée dessous → la ligne foldée porte VU.
      ['sp-ESvu', makeSpecies('sp-ESvu', 'VU', [], 'Espèce VUfold vern', 'Oiseaux')],
      ['sp-SSESvu', makeSpecies('sp-SSESvu', 'CR', [], 'Espèce SSESvu vern', 'Oiseaux')],
      ['sp-NT', makeSpecies('sp-NT', 'NT', [], 'Espèce NTx vern', 'Oiseaux')],
    ])
    const obsFold = [
      { 'Cd Ref': 'sp-CR', 'Cd Ref Sp': 'sp-CR', 'Nb Obs': 1, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-ESvu', 'Cd Ref Sp': 'sp-ESvu', 'Nb Obs': 5, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-SSESvu', 'Cd Ref Sp': 'sp-ESvu', 'Nb Obs': 2, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
      { 'Cd Ref': 'sp-NT', 'Cd Ref Sp': 'sp-NT', 'Nb Obs': 1, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
    ]
    const communeFold = new Map([
      ['80021', { nom: 'Test', observations: obsFold, phenologie: [], totalObs: 9, totalEsp: 3 }],
    ])
    vi.mocked(useAppStore).mockReturnValueOnce({
      ...defaultStoreState,
      communeData: communeFold,
      speciesData: verdicts(speciesFold),
    } as ReturnType<typeof useAppStore>)
    vi.mocked(filterObservations).mockImplementationOnce((obs: unknown[]) => obs as ReturnType<typeof filterObservations>)
    render(<ListePatrimoniale codeZone="80021" />)

    const rowTexts = screen.getAllByRole('row').slice(1).map(r => r.textContent || '')
    const crIdx = rowTexts.findIndex(t => t.includes('Espèce CRx vern'))
    const vuIdx = rowTexts.findIndex(t => t.includes('Espèce VUfold vern'))
    const ntIdx = rowTexts.findIndex(t => t.includes('Espèce NTx vern'))
    // La ligne foldée (VU) s'insère entre CR et NT.
    expect(crIdx).toBeLessThan(vuIdx)
    expect(vuIdx).toBeLessThan(ntIdx)
  })

  // ─────────────────────────────────────────────────────────────────────────
  // Story 8-3 AC11 — intégration <FicheTaxonLink> (colonne Fiche)
  // ─────────────────────────────────────────────────────────────────────────

  // AC11.1 — Header "Fiche" présent
  it('AC11.1 — affiche un header de colonne "Fiche" après "Dernière année"', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const headerCells = screen.getAllByRole('columnheader')
    const headerTexts = headerCells.map(th => th.textContent || '')
    const ficheIdx = headerTexts.findIndex(t => t.trim() === 'Fiche')
    const derniereIdx = headerTexts.findIndex(t => t.includes('Dernière année'))
    expect(ficheIdx).toBeGreaterThanOrEqual(0)
    // Fiche doit être APRÈS Dernière année (cohérent AC1)
    expect(ficheIdx).toBeGreaterThan(derniereIdx)
  })

  // AC11.2 — Chaque ligne contient un lien <a> vers /espece/{cdRef}
  it('AC11.2 — chaque ligne expose un lien <a href^="/espece/"> vers la fiche taxon', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const links = screen.getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    links.forEach(link => {
      expect(link.getAttribute('href') || '').toMatch(/^\/espece\//)
    })
  })

  // AC11.3 — fromHref forwardé en query ?from=… encodé
  it('AC11.3 — forwarde fromHref dans la query ?from=… URL-encodée', () => {
    render(<ListePatrimoniale codeZone="80021" fromHref="/territoire/com/80021" />)
    const links = screen.getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    links.forEach(link => {
      expect(link.getAttribute('href') || '').toContain('?from=%2Fterritoire%2Fcom%2F80021')
    })
  })

  // AC11.3b (code review patch 2026-05-26) — fromHref absent → href sans `?from=` du tout
  it('AC11.3b — sans fromHref, les liens n\'ont pas de query ?from=', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const links = screen.getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    links.forEach(link => {
      const href = link.getAttribute('href') || ''
      expect(href).toMatch(/^\/espece\/[^?]+$/)
      expect(href).not.toContain('?from=')
    })
  })

  // AC11.4 — Clic sur l'icône Fiche ne déclenche PAS applyFilterEvent (stopPropagation)
  it('AC11.4 — clic sur l\'icône Fiche ne déclenche pas applyFilterEvent (AC2 — critique)', () => {
    render(<ListePatrimoniale codeZone="80021" fromHref="/territoire/com/80021" />)
    const links = screen.getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    // Verrou variant : un dégradé silencieux row-action → icon casserait l'AC2 visuellement,
    // même si le test stopPropagation passait encore.
    expect(links[0].getAttribute('data-variant')).toBe('row-action')
    // jsdom + onClick — fireEvent.click déclenche aussi le bubble vers le <tr> parent
    // SAUF si onClick appelle e.stopPropagation() (ce que fait FicheTaxonLink par défaut).
    fireEvent.click(links[0])
    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  // AC11.5 — Clic ailleurs sur la ligne déclenche applyFilterEvent (régression critique)
  it('AC11.5 — clic ailleurs sur la <tr> applique selectedEspece (régression critique)', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    // Cible la cellule du nom vernaculaire de la première ligne via son texte (sélecteur
    // stable, indépendant de l'ordre des colonnes). Pré-code review 2026-05-26 le test
    // utilisait `dataRows[0].querySelector('td')` (= première td DOM) — fragile si
    // l'ordre des colonnes évolue (risque de cliquer sur la cellule Fiche).
    const targetCell = screen.getByText('Espèce CR vern').closest('td')
    expect(targetCell).not.toBeNull()
    fireEvent.click(targetCell!)
    expect(mockApplyFilterEvent).toHaveBeenCalled()
    expect(mockApplyFilterEvent).toHaveBeenCalledWith(
      expect.objectContaining({ filterKey: 'selectedEspece', source: 'ListePatrimoniale' })
    )
  })

  // AC11.5b (code review patch 2026-05-26 D1) — clic dans le padding de la <td> Fiche
  // (autour de l'icône) ne déclenche pas applyFilterEvent. Verrou contre la régression
  // "padding cellule bubble vers <tr onClick>" identifiée en code review.
  it('AC11.5b — clic dans la <td> Fiche (padding autour de l\'icône) ne déclenche pas applyFilterEvent', () => {
    render(<ListePatrimoniale codeZone="80021" fromHref="/territoire/com/80021" />)
    const links = screen.getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    const ficheCell = links[0].closest('td')
    expect(ficheCell).not.toBeNull()
    // Clic sur la cellule elle-même (pas sur le <a> à l'intérieur) — simule le clic
    // dans le padding entourant l'icône 40×40.
    fireEvent.click(ficheCell!)
    expect(mockApplyFilterEvent).not.toHaveBeenCalled()
  })

  // AC11.6 — ariaLabel interpole nomVern (cas usuel), nomValide (fallback), cdRef (dernier recours)
  it('AC11.6 — ariaLabel utilise nomVern (cas usuel)', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const links = screen.getAllByRole('link')
    // Au moins un lien avec nomVern "Espèce CR vern"
    const labels = links.map(l => l.getAttribute('aria-label') || '')
    expect(labels.some(l => l === 'Ouvrir la fiche de Espèce CR vern')).toBe(true)
  })

  // AC11.6b (code review patch 2026-05-26) — ariaLabel fallback nomValide quand nomVern absent,
  // puis fallback cdRef quand nomVern ET nomValide sont absents. Verrou la chaîne falsy complète.
  // Note : ListePatrimoniale.tsx:134 calcule `row.nomVern = sp.nomVern || sp.nomValide`. Donc
  // le fallback row.nomValide dans la chaîne ariaLabel n'est atteint qu'avec sp.nomValide
  // également vide ; le résultat fonctionnel reste correct.
  it('AC11.6b — ariaLabel fallback nomValide puis cdRef quand nomVern absent', () => {
    const speciesNoVern = {
      ...makeSpecies('sp-NV', 'CR', ['PN'], '', 'Oiseaux'),
      nomVern: '',
      nomValide: 'Castor fiber',
    }
    const speciesNoNames = {
      ...makeSpecies('sp-NN', 'CR', ['PN'], '', 'Mammifères'),
      nomVern: '',
      nomValide: '',
    }
    const customSpecies = new Map([
      ['sp-NV', speciesNoVern],
      ['sp-NN', speciesNoNames],
    ])
    const customCommune = new Map([
      ['80021', {
        nom: 'Amiens',
        observations: [
          { 'Cd Ref': 'sp-NV', 'Nb Obs': 5, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' },
          { 'Cd Ref': 'sp-NN', 'Nb Obs': 2, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' },
        ],
        phenologie: [],
        totalObs: 7,
        totalEsp: 2,
      }],
    ])
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: customCommune,
      speciesData: verdicts(customSpecies),
    } as ReturnType<typeof useAppStore>)

    render(<ListePatrimoniale codeZone="80021" />)
    const labels = screen.getAllByRole('link').map(l => l.getAttribute('aria-label') || '')
    // sp-NV : sp.nomVern vide → row.nomVern = sp.nomValide = "Castor fiber" → ariaLabel "Castor fiber"
    expect(labels).toContain('Ouvrir la fiche de Castor fiber')
    // sp-NN : sp.nomVern + sp.nomValide vides → row.nomVern = '' / row.nomValide = '' → fallback cdRef
    expect(labels).toContain('Ouvrir la fiche de sp-NN')
  })

  // AC11.7 — Badge micro-copy correspond au cas A (D6 unifié)
  it('AC11.7 — badge affiche le texte unifié D6 cas A', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByText(/Cliquez sur l'icône/)).toBeInTheDocument()
    expect(screen.getByText(/cliquez ailleurs sur la ligne pour filtrer/)).toBeInTheDocument()
    // Le mot Fiche est mis en valeur via <strong> dans le badge (le <th> "Fiche"
    // est aussi présent dans le DOM, donc on cherche spécifiquement le STRONG).
    const ficheNodes = screen.getAllByText('Fiche')
    expect(ficheNodes.some(el => el.tagName === 'STRONG')).toBe(true)
  })

  // ─────────────────────────────────────────────────────────────────────────
  // Story 28-3.7 (AC9, D6) — le badge Liste rouge nomme sa catégorie SANS survol
  // ─────────────────────────────────────────────────────────────────────────

  it('28-3.7 AC9 — le badge LR porte son libellé en aria-label, sans aucun événement de souris', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    // Aucun `fireEvent` : c'est tout le sujet. Avant cette story, le libellé
    // (« Vulnérable ») ne vivait que dans une infobulle pilotée par `onMouseEnter` —
    // au doigt, AUCUN geste ne le révélait (fait F12 de la story).
    const badge = screen.getByLabelText(/Liste rouge : Vulnérable/)
    expect(badge).toBeInTheDocument()
    expect(badge.textContent).toBe('VU')
    // ⛔ Le `title` reste le CODE (item `28-3.7-C` du travail différé) : c'est l'écart
    // assumé à la parité avec `TaxonEspecesTable`, et il est sans coût au doigt, où
    // l'attribut `title` est inerte.
    expect(badge.getAttribute('title')).toBe('VU')
  })

  it("28-3.7 AC9 (AC négatif) — l'infobulle au survol existe toujours", () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const badge = screen.getByLabelText(/Liste rouge : Vulnérable/)
    // Le libellé n'est PAS peint tant qu'on n'a pas survolé.
    expect(screen.queryByText('Vulnérable')).not.toBeInTheDocument()
    fireEvent.mouseEnter(badge.parentElement!)
    // ⛔ Retirer l'infobulle serait une régression desktop gratuite : elle sert la souris.
    expect(screen.getByText('Vulnérable')).toBeInTheDocument()
    fireEvent.mouseLeave(badge.parentElement!)
    expect(screen.queryByText('Vulnérable')).not.toBeInTheDocument()
  })

  // ───────────────────────────────────────────────────────────────────────────
  // Story 28-3.7 (revue adverse) — le badge nomme AUSSI les codes qu'aucune
  // « liste rouge patrimoniale » ne contient, parce qu'une espèce PROTÉGÉE entre
  // dans la liste par `isProtected` et rend son badge quel que soit son code.
  // ───────────────────────────────────────────────────────────────────────────

  it('28-3.7 — nomme la catégorie des espèces protégées LC et NA, au lieu d’épeler leur code', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    // ⛔ C'est le trou exact que la première version de l'AC9 laissait ouvert : la map de
    // libellés privée de ce fichier portait 5 codes quand `LR_COLORS` en rend 8, donc ces
    // deux lignes — présentes dans la fixture depuis la story 20-4 — annonçaient
    // « Liste rouge : LC » et « Liste rouge : NA », soit deux lettres épelées par le
    // lecteur d'écran, et leur infobulle rendait un `<div>` VIDE.
    expect(screen.getByLabelText(/Liste rouge : Préoccupation mineure/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Liste rouge : Non applicable/)).toBeInTheDocument()
    // AC négatif : plus AUCUN badge ne se nomme par son propre code.
    expect(screen.queryByLabelText('Liste rouge : LC')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Liste rouge : NA')).not.toBeInTheDocument()
  })

  it('28-3.7 — le badge est un noeud ATOMIQUE (role="img"), sinon son nom n’est jamais calculé', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const badge = screen.getByLabelText(/Liste rouge : Vulnérable/)
    // ⛔ Sans rôle, le `<span>` vaut `generic`, sur lequel ARIA 1.2 INTERDIT `aria-label` :
    // l'attribut serait posé, et le nom accessible jamais calculé. `getByLabelText` seul ne
    // peut pas le voir — il lit l'attribut, pas l'arbre d'accessibilité. D'où cette garde,
    // qui est la moitié manquante de l'AC9.
    expect(badge.getAttribute('role')).toBe('img')
  })
})

// ────────────────────────────────────────────────
// Story backlog-lr-badge-disparues-infobulle : les disparues ont un badge (AC3)
// et l'infobulle nomme la liste qui a donné le statut (AC4, partie testable)
// ────────────────────────────────────────────────

describe('ListePatrimoniale : espèces disparues (backlog-lr-badge-disparues-infobulle)', () => {
  const lrLigne = (cdRef: string, code: string, label: string, lbType: string) => ({
    'CD NOM (lists!rouges)': cdRef,
    'Code Statut': code,
    'Label Statut': label,
    'Lb Adm Tr': 'INSEER31',
    'Lb Type Statut': lbType,
  })
  // Fixtures : la Pie-grièche grise (cd_ref 3814) est `RE` en Liste rouge régionale et
  // protégée ; elle entre par la protection, comme sur Cap Biodiversité.
  const speciesDisparues = new Map([
    ['3814', { ...makeSpecies('3814', undefined, ['PN'], 'Pie-grièche grise'), listeRouge: lrLigne('3814', 'RE', 'Disparue au niveau régional', 'Liste rouge régionale') }],
    ['sp-EX', { ...makeSpecies('sp-EX', undefined, ['PN'], 'Espèce EX vern'), listeRouge: lrLigne('sp-EX', 'EX', 'Eteint', 'Liste rouge mondiale') }],
    ['sp-CRs', { ...makeSpecies('sp-CRs', undefined, ['PN'], 'Espèce CRs vern'), listeRouge: lrLigne('sp-CRs', 'CR*', "On ne sait pas si l'espèce n'est pas éteinte ou disparue", 'Liste rouge nationale') }],
    ['2473', { ...makeSpecies('2473', undefined, ['PN'], 'Butor étoilé'), listeRouge: lrLigne('2473', 'CR', 'En danger critique', 'Liste rouge régionale') }],
  ])
  const obsDisparues = ['3814', 'sp-EX', 'sp-CRs', '2473'].map((cd) => (
    { 'Cd Ref': cd, 'Nb Obs': 3, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' }
  ))
  const storeDisparues = {
    ...defaultStoreState,
    speciesData: verdicts(speciesDisparues),
    communeData: new Map([['80021', { nom: 'Amiens', observations: obsDisparues, phenologie: [], totalObs: 12, totalEsp: 4 }]]),
  }

  beforeEach(() => {
    vi.mocked(useAppStore).mockReturnValue(storeDisparues as ReturnType<typeof useAppStore>)
  })

  it.each([
    ['RE', 'Disparue au niveau régional', 'RE disparue'],
    ['EX', 'Éteinte au niveau mondial', 'EX éteinte'],
    ['CR*', 'Peut-être disparue', 'CR* peut-être disparue'],
  ])('AC3 : le badge %s est rendu, nommé, avec son libellé court en clair', (code, libelle, visible) => {
    render(<ListePatrimoniale codeZone="80021" />)
    const badge = screen.getByTitle(code)
    expect(badge.getAttribute('aria-label')).toBe(`Liste rouge : ${libelle}`)
    expect(badge.textContent?.replace(/\s+/g, ' ').trim()).toBe(visible)
  })

  it('AC3 : le badge d’une disparue porte la couleur de la rampe, jamais le gris « Non évalué »', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    const badge = screen.getByTitle('RE')
    expect(badge).toHaveStyle({ backgroundColor: LR_DASHBOARD_RAMP.RE })
  })

  it('AC3 (AC négatif), rendu inchangé pour les autres codes : le texte visible reste le code', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    expect(screen.getByTitle('CR').textContent).toBe('CR')
  })

  it('AC4 : l’infobulle nomme la liste qui a donné le statut', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    fireEvent.mouseEnter(screen.getByTitle('RE').parentElement!)
    const bulle = screen.getByRole('tooltip')
    expect(bulle.textContent).toContain('Disparue au niveau régional')
    expect(bulle.textContent).toContain('Liste rouge régionale')
  })

  it('AC4 : l’infobulle ne s’ouvre plus AU-DESSUS du badge (elle couvrait la ligne précédente)', () => {
    render(<ListePatrimoniale codeZone="80021" />)
    fireEvent.mouseEnter(screen.getByTitle('CR').parentElement!)
    expect(screen.getByRole('tooltip').className).not.toMatch(/bottom-full/)
  })
})

// ────────────────────────────────────────────────
// Tests extractListePatrimoniale
// ────────────────────────────────────────────────

import { extractListePatrimoniale } from '../../lib/statDataExtractors'

const communeForExtract = {
  nom: 'Test',
  observations: [
    { 'Cd Ref': 'sp-CR', 'Nb Obs': 5, 'An Obs': 2020, 'Insee (Synthese!Insee)': '80021' },
    { 'Cd Ref': 'sp-LC', 'Nb Obs': 8, 'An Obs': 2022, 'Insee (Synthese!Insee)': '80021' },
    { 'Cd Ref': 'sp-PN', 'Nb Obs': 6, 'An Obs': 2021, 'Insee (Synthese!Insee)': '80021' },
  ],
  phenologie: [],
  totalObs: 19,
  totalEsp: 3,
}

// Spec `spec-liste-patrimoniale-clic-met-en-valeur` : un clic sur une ligne met l'espèce en
// valeur, comme « Liste des espèces » (`useFilteredSpecies`), au lieu de vider la liste.
describe('ListePatrimoniale : highlight-filter sur selectedEspece', () => {
  // Un filtre qui applique VRAIMENT selectedEspece : si le composant le transmettait, la liste se viderait.
  const filtreReel = (obs: unknown[], _sd: unknown, f: { selectedEspece: string | string[] | null }) => {
    const sel = f.selectedEspece
    if (sel === null) return obs
    const cles = Array.isArray(sel) ? sel : [sel]
    return (obs as { 'Cd Ref': string }[]).filter(o => cles.includes(o['Cd Ref']))
  }

  const rendreAvec = (selectedEspece: string | string[] | null, autres: Record<string, unknown> = {}) => {
    vi.mocked(filterObservations).mockImplementation(filtreReel as unknown as typeof filterObservations)
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      filters: makeFilters({ selectedEspece, ...autres }),
    } as ReturnType<typeof useAppStore>)
    render(<ListePatrimoniale codeZone="80021" />)
  }

  const ligne = (vern: string) => screen.getByText(vern).closest('tr')!

  it('calcule les lignes sans selectedEspece, les autres filtres conservés', () => {
    rendreAvec('sp-CR', { selectedGroupe: 'Oiseaux' })
    const transmis = vi.mocked(filterObservations).mock.lastCall![2]
    expect(transmis.selectedEspece).toBeNull()
    expect(transmis.selectedGroupe).toBe('Oiseaux')
  })

  it('une espèce cliquée : toutes les lignes restent, la cliquée en valeur, les autres grisées', () => {
    rendreAvec('sp-CR')
    for (const vern of ['Espèce CR vern', 'Espèce EN vern', 'Espèce VU vern', 'Espèce PN vern']) {
      expect(screen.getByText(vern)).toBeInTheDocument()
    }
    expect(ligne('Espèce CR vern').className).toContain('text-(--color-on-accent)')
    expect(ligne('Espèce CR vern').className).not.toContain('text-gray-300')
    expect(ligne('Espèce EN vern').className).toContain('text-gray-300')
    expect(ligne('Espèce VU vern').className).toContain('text-gray-300')
  })

  it('le compteur d’en-tête porte sur la sélection', () => {
    rendreAvec('sp-CR')
    expect(screen.getByText('1 espèces • 8 observations')).toBeInTheDocument()
  })

  it('plusieurs espèces : chacune en valeur, compteur sur leur somme', () => {
    rendreAvec(['sp-CR', 'sp-VU'])
    expect(ligne('Espèce CR vern').className).toContain('text-(--color-on-accent)')
    expect(ligne('Espèce VU vern').className).toContain('text-(--color-on-accent)')
    expect(ligne('Espèce EN vern').className).toContain('text-gray-300')
    expect(screen.getByText('2 espèces • 18 observations')).toBeInTheDocument()
  })

  it('une espèce non patrimoniale sélectionnée : liste entière, toutes grisées, compteur à zéro', () => {
    rendreAvec('sp-LC')
    expect(ligne('Espèce CR vern').className).toContain('text-gray-300')
    expect(ligne('Espèce PN vern').className).toContain('text-gray-300')
    expect(screen.getByText('0 espèces • 0 observations')).toBeInTheDocument()
  })

  // Une SSES repliée sur la ligne de son espèce : le représentant est l'espèce, la sélection
  // peut porter sur le `cd_ref` brut de la SSES (clic dans « Liste des espèces », URL).
  const rendreAvecSses = (selectedEspece: string) => {
    vi.mocked(filterObservations).mockImplementation(filtreReel as unknown as typeof filterObservations)
    const especes = new Map(mockSpeciesData)
    especes.set('sp-CR-ssp', makeSpecies('sp-CR-ssp', 'CR', ['PN'], 'Sous-espèce CR vern', 'Oiseaux'))
    const observations = [
      ...mockObservations.map(o => (o['Cd Ref'] === 'sp-CR' ? { ...o, 'Cd Ref Sp': 'sp-CR' } : o)),
      { 'Cd Ref': 'sp-CR-ssp', 'Cd Ref Sp': 'sp-CR', 'Nb Obs': 4, 'An Obs': 2024, 'Insee (Synthese!Insee)': '80021' },
    ]
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: new Map([['80021', { ...mockCommuneData.get('80021')!, observations }]]),
      speciesData: verdicts(especes),
      filters: makeFilters({ selectedEspece }),
    } as ReturnType<typeof useAppStore>)
    render(<ListePatrimoniale codeZone="80021" />)
  }

  it('une SSES sélectionnée met en valeur la ligne de son espèce, compteur sur ses seules observations', () => {
    rendreAvecSses('sp-CR-ssp')
    expect(screen.queryByText('Sous-espèce CR vern')).not.toBeInTheDocument()
    expect(ligne('Espèce CR vern').className).toContain('text-(--color-on-accent)')
    expect(ligne('Espèce EN vern').className).toContain('text-gray-300')
    expect(screen.getByText('1 espèces • 4 observations')).toBeInTheDocument()
  })

  it('l’espèce sélectionnée : le compteur ne somme pas ses SSES, comme le reste de la page', () => {
    rendreAvecSses('sp-CR')
    expect(ligne('Espèce CR vern').className).toContain('text-(--color-on-accent)')
    expect(screen.getByText('1 espèces • 8 observations')).toBeInTheDocument()
  })

  it('sans sélection : aucune ligne grisée, compteur sur toute la liste', () => {
    rendreAvec(null)
    expect(ligne('Espèce CR vern').className).not.toContain('text-gray-300')
    expect(ligne('Espèce EN vern').className).not.toContain('text-gray-300')
    expect(screen.getByText('8 espèces • 45 observations')).toBeInTheDocument()
  })
})

describe('extractListePatrimoniale', () => {
  // Test 21 — Espèce LC absente de l'export
  it("exclut les espèces LC de l'export", () => {
    const result = extractListePatrimoniale(communeForExtract as any, verdicts(mockSpeciesData))
    const nomsSci = result.rows.map(r => r[0])
    expect(nomsSci).not.toContain('Espèce sp-LC')
  })

  // Test 22 — Espèce CR présente, colonne Statut LR = 'CR'
  it('inclut les espèces CR avec le bon statut LR', () => {
    const result = extractListePatrimoniale(communeForExtract as any, verdicts(mockSpeciesData))
    const crRow = result.rows.find(r => r[0] === 'Espèce sp-CR')
    expect(crRow).toBeDefined()
    expect(crRow![3]).toBe('CR')
  })

  // Test 23 — Espèce protégée → colonne Protection = 'Oui'
  it('indique Protection=Oui pour les espèces avec statut non-LR', () => {
    const result = extractListePatrimoniale(communeForExtract as any, verdicts(mockSpeciesData))
    const pnRow = result.rows.find(r => r[0] === 'Espèce sp-PN')
    expect(pnRow).toBeDefined()
    expect(pnRow![4]).toBe('Oui')
  })

  // Test 24 : les 7 colonnes d'avant, puis « Nom français » en dernier
  // (série backlog-noms-fr, story 4, D-N12 : une colonne s'ajoute, aucune ne bouge).
  it('retourne les 7 colonnes d’avant, puis « Nom français » en dernier', () => {
    const result = extractListePatrimoniale(communeForExtract as any, verdicts(mockSpeciesData))
    expect(result.headers).toHaveLength(8)
    expect(result.headers).toEqual([
      'Nom scientifique', 'Nom vernaculaire', 'Groupe', 'Statut LR',
      'Protection', 'Nb observations', 'Dernière année', 'Nom français',
    ])
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la colonne « Espèce » nomme l'espèce par son nom
 * français (`nomFrancaisEspece`, D-N4), jamais par la liste `nom_vern` brute ; le latin vient en
 * second (colonne « Nom scientifique », sous-ligne sous `sm`), en italique. Sans nom français, le
 * latin seul, une fois, en italique. Le clic pose toujours le `cd_ref` (D-N2).
 */
describe('ListePatrimoniale : noms français (backlog-noms-fr)', () => {
  const avec = (especes: Array<[string, ReturnType<typeof makeSpecies>]>) => {
    vi.mocked(useAppStore).mockReturnValue({
      ...defaultStoreState,
      communeData: new Map([
        ['80021', {
          nom: 'Amiens',
          observations: especes.map(([cdRef]) => ({ 'Cd Ref': cdRef, 'Nb Obs': 5, 'An Obs': 2023, 'Insee (Synthese!Insee)': '80021' })),
          phenologie: [],
          totalObs: 5 * especes.length,
          totalEsp: especes.length,
        }],
      ]),
      speciesData: verdicts(new Map(especes)),
    } as ReturnType<typeof useAppStore>)
  }

  it('« Citron » en principal, *Gonepteryx rhamni* en second, jamais la liste brute', () => {
    avec([['54383', { ...makeSpecies('54383', 'VU', [], 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'), nomValide: 'Gonepteryx rhamni' }]])
    render(<ListePatrimoniale codeZone="80021" />)
    const ligne = screen.getAllByRole('row')[1]
    const cellules = within(ligne).getAllByRole('cell')
    expect(within(cellules[0]).getByText('Citron')).not.toHaveClass('italic')
    expect(within(cellules[1]).getByText('Gonepteryx rhamni').tagName).toBe('EM')
    expect(ligne.textContent).not.toMatch(/Limon|\(Le\)/)
    expect(within(ligne).getByRole('link').getAttribute('aria-label')).toBe('Ouvrir la fiche de Citron')
    fireEvent.click(ligne)
    expect(mockApplyFilterEvent).toHaveBeenCalledWith(expect.objectContaining({ filterKey: 'selectedEspece', value: '54383' }))
  })

  it('espèce sans nom français : le latin seul, une fois sur la ligne, en italique', () => {
    avec([['999', { ...makeSpecies('999', 'CR'), nomVern: '', nomValide: 'Xus yus' }]])
    render(<ListePatrimoniale codeZone="80021" />)
    const ligne = screen.getAllByRole('row')[1]
    const occurrences = within(ligne).getAllByText('Xus yus')
    expect(occurrences).toHaveLength(1)
    expect(occurrences[0]).toHaveClass('italic')
    expect(within(ligne).getAllByRole('cell')[1].textContent).toBe('—')
  })

  it('suite « tris » : la colonne « Espèce » trie sur le nom affiché, le latin départage', () => {
    // Brut : « Pie » < « Pie, Agasse » ; affiché : deux « Pie », le latin les départage ; un nom
    // sans traduction se range par son latin parmi les noms français.
    avec([
      ['1', { ...makeSpecies('1', 'CR'), nomVern: 'Pie', nomValide: 'Zus zus' }],
      ['2', { ...makeSpecies('2', 'CR'), nomVern: 'Pie, Agasse', nomValide: 'Aus aus' }],
      ['3', { ...makeSpecies('3', 'CR'), nomVern: '', nomValide: 'Nus nus' }],
      ['4', { ...makeSpecies('4', 'CR'), nomVern: 'Merle noir', nomValide: 'Turdus merula' }],
    ])
    render(<ListePatrimoniale codeZone="80021" />)
    fireEvent.click(screen.getByText('Espèce').closest('th')!)
    const latins = screen.getAllByRole('row').slice(1).map((tr) => within(tr).getAllByRole('cell')[1].textContent)
    expect(latins).toEqual(['Turdus merula', '—', 'Aus aus', 'Zus zus'])
  })
})
