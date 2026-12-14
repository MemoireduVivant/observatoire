// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le chipset FICHE, groupé et en feuille — story 28-3.4 (T5, AC6, AC7, AC12, AC13 ; fait F1).
 *
 * ⚠️ **Le fait le plus coûteux de cette story est ici** : le chipset et le sommaire ne groupent
 * PAS le même ensemble. Le catalogue de la fiche porte cinq blocs éditoriaux
 * (`userToggleable:false`) qui ne sont pas des cases ; nourrir le chipset de ce catalogue
 * produirait un groupe « Présentation · 0 affichés sur 5 » que rien ne peut jamais remplir.
 * Presque juste, et faux : un panneau qui annonce cinq contenus qu'il ne rendra jamais est un
 * mensonge, pas une imprécision.
 *
 * ⚠️ Second fait mesuré (T0.2) : la fiche ESPÈCE rend 7 cases groupables pour 4 groupes, dont
 * deux singletons. Le prédicat de D10 la laisse donc **à plat** — et c'est un profil, pas une
 * exception nommée : le même code décide sur les trois surfaces.
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Gabarit } from '@/hooks/useGabarit'
import type { FicheContext } from '@/lib/fiches/types'
import { SECTION_LABELS } from '@/lib/charts/sections'

/** ⚠️ `window.matchMedia` est `undefined` en jsdom : sans ce mock, `useGabarit` rend `null`. */
let gabaritCourant: Gabarit | null = 'large'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

/**
 * ⛔ **LE DISPOSITIF EST ÉPINGLÉ ACTIF, ET C'EST DÉLIBÉRÉ** (story `backlog-sommaire-11a`).
 *
 * Ce fichier mesure le prédicat de **PROFIL** (`grouperLesCases`, D10 de 28-3.4) : *ce jeu de
 * cases mérite-t-il des groupes ?* Une SECONDE question se pose en amont : *ce tenant a-t-il des
 * sections ?* (`sommaireActif`). Sans section, plus rien ne se grouperait ici, et ce fichier serait
 * vert pour la mauvaise raison. Le gate lui-même est couvert par `sommaireActifRendu.test.tsx`.
 */
import { DISPOSITIF_PROPOSE, segmentsDu, affichageFicheDeTest } from '@/test/dispositifFixture'

import FicheStatsToggle from '../FicheStatsToggle'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import { aplatirMonde, deriverDispositif } from '@/lib/layoutMonde'
import { segmentsDeLaSurface } from '@/lib/charts/composerAffichage'
import { clesRendablesFiche, contexteFiche } from '@/lib/visu/sectionDisponibilite'
import { LIBELLE_HORS_SECTION } from '@/components/filters/ChipsetSections'

/** Une fiche taxon porte son rang (requis au typage) : la classe, rang supra de milieu de chaîne. */
function monter(context: Exclude<FicheContext, 'territoire'>, props: Record<string, unknown> = {}) {
  const communs = { dispositif: DISPOSITIF_PROPOSE, segments: segmentsDu(DISPOSITIF_PROPOSE), ordreFiche: [] as readonly string[] }
  return render(
    <FicheStoreProvider ordreFiche={[]} context={context}>
      {context === 'taxon' ? (
        <FicheStatsToggle {...communs} affichage={affichageFicheDeTest('taxon', DISPOSITIF_PROPOSE.blocs, 'sommaire', 'classe')} context="taxon" rang="classe" {...props} />
      ) : (
        <FicheStatsToggle {...communs} affichage={affichageFicheDeTest('espece', DISPOSITIF_PROPOSE.blocs)} context="espece" {...props} />
      )}
    </FicheStoreProvider>,
  )
}

function compterCases(): number {
  return (
    screen.queryAllByTestId('chipset-case-active').length +
    screen.queryAllByTestId('chipset-case-inactive').length
  )
}

beforeEach(() => {
  gabaritCourant = 'large'
})

