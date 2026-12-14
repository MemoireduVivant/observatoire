// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 8-5 AC8 — `<FicheEspeceContent>` après alignement pattern fiche
 * territoire (bouton retour stylé AC10, h2 sections AC11, intégration
 * `<EspeceIdentite>` AC5). Étend les tests Story 8-4 (fil d'Ariane + bouton
 * retour + skeleton).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

// --- Mocks ---

vi.mock('@/hooks/useFicheEspeceData', () => ({
  useFicheEspeceData: vi.fn(),
}))

// Story 9-6 : nouvelle signature `rangs[]` + rangCourant + fromHref. Le mock
// sérialise rangs en JSON pour assertions sur les libellés + cd_ref propagés.
vi.mock('../sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: (props: {
    rangs?: Array<{ rang: string; label: string; cdRef: number | null }>
    genre?: string | null
    rangCourant?: string
    fromHref?: string | null
  }) => (
    <div
      data-testid="fil-ariane"
      data-rangs={JSON.stringify(props.rangs ?? [])}
      data-rang-courant={props.rangCourant ?? ''}
      data-genre={props.genre ?? ''}
      data-from={props.fromHref ?? ''}
    />
  ),
}))

vi.mock('../sections/EspeceIdentite', () => ({
  EspeceTitreCard: ({ identite }: { identite: { lb_nom: string; nom_vern: string | null } }) => (
    <div
      data-testid="espece-titre"
      data-lb-nom={identite.lb_nom}
      data-nom-vern={identite.nom_vern ?? ''}
    />
  ),
}))

// L'organe statut de la fiche espèce (`fiche.statutsDetail`). Le mock portait sur
// `EspeceStatutsBar` (même fichier que la carte de titre) jusqu'au retrait de l'encart
// consolidé, le 2026-08-06 — c'est le RÔLE qui est testé ici, pas le composant.
vi.mock('../sections/BlocStatutsEspece', () => {
  const Bloc = ({ statuts }: { statuts: Array<{ cd_type_statut: string }> }) => (
    <div data-testid="espece-statuts-detail" data-count={statuts.length} />
  )
  return { BlocStatutsEspece: Bloc, default: Bloc }
})

// prep-postEpic15-3 : le monolithe EspeceStatsRelations est décomposé — le binding réel rend
// les feuilles analytiques (mockées pour éviter le canvas Nivo en jsdom). `espece-kpi` sert de
// proxy « famille analytique montée ».
vi.mock('../sections/EspeceKpiCards', () => ({
  default: () => <div data-testid="espece-kpi" />,
  TaxonKpiCards: () => <div data-testid="espece-kpi" />,
}))
vi.mock('../sections/DonneesLimitees', () => ({
  default: ({ nbObs, observations }: { nbObs: number; observations: unknown[] }) => (
    <div
      data-testid="donnees-limitees"
      data-nb-obs={nbObs}
      data-obs-count={observations.length}
    />
  ),
}))

// B6 : `prechargerCarteOccurrence` est un mock à part — permet aux tests ci-dessous
// d'asserter qu'il est appelé, y compris dans les cas `loading: true`. `vi.hoisted`
// est nécessaire : `vi.mock` est lui-même hissé au-dessus de tout `const` du fichier.
const { mockPrechargerCarteOccurrence } = vi.hoisted(() => ({ mockPrechargerCarteOccurrence: vi.fn() }))
vi.mock('../sections/EspeceMapClientLoader', () => ({
  default: ({ cdRef, urlMap, nbObs, nbCommunes }: { cdRef: number; urlMap?: string; nbObs: number; nbCommunes: number }) => (
    <div
      data-testid="espece-map"
      data-cd-ref={cdRef}
      data-url-map={urlMap ?? ''}
      data-nb-obs={nbObs}
      data-nb-communes={nbCommunes}
    />
  ),
  prechargerCarteOccurrence: mockPrechargerCarteOccurrence,
}))

