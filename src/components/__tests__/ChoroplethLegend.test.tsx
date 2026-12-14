// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `ChoroplethLegend` (story `backlog-choropleth-g1-legende-dit-vrai`).
 *
 * ⚠️ **L'objet de ces tests est la NON-CONFUSION, pas la présence de texte.** Avant la
 * story, trois causes de « rien n'est peint » produisaient le même écran, et la légende
 * avait deux défauts symétriques : quand elle parlait, elle affirmait ce qu'elle ne savait
 * pas (seuils chiffrés justes au-dessus d'une carte fausse) ; quand elle se taisait, elle
 * taisait ce qu'elle savait (le vrai zéro, rendu par un `return null`).
 *
 * Les assertions qui portent le plus sont donc les **négatives** : pas de seuils hors
 * `ready` (AC5), pas de silence sur un vrai zéro (AC4), pas de `aria-live="assertive"` (AC7).
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'
import type { ChoroplethAnalysisId } from '@/lib/choropleth/analyses'

const mockState = {
  choroplethEnabled: true,
  choroplethMetric: 'obs' as ChoroplethAnalysisId,
  choroplethData: [
    { code: '80021', nb_obs: 100, nb_esp: 20 },
    { code: '80001', nb_obs: 50, nb_esp: 10 },
    { code: '80100', nb_obs: 200, nb_esp: 30 },
  ] as null | Array<{ code: string; nb_obs: number; nb_esp: number }>,
  choroplethLoading: false,
  choroplethError: null as string | null,
  choroplethColorConfig: null,
  choroplethFiltre: null as null | { kind: 'espece' | 'supra'; rang: string; id: number | string; label: string },
  choroplethRamp: null as string | null,
  choroplethRampPreview: null as string | null,
  selectedCommune: null as string | null,
  selectedZone: null as null | { type: string; code: string; nom: string },
  retryChoroplethLoad: vi.fn(),
  // Story backlog-choropleth-g2 (AC1) — 1 = opaque, l'état nominal d'avant la story.
  choroplethOpacity: 1,
}

vi.mock('@/store/useAppStore', () => {
  const useAppStore = <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState
  useAppStore.getState = () => mockState
  return { useAppStore }
})

// Le hook de zoom est de la PLOMBERIE MapLibre (testée dans
// `src/hooks/__tests__/useChoroplethZoomMasked.test.ts`) : ici on pilote directement son
// verdict pour couvrir l'état `zoom-masked` sans fabriquer une carte.
const zoomMasked = { value: false }
vi.mock('@/hooks/useChoroplethZoomMasked', () => ({
  useChoroplethZoomMasked: () => zoomMasked.value,
}))

import ChoroplethLegend from '@/components/ChoroplethLegend'
import type * as maplibregl from 'maplibre-gl'
import { CHOROPLETH_MAX_ZOOM } from '@/lib/choroplethConstants'
import { CHOROPLETH_ZOOM_UNMASK } from '@/lib/choroplethLegendState'
import { POSITION_LEGENDE_CHOROPLETHE } from '@/lib/carte/positionBasDeCarte'

beforeEach(() => {
  vi.clearAllMocks()
  zoomMasked.value = false
  mockState.choroplethEnabled = true
  mockState.choroplethMetric = 'obs'
  mockState.choroplethData = [
    { code: '80021', nb_obs: 100, nb_esp: 20 },
    { code: '80001', nb_obs: 50, nb_esp: 10 },
    { code: '80100', nb_obs: 200, nb_esp: 30 },
  ]
  mockState.choroplethLoading = false
  mockState.choroplethError = null
  mockState.choroplethFiltre = null
  mockState.selectedCommune = null
  mockState.selectedZone = null
  mockState.choroplethOpacity = 1
})

afterEach(() => cleanup())

/**
 * AC5 — ce que SEUL l'état `ready` a le droit d'afficher.
 *
 * ⚠️ La première version cherchait les valeurs de la fixture (`\b(100|200|50)\b`) : elle
 * était FAUSSE-NÉGATIVE, parce que la légende rend ses ticks dans des `<span>` adjacents et
 * que `textContent` les concatène en un seul « mot » (`0501002002004…`) où plus aucune
 * frontière `\b` n'existe. Un test d'AC5 qui ne voit jamais les seuils serait vert quoi
 * qu'affiche la légende — exactement le genre de garde décorative que ce projet traque.
 *
 * La version retenue est plus dure ET plus simple : hors `ready`, la légende n'affiche
 * **aucun chiffre**, et **aucune bande de rampe**.
 */
const montreDesChiffres = (container: HTMLElement) => /\d/.test(container.textContent ?? '')
/**
 * ⚠️ Ancré sur `data-choropleth-ramp`, PAS sur `div.flex-1` (correctif de revue). La première
 * version interrogeait une classe Tailwind : passer la barre de rampe en `grid-cols-N` —
 * changement purement cosmétique que rien n'aurait signalé — aurait rendu ce helper
 * définitivement `false`, donc les quatre assertions négatives d'AC5 vertes pour toujours.
 * C'est le faux-négatif permanent que le helper de seuils avait déjà connu (§ci-dessus) : le
 * même piège, par la porte du style. Un attribut de données ne se refactore pas par accident.
 */
const montreLaRampe = (container: HTMLElement) =>
  container.querySelectorAll('[data-choropleth-ramp]').length > 0

/**
 * Ce que la légende dit VRAIMENT — le contenu de la card, hors région live.
 *
 * ⚠️ `container.innerHTML` ne peut plus servir de test de silence : la région `role="status"`
 * est désormais montée en PERMANENCE (elle doit préexister à son contenu, sinon elle
 * n'annonce rien — AC7). « Se taire » veut donc dire « région présente et vide », pas « DOM
 * vide » ; assertion plus fine, même exigence.
 */
const contenuVisible = (container: HTMLElement) =>
  container.querySelector('[role="status"]')?.innerHTML ?? '<absente>'

/**
 * Le CODE d'un fichier, commentaires retirés — même calibrage que le lexique du rituel des
 * invariants (22-7, fait n°1 : « le lexique ne scanne plus les commentaires ni la prose »).
 * Sans ce dépouillement, une garde statique rougit sur le commentaire qui EXPLIQUE l'interdit
 * qu'elle défend ; une garde qui punit sa propre documentation finit désactivée, et c'est
 * l'interdit qu'on perd. Partagé par les gardes AC8 et AC1, qui divergeaient sur ce point.
 */
const codeSansCommentaires = (chemin: string) =>
  require('fs')
    .readFileSync(require('path').join(process.cwd(), chemin), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l: string) => l.replace(/\/\/.*$/, ''))
    .join('\n')

