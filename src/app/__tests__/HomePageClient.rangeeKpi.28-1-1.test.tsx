// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.1 (AC6) — cliquet de classes sur la rangée « Observations · Espèces · Menu »
 * du shell étroit de l'accueil Territoires.
 *
 * ⛔ **jsdom n'applique AUCUN CSS : ce fichier ne prouve RIEN de la mise en page.** Il ne
 * prouve que le CÂBLAGE des classes — c'est-à-dire qu'un futur diff ne peut pas retirer le
 * remède sans qu'un test rouge le dise. La preuve GÉOMÉTRIQUE (zéro débordement, une seule
 * ligne, aucun texte tronqué, héros préservé, gabarit moyen intact) vit dans
 * `e2e/mobile/debordement-accueil-territoire-28-1-1.spec.ts`, qui mesure en Chromium.
 * Précédent de cette partition : le bloc 28-1.5 de
 * `src/components/export/__tests__/ShareExportModal.test.tsx:1043-1046`.
 *
 * ⚠️ **Ce que ce cliquet attrape et que la spec E2E n'attraperait pas** : le jour où la CI
 * mobile est coupée, skippée (secret absent), ou qu'un `--grep-invert` malheureux escamote la
 * spec, ce fichier reste dans `npm run test`. Et surtout : il nomme la RAISON de chaque
 * classe, là où la spec ne peut que constater un pixel.
 *
 * Les cinq faits gravés ici, et le coût de les perdre :
 *   1. `flex-wrap` — le FILET. Il ne joue à AUCUNE des trois largeurs testées, et c'est
 *      exactement sa fonction : il ne reste que **11,21 px** de marge à 360 px après le
 *      correctif. Un libellé traduit, un tenant au nom de KPI plus long, et la rangée
 *      repasse dehors. Le retirer parce qu'« il ne sert jamais » rétablit la card coupée.
 *   2. `max-sm:gap-2` et `max-sm:p-2` — le REMÈDE. 200 px des 396,79 px que réclamait cette
 *      rangée étaient du padding et des gouttières (50,4 %). Les retirer en gardant le
 *      `flex-wrap` laisse la spec E2E verte sur le débordement… et coûte 112,8 px de hauteur
 *      à la carte, sans un mot.
 *   3. `max-sm:` et jamais `p-2 sm:p-6` — `.modern-card` porte DÉJÀ son seuil à 640
 *      (`globals.css:653-657`, `padding: 1.5rem`). Une écriture mobile-first regraverait
 *      cette valeur dans le JSX à côté de celle du CSS : les deux divergeraient au premier
 *      changement de `globals.css`, et l'échec serait différé et muet.
 *   4. ⛔ `min-w-0` INTERDIT (D4) — il met à zéro la taille minimale automatique qui décide
 *      du passage à la ligne : il ANNULE donc le filet et ramène la troncature, mesurée
 *      impossible (à 412 px elle coupe jusqu'au NOMBRE). Témoin NÉGATIF, sur toute la rangée.
 *   5. Le `button` garde `p-3` **et** `min-w-[60px]` (D3) — témoin négatif lui aussi. À `p-2`
 *      le contenu du bouton tomberait à 56,06 px et `min-w-[60px]`, aujourd'hui inerte,
 *      deviendrait contraignant : on transformerait en silence un fait établi du cadrage
 *      (M15) en fait faux, pour 4 px sur une marge de 11,21.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import type { AdminConfig } from '@/lib/adminConfig'
import { WIDE_LAYOUT_QUERY } from '@/lib/responsive/breakpoints'

vi.mock('@/components/Map', () => ({ default: () => <div data-testid="mock-map" /> }))
vi.mock('@/components/Sidebar', () => ({ default: () => <div data-testid="mock-sidebar" /> }))
vi.mock('@/components/StatsPanel', () => ({ default: () => <div data-testid="mock-stats" /> }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))
vi.mock('@/lib/data/home', () => ({
  loadGlobalStats: vi.fn(() => Promise.resolve({ totalObs: 0, totalEsp: 0 })),
}))

const mockState = {
  communeData: null,
  selectedCommune: null,
  setSelectedCommune: vi.fn(),
  showCommunes: false,
  setShowCommunes: vi.fn(),
  show3D: false,
  setShow3D: vi.fn(),
  mapStyle: 'streets',
  setMapStyle: vi.fn(),
  clickToNavigateMode: false,
  setClickToNavigateMode: vi.fn(),
  activeTerritoireType: 'com' as const,
  initPublicConfig: vi.fn(),
  // Story A3 (AC11) — setter de la mention de source des contours.
  setAttributionGeo: vi.fn(),
  adminBasemapsConfig: null,
}

vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

import HomePageClient from '../HomePageClient'

const baseProps = {
  basemapsConfig: { predefined: ['streets'], custom: [], labels: {} } as unknown as AdminConfig['basemaps'],
  featuresConfig: {} as AdminConfig['features'],
  typesTerritoire: [],
  editorialConfig: {} as AdminConfig['editorial'],
  seoConfig: { title: 'obs', subtitle: 'obs' } as AdminConfig['seo'],
}

/**
 * `matchMedia` déterministe : le gabarit ÉTROIT, celui qui porte la rangée (patron 28-1.4).
 *
 * ⚠️ **Toutes les requêtes rendent `false`, et c'est écrit en clair depuis la revue adverse
 * du 2026-09-05.** La rédaction d'origine était `query === WIDE_LAYOUT_QUERY ? false : false`
 * — deux branches identiques, donc une comparaison morte qui donnait l'apparence d'un gabarit
 * discriminé. Le piège n'est pas la ligne inutile : c'est que le prochain qui voudra tester la
 * branche LARGE croira qu'il suffit d'inverser une valeur déjà câblée, alors que rien ne l'est.
 * `WIDE_LAYOUT_QUERY` reste importé et nommé ci-dessous parce que c'est LUI que le composant
 * interroge (`src/lib/responsive/breakpoints.ts`) : le jour où il faudra le gabarit large,
 * c'est cette constante qui devra rendre `true`, et aucune autre.
 */
function stubMatchMediaEtroit() {
  window.matchMedia = vi.fn((query: string) => ({
    // Gabarit étroit : `WIDE_LAYOUT_QUERY` (≥ 1024) ne matche pas, et rien d'autre non plus.
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

const matchMediaOriginal = window.matchMedia

beforeEach(() => {
  try { sessionStorage.clear() } catch { /* ignore */ }
  vi.clearAllMocks()
  stubMatchMediaEtroit()
})

afterEach(() => {
  cleanup()
  window.matchMedia = matchMediaOriginal
})

/**
 * Story backlog-mobile-1-accueils-deux-cadres — la rangée KPI n'est plus une card : elle est la
 * LIGNE 2 de l'en-tête étroit (`AxeBanner variant="mobile"`), entre la bascule de monde et le
 * déclencheur du tiroir. Ce fichier garde ses faits, re-ciblés (mise à jour consciente) :
 *   - la ligne, atteinte depuis le bouton du tiroir (nœud ACCESSIBLE, jamais un testid) ;
 *   - le bloc des deux cellules, atteint depuis l'attribut de contrat `data-kpi-valeur`.
 *
 * ⚠️ `getByRole` (et non `queryAllByRole`) est volontaire : il JETTE si le bouton devient
 * ambigu — c'est-à-dire si la branche desktop gagnait un jour le même contrat.
 */
function ligneKpi(): HTMLElement {
  const bouton = screen.getByRole('button', { name: /Menu de la page/ })
  // bouton → enveloppe `ml-auto` du déclencheur → la ligne 2.
  const ligne = bouton.parentElement?.parentElement ?? null
  expect(
    ligne && ligne.querySelectorAll('[data-kpi-valeur]').length,
    'la ligne 2 de l’en-tête étroit est introuvable depuis le bouton du tiroir, ou elle ne ' +
      'porte plus les DEUX valeurs KPI : les assertions de ce fichier porteraient sur un autre nœud.',
  ).toBe(2)
  return ligne!
}

/** Le bloc des deux cellules : parent commun des deux valeurs (cellule → bloc). */
function blocCellules(): HTMLElement {
  const valeurs = ligneKpi().querySelectorAll('[data-kpi-valeur]')
  const bloc = valeurs[0].parentElement!.parentElement!
  expect(bloc.contains(valeurs[1]), 'les deux valeurs doivent partager le même bloc').toBe(true)
  // Deux cellules et leur séparateur : le compte distingue le bloc de ses ancêtres.
  expect(bloc.children.length).toBe(3)
  return bloc
}

describe('28-1.1 — la rangée KPI ne peut plus déborder (cliquet de classes)', () => {
  /**
   * ⚠️ **Le stub doit porter sur la requête que le composant interroge RÉELLEMENT.** Sans ce
   * contrôle, `stubMatchMediaEtroit` reste vert en rendant `false` à une requête que plus
   * personne ne pose : les quatre cas suivants mesureraient alors un gabarit indéterminé,
   * sans qu'aucun d'eux ne rougisse. Le seuil vit dans `src/lib/responsive/breakpoints.ts`
   * et n'est redéclaré nulle part (`HomePageClient.tsx:100`, `useMediaQuery`).
   */
  it('le stub de gabarit porte bien sur `WIDE_LAYOUT_QUERY` (sinon les cas suivants mesurent du vide)', () => {
    render(<HomePageClient {...baseProps} />)
    expect(
      vi.mocked(window.matchMedia).mock.calls.map(([q]) => q),
      'le composant n’interroge plus `WIDE_LAYOUT_QUERY` : le stub de ce fichier ne ' +
        'discrimine donc plus aucun gabarit, et les quatre cas ci-dessous prouvent le ' +
        'câblage de classes d’un shell qu’ils n’ont pas choisi.',
    ).toContain(WIDE_LAYOUT_QUERY)
  })

  /**
   * ⚰️ **PIERRE TOMBALE — story 28-4.3a.** Trois cas vivaient ici, et ils prouvaient le
   * remède HYBRIDE de 28-1.1 : le filet `flex-wrap`, la gouttière `max-sm:gap-2`, et les
   * cinq `max-sm:p-2` des trois `.modern-card` et de leurs div intérieures. Ils sont retirés
   * parce que **leur cause a disparu, pas parce qu'ils gênaient** — la rangée n'a plus trois
   * cartes mais UNE (`AccueilKpiRow`, partagée avec `/especes`), donc plus de gouttières à
   * réduire, plus de padding de carte à reprendre, et plus rien qui puisse passer à la ligne.
   *
   * ⛔ Ce qui reste dû est conservé, et déplacé là où la structure vit désormais :
   *   - le témoin négatif `min-w-0` (ci-dessous, inchangé) ;
   *   - le témoin `p-3` + `min-w-[60px]` du bouton (ci-dessous, inchangé) ;
   *   - la hauteur explicite de la rangée et l'annulation du padding de `.modern-card`
   *     (`AccueilKpiRow.test.tsx`, supprimé avec le composant par backlog-mobile-1 : ces contrats
   *     vivent désormais dans `src/components/layout/__tests__/AxeBanner.test.tsx`) ;
   *   - l'interdiction des variantes `max-sm:` dans le chrome étroit
   *     (`src/app/__tests__/chromeEtroitAccueils.28-4-3a.test.ts`) — c'est l'INVERSE de ce
   *     que les cas retirés exigeaient, et l'inversion est mesurée : la branche `lg:hidden`
   *     couvre PETIT **ET** MOYEN, or l'AC de ratio de 28-4.3a est exigé à 768 px, où
   *     `max-sm:` ne s'applique plus. Ce qui était le remède en Phase 1 est devenu le piège
   *     en Phase 4, sur les mêmes lignes.
   *
   * ⚠️ Ce cas-ci remplace les trois : il vérifie que la rangée à trois cartes n'est pas
   * REVENUE, et que la page monte bien le composant partagé. Sans lui, un `git revert` de la
   * story serait vert ici.
   */
  it('la rangée KPI est la ligne 2 de l’en-tête : hauteur FIXE, ni `flex-wrap`, ni clip', () => {
    // backlog-mobile-1 — la « card unique partagée » de 28-4.3a est devenue une LIGNE de
    // l'en-tête étroit (deux cadres par accueil, M1). Ses raisons tiennent toujours :
    render(<HomePageClient {...baseProps} />)
    const ligne = ligneKpi()
    expect(
      ligne.className,
      'le `flex-wrap` de 28-1.1 est de retour : il rendrait la hauteur de l’en-tête dépendante du ' +
        'contenu, donc des valeurs KPI.',
    ).not.toMatch(/(^|\s)flex-wrap(\s|$)/)
    // ⛔ `h-11` FIXE, et le motif REFUSE `min-h-11` (revue adverse du 2026-09-07).
    expect(
      ligne.className,
      'la ligne doit porter sa hauteur elle-même, et FIXE (`h-11`, jamais `min-h-11`) : 4 px de ' +
        'variation de chrome annulent un zoom ×8.',
    ).toMatch(/(^|\s)h-11(\s|$)/)
    expect(
      ligne.className,
      'pas d’`overflow-hidden` : il rogne le badge de filtres et l’anneau de focus du bouton, et ' +
        'rend un débordement réel invisible à `collectOverflowers`.',
    ).not.toMatch(/(^|\s)overflow-hidden(\s|$)/)
    // La seule variante `max-sm:` du bloc est l'exception D6-bis des compteurs (sr-only en petit).
    expect(blocCellules().className.match(/max-sm:[\w-]+/g)).toEqual(['max-sm:sr-only'])
  })

  it('⛔ AUCUN nœud du bloc des cellules ne porte `min-w-0` (D4, témoin négatif)', () => {
    render(<HomePageClient {...baseProps} />)
    const bloc = blocCellules()
    // ⚠️ `classList.contains`, jamais une regex sur `.className` (nœuds SVG : `SVGAnimatedString`).
    // ⚠️ Périmètre = le BLOC des cellules, plus la ligne entière : la bascule de monde, voisine,
    // porte délibérément `min-w-0 shrink` (filet anti-rognage d'`AxeSwitch`, autre problème).
    const porteurs = [bloc, ...Array.from(bloc.querySelectorAll('*'))].filter(n =>
      n.classList.contains('min-w-0'),
    )
    expect(
      porteurs.length,
      '`min-w-0` est apparu dans le bloc des cellules KPI. Il met à ZÉRO la taille minimale ' +
        'automatique : un nombre trop large serait rogné en silence (à 412 px la troncature ' +
        'coupait jusqu’au NOMBRE) au lieu de déborder visiblement pour le détecteur.',
    ).toBe(0)
  })

  it('⛔ le bouton du hamburger garde `p-3` ET `min-w-[60px]` (D3, témoin négatif)', () => {
    render(<HomePageClient {...baseProps} />)
    const cls = screen.getByRole('button', { name: /Menu de la page/ }).className

    expect(
      cls,
      'le `p-3` du bouton a été réduit. Mesuré : à `p-2` son contenu tombe à 56,06 px et ' +
        '`min-w-[60px]` — que le cadrage a établi INERTE (M15) — devient contraignant. On ' +
        'gagnerait 4 px sur une marge de 11,21, et on rendrait faux un fait que le prochain ' +
        'lecteur croira encore vrai. La cible tactile passerait aussi sous les 64,06 px ' +
        'actuels, alors que 28-1.6 posera un plancher à 44 px.',
    ).toMatch(/(^|\s)p-3(\s|$)/)
    expect(cls, 'le `min-w-[60px]` du bouton a disparu (D3 : ne pas le retirer « pendant qu’on y est »).').toMatch(
      /min-w-\[60px\]/,
    )
    expect(
      cls,
      'le bouton a reçu un `max-sm:p-2` : c’est exactement ce que D3 interdit (voir ci-dessus).',
    ).not.toMatch(/(^|\s)max-sm:p-/)
  })
})
