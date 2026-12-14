// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `<FicheTaxonSupraContent>` orchestrateur réel. Story 9-7 (AC2/AC9/AC10).
 *
 * Le hook `useFicheTaxonData` est mocké pour piloter les états (loading / chargé
 * / données limitées / erreur). Les sections lourdes (charts Nivo, carte
 * MapLibre) sont mockées — on teste l'orchestration, pas leur rendu interne.
 *
 * Vérifie : identité + fil TOUJOURS rendus, bandeau statuts agrégé, bascule
 * DonneesLimitees, libellé retour contextuel (AC9), absence d'import store.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

// story 18-56 — le binding appelle `useRouter()` (navigation du clic barre topEspeces) ; hors
// contexte App Router next/navigation jette ⇒ stub minimal (push no-op) pour le rendu en test.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

// ─── Mocks ────────────────────────────────────────────────────────────────────
const useFicheTaxonDataMock = vi.fn()
vi.mock('@/hooks/useFicheTaxonData', () => ({
  useFicheTaxonData: (...args: unknown[]) => useFicheTaxonDataMock(...args),
  DONNEES_LIMITEES_THRESHOLD: 5,
}))

vi.mock('../sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: (props: {
    rangs?: Array<{ rang: string; label: string; cdRef: number | null }>
    rangCourant?: string
    fromHref?: string | null
  }) => (
    <div
      data-testid="fil-ariane"
      data-rangs={JSON.stringify(props.rangs ?? [])}
      data-rang-courant={props.rangCourant ?? ''}
      data-from={props.fromHref ?? ''}
    />
  ),
}))

// prep-postEpic15-3 : le monolithe TaxonStatsRelations est décomposé — le binding réel rend
// les feuilles analytiques (mockées ici pour éviter le canvas Nivo en jsdom).
vi.mock('../sections/EspeceKpiCards', () => ({
  TaxonKpiCards: () => <div data-testid="taxon-kpi" />,
}))

// B6 : `prechargerCarteOccurrence` est un mock à part — permet d'asserter qu'il est
// appelé, y compris pendant `loading: true`. `vi.hoisted` est nécessaire : `vi.mock`
// est lui-même hissé au-dessus de tout `const` du fichier.
const { mockPrechargerCarteOccurrence } = vi.hoisted(() => ({ mockPrechargerCarteOccurrence: vi.fn() }))
vi.mock('../sections/EspeceMapClientLoader', () => ({
  default: (props: { ariaLabelOverride?: string; maillesEndpoint?: string }) => (
    <div
      data-testid="taxon-map"
      data-aria={props.ariaLabelOverride ?? ''}
      data-endpoint={props.maillesEndpoint ?? ''}
    />
  ),
  prechargerCarteOccurrence: mockPrechargerCarteOccurrence,
}))

vi.mock('../sections/TaxonEspecesTable', () => ({
  TaxonEspecesTable: (props: { total: number; especes: unknown[]; fromHref?: string | null }) => (
    <div
      data-testid="taxon-especes-table"
      data-total={props.total}
      data-rows={(props.especes ?? []).length}
      data-from={props.fromHref ?? ''}
    />
  ),
}))

// Section « À propos » (prep-postepic10-14) — stub : rendu testé dans
// sections/__tests__/TaxonAPropos.test.tsx (évite un fetch /description réel ici).
vi.mock('../sections/TaxonAPropos', () => ({
  default: ({ rang, cdRef }: { rang: string; cdRef: number }) => (
    <div data-testid="taxon-apropos" data-rang={rang} data-cd-ref={cdRef} />
  ),
}))

// Duo « En quelques mots » scindé (story 16-10) — stub : rendu testé dans
// especes/__tests__/FicheEnQuelquesMotsDuo.test.tsx (évite des fetch /repartition + /media ici).
// Le mock doit ré-exporter les clés nommées consommées par le `switch` de l'explorable.
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: ({ nomScientifique }: { nomScientifique: string }) => (
    <div data-testid="en-quelques-mots" data-nom={nomScientifique} />
  ),
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))