describe('ChoroplethLegend — état ready (comportement historique préservé)', () => {
  it('affiche le titre de l’analyse, la rampe et les seuils', () => {
    const { container } = render(<ChoroplethLegend />)
    expect(screen.getByText(/Observations/)).toBeInTheDocument()
    expect(container.textContent).toMatch(/classes/)
    expect(montreDesChiffres(container)).toBe(true)
    expect(montreLaRampe(container)).toBe(true)
  })

  it('⭐⭐ la colonne lue vient du REGISTRE, jamais d’un ternaire codé en dur', () => {
    // Correctif de revue : aucun test n'exerçait `choroplethMetric` ailleurs que sur `'obs'`,
    // si bien que remplacer `analyse.valeur(d)` par `d.nb_obs` — le ternaire que la story
    // `backlog-choroplethe-analyses-generiques` avait précisément supprimé — laissait la
    // suite ENTIÈREMENT verte. Une troisième analyse aurait alors décidé `empty`/`ready` sur
    // la mauvaise colonne, en silence.
    //
    // La fixture est choisie pour être MORTELLE à cette mutation : des observations en
    // nombre, zéro espèce. Lire `nb_obs` rendrait `ready` (rampe + seuils) ; lire la colonne
    // de l'analyse active rend `empty`.
    mockState.choroplethMetric = 'species'
    mockState.choroplethData = [
      { code: '80021', nb_obs: 100, nb_esp: 0 },
      { code: '80001', nb_obs: 50, nb_esp: 0 },
    ]
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/Aucune donnée|Aucune observation/i)
    expect(montreLaRampe(container)).toBe(false)
    expect(montreDesChiffres(container)).toBe(false)
  })

  it('la colonne du registre est aussi celle qui fait PEINDRE (contre-épreuve)', () => {
    // Symétrique du test ci-dessus : sans elle, un `values` constamment vide passerait
    // le premier tout en cassant l'analyse « Espèces ».
    mockState.choroplethMetric = 'species'
    mockState.choroplethData = [
      { code: '80021', nb_obs: 0, nb_esp: 30 },
      { code: '80001', nb_obs: 0, nb_esp: 10 },
    ]
    const { container } = render(<ChoroplethLegend />)
    expect(screen.getByText(/Espèces/)).toBeInTheDocument()
    expect(montreLaRampe(container)).toBe(true)
  })

  it('le filtre actif apparaît dans le titre (un screenshot doit rester lisible)', () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Aves', label: 'Oiseaux' }
    render(<ChoroplethLegend />)
    expect(screen.getByText(/Observations · Oiseaux/)).toBeInTheDocument()
  })

  it('un lien ancien en latin (classe Amphibia) s’affiche en français dans le titre (backlog-noms-fr-2, AC5)', () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'classe', id: 'Amphibia', label: 'Amphibia' }
    render(<ChoroplethLegend />)
    expect(screen.getByText(/Observations · Amphibiens/)).toBeInTheDocument()
  })
})

describe('ChoroplethLegend — mention du gris et étiquettes compactes', () => {
  it('tait « gris = aucune observation » quand aucune zone n’est grise (par défaut)', () => {
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/classes · quantiles/)
    expect(container.textContent).not.toMatch(/gris/)
  })

  it('dit « gris = aucune observation » quand la carte peint au moins une zone grise', () => {
    const { container } = render(<ChoroplethLegend zonesGrises />)
    expect(container.textContent).toMatch(/gris = aucune observation/)
  })

  it('abrège les milliers : 1,8k et 90k, jamais « 1 804 » ni « 90 000 »', () => {
    mockState.choroplethData = [
      { code: 'a', nb_obs: 100, nb_esp: 1 },
      { code: 'b', nb_obs: 202, nb_esp: 1 },
      { code: 'c', nb_obs: 403, nb_esp: 1 },
      { code: 'd', nb_obs: 773, nb_esp: 1 },
      { code: 'e', nb_obs: 1804, nb_esp: 1 },
      { code: 'f', nb_obs: 1900, nb_esp: 1 },
      { code: 'g', nb_obs: 85000, nb_esp: 1 },
    ]
    const { container } = render(<ChoroplethLegend />)
    const ticks = [...container.querySelectorAll('[data-choropleth-ticks] span')].map((e) => e.textContent)
    expect(ticks.at(-1)).toBe('90k')
    expect(ticks.join('|')).not.toMatch(/\d[\s\u202f\u00a0]\d{3}/)
    for (const t of ticks) expect(t).toMatch(/^\d+(,\d)?[kM]?$/)
  })
})

