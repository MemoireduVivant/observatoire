// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests d'INTERACTION du moteur de câblage cross-filter unique (story prep-postepic16-8, AC5).
 *
 * « Pure en bas, branché en haut, PROUVÉ PAR UN CLIC ». Un unitaire sur le réducteur
 * passe même si le chart n'est branché à rien ; SEUL ce test d'interaction attrape un trou de
 * câblage — c'est le test qui aurait attrapé Epic 16. On prouve que, sur le moteur FACTORISÉ,
 * cliquer une représentation (la phéno, `rep A`) re-dérive une AUTRE représentation (le
 * surlignage du radial-bar phéno, `rep B`) — pour la fiche ESPÈCE **et** la fiche TAXON, qui
 * partagent désormais le même `FicheCrossFilterBindingBase`.
 *
 * Les présentations Nivo sont MOCKÉES : la phéno expose un bouton qui émet son `onSelect`
 * (`{dim:'mois'}`) ; le radial-bar expose son `activeSelection.value` en attribut DOM. Le clic
 * passe par le VRAI câblage (`promotedSelect` → `chartSelectionToFicheFilterEvent` →
 * `applyFilterEvent`) du moteur partagé — jamais `setFilter`.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

// story 18-56 — le binding appelle `useRouter()` (navigation du clic barre topEspeces) ; hors
// contexte App Router next/navigation jette ⇒ stub minimal (push no-op) pour le rendu en test.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
import type { ChartSelection, ChartActiveSelection } from '@/components/dashboards/presentation/types'

// rep A : la phéno émet `{dim:'mois', value:5}` au clic du bouton (geste promu).
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: ({ onSelect }: { onSelect?: (sel: ChartSelection) => void }) => (
    <button
      data-testid="pheno"
      data-wired={onSelect ? 'on' : 'off'}
      onClick={() => onSelect?.({ dim: 'mois', value: 5 })}
    />
  ),
}))
// rep B : le radial-bar phéno expose le mois surligné re-dérivé du filtre fiche.
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', () => ({
  default: ({ activeSelection }: { activeSelection?: ChartActiveSelection }) => (
    <div data-testid="radial" data-active={JSON.stringify(activeSelection?.value ?? null)} />
  ),
}))
// La carte (case non rendu ici) tire maplibre-gl → indisponible en jsdom : on neutralise l'import.
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => null }))

import FicheCrossFilterBinding from '../FicheCrossFilterBinding'
import FicheTaxonCrossFilterBinding from '../FicheTaxonCrossFilterBinding'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload } from '@/types/fiche-taxon'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

// Matière territoriale : deux communes, deux mois distincts (mai/juin).
const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery', an_obs: 2023, mois_obs: 6, nb_obs: 300 },
]
const PHENO = [{ mois_obs: 5, nb_obs: 200 }, { mois_obs: 6, nb_obs: 300 }]
const ORDER = ['phenologie', 'radialBarPheno']
const VISIBLE = Object.fromEntries(ORDER.map((k) => [k, true]))

const ESPECE_STATS: EspeceStatsPayload = {
  kpi: { nb_obs: 500, nb_communes: 2, an_min: 2010, an_max: 2025 },
  pheno: PHENO,
  annuel: [],
  anMois: [],
  donneesVolumineuses: false,
}
const TAXON_STATS: TaxonStatsPayload = {
  kpi: { nb_obs: 500, nb_especes: 12, an_min: 2010, an_max: 2025, nb_zones: 2 },
  pheno: PHENO,
  annuel: [],
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}

function renderEspece() {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
      <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')} stats={ESPECE_STATS} filterable cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
    </FicheStoreProvider>,
  )
}
function renderTaxon() {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
      <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
        donneesVolumineuses={false}
        stats={TAXON_STATS}
        filterable
        rang="famille"
        cdRefNum={10000}
        lbNom="Paridae"
        maillesEndpoint="/api/taxons/famille/10000/mailles"
        mapAriaLabel="Carte"
      />
    </FicheStoreProvider>,
  )
}

describe('prep-postepic16-8 — clic rep A → DOM rep B sur le moteur factorisé (AC5)', () => {
  it('ESPÈCE : clic phéno (rep A) → le radial-bar phéno (rep B) surligne le mois cliqué', () => {
    renderEspece()
    // La phéno est CÂBLÉE (filterable ⇒ onSelect présent) et rep B n'a aucun surlignage initial.
    expect(screen.getByTestId('pheno')).toHaveAttribute('data-wired', 'on')
    expect(screen.getByTestId('radial')).toHaveAttribute('data-active', 'null')

    fireEvent.click(screen.getByTestId('pheno'))

    // Le clic a traversé promotedSelect → applyFilterEvent → store → moisSelection re-dérivé :
    // rep B surligne désormais le mois 5 (preuve de bout en bout que le câblage existe).
    expect(screen.getByTestId('radial')).toHaveAttribute('data-active', JSON.stringify(5))
  })

  it('TAXON : clic phéno (rep A) → le radial-bar phéno (rep B) surligne le mois cliqué', () => {
    renderTaxon()
    expect(screen.getByTestId('pheno')).toHaveAttribute('data-wired', 'on')
    expect(screen.getByTestId('radial')).toHaveAttribute('data-active', 'null')

    fireEvent.click(screen.getByTestId('pheno'))

    expect(screen.getByTestId('radial')).toHaveAttribute('data-active', JSON.stringify(5))
  })

  it('non filtrable (matière absente) : la phéno N\'est PAS câblée (affordance off)', () => {
    render(
      <FicheStoreProvider ordreFiche={[]} context="espece" rows={[]} statsOrder={ORDER} visibleStats={VISIBLE}>
        <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')} stats={ESPECE_STATS} filterable={false} cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
      </FicheStoreProvider>,
    )
    expect(screen.getByTestId('pheno')).toHaveAttribute('data-wired', 'off')
  })
})