describe('F1 — les groupes viennent des CASES, jamais du catalogue de l’hôte', () => {
  it('aucun groupe « Présentation » : ses cinq membres ne sont pas des cases', () => {
    monter('taxon')
    expect(
      screen.queryByText(SECTION_LABELS.presentation),
      'les blocs éditoriaux sont `userToggleable:false` : ils ne passent ni par `visibleStats` ' +
        'ni par `statsOrder`, donc le chipset n’en rend AUCUNE case.',
    ).toBeNull()
  })

  it('la fiche ESPÈCE reste À PLAT — 7 cases pour 4 groupes, mesuré le 2026-09-07', () => {
    monter('espece')
    expect(screen.getByTestId('chipset-sections').dataset.groupe).toBe('non')
    expect(
      screen.queryAllByTestId('filter-group'),
      'un accordéon dont deux groupes sur quatre n’ont qu’un membre coûte plus de gestes ' +
        'qu’il n’en économise.',
    ).toHaveLength(0)
    expect(compterCases(), 'les 8 cases sont là, simplement pas rangées').toBe(8)
  })

  it('la fiche TAXON SUPRA, elle, GROUPE — même prédicat, autre profil', () => {
    monter('taxon')
    expect(screen.getByTestId('chipset-sections').dataset.groupe).toBe('oui')
    expect(screen.getAllByTestId('filter-group').length).toBeGreaterThan(1)
  })
})

describe('AC3 / AC13 (négatif) — la rangée de tête et le compte des cases', () => {
  it('`fiche.kpi` est rendue hors groupe, en tête', () => {
    monter('taxon')
    expect(within(screen.getByTestId('chipset-tete')).getByText('Chiffres clés')).toBeInTheDocument()
  })

  it('D2 — bandeau ÉPINGLÉ ⇒ la rangée de tête est VIDE, donc PAS RENDUE', () => {
    // Le cas n'est pas théorique : `ficheAnalyticalKeys` retire `fiche.kpi` du chipset quand le
    // bandeau est épinglé en en-tête. Un titre suivi de rien serait le pire cas d'a11y.
    monter('taxon', { kpiEpingle: true })
    expect(screen.queryByTestId('chipset-tete')).toBeNull()
    expect(screen.queryByText('Chiffres clés')).toBeNull()
  })

  it('le nombre de cases est le même sous `large` et dans la feuille dépliée', () => {
    const { unmount } = monter('taxon')
    const sousLarge = compterCases()
    expect(sousLarge).toBeGreaterThan(10)
    unmount()

    gabaritCourant = 'petit'
    monter('taxon')
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    for (const entete of within(screen.getByRole('dialog')).getAllByRole('button', { expanded: false })) {
      fireEvent.click(entete)
    }
    expect(compterCases()).toBe(sousLarge)
  })

  it('zéro case rendable ⇒ AUCUN encart, même sous le gabarit de la feuille', () => {
    // Doctrine `isCouchesPanelVisible`, déjà tenue avant cette story : elle ne doit pas se
    // perdre dans la branche NEUVE, où rien ne la rappellerait.
    const masquerTout = {
      hidden: Object.fromEntries(
        ['fiche.kpi', 'fiche.map', 'fiche.statutsDetail', 'fiche.repartitionLr', 'fiche.accumulationObs',
         'fiche.especes', 'phenologie', 'calendarObs', 'radialBarPheno', 'heatmapGroupe', 'groupes',
         'pieGroupes', 'treeTaxo', 'topEspeces', 'sunburstTaxo', 'treemapTaxo', 'scatterRichesse',
         'networkGalaxie', 'parallelCoordFamilles', 'swarmplotEspeces', 'listesRouges',
         'statutsReglementaires', 'sankeyGroupesStatuts', 'marimekkoGroupesStatuts',
         'listePatrimoniale', 'chordStatuts', 'waffleStatuts', 'bumpStatutsLR', 'radarComparaison',
         'evolutionGroupes', 'observationsAnnuelles', 'bumpFamilles', 'areaBumpFamilles',
         'funnelFraicheur', 'accumulationCurve', 'effortRichesse', 'decouvertesAnnuelles',
         'richesseAnnuelle', 'listeEspeces', 'cartePointages'].map((k) => [k, true]),
      ),
    }
    gabaritCourant = 'petit'
    const { container } = render(
      <FicheStoreProvider ordreFiche={ordreHistoriqueFiche(masquerTout)} context="espece" visuConfig={masquerTout}>
        <FicheStatsToggle dispositif={DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('espece', DISPOSITIF_PROPOSE.blocs)} segments={segmentsDu(DISPOSITIF_PROPOSE)} ordreFiche={ordreHistoriqueFiche(masquerTout)} context="espece" visuConfig={masquerTout} />
      </FicheStoreProvider>,
    )
    expect(container.innerHTML, 'jamais un déclencheur qui ouvre du vide').toBe('')
  })
})

