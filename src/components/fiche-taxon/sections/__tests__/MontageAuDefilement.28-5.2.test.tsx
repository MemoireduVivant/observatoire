// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `28-5.2` — la carte d'occurrence de la fiche espèce n'est montée que lorsque le
 * lecteur l'approche. AC2, AC3, AC4, AC5, AC7.
 *
 * ⚠️ **Ce que ces tests NE PEUVENT PAS prouver, et il faut le dire ici plutôt qu'ailleurs.**
 * jsdom rend toutes les boîtes à **0 px**, et le repli d'`ancresMesurables()`
 * (`useCurrentSection.ts:101-107`) est « pas de mesure disponible ⇒ ON COMPTE ». Un
 * placeholder réellement plat passerait donc au vert ici. AC4 vérifie la **classe de
 * hauteur** — ce que jsdom sait voir — et la hauteur RÉELLE est constatée en navigateur
 * (AC13). Ne pas lire le vert de ce fichier comme une preuve de non-régression du sommaire.
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import {
  mockIntersectionObserver,
  type ControleurIntersectionObserver,
  type FauxIntersectionObserver,
} from '@/test/mockIntersectionObserver'
import { ESPECE_MAP_HEIGHT_CLASSES } from '../especeMapHeight'
import { MARGE_ANTICIPATION_MONTAGE } from '../MontageAuDefilement'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

/**
 * ⚠️ **Le loader est mocké, la SECTION ne l'est pas.** C'est tout l'enjeu : la sentinelle
 * vit DANS `EspeceCarteOccurrenceSection` (D2), donc mocker la section rendrait ces tests
 * tautologiques. Le stub porte le `data-testid` de la vraie racine d'`EspeceMap`
 * (`EspeceMap.tsx:578`), qui est le témoin de montage employé par toute la suite et par
 * les deux E2E d'AC10.
 */
vi.mock('../EspeceMapClientLoader', () => ({
  default: () => <div data-testid="espece-map" />,
}))
vi.mock('../EspeceKpiCards', () => ({
  default: () => <div data-testid="kpi-cards" />,
  TaxonKpiCards: () => <div data-testid="kpi-cards" />,
}))
vi.mock('../TaxonEspecesTable', () => ({ TaxonEspecesTable: () => <div data-testid="taxon-especes-table" /> }))
vi.mock('../TaxonAPropos', () => ({ default: () => <div data-testid="apropos" /> }))
vi.mock('../../CapsuleSavoirBloc', () => ({ CapsuleSavoirBloc: () => <div data-testid="capsule" /> }))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="duo" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('../FilArianeTaxonomique', () => ({ FilArianeTaxonomique: () => <div data-testid="fil-ariane" /> }))

import EspeceCarteOccurrenceSection from '../EspeceCarteOccurrenceSection'
import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../../FicheEspeceExplorable'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { DISPOSITIF_PROPOSE, affichageFicheDeTest } from '@/test/dispositifFixture'

const FILTRES = { temporal: null, geographic: null }

function renderSection() {
  return render(
    <EspeceCarteOccurrenceSection
      cdRef={791564}
      nomVern="Renard roux"
      lbNom="Vulpes vulpes"
      nbObs={1200}
      nbCommunes={12}
      filters={FILTRES}
    />,
  )
}

/** La classe de hauteur, telle qu'elle apparaît dans le `className` du placeholder. */
const PREMIERE_CLASSE_HAUTEUR = ESPECE_MAP_HEIGHT_CLASSES.split(' ')[0]

const placeholder = (c: HTMLElement) => c.querySelector(`[role="status"].${CSS.escape(PREMIERE_CLASSE_HAUTEUR)}`)

/**
 * L'observateur DE LA SENTINELLE, désigné par sa `rootMargin`.
 *
 * ⛔ **Pas `seul()`, et ce n'est pas un contournement de sa garde.** Sur une fiche
 * ENTIÈRE, `useCurrentSection` (le sommaire de 28-3.2) monte le sien : deux
 * observateurs coexistent LÉGITIMEMENT, et `seul()` — qui existe pour attraper deux
 * observateurs du MÊME rôle — jetterait sur un état parfaitement sain. Émettre sur le
 * mauvais des deux ferait au contraire « passer » un test qui ne prouve rien.
 */