// ── story 19-8 — Vue tableau RE-PARENTÉE dans le slot overlay de la carte (bug #2) ──
//
// On exerce le VRAI câblage `chartActions` → slot `overlay?` de `FichePromotedChartCard` : ouvrir
// la Vue tableau d'une carte chart promue monte `ChartDataTable` DANS la zone graphe `relative`
// (sœur du titre), JAMAIS par-dessus le titre `<h3>` (l'ancêtre positionné est le `<div relative>`
// de la zone graphe, pas la `.modern-card`). `features` vides ⇒ `DEFAULT_FICHE.table:true` (l'option
// Tableau est dispo sans flag tenant — la garde flag est exercée en E2E, tenant réel `chart_table:false`).
describe('story 19-8 — overlay tableau dans le slot zone graphe (titre jamais couvert)', () => {
  /**
   * Ouvre l'option « Vue tableau » du menu PARTAGÉ `ChartExportButton` (story 19-10) : chevron
   * `Options d'export` (≥1 item dropdown) puis item « Vue tableau ». `features` vides ⇒ cascade
   * `DEFAULT_FICHE` (info/fullscreen/table ON) ⇒ chevron présent + option Tableau exposée.
   */
  function openTable(card: ReturnType<typeof screen.getByTestId>) {
    fireEvent.click(within(card).getByLabelText("Options d'export"))
    fireEvent.click(within(card).getByText('Vue tableau'))
  }

  it('ESPÈCE : ouvrir la Vue tableau monte ChartDataTable DANS la zone graphe, le titre reste rendu HORS de l\'overlay', () => {
    renderEspece()
    const card = screen.getByTestId('fiche-card-phenologie')
    const chartZone = screen.getByTestId('fiche-chart-phenologie')
    const h3 = within(card).getByRole('heading', { name: 'Phénologie' })

    // au repos : aucun overlay tableau (aucune carte sur-couverte).
    expect(chartZone.querySelector('table')).toBeNull()

    openTable(card)

    // l'overlay (ChartDataTable) est rendu DANS le conteneur relatif de la zone graphe (slot 19-7).
    expect(chartZone.querySelector('table')).not.toBeNull()
    // le titre `<h3>` est TOUJOURS rendu ET reste SŒUR de la zone graphe (hors du relatif) → un
    // overlay `absolute inset-0` borné au graphe ne peut PAS le recouvrir (correctif du bug #2).
    // (NB : ChartDataTable rend son propre `<h4>` « Phénologie » dans l'overlay — d'où la référence
    // au nœud `h3` capturé avant ouverture plutôt qu'une re-requête de rôle « heading », ambiguë.)
    expect(h3.tagName).toBe('H3')
    expect(h3).toBeInTheDocument()
    expect(chartZone.contains(h3)).toBe(false)

    // fermeture via le `X` de ChartDataTable ⇒ overlay démonté (source de vérité `open` partagée).
    const closeBtn = within(chartZone)
      .getAllByRole('button')
      .find((b) => b.querySelector('svg.lucide-x'))
    expect(closeBtn).toBeTruthy()
    fireEvent.click(closeBtn!)
    expect(chartZone.querySelector('table')).toBeNull()
  })

  it('TAXON : même garantie (overlay dans la zone graphe, titre hors overlay)', () => {
    renderTaxon()
    const card = screen.getByTestId('fiche-card-phenologie')
    const chartZone = screen.getByTestId('fiche-chart-phenologie')
    const h3 = within(card).getByRole('heading', { name: 'Phénologie' })

    expect(chartZone.querySelector('table')).toBeNull()
    openTable(card)
    expect(chartZone.querySelector('table')).not.toBeNull()
    expect(chartZone.contains(h3)).toBe(false)
  })
})