// Section « À propos » (prep-postepic10-14) — stub : son rendu propre est testé dans
// sections/__tests__/TaxonAPropos.test.tsx (évite un fetch /description réel ici).
vi.mock('../sections/TaxonAPropos', () => ({
  default: ({ rang, cdRef }: { rang: string; cdRef: number }) => (
    <div data-testid="taxon-apropos" data-rang={rang} data-cd-ref={cdRef} />
  ),
}))

// Duo « En quelques mots » scindé (story 16-10) — stub : son rendu propre (carte +
// carrousel + masquage par-stat + getColSpan) est testé dans
// especes/__tests__/FicheEnQuelquesMotsDuo.test.tsx (évite des fetch /repartition + /media ici).
// Le mock doit ré-exporter les clés nommées consommées par le `switch` de l'explorable.
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: ({ nomScientifique }: { nomScientifique: string }) => (
    <div data-testid="en-quelques-mots" data-nom={nomScientifique} />
  ),
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))

import { useFicheEspeceData } from '@/hooks/useFicheEspeceData'
import { FicheEspeceContent } from '../FicheEspeceContent'
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'
import { layoutEspeceSansLigne } from '@/test/ordreHistoriqueFiche'

const mockUse = vi.mocked(useFicheEspeceData)

const IDENTITE_ROW = {
  cd_ref: '60630',
  lb_nom: 'Lutra lutra',
  nom_complet: 'Lutra lutra (Linnaeus, 1758)',
  nom_vern: "Loutre d'Europe",
  lb_auteur: '(Linnaeus, 1758)',
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  genre: 'Lutra',
  cdRefAncetres: {
    regne: 100,
    phylum: 200,
    classe: 300,
    ordre: 400,
    famille: 500,
  },
}

const STATUTS_FIXTURE = [
  {
    cd_type_statut: 'LRN',
    code_statut: 'VU',
    label_statut: 'VU',
    cd_sig: null,
    lb_type_statut: 'Liste Rouge nationale',
    regroupement_type: 'Liste rouge',
  },
]

// Stats payload type-safe pour les fixtures (kpi ≥ 5 obs → pas de DonneesLimitees)
const STATS_FIXTURE = {
  kpi: { nb_obs: 100, nb_communes: 12, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 100 }],
  topTerritoires: { type: 'com', items: [] },
}

const STATS_LIMITEES = {
  kpi: { nb_obs: 2, nb_communes: 1, an_min: 2020, an_max: 2024 },
  pheno: [],
  topTerritoires: { type: 'com', items: [] },
}

// Helper pour bâtir un retour useFicheEspeceData (Story 8-6 — ajout observations + donneesLimitees)
function makeReturn(overrides: Partial<{
  loading: boolean
  error: string | null
  identite: typeof IDENTITE_ROW | null
  statuts: typeof STATUTS_FIXTURE
  stats: typeof STATS_FIXTURE | null
  observations: { observations: Array<{ id: number; date: string; an: number; mois: number; jour: number; observateur: string }> } | null
  donneesLimitees: boolean
}> = {}) {
  return {
    loading: overrides.loading ?? false,
    error: overrides.error ?? null,
    data: {
      identite: overrides.identite === null
        ? null
        : { identite: overrides.identite ?? IDENTITE_ROW, statuts: overrides.statuts ?? [] },
      stats: overrides.stats === undefined ? null : overrides.stats,
      observations: overrides.observations ?? null,
    },
    donneesLimitees: overrides.donneesLimitees ?? false,
  } as ReturnType<typeof useFicheEspeceData>
}

beforeEach(() => { mockUse.mockReset() })

