// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le chipset TERRITOIRE, groupé et en feuille — story 28-3.4 (T4, AC6, AC7, AC12, AC13).
 *
 * ⚠️ **Deux AC de ce fichier sont NÉGATIFS, et ce sont les plus importants.** Le groupement et
 * la feuille ne doivent rien changer à ce que la page CONTIENT (AC13) ni à ce que son URL
 * ENCODE (AC12) : un geste de navigation qui cocherait ou décocherait une case casserait
 * l'identité d'un lien partagé, et personne ne s'en apercevrait avant qu'un lien ne rende
 * autre chose que ce qu'il promettait.
 */
import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Gabarit } from '@/hooks/useGabarit'

const toggleStatVisibility = vi.fn()
const clearAllStats = vi.fn()
let storeState: Record<string, unknown>

// Sans sélecteur : l'objet complet (destructuring de StatsToggle) ; avec : sa valeur (le hook de
// l'ordre affiché, story backlog-sommaire-11b, sélectionne `statsOrder` et le monde).
vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn((selecteur?: (s: typeof storeState) => unknown) => (selecteur ? selecteur(storeState) : storeState)),
}))

/** ⚠️ `window.matchMedia` est `undefined` en jsdom : sans ce mock, `useGabarit` rend toujours `null`. */
let gabaritCourant: Gabarit | null = 'large'
vi.mock('../../hooks/useGabarit', () => ({ useGabarit: () => gabaritCourant }))

/**
 * ⛔ **LE DISPOSITIF EST ÉPINGLÉ ACTIF, ET C'EST DÉLIBÉRÉ** (story `backlog-sommaire-11a`).
 *
 * Ce fichier mesure le prédicat de **PROFIL** (`grouperLesCases`, D10 de 28-3.4) : *ce jeu de
 * cases mérite-t-il des groupes ?* Une SECONDE question se pose en amont : *ce tenant a-t-il des
 * sections ?* (`sommaireActif`). Sans section, plus rien ne se grouperait ici, et ce fichier serait
 * vert pour la mauvaise raison. Le gate lui-même est couvert par `sommaireActifRendu.test.tsx`.
 */
import { DISPOSITIF_PROPOSE, segmentsDu } from '@/test/dispositifFixture'

import StatsToggle from '../StatsToggle'

beforeEach(() => {
  vi.clearAllMocks()
  gabaritCourant = 'large'
  storeState = {
    visibleStats: { groupes: true, phenologie: true, kpiCards: true },
    statsOrder: ['kpiCards', 'groupes', 'phenologie'],
    adminEnabledStats: null,
    adminStatsLabels: {},
    toggleStatVisibility,
    clearAllStats,
  }
})

/** Toutes les cases rendues, quel que soit le mode (rangée de tête, groupes, ou liste plate). */
function compterCases(): number {
  return (
    screen.queryAllByTestId('chipset-case-active').length +
    screen.queryAllByTestId('chipset-case-inactive').length
  )
}

describe('AC7 — le prédicat de gabarit est POSITIF, aux quatre états de `useGabarit`', () => {
  it.each([
    ['petit', true],
    ['moyen', true],
    ['large', false],
    [null, false],
  ] as const)('gabarit `%s` ⇒ feuille : %s', (g, attenduFeuille) => {
    gabaritCourant = g
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const declencheur = screen.queryByTestId('stats-sheet-trigger')
    expect(
      declencheur !== null,
      "⛔ `null` est l'état du SSR et du premier rendu client : `useGabarit() !== 'large'` y " +
        'vaut `true` et monterait la feuille sur un écran de bureau, le temps d’un frame.',
    ).toBe(attenduFeuille)
    // Et dans les deux cas, les cases existent : la forme change, jamais le contenu.
    if (!attenduFeuille) expect(compterCases()).toBeGreaterThan(0)
  })
})