// ── story 19-16 — cadre info PARTAGÉ `StatInfoBox` câblé dans le slot overlay de la fiche ──
//
// Le bouton « i » (« Infos ») monté par le menu PARTAGÉ ouvre le cadre info dans le MÊME slot
// overlay zone-graphe que la Vue tableau (AC4, mutuellement exclusifs). Le texte est résolu en
// monde `'fiche'` (resolver 19-15) — la phéno PROMUE retombe sur le texte territoire (fallback D4).
describe('story 19-16 — overlay info `StatInfoBox` dans le slot zone graphe', () => {
  /** Bouton principal « Infos » du menu partagé (présent car phéno promue ⇒ texte fallback D4). */
  function infoButton(card: ReturnType<typeof screen.getByTestId>) {
    return within(card).getByRole('button', { name: 'Infos' })
  }

  it('ESPÈCE : clic « Infos » monte StatInfoBox DANS la zone graphe (Méthode/Intérêt) ; re-clic ferme', () => {
    renderEspece()
    const card = screen.getByTestId('fiche-card-phenologie')
    const chartZone = screen.getByTestId('fiche-chart-phenologie')

    // au repos : pas de cadre info.
    expect(within(chartZone).queryByText('Méthode de calcul')).not.toBeInTheDocument()

    fireEvent.click(infoButton(card))

    // le cadre info (composant PARTAGÉ) est rendu DANS la zone graphe avec Méthode + Intérêt.
    expect(within(chartZone).getByText('Méthode de calcul')).toBeInTheDocument()
    expect(within(chartZone).getByText('Intérêt')).toBeInTheDocument()
    expect(within(chartZone).getByRole('heading', { level: 4, name: 'Phénologie' })).toBeInTheDocument()

    // clic sur la box (toggle au clic D1) ⇒ fermée.
    fireEvent.click(within(chartZone).getByText('Méthode de calcul'))
    expect(within(chartZone).queryByText('Méthode de calcul')).not.toBeInTheDocument()
  })

  it('AC4 : info et tableau sont MUTUELLEMENT EXCLUSIFS dans le slot overlay', () => {
    renderEspece()
    const card = screen.getByTestId('fiche-card-phenologie')
    const chartZone = screen.getByTestId('fiche-chart-phenologie')

    // ouvrir le tableau d'abord.
    fireEvent.click(within(card).getByLabelText("Options d'export"))
    fireEvent.click(within(card).getByText('Vue tableau'))
    expect(chartZone.querySelector('table')).not.toBeNull()

    // ouvrir l'info ⇒ le tableau disparaît (même nœud overlay), seul le cadre info reste.
    fireEvent.click(infoButton(card))
    expect(chartZone.querySelector('table')).toBeNull()
    expect(within(chartZone).getByText('Méthode de calcul')).toBeInTheDocument()
  })
})

// ── story 19-18 (réparation) — l'override DB admin monde 'fiche' DOIT atteindre le rendu réel ──
//
// Avant ce correctif, `resolveStatInfo(key, 'fiche')` était appelé SANS le 3ᵉ argument
// (`overrides`) au call-site réel : un texte Méthode/Intérêt édité par l'admin sur
// `?monde=especes` (story 19-17) ne remontait donc JAMAIS jusqu'à la fiche rendue — l'écran
// admin donnait l'illusion d'un effet. Ce test rend le VRAI binding (pas juste le resolver en
// isolation) avec un `statInfoOverrides` non vide et prouve que le texte overridé s'affiche à
// la place du fallback D4 registry.
describe("story 19-18 — l'override admin DB (monde 'fiche') atteint le rendu réel (réparation du trou 19-16/19-17)", () => {
  const OVERRIDE_METHODE = 'Texte Méthode édité par l’admin (monde fiche)'
  const OVERRIDE_INTERET = 'Texte Intérêt édité par l’admin (monde fiche)'

  it('ESPÈCE : le texte overridé (monde fiche) remplace le fallback D4 dans le cadre info rendu', () => {
    render(
      <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
        <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')}
          stats={ESPECE_STATS}
          filterable
          cdRefNum={1}
          nomVern={null}
          lbNom="X"
          statuts={[]}
          statInfoOverrides={{ phenologie: { methode: OVERRIDE_METHODE, interet: OVERRIDE_INTERET } }}
        />
      </FicheStoreProvider>,
    )
    const card = screen.getByTestId('fiche-card-phenologie')
    const chartZone = screen.getByTestId('fiche-chart-phenologie')

    fireEvent.click(within(card).getByRole('button', { name: 'Infos' }))

    expect(within(chartZone).getByText(OVERRIDE_METHODE)).toBeInTheDocument()
    expect(within(chartZone).getByText(OVERRIDE_INTERET)).toBeInTheDocument()
  })

  it('TAXON : le texte overridé (monde fiche) remplace le fallback D4 dans le cadre info rendu', () => {
    render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={ORDER} visibleStats={VISIBLE}>
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={TAXON_STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          statInfoOverrides={{ phenologie: { methode: OVERRIDE_METHODE, interet: OVERRIDE_INTERET } }}
        />
      </FicheStoreProvider>,
    )
    const card = screen.getByTestId('fiche-card-phenologie')
    const chartZone = screen.getByTestId('fiche-chart-phenologie')

    fireEvent.click(within(card).getByRole('button', { name: 'Infos' }))

    expect(within(chartZone).getByText(OVERRIDE_METHODE)).toBeInTheDocument()
    expect(within(chartZone).getByText(OVERRIDE_INTERET)).toBeInTheDocument()
  })
})