function sentinelle(io: ControleurIntersectionObserver): FauxIntersectionObserver {
  const candidats = io.instances.filter((i) => i.options?.rootMargin === MARGE_ANTICIPATION_MONTAGE)
  if (candidats.length !== 1) {
    throw new Error(
      candidats.length === 0
        ? `aucun observateur de rootMargin "${MARGE_ANTICIPATION_MONTAGE}" : la sentinelle n'en a monté aucun ` +
          '(garde `typeof` prise ? effet non exécuté ? ancre absente ?)'
        : `${candidats.length} sentinelles coexistent — la carte est enveloppée deux fois.`,
    )
  }
  return candidats[0]
}

/** Fait entrer la sentinelle dans le champ. `act` : sinon React ne rejoue pas le rendu. */
function approcher(io: ControleurIntersectionObserver): void {
  const s = sentinelle(io)
  act(() => {
    io.emettre([{ cible: s.observes[0], visible: true }], s)
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AC2 — la carte n’est pas montée tant que la sentinelle n’a pas déclenché', () => {
  it('au rendu initial : aucun `espece-map`, un placeholder à hauteur réservée ; après émission : la carte', () => {
    const io = mockIntersectionObserver()
    try {
      const { container } = renderSection()

      // ── AVANT ────────────────────────────────────────────────────────────────
      expect(screen.queryByTestId('espece-map')).toBeNull()
      const attente = placeholder(container)
      expect(attente, 'le placeholder à hauteur réservée est absent').not.toBeNull()
      expect(attente!.getAttribute('aria-busy')).toBe('true')
      // La hauteur vient de la CONSTANTE partagée, jamais d'un littéral recopié.
      for (const classe of ESPECE_MAP_HEIGHT_CLASSES.split(' ')) {
        expect(attente!.className).toContain(classe)
      }

      // TÉMOIN — la sentinelle a bien confié un nœud à l'observateur. Sans cette
      // assertion, « la carte n'est pas montée » serait aussi vrai d'un composant cassé
      // qui ne monte jamais rien.
      expect(sentinelle(io).observes).toHaveLength(1)

      // Le DISCRIMINANT — c'est lui qui distingue « différé par la sentinelle » de « chunk en
      // cours de chargement » : les deux placeholders sont le MÊME markup par construction.
      // Sans lui, une garde E2E reste verte après retrait de la sentinelle (revue 2026-09-07).
      expect(container.querySelector('[data-montage="differe"]')).not.toBeNull()

      // ── APRÈS ────────────────────────────────────────────────────────────────
      approcher(io)
      expect(screen.getByTestId('espece-map')).toBeInTheDocument()
      expect(placeholder(container)).toBeNull()
      expect(container.querySelector('[data-montage="fait"]')).not.toBeNull()
    } finally {
      io.restaurer()
    }
  })

  it('une salve NON intersectante ne monte rien (la sentinelle lit `isIntersecting`, pas « une entrée est arrivée »)', () => {
    const io = mockIntersectionObserver()
    try {
      renderSection()
      const s = sentinelle(io)
      act(() => {
        io.emettre([{ cible: s.observes[0], visible: false }], s)
      })
      expect(screen.queryByTestId('espece-map')).toBeNull()

      // ⚠️ **TÉMOIN — sans lui, cette assertion est verte sur un canal MORT** (ajouté en revue
      // adverse le 2026-09-07). Si `io.emettre` cessait de router vers la sentinelle (mauvaise
      // instance, forme d'entrée changée, `cible` ignorée), le callback ne serait JAMAIS appelé
      // et « la carte n'est pas montée » resterait vrai — le test prouverait « rien ne s'est
      // passé », pas « `isIntersecting: false` a été lu ». On rejoue donc une salve VISIBLE sur
      // la MÊME instance : elle doit monter, ce qui prouve que le canal fonctionnait pendant
      // l'assertion négative. C'était la seule assertion du fichier privée de témoin.
      act(() => {
        io.emettre([{ cible: s.observes[0], visible: true }], s)
      })
      expect(screen.getByTestId('espece-map')).toBeInTheDocument()
    } finally {
      io.restaurer()
    }
  })

  it('une fois montée, la carte ne redescend JAMAIS — un aller-retour de défilement ne re-paierait pas MapLibre', () => {
    const io = mockIntersectionObserver()
    try {
      renderSection()
      approcher(io)
      expect(screen.getByTestId('espece-map')).toBeInTheDocument()
      // L'observateur est déconnecté au montage : plus rien à émettre, et rien ne
      // redescend. On vérifie les deux, la seconde étant celle qui coûte cher à trahir.
      expect(sentinelle(io).deconnecte).toBe(true)
      expect(screen.getByTestId('espece-map')).toBeInTheDocument()
    } finally {
      io.restaurer()
    }
  })
})

describe('AC3 — sans `IntersectionObserver`, la carte est montée immédiatement (D3)', () => {
  it('la carte est là au premier rendu, sans aucun geste', () => {
    // ⚠️ Aucun `mockIntersectionObserver()` ici : jsdom n'en fournit AUCUN, et
    // `src/test/setup.ts` n'en pose aucun. C'est donc l'état réel du monde sans IO.
    expect(typeof IntersectionObserver, 'jsdom fournit un IO — ce test ne mesure plus rien').toBe(
      'undefined',
    )
    const { container } = renderSection()
    expect(screen.getByTestId('espece-map')).toBeInTheDocument()
    expect(placeholder(container)).toBeNull()
  })
})

// ── Le contexte de grille, pour AC4, AC5 et AC7 ──────────────────────────────────
const MATIERE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
  ],
}
const STATS_ESPECE: EspeceStatsPayload = {
  kpi: { nb_obs: 1200, nb_communes: 12, an_min: 1998, an_max: 2025 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
} as unknown as EspeceStatsPayload

/** Sonde de store : elle rend l'ordre des stats, pour qu'AC7 puisse le comparer. */
function SondeStatsOrder() {
  const ordre = useFicheStore((s) => s.statsOrder)
  const visibles = useFicheStore((s) => s.visibleStats)
  return (
    <div
      data-testid="sonde-stats"
      data-ordre={ordre.join(',')}
      data-carte-visible={String(Boolean(visibles['fiche.map']))}
    />
  )
}

function renderFiche(opts: { nbObs?: number } = {}) {
  const nbObs = opts.nbObs ?? 1200
  const props = {
    cdRef: '791564',
    cdRefNum: 791564,
    loading: false,
    stats: { ...STATS_ESPECE, kpi: { ...STATS_ESPECE.kpi, nb_obs: nbObs } },
    observations: [],
    statuts: [],
    nomVern: 'Renard roux',
    lbNom: 'Vulpes vulpes',
    fromHref: '/especes',
    territoires: MATIERE,
    kpiEpingle: false,
    visuConfig: {},
    ordreFiche: [],
  } as unknown as FicheEspeceExplorableProps
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" visuConfig={{}} kpiEpingle={false}>
      <SondeStatsOrder />
      <FicheEspeceExplorable {...props} dispositif={DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('espece', DISPOSITIF_PROPOSE.blocs)} />
    </FicheStoreProvider>,
  )
}