describe('FicheEspeceContent — bouton retour stylé (AC10)', () => {
  beforeEach(() => {
    mockUse.mockReturnValue(makeReturn())
  })

  it('rend le bouton retour dans une `modern-card shadow-xl` avec `←` en text-gradient', () => {
    render(
      <FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" fromHref="/territoire/com/80021" />
    )
    const link = screen.getByTestId('fiche-back-link')
    const card = link.closest('.modern-card.shadow-xl')
    expect(card).not.toBeNull()

    const arrow = within(card as HTMLElement).getByText('←')
    expect(arrow.className).toContain('text-gradient')
    expect(arrow.getAttribute('aria-hidden')).toBe('true')
  })

  // ⚠️ Le libellé attendu ici est le CATÉGORIEL générique (« Retour au territoire »),
  // pas un libellé nommé : le composant appelle `resolveBack(fromHref, 'espece')` à deux
  // arguments — la page courante ne détient pas le nom de sa PROVENANCE (D4 le prévoit
  // explicitement, et interdit de l'encoder dans l'URL). Titrer ce test « NOMME sa
  // catégorie » envoyait chercher un oracle de nommage là où il n'y en a pas.
  it('href pointe vers fromHref quand présent, avec le libellé CATÉGORIEL de sa cible', () => {
    render(
      <FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" fromHref="/territoire/com/80021" />
    )
    const link = screen.getByRole('link', { name: /retour au territoire/i })
    expect(link).toHaveAttribute('href', '/territoire/com/80021')
  })

  // ⚠️ Story `backlog-retour-fiche-monde-intrinseque` — CONTRAT INVERSÉ ICI.
  // Avant : `/territoires` + le mot « Retour », sur une fiche du monde ESPÈCE que le
  // visiteur pouvait n'avoir jamais atteinte depuis le monde territoire. Le repli est
  // désormais INTRINSÈQUE à la route (D2), et le mot « Retour » n'est écrit QUE si une
  // provenance a été constatée (D5) — un visiteur arrivé par QR code n'a pas de « avant ».
  // ⚠️ Oracle de href : `/especes\/?` et non `/especes/` strict. `next/link` normalise le
  // slash final d'après `__NEXT_TRAILING_SLASH`, injecté au BUILD par DefinePlugin — donc
  // absent en jsdom, où le Link rend `/especes`. Le slash lui-même (AC6/D7) est prouvé deux
  // fois ailleurs : sur la valeur résolue (`backNavigation.test.ts`) et, ci-dessous, sur le
  // DOM avec la variable posée. Asserter `/especes/` strict ici testerait l'environnement.
  const ACCUEIL_ESPECES_RENDU = /^\/especes\/?$/

  it('sans provenance : repli intrinsèque sur l’accueil espèces, et le libellé ne prétend pas', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const link = screen.getByRole('link', { name: /^Toutes les espèces$/i })
    expect(link.getAttribute('href')).toMatch(ACCUEIL_ESPECES_RENDU)
    expect(link.textContent).not.toMatch(/Retour/)
  })

  it('idem quand fromHref est explicitement null', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" fromHref={null} />)
    expect(screen.getByTestId('fiche-back-link').getAttribute('href')).toMatch(ACCUEIL_ESPECES_RENDU)
  })

  it('⭐ S2 — `?from=/especes` ne dit plus « territoires »', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" fromHref="/especes" />)
    const link = screen.getByRole('link', { name: /retour aux espèces/i })
    expect(link.getAttribute('href')).toMatch(ACCUEIL_ESPECES_RENDU)
  })

  it('⭐ AC6 — sous la config RÉELLE du projet, le lien rendu porte le slash (zéro 308)', () => {
    // `trailingSlash: true` (next.config.js) ⇒ `/especes` déclencherait un 308 de
    // normalisation à CHAQUE clic. On rejoue ici la seule chose que jsdom ne sait pas :
    // la valeur que le build injecte.
    vi.stubEnv('__NEXT_TRAILING_SLASH', 'true')
    try {
      render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
      expect(screen.getByTestId('fiche-back-link')).toHaveAttribute('href', '/especes/')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('ne contient plus l\'ancien style text-gray-700 sur le bouton retour', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const link = screen.getByTestId('fiche-back-link')
    expect(link.className).not.toContain('text-gray-700')
  })
})

