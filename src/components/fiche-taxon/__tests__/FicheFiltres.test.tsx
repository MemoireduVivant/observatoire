// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — zone filtres (Epic 15, story 15-10a — AC2 / AC3 / AC5 / D6).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheFiltres from '../FicheFiltres'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import type { AvailableTerritoire } from '@/lib/fiches/selectors'

/** Driver de test : émet un toggle géo comme le ferait un clic chart (TopTerritoiresBar). */
function GeoDriver({ code }: { code: string }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button
      type="button"
      onClick={() => applyFilterEvent({ axis: 'geographic', value: code, source: 'test.driver' })}
    >
      seed-{code}
    </button>
  )
}

/** Story backlog-filtres-especes-8 — driver : pose un lieu TYPÉ (lien partagé, héritage de l'accueil). */
function TypedGeoDriver({ code, typeLieu }: { code: string; typeLieu: string }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'geographic', value: code, typeLieu, source: 'test.driver' })}>
      seed-typed-{code}
    </button>
  )
}

/** Driver de test : émet un toggle SET année comme le ferait un clic chart (Accumulation/Annuel). */
function AnneeSelectDriver({ annee }: { annee: number }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button
      type="button"
      onClick={() => applyFilterEvent({ axis: 'anneeSelect', value: annee, source: 'test.driver' })}
    >
      seed-annee-{annee}
    </button>
  )
}

/** story 18-18 — driver : pose un filtre grain-ligne comme le ferait un DRILL de cube
 *  (translators.ts), INDÉPENDAMMENT du montage du contrôle de sélection. */
function LrDriver({ code }: { code: string }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'listeRouge', value: code, source: 'test.driver' })}>
      seed-lr-{code}
    </button>
  )
}
function ReglDriver({ tag }: { tag: string }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'statutReglementaire', value: tag, source: 'test.driver' })}>
      seed-regl-{tag}
    </button>
  )
}
/** Axe `taxo` SINGLE : le drill porte le `domain` (sous-groupes) — sans lui, l'invariant
 *  anti-vide du réducteur retomberait au défaut `null`. */
function TaxoDriver({ value, domain }: { value: string; domain: string[] }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'taxo', value, domain, source: 'test.driver' })}>
      seed-taxo-{value}
    </button>
  )
}
/** P-AXIS — driver de l'axe `groupe` (`group2_inpn`), posé par un drill de bulle/heatmap
 *  (translators.ts), sans contrôle de barre monté. */
function GroupeDriver({ value }: { value: string }) {
  const { applyFilterEvent } = useFicheFilters()
  return (
    <button type="button" onClick={() => applyFilterEvent({ axis: 'groupe', value, source: 'test.driver' })}>
      seed-groupe-{value}
    </button>
  )
}

const TERRITOIRES: AvailableTerritoire[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
]

// story 18-21 — le MOIS est passé de chips `aria-pressed` à un dropdown partagé (`MonthSelect`,
// = `CustomSelect`). Helpers d'interaction : ouvrir le dropdown (idempotent via aria-expanded)
// puis toggler une option (le dropdown multi reste ouvert après un toggle). Le combobox MOIS est
// nommé « Mois d'observation » — distinct du combobox territoire (placeholder « Filtrer par
// territoire… »), d'où la désambiguïsation `getByRole('combobox', { name })` partout.
const moisTrigger = () => screen.getByRole('combobox', { name: "Mois d'observation" })
const territoireCombobox = () => screen.getByRole('combobox', { name: /territoire/i })
function openMois() {
  const trigger = moisTrigger()
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger)
}
/** Toggle un mois via le dropdown (libellé long FR : « Mars », « Juin »…). */
function toggleMois(name: string) {
  openMois()
  fireEvent.click(screen.getByRole('option', { name }))
}
/** L'option MOIS reflète-t-elle la sélection (aria-selected) ? (remplace l'ex-aria-pressed bouton). */
const moisOption = (name: string) => {
  openMois()
  return screen.getByRole('option', { name })
}

// story epic18-39b — LR / réglementaire passés de chips `aria-pressed` à un dropdown partagé
// (`CustomSelect`, parité look territoire). Mêmes helpers que le MOIS : combobox nommé par son
// placeholder (= aria-label fixe, distinct entre eux et du mois/territoire), ouverture idempotente,
// le dropdown multi reste ouvert après un toggle.
const lrTrigger = () => screen.getByRole('combobox', { name: 'Statuts de listes rouges' })
function openLr() {
  const t = lrTrigger()
  if (t.getAttribute('aria-expanded') !== 'true') fireEvent.click(t)
}
/** Option LR (libellé « CR — En danger critique » : match par regex sur le libellé pour robustesse). */
const lrOption = (name: RegExp | string) => {
  openLr()
  return screen.getByRole('option', { name })
}
const toggleLr = (name: RegExp | string) => fireEvent.click(lrOption(name))