import { FicheTaxonSupraContent } from '../FicheTaxonSupraContent'
import type { TaxonIdentiteServer } from '@/lib/especeServerData'
import { layoutEspeceSansLigne } from '@/test/ordreHistoriqueFiche'

const IDENTITE: TaxonIdentiteServer = {
  cdRef: 10000,
  rang: 'famille',
  lbNom: 'Paridae',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cdRefAncetres: { regne: 1, phylum: 2, classe: 3, ordre: 4, famille: 10000 },
}

const STATS_OK = {
  kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 },
  // Story 18-3 (wahoo) : le seed taxon par défaut enrichi rend 4 feuilles temporelles non-cube —
  // `phenologie` + `radialBarPheno` (consomment `pheno`), `observationsAnnuelles` + `richesseAnnuelle`
  // (consomment `annuel`). Le cluster cube nouvellement seedé (treemap/statutsReglementaires/sankey/
  // bump) reste gaté-absent ici (aucune donnée cube dans la fixture). Champs alignés sur le contrat
  // TaxonStatsPayload (fallback `[]`).
  pheno: [],
  annuel: [],
  decouvertes: [],
  anMois: [],
}

const ESPECES_OK = {
  especes: [],
  statutsAgreges: {
    nbTotal: 24, nbLR: 4, parCategorie: { EN: 1, VU: 2, NT: 1, LC: 18 },
    nbProtegees: 6, nbZnieff: 3,
  },
}

function mockState(over: Partial<{
  loading: boolean
  error: string | null
  data: { stats: unknown; especes: unknown }
  donneesLimitees: boolean
  territoires: unknown
}> = {}) {
  useFicheTaxonDataMock.mockReturnValue({
    loading: false,
    error: null,
    data: { stats: STATS_OK, especes: ESPECES_OK },
    donneesLimitees: false,
    // 15-10b : matière territoriale (15-9). `null` ⇒ pas de filtre exposé ; le corps
    // explorable dérive `donneesLimitees` DYNAMIQUE depuis kpi.nb_obs (garde A.8).
    territoires: null,
    ...over,
  })
}

beforeEach(() => { useFicheTaxonDataMock.mockReset() })

// ⚠️ `deriveBackLabel` a été SUPPRIMÉ (story `backlog-retour-fiche-monde-intrinseque`) :
// c'était le second des deux chemins de calcul dont la divergence produisait S2. Les
// libellés contextuels sont désormais couverts, avec leur destination, par
// `src/lib/__tests__/backNavigation.test.ts`.