describe('FicheEspeceContent — intégration des cartes d’identité (AC5, AC8.1)', () => {
  it('rend <EspeceTitreCard> + l’organe statut (visu analytique) quand data prête', () => {
    // prep-postEpic15-3 / C3 : les statuts sont une visu analytique → requiert `stats` prêt
    // (la famille analytique est montée). Le titre, lui, reste dans le header.
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE, statuts: STATUTS_FIXTURE }))

    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)

    const titre = screen.getByTestId('espece-titre')
    expect(titre).toHaveAttribute('data-lb-nom', 'Lutra lutra')
    expect(titre).toHaveAttribute('data-nom-vern', "Loutre d'Europe")

    expect(screen.getByTestId('espece-statuts-detail')).toHaveAttribute('data-count', '1')
    // ⛔ UN SEUL organe statut. ⚠️ Ne PAS écrire ici un `queryByTestId('espece-statuts-bar')`
    // (une version antérieure le faisait) : ce testid était produit par le mock de
    // `EspeceStatutsBar`, supprimé avec l'encart — l'assertion ne pouvait donc plus jamais
    // rougir, tout en se présentant en commentaire comme le verrou du retrait. On compte les
    // organes réellement montés, ce qui reste vrai quel que soit le nom du revenant.
    expect(screen.getAllByTestId(/^espece-statuts/)).toHaveLength(1)
  })

  it('écran de chargement BLOQUANT unifié en loading (pas de <EspeceTitreCard>)', () => {
    mockUse.mockReturnValue(makeReturn({ loading: true, identite: null }))

    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" initialNom="Loutre d'Europe" />)

    // Le header complet est remplacé par l'écran de chargement bloquant (cohérence territoire).
    expect(screen.queryByTestId('espece-titre')).not.toBeInTheDocument()
    expect(screen.getByText('Chargement des données...')).toBeInTheDocument()
    // Sous-titre « Espèce : {nom} » alimenté par le SSR-hint `initialNom` dès le 1ᵉʳ rendu.
    expect(screen.getByText("Espèce : Loutre d'Europe")).toBeInTheDocument()
  })

  it('n\'invoque pas l’organe statut quand la liste statuts est vide (stats prêt, statuts vides)', () => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))

    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.queryByTestId('espece-statuts-detail')).not.toBeInTheDocument()
  })
})