const reglTrigger = () => screen.getByRole('combobox', { name: 'Statuts réglementaires' })
function openRegl() {
  const t = reglTrigger()
  if (t.getAttribute('aria-expanded') !== 'true') fireEvent.click(t)
}
const reglOption = (name: RegExp | string) => {
  openRegl()
  return screen.getByRole('option', { name })
}
const toggleRegl = (name: RegExp | string) => fireEvent.click(reglOption(name))

function renderFiltres(
  props: Partial<React.ComponentProps<typeof FicheFiltres>> = {},
  /** story 12-3 — défaut année admin injecté à l'init vierge du store factory. */
  defautAnneeDebut?: number | null,
) {
  return render(
    <FicheStoreProvider defautAnneeDebut={defautAnneeDebut}>
      <FicheFiltres
        availableTerritoires={props.availableTerritoires ?? TERRITOIRES}
        availableMonths={props.availableMonths ?? [3, 6, 9]}
        availableYears={props.availableYears ?? [2010, 2025]}
        axes={props.axes}
        availableListeRouge={props.availableListeRouge}
        availableStatutsRegl={props.availableStatutsRegl}
        context={props.context}
        taxoControlMounted={props.taxoControlMounted}
        lieuIndisponible={props.lieuIndisponible}
      />
    </FicheStoreProvider>,
  )
}

