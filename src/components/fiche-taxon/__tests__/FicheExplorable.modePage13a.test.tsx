// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les deux explorables en mode « titres dans la page » (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC1, AC2, AC14, AC19) :
 *
 * - plus d'encart « Statistiques » (`FicheStatsToggle`) ni de région analytique titrée ;
 * - le binding est monté UNE fois, enveloppe le flux, et reste monté (inerte) quand la grille cesse
 *   d'être rendue : les éditoriaux ne sont pas remontés ;
 * - toutes les sections indisponibles sur la fiche : le mode reste « page », seuls les groupes sans
 *   titre sont rendus, aucun encart ne revient ;
 * - public : depuis la story 13b (verrou retiré), la même valeur rend le mode page, comme en aperçu.
 */
import React, { useEffect } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/components/fiche-taxon/sections/TaxonAPropos', () => ({ default: () => <div data-testid="apropos" /> }))
vi.mock('@/components/fiche-taxon/sections/TaxonEspecesTable', () => ({ TaxonEspecesTable: () => <div data-testid="taxon-especes-table" /> }))
vi.mock('@/components/fiche-taxon/sections/EspeceCarteOccurrenceSection', () => ({ default: () => <div data-testid="carte-occ" /> }))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="duo" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('@/components/fiche-taxon/sections/FilArianeTaxonomique', () => ({ FilArianeTaxonomique: () => <div data-testid="fil-ariane" /> }))

const montages = { capsule: 0, binding: 0 }
const actifs: Array<boolean | undefined> = []

vi.mock('@/components/fiche-taxon/CapsuleSavoirBloc', () => ({
  CapsuleSavoirBloc: () => {
    useEffect(() => {
      montages.capsule++
    }, [])
    return <div data-testid="capsule" />
  },
}))
vi.mock('@/components/fiche-taxon/FicheStatsToggle', () => ({ default: () => <div data-testid="fiche-stats-toggle" /> }))

/**
 * Le binding simulé : un compteur de montage, et le contrat du fournisseur (sans `children`, la grille
 * historique ; avec, le contexte de rendu, `null` quand il est inerte).
 */
function bindingSimule({ children, actif }: { children?: React.ReactNode; actif?: boolean }) {
  // eslint-disable-next-line react-hooks/rules-of-hooks -- composant simulé, appelé comme un composant
  useEffect(() => {
    montages.binding++
  }, [])
  actifs.push(actif)
  if (children === undefined) return <div data-testid="grille-historique" />
  return (
    <RenduStatFicheProvider value={actif === false ? null : { renderStat: (k) => <div data-testid={`carte-${k}`} />, ecartees: new Set() }}>
      {children}
    </RenduStatFicheProvider>
  )
}
vi.mock('@/components/fiche-taxon/FicheCrossFilterBinding', () => ({ default: (p: never) => bindingSimule(p) }))
vi.mock('@/components/fiche-taxon/FicheTaxonCrossFilterBinding', () => ({ default: (p: never) => bindingSimule(p) }))

import { RenduStatFicheProvider } from '@/contexts/RenduStatFicheContext'
import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../FicheEspeceExplorable'
import FicheTaxonSupraExplorable, { type FicheTaxonSupraExplorableProps } from '../FicheTaxonSupraExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { PreviewProvider } from '@/components/PreviewProvider'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import type { Bloc, Titres } from '@/lib/layoutMonde'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload, TaxonEspecesPayload } from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'

const MATIERE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
    { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 400 },
  ],
}

const BLOCS: readonly Bloc[] = [
  { type: 'section', id: 'sec-saisons', titre: 'Saisons', blocs: [{ type: 'stat', cle: 'phenologie' }, { type: 'stat', cle: 'radialBarPheno' }] },
  { type: 'section', id: 'sec-savoir', titre: 'Le savoir', blocs: [{ type: 'stat', cle: 'fiche.capsule' }] },
]