describe('ChoroplethLegend — les états qui ne peignent rien', () => {
  it('analyse éteinte → rien du tout (mais la région live, elle, préexiste)', () => {
    mockState.choroplethEnabled = false
    const { container } = render(<ChoroplethLegend />)
    expect(contenuVisible(container)).toBe('')
    expect(container.textContent).toBe('')
  })

  it('⭐ AC2 — pendant le chargement : squelette, JAMAIS de seuils chiffrés', () => {
    // « ça arrive » et « il n'y a rien » doivent être impossibles à confondre. Afficher les
    // seuils du fetch précédent pendant le vol du suivant, c'est décrire une carte fausse.
    mockState.choroplethLoading = true
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/Chargement/i)
    expect(montreDesChiffres(container)).toBe(false)
    expect(montreLaRampe(container)).toBe(false)
  })

  it('⭐⭐ AC4 — vrai zéro : une phrase explicite, pas un silence', () => {
    // C'était le `return null` : indistinguable d'une analyse éteinte. Le visiteur ne
    // pouvait pas savoir si son filtre était légitimement vide ou si l'application était cassée.
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Amphibiens', label: 'Amphibiens' }
    mockState.choroplethData = [{ code: '80021', nb_obs: 0, nb_esp: 0 }]
    const { container } = render(<ChoroplethLegend />)
    expect(container.innerHTML).not.toBe('')
    expect(container.textContent).toMatch(/Aucune observation/i)
    expect(container.textContent).toMatch(/Amphibiens/)
    expect(montreDesChiffres(container)).toBe(false)
    expect(montreLaRampe(container)).toBe(false)
  })

  it('AC4 — vrai zéro sans filtre : la phrase ne fabrique pas de libellé', () => {
    mockState.choroplethFiltre = null
    mockState.choroplethData = [{ code: '80021', nb_obs: 0, nb_esp: 0 }]
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/Aucune (observation|donnée)/i)
    expect(container.textContent).not.toMatch(/undefined|null/)
  })

  it('⭐ AC4 — le vide et l’échec ne disent PAS la même chose', () => {
    mockState.choroplethData = [{ code: '80021', nb_obs: 0, nb_esp: 0 }]
    const vide = render(<ChoroplethLegend />).container.textContent
    cleanup()

    mockState.choroplethData = null
    mockState.choroplethError = 'boom'
    const echec = render(<ChoroplethLegend />).container.textContent

    expect(vide).not.toBe(echec)
  })

  it('⭐ AC3 — échec : bandeau sans jargon + vrai bouton Réessayer', () => {
    mockState.choroplethData = null
    mockState.choroplethError = 'TypeError: fetch failed'
    const { container } = render(<ChoroplethLegend />)

    expect(container.textContent).toMatch(/Analyse indisponible/i)
    // Le message technique du store ne doit JAMAIS remonter à l'écran (AC3).
    expect(container.textContent).not.toMatch(/fetch failed|TypeError/)

    const bouton = screen.getByRole('button', { name: /réessayer/i })
    fireEvent.click(bouton)
    expect(mockState.retryChoroplethLoad).toHaveBeenCalledTimes(1)
  })

  it('AC3 — le bouton reste cliquable malgré le `pointer-events-none` du conteneur de carte', () => {
    // La légende flotte au-dessus de la carte avec `pointer-events-none` pour laisser passer
    // le pan/zoom. Un bouton qui hériterait de cette règle serait focusable au clavier et
    // mort à la souris — un bouton qui ment, dans l'écran d'erreur.
    mockState.choroplethData = null
    mockState.choroplethError = 'boom'
    const { container } = render(<ChoroplethLegend />)
    const bouton = screen.getByRole('button', { name: /réessayer/i })

    let noeud: HTMLElement | null = bouton
    let neutraliseParUnAncetre = false
    while (noeud && noeud !== container) {
      if (noeud.className?.includes?.('pointer-events-auto')) break
      if (noeud.className?.includes?.('pointer-events-none')) neutraliseParUnAncetre = true
      noeud = noeud.parentElement
    }
    expect(neutraliseParUnAncetre).toBe(false)
  })

  it('⭐ AC6 — au-delà du seuil de zoom : le masquage est DIT, et sans seuils', () => {
    zoomMasked.value = true
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/zoom/i)
    expect(montreDesChiffres(container)).toBe(false)
    expect(montreLaRampe(container)).toBe(false)
  })

  it('⭐ AC-NEG-2 — le message zoom prime sur l’échec (il est le plus actionnable)', () => {
    zoomMasked.value = true
    mockState.choroplethData = null
    mockState.choroplethError = 'boom'
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/zoom/i)
    expect(container.textContent).not.toMatch(/Analyse indisponible/i)
  })

  it('⭐ AC5 — territoire sélectionné : la carte retire le layer, la légende se tait', () => {
    // La capture du porteur, exactement : légende peuplée au-dessus d'une carte qui
    // n'applique plus la rampe.
    mockState.selectedZone = { type: 'com', code: '80021', nom: 'Abbeville' }
    const { container } = render(<ChoroplethLegend />)
    expect(contenuVisible(container)).toBe('')
  })

  it('AC5 — idem pour une commune sélectionnée', () => {
    mockState.selectedCommune = '80021'
    const { container } = render(<ChoroplethLegend />)
    expect(contenuVisible(container)).toBe('')
  })

  it('⭐⭐ sélection + zoom : la légende se TAIT, elle n’impute pas la disparition au zoom', () => {
    // Correctif de revue, et le croisement le plus banal de l'application — pas un cas
    // limite. Sélectionner un territoire déclenche `zoomToCommune`, qui cadre à
    // `maxZoom: 14`, au-delà de `CHOROPLETH_MAX_ZOOM` (11) : les DEUX drapeaux sont vrais
    // ensemble après un simple clic. Le réducteur évaluait `zoomMasked` en premier et
    // affichait « Choroplèthe masqué à ce niveau de zoom » — une explication FAUSSE, dont
    // la seule action suggérée (dézoomer) ne ramenait rien tant que la sélection dure.
    //
    // ⚠️ L'ancien test AC5 ci-dessus ne pouvait pas l'attraper : il force `zoomMasked` à
    // `false` via le `beforeEach`, c'est-à-dire un état que la production n'atteint pas
    // après un clic sur une zone.
    mockState.selectedZone = { type: 'com', code: '80021', nom: 'Abbeville' }
    zoomMasked.value = true
    const { container } = render(<ChoroplethLegend />)
    expect(contenuVisible(container)).toBe('')
    expect(container.textContent).not.toMatch(/zoom/i)
  })
})

