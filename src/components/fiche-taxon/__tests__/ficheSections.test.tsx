// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.0 — ancres de section A5 (items de la grille fiche) et A6 (slots éditoriaux et
 * table descendante), plus la moitié fiche d'AC6.
 *
 * ⚠️ **La règle prouvée ici est D7 : une ancre n'existe QUE si quelque chose est rendu.**
 * Trois sites rendent légitimement `null` en production — `fiche.statutsDetail` sans famille
 * rendable, la clé non-ancre du duo « En quelques mots », la table `fiche.especes` décochée ou
 * sous « données limitées ». Une ancre de hauteur nulle fausserait le « k/N » de 28-3.2 et
 * pourrait entrer dans la bande de lecture de l'observateur ; un wrapper `<div>` inconditionnel
 * déposerait en plus, dans un `space-y-6`, un blanc de 24 px visible sur des fiches réelles.
 *
 * ⚠️ **Chaque assertion d'ABSENCE vient avec son TÉMOIN** (rétro Epic 25, B2) : « l'item qui rend
 * `null` n'a pas l'attribut » ne prouve rien tant que le même cas ne montre pas son voisin qui
 * l'a. Sans témoin, un module cassé qui ne rendrait plus rien du tout serait vert.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

vi.mock('../sections/EspeceKpiCards', () => ({
  default: () => <div data-testid="kpi-cards" />,
  TaxonKpiCards: () => <div data-testid="kpi-cards" />,
}))
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => <div data-testid="map" /> }))
vi.mock('../sections/EspeceCarteOccurrenceSection', () => ({ default: () => <div data-testid="carte-occ" /> }))
vi.mock('../sections/TaxonEspecesTable', () => ({
  TaxonEspecesTable: () => <div data-testid="taxon-especes-table" />,
}))
vi.mock('../sections/TaxonAPropos', () => ({ default: () => <div data-testid="apropos" /> }))
/**
 * ⚠️ **Le mock de la capsule est PILOTABLE, et c'est le seul moyen de monter le cas mordant.**
 * `renderEditorial('fiche.capsule')` rend TOUJOURS `<CapsuleSavoirBloc>` — un élément truthy —
 * et c'est `CapsuleSavoir` qui sort en `null` quand la route `/fait` répond `{faits: []}`, ce
 * qui est l'état PERMANENT de tout tenant dont la table `taxon_facts` n'est pas seedée. Un mock
 * qui peint toujours rend la garde de D7 verte sur exactement le cas qu'elle doit voir.
 */
const etatMocks = vi.hoisted(() => ({ capsuleVide: false }))

vi.mock('../CapsuleSavoirBloc', () => ({
  CapsuleSavoirBloc: () => (etatMocks.capsuleVide ? null : <div data-testid="capsule" />),
}))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="duo" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('../sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: () => <div data-testid="fil-ariane" />,
}))

import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../FicheEspeceExplorable'
import FicheTaxonSupraExplorable, {
  type FicheTaxonSupraExplorableProps,
} from '../FicheTaxonSupraExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { ficheUnifiedSlots } from '@/lib/visu/ficheVisibility'
import { sectionOf } from '@/lib/charts/sections'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload, TaxonEspecesPayload } from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatutBdc } from '@/types/fiche-espece'
import { DISPOSITIF_PROPOSE, DISPOSITIF_SANS_SECTION, affichageFicheDeTest } from '@/test/dispositifFixture'
import type { DispositifSections } from '@/lib/layoutMonde'

const MATIERE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
    { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 400 },
  ],
}

const STATS_ESPECE: EspeceStatsPayload = {
  kpi: { nb_obs: 1200, nb_communes: 12, an_min: 1998, an_max: 2025 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
} as unknown as EspeceStatsPayload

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
  statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: {}, nbProtegees: 6, nbZnieff: 3 },
}

