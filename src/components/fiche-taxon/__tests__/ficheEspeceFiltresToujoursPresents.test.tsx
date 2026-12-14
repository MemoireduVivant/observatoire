// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — la section Filtres ne disparaît plus sur les espèces `tooLarge` (story
 * `backlog-fiche-espece-filtres-toujours-presents`, D1-D5 / AC1-AC14).
 *
 * Fixture Pinson des arbres (Fait 1/Fait 7/Fait 9) : `/territoires` renvoie
 * `{ rows: [], tooLarge: true, count: 124236 }`, `/stats` reste servi (kpi.an_min=1975,
 * kpi.an_max=2026, pheno PARTIEL pour distinguer le domaine réel du filet statique 1-12).
 *
 * ⛔ Chemin taxon supra INTOUCHÉ (§Hors périmètre, AC15) — cette suite ne monte QUE
 * `FicheEspeceExplorable`. La garde a11y du contrôle lieu grisé (AC11) est testée au niveau
 * `FicheFiltres.test.tsx` (composant partagé) ; celle-ci vérifie le CÂBLAGE côté espèce.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

// Enfants lourds mockés (leur rendu interne est testé ailleurs) — ce que cette suite observe
// est la ZONE FILTRES et le câblage domaines/opt-in, pas le contenu des graphes.
vi.mock('../sections/EspeceKpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => <div data-testid="map" /> }))
vi.mock('../sections/EspeceCarteOccurrenceSection', () => ({ default: () => <div data-testid="carte-occ" /> }))
vi.mock('../sections/TaxonAPropos', () => ({ default: () => <div data-testid="apropos" /> }))
vi.mock('../CapsuleSavoirBloc', () => ({ CapsuleSavoirBloc: () => <div data-testid="capsule" /> }))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="duo" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('../sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: () => <div data-testid="fil-ariane" />,
}))

import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../FicheEspeceExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { DISPOSITIF_SANS_SECTION, affichageFicheDeTest } from '@/test/dispositifFixture'

/** Fait 1 — Pinson des arbres : `/territoires` renvoie `rows: []` au-delà du seuil. */
const TERRITOIRES_TOO_LARGE: TerritoiresBreakdownPayload = { rows: [], tooLarge: true, count: 124236 }

/**
 * Fait 7/Fait 9 — `/stats` mesuré en production : `kpi.nb_obs=105053` (≫ seuil données
 * limitées ⇒ `donneesLimitees` reste faux), `an_min`/`an_max` posent les bornes année, `pheno`
 * PARTIEL (6 des 12 mois avec `nb_obs > 0`, 1 mois à zéro) distingue le domaine RÉEL du filet
 * statique 1-12 (AC4 vs AC4bis).
 */
const STATS_TOO_LARGE: EspeceStatsPayload = {
  kpi: { nb_obs: 105053, nb_communes: 780, an_min: 1975, an_max: 2026 },
  pheno: [
    { mois_obs: 3, nb_obs: 8000 },
    { mois_obs: 4, nb_obs: 9000 },
    { mois_obs: 5, nb_obs: 9500 },
    { mois_obs: 6, nb_obs: 10488 },
    { mois_obs: 9, nb_obs: 7000 },
    { mois_obs: 10, nb_obs: 6000 },
    { mois_obs: 12, nb_obs: 0 },
  ],
  annuel: [],
} as unknown as EspeceStatsPayload

/** Témoin — espèce ORDINAIRE (non `tooLarge`), matière réelle servie. */
const TERRITOIRES_NORMALE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
    { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 400 },
  ],
}
const STATS_NORMALE: EspeceStatsPayload = {
  kpi: { nb_obs: 1200, nb_communes: 12, an_min: 1998, an_max: 2025 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
} as unknown as EspeceStatsPayload

function renderEspece(overrides: Partial<FicheEspeceExplorableProps> = {}) {
  const props = {
    cdRef: '4564',
    cdRefNum: 4564,
    loading: false,
    stats: STATS_TOO_LARGE,
    observations: [],
    identite: { nom_vern: 'Pinson des arbres' } as unknown as FicheEspeceExplorableProps['identite'],
    rangsFil: [],
    nomScientifique: 'Fringilla coelebs',
    territoires: TERRITOIRES_TOO_LARGE,
    statuts: [],
    visuConfig: {},
    ordreFiche: [],
    ...overrides,
  } as unknown as FicheEspeceExplorableProps
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece">
      <FicheEspeceExplorable {...props} dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('espece', DISPOSITIF_SANS_SECTION.blocs)} />
    </FicheStoreProvider>,
  )
}

const moisTrigger = () => screen.getByRole('combobox', { name: "Mois d'observation" })
function ouvrirMois() {
  const trigger = moisTrigger()
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger)
}

describe('La section existe toujours (D1, AC1-AC3)', () => {
  it('AC1 — Pinson tooLarge : le cadre « Filtres » est rendu, même emplacement/chrome', () => {
    renderEspece()
    expect(screen.getByTestId('fiche-zone-filtres')).toBeInTheDocument()
    expect(screen.getByText('Filtres')).toBeInTheDocument()
  })

  it('AC3 — le cadre rendu n’est jamais vide : le lieu grisé + un domaine mois actif y vivent', () => {
    renderEspece()
    expect(screen.getByTestId('fiche-lieu-indisponible')).toBeInTheDocument()
    expect(moisTrigger()).toBeInTheDocument()
  })

  it('AC2 — espèce ordinaire : le cadre est rendu avec le typeahead territoire réel (pas de lieu grisé)', () => {
    renderEspece({ territoires: TERRITOIRES_NORMALE, stats: STATS_NORMALE })
    expect(screen.getByText('Filtres')).toBeInTheDocument()
    expect(screen.queryByTestId('fiche-lieu-indisponible')).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: /territoire/i })).toBeInTheDocument()
  })
})