describe('ChoroplethLegend — a11y (AC7/AC8)', () => {
  it('⭐ AC7 — zone live POLIE, jamais assertive', () => {
    // `assertive` couperait la parole au lecteur d'écran pour une couche de carte. C'est le
    // genre de détail qu'on « corrige » en croyant bien faire, d'où le test-témoin.
    const { container } = render(<ChoroplethLegend />)
    const live = container.querySelector('[role="status"]')
    expect(live).not.toBeNull()
    expect(live?.getAttribute('aria-live')).toBe('polite')
    expect(container.querySelector('[aria-live="assertive"]')).toBeNull()
  })

  it('AC7 — la zone live existe dans tous les états, `hidden` COMPRIS', () => {
    // Une zone live montée en même temps que son contenu n'annonce rien : le lecteur
    // d'écran doit voir un conteneur qui PRÉEXISTE et dont le contenu change.
    // ⚠️ `hidden` est dans la boucle depuis la revue : c'est l'état d'où PARTENT les
    // transitions les plus importantes (activation de l'analyse, désélection d'un
    // territoire), et le composant y faisait un `return null` — la région naissait donc
    // avec son premier message, qui n'était jamais annoncé.
    for (const preparer of [
      () => { mockState.choroplethEnabled = false },
      () => { mockState.selectedCommune = '80021' },
      () => { mockState.choroplethLoading = true },
      () => { mockState.choroplethData = [{ code: 'a', nb_obs: 0, nb_esp: 0 }] },
      () => { mockState.choroplethData = null; mockState.choroplethError = 'boom' },
      () => { zoomMasked.value = true },
    ]) {
      cleanup()
      mockState.choroplethEnabled = true
      mockState.selectedCommune = null
      mockState.choroplethLoading = false
      mockState.choroplethError = null
      mockState.choroplethData = [{ code: 'a', nb_obs: 5, nb_esp: 2 }]
      zoomMasked.value = false
      preparer()
      const { container } = render(<ChoroplethLegend />)
      expect(container.querySelector('[role="status"][aria-live="polite"]')).not.toBeNull()
    }
  })

  it('⭐⭐ AC7 — le nœud live SURVIT à la transition (c’est ce qui le fait parler)', () => {
    // Le test ci-dessus vérifie la PRÉSENCE dans des rendus indépendants ; il resterait
    // vert si la région était démontée puis remontée entre deux états — précisément le cas
    // qui n'annonce rien. Ici on tient l'IDENTITÉ du nœud DOM à travers un `rerender`, sur
    // la transition la plus critique : `hidden` → un message.
    mockState.choroplethEnabled = false
    const { container, rerender } = render(<ChoroplethLegend />)
    const avant = container.querySelector('[role="status"]')
    expect(avant).not.toBeNull()
    expect(avant?.textContent).toBe('')

    mockState.choroplethEnabled = true
    mockState.choroplethData = null
    mockState.choroplethError = 'boom'
    rerender(<ChoroplethLegend />)

    const apres = container.querySelector('[role="status"]')
    expect(apres).toBe(avant) // MÊME nœud : le lecteur d'écran annonce un changement de contenu
    expect(apres?.textContent).toMatch(/Analyse indisponible/i)
  })

  it('⭐ AC3/a11y — le focus survit au clic sur « Réessayer »', () => {
    // Le bouton se détruit lui-même : le jeton relance le fetch, l'état repasse en
    // `loading`, la branche `error` est démontée dans le même commit. Sans reprise, le
    // focus retombe sur `<body>` et un utilisateur clavier repart du début du document à
    // chaque tentative — sans jamais entendre le résultat de sa propre action.
    mockState.choroplethData = null
    mockState.choroplethError = 'boom'
    const { container } = render(<ChoroplethLegend />)
    const bouton = screen.getByRole('button', { name: /réessayer/i })
    bouton.focus()

    fireEvent.click(bouton)

    expect(mockState.retryChoroplethLoad).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(container.querySelector('[role="status"]'))
    expect(document.activeElement).not.toBe(document.body)
  })

  it('⭐ AC8 — aucune animation JS sur la substitution légende→bandeau', () => {
    // Les transitions CSS sont déjà neutralisées par la règle universelle de `globals.css` ;
    // le JS, lui, ne l'est pas. La substitution doit être NETTE — pas de slide, donc pas de
    // moteur d'animation ici.
    // ⚠️ Sur le code DÉPOUILLÉ, comme la garde AC1 (correctif de revue) : cette garde-ci
    // lisait la source brute, si bien qu'écrire `// surtout pas de requestAnimationFrame
    // ici, cf. AC8` dans le composant l'aurait fait rougir sur le commentaire qui APPLIQUE
    // la règle. Deux disciplines opposées pour deux gardes du même fichier, et c'est
    // toujours la garde qui punit sa documentation qui finit désactivée.
    expect(codeSansCommentaires('src/components/ChoroplethLegend.tsx')).not.toMatch(
      /framer-motion|react-spring|requestAnimationFrame|animate__|transition:\s*['"`]?(?!none)[a-z]/,
    )
  })

  it('conforme axe-core dans les quatre états qui rendent quelque chose', async () => {
    const etats: Array<() => void> = [
      () => {},
      () => { mockState.choroplethLoading = true },
      () => { mockState.choroplethData = [{ code: 'a', nb_obs: 0, nb_esp: 0 }] },
      () => { mockState.choroplethData = null; mockState.choroplethError = 'boom' },
    ]
    for (const preparer of etats) {
      cleanup()
      mockState.choroplethLoading = false
      mockState.choroplethError = null
      mockState.choroplethData = [{ code: 'a', nb_obs: 5, nb_esp: 2 }]
      preparer()
      const { container } = render(<ChoroplethLegend />)
      await expectNoA11yViolations(container)
    }
  })
})

describe('ChoroplethLegend — câblage (AC1)', () => {
  const code = codeSansCommentaires('src/components/ChoroplethLegend.tsx')

  it('⭐⭐ délègue au réducteur — aucune condition d’état ré-inlinée', () => {
    // AC1 : « la légende ne fait que RENDRE le résultat du réducteur ». Un état ré-inliné
    // ici serait invisible aux tests de rendu ci-dessus (ils passeraient toujours) tout en
    // rétablissant deux sources de vérité — le mode d'échec que la story existe pour
    // supprimer.
    //
    // ⚠️ **Cette garde interrogeait la forme `if (choroplethLoading` — que ce composant
    // n'emploie NULLE PART** (correctif de revue). Il rend ses branches en
    // `{state === 'x' && …}` : la manière naturelle d'y ré-inliner une décision est donc
    // `{choroplethLoading && …}` ou un ternaire, c'est-à-dire exactement ce qui n'était pas
    // surveillé. La mutation a été exécutée : les 20 tests du fichier restaient verts.
    //
    // Le verrou porte désormais sur la RÈGLE, pas sur une syntaxe : ces trois identifiants
    // sont lus UNE fois chacun, pour être passés au réducteur. Le reste du composant ne les
    // connaît pas. On compte donc leurs occurrences dans le code dépouillé — deux par
    // identifiant (la déstructuration du store, puis l'argument du réducteur), jamais plus,
    // quelle que soit la forme employée.
    expect(code).toMatch(/resolveChoroplethLegendState\s*\(/)
    for (const drapeau of ['choroplethLoading', 'choroplethError', 'choroplethEnabled']) {
      const occurrences = code.match(new RegExp(`\\b${drapeau}\\b`, 'g')) ?? []
      expect(
        occurrences.length,
        `${drapeau} est lu ${occurrences.length}× : au-delà de la déstructuration et de ` +
          `l'argument du réducteur, c'est une décision d'état revenue dans le rendu (AC1).`,
      ).toBeLessThanOrEqual(2)
    }
    // Et il est bien PASSÉ au réducteur, pas seulement absent du rendu : une garde qui ne
    // vérifierait que l'absence serait satisfaite par un composant qui ignore l'état.
    expect(code).toMatch(/loading:\s*choroplethLoading/)
    expect(code).toMatch(/error:\s*choroplethError/)
    expect(code).toMatch(/enabled:\s*choroplethEnabled/)
    // Le rendu ne branche QUE sur `state` : toute branche JSX est gardée par lui.
    // (`choroplethData` reste lu une fois pour EXTRAIRE les valeurs — c'est une projection,
    // pas une décision ; c'est le réducteur qui tranche sur `values`.)
    const branchesJsx = code.match(/\{\s*[A-Za-z_$][\w$]*\s*(?:===|&&)/g) ?? []
    for (const branche of branchesJsx) {
      expect(branche, `branche JSX gardée par autre chose que \`state\` (AC1)`).toMatch(/\{\s*state\s/)
    }
    // Contre-épreuve du dépouillement : il retire les commentaires, il ne vide pas le
    // fichier (une garde qui ne lit plus rien serait verte pour toujours).
    expect(code).toMatch(/export default function ChoroplethLegend/)
  })

  it('⭐⭐ AC6 — `Map` passe BIEN la ref ET le drapeau de disponibilité à la légende', () => {
    // Le maillon le plus cassable de la story, et le plus SILENCIEUX : sans `mapRef`, ou
    // sans `mapReady`, le hook de zoom ne s'abonne jamais, la légende reste éternellement
    // en `ready`, l'écran est normal — et TOUS les tests de rendu ci-dessus restent verts
    // (ils mockent le hook). Même famille que le verrou de câblage `maxZoomCablage2615`.
    const mapSource = require('fs').readFileSync(
      require('path').join(process.cwd(), 'src/components/Map.tsx'),
      'utf8',
    )
    const balise = mapSource.match(/<ChoroplethLegend[^/]*\/>/)?.[0] ?? ''
    expect(balise).toMatch(/mapRef=\{/)
    expect(balise).toMatch(/mapReady=\{/)
  })

  it('⭐ AC5 — la suppression de peinture est lue sur les MÊMES drapeaux que la carte', () => {
    // La garde de peinture de `Map.tsx` retire le layer sur `selectedCommune || selectedZone`.
    // Si la légende n'en lisait qu'un, elle décrirait une rampe morte dans l'autre cas — et
    // rien ne le signalerait. Ce test n'unifie pas les deux gardes (ce serait toucher au
    // cycle de vie de la couche, hors périmètre / AC-NEG-3), il verrouille leur ACCORD.
    // ⚠️ **Trois tests de PRÉSENCE LEXICALE ne verrouillaient aucun accord** (correctif de
    // revue, mutation exécutée) : ajouter un terme à la garde de la carte — par exemple
    // `|| !showCommunes` — laissait les trois sous-chaînes intactes, donc le test vert,
    // pendant que la légende décrivait une rampe morte dès que les communes sont masquées.
    // C'est la divergence même que ce verrou existe pour attraper.
    //
    // On extrait donc les TERMES RÉELS de la garde de peinture et on vérifie que chacun est
    // soit couvert par le réducteur (`enabled`, `values === null`, `loading` — les états de
    // données), soit lu par la légende comme `paintSuppressed`. Un terme nouveau et non
    // classé fait rougir : c'est le seul comportement qui rende le désaccord bruyant.
    const mapSource = require('fs').readFileSync(
      require('path').join(process.cwd(), 'src/components/Map.tsx'),
      'utf8',
    )
    const garde = mapSource.match(/if\s*\(\s*!choroplethEnabled\s*\|\|[^)]*\)\s*\{\s*\n\s*removeLayer\(\)/)?.[0]
    expect(garde, 'garde de peinture introuvable dans Map.tsx — le verrou serait aveugle').toBeTruthy()

    const termes = (garde ?? '')
      .replace(/^if\s*\(\s*/, '')
      .replace(/\)\s*\{[\s\S]*$/, '')
      .split('||')
      .map((t: string) => t.trim())

    // Ce que le RÉDUCTEUR couvre déjà (états de données), et ce que la LÉGENDE doit lire.
    const couvertsParLeReducteur = ['!choroplethEnabled', '!choroplethData', 'choroplethLoading']
    const lusParLaLegende = termes.filter((t: string) => !couvertsParLeReducteur.includes(t))

    expect(lusParLaLegende.length, 'la garde de peinture n’a plus aucun terme externe ?').toBeGreaterThan(0)
    for (const terme of lusParLaLegende) {
      expect(
        code,
        `\`${terme}\` retire le layer dans Map.tsx mais n'est pas lu par la légende : ` +
          `elle décrira une rampe que plus rien n'applique (AC5).`,
      ).toMatch(new RegExp(`\\b${terme.replace(/[^\w]/g, '')}\\b`))
    }
    // …et composés de la MÊME façon : un `&&` à la place du `||` donnerait une condition
    // jamais vraie — légende bavarde en permanence — sans qu'aucune sous-chaîne ne change.
    //
    // ⚠️ **Le suffixe `(\|\|…)?` est une tolérance ORIENTÉE, pas un relâchement** (story
    // `backlog-choropleth-h`, AC1) : la légende a le droit de se taire pour une raison de
    // PLUS que la carte — c'est le cas de `paintBlocked`, que la carte lui transmet parce
    // qu'aucun champ du store ne permet de la déduire. Elle n'a jamais le droit d'en lire
    // une de MOINS : chaque terme de la garde reste exigé, dans l'ordre, en tête de la
    // disjonction. Autoriser aussi un préfixe rendrait ce verrou satisfiable par n'importe
    // quelle condition, et c'est précisément ce qu'il existe pour interdire.
    expect(code).toMatch(
      new RegExp(
        `paintSuppressed:\\s*Boolean\\(\\s*${lusParLaLegende.join('\\s*\\|\\|\\s*')}`
        + `(\\s*\\|\\|\\s*[\\w$]+)*\\s*\\)`,
      ),
    )
    // Le terme AJOUTÉ par `-h` est bien celui que `Map.tsx` ÉMET — sinon la légende lirait
    // une prop que personne ne lui passe, et se tairait pour toujours… ou jamais.
    //
    // ⚠️ **On verrouille l'ÉTAT transmis, pas la présence d'une accolade** (revue adverse du
    // 2026-08-02) : un `paintBlocked=\{` nu était satisfait par `paintBlocked={false}` en
    // dur, c'est-à-dire précisément l'état « la légende lit une prop que personne ne
    // renseigne » que cette assertion existe pour interdire. Le nom de l'état est ce qui
    // relie les deux organes ; c'est donc lui qu'il faut exiger.
    // `\s[^>]*` et non `[\s\S]*?` : le nom apparaît aussi dans la prose des commentaires
    // (`<ChoroplethLegend>`), qu'un motif paresseux avale jusqu'au premier `/>` venu.
    const balise = mapSource.match(/<ChoroplethLegend\s[^>]*\/>/)?.[0] ?? ''
    expect(balise, 'balise <ChoroplethLegend> introuvable dans Map.tsx — verrou aveugle').toBeTruthy()
    expect(balise, 'Map ne transmet pas le VERDICT de sa garde de peinture (AC1)').toMatch(
      /paintBlocked=\{choroplethPaintBlocked\}/,
    )
    // …et ce verdict est bien celui que la garde ÉCRIT, pas un état mort déclaré et jamais
    // mis à jour : le drapeau doit être posé sur le chemin de refus de peinture.
    expect(
      mapSource,
      'setChoroplethPaintBlocked n’est jamais appelé — la prop serait figée à son état initial',
    ).toMatch(/setChoroplethPaintBlocked\(/)
  })
})

// ─── Story backlog-choropleth-g2 — l'opacité 0 et le retour au niveau de comparaison ───

describe('ChoroplethLegend — opacité 0 et bandeau zoom actionnable (g2)', () => {
  it('⭐ AC1 — à 0 %, la légende DIT le masquage, avec le pourcentage', () => {
    // C'est ce message qui rend le plancher 0 % tenable : sans lui, une carte invisible
    // redevient indistinguable d'une analyse désactivée — l'argument exact qui avait motivé
    // le plancher 50 % de `backlog-choropleth-c`.
    mockState.choroplethOpacity = 0
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/masquée/i)
    expect(container.textContent).toMatch(/0\s*%/)
  })

  it('⭐⭐ AC1 — masqué ≠ désactivé : l’encart EXISTE à 0 %, il n’existe pas si l’analyse est éteinte', () => {
    // L'assertion centrale du renversement de D1, et la seule qui casse si un futur développeur
    // « simplifie » `opacity-masked` en `hidden`.
    mockState.choroplethOpacity = 0
    const { container: masque } = render(<ChoroplethLegend />)
    expect(contenuVisible(masque)).not.toBe('')

    cleanup()
    mockState.choroplethEnabled = false
    const { container: eteint } = render(<ChoroplethLegend />)
    expect(contenuVisible(eteint)).toBe('')
  })

  it('AC5 — l’état masqué n’affiche NI seuils NI rampe', () => {
    // ⚠️ `montreDesChiffres` ne s'applique PAS ici, contrairement aux autres états muets :
    // AC1 exige que le pourcentage figure DANS le message (« opacité 0 % »), donc un chiffre
    // est attendu. Ce qu'AC5 interdit, ce sont les SEUILS — la rampe et le pied
    // « N classes · quantiles ». C'est sur eux que porte l'assertion.
    mockState.choroplethOpacity = 0
    const { container } = render(<ChoroplethLegend />)
    expect(montreLaRampe(container)).toBe(false)
    expect(container.textContent).not.toMatch(/classes|quantiles/i)
  })

  it('⭐⭐ AC-NEG-2 — opacité 0 ET zoom masqué : c’est le ZOOM qui parle', () => {
    // Remonter le curseur d'opacité au-delà du seuil de zoom ne peint toujours rien :
    // afficher le message d'opacité enverrait le visiteur régler la mauvaise chose.
    mockState.choroplethOpacity = 0
    zoomMasked.value = true
    const { container } = render(<ChoroplethLegend />)
    expect(container.textContent).toMatch(/zoom/i)
    expect(container.textContent).not.toMatch(/opacité/i)
  })

  it('AC-NEG-1 — les quatre causes produisent quatre messages DIFFÉRENTS', () => {
    const messages = new Set<string>()
    const cas: Array<() => void> = [
      () => { mockState.choroplethOpacity = 0 },
      () => { zoomMasked.value = true },
      () => { mockState.choroplethData = [{ code: '80021', nb_obs: 0, nb_esp: 0 }] },
      () => { mockState.choroplethData = null; mockState.choroplethError = 'boom' },
    ]
    for (const poser of cas) {
      cleanup()
      mockState.choroplethOpacity = 1
      zoomMasked.value = false
      mockState.choroplethData = [{ code: '80021', nb_obs: 100, nb_esp: 20 }]
      mockState.choroplethError = null
      poser()
      const { container } = render(<ChoroplethLegend />)
      messages.add(contenuVisible(container))
    }
    expect(messages.size).toBe(4)
  })

  it('⭐ AC6 — le bandeau zoom porte un VRAI bouton de retour, focusable', () => {
    zoomMasked.value = true
    render(<ChoroplethLegend />)
    const bouton = screen.getByRole('button', { name: /revenir au niveau de comparaison/i })
    expect(bouton.tagName).toBe('BUTTON')
    expect(bouton).not.toBeDisabled()
  })

  it('⭐⭐ AC6 — le clic ramène la carte SOUS le seuil de masquage', () => {
    // Le cœur du test : la cible doit être strictement dans la zone où le choroplèthe est
    // rendu. Atterrir PILE sur le point de retour de l'hystérésis exposerait au flottant
    // d'une animation, et le bandeau resterait affiché après que son bouton a fonctionné.
    zoomMasked.value = true
    const easeTo = vi.fn()
    // ⚠️ `getPitch`/`on`/`off` complètent la carte factice depuis `backlog-carte-terrain-3d` :
    // la légende s'abonne aussi au pitch (mention « vue inclinée »). Ce sont des méthodes que
    // toute vraie `maplibregl.Map` possède — la fixture était partielle, pas le code fautif.
    const mapRef = {
      current: { easeTo, getPitch: () => 0, on: vi.fn(), off: vi.fn() } as unknown as maplibregl.Map,
    }
    render(<ChoroplethLegend mapRef={mapRef} mapReady />)

    fireEvent.click(screen.getByRole('button', { name: /revenir au niveau de comparaison/i }))

    expect(easeTo).toHaveBeenCalledTimes(1)
    const cible = easeTo.mock.calls[0][0].zoom
    expect(cible).toBeLessThan(CHOROPLETH_ZOOM_UNMASK)
    expect(cible).toBeLessThan(CHOROPLETH_MAX_ZOOM)
  })

  it('AC6 — sans carte, le bouton existe toujours et le clic ne jette pas', () => {
    // La légende est rendue sans props par `a11y-sweep.test.tsx` : masquer l'affordance
    // selon la présence de la ref ferait dépendre une action d'un détail de montage.
    zoomMasked.value = true
    render(<ChoroplethLegend />)
    const bouton = screen.getByRole('button', { name: /revenir au niveau de comparaison/i })
    expect(() => fireEvent.click(bouton)).not.toThrow()
  })

  it('a11y — l’état masqué par l’opacité ne produit aucune violation', async () => {
    mockState.choroplethOpacity = 0
    const { container } = render(<ChoroplethLegend />)
    // ⚠️ On ASSERT d'abord que c'est bien cet état qui est rendu (correctif de revue `-g2`).
    // Sans cette ligne, le test auditait n'importe quel état — y compris `zoom-masked` si un
    // reset de `zoomMasked.value` disparaissait — et restait vert en croyant auditer celui-ci.
    expect(container.textContent).toMatch(/opacité 0/i)
    await expectNoA11yViolations(container)
  })
})

// ─── Vue inclinée — garde-fou UX n°3 (story `backlog-carte-terrain-3d`) ──────

describe('mention « vue inclinée » — accrochée au PITCH, pas au relief', () => {
  /** Carte factice pilotable en pitch : `on('pitch')` capture le listener pour le rejouer. */
  const carteAuPitch = (pitchInitial: number) => {
    let pitch = pitchInitial
    const listeners: Record<string, (() => void)[]> = {}
    return {
      map: {
        getPitch: () => pitch,
        easeTo: vi.fn(),
        on: (evt: string, cb: () => void) => {
          (listeners[evt] ??= []).push(cb)
        },
        off: vi.fn(),
      } as unknown as maplibregl.Map,
      incliner: (v: number) => {
        pitch = v
        listeners.pitch?.forEach((cb) => cb())
      },
      /** Fin du geste : la mention ne disparaît qu'ici (backlog-carte-orientation-nord-inclinaison, D7). */
      relacher: () => {
        listeners.moveend?.forEach((cb) => cb())
      },
    }
  }

  const mention = () => screen.queryByText(/surfaces apparentes ne sont pas proportionnelles/i)

  it('carte à plat ⇒ AUCUNE mention (elle ne dirait rien de vrai)', () => {
    const { map } = carteAuPitch(0)
    render(<ChoroplethLegend mapRef={{ current: map }} mapReady />)
    expect(mention()).toBeNull()
  })

  it('⭐ carte ouverte DÉJÀ inclinée ⇒ mention présente dès le premier rendu', () => {
    // ⚠️ Le cas du tenant qui allume le relief par défaut : le visiteur n'a rien fait, la
    // déformation est pourtant à l'écran. C'est ce qui justifie de SEMER l'état à
    // l'abonnement, à rebours du bandeau de masquage par le zoom (qui, lui, ne doit jamais
    // accueillir le visiteur).
    const { map } = carteAuPitch(55)
    render(<ChoroplethLegend mapRef={{ current: map }} mapReady />)
    expect(mention()).toBeTruthy()
  })

  it('⭐⭐ incliner À LA MAIN, SANS relief, suffit à faire apparaître la mention', () => {
    // ⚠️ Le test qui distingue « accroché au pitch » de « accroché au toggle Relief 3D ».
    // Le store n'est jamais touché ici : `terrain3d` reste faux. Une implémentation branchée
    // sur le toggle resterait muette pendant que la carte, elle, déforme bel et bien les
    // surfaces — et se tairait exactement dans le cas où personne n'a demandé le relief.
    const { map, incliner } = carteAuPitch(0)
    render(<ChoroplethLegend mapRef={{ current: map }} mapReady />)
    expect(mention()).toBeNull()
    act(() => incliner(40))
    expect(mention()).toBeTruthy()
  })

  it('redresser la vue retire la mention, au relâchement seulement', () => {
    // Story backlog-carte-orientation-nord-inclinaison (D7) : la mention suit le rythme du
    // bouton « Remettre à plat », pour que l'un ne soit jamais là sans l'autre. Pendant le
    // geste, rien ne disparaît (pas de clignotement autour du seuil) ; au `moveend`, oui.
    const { map, incliner, relacher } = carteAuPitch(50)
    render(<ChoroplethLegend mapRef={{ current: map }} mapReady />)
    expect(mention()).toBeTruthy()
    act(() => incliner(0))
    expect(mention()).toBeTruthy()
    act(() => relacher())
    expect(mention()).toBeNull()
  })

  it('sous 1°, la carte n’est pas inclinée : aucune mention', () => {
    // Un redressement à la main laisse souvent 0,3° ou 0,5° : invisible, donc rien à dire.
    const { map, incliner, relacher } = carteAuPitch(0.5)
    render(<ChoroplethLegend mapRef={{ current: map }} mapReady />)
    expect(mention()).toBeNull()
    act(() => incliner(0.8))
    act(() => relacher())
    expect(mention()).toBeNull()
  })

  it('sans carte du tout, la légende ne jette pas et reste muette', () => {
    // `a11y-sweep.test.tsx` rend la légende sans props : le hook doit être totalement inerte.
    render(<ChoroplethLegend />)
    expect(mention()).toBeNull()
  })
})

/**
 * Story backlog-mobile-8 (D1, AC1) : la légende ne partage jamais la rangée de l'attribution.
 *
 * En petit gabarit, elle était à 12 px du bas, sur la rangée de l'attribution MapLibre
 * dépliée au chargement : elles se superposaient à 360, 390 et 412 px (mesuré au navigateur).
 * La hauteur en petit doit donc ÉGALER celle de `sm:` ; seule la réserve de zone sûre s'y
 * ajoute (garde `zonesSures.28-1-6`). La disjonction réelle est mesurée par l'E2E
 * `carte-attribution-legende-backlog-mobile-8.spec.ts`.
 */
describe('ChoroplethLegend : position au ras du bas, relevée par les crédits dépliés', () => {
  it('la position vient de la source partagée, sans littéral recopié', () => {
    const { container } = render(<ChoroplethLegend />)
    const classes = (container.querySelector('[role="status"]')?.className ?? '')
    for (const c of POSITION_LEGENDE_CHOROPLETHE.split(/\s+/)) expect(classes).toContain(c)
  })

  it('au repos : 12 px du bas plus la zone sûre ; dépliée : la hauteur mesurée de la mention', () => {
    expect(POSITION_LEGENDE_CHOROPLETHE).toContain('bottom-[calc(0.75rem_+_env(safe-area-inset-bottom))]')
    expect(POSITION_LEGENDE_CHOROPLETHE).toContain('group-data-[attribution=depliee]/carte:bottom-[var(--hauteur-attribution,3.5rem)]')
  })
})