describe('FicheEspeceContent — h2 sections alignées pattern territoire (AC11)', () => {
  beforeEach(() => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
  })

  it('le <h2> "Identité" n\'existe plus — c\'est le <h1> du nom qui remplit ce rôle', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(
      screen.queryByRole('heading', { level: 2, name: /^Identité$/i })
    ).not.toBeInTheDocument()
  })

  it('chaque <h2> des sections titrées contient une icône Lucide et applique color: var(--color-primary-ink-site)', () => {
    const { container } = render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    // prep-postEpic15-3 : la section "stats" est désormais un conteneur a11y SANS h2 titré
    // (le titre « Statistiques » vit dans le chipset FicheStatsToggle). Restent les sections
    // titrées breadcrumb (éditorial) + carte (analytique, rendue par le binding).
    const sections = ['breadcrumb', 'carte']
    sections.forEach((key) => {
      const section = container.querySelector<HTMLElement>(`[data-section-key="${key}"]`)
      expect(section, `section ${key} doit exister`).not.toBeNull()
      const h2 = section!.querySelector('h2')
      expect(h2, `h2 dans section ${key}`).not.toBeNull()
      expect(h2!.style.color).toBe('var(--color-primary-ink-site)')
      const icon = h2!.querySelector('svg[aria-hidden="true"]')
      expect(icon, `icône Lucide dans h2 ${key}`).not.toBeNull()
    })
  })

  it('le DOM ne contient qu\'un seul <h1> (notes de développement §10) — porté par <EspeceTitreCard>', () => {
    // Mock EspeceTitreCard pour rendre un vrai <h1> (par défaut le mock retourne un <div>)
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const h1s = screen.queryAllByRole('heading', { level: 1 })
    // Le mock EspeceTitreCard rend un <div data-testid="espece-titre"> sans <h1>.
    // On vérifie qu'aucun <h1> rogue n'est ajouté par FicheEspeceContent lui-même
    // (sections sœurs ne doivent rendre que des <h2>).
    expect(h1s).toHaveLength(0)
  })

  it('ne contient plus l\'ancien <h2> "Contenu à venir (Story 8-5)" placeholder identité', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(
      screen.queryByText(/Contenu à venir \(Story 8-5\)/i)
    ).not.toBeInTheDocument()
  })

  it("rend la famille analytique (chipset + visus) dans la zone stats quand stats prêt et donneesLimitees=false", () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    // Chipset utilisateur monté + visu KPI rendue (proxy famille analytique).
    expect(screen.getByRole('heading', { name: 'Statistiques' })).toBeInTheDocument()
    expect(screen.getByTestId('espece-kpi')).toBeInTheDocument()
    expect(screen.queryByTestId('donnees-limitees')).not.toBeInTheDocument()
  })

  it("remplace la famille analytique par <DonneesLimitees> quand donneesLimitees=true (AC6)", () => {
    mockUse.mockReturnValue(makeReturn({
      stats: STATS_LIMITEES,
      donneesLimitees: true,
      observations: {
        observations: [
          { rang: 1, date: '2024-05-12', an: 2024, mois: 5, jour: 12, observateur: 'Anonyme' },
          { rang: 2, date: '2020-06-03', an: 2020, mois: 6, jour: 3, observateur: 'Anonyme' },
        ],
      },
    }))

    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.getByTestId('donnees-limitees')).toBeInTheDocument()
    expect(screen.queryByTestId('espece-kpi')).not.toBeInTheDocument()
    expect(screen.getByTestId('donnees-limitees')).toHaveAttribute('data-nb-obs', '2')
    expect(screen.getByTestId('donnees-limitees')).toHaveAttribute('data-obs-count', '2')
  })

  it("GARDE la section carte sous le seuil — crochet lowVolumeReadable (story 18-1)", () => {
    // Story 18-1 : la carte est désormais « lisible à faible volume » → elle reste rendue
    // sous le seuil (les points d'une espèce rare = l'info la plus précieuse), AU-DESSUS du
    // fallback. Inversion assumée de l'ancien UX §6.3 « masque la carte ».
    mockUse.mockReturnValue(makeReturn({
      stats: STATS_LIMITEES,
      donneesLimitees: true,
      observations: { observations: [] },
    }))

    const { container } = render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(container.querySelector('[data-section-key="carte"]')).not.toBeNull()
    // Le fallback « Données limitées » reste rendu à côté de la carte.
    expect(screen.getByTestId('donnees-limitees')).toBeInTheDocument()
    // L'identité et le fil d'Ariane restent rendus (UX §6.3)
    expect(screen.getByTestId('fil-ariane')).toBeInTheDocument()
    expect(screen.getByTestId('espece-titre')).toBeInTheDocument()
  })
})

describe('FicheEspeceContent — intégration <EspeceMap> (Story 8-7 AC8, AC11)', () => {
  it("rend <EspeceMapClientLoader> dans la section carte quand donneesLimitees=false", () => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.getByTestId('espece-map')).toBeInTheDocument()
  })

  it("rend <EspeceMapClientLoader> sous le seuil — lisible à faible volume (story 18-1)", () => {
    // Story 18-1 : la carte démasquée sous le seuil. Inverse l'ancien AC8 Story 8-7 (carte
    // masquée < 5 obs) ; les charts analytiques (espece-kpi) restent eux masqués.
    mockUse.mockReturnValue(makeReturn({
      stats: STATS_LIMITEES,
      donneesLimitees: true,
      observations: { observations: [] },
    }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.getByTestId('espece-map')).toBeInTheDocument()
    // Les KPI re-dérivés (proxy famille analytique) restent masqués sous le seuil.
    expect(screen.queryByTestId('espece-kpi')).not.toBeInTheDocument()
    // La carte reçoit bien les KPI extraits du payload stats (nb_obs/nb_communes du fallback).
    expect(screen.getByTestId('espece-map')).toHaveAttribute('data-nb-obs', '2')
  })

  it("forwarde la prop urlMap au composant carte (AC9)", () => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" urlMap="mailles" />)
    expect(screen.getByTestId('espece-map')).toHaveAttribute('data-url-map', 'mailles')
  })

  it("passe les KPI (nbObs, nbCommunes) extraits du payload stats", () => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const carte = screen.getByTestId('espece-map')
    expect(carte).toHaveAttribute('data-nb-obs', '100')
    expect(carte).toHaveAttribute('data-nb-communes', '12')
    expect(carte).toHaveAttribute('data-cd-ref', '60630')
  })

  it("ne rend PAS la section carte tant que les stats ne sont pas prêtes (skeleton)", () => {
    mockUse.mockReturnValue(makeReturn({ loading: true, stats: null }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.queryByTestId('espece-map')).not.toBeInTheDocument()
  })

  it("B6 — précharge le chunk carte dès le montage MÊME quand loading===true (découplé du gate)", () => {
    mockPrechargerCarteOccurrence.mockClear()
    mockUse.mockReturnValue(makeReturn({ loading: true, stats: null }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.queryByTestId('espece-map')).not.toBeInTheDocument()
    expect(mockPrechargerCarteOccurrence).toHaveBeenCalledTimes(1)
  })
})