describe('Les domaines (D2, AC4-AC6)', () => {
  it('AC4 — mois actif, domaine = mois de `stats.pheno` AVEC observation (pas le filet 1-12)', () => {
    renderEspece()
    ouvrirMois()
    const libelles = screen.getAllByRole('option').map((o) => o.textContent)
    expect(libelles).toEqual(['Mars', 'Avril', 'Mai', 'Juin', 'Septembre', 'Octobre'])
  })

  it('AC4bis — `stats.pheno` vide ⇒ filet statique 1..12 (jamais un axe mois sans domaine)', () => {
    renderEspece({ stats: { ...STATS_TOO_LARGE, pheno: [] } as unknown as EspeceStatsPayload })
    ouvrirMois()
    expect(screen.getAllByRole('option')).toHaveLength(12)
  })

  it('AC5 — année active, bornes = `kpi.an_min`/`kpi.an_max` (1975-2026, Fait 9)', () => {
    renderEspece()
    const depuis = screen.getByLabelText("Depuis l'année")
    const jusque = screen.getByLabelText("Jusque l'année")
    expect(depuis).toHaveAttribute('min', '1975')
    expect(depuis).toHaveAttribute('max', '2026')
    expect(jusque).toHaveAttribute('min', '1975')
    expect(jusque).toHaveAttribute('max', '2026')
  })

  it('AC6 — espèce ordinaire : domaines byte-identiques aux dérivations actuelles (matière réelle, pas `stats.pheno`)', () => {
    renderEspece({ territoires: TERRITOIRES_NORMALE, stats: STATS_NORMALE })
    ouvrirMois()
    // TERRITOIRES_NORMALE ne porte que les mois 3 et 6 — le domaine vient de la MATIÈRE, pas de
    // `STATS_NORMALE.pheno` (qui n'en porte qu'un seul, 6) : la preuve que le repli est actif.
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Mars', 'Juin'])
  })
})

describe('Le filtrage est effectif (D3, AC7-AC9)', () => {
  it('AC7/AC8 — poser un mois arme le re-fetch serveur SANS opt-in', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(JSON.stringify(STATS_TOO_LARGE))))
    vi.stubGlobal('fetch', fetchSpy)
    try {
      renderEspece()
      ouvrirMois()
      fireEvent.click(screen.getByRole('option', { name: 'Juin' }))
      // Le `/stats` filtré n'est appelé QUE si `overrideEnabled` est armé, impossible sans avoir
      // retiré le gate `interactiviteOptIn` (le store reste à son défaut `false`, jamais touché
      // par ce test) : preuve comportementale d'AC8, pas une simple lecture de diff.
      await waitFor(() =>
        expect(fetchSpy.mock.calls.some(([url]) => /\/api\/especes\/4564\/stats\/\?.*mois=6/.test(String(url)))).toBe(true),
      )
      // Le bandeau « Vue filtrée » est retiré du monde espèce : la barre et les entonnoirs suffisent.
      expect(screen.queryByTestId('fiche-mode-exploration')).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('AC9 — aucun bouton « Activer les filtres » n’est jamais rendu côté espèce (avant filtre)', () => {
    renderEspece()
    expect(screen.queryByTestId('fiche-optin-bouton')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Activer les filtres/i })).not.toBeInTheDocument()
  })

  it('AC9 — aucun bouton « Activer les filtres » n’est jamais rendu côté espèce (après filtre)', () => {
    renderEspece()
    ouvrirMois()
    fireEvent.click(screen.getByRole('option', { name: 'Juin' }))
    expect(screen.queryByTestId('fiche-optin-bouton')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Activer les filtres/i })).not.toBeInTheDocument()
  })
})

describe('Le lieu (D4, AC10)', () => {
  it('AC10 — en tooLarge, le contrôle lieu est rendu et grisé, jamais masqué', () => {
    renderEspece()
    const controle = screen.getByTestId('fiche-lieu-indisponible')
    expect(controle).toBeInTheDocument()
    expect(controle).toHaveAttribute('aria-disabled', 'true')
  })
})

describe('Aucune phrase sous les filtres (D5 retirée)', () => {
  it('en tooLarge, le contrôle lieu grisé porte seul le message : aucune note sous les filtres', () => {
    renderEspece()
    expect(screen.getByTestId('fiche-lieu-indisponible')).toBeInTheDocument()
    expect(screen.queryByTestId('fiche-lieu-indisponible-note')).not.toBeInTheDocument()
    expect(screen.queryByText(/très présente/i)).not.toBeInTheDocument()
  })
})

describe('Les graphiques (Fait 8, AC14)', () => {
  it('AC14 — la grille analytique reste montée avant ET après un filtre (jamais de bascule fallback)', () => {
    renderEspece()
    const zoneStats = () => document.querySelector('[data-section-key="stats"]')
    expect(zoneStats()).not.toBeNull()
    ouvrirMois()
    fireEvent.click(screen.getByRole('option', { name: 'Juin' }))
    expect(zoneStats()).not.toBeNull()
    expect(screen.queryByText(/aucune observation enregistrée/i)).not.toBeInTheDocument()
  })
})