const statsEspece = (nbObs: number) =>
  ({ kpi: { nb_obs: nbObs, nb_communes: 12, an_min: 1998, an_max: 2025 }, pheno: [{ mois_obs: 6, nb_obs: nbObs }], annuel: [] }) as unknown as EspeceStatsPayload

function espece(opts: { blocs?: readonly Bloc[]; titres?: Titres; apercu?: boolean; nbObs?: number }) {
  const affichage = affichageFicheDeTest('espece', opts.blocs ?? BLOCS, opts.titres ?? 'page')
  const props = {
    cdRef: '4564',
    cdRefNum: 4564,
    loading: false,
    stats: statsEspece(opts.nbObs ?? 1200),
    observations: [],
    identite: { nom_vern: 'Pinson des arbres' } as unknown as FicheEspeceExplorableProps['identite'],
    rangsFil: [],
    nomScientifique: 'Fringilla coelebs',
    territoires: MATIERE,
    statuts: [],
    visuConfig: {},
    ordreFiche: [],
  } as unknown as FicheEspeceExplorableProps
  const arbre = (
    <FicheStoreProvider ordreFiche={[]} context="espece">
      <FicheEspeceExplorable {...props} dispositif={affichage.dispositif} affichage={affichage} />
    </FicheStoreProvider>
  )
  return opts.apercu === false ? arbre : <PreviewProvider valeur="brouillon">{arbre}</PreviewProvider>
}

const STATS_TAXON: TaxonStatsPayload = {
  kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}
const ESPECES: TaxonEspecesPayload = {
  especes: [],
  statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: { EN: 1, VU: 2, NT: 1, LC: 18 }, nbProtegees: 6, nbZnieff: 3 },
}

function taxon(opts: { apercu?: boolean }) {
  const affichage = affichageFicheDeTest('taxon', BLOCS, 'page', 'famille')
  const props = {
    rang: 'famille',
    cdRef: '10000',
    cdRefNum: 10000,
    loading: false,
    stats: STATS_TAXON,
    especes: ESPECES,
    rangsFil: [],
    libelleRang: 'Famille',
    lbNom: 'Paridae',
    filFromHref: '/taxon/famille/10000',
    territoires: MATIERE,
    ordreFiche: [],
  } as unknown as FicheTaxonSupraExplorableProps
  const arbre = (
    <FicheStoreProvider ordreFiche={[]} context="taxon">
      <FicheTaxonSupraExplorable {...props} dispositif={affichage.dispositif} affichage={affichage} />
    </FicheStoreProvider>
  )
  return opts.apercu === false ? arbre : <PreviewProvider valeur="brouillon">{arbre}</PreviewProvider>
}

beforeEach(() => {
  montages.capsule = 0
  montages.binding = 0
  actifs.length = 0
})

/** Les négatifs de l'AC2 : aucun encart, aucune région analytique, aucun nœud « Statistiques ». */
function attendreSansEncart() {
  expect(screen.queryByTestId('fiche-stats-toggle')).toBeNull()
  expect(screen.queryByRole('region', { name: /^Section Stat/ })).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Statistiques' })).toBeNull()
  expect(screen.queryByTestId('grille-historique')).toBeNull()
}

describe('AC2, fiche espèce en mode page (aperçu)', () => {
  it('plus d’encart ni de région analytique ; le flux est rendu par groupes', () => {
    const { container } = render(espece({}))
    attendreSansEncart()
    // Les éditoriaux absents du layout (position taxonomique) tombent dans le groupe `racine:fin`.
    expect([...container.querySelectorAll('[data-groupe-page]')].map((n) => n.getAttribute('data-groupe-page'))).toEqual(['sec-saisons', 'sec-savoir', 'racine:fin'])
    expect([...container.querySelectorAll('section[data-groupe-page] > [data-section-entete] > h2')].map((h) => h.textContent)).toEqual(['Saisons', 'Le savoir'])
    expect(screen.getByTestId('capsule')).toBeTruthy()
  })

  it('story 13b (AC1), public : verrou retiré, la même valeur rend le mode page, sans encart', () => {
    const { container } = render(espece({ apercu: false }))
    attendreSansEncart()
    expect(container.querySelector('[data-groupe-page]')).not.toBeNull()
  })

  it('public, titres « sommaire » : l’encart et la grille historique restent', () => {
    const { container } = render(espece({ apercu: false, titres: 'sommaire' }))
    expect(screen.getByTestId('fiche-stats-toggle')).toBeTruthy()
    expect(screen.getByTestId('grille-historique')).toBeTruthy()
    expect(container.querySelector('[data-groupe-page]')).toBeNull()
  })
})