describe('FicheEspeceContent — état erreur', () => {
  it('affiche le bouton retour ET le message d\'erreur, masque <EspeceTitreCard>', () => {
    mockUse.mockReturnValue(makeReturn({
      error: 'Erreur chargement fiche espèce',
      identite: null,
    }))

    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/Impossible de charger les données/i)).toBeInTheDocument()
    expect(screen.getByTestId('fiche-back-link')).toBeInTheDocument()
    expect(screen.queryByTestId('espece-titre')).not.toBeInTheDocument()
    expect(screen.queryByTestId('fil-ariane')).not.toBeInTheDocument()
  })
})

describe('FicheEspeceContent — châssis pleine largeur (Story 15-2)', () => {
  beforeEach(() => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
  })

  it('le <main> applique le gabarit territoire (full-width-layout), plus de max-w-6xl racine (AC1)', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const main = screen.getByRole('main')
    expect(main.className).toContain('full-width-layout')
    expect(main.className).toContain('w-full')
    expect(main.className).not.toContain('max-w-6xl')
  })

  it('flux unifié (fix 12-6) : plus de colonne éditoriale dédiée, blocs pleine largeur', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    // La colonne éditoriale dédiée a disparu — chaque bloc vit directement dans le flux unifié.
    expect(screen.queryByTestId('fiche-colonne-editoriale')).toBeNull()
    for (const id of ['taxon-apropos', 'en-quelques-mots']) {
      expect(screen.getByTestId(id).closest('.max-w-6xl')).toBeNull()
    }
  })

  it('par défaut (sans ordre admin) le groupe analytique PRÉCÈDE les blocs éditoriaux (INV-E)', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const stats = screen.getByTestId('fiche-zone-stats')
    for (const id of ['taxon-apropos', 'en-quelques-mots']) {
      const editorial = screen.getByTestId(id)
      // stats AVANT l'éditorial dans le DOM (ordre registre par défaut)
      expect(stats.compareDocumentPosition(editorial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('l’organe statut (visu analytique) vit dans la zone analytique, hors éditorial (C3 + D4)', () => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE, statuts: STATUTS_FIXTURE }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const organe = screen.getByTestId('espece-statuts-detail')
    expect(organe.closest('.max-w-6xl')).toBeNull()
    // dans la zone stats analytique, jamais dans un bloc éditorial
    expect(screen.getByTestId('fiche-zone-stats').contains(organe)).toBe(true)
  })

  it('la carte d\'erreur est PLEINE LARGEUR (prep-postEpic15-1, D4)', () => {
    mockUse.mockReturnValue(makeReturn({ error: 'Erreur chargement fiche espèce', identite: null }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.getByRole('alert').closest('.max-w-6xl')).toBeNull()
  })

  it('remplit la zone stats (cross-filtering 15-10a) ; la zone filtres reste collapsée sans matière territoriale', () => {
    // Story 15-10a (D6) : les emplacements réservés de 15-2 sont désormais remplis.
    // La zone stats porte la surface cross-interactive (charts) ; la zone filtres
    // reste collapsée (vide) quand la matière `/territoires` est absente (mock sans
    // champ `territoires` ⇒ aucun territoire/mois filtrable, FicheFiltres → null).
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const filtres = screen.getByTestId('fiche-zone-filtres')
    const stats = screen.getByTestId('fiche-zone-stats')
    expect(filtres).toBeEmptyDOMElement()
    expect(stats).not.toBeEmptyDOMElement()
    expect(within(stats).getByTestId('espece-kpi')).toBeInTheDocument()
  })

  it('le header (Retour + titre) reste rendu et ?from= préservé dans le gabarit (AC2)', () => {
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" fromHref="/territoire/epci/200070951" />)
    expect(screen.getByTestId('espece-titre')).toBeInTheDocument()
    expect(screen.getByTestId('fiche-back-link')).toHaveAttribute(
      'href',
      '/territoire/epci/200070951'
    )
  })
})

describe('FicheEspeceContent — flux unifié : menus épinglés, contenu en ordre admin (18-14)', () => {
  it('éditoriaux listés en tête → AU-DESSUS de la grille, mais le chipset reste épinglé encore au-dessus', () => {
    mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
    const visuConfig: AdminVisuConfigHistorique = {
      order: {
        fiche: [
          'fiche.positionTaxo', 'fiche.apropos', 'fiche.repartitionMonde', 'fiche.galeriePhotos',
          'fiche.pheno', 'fiche.kpi', 'fiche.topTerritoires', 'fiche.map', 'fiche.statutsDetail',
        ],
      },
    }
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne(visuConfig)} cdRef="60630" visuConfig={visuConfig} />)
    const chipset = screen.getByTestId('fiche-stats-toggle')
    const stats = screen.getByTestId('fiche-zone-stats')
    for (const id of ['taxon-apropos', 'en-quelques-mots']) {
      const editorial = screen.getByTestId(id)
      // story 18-14 (dé-épinglage) : un éditorial listé avant la 1ʳᵉ stat passe AU-DESSUS de la grille.
      expect(editorial.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // mais le chipset « Statistiques » (menu de contrôle) reste ÉPINGLÉ encore au-dessus de l'éditorial.
      expect(chipset.compareDocumentPosition(editorial) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })
})

describe('FicheEspeceContent — fil d\'Ariane cliquable (Story 9-6 AC7)', () => {
  it('passe rangs[] (libellés + cd_ref ancêtres), genre et rangCourant="espece"', () => {
    mockUse.mockReturnValue(makeReturn())
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    const filAriane = screen.getByTestId('fil-ariane')

    expect(filAriane).toHaveAttribute('data-rang-courant', 'espece')
    expect(filAriane).toHaveAttribute('data-genre', 'Lutra')

    const rangs = JSON.parse(filAriane.getAttribute('data-rangs')!)
    expect(rangs).toHaveLength(5)
    expect(rangs[0]).toEqual({ rang: 'regne', label: 'Animalia', cdRef: 100 })
    expect(rangs[4]).toEqual({ rang: 'famille', label: 'Mustelidae', cdRef: 500 })
  })

  it('propage fromHref=/espece/{cdRef} dans le fil (chaîne de retour de la fiche cible)', () => {
    mockUse.mockReturnValue(makeReturn())
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    expect(screen.getByTestId('fil-ariane')).toHaveAttribute('data-from', '/espece/60630')
  })

  it('écran de chargement bloquant masque le fil d\'Ariane en loading', () => {
    mockUse.mockReturnValue(makeReturn({ loading: true, identite: null }))
    render(<FicheEspeceContent layoutEspece={layoutEspeceSansLigne()} cdRef="60630" />)
    // Le fil (comme tout le reste de la page) est remplacé par l'écran bloquant pendant le loading.
    expect(screen.queryByTestId('fil-ariane')).not.toBeInTheDocument()
    expect(screen.getByText('Chargement des données...')).toBeInTheDocument()
  })
})