describe('AC6 — la feuille porte le contrat de modale du dépôt', () => {
  beforeEach(() => {
    gabaritCourant = 'petit'
  })

  it('le déclencheur ouvre un `dialog` modal, nommé, et l’`aria-controls` le désigne', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const declencheur = screen.getByTestId('stats-sheet-trigger')
    expect(declencheur.getAttribute('aria-haspopup')).toBe('dialog')
    expect(declencheur.getAttribute('aria-expanded')).toBe('false')
    expect(
      declencheur.getAttribute('aria-controls'),
      'l’élément référencé n’existe pas tant que le panneau est fermé.',
    ).toBeNull()
    expect(
      declencheur.getAttribute('aria-label'),
      'le chipset compte des visualisations AFFICHÉES, jamais des filtres actifs.',
    ).toBe('Statistiques : 3 statistiques affichées')

    fireEvent.click(declencheur)

    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toBe('Statistiques')
    expect(declencheur.getAttribute('aria-controls')).toBe(dialog.getAttribute('id'))
  })

  it('Escape ferme la feuille (l’une des trois sorties : la croix, Escape, le pied)', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('AC8 — les groupes de la feuille démarrent REPLIÉS (la feuille EST l’état replié)', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    // ⚠️ Portée limitée au DIALOGUE : le déclencheur lui-même porte `aria-expanded="true"`
    // pendant que la feuille est ouverte — c'est son contrat, pas un groupe déplié.
    expect(within(screen.getByRole('dialog')).queryAllByRole('button', { expanded: true })).toHaveLength(0)
    expect(
      within(screen.getByRole('dialog')).getAllByRole('button', { expanded: false }).length,
      'les groupes existent bien, ils sont seulement repliés.',
    ).toBeGreaterThan(1)
  })

  it('AC14 — le « Tout effacer » du pied porte un nom distinct de celui des filtres', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    const pied = screen.getByTestId('filter-sheet-footer')
    expect(within(pied).getByRole('button', { name: 'Tout effacer les statistiques' })).toBeInTheDocument()
    expect(
      within(pied).queryByRole('button', { name: 'Tout effacer les filtres' }),
      'deux boutons de même nom accessible sur une page sont indésignables à la voix.',
    ).toBeNull()
  })

  it('⛔ le pied n’affiche AUCUN nombre d’observations : ce chipset n’en connaît aucun', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    const pied = screen.getByTestId('filter-sheet-footer')
    expect(within(pied).getByRole('button', { name: 'Fermer' })).toBeInTheDocument()
    expect(pied.textContent).not.toMatch(/observation/)
  })
})

describe('AC13 (négatif) — le nombre de cases rendues ne bouge pas', () => {
  it('identique sous `large` et dans la feuille ouverte', () => {
    const { unmount } = render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const sousLarge = compterCases()
    expect(sousLarge, 'les 35 clés du registre, moins rien').toBeGreaterThan(30)
    unmount()

    gabaritCourant = 'petit'
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    // Les groupes sont repliés : on les déplie tous pour compter ce que la feuille CONTIENT.
    for (const entete of screen.getAllByRole('button', { expanded: false })) fireEvent.click(entete)
    expect(compterCases()).toBe(sousLarge)
  })

  it('AC3 — la case du bandeau KPI est TOUJOURS là, en rangée de tête', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const tete = screen.getByTestId('chipset-tete')
    expect(
      within(tete).getByText('Indicateurs clés'),
      "⛔ un `filter(k => sectionOf(k) !== null)` la ferait disparaître : c'est le seul " +
        'contrôle du visiteur sur le bandeau de chiffres clés, et aucun test ne rougirait.',
    ).toBeInTheDocument()
  })

  it('F10 — `adminEnabledStats` filtre toujours les INACTIFS, et pas les ACTIFS', () => {
    // ⛔ Asymétrie PRÉEXISTANTE, volontairement conservée : la « corriger » changerait ce que
    // rend un lien partagé.
    storeState = { ...storeState, adminEnabledStats: ['groupes', 'phenologie', 'kpiCards'] }
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    expect(screen.queryAllByTestId('chipset-case-inactive')).toHaveLength(0)
    expect(screen.queryAllByTestId('chipset-case-active')).toHaveLength(3)
  })

  it('F10 — `isLocked` ⇒ RIEN, ni déclencheur ni feuille, aux deux gabarits', () => {
    for (const g of ['petit', 'large'] as const) {
      gabaritCourant = g
      const { container, unmount } = render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} isLocked />)
      expect(container.innerHTML).toBe('')
      unmount()
    }
  })

  it('F10 — les surcharges admin de libellé survivent au groupement', () => {
    storeState = { ...storeState, adminStatsLabels: { groupes: 'Mes groupes' } }
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    expect(screen.getByRole('button', { name: 'Retirer Mes groupes' })).toBeInTheDocument()
  })
})