function renderEspece(opts: { dispositif?: DispositifSections; statuts?: EspeceStatutBdc[]; kpiEpingle?: boolean } = {}) {
  const props = {
    cdRef: '60586',
    cdRefNum: 60586,
    loading: false,
    stats: STATS_ESPECE,
    observations: [],
    identite: null,
    rangsFil: [],
    nomScientifique: 'Vulpes vulpes',
    territoires: MATIERE,
    statuts: opts.statuts ?? [],
    kpiEpingle: opts.kpiEpingle ?? false,
    visuConfig: {},
    ordreFiche: [],
  } as unknown as FicheEspeceExplorableProps
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" visuConfig={{}} kpiEpingle={opts.kpiEpingle ?? false}>
      <FicheEspeceExplorable {...props} dispositif={opts.dispositif ?? DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('espece', (opts.dispositif ?? DISPOSITIF_PROPOSE).blocs)} />
    </FicheStoreProvider>,
  )
}

function renderTaxon(opts: { kpiEpingle?: boolean; dispositif?: DispositifSections } = {}) {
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
    kpiEpingle: opts.kpiEpingle ?? false,
    visuConfig: {},
    ordreFiche: [],
  } as unknown as FicheTaxonSupraExplorableProps
  return render(
    <FicheStoreProvider ordreFiche={[]} context="taxon" rang="famille" visuConfig={{}} kpiEpingle={opts.kpiEpingle ?? false}>
      <FicheTaxonSupraExplorable {...props} dispositif={opts.dispositif ?? DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('taxon', (opts.dispositif ?? DISPOSITIF_PROPOSE).blocs)} />
    </FicheStoreProvider>,
  )
}

const ancres = (c: HTMLElement) => Array.from(c.querySelectorAll('[data-section]'))

describe('story backlog-sommaire-11a (AC3, AC4) : les ancres lisent la table du layout', () => {
  it('sans section dans le layout, aucune ancre `data-section` sur les deux fiches', () => {
    expect(ancres(renderEspece({ dispositif: DISPOSITIF_SANS_SECTION }).container)).toHaveLength(0)
    cleanup()
    expect(ancres(renderTaxon({ dispositif: DISPOSITIF_SANS_SECTION }).container)).toHaveLength(0)
  })

  it('avec des sections, chaque ancre porte l’`id` de SA section du layout, et rien d’autre', () => {
    const { container } = renderTaxon()
    const ids = new Set(DISPOSITIF_PROPOSE.sections.map((s) => s.id))
    const lues = ancres(container).map((a) => a.getAttribute('data-section')!)
    expect(lues.length).toBeGreaterThan(0)
    for (const id of lues) expect(ids.has(id), id).toBe(true)
  })
})