describe('AC2, fiche taxon en mode page (aperçu)', () => {
  it('plus d’encart ni de région analytique ; le flux est rendu par groupes', () => {
    const { container } = render(taxon({}))
    attendreSansEncart()
    expect(container.querySelectorAll('section[data-groupe-page]').length).toBe(2)
  })

  it('story 13b (AC1), public : verrou retiré, mode page sans encart', () => {
    const { container } = render(taxon({ apercu: false }))
    attendreSansEncart()
    expect(container.querySelectorAll('section[data-groupe-page]').length).toBe(2)
  })
})

describe('AC14, le binding est un fournisseur monté une fois', () => {
  it('il enveloppe le flux, actif quand la grille est rendue', () => {
    render(espece({}))
    expect(montages.binding).toBe(1)
    expect(actifs.at(-1)).toBe(true)
  })

  it('données limitées : le binding reste monté, inerte ; ni lui ni l’éditorial ne sont remontés', () => {
    const { rerender } = render(espece({}))
    expect(montages).toEqual({ capsule: 1, binding: 1 })
    rerender(espece({ nbObs: 3 }))
    expect(actifs.at(-1)).toBe(false)
    expect(screen.queryByTestId('carte-phenologie')).toBeNull()
    rerender(espece({}))
    expect(montages).toEqual({ capsule: 1, binding: 1 })
  })
})

describe('AC1, toutes les sections indisponibles sur la fiche', () => {
  it('le mode reste « page » : seuls les groupes sans titre, aucun encart', () => {
    // `kpiCards` n'existe pas sur la fiche espèce : la section est indisponible dans ce contexte.
    const blocs: readonly Bloc[] = [
      { type: 'stat', cle: 'phenologie' },
      { type: 'section', id: 'sec-territoire', titre: 'Du territoire', blocs: [{ type: 'stat', cle: 'kpiCards' }] },
    ]
    const { container } = render(espece({ blocs }))
    attendreSansEncart()
    expect(container.querySelector('section[data-groupe-page]')).toBeNull()
    expect([...container.querySelectorAll('[data-groupe-page]')].map((n) => n.getAttribute('data-groupe-page'))).toEqual(['racine:phenologie', 'racine:fin'])
  })
})

describe('AC13, les blocs de fiche suivent le plan des titres', () => {
  const blocs: readonly Bloc[] = [
    { type: 'section', id: 'sec-identite', titre: 'Identité', blocs: [{ type: 'stat', cle: 'fiche.positionTaxo' }] },
  ]

  it('mode page : « Position taxonomique » dans une section passe en h3', () => {
    render(espece({ blocs }))
    expect(screen.getByRole('heading', { name: 'Position taxonomique' }).tagName).toBe('H3')
  })

  it('public : verrou retiré (story 13b), h3 aussi', () => {
    render(espece({ blocs, apercu: false }))
    expect(screen.getByRole('heading', { name: 'Position taxonomique' }).tagName).toBe('H3')
  })

  it('hors mode page (titres « sommaire ») : le plan d’aujourd’hui, h2', () => {
    render(espece({ blocs, apercu: false, titres: 'sommaire' }))
    expect(screen.getByRole('heading', { name: 'Position taxonomique' }).tagName).toBe('H2')
  })
})