describe('AC12 (négatif) — aucun geste de NAVIGATION ne touche la composition', () => {
  it('ouvrir, déplier, replier et fermer ne cochent ni ne décochent RIEN', () => {
    gabaritCourant = 'petit'
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)

    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    // ⛔ **Portée limitée au DIALOGUE, aux DEUX requêtes** (revue adverse du 2026-09-07). Le
    // déclencheur porte lui aussi `aria-expanded="true"` pendant que la feuille est ouverte, et
    // il PRÉCÈDE le portail dans l'ordre du document : un `getAllByRole(…, { expanded: true })[0]`
    // non scopé désignait donc le DÉCLENCHEUR, et le clic « replier » était un `onOpen` sur une
    // feuille déjà ouverte — c'est-à-dire un no-op. La branche que le titre de ce test annonce
    // n'était jamais exercée, et le test serait resté vert avec un en-tête de groupe cassé.
    const dansLaFeuille = () => within(screen.getByRole('dialog'))
    fireEvent.click(dansLaFeuille().getAllByRole('button', { expanded: false })[0])
    const deplies = dansLaFeuille().getAllByRole('button', { expanded: true })
    expect(deplies, 'le dépli doit avoir produit un en-tête déplié DANS la feuille').toHaveLength(1)
    fireEvent.click(deplies[0])
    expect(
      dansLaFeuille().queryAllByRole('button', { expanded: true }),
      'et le repli doit l’avoir refermé — sans quoi le geste testé n’a pas eu lieu.',
    ).toHaveLength(0)
    fireEvent.click(screen.getByTestId('filter-sheet-close'))

    expect(
      toggleStatVisibility,
      '`?stats=` encode `visibleStats` et `statsOrder` : une composition qui dépendrait d’un ' +
        'geste de navigation casserait l’identité d’une URL partagée (D6 de l’Epic).',
    ).not.toHaveBeenCalled()
    expect(clearAllStats).not.toHaveBeenCalled()
  })

  it('…et le repli du cadre sous `large` non plus', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Plier statistiques' }))
    expect(toggleStatVisibility).not.toHaveBeenCalled()
    expect(compterCases(), 'le cadre replié ne rend plus de case').toBe(0)
  })

  it('cocher une case, EN REVANCHE, appelle bien le store', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const inactive = screen.getAllByTestId('chipset-case-inactive')[0]
    fireEvent.click(inactive)
    expect(toggleStatVisibility).toHaveBeenCalledWith(inactive.dataset.cle)
  })
})

/**
 * ⛔ **Les deux gardes que la revue adverse du 2026-09-12 a trouvées ABSENTES ici, et présentes
 * chez les trois autres panneaux de la même famille.** Les deux pannes ont été reproduites par
 * sonde avant d'être corrigées ; aucune des 17 assertions précédentes ne pouvait les voir.
 */
describe('28-3.4 (revue) — la feuille ne survit pas à son gabarit, et le vide n’a pas de porte', () => {
  it('ouvert en `moyen` puis passage en `large` : le panneau ne se rouvre PAS au retour', () => {
    gabaritCourant = 'moyen'
    const { rerender } = render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    fireEvent.click(screen.getByTestId('stats-sheet-trigger'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    // Rotation vers le paysage (ou écran branché) : la branche feuille disparaît.
    gabaritCourant = 'large'
    rerender(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    expect(screen.queryByRole('dialog')).toBeNull()

    // Retour au portrait : le déclencheur est là, FERMÉ — et non le panneau plein écran.
    gabaritCourant = 'moyen'
    rerender(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const declencheur = screen.getByTestId('stats-sheet-trigger')
    expect(
      screen.queryByRole('dialog'),
      '⛔ sans la remise à zéro, `feuilleOuverte` restait `true` et le panneau se ROUVRAIT ' +
        'spontanément, sans clic, sur un gabarit que le visiteur venait de quitter.',
    ).toBeNull()
    expect(declencheur).toHaveAttribute('aria-expanded', 'false')
  })

  it.each(['petit', 'large'] as const)(
    'zéro case rendable (%s) ⇒ AUCUN encart, jamais un déclencheur qui ouvre du vide',
    (g) => {
      gabaritCourant = g
      // L'admin a désactivé TOUTES les visualisations : `adminEnabledStats: []` vide les
      // inactives, et `statsOrder` vide les actives.
      storeState = { ...storeState, visibleStats: {}, statsOrder: [], adminEnabledStats: [] }
      const { container } = render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
      expect(
        container.innerHTML,
        '⛔ doctrine `isCouchesPanelVisible` : un `aria-expanded` qui déplie du vide est le pire ' +
          'cas d’a11y de la série — et en feuille, c’est un dialogue plein écran qu’il faut ' +
          'refermer pour sortir d’un panneau qui n’avait rien à montrer.',
      ).toBe('')
      expect(screen.queryByTestId('stats-sheet-trigger')).toBeNull()
      expect(compterCases()).toBe(0)
    },
  )
})

/**
 * Story backlog-admin-20 (AC4) : la couleur des cases décochées vient du seul `ChipsetSections` ;
 * chaque appelant la rend telle quelle, sans opacité.
 */
describe('Story 20 — cases décochées au jeton `--color-stat-inactive`', () => {
  it('StatsToggle : chaque case décochée lit le jeton, aucune ne porte d’opacité', () => {
    render(<StatsToggle dispositif={DISPOSITIF_PROPOSE} segments={segmentsDu(DISPOSITIF_PROPOSE)} />)
    const inactives = screen.getAllByTestId('chipset-case-inactive')
    expect(inactives.length).toBeGreaterThan(0)
    for (const cas of inactives) {
      expect(cas.style.backgroundColor).toBe('var(--color-stat-inactive)')
      expect(cas.style.opacity).toBe('')
    }
  })
})