describe('AC5 — A5, les items de la grille fiche s’ancrent, tous `kind` confondus', () => {
  it('la carte (`fiche.map`, un `kind:"map"`) est ancrée — l’ancre n’est PAS `FichePromotedChartCard`', () => {
    // ⛔ Le cadrage prescrivait `FichePromotedChartCard` : trois des cinq natifs analytiques ne
    // passent PAS par ce composant, et la section « Carte » serait restée grisée à 0 sur TOUTES
    // les fiches alors que la carte est à l'écran.
    const { container } = renderEspece()
    const carte = screen.getByTestId('carte-occ')
    expect(carte.closest('[data-section]')?.getAttribute('data-section')).toBe('cartographie')
    expect(ancres(container).filter((n) => n.getAttribute('data-section') === 'cartographie')).toHaveLength(1)
  })

  it('D7 — un item qui rend `null` n’a PAS l’attribut, son voisin qui rend l’a (témoin)', () => {
    // `statuts: []` ⇒ `fiche.statutsDetail` rend `null` tout en restant dans `renderedStatsOrder`
    // (le `<div>` d'item reste émis : le packing `ficheGetColSpan` en dépend).
    const { container } = renderEspece({ statuts: [] })
    // La grille fiche est identifiée par sa classe de packing (`lg:grid-flow-dense`), et non
    // par un `.grid` nu : la page en contient d'autres (bandeau KPI, blocs éditoriaux).
    const grille = container.querySelector('div.grid[class*="grid-flow-dense"]')
    expect(grille, 'la grille de la fiche est introuvable — le test scanne le vide').not.toBeNull()
    const items = Array.from(grille!.children)
    const vides = items.filter((n) => n.childElementCount === 0)
    const pleins = items.filter((n) => n.childElementCount > 0)

    // TÉMOIN — il y a bien des deux sortes dans ce rendu.
    expect(vides.length).toBeGreaterThan(0)
    expect(pleins.length).toBeGreaterThan(0)

    for (const n of vides) expect(n.hasAttribute('data-section')).toBe(false)

    // ⚠️ Le bandeau KPI est le TROISIÈME cas, et il est VOULU : il rend quelque chose et n'a
    // pourtant aucune ancre, parce que sa clé est dans `CLES_HORS_SOMMAIRE` (D8 — il n'est pas
    // une destination). Le confondre avec les items vides ferait passer pour un effet de D7 ce
    // qui est un effet de D8, et l'assertion cesserait de mordre sur le vrai cas.
    const [kpi, autres] = [
      pleins.filter((n) => n.querySelector('[data-testid="fiche-kpi-surface"]')),
      pleins.filter((n) => !n.querySelector('[data-testid="fiche-kpi-surface"]')),
    ]
    expect(kpi).toHaveLength(1) // témoin : le bandeau est bien dans la grille en mode `flux`
    expect(kpi[0].hasAttribute('data-section')).toBe(false)
    expect(autres.length).toBeGreaterThan(0) // témoin
    for (const n of autres) expect(n.getAttribute('data-section')).toBeTruthy()
  })
})