describe('<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> — état chargé', () => {
  beforeEach(() => mockState())

  it('rend le bouton retour contextuel vers fromHref', () => {
    render(
      <FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" fromHref="/territoire/com/80021" initialIdentite={IDENTITE} />
    )
    const link = screen.getByRole('link', { name: /retour au territoire/i })
    expect(link.getAttribute('href')).toBe('/territoire/com/80021')
  })

  // ⚠️ CONTRAT INVERSÉ par `backlog-retour-fiche-monde-intrinseque` : une fiche taxon
  // appartient au monde ESPÈCE. Sans provenance, elle repliait sur l'accueil TERRITOIRE
  // — un monde où le visiteur n'était peut-être jamais passé (S1) — en écrivant
  // « Retour » alors qu'aucune provenance n'avait été constatée (D5).
  // ⚠️ `next/link` normalise le slash final d'après `__NEXT_TRAILING_SLASH`, injecté au BUILD
  // (absent en jsdom) : l'oracle de href est tolérant ici, le slash étant prouvé sur la valeur
  // résolue (`src/lib/__tests__/backNavigation.test.ts`, AC6).
  it('sans provenance : repli intrinsèque sur l’accueil espèces, sans prétendre à un retour', () => {
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    const link = screen.getByRole('link', { name: /^Toutes les espèces$/i })
    expect(link.getAttribute('href')).toMatch(/^\/especes\/?$/)
  })

  it('⭐ S2 — `?from=/especes` : libellé et destination désignent enfin le même monde', () => {
    render(
      <FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" fromHref="/especes" initialIdentite={IDENTITE} />
    )
    const link = screen.getByRole('link', { name: /retour aux espèces/i })
    expect(link.getAttribute('href')).toMatch(/^\/especes\/?$/)
  })

  it('rend identité (titre Mésanges français + surtitre Famille) et fil', () => {
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    // Story 18-43 — titre = nom français de l'arbre du vivant (latin conservé en secondaire).
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mésanges')
    // Le surtitre de la TÊTE : la barre du menu de la page (backlog-bandeau-3) rappelle aussi le rang.
    const tete = document.querySelector<HTMLElement>('[data-tete-fiche]')!
    expect(within(tete).getByText('Famille')).toBeInTheDocument()
    const fil = screen.getByTestId('fil-ariane')
    expect(fil.getAttribute('data-rang-courant')).toBe('famille')
    expect(fil.getAttribute('data-from')).toBe('/taxon/famille/10000')
  })

  it('rend les stats + la carte mailles, et PLUS le bandeau statuts agrégé (S4)', () => {
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    // story `backlog-statuts-s4` — l'encart du bandeau d'identité est RETIRÉ : sa fonction est
    // reprise par la visu `fiche.repartitionLr`, rendue dans le flux des stats (et testée là :
    // `BlocRepartitionLr.test.tsx` + l'auto-exclusion dans `FicheTaxonCrossFilterBinding.test.tsx`).
    // L'assertion NÉGATIVE est conservée : elle empêche de le ré-ajouter sans s'en rendre compte.
    expect(screen.queryByText(/sous statut Liste Rouge sur/i)).not.toBeInTheDocument()
    // Story 18-6 : « Phénologie » présent 2× (titre du graphe + chip du chipset, fix P2)
    expect(screen.getAllByText('Phénologie').length).toBeGreaterThan(0)
    const map = screen.getByTestId('taxon-map')
    expect(map.getAttribute('data-endpoint')).toBe('/api/taxons/famille/10000/mailles/')
    // Série `backlog-noms-fr` (D-N1) : l'aria nomme le taxon en français (« Mésanges »).
    expect(map.getAttribute('data-aria')).toMatch(/Carte de densité de famille Mésanges/i)
  })

  it('backlog-noms-fr : famille absente du fichier ⇒ l’aria de la carte dit le latin, une fois', () => {
    render(
      <FicheTaxonSupraContent
        layoutEspece={layoutEspeceSansLigne()}
        rang="famille"
        cdRef="10000"
        initialIdentite={{ ...IDENTITE, lbNom: 'Succineidae' }}
      />,
    )
    const aria = screen.getByTestId('taxon-map').getAttribute('data-aria') ?? ''
    expect(aria).toMatch(/^Carte de densité de famille Succineidae :/)
    expect((aria.match(/Succineidae/g) ?? []).length).toBe(1)
  })

  it('intègre la table « Espèces de ce taxon » (D2, Story 9-8)', () => {
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    const table = screen.getByTestId('taxon-especes-table')
    // total = statutsAgreges.nbTotal (24), fromHref = /taxon/{rang}/{cdRef}
    expect(table.getAttribute('data-total')).toBe('24')
    expect(table.getAttribute('data-from')).toBe('/taxon/famille/10000')
  })

  it('affiche — en titre si initialIdentite absent', () => {
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="ordre" cdRef="999" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('—')
  })
})

describe('<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> — mode dégradé lecture seule (story 18-42)', () => {
  it('rend le bandeau « Taxon trop large » (entre header et stats) quand tooLarge', () => {
    mockState({ territoires: { rows: [], tooLarge: true, count: 277000 } })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    expect(screen.getByTestId('fiche-trop-large')).toBeInTheDocument()
  })

  it('rend le bandeau dégradé quand stats.donneesVolumineuses (≥ 60k, même sous tooLarge)', () => {
    mockState({ data: { stats: { ...STATS_OK, donneesVolumineuses: true }, especes: ESPECES_OK } })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    expect(screen.getByTestId('fiche-trop-large')).toBeInTheDocument()
  })

  it('PAS de bandeau dégradé en régime servi (ni tooLarge ni volumineux)', () => {
    mockState()
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    expect(screen.queryByTestId('fiche-trop-large')).not.toBeInTheDocument()
  })
})