describe('AC6 / AC7 — la feuille, et le prédicat positif', () => {
  it.each([
    ['petit', true],
    ['moyen', true],
    ['large', false],
    [null, false],
  ] as const)('gabarit `%s` ⇒ feuille : %s', (g, attenduFeuille) => {
    gabaritCourant = g
    monter('taxon')
    expect(screen.queryByTestId('stats-sheet-trigger') !== null).toBe(attenduFeuille)
  })

  it('`data-testid="fiche-stats-toggle"` survit aux DEUX modes (contrat de 18 suites E2E)', () => {
    const { unmount } = monter('taxon')
    expect(screen.getByTestId('fiche-stats-toggle')).toBeInTheDocument()
    unmount()
    gabaritCourant = 'petit'
    monter('taxon')
    expect(
      screen.getByTestId('fiche-stats-toggle'),
      'il est déclaré `@invariant` en tête de deux specs de portage : il ne bouge pas.',
    ).toBeInTheDocument()
  })

  it('le dialogue est modal, nommé, et Escape le ferme', () => {
    gabaritCourant = 'petit'
    monter('taxon')
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toBe('Statistiques')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('AC12 (négatif) — la navigation ne compose rien', () => {
  it('ouvrir la feuille, déplier un groupe et fermer laissent les cases exactement où elles sont', () => {
    gabaritCourant = 'petit'
    monter('taxon')
    /**
     * ⛔ **L'empreinte est prise GROUPES DÉPLIÉS, et c'est tout l'intérêt du test** (revue
     * adverse du 2026-09-07). En feuille, les groupes démarrent repliés et `FilterGroupCollapsible`
     * **démonte** son contenu : une empreinte prise à l'ouverture ne voyait que la rangée de
     * tête, soit UNE case (`fiche.kpi`). Le test comparait donc `"fiche.kpi"` à lui-même et
     * promettait une preuve d'ordre sur n cases en n'en observant qu'une — il n'aurait rougi que
     * si la rangée de tête avait disparu, ce qu'un autre test couvre déjà.
     */
    const empreinte = () => {
      const dialogue = within(screen.getByRole('dialog'))
      for (const entete of dialogue.getAllByRole('button', { expanded: false })) {
        fireEvent.click(entete)
      }
      return screen
        .queryAllByTestId('chipset-case-active')
        .map((n) => n.dataset.cle)
        .join(',')
    }

    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    const avant = empreinte()
    expect(
      avant.split(',').length,
      'sans plusieurs cases actives, une comparaison d’ORDRE ne prouve rien.',
    ).toBeGreaterThan(1)

    fireEvent.click(screen.getByTestId('filter-sheet-close'))
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))

    expect(
      empreinte(),
      'l’ordre des cases actives EST ce que `?stats=` encode : il ne bouge pas d’un cran.',
    ).toBe(avant)
  })
})

/**
 * ⛔ **La garde de gabarit des jumeaux de 28-3.3, absente des DEUX chipsets** (revue adverse du
 * 2026-09-12). Le jumeau territoire porte le même test : les deux chipsets ne doivent pas
 * diverger sur une règle que `FilterBar` et `FicheFiltres` appliquent déjà tous les deux.
 */
describe('28-3.4 (revue) — la feuille ne survit pas à la sortie de son gabarit', () => {
  it('ouvert en `moyen` puis passage en `large` : le panneau ne se rouvre PAS au retour', () => {
    gabaritCourant = 'moyen'
    const { rerender } = render(
      <FicheStoreProvider ordreFiche={[]} context="taxon">
        <FicheStatsToggle dispositif={DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('taxon', DISPOSITIF_PROPOSE.blocs, 'sommaire', 'classe')} segments={segmentsDu(DISPOSITIF_PROPOSE)} ordreFiche={[]} context="taxon" rang="classe" />
      </FicheStoreProvider>,
    )
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    gabaritCourant = 'large'
    rerender(
      <FicheStoreProvider ordreFiche={[]} context="taxon">
        <FicheStatsToggle dispositif={DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('taxon', DISPOSITIF_PROPOSE.blocs, 'sommaire', 'classe')} segments={segmentsDu(DISPOSITIF_PROPOSE)} ordreFiche={[]} context="taxon" rang="classe" />
      </FicheStoreProvider>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()

    gabaritCourant = 'moyen'
    rerender(
      <FicheStoreProvider ordreFiche={[]} context="taxon">
        <FicheStatsToggle dispositif={DISPOSITIF_PROPOSE} affichage={affichageFicheDeTest('taxon', DISPOSITIF_PROPOSE.blocs, 'sommaire', 'classe')} segments={segmentsDu(DISPOSITIF_PROPOSE)} ordreFiche={[]} context="taxon" rang="classe" />
      </FicheStoreProvider>,
    )
    expect(
      screen.queryByRole('dialog'),
      '⛔ `feuilleOuverte` restait `true` : le panneau plein écran se ROUVRAIT sans clic, et le ' +
        '`returnFocus` du `FocusLock` visait un déclencheur démonté (focus retombé sur `body`).',
    ).toBeNull()
    expect(screen.getByTestId('stats-sheet-trigger')).toHaveAttribute('aria-expanded', 'false')
  })
})

/**
 * Story backlog-admin-20 (AC4) : la couleur des cases décochées vient du seul `ChipsetSections` ;
 * chaque appelant la rend telle quelle, sans opacité.
 */
describe('Story 20 — cases décochées au jeton `--color-stat-inactive`', () => {
  it('FicheStatsToggle : chaque case décochée lit le jeton, aucune ne porte d’opacité', () => {
    monter('espece')
    const inactives = screen.getAllByTestId('chipset-case-inactive')
    expect(inactives.length).toBeGreaterThan(0)
    for (const cas of inactives) {
      expect(cas.style.backgroundColor).toBe('var(--color-stat-inactive)')
      expect(cas.style.opacity).toBe('')
    }
  })
})

/**
 * Revue de la story `backlog-sommaire-11a` : les graphiques d'une section indisponible sur cette fiche
 * (story 7) n'ont ni segment ni carte, donc pas de case. Sans la garde `clesIndisponibles` du
 * chipset, leurs cases tombaient dans « Autres » et ne faisaient rien de visible. Les segments sont
 * ceux de l'hôte : `segmentsDeLaSurface` avec la disponibilité de la fiche.
 */
describe('11a (revue) : une section indisponible sur la fiche n’a aucune case, ni de groupe « Autres »', () => {
  /** Le layout proposé, la section qui contient `cle` restreinte à `disponibilite`. */
  function restreindre(cle: string, disponibilite: 'espece' | 'taxon') {
    const blocs = DISPOSITIF_PROPOSE.blocs.map((b) =>
      b.type === 'section' && b.blocs.some((m) => m.cle === cle) ? { ...b, disponibilite } : b,
    )
    const section = blocs.find((b) => b.type === 'section' && b.blocs.some((m) => m.cle === cle))
    if (!section || section.type !== 'section') throw new Error(`aucune section ne contient ${cle}`)
    return { dispositif: deriverDispositif({ blocs }), membres: section.blocs.map((m) => m.cle) }
  }

  function monterRestreint(contexte: 'espece' | 'taxon', cle: string, disponibilite: 'espece' | 'taxon') {
    const { dispositif, membres } = restreindre(cle, disponibilite)
    const rang = contexte === 'taxon' ? ('classe' as const) : null
    const ctx = contexteFiche(contexte, rang)!
    const rendables = clesRendablesFiche(ctx, {}, false)
    const segments = segmentsDeLaSurface<string>(dispositif.blocs, new Set(aplatirMonde(dispositif)), { ctx, rendables })
    const affichage = affichageFicheDeTest(contexte, dispositif.blocs, 'sommaire', rang)
    render(
      <FicheStoreProvider ordreFiche={[]} context={contexte}>
        {contexte === 'taxon' ? (
          <FicheStatsToggle dispositif={dispositif} affichage={affichage} segments={segments} ordreFiche={[]} context="taxon" rang="classe" />
        ) : (
          <FicheStatsToggle dispositif={dispositif} affichage={affichage} segments={segments} ordreFiche={[]} context="espece" />
        )}
      </FicheStoreProvider>,
    )
    return membres
  }

  const clesDesCases = () =>
    [...screen.queryAllByTestId('chipset-case-active'), ...screen.queryAllByTestId('chipset-case-inactive')].map((n) => n.dataset.cle)

  it('fiche taxon (groupée) : la section réservée à l’espèce n’a ni case ni bac « Autres »', () => {
    const membres = monterRestreint('taxon', 'phenologie', 'espece')
    expect(screen.getByTestId('chipset-sections').dataset.groupe, 'le chipset groupe : « Autres » serait visible').toBe('oui')
    const cases = clesDesCases()
    expect(cases).not.toContain('phenologie')
    for (const k of membres) expect(cases).not.toContain(k)
    expect(screen.queryByText(LIBELLE_HORS_SECTION)).toBeNull()
  })

  it('fiche espèce : la section réservée au taxon n’a aucune case', () => {
    const membres = monterRestreint('espece', 'phenologie', 'taxon')
    const cases = clesDesCases()
    expect(cases.length).toBeGreaterThan(0)
    for (const k of membres) expect(cases).not.toContain(k)
    expect(screen.queryByText(LIBELLE_HORS_SECTION)).toBeNull()
  })
})