describe('AC5 — A6, les slots éditoriaux et la table descendante', () => {
  it('espèce — 5 slots éditoriaux émis, 4 nœuds rendus : la clé absorbée du duo ne laisse RIEN', () => {
    // F5 : les slots étaient des `React.Fragment` (sans nœud DOM). Un wrapper INCONDITIONNEL
    // déposerait ici un `<div>` vide et un blanc de 24 px dans le `space-y-6`.
    const slotsEditoriaux = ficheUnifiedSlots('espece', {}, []).filter((s) => s.kind === 'editorial')
    expect(slotsEditoriaux).toHaveLength(5) // témoin : les 5 éditoriaux sont bien émis
    expect(slotsEditoriaux.every((s) => sectionOf(s.key) === 'presentation')).toBe(true)

    const { container } = renderEspece()
    const presentation = ancres(container).filter((n) => n.getAttribute('data-section') === 'presentation')
    expect(presentation).toHaveLength(4)
    for (const n of presentation) expect(n.childElementCount).toBeGreaterThan(0)
  })

  it('D11 — un slot dont le COMPOSANT rend `null` ne pèse RIEN dans le `space-y-6`', () => {
    // ⛔ **Le trou que ce cas ferme, et il était réel au merge.** Le garde-fou de D7 teste
    // `renderEditorial(key)`, c'est-à-dire l'ÉLÉMENT RENDU — pas ce qu'il PEINT. Trois
    // composants sortent en `null` DEPUIS L'INTÉRIEUR d'un élément truthy (`CapsuleSavoir`
    // sans faits, `TaxonAPropos` sans paragraphe ni date géo, le duo sans aucune moitié), et
    // sur un tenant dont les tables d'enrichissement ne sont pas seedées les trois tombent
    // ensemble. Le wrapper `<div>` remplaçait alors un `React.Fragment` qui ne produisait AUCUN
    // nœud : `space-y-6` posait 24 px de blanc par slot muet, jusqu'à 72 px — c'est-à-dire la
    // régression que D11 (« zéro pixel déplacé ») interdit nommément. `empty:hidden` la ferme.
    etatMocks.capsuleVide = true
    try {
      const { container } = renderEspece()
      const vides = ancres(container).filter((n) => n.childElementCount === 0)
      // TÉMOIN — le cas EXISTE dans ce rendu (sans lui, la boucle qui suit tourne à vide).
      expect(vides.length).toBeGreaterThan(0)
      for (const n of vides) {
        expect(
          n.className.split(/\s+/),
          "un wrapper d'ancre vide sans `empty:hidden` = 24 px de blanc en production",
        ).toContain('empty:hidden')
      }
      // TÉMOIN INVERSE (rétro Epic 25, B2) — les ancres qui peignent sont toujours là, et
      // `empty:hidden` ne les touche pas : `:empty` ne matche que les nœuds sans enfant.
      const pleines = ancres(container).filter((n) => n.childElementCount > 0)
      expect(pleines.length).toBeGreaterThan(0)
    } finally {
      etatMocks.capsuleVide = false
    }
  })

  it('taxon — la table `fiche.especes` porte l’ancre `liste`, dérivée de sa clé de registre', () => {
    // Le slot `{kind:'especes'}` ne porte PAS de `key` : la section se dérive de la clé de
    // registre, jamais d'un littéral.
    const { container } = renderTaxon()
    const table = screen.getByTestId('taxon-especes-table')
    expect(table.closest('[data-section]')?.getAttribute('data-section')).toBe('liste')
    expect(ancres(container).filter((n) => n.getAttribute('data-section') === 'liste')).toHaveLength(1)
  })

  it('taxon — les slots éditoriaux portent l’ancre `presentation`, et la 7ᵉ section EXISTE', () => {
    // ⛔ **Le trou que ce cas ferme, prouvé par mutation le 2026-09-08** : la ligne d'ancre des
    // éditoriaux du taxon supra (`FicheTaxonSupraExplorable.tsx:850`) pouvait être SUPPRIMÉE
    // sans qu'un seul test ne rougisse. La suite ne prouvait les 4 ancres `presentation` que
    // sur la fiche ESPÈCE ; côté taxon elle ne vérifiait que l'ancre `liste` — laquelle suffit
    // à satisfaire la garde d'émetteurs, qui n'exige du fichier qu'AU MOINS un `data-section=`.
    // ⚠️ L'E2E ne mord pas non plus : il compare le compte affiché aux ancres présentes dans le
    // DOM, donc les deux côtés bougent ensemble (tautologie par construction).
    // Symptôme sur TOUTES les fiches taxon supra : « Présentation » (la 7ᵉ section, celle qui
    // est la raison d'être documentée de l'ancien `sectionsDuCatalogue`, devenu `segmentsDeLaSurface`) est listée grisée à 0 alors
    // qu'elle est à l'écran, et n'est jamais atteignable au saut.
    const { container } = renderTaxon()
    const presentation = ancres(container).filter((n) => n.getAttribute('data-section') === 'presentation')
    expect(presentation).toHaveLength(4)
    for (const n of presentation) expect(n.childElementCount).toBeGreaterThan(0)
  })

  it('taxon — D11 : un slot dont le COMPOSANT rend `null` ne pèse RIEN non plus ICI', () => {
    // ⛔ **La surface où le défaut a été MESURÉ n'était pas celle qui était gardée.** Le cas
    // mordant de D11 ne montait que `renderEspece()` : retirer `empty:hidden` des DEUX wrappers
    // du taxon supra laissait la suite entièrement verte (945 tests). Or c'est la fiche taxon
    // supra qui empile 26 042 px, et c'est elle que `deferred-work.md` / 28-3.0-B relève en
    // navigateur avec des ancres de hauteurs `[140, 0, 463]` px dans `presentation`.
    // La classe n'a que 3 occurrences dans tout `src/**` et elle a l'air décorative : le premier
    // développeur qui « nettoie » rétablit 24 à 72 px de blanc sur tout tenant dont `taxon_facts` /
    // `taxon_descriptions` ne sont pas seedées, c'est-à-dire l'état par défaut au bootstrap.
    etatMocks.capsuleVide = true
    try {
      const { container } = renderTaxon()
      const vides = ancres(container).filter((n) => n.childElementCount === 0)
      // TÉMOIN — le cas EXISTE sur cette surface aussi (sans lui, la boucle tourne à vide).
      expect(vides.length).toBeGreaterThan(0)
      for (const n of vides) {
        expect(
          n.className.split(/\s+/),
          "un wrapper d'ancre vide sans `empty:hidden` = 24 px de blanc sur la fiche taxon",
        ).toContain('empty:hidden')
      }
      // TÉMOIN INVERSE (rétro Epic 25, B2) — les ancres qui peignent sont intactes.
      expect(ancres(container).filter((n) => n.childElementCount > 0).length).toBeGreaterThan(0)
    } finally {
      etatMocks.capsuleVide = false
    }
  })

  it('aucune ancre à valeur vide sur les deux surfaces (le `?? undefined` de D7)', () => {
    for (const monter of [renderEspece, renderTaxon]) {
      const { container, unmount } = monter()
      const trouvees = ancres(container)
      expect(trouvees.length).toBeGreaterThan(0)
      for (const n of trouvees) expect(n.getAttribute('data-section')).not.toBe('')
      unmount()
    }
  })
})