describe('<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> — données limitées (AC2)', () => {
  it('bascule sur DonneesLimitees mais conserve identité + fil', () => {
    mockState({
      data: { stats: { ...STATS_OK, kpi: { ...STATS_OK.kpi, nb_obs: 3 } }, especes: ESPECES_OK },
      donneesLimitees: true,
    })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    // identité + fil toujours rendus (titre français 18-43)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mésanges')
    expect(screen.getByTestId('fil-ariane')).toBeInTheDocument()
    // fallback données limitées, pas de stats/carte/table
    expect(screen.getByLabelText(/Section Données limitées/i)).toBeInTheDocument()
    expect(screen.queryByText('Phénologie')).not.toBeInTheDocument()
    expect(screen.queryByTestId('taxon-map')).not.toBeInTheDocument()
    expect(screen.queryByTestId('taxon-especes-table')).not.toBeInTheDocument()
  })
})

describe('<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> — états loading / erreur', () => {
  it('écran de chargement BLOQUANT unifié en loading (sous-titre « {rang} : {nom} » via SSR-hint)', () => {
    mockState({ loading: true, data: { stats: null, especes: null } })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    // Toute la page (header + fil + bandeau) est remplacée par l'écran bloquant (cohérence territoire).
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(screen.queryByTestId('fil-ariane')).not.toBeInTheDocument()
    expect(screen.getByText('Chargement des données...')).toBeInTheDocument()
    // Le nom du taxon vient de `initialIdentite.lbNom`, dispo dès le 1ᵉʳ rendu.
    expect(screen.getByText('Famille : Mésanges')).toBeInTheDocument()
  })

  it('B6 — précharge le chunk carte dès le montage MÊME quand loading===true (découplé du gate)', () => {
    mockPrechargerCarteOccurrence.mockClear()
    mockState({ loading: true, data: { stats: null, especes: null } })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    expect(screen.queryByTestId('taxon-map')).not.toBeInTheDocument()
    expect(mockPrechargerCarteOccurrence).toHaveBeenCalledTimes(1)
  })

  it('rend role=alert + bouton retour en erreur', () => {
    mockState({ error: 'Erreur chargement fiche taxon', data: { stats: null, especes: null } })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" fromHref="/territoire/com/80021" initialIdentite={IDENTITE} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /retour au territoire/i })).toBeInTheDocument()
  })
})

describe('<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> — discipline store', () => {
  it("n'importe AUCUN module store Zustand (vérification statique)", async () => {
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const source = fs.readFileSync(path.join(here, '..', 'FicheTaxonSupraContent.tsx'), 'utf8')
    const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/useFiltersStore|useStatsStore|applyFilterEvent|useAppStore/)
  })
})