describe('FicheFiltres', () => {
  it('rend le typeahead territoire (combobox) + le dropdown MOIS (options = mois disponibles)', () => {
    renderFiltres()
    expect(territoireCombobox()).toBeInTheDocument()
    // story 18-21 — MOIS = dropdown partagé. Le contrôle existe et propose les 3 mois dispo.
    expect(moisTrigger()).toBeInTheDocument()
    openMois()
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  // ─── Axes grain-ligne LR / réglementaire (story 17-5 ; story epic18-39b : dropdown partagé) ──
  it('rend le dropdown Liste Rouge ssi `availableListeRouge` fourni (libellés complets « code — libellé »)', () => {
    renderFiltres({ availableListeRouge: ['VU', 'LC'] })
    expect(lrTrigger()).toBeInTheDocument()
    openLr()
    expect(screen.getAllByRole('option')).toHaveLength(2)
    // Libellé complet code + libellé (tout public), pas le code sec.
    expect(screen.getByRole('option', { name: /VU — Vulnérable/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /LC — Préoccupation mineure/ })).toBeInTheDocument()
  })

  it('un clic sur une option LR applique le filtre (aria-selected bascule), valeur émise = code brut', () => {
    renderFiltres({ availableListeRouge: ['VU', 'LC'] })
    expect(lrOption(/VU — Vulnérable/)).toHaveAttribute('aria-selected', 'false')
    toggleLr(/VU — Vulnérable/)
    expect(lrOption(/VU — Vulnérable/)).toHaveAttribute('aria-selected', 'true')
    // Le filtre est posé sur la CLÉ D'IDENTITÉ ('VU' = forme courte « toutes portées ») → la
    // pastille dit sa portée (`backlog-statuts-s2`, AC5) : une pastille qui la tait laisse croire
    // que le filtre porte sur la Liste Rouge affichée.
    expect(screen.getByRole('button', { name: 'Retirer le filtre Liste rouge Vulnérable · toutes portées' })).toBeInTheDocument()
  })

  it('rend le dropdown réglementaire avec libellé humain (Protégé / ZNIEFF dét.)', () => {
    renderFiltres({ availableStatutsRegl: ['protege', 'znieff'] })
    openRegl()
    expect(screen.getByRole('option', { name: /Protégé/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /ZNIEFF dét\./ })).toBeInTheDocument()
  })

  it('axes LR/réglementaire ABSENTS du DOM si tableaux vides (pas de contrôle orphelin, AC-9.5)', () => {
    renderFiltres({ availableListeRouge: [], availableStatutsRegl: [] })
    expect(screen.queryByRole('combobox', { name: 'Statuts de listes rouges' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Statuts réglementaires' })).not.toBeInTheDocument()
  })

  // prep-postEpic15-6 — l'axe année est ACTIF : deux inputs remplacent le badge.
  // story 18-39 (AC2/AC3) — bascule sur la forme TERRITOIRE : placeholders TEXTE (« Depuis/Jusque
  // l'année »), PAS les bornes chiffrées ; nom accessible préservé via `aria-label` (le label
  // gris visuel a disparu, AC1) ; inputmode numeric conservé.
  it('rend les inputs année forme territoire (placeholders TEXTE, nom accessible préservé)', () => {
    renderFiltres()
    const depuis = screen.getByLabelText(/Depuis l'année/i)
    const jusque = screen.getByLabelText(/Jusque l'année/i)
    expect(depuis).toHaveAttribute('placeholder', "Depuis l'année")
    expect(jusque).toHaveAttribute('placeholder', "Jusque l'année")
    // AC3 — surtout PAS les bornes chiffrées en placeholder (régression « 2010 » / « 2025 »).
    expect(depuis).not.toHaveAttribute('placeholder', '2010')
    expect(jusque).not.toHaveAttribute('placeholder', '2025')
    expect(depuis).toHaveAttribute('inputmode', 'numeric')
    expect(jusque).toHaveAttribute('inputmode', 'numeric')
    // Input vide = borne ouverte (pas de borne réelle pré-remplie).
    expect(depuis).toHaveValue(null)
    expect(jusque).toHaveValue(null)
    // Plus de badge PÉRIODE lecture seule.
    expect(screen.queryByText('2010–2025')).not.toBeInTheDocument()
  })

  // ─── story 18-39 — parité PEAU du panneau filtres (labels off, centré, wrap) ──────────
  it('AC1 — aucun label gris empilé « Lieu » / « Mois » au-dessus des contrôles', () => {
    renderFiltres()
    // Les anciens labels gris (rendus en `<span>` text) ne sont plus dans le DOM. Les inputs
    // année n'ont plus de label VISUEL non plus (seulement `aria-label`, non capté par getByText).
    expect(screen.queryByText('Lieu')).not.toBeInTheDocument()
    expect(screen.queryByText('Mois')).not.toBeInTheDocument()
  })

  it('AC2 — chaque contrôle conserve un nom accessible (typeahead, mois, année)', () => {
    renderFiltres()
    // Chaque getByRole({ name }) ÉCHOUE si le nom accessible manque → l'assertion EST le test.
    expect(territoireCombobox()).toBeInTheDocument()
    expect(moisTrigger()).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: /Jusque l'année/i })).toBeInTheDocument()
  })

  it('AC4 — contrôles montés dans le primitive de layout partagé (centré + wrap)', () => {
    renderFiltres()
    const row = screen.getByTestId('filter-controls-row')
    expect(row.className).toContain('flex-wrap')
    expect(row.className).toContain('justify-center')
  })

  it('saisir une borne année applique le filtre et fait apparaître « Tout effacer » (DR8)', () => {
    renderFiltres()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
    // type="number" → rôle spinbutton ; cible l'input sans collision avec l'aria-label
    // de la pastille année (story 12-3) « Retirer le filtre jusqu'à … ».
    // bug 18-62 — la borne ne commit (dispatch store) qu'au BLUR (forme commitOnBlur).
    const jusqueInput = () => screen.getByRole('spinbutton', { name: /Jusque l'année/i })
    fireEvent.change(jusqueInput(), { target: { value: '2015' } })
    fireEvent.blur(jusqueInput())
    expect(jusqueInput()).toHaveValue(2015)
    expect(screen.getByRole('button', { name: /Effacer tous les filtres/i })).toBeInTheDocument()
    // « Tout effacer » remet l'année à null (DR8) → input revidé, bouton disparu.
    fireEvent.click(screen.getByRole('button', { name: /Effacer tous les filtres/i }))
    expect(jusqueInput()).toHaveValue(null)
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  // bug 18-62 — saisir « Jusque l'année » NE doit PAS corrompre « Depuis l'année ». La borne
  // est pré-remplie par le défaut admin (2012, scénario capture : depuis < jusque, plage VALIDE
  // donc pas de swap DR9 légitime). Avec le câblage par-frappe d'origine, une saisie PARTIELLE
  // (« 2 ») descendait sous min et le swap DR9 déversait « 2 » dans Depuis (et 2012 dans Jusque).
  // La forme commitOnBlur bufferise → aucun swap mi-saisie ; la plage finale reste {2012, 2020}.
  it('saisir « Jusque » avec un défaut « Depuis » ne corrompt pas la borne sœur (18-62)', () => {
    renderFiltres({}, 2012)
    const depuis = () => screen.getByRole('spinbutton', { name: /Depuis l'année/i })
    const jusque = () => screen.getByRole('spinbutton', { name: /Jusque l'année/i })
    expect(depuis()).toHaveValue(2012)
    // Frappe PARTIELLE « 2 » (mi-chemin de 2020) : sans commit, le store n'est pas touché.
    fireEvent.change(jusque(), { target: { value: '2' } })
    expect(depuis()).toHaveValue(2012) // intact (valait 2 avec le bug)
    // Saisie complète + commit au blur : bornes correctes, aucune permutation (2012 ≤ 2020).
    fireEvent.change(jusque(), { target: { value: '2020' } })
    fireEvent.blur(jusque())
    expect(depuis()).toHaveValue(2012)
    expect(jusque()).toHaveValue(2020)
  })

  // story 12-3 (AC2) — défaut année admin injecté à l'init vierge : input pré-rempli +
  // pastille amovible « Depuis l'année : YYYY » (DR7 levé, arbitrage PO 2026-06-11).
  it('défaut admin posé → input « Depuis l\'année » pré-rempli + pastille amovible', () => {
    renderFiltres({}, 2015)
    // Pré-rempli (AC2). Rôle spinbutton → cible l'input, pas l'aria-label de la pastille.
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toHaveValue(2015)
    // Pastille présente + révocable.
    expect(screen.getByText(/Depuis l'année\s*:/i)).toBeInTheDocument()
    const dismiss = screen.getByRole('button', { name: /Retirer le filtre à partir de 2015/i })
    expect(dismiss).toBeInTheDocument()
    // Retrait × → la fiche repasse sur toutes les années (input revidé, pastille + « Tout effacer » disparus).
    fireEvent.click(dismiss)
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toHaveValue(null)
    expect(screen.queryByText(/Depuis l'année\s*:/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  it('défaut admin posé → « Tout effacer » emporte aussi la pastille du défaut (AC4)', () => {
    renderFiltres({}, 2015)
    expect(screen.getByRole('button', { name: /Retirer le filtre à partir de 2015/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Effacer tous les filtres/i }))
    expect(screen.queryByText(/Depuis l'année\s*:/i)).not.toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toHaveValue(null)
  })

  it('saisie utilisateur d\'une borne année → pastille amovible (pas de défaut admin requis)', () => {
    renderFiltres()
    const jusque = screen.getByRole('spinbutton', { name: /Jusque l'année/i })
    fireEvent.change(jusque, { target: { value: '2018' } })
    fireEvent.blur(jusque) // bug 18-62 — commit au blur
    const dismiss = screen.getByRole('button', { name: /Retirer le filtre jusqu'à 2018/i })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.getByRole('spinbutton', { name: /Jusque l'année/i })).toHaveValue(null)
    expect(screen.queryByText(/Jusque l'année\s*:/i)).not.toBeInTheDocument()
  })

  it('pas de défaut admin (null) → aucune pastille année à l\'init (INV-E)', () => {
    renderFiltres({}, null)
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toHaveValue(null)
    expect(screen.queryByText(/Depuis l'année\s*:/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  it('toggler un mois via le dropdown bascule l\'option (aria-selected) — filtre temporel appliqué', () => {
    renderFiltres()
    expect(moisOption('Juin')).toHaveAttribute('aria-selected', 'false')
    toggleMois('Juin')
    expect(moisOption('Juin')).toHaveAttribute('aria-selected', 'true')
    toggleMois('Juin')
    expect(moisOption('Juin')).toHaveAttribute('aria-selected', 'false')
  })

  // prep-postEpic15-5 (AC3) — « Tout effacer » remplace « Réinitialiser les filtres ».
  it('le bouton « Tout effacer » apparaît seulement quand un filtre est actif', () => {
    renderFiltres()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Réinitialiser les filtres/i })).not.toBeInTheDocument()
    toggleMois('Mars')
    expect(screen.getByRole('button', { name: /Effacer tous les filtres/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Réinitialiser les filtres/i })).not.toBeInTheDocument()
  })

  // story 18-21 — le MOIS est un dropdown partagé (`CustomSelect`) : l'affordance « actif » n'est
  // plus l'aplat accent d'un bouton mais l'option COCHÉE (aria-selected) du dropdown. L'ancien test
  // « pastille mois en aplat accent » (DOM bouton disparu) est remplacé par cette vérification.
  it('un mois sélectionné est COCHÉ dans le dropdown (aria-selected) — affordance d\'état', () => {
    renderFiltres()
    expect(moisOption('Juin')).toHaveAttribute('aria-selected', 'false')
    toggleMois('Juin')
    expect(moisOption('Juin')).toHaveAttribute('aria-selected', 'true')
  })

  // prep-postEpic15-5 (AC3/DR3) — pastille territoire active révocable.
  it('sélectionner un territoire affiche une pastille révocable ; le dismiss la retire', () => {
    renderFiltres()
    fireEvent.change(territoireCombobox(), { target: { value: 'Antrain' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Antrain' }))

    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre territoire Antrain' })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre territoire Antrain' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  // prep-postepic16-6 (AC5) — le mois est désormais un VRAI filtre (il recalcule les chiffres) :
  // il porte donc une pastille révocable, À PARITÉ avec le territoire (l'ancienne règle DR2 de
  // 15-5 « pas de pastille mois » est LEVÉE). Le bouton reste la surface de sélection
  // (`aria-pressed`), la pastille la surface de retrait — les deux lisent le MÊME filtre.
  it('un mois actif affiche une pastille « Mois : … » révocable (vrai filtre)', () => {
    renderFiltres()
    expect(screen.queryByRole('button', { name: /Retirer le filtre mois/i })).not.toBeInTheDocument()
    toggleMois('Mars')
    // L'option est cochée ET une pastille de retrait apparaît (libellé FR long « Mars »).
    expect(moisOption('Mars')).toHaveAttribute('aria-selected', 'true')
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre mois' })
    expect(dismiss).toBeInTheDocument()
    // Retrait via la pastille → dé-coche l'option du dropdown (source unique `filters`).
    fireEvent.click(dismiss)
    expect(moisOption('Mars')).toHaveAttribute('aria-selected', 'false')
    expect(screen.queryByRole('button', { name: /Retirer le filtre mois/i })).not.toBeInTheDocument()
  })

  it('plusieurs mois actifs ⇒ une pastille listant les mois en ordre croissant', () => {
    renderFiltres()
    toggleMois('Juin')
    toggleMois('Mars')
    // La PASTILLE (identifiée par sa croix de retrait) liste les libellés FR longs croissants.
    // NB : le trigger du dropdown affiche AUSSI « Mars, Juin » (label condensé `CustomSelect`) —
    // on cible donc le chip via sa croix, pas un `getByText` global (qui serait ambigu).
    const chip = screen.getByRole('button', { name: 'Retirer le filtre mois' }).closest('div')
    expect(chip).toHaveTextContent('Mars, Juin')
  })

  // prep-postEpic15-5 (AC3) — « Tout effacer » → reset() complet (mois + territoire).
  it('« Tout effacer » révoque tous les axes (mois + territoire)', () => {
    renderFiltres()
    // Sélection territoire AVANT le mois (le combobox territoire est nommé par son placeholder,
    // qui change une fois un territoire posé — on l'interroge tant qu'aucun n'est sélectionné).
    fireEvent.change(territoireCombobox(), { target: { value: 'Antrain' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Antrain' }))
    toggleMois('Mars')

    fireEvent.click(screen.getByRole('button', { name: /Effacer tous les filtres/i }))
    expect(moisOption('Mars')).toHaveAttribute('aria-selected', 'false')
    expect(screen.queryByRole('button', { name: /Retirer le filtre territoire/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  // ─── Story backlog-filtres-especes-8 : plusieurs lieux d'un type (AC4) ──────────────────────
  describe('plusieurs lieux d’un même type (story filtres-especes-8)', () => {
    const DEUX: AvailableTerritoire[] = [
      { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain' },
      { type_territoire: 'com', code_zone: '80100', nom_zone: 'Abbeville' },
    ]
    const MENTION = 'Une observation qui s’étend sur plusieurs lieux est comptée dans chacun.'

    it('AC4 : deux lieux → une pastille par lieu ET la mention des sommes de zones', () => {
      render(
        <FicheStoreProvider>
          <TypedGeoDriver code="80021" typeLieu="com" />
          <TypedGeoDriver code="80100" typeLieu="com" />
          <FicheFiltres availableTerritoires={DEUX} availableMonths={[3]} availableYears={[2010]} />
        </FicheStoreProvider>,
      )
      fireEvent.click(screen.getByText('seed-typed-80021'))
      expect(screen.queryByText(MENTION)).not.toBeInTheDocument()
      fireEvent.click(screen.getByText('seed-typed-80100'))
      expect(screen.getByRole('button', { name: 'Retirer le filtre territoire Antrain' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Retirer le filtre territoire Abbeville' })).toBeInTheDocument()
      expect(screen.getByText(MENTION)).toBeInTheDocument()
      // Retour à un seul lieu : la somme redevient exacte, la mention disparaît.
      fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre territoire Abbeville' }))
      expect(screen.queryByText(MENTION)).not.toBeInTheDocument()
    })

    it('fiche `tooLarge` (lieu grisé, matière absente) : un lieu typé hérité reste VISIBLE et révocable', () => {
      // Le re-fetch serveur l'applique (le type suffit à trouver la VM) : le taire serait un filtre caché.
      render(
        <FicheStoreProvider>
          <TypedGeoDriver code="80021" typeLieu="com" />
          <TypedGeoDriver code="80100" typeLieu="com" />
          <FicheFiltres availableTerritoires={[]} availableMonths={[3]} availableYears={[2010]} lieuIndisponible />
        </FicheStoreProvider>,
      )
      fireEvent.click(screen.getByText('seed-typed-80021'))
      fireEvent.click(screen.getByText('seed-typed-80100'))
      expect(screen.getByRole('button', { name: 'Retirer le filtre territoire 80021' })).toBeInTheDocument()
      expect(screen.getByText(MENTION)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre territoire 80021' }))
      expect(screen.queryByRole('button', { name: 'Retirer le filtre territoire 80021' })).not.toBeInTheDocument()
    })

    it('le typeahead transmet le type de la zone choisie (AC2)', () => {
      let typeVu: string | null | undefined
      function Espion() {
        typeVu = useFicheFilters().filters.typeLieu
        return null
      }
      render(
        <FicheStoreProvider>
          <Espion />
          <FicheFiltres availableTerritoires={DEUX} availableMonths={[3]} availableYears={[2010]} />
        </FicheStoreProvider>,
      )
      fireEvent.change(territoireCombobox(), { target: { value: 'Abbe' } })
      fireEvent.mouseDown(screen.getByRole('option', { name: /Abbeville/ }))
      expect(typeVu).toBe('com')
    })
  })

  // Review prep-postEpic15-5 — l'axe géo peut dériver en tableau via les clics chart
  // (TopTerritoiresBar) : une pastille PAR territoire actif, fallback code si le nom
  // est absent de la matière, dismiss CIBLÉ (toggle du seul code, pas tout l'axe).
  it('multi-territoires (clics chart) : une pastille par code, fallback code, dismiss ciblé', () => {
    render(
      <FicheStoreProvider>
        <GeoDriver code="80021" />
        <GeoDriver code="99999" />
        <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3]} availableYears={[2010]} />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByText('seed-80021'))
    fireEvent.click(screen.getByText('seed-99999'))

    // Une pastille par code actif ; le code inconnu de la matière reste visible et révocable.
    expect(screen.getByRole('button', { name: 'Retirer le filtre territoire Antrain' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre territoire 99999' }))

    // Dismiss CIBLÉ : Antrain reste actif (« Tout effacer » toujours rendu).
    expect(screen.queryByRole('button', { name: 'Retirer le filtre territoire 99999' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retirer le filtre territoire Antrain' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Effacer tous les filtres/i })).toBeInTheDocument()
  })

  it('AC5 — aucun filtre taxonomique (ni actif ni grisé) sur la fiche espèce', () => {
    renderFiltres()
    expect(screen.queryByText(/Règne|Classe|Ordre|Famille|taxonom/i)).not.toBeInTheDocument()
  })

  it('collapse (rend null) quand aucune matière filtrable', () => {
    const { container } = render(
      <FicheStoreProvider>
        <FicheFiltres availableTerritoires={[]} availableMonths={[]} availableYears={[]} />
      </FicheStoreProvider>,
    )
    expect(container.querySelector('[data-testid="fiche-filtres"]')).toBeNull()
  })

  // ─── prep-postepic17-4 (AC2) — pastilles cumulées LR / réglementaire ──────────
  it('un filtre Liste Rouge actif affiche une pastille récap « Liste rouge : … » révocable', () => {
    renderFiltres({ availableListeRouge: ['VU', 'LC'] })
    // Sélection via l'option du dropdown (surface de sélection, story epic18-39b).
    toggleLr(/VU — Vulnérable/)
    // Pastille récap (surface de retrait), aria-label distinct de l'option de sélection.
    // story 18-18 — libellé HUMAIN, parité chip par-graphe ; + portée depuis `backlog-statuts-s2`.
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre Liste rouge Vulnérable · toutes portées' })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre Liste rouge Vulnérable · toutes portées' })).not.toBeInTheDocument()
    // Le re-toggle a révoqué le filtre → « Tout effacer » disparaît (plus rien d'actif).
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  it('un filtre réglementaire actif affiche une pastille récap « Réglementaire : Protégé » révocable', () => {
    renderFiltres({ availableStatutsRegl: ['protege', 'znieff'] })
    toggleRegl(/Protégé/)
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre statut réglementaire Protégé' })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre statut réglementaire Protégé' })).not.toBeInTheDocument()
  })

  // ─── P-AXIS — un filtre `groupe` posé par un drill de bulle/heatmap affiche une pastille révocable ──
  // Bug d'origine (hérité de 18-9, révélé par le portage `groupes`/GroupBubble 18-47) : cliquer une
  // bulle de groupe filtrait la donnée mais N'affichait AUCUNE pastille dans la barre (l'axe `groupe`
  // n'était pas câblé dans `ficheChips`) → filtre posable mais invisible/non-retirable.
  it('un filtre `groupe` actif (clic bulle) affiche une pastille « Groupe : … » révocable', () => {
    render(
      <FicheStoreProvider>
        <GroupeDriver value="Céphalopodes" />
        <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3]} availableYears={[2010, 2025]} />
      </FicheStoreProvider>,
    )
    // Aucune pastille groupe tant que rien n'est cliqué.
    expect(screen.queryByRole('button', { name: /Retirer le filtre groupe/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('seed-groupe-Céphalopodes'))
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre groupe Céphalopodes' })
    expect(dismiss).toBeInTheDocument()
    // Re-toggle via la pastille → le filtre est révoqué.
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre groupe Céphalopodes' })).not.toBeInTheDocument()
  })

  // ─── prep-postepic17-9 — pastilles SET année (clic chart Accumulation/Annuel) ──────
  // Bug d'origine : cliquer une année sur un chart filtrait la donnée mais N'affichait AUCUNE
  // pastille dans la barre (la barre ne lisait que la BORNE `annee`, jamais le SET). Désync.
  it('un SET année cliqué (clic chart) affiche une pastille « Année : YYYY » révocable', () => {
    render(
      <FicheStoreProvider>
        <AnneeSelectDriver annee={2015} />
        <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3]} availableYears={[2010, 2025]} />
      </FicheStoreProvider>,
    )
    // Aucune pastille année tant que rien n'est cliqué.
    expect(screen.queryByRole('button', { name: /Retirer le filtre année/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('seed-annee-2015'))
    // La pastille SET apparaît (libellé « Année : 2015 ») + « Tout effacer ».
    expect(screen.getByText('2015')).toBeInTheDocument()
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre année 2015' })
    expect(dismiss).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Effacer tous les filtres/i })).toBeInTheDocument()
    // Retrait → re-toggle `anneeSelect` (la retire) : pastille + « Tout effacer » disparaissent.
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre année 2015' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Effacer tous les filtres/i })).not.toBeInTheDocument()
  })

  it('plusieurs années cliquées ⇒ une pastille SET par année (ordre croissant)', () => {
    render(
      <FicheStoreProvider>
        <AnneeSelectDriver annee={2020} />
        <AnneeSelectDriver annee={2015} />
        <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3]} availableYears={[2010, 2025]} />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByText('seed-annee-2020'))
    fireEvent.click(screen.getByText('seed-annee-2015'))
    expect(screen.getByRole('button', { name: 'Retirer le filtre année 2015' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retirer le filtre année 2020' })).toBeInTheDocument()
  })

  it('le SET année est DISTINCT de la borne : clic année n\'altère pas « Depuis/Jusque l\'année »', () => {
    render(
      <FicheStoreProvider>
        <AnneeSelectDriver annee={2015} />
        <FicheFiltres availableTerritoires={TERRITOIRES} availableMonths={[3]} availableYears={[2010, 2025]} />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByText('seed-annee-2015'))
    // La pastille SET est là, MAIS les inputs de borne restent vides (axes indépendants).
    expect(screen.getByRole('button', { name: 'Retirer le filtre année 2015' })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: /Depuis l'année/i })).toHaveValue(null)
    expect(screen.getByRole('spinbutton', { name: /Jusque l'année/i })).toHaveValue(null)
  })

  // ─── story 18-18 — chip grain-ligne DÉCOUPLÉ du contrôle (posé par drill) ──────────
  // AC1 : un filtre grain-ligne posé par un drill de cube doit être visible+retirable dans
  // la barre haut MÊME si son contrôle de sélection n'est pas monté (availableX vide).

  it('AC1 — chip Liste Rouge présent + retirable SANS contrôle monté (availableListeRouge vide)', () => {
    render(
      <FicheStoreProvider>
        <LrDriver code="VU" />
        <FicheFiltres
          availableTerritoires={TERRITOIRES}
          availableMonths={[3]}
          availableYears={[2010, 2025]}
          availableListeRouge={[]}
          context="taxon"
        />
      </FicheStoreProvider>,
    )
    // Le contrôle de sélection LR n'est PAS monté (dropdown absent, story epic18-39b).
    expect(screen.queryByRole('combobox', { name: 'Statuts de listes rouges' })).not.toBeInTheDocument()
    // Drill (translators.ts) pose le filtre LR.
    fireEvent.click(screen.getByText('seed-lr-VU'))
    // Le chip apparaît malgré le contrôle absent — libellé humain, retirable (AC2).
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre Liste rouge Vulnérable · toutes portées' })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre Liste rouge Vulnérable · toutes portées' })).not.toBeInTheDocument()
  })

  it('AC1 — chip réglementaire présent + retirable SANS contrôle monté', () => {
    render(
      <FicheStoreProvider>
        <ReglDriver tag="protege" />
        <FicheFiltres
          availableTerritoires={TERRITOIRES}
          availableMonths={[3]}
          availableYears={[2010, 2025]}
          availableStatutsRegl={[]}
          context="taxon"
        />
      </FicheStoreProvider>,
    )
    expect(screen.queryByRole('combobox', { name: 'Statuts réglementaires' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('seed-regl-protege'))
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre statut réglementaire Protégé' })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre statut réglementaire Protégé' })).not.toBeInTheDocument()
  })

  it('AC1/AC3 — chip taxo présent + retirable quand le contrôle frère n\'est pas monté', () => {
    render(
      <FicheStoreProvider>
        <TaxoDriver value="Laniidae" domain={['Laniidae', 'Corvidae']} />
        <FicheFiltres
          availableTerritoires={TERRITOIRES}
          availableMonths={[3]}
          availableYears={[2010, 2025]}
          context="taxon"
          taxoControlMounted={false}
        />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByText('seed-taxo-Laniidae'))
    // Chip « Taxon : Laniidae » (valeur brute lisible) + retrait (clear single → null).
    expect(screen.getByText('Laniidae')).toBeInTheDocument()
    const dismiss = screen.getByRole('button', { name: 'Retirer le filtre taxon Laniidae' })
    expect(dismiss).toBeInTheDocument()
    fireEvent.click(dismiss)
    expect(screen.queryByRole('button', { name: 'Retirer le filtre taxon Laniidae' })).not.toBeInTheDocument()
  })

  // AC4 — anti-double : contrôle LR MONTÉ + filtre actif ⇒ UN SEUL chip de retrait.
  it('AC4 — contrôle LR monté + filtre actif ⇒ un seul chip de retrait (pas de double)', () => {
    renderFiltres({ availableListeRouge: ['VU', 'LC'] })
    toggleLr(/VU — Vulnérable/)
    // Exactement un chip de RETRAIT (l'option de SÉLECTION a un rôle/nom distinct).
    expect(screen.getAllByRole('button', { name: 'Retirer le filtre Liste rouge Vulnérable · toutes portées' })).toHaveLength(1)
  })

  it('AC4 — contrôle taxo frère monté (taxoControlMounted) ⇒ AUCUN chip taxo dans la barre', () => {
    render(
      <FicheStoreProvider>
        <TaxoDriver value="Laniidae" domain={['Laniidae', 'Corvidae']} />
        <FicheFiltres
          availableTerritoires={TERRITOIRES}
          availableMonths={[3]}
          availableYears={[2010, 2025]}
          context="taxon"
          taxoControlMounted
        />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByText('seed-taxo-Laniidae'))
    // Le retrait taxo est porté par le frère (FicheAffinerSousTaxon) → pas de chip ici.
    expect(screen.queryByRole('button', { name: /Retirer le filtre taxon/i })).not.toBeInTheDocument()
  })

  // AC6 — fiche espèce : les axes grain-ligne ne sont jamais posés ⇒ aucun chip fantôme.
  it('AC6 — context espèce + filtres grain-ligne vides ⇒ aucun chip grain-ligne', () => {
    renderFiltres({ context: 'espece' })
    expect(screen.queryByRole('button', { name: /Retirer le filtre Liste rouge/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retirer le filtre statut réglementaire/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Retirer le filtre taxon/i })).not.toBeInTheDocument()
  })
})

/**
 * `lieuIndisponible` — contrôle lieu GRISÉ (story `backlog-fiche-espece-filtres-toujours-presents`,
 * D4/AC10/AC11). Existait déjà pour le taxon supra (opt-in #5) ; cette suite ajoute la garde a11y
 * qui manquait — `tabIndex={0}`, sans laquelle un `aria-disabled` seul retire le contrôle de
 * l'ordre de tabulation (comportement d'un `disabled` HTML brut, le silence que D4 interdit).
 */
describe('FicheFiltres — lieu indisponible (D4/AC10/AC11)', () => {
  it('AC10 — rendu et GRISÉ (aria-disabled), jamais masqué', () => {
    renderFiltres({ availableTerritoires: [], lieuIndisponible: true })
    const controle = screen.getByTestId('fiche-lieu-indisponible')
    expect(controle).toBeInTheDocument()
    expect(controle).toHaveAttribute('aria-disabled', 'true')
  })

  it('AC11 — reste focusable au clavier (tabIndex dans l’ordre de tabulation, pas un `disabled` brut)', () => {
    renderFiltres({ availableTerritoires: [], lieuIndisponible: true })
    const controle = screen.getByTestId('fiche-lieu-indisponible')
    expect(controle).toHaveAttribute('tabindex', '0')
    controle.focus()
    expect(controle).toHaveFocus()
  })

  it('témoin — précédence : `availableTerritoires` non vide fait gagner le typeahead réel même si `lieuIndisponible` est (à tort) `true`', () => {
    // `availableTerritoires` n'est PAS écrasé ici (repli sur le fixture non vide par défaut de
    // `renderFiltres`) : ce test prouve que la matière réelle prime sur un `lieuIndisponible`
    // contradictoire, jamais l'inverse — un appelant qui se tromperait de valeur ne masquerait
    // donc jamais un typeahead fonctionnel.
    renderFiltres({ lieuIndisponible: true })
    expect(screen.queryByTestId('fiche-lieu-indisponible')).not.toBeInTheDocument()
    expect(territoireCombobox()).toBeInTheDocument()
  })
})