/**
 * ⚠️ **Ce que ce bloc prouve, et ce qu'il NE prouve PAS** (rectifié en revue adverse le
 * 2026-09-07, mutation à l'appui). Il prouve la **non-régression de l'ancre** du sommaire et
 * la présence d'un placeholder à hauteur déclarée, carte non montée. Il ne prouve **pas** que
 * la sentinelle doit rendre un élément truthy : au point d'accrochage retenu (D2), le
 * `data-section` conditionnel de `FicheCrossFilterBindingBase.tsx:609-613` teste ce que rend
 * `renderStat('fiche.map')` — et `FicheCrossFilterBinding.tsx:310-329` retourne la section
 * INCONDITIONNELLEMENT. Muter la sentinelle en `null` laisse donc cette assertion **verte**.
 * Ce que le `null` casserait réellement est la HAUTEUR (cellule vide ⇒ ancre écartée du compte
 * par `ancresMesurables()`), et c'est l'assertion de placeholder ci-dessous qui en témoigne —
 * dans la limite, écrite en tête de fichier, où jsdom rend toutes les boîtes à 0 px.
 */
describe('AC4 — l’ancre du sommaire et sa hauteur survivent au non-montage', () => {
  it('le conteneur de grille porte toujours `data-section="cartographie"` carte NON montée', () => {
    const io = mockIntersectionObserver()
    try {
      const { container } = renderFiche()
      // TÉMOIN — on est bien dans l'état « carte non montée », sinon l'assertion suivante
      // prouverait seulement que l'ancre existe quand la carte est là (l'état d'avant la story).
      expect(screen.queryByTestId('espece-map')).toBeNull()

      const section = container.querySelector('[data-section-key="carte"]')
      expect(section, 'la section carte est introuvable').not.toBeNull()
      const ancre = section!.closest('[data-section]')
      expect(ancre?.getAttribute('data-section')).toBe('cartographie')

      // …et le nœud rendu a une HAUTEUR déclarée : `ancresMesurables()` écarte du compte
      // du sommaire toute ancre de hauteur nulle dès qu'une ancre de la page en a une.
      expect(placeholder(section as HTMLElement)).not.toBeNull()
    } finally {
      io.restaurer()
    }
  })
})