describe('<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}> — châssis pleine largeur (Story 15-2)', () => {
  it('le <main> applique le gabarit territoire (full-width-layout) et garde son seam testid (AC1)', () => {
    mockState()
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    const main = screen.getByTestId('fiche-taxon-supra-content')
    expect(main.tagName).toBe('MAIN')
    expect(main.className).toContain('full-width-layout')
    expect(main.className).toContain('w-full')
    expect(main.className).not.toContain('max-w-6xl')
  })

  it("flux unifié (fix 12-6) : plus de colonne éditoriale dédiée, blocs éditoriaux pleine largeur (AC1/AC3)", () => {
    mockState()
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    expect(screen.queryByTestId('fiche-colonne-editoriale')).toBeNull()
    for (const id of ['taxon-apropos', 'en-quelques-mots']) {
      expect(screen.getByTestId(id).closest('.max-w-6xl')).toBeNull()
    }
  })

  it('par défaut (sans ordre admin) le groupe analytique PRÉCÈDE les blocs éditoriaux (INV-E)', () => {
    mockState()
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    const stats = screen.getByTestId('fiche-zone-stats')
    for (const id of ['taxon-apropos', 'en-quelques-mots']) {
      const editorial = screen.getByTestId(id)
      expect(stats.compareDocumentPosition(editorial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  /* ⛔ Story `backlog-statuts-s4` — le test « le bandeau statuts agrégé est PLEINE LARGEUR »
   * (prep-postEpic15-1, D4) est retiré AVEC le bandeau qu'il mesurait. Il vérifiait le châssis
   * d'un encart qui n'existe plus ; le remplaçant (`fiche.repartitionLr`) vit DANS le flux des
   * stats, où la largeur est gouvernée par `ficheGetColSpan` et déjà couverte. Ne pas le
   * « restaurer » : il rougirait sur une absence voulue. */

  it("la carte d'erreur est PLEINE LARGEUR (prep-postEpic15-1, D4)", () => {
    mockState({ error: 'Erreur chargement fiche taxon', data: { stats: null, especes: null } })
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    expect(screen.getByRole('alert').closest('.max-w-6xl')).toBeNull()
  })

  it('zone stats remplie (cross-filtering supra 15-10b) ; zone filtres collapsée sans matière territoriale', () => {
    mockState() // territoires: null → aucun filtre exposé (FicheFiltres rend null)
    render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    // Zone stats : porte désormais le chipset + les feuilles analytiques cross-interactives.
    const zoneStats = screen.getByTestId('fiche-zone-stats')
    expect(zoneStats).not.toBeEmptyDOMElement()
    expect(zoneStats.textContent).toContain('Phénologie')
    // Zone filtres : collapsée (pas de matière territoriale → FicheFiltres rend null).
    expect(screen.getByTestId('fiche-zone-filtres')).toBeEmptyDOMElement()
  })

  it('header unifié : Retour modern-card + ?from= préservé dans le gabarit (AC2)', () => {
    mockState()
    render(
      <FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()}
        rang="famille"
        cdRef="10000"
        fromHref="/espece/60630"
        initialIdentite={IDENTITE}
      />
    )
    const link = screen.getByRole('link', { name: /Retour à l'espèce/i })
    expect(link).toHaveAttribute('href', '/espece/60630')
    expect(link.closest('.modern-card.shadow-xl')).not.toBeNull()
  })
})

// ─── Story backlog-bandeau-5 : la fiche dans le bandeau latéral (AC6, AC10, AC16) ─────────────
describe('<FicheTaxonSupraContent> — disposition lateral (backlog-bandeau-5)', () => {
  beforeEach(() => mockState())
  const lateral = () => {
    const monde = layoutEspeceSansLigne()
    return { ...monde, presentation: { ...monde.presentation, disposition: 'lateral' as const } }
  }

  it('la tête, une seule, est dans le bandeau latéral, en colonne ; le flux est dans la colonne des graphiques', () => {
    const { container } = render(<FicheTaxonSupraContent layoutEspece={lateral()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    const bandeau = container.querySelector('[data-bandeau-lateral]')
    expect(bandeau).not.toBeNull()
    expect(container.querySelectorAll('[data-tete-fiche]')).toHaveLength(1)
    expect(bandeau!.querySelector('[data-tete-fiche]')!.hasAttribute('data-tete-colonne')).toBe(true)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(container.querySelector('[data-une-colonne] [data-pile-cadres]')).not.toBeNull()
    // Plus de bouton flottant ni de zone Filtres en page (AC10, D5-5).
    expect(document.querySelector('[data-testid="section-toc-trigger"]')).toBeNull()
    expect(document.querySelector('[data-sommaire-reserve]')).toBeNull()
  })

  it('classique : aucun des attributs du bandeau latéral (AC16)', () => {
    const { container } = render(<FicheTaxonSupraContent layoutEspece={layoutEspeceSansLigne()} rang="famille" cdRef="10000" initialIdentite={IDENTITE} />)
    for (const sel of ['[data-mise-en-page-laterale]', '[data-bandeau-lateral]', '[data-une-colonne]', '[data-tete-colonne]']) {
      expect(container.querySelector(sel)).toBeNull()
    }
    expect(container.querySelectorAll('[data-tete-fiche]')).toHaveLength(1)
  })
})