describe('AC6 — le KPI fiche n’est pas une destination, et `data-section-key` n’est pas `data-section`', () => {
  it('la surface KPI est rendue et ne porte aucune ancre', () => {
    for (const monter of [renderEspece, renderTaxon]) {
      const { unmount } = monter()
      const kpi = screen.getByTestId('fiche-kpi-surface') // témoin : l'organe EST monté
      expect(kpi.hasAttribute('data-section')).toBe(false)
      // Ni lui, ni son item de grille : la clé est dans `CLES_HORS_SOMMAIRE`.
      expect(kpi.closest('[data-section]')).toBeNull()
      unmount()
    }
  })

  it('mode `entete` — le KPI ÉPINGLÉ est monté et ne porte aucune ancre (AC6, 2ᵉ mode)', () => {
    // ⛔ AC6 exige les DEUX modes de `kpi_placement`. Les quatre montages du fichier avaient
    // `kpiEpingle: false`, donc le mode `'flux'` seul : `renderKpiEpingle()` rend `null` en
    // `'flux'`, et la branche épinglée — le site que D5 nomme — n'était jamais exécutée. Le
    // seul KPI observé était celui de la GRILLE, c'est-à-dire l'effet de D8 sur A5.
    for (const monter of [
      () => renderEspece({ kpiEpingle: true }),
      () => renderTaxon({ kpiEpingle: true }),
    ]) {
      const { container, unmount } = monter()
      const kpi = screen.getByTestId('fiche-kpi-surface') // témoin : l'organe épinglé EST monté
      expect(kpi.hasAttribute('data-section')).toBe(false)
      expect(kpi.closest('[data-section]')).toBeNull()
      // Témoin inverse : la page porte bien d'autres ancres dans ce mode.
      expect(ancres(container).length).toBeGreaterThan(0)
      unmount()
    }
  })

  it('`[data-section]` ne sélectionne PAS un nœud `data-section-key` (F6)', () => {
    // 14 sites du dépôt portent `data-section-key` — un seam de test E2E nommé, sans rapport
    // avec le regroupement. Le risque est de LECTURE humaine, pas de runtime : on l'écrit.
    const hote = document.createElement('div')
    hote.innerHTML = '<i data-section-key="stats"></i><b data-section="liste"></b>'
    expect(hote.querySelectorAll('[data-section]')).toHaveLength(1)
    expect(hote.querySelector('[data-section]')!.tagName).toBe('B')

    // Et sur un rendu RÉEL : les nœuds à seam existent, aucun n'est pris pour une ancre.
    const { container } = renderEspece()
    const seams = Array.from(container.querySelectorAll('[data-section-key]'))
    expect(seams.length).toBeGreaterThan(0) // témoin
    for (const n of seams) expect(n.hasAttribute('data-section')).toBe(false)
  })
})