describe('AC5 — les deux call-sites héritent, et le texte de « données limitées » reste vrai', () => {
  it('site NOMINAL : la sentinelle s’applique (carte différée), le titre de section reste rendu', () => {
    const io = mockIntersectionObserver()
    try {
      const { container } = renderFiche()
      const section = container.querySelector('[data-section-key="carte"]') as HTMLElement
      expect(within(section).getByRole('heading', { name: /Carte d’occurrence|Carte d'occurrence/ })).toBeInTheDocument()
      expect(screen.queryByTestId('espece-map')).toBeNull()
    } finally {
      io.restaurer()
    }
  })

  it('site BAS VOLUME : la carte est différée elle aussi, et « distribution spatiale » reste ABSENT du texte', () => {
    // ⛔ `DonneesLimitees` reçoit `carteAffichee` et RETIRE « distribution spatiale » de son
    // énumération quand la carte est offerte. Une carte qui ne se monterait JAMAIS rendrait
    // ce texte FAUX — c'est un mensonge produit, pas un détail de rendu.
    const io = mockIntersectionObserver()
    try {
      const { container } = renderFiche({ nbObs: 3 })
      // TÉMOIN — on est bien sur le SECOND call-site. Sans lui, ce test rejouerait le
      // premier et l'AC serait vert sans avoir jamais visité le chemin qu'il nomme.
      const limitees = container.querySelector('[aria-label="Section Données limitées"]')
      expect(limitees, 'le fallback « données limitées » n’a pas été rendu — ce test rejoue le site nominal').not.toBeNull()

      // La carte y est différée comme ailleurs (un seul composant, D2) …
      expect(screen.queryByTestId('espece-map')).toBeNull()
      const section = container.querySelector('[data-section-key="carte"]') as HTMLElement | null
      expect(section, 'la carte n’est pas offerte sous le seuil — 18-1 est cassée').not.toBeNull()
      expect(placeholder(section!)).not.toBeNull()

      // …et le texte continue de NE PAS annoncer la distribution spatiale comme indisponible.
      expect(container.textContent).not.toContain('distribution spatiale')

      // TÉMOIN de mordant : la carte, une fois approchée, arrive bien sur CE site aussi.
      approcher(io)
      expect(screen.getByTestId('espece-map')).toBeInTheDocument()
    } finally {
      io.restaurer()
    }
  })
})

describe('AC7 — ni le store, ni le chipset, ni `?stats=` ne bougent (D5)', () => {
  it('`fiche.map` reste dans `statsOrder` et visible, carte montée ou non — l’ordre est IDENTIQUE avant/après', () => {
    const io = mockIntersectionObserver()
    try {
      renderFiche()
      const sonde = screen.getByTestId('sonde-stats')
      const ordreAvant = sonde.getAttribute('data-ordre')

      // TÉMOIN — la clé est bien dans l'ordre, sinon la comparaison ci-dessous serait vide.
      expect(ordreAvant).toContain('fiche.map')
      expect(sonde.getAttribute('data-carte-visible')).toBe('true')
      expect(screen.queryByTestId('espece-map')).toBeNull() // la carte n'est PAS montée

      approcher(io)
      expect(screen.getByTestId('espece-map')).toBeInTheDocument()

      // ⛔ `?stats=` est sérialisé DEPUIS `statsOrder` (`ficheShareState.ts:122`) : un ordre
      // identique est un lien de partage identique. Le montage paresseux ne déplace que la
      // réalisation DOM, jamais l'identité d'une URL partagée.
      expect(screen.getByTestId('sonde-stats').getAttribute('data-ordre')).toBe(ordreAvant)
      expect(screen.getByTestId('sonde-stats').getAttribute('data-carte-visible')).toBe('true')
    } finally {
      io.restaurer()
    }
  })
})
