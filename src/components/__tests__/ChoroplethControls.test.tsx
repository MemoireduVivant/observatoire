// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — ChoroplethControls après le passage au REGISTRE d'analyses (story
 * backlog-choroplethe-analyses-generiques).
 *
 * ⚠️ Réécrit massivement, et c'était prévu : la structure DOM change (itération sur le
 * registre, ligne d'actions contextuelle, croix de vidage, swatch qui quitte le bouton).
 * Les assertions de FOND héritées de `backlog-couches-panneau-cosmetique` — la rampe est
 * une légende, elle compte les classes de la carte et non les stops — sont CONSERVÉES :
 * ce sont elles qui rougissent si le swatch redevient un rendu de la rampe configurée.
 *
 * ⚠️ `ChoroplethTaxoSearch` est MOCKÉ ici (unité), pas dans `ChoroplethSection.test.tsx`
 * (intégration). C'est là-bas, sur les enfants réels, que se vérifie l'anti-duplication
 * du champ de filtre — un mock l'y rendrait aveugle.
 */
import React from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ChoroplethControls, { type ChoroplethConfig } from '../ChoroplethControls'
import { CHOROPLETH_ROW_GUTTER_CLASS } from '@/lib/choroplethLayout'
import { CHOROPLETH_ANALYSES, analysesTriees, type ChoroplethAnalyse } from '@/lib/choropleth/analyses'

/**
 * ⚠️ Mock PAR PROXY et non par énumération des quatre icônes utilisées aujourd'hui : la
 * story promet qu'ajouter une analyse ne demande « rien dans le panneau ». Une table
 * `{Eye, Leaf, X, ChevronDown}` rendait cette promesse fausse ICI — une analyse dont
 * l'icône est un autre glyphe lucide recevait `undefined` comme composant et faisait
 * planter le fichier de test entier. Les testids historiques sont conservés à l'identique
 * pour les quatre glyphes déjà assertés ; tout autre nom obtient `icon-<Nom>`.
 */
vi.mock('lucide-react', () => {
  const nomme = (testid: string) => {
    const Icone = ({ size }: { size?: number }) => <span data-testid={testid} data-size={size} />
    Icone.displayName = `MockIcon(${testid})`
    return Icone
  }
  const CONNUS: Record<string, unknown> = {
    Eye: nomme('eye-icon'),
    Leaf: nomme('leaf-icon'),
    X: nomme('x-icon'),
    ChevronDown: nomme('chevron-icon'),
  }
  // ⚠️ Le Proxy ne synthétise QUE des noms de composant (première lettre majuscule).
  // Sans ce garde, il répondait aussi à `then` : le namespace de module devenait
  // THENABLE, et l'`import()` dynamique de vitest ne se résolvait JAMAIS — la suite
  // partait en timeout silencieux, sans une seule assertion rouge.
  const estNomDeComposant = (nom: string) => /^[A-Z]/.test(nom)
  return new Proxy(CONNUS, {
    get: (cible, nom: string | symbol) =>
      typeof nom === 'string' && !(nom in cible) && estNomDeComposant(nom)
        ? nomme(`icon-${nom}`)
        : Reflect.get(cible, nom),
    // ⚠️ Le trap `has` MANQUAIT, et la promesse du commentaire ci-dessus (« tout autre nom
    // obtient `icon-<Nom>` ») était donc fausse : vitest valide les exports d'un module mocké
    // par un test d'appartenance, pas par un `get`. Toute icône nouvelle faisait échouer le
    // FICHIER ENTIER sur « No "X" export is defined on the mock » — un mock qui prétend être
    // ouvert et qui est fermé. Découvert en ajoutant `EyeOff` (story backlog-choropleth-g2).
    // Même garde `estNomDeComposant` que `get`, et pour la même raison : répondre `true` à
    // `then` rendrait le namespace THENABLE et l'import dynamique ne se résoudrait jamais.
    has: (cible, nom: string | symbol) =>
      (typeof nom === 'string' && estNomDeComposant(nom)) || Reflect.has(cible, nom),
  })
})

vi.mock('../ChoroplethTaxoSearch', () => ({
  default: () => <div data-testid="taxo-search-mock" />,
}))

let storeState: Record<string, unknown>
const setChoroplethEnabled = vi.fn()
const setChoroplethMetric = vi.fn()
const setChoroplethOpacity = vi.fn()
const setChoroplethOpacityByUser = vi.fn()
const setChoroplethRamp = vi.fn()
const setChoroplethRampPreview = vi.fn()

vi.mock('../../store/useAppStore', () => ({
  useAppStore: vi.fn(() => storeState),
}))

/** `#edf8e9` → `rgb(237, 248, 233)` — jsdom normalise tout hex passé par `style`. */
function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

const OBS_RAMP = ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c']
const SPECIES_RAMP = ['#eff3ff', '#bdd7e7', '#6baed6', '#2171b5', '#084594']

const baseConfigs: ChoroplethConfig[] = [
  { metric: 'obs', color_start: OBS_RAMP[0], color_end: OBS_RAMP[4], ramp: OBS_RAMP },
  { metric: 'species', color_start: SPECIES_RAMP[0], color_end: SPECIES_RAMP[4], ramp: SPECIES_RAMP },
]

const swatches = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-testid="ramp-swatch"]'))
const stopsOf = (el: HTMLElement) =>
  Array.from(el.querySelectorAll<HTMLElement>('[data-swatch-stop]')).map((b) => b.style.background)
const lignesActions = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('[data-testid="analyse-actions-row"]'))

/** Le bouton d'analyse, désigné par son libellé EXACT — la croix porte un autre nom. */
const boutonAnalyse = (label: string) => screen.getByRole('button', { name: label })

beforeEach(() => {
  setChoroplethEnabled.mockReset()
  setChoroplethMetric.mockReset()
  setChoroplethOpacity.mockReset()
  setChoroplethOpacityByUser.mockReset()
  setChoroplethRamp.mockReset()
  setChoroplethRampPreview.mockReset()
  storeState = {
    choroplethEnabled: false,
    choroplethMetric: 'obs',
    choroplethOpacity: 1,
    // Palette visiteur (story backlog-rampes-librairie-et-selecteur). `null` partout =
    // aucun choix, aucun aperçu, aucune curation ⇒ le rendu doit être IDENTIQUE à celui
    // d'avant la story : la rampe tenant est peinte.
    choroplethRamp: null,
    choroplethRampPreview: null,
    choroplethRampsAllowed: null,
    setChoroplethEnabled,
    setChoroplethMetric,
    setChoroplethOpacity,
    setChoroplethOpacityByUser,
    // Story backlog-choropleth-g2 (AC7) — le zoom ne masque rien par défaut.
    choroplethZoomMasked: false,
    setChoroplethRamp,
    setChoroplethRampPreview,
  }
})

describe('ChoroplethControls — les boutons SORTENT du registre (AC1)', () => {
  it('rend une ligne par entrée du registre, avec son icône et son libellé', () => {
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    for (const a of CHOROPLETH_ANALYSES) {
      expect(screen.getByRole('button', { name: a.label })).toBeTruthy()
    }
    expect(screen.getByTestId('eye-icon')).toBeTruthy()
    expect(screen.getByTestId('leaf-icon')).toBeTruthy()
  })

  it("l'ordre d'affichage est celui d'`order`, pas celui de déclaration", () => {
    // ⚠️ Registre volontairement déclaré à l'envers de son `order` : un `.map()` naïf
    // rendrait « Seconde » d'abord et resterait vert sur un tri absent.
    const registre: ChoroplethAnalyse[] = [
      { ...CHOROPLETH_ANALYSES[0], label: 'Seconde', order: 2 },
      { ...CHOROPLETH_ANALYSES[1], label: 'Première', order: 1 },
    ]
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} analyses={registre} />)
    const libelles = screen
      .getAllByRole('button')
      .map((b) => b.textContent?.trim())
      .filter((t) => t === 'Première' || t === 'Seconde')
    expect(libelles).toEqual(['Première', 'Seconde'])
  })

  it('active l\'analyse au clic quand le choroplèthe est désactivé', () => {
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    fireEvent.click(boutonAnalyse("Nombre d'observations"))
    expect(setChoroplethMetric).toHaveBeenCalledWith('obs')
    expect(setChoroplethEnabled).toHaveBeenCalledWith(true)
  })

  it('désactive le choroplèthe si on reclique sur l\'analyse active', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'species' }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    fireEvent.click(boutonAnalyse("Nombre d'espèces"))
    expect(setChoroplethEnabled).toHaveBeenCalledWith(false)
    expect(setChoroplethMetric).not.toHaveBeenCalled()
  })

  it('bascule d\'une analyse à l\'autre : change la métrique sans désactiver', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    fireEvent.click(boutonAnalyse("Nombre d'espèces"))
    expect(setChoroplethMetric).toHaveBeenCalledWith('species')
    expect(setChoroplethEnabled).not.toHaveBeenCalled()
  })
})

/**
 * ⚠️ LE TEST LE PLUS IMPORTANT DE LA STORY (AC2 / ADR-05).
 *
 * Sans lui, « générique » est une intention ; avec lui, c'est une propriété. Une analyse
 * que le composant ne connaît pas — parce qu'elle n'existe pas encore — doit obtenir tout
 * le comportement d'une analyse native SANS qu'une ligne de `ChoroplethControls` la nomme.
 */
describe('ChoroplethControls — contrat de généricité (AC2)', () => {
  const ANALYSE_FACTICE: ChoroplethAnalyse = {
    // « demain, l'union aura grandi » — le cast EST le scénario testé.
    id: 'test_x' as ChoroplethAnalyse['id'],
    label: 'Analyse de test',
    legendTitle: 'Test',
    icon: () => <span data-testid="icone-factice" />,
    order: 3,
    valeur: (r) => r.nb_obs + r.nb_esp,
  }
  const REGISTRE_ENRICHI: ChoroplethAnalyse[] = [...CHOROPLETH_ANALYSES, ANALYSE_FACTICE]

  const renderFactice = (extra: Record<string, unknown> = {}) => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'test_x', ...extra }
    return render(
      <ChoroplethControls
        configs={baseConfigs}
        defaultConfigs={baseConfigs}
        analyses={REGISTRE_ENRICHI}
      />,
    )
  }

  it('obtient son bouton, son icône et son libellé', () => {
    renderFactice()
    expect(boutonAnalyse('Analyse de test')).toBeTruthy()
    expect(screen.getByTestId('icone-factice')).toBeTruthy()
  })

  it('obtient `aria-pressed` — et le vole aux analyses natives', () => {
    renderFactice()
    expect(boutonAnalyse('Analyse de test').getAttribute('aria-pressed')).toBe('true')
    expect(boutonAnalyse("Nombre d'observations").getAttribute('aria-pressed')).toBe('false')
  })

  it('obtient sa rampe à l\'activation', () => {
    const { container } = renderFactice()
    expect(swatches(container)).toHaveLength(1)
  })

  it('obtient sa ligne d\'actions, et elle est SOUS elle', () => {
    const { container } = renderFactice()
    const lignes = lignesActions(container)
    expect(lignes).toHaveLength(1)
    // La ligne appartient au même bloc d'analyse que le bouton factice — c'est ce qui
    // prouve « sous CETTE analyse » et pas « quelque part dans le panneau ».
    const bouton = boutonAnalyse('Analyse de test')
    const bloc = bouton.closest('div')!.parentElement!
    expect(bloc.contains(lignes[0])).toBe(true)
    // ⚠️ …et SOUS, pas seulement DEDANS (AC3 dit « directement sous elle »). L'ancienne
    // assertion d'appartenance seule restait VERTE si l'on remontait la ligne AU-DESSUS
    // du bouton dans le même bloc — vérifié par mutation en revue adverse.
    expect(bouton.compareDocumentPosition(lignes[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('obtient sa croix, nommée avec SON libellé', () => {
    renderFactice()
    expect(screen.getByRole('button', { name: /Désactiver l'analyse « Analyse de test »/ })).toBeTruthy()
  })

  it('est sélectionnable : le clic écrit SON id dans le store', () => {
    renderFactice({ choroplethEnabled: false, choroplethMetric: 'obs' })
    fireEvent.click(boutonAnalyse('Analyse de test'))
    expect(setChoroplethMetric).toHaveBeenCalledWith('test_x')
    expect(setChoroplethEnabled).toHaveBeenCalledWith(true)
  })

  it('sa rampe lit SA colonne (`valeur` du registre), pas celle d\'une analyse voisine', () => {
    // ⚠️ CE TEST A ÉTÉ RÉÉCRIT — le premier jet ne pouvait PAS rougir (revue adverse).
    // Il comparait le swatch de l'analyse factice à celui de « Nombre d'espèces » alors
    // que les deux portaient des RAMPES DIFFÉRENTES (la factice, sans ligne de config,
    // retombait sur `defaultConfigs[0]` = la rampe verte d'`obs` ; species est bleue).
    // `not.toEqual` était donc vrai QUELLE QUE SOIT la colonne lue : réintroduire
    // `a.id === 'obs' ? nb_obs : nb_esp` dans le composant laissait la suite VERTE.
    //
    // Ici la factice reçoit EXPLICITEMENT la rampe de « species ». Seule la COLONNE
    // distingue encore les deux swatches — c'est ce que l'assertion mesure, et rien
    // d'autre. Si le composant se remet à lire `nb_esp` pour une analyse non native, les
    // deux swatches redeviennent identiques et le test rougit.
    const configsMemeRampe: ChoroplethConfig[] = [
      ...baseConfigs,
      { metric: 'test_x', color_start: SPECIES_RAMP[0], color_end: SPECIES_RAMP[4], ramp: SPECIES_RAMP },
    ]
    // `nb_esp` constant ⇒ une seule classe ; `nb_obs + nb_esp` très étalé ⇒ plusieurs.
    const data = [
      { code: 'a', nb_obs: 1, nb_esp: 1 },
      { code: 'b', nb_obs: 1, nb_esp: 1 },
      { code: 'c', nb_obs: 1, nb_esp: 1 },
      { code: 'd', nb_obs: 40, nb_esp: 1 },
      { code: 'e', nb_obs: 80, nb_esp: 1 },
    ]
    storeState = {
      ...storeState,
      choroplethEnabled: true,
      choroplethMetric: 'test_x',
      choroplethData: data,
    }
    const { container } = render(
      <ChoroplethControls configs={configsMemeRampe} defaultConfigs={baseConfigs} analyses={REGISTRE_ENRICHI} />,
    )
    const stopsFactice = stopsOf(swatches(container)[0])

    // Témoin : la MÊME donnée et la MÊME rampe, lues par « Nombre d'espèces ».
    storeState = { ...storeState, choroplethMetric: 'species' }
    const { container: c2 } = render(
      <ChoroplethControls configs={configsMemeRampe} defaultConfigs={baseConfigs} analyses={REGISTRE_ENRICHI} />,
    )
    const stopsSpecies = stopsOf(swatches(c2)[0])

    // Garde-fou DU garde-fou : si le témoin cessait d'être issu de la MÊME rampe, le
    // `not.toEqual` redeviendrait vrai par accident — exactement le défaut corrigé ici.
    // Les deux swatches partent donc du même premier stop ; seule la découpe diffère.
    expect(stopsFactice[0]).toBe(rgb(SPECIES_RAMP[0]))
    expect(stopsSpecies[0]).toBe(rgb(SPECIES_RAMP[0]))
    expect(stopsFactice).not.toEqual(stopsSpecies)
  })
})

/**
 * Story backlog-couches-panneau-cosmetique — la rampe est une LÉGENDE (ADR-01) : elle
 * n'existe que là où elle décrit une carte affichée. Contrat CONSERVÉ ; seul son point
 * de rendu a bougé (du bouton vers la ligne d'actions).
 */
describe('ChoroplethControls — la rampe ne décrit que la carte affichée', () => {
  it('aucune analyse déclenchée ⇒ AUCUNE rampe, AUCUNE ligne d\'actions', () => {
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(swatches(container)).toHaveLength(0)
    expect(lignesActions(container)).toHaveLength(0)
    // Témoin positif : les boutons, eux, sont bien là (sinon l'absence serait triviale).
    expect(boutonAnalyse("Nombre d'observations")).toBeTruthy()
  })

  it('AC3 — une analyse active ⇒ UNE seule ligne d\'actions, sous elle', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'species' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const lignes = lignesActions(container)
    expect(lignes).toHaveLength(1)
    const blocEspeces = boutonAnalyse("Nombre d'espèces").closest('div')!.parentElement!
    expect(blocEspeces.contains(lignes[0])).toBe(true)
    // …et surtout pas sous l'autre analyse.
    const blocObs = boutonAnalyse("Nombre d'observations").closest('div')!.parentElement!
    expect(blocObs.contains(lignes[0])).toBe(false)
  })

  it('la rampe vit dans la ligne d\'actions, plus dans le bouton d\'analyse', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(swatches(container)).toHaveLength(1)
    expect(lignesActions(container)[0].querySelector('[data-testid="ramp-swatch"]')).toBeTruthy()
    expect(boutonAnalyse("Nombre d'observations").querySelector('[data-testid="ramp-swatch"]')).toBeNull()
  })
})

describe('ChoroplethControls — le swatch peint ce que la carte peint', () => {
  it('un bloc par stop de `ramp`, dans l\'ordre, aux couleurs exactes', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(stopsOf(swatches(container)[0])).toEqual(OBS_RAMP.map(rgb))
  })

  it('aucun `linear-gradient` ne subsiste dans le rendu public', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    // ⚠️ `linear-gradient` et non `gradient` tout court : la classe utilitaire maison
    // `text-gradient` (titres) contient le mot et rendrait l'assertion rouge sur du code
    // juste. C'est l'INTERPOLATION au rendu qui est proscrite, pas le vocabulaire.
    expect(container.innerHTML).not.toContain('linear-gradient')
  })

  it('`ramp` à 1 stop ⇒ repli sur [color_start, color_end], parité `styleFromRow`', () => {
    const legacy: ChoroplethConfig[] = [
      { metric: 'obs', color_start: '#111111', color_end: '#222222', ramp: ['#999999'] },
      ...baseConfigs.slice(1),
    ]
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={legacy} defaultConfigs={baseConfigs} />)
    expect(stopsOf(swatches(container)[0])).toEqual([rgb('#111111'), rgb('#222222')])
  })

  it('`ramp` absente (row 2-stops pur) ⇒ repli endpoints, sans crash', () => {
    const legacy: ChoroplethConfig[] = [
      { metric: 'obs', color_start: '#aabbcc', color_end: '#001122' },
      ...baseConfigs.slice(1),
    ]
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={legacy} defaultConfigs={baseConfigs} />)
    expect(stopsOf(swatches(container)[0])).toEqual([rgb('#aabbcc'), rgb('#001122')])
  })

  it('utilise les defaultConfigs en fallback quand `configs` ne contient pas l\'analyse', () => {
    // ⚠️ Le repli se résout par ID (`c.metric === a.id`), plus par POSITION dans le
    // tableau : un `defaultConfigs[1]` réordonné aurait peint « espèces » en vert.
    const incompleteConfigs: ChoroplethConfig[] = [
      { metric: 'obs', color_start: '#aaaaaa', color_end: '#000000', ramp: ['#aaaaaa', '#000000'] },
    ]
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'species' }
    const { container } = render(
      <ChoroplethControls configs={incompleteConfigs} defaultConfigs={[...baseConfigs].reverse()} />
    )
    expect(stopsOf(swatches(container)[0])).toEqual(SPECIES_RAMP.map(rgb))
  })
})

describe('ChoroplethControls — a11y, croix et gouttière (AC5)', () => {
  it('l\'analyse active porte aria-pressed="true", l\'autre "false"', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(boutonAnalyse("Nombre d'observations").getAttribute('aria-pressed')).toBe('true')
    expect(boutonAnalyse("Nombre d'espèces").getAttribute('aria-pressed')).toBe('false')
  })

  it('choroplèthe désactivé ⇒ TOUS les boutons sont aria-pressed="false"', () => {
    // ⚠️ Arité DÉRIVÉE du registre, jamais `['false','false']` en dur (§Tests → Théâtre :
    // « un test qui vérifie que le registre contient exactement 2 entrées » est interdit,
    // et un tuple littéral en est un déguisé — il rougirait à la 3ᵉ analyse, pour rien).
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const pressed = screen.getAllByRole('button').map((b) => b.getAttribute('aria-pressed'))
    expect(pressed).toHaveLength(CHOROPLETH_ANALYSES.length)
    expect(pressed.every((p) => p === 'false')).toBe(true)
  })

  it('AC5 — la croix n\'est rendue QUE sur l\'analyse active', () => {
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(screen.queryByTestId('x-icon')).toBeNull() // aucune analyse active

    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(container.querySelectorAll('[data-testid="x-icon"]')).toHaveLength(1)
  })

  it('AC5 — l\'`aria-label` de la croix NOMME l\'analyse (jamais un « ✕ » nu)', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'species' }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const croix = screen.getByRole('button', { name: /Désactiver l'analyse/ })
    expect(croix.getAttribute('aria-label')).toContain("Nombre d'espèces")
    // L'icône elle-même ne porte AUCUN nom accessible (sinon double annonce).
    expect(croix.querySelector('[data-testid="x-icon"]')).toBeTruthy()
  })

  it('AC5 — le bouton d\'analyse reste un vrai `<button>`, et la croix n\'y est pas imbriquée', () => {
    // ⚠️ Sortie (a) de T4 : deux boutons FRÈRES. Un `<button>` dans un `<button>` est du
    // HTML invalide — et jsdom l'accepterait sans broncher, d'où cette assertion.
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const bouton = boutonAnalyse("Nombre d'observations")
    expect(bouton.tagName).toBe('BUTTON')
    expect(bouton.querySelector('button')).toBeNull()
  })

  it('les lignes d\'analyse portent la gouttière PARTAGÉE (pas un padding maison)', () => {
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const lignes = container.querySelectorAll(`.${CHOROPLETH_ROW_GUTTER_CLASS.split(' ').join('.')}`)
    // Arité DÉRIVÉE du registre (cf. §Tests → Théâtre), jamais un `2` en dur.
    expect(lignes.length).toBe(CHOROPLETH_ANALYSES.length)
  })
})

describe('ChoroplethControls — ligne d\'actions : chevron et sortie (AC6)', () => {
  it('AC6 — le chevron est rendu quand des palettes sont proposées au visiteur', () => {
    // ⚠️ Test RETOURNÉ par la story `backlog-rampes-librairie-et-selecteur` : il vérifiait
    // « aucun chevron tant que la story aval n'est pas livrée ». Elle l'est. Ce qu'il
    // protège n'a pas changé — « pas de contrôle mort » — mais la condition, elle, a
    // déménagé : ce n'est plus « la story n'existe pas », c'est « le tenant a curé »
    // (test suivant).
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(
      screen.getByRole('button', { name: /Changer la rampe de couleurs/ }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('AC7 — curation VIDE ⇒ AUCUN chevron, mais la rampe reste affichée', () => {
    // `[]` = « je ne veux pas de sélecteur chez moi ». Jamais réparé vers le défaut : sans
    // cette distinction, un tenant ne pourrait pas l'exprimer du tout.
    storeState = {
      ...storeState,
      choroplethEnabled: true,
      choroplethMetric: 'obs',
      choroplethRampsAllowed: [],
    }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(screen.queryByRole('button', { name: /Changer la rampe de couleurs/ })).toBeNull()
    // Témoin : la ligne d'actions ET son swatch sont toujours là — la rampe est la LÉGENDE
    // de la carte, elle ne disparaît pas parce qu'on ne peut plus la changer.
    expect(lignesActions(container)).toHaveLength(1)
    expect(container.querySelector('[data-testid="ramp-swatch"]')).not.toBeNull()
  })

  it('la ligne porte la sortie « Désactiver la carte choroplèthe »', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const bouton = screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' })
    expect(lignesActions(container)[0].contains(bouton)).toBe(true)
    fireEvent.click(bouton)
    expect(setChoroplethEnabled).toHaveBeenCalledWith(false)
  })

  it('la ligne accueille les filtres de l\'analyse', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(lignesActions(container)[0].querySelector('[data-testid="taxo-search-mock"]')).toBeTruthy()
  })
})

// ─── Composition tenant : les deux blocs ENFANTS (story backlog-couches-composition-admin,
// ADR-05). ⚠️ Ces quatre tests montent le composant RÉEL et observent le DOM. La suite de
// composition de la sidebar, elle, mocke `ChoroplethControls` et n'observe que le passage des
// props (`data-show-opacity`/`data-show-filtres`) : elle prouve le CÂBLAGE, pas l'EFFET. Sans
// ce qui suit, supprimer `{showOpacity && …}` ou `filtres={showFiltres ? … : undefined}` ne
// faisait rougir aucun test — un bloc masqué par l'admin serait resté à l'écran, en silence.
describe('ChoroplethControls — blocs enfants gouvernés par la composition tenant', () => {
  const renderAvec = (props: { showOpacity?: boolean; showFiltres?: boolean }) => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs' }
    return render(
      <ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} {...props} />,
    )
  }

  it('`showOpacity: false` ⇒ AUCUN curseur, alors que le choroplèthe est actif', () => {
    renderAvec({ showOpacity: false })
    expect(screen.queryByRole('slider')).toBeNull()
  })

  it('`showFiltres: false` ⇒ AUCUN champ de filtre (prop absente, pas champ désactivé)', () => {
    const { container } = renderAvec({ showFiltres: false })
    expect(container.querySelector('[data-testid="taxo-search-mock"]')).toBeNull()
  })

  it('les deux enfants sont INDÉPENDANTS : couper l\'un n\'emporte pas l\'autre', () => {
    const { container } = renderAvec({ showOpacity: false })
    expect(container.querySelector('[data-testid="taxo-search-mock"]')).toBeTruthy()
    cleanup()
    const b = renderAvec({ showFiltres: false })
    expect(screen.queryByRole('slider')).toBeTruthy()
    b.unmount()
  })

  it('contre-épreuve — sans props, le statu quo rend les DEUX (AC1)', () => {
    const { container } = renderAvec({})
    expect(screen.queryByRole('slider')).toBeTruthy()
    expect(container.querySelector('[data-testid="taxo-search-mock"]')).toBeTruthy()
  })
})

describe('ChoroplethControls — curseur d\'opacité (T5)', () => {
  const renderEnabled = (opacity = 1) => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethOpacity: opacity }
    return render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
  }

  it('n\'affiche PAS le curseur quand le choroplèthe est désactivé (pas de contrôle mort)', () => {
    storeState = { ...storeState, choroplethEnabled: false }
    render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(screen.queryByRole('slider')).toBeNull()
  })

  it('T5 — le curseur se rend SOUS la ligne d\'actions, pas DEDANS', () => {
    const { container } = renderEnabled()
    const slider = screen.getByRole('slider')
    expect(lignesActions(container)[0].contains(slider)).toBe(false)
    // …mais bien dans le bloc de l'analyse active (trois zones dans la ligne, pas quatre).
    const bloc = boutonAnalyse("Nombre d'observations").closest('div')!.parentElement!
    expect(bloc.contains(slider)).toBe(true)
  })

  it('affiche le curseur quand le choroplèthe est activé, avec aria-label explicite', () => {
    renderEnabled()
    const slider = screen.getByRole('slider')
    expect(slider).toBeTruthy()
    expect(slider.getAttribute('aria-label')).toMatch(/opacité/i)
  })

  it('⭐⭐ bornes [0, 1] et step 0.05 — le plancher 50 % a été RENVERSÉ (g2, D1)', () => {
    // ⚠️ Ce test assertait `min === '0.5'` jusqu'à la story `backlog-choropleth-g2`. Le
    // plancher a été descendu à 0 le 2026-07-30 : l'AC d'origine (`backlog-choropleth-c`,
    // AC1) optimisait la lecture STATIQUE et interdisait le GESTE — « retirer le voile une
    // seconde pour voir le terrain dessous, puis le remettre ». Son second argument (« une
    // carte invisible = indistinguable de désactivé ») n'était juste que tant que le curseur
    // était le seul indice d'état ; la légende porte désormais `opacity-masked`.
    // ⛔ Le plancher qui protège une instance est celui de l'ADMIN (0,5), pas celui-ci.
    renderEnabled()
    const slider = screen.getByRole('slider') as HTMLInputElement
    expect(slider.min).toBe('0')
    expect(slider.max).toBe('1')
    expect(slider.step).toBe('0.05')
  })

  it('affiche la valeur en pourcentage à côté (« Opacité 80 % »)', () => {
    renderEnabled(0.8)
    expect(screen.getByText(/Opacité\s*80\s*%/i)).toBeTruthy()
  })

  it('⭐⭐ le curseur appelle setChoroplethOpacityByUser — jamais le setter plat (AC2)', () => {
    // ⚠️ Le setter a changé avec `backlog-choropleth-g2` : seul `…ByUser` arme
    // `choroplethOpacityTouched`, qui empêche le seed admin de reposer sa valeur par-dessus.
    // Se tromper de setter ne casse RIEN de visible — le curseur se remet simplement à
    // sauter au prochain changement de métrique, des semaines plus tard. D'où l'assertion
    // NÉGATIVE ci-dessous : c'est elle qui rougit sur la régression silencieuse.
    renderEnabled(1)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.65' } })
    expect(setChoroplethOpacityByUser).toHaveBeenCalledWith(0.65)
    expect(setChoroplethOpacity).not.toHaveBeenCalled()
  })
})

/**
 * Revue de code de `backlog-couches-panneau-cosmetique` — le swatch suit les CLASSES
 * RÉELLEMENT PEINTES, jamais les stops de la rampe configurée. Contrat conservé.
 */
describe('ChoroplethControls — le swatch compte les classes de la CARTE, pas les stops', () => {
  const zones = (valeurs: number[]) =>
    valeurs.map((v, i) => ({ code: `z${i}`, nb_obs: v, nb_esp: v }))

  it('la plupart des zones à 1 ⇒ 2 blocs (la carte n\'en peint pas plus), pas 5', () => {
    storeState = {
      ...storeState,
      choroplethEnabled: true,
      choroplethMetric: 'obs',
      choroplethData: zones([1, 1, 1, 1, 1, 1, 1, 1, 50, 100]),
    }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    const stops = stopsOf(swatches(container)[0])
    expect(stops).toHaveLength(2)
    // …et le stop du milieu, peint sur aucune zone, n'apparaît pas dans la légende.
    expect(stops).not.toContain(rgb(OBS_RAMP[2]))
  })

  it('données étalées ⇒ les 5 stops (cas nominal préservé)', () => {
    storeState = {
      ...storeState,
      choroplethEnabled: true,
      choroplethMetric: 'obs',
      choroplethData: zones([2, 5, 9, 14, 22, 37, 60, 95, 150, 240]),
    }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(stopsOf(swatches(container)[0])).toEqual(OBS_RAMP.map(rgb))
  })

  it('données pas encore chargées ⇒ repli sur la rampe configurée, sans crash', () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs', choroplethData: null }
    const { container } = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(stopsOf(swatches(container)[0])).toEqual(OBS_RAMP.map(rgb))
  })
})

/**
 * Revue adverse de `backlog-choroplethe-analyses-generiques` — l'état
 * `choroplethEnabled && choroplethMetric ∉ liste rendue`.
 *
 * ⚠️ Cet état n'est pas théorique : le registre est un PARAMÈTRE (sous-ensemble filtré par
 * la composition admin à venir), et le store est un singleton de module qui survit à un
 * remount — il peut donc porter l'id d'une analyse retirée entre deux déploiements. Avec
 * une égalité brute `choroplethMetric === a.id`, la croix, la ligne d'actions (donc le
 * filtre ET « Désactiver la carte choroplèthe ») et le curseur d'opacité disparaissaient
 * TOUS pendant que `Map` continuait de peindre — carte colorée, aucune sortie.
 */
describe('ChoroplethControls — analyse active absente de la liste rendue', () => {
  const renderOrphelin = () => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'analyse_disparue' }
    return render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
  }

  it('replie sur la PREMIÈRE analyse, comme la carte et la légende', () => {
    renderOrphelin()
    const premiere = analysesTriees()[0]
    expect(boutonAnalyse(premiere.label).getAttribute('aria-pressed')).toBe('true')
  })

  it('la sortie reste ATTEIGNABLE (jamais une carte peinte sans moyen de l\'éteindre)', () => {
    const { container } = renderOrphelin()
    expect(lignesActions(container)).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Désactiver la carte choroplèthe' })).toBeTruthy()
    expect(container.querySelectorAll('[data-testid="x-icon"]')).toHaveLength(1)
  })

  it('cliquer l\'analyse repliée ÉTEINT (ADR-02), au lieu de la re-sélectionner', () => {
    renderOrphelin()
    fireEvent.click(boutonAnalyse(analysesTriees()[0].label))
    expect(setChoroplethEnabled).toHaveBeenCalledWith(false)
    expect(setChoroplethMetric).not.toHaveBeenCalled()
  })
})

// ─── Sélecteur de palettes visiteur (story backlog-rampes-librairie-et-selecteur) ──────

describe('ChoroplethControls — sélecteur de palettes (T4)', () => {
  const ouvrir = (extra: Record<string, unknown> = {}) => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethMetric: 'obs', ...extra }
    const utils = render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    fireEvent.click(screen.getByRole('button', { name: /Changer la rampe de couleurs/ }))
    return utils
  }

  it('le chevron DÉPLIE la galerie et bascule `aria-expanded`', () => {
    ouvrir()
    expect(screen.getByRole('radiogroup')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Changer la rampe de couleurs/ }))
      .toHaveAttribute('aria-expanded', 'true')
  })

  it('AC5 — sans curation, exactement 7 palettes + l\'entrée épinglée du tenant', () => {
    ouvrir()
    expect(screen.getAllByRole('radio')).toHaveLength(8)
  })

  it('AC8 — la rampe du tenant est épinglée EN TÊTE et cochée par défaut', () => {
    ouvrir()
    const cellules = screen.getAllByRole('radio')
    expect(cellules[0]).toHaveAccessibleName(/^Couleurs de l'observatoire —/)
    expect(cellules[0]).toHaveAttribute('aria-checked', 'true')
  })

  it('AC9 — le survol pose un APERÇU, sans confirmer', () => {
    ouvrir()
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Contraste maximal/ }))
    expect(setChoroplethRampPreview).toHaveBeenCalledWith('viridis')
    expect(setChoroplethRamp).not.toHaveBeenCalled()
  })

  it('AC9 — le clic CONFIRME, referme et met fin à l\'aperçu', () => {
    ouvrir()
    fireEvent.click(screen.getByRole('radio', { name: /Contraste maximal/ }))
    expect(setChoroplethRamp).toHaveBeenCalledWith('viridis')
    expect(setChoroplethRampPreview).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('choisir l\'entrée épinglée écrit `null`, pas l\'id « tenant »', () => {
    // ⚠️ Stocker l'id figerait les couleurs : si l'admin changeait les siennes, le visiteur
    // resterait sur les anciennes sans jamais l'avoir demandé.
    ouvrir({ choroplethRamp: 'viridis' })
    fireEvent.click(screen.getByRole('radio', { name: /Couleurs de l'observatoire/ }))
    expect(setChoroplethRamp).toHaveBeenCalledWith(null)
  })

  it('le swatch de la ligne d\'actions SUIT l\'aperçu (la légende ne ment pas pendant le survol)', () => {
    const { container } = ouvrir({ choroplethRampPreview: 'greys' })
    const stops = Array.from(
      container.querySelectorAll('[data-testid="ramp-swatch"]')[0].querySelectorAll('[data-swatch-stop]'),
    ).map((b) => (b as HTMLElement).style.background)
    // « Ardoise » démarre au blanc pur — impossible avec la rampe tenant (verts ColorBrewer).
    expect(stops[0]).toBe('rgb(255, 255, 255)')
  })

  it('AC14/AC15 (négatifs) — ni opacité, ni contour, ni classes, ni mode « Personnalisé »', () => {
    const { container } = ouvrir()
    const galerie = screen.getByRole('radiogroup')
    // Le visiteur change la TEINTE, jamais la géométrie du rendu.
    expect(galerie.querySelector('input[type="range"]')).toBeNull()
    expect(galerie.querySelector('input[type="color"]')).toBeNull()
    expect(screen.queryByText('Personnalisé')).toBeNull()
    expect(screen.queryByText('Bibliothèque')).toBeNull()
    // Témoin : le curseur d'opacité existe bien AILLEURS, hors de la galerie.
    expect(container.querySelector('input[type="range"]')).not.toBeNull()
  })

  it('AC13 (négatif) — aucun accès à `localStorage` (état de session, jamais persisté)', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    ouvrir()
    fireEvent.click(screen.getByRole('radio', { name: /Océan/ }))
    expect(setItem).not.toHaveBeenCalled()
    setItem.mockRestore()
  })
})

// ─── Story backlog-choropleth-g2 — geste d'aperçu, a11y du curseur, contrôles inopérants ───

describe('ChoroplethControls — le geste de comparaison (g2)', () => {
  const rendre = (patch: Record<string, unknown> = {}) => {
    storeState = { ...storeState, choroplethEnabled: true, choroplethOpacity: 1, ...patch }
    return render(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
  }
  const boutonApercu = () => screen.getByRole('button', { name: /aperçu sans l’analyse/i })

  it('⭐ AC3 — l’appui masque (opacité 0)', () => {
    rendre({ choroplethOpacity: 0.8 })
    fireEvent.pointerDown(boutonApercu())
    expect(setChoroplethOpacity).toHaveBeenCalledWith(0)
  })

  it('⭐⭐ AC3 — le relâchement restaure la valeur précédente EXACTE', () => {
    rendre({ choroplethOpacity: 0.35 })
    fireEvent.pointerDown(boutonApercu())
    fireEvent.pointerUp(boutonApercu())
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0.35)
  })

  it('⭐⭐ AC3 cas limite — si la valeur précédente était 0, on remonte au défaut', () => {
    // Sinon le bouton serait indistinguable d'un bouton mort sur une carte déjà masquée.
    rendre({ choroplethOpacity: 0 })
    fireEvent.pointerDown(boutonApercu())
    fireEvent.pointerUp(boutonApercu())
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(1)
  })

  it('⭐⭐⭐ l’aperçu n’ARME PAS le drapeau « touché » — sinon il tuerait le seed admin', () => {
    // Correctif de revue `-g2`. L'aperçu repose la valeur EXACTE au relâchement : il
    // n'exprime aucune préférence d'opacité. S'il passait par `…ByUser`, un visiteur qui
    // effleure l'œil une fois perdait pour toute la session le réglage PAR ANALYSE du
    // tenant (`obs: 0.6` / `especes: 1.0`) — sans qu'aucun organe ne le signale.
    // ⚠️ Assertion NÉGATIVE volontaire : c'est la seule qui puisse rougir sur la régression.
    rendre({ choroplethOpacity: 0.35 })
    fireEvent.pointerDown(boutonApercu())
    fireEvent.pointerUp(boutonApercu())
    expect(setChoroplethOpacityByUser).not.toHaveBeenCalled()
    // …mais le curseur, lui, DOIT continuer de l'armer (contre-épreuve : sans elle, ce test
    // resterait vert si quelqu'un supprimait `…ByUser` de tout le composant).
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.3' } })
    expect(setChoroplethOpacityByUser).toHaveBeenCalledWith(0.3)
  })

  it('⭐ le clic DROIT ne masque pas la carte (aucun pointerup ne reviendra)', () => {
    // Le menu contextuel natif s'ouvre sans délivrer de `pointerup`, et le clic droit ne
    // donne pas le focus : `blur` ne rattraperait rien. Sans le filtre `button !== 0`, un
    // mis-clic à deux doigts masquait la carte pour de bon.
    rendre({ choroplethOpacity: 0.8 })
    fireEvent.pointerDown(boutonApercu(), { button: 2 })
    expect(setChoroplethOpacity).not.toHaveBeenCalled()
  })

  it('⭐ sortir du bouton en gardant l’appui restaure aussi (pas de carte masquée à vie)', () => {
    // `pointerleave` n'émet PAS de `pointerup` sur le bouton : sans ce filet, la carte
    // restait masquée jusqu'au prochain clic.
    rendre({ choroplethOpacity: 0.5 })
    fireEvent.pointerDown(boutonApercu())
    fireEvent.pointerLeave(boutonApercu())
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0.5)
  })

  it('⭐⭐⭐ le DÉMONTAGE pendant l’appui restaure — un bouton parti ne dispatche plus rien', () => {
    // Correctif de revue `-g2`. Repli de la card « Couches », composition tenant qui retire
    // le bloc `opacity`, changement de vue : les cinq filets DOM supposent tous que le bouton
    // reçoit encore des événements. Sans filet hors DOM, la carte restait à 0 % pour de bon.
    const { unmount } = rendre({ choroplethOpacity: 0.5 })
    fireEvent.pointerDown(boutonApercu())
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0)
    unmount()
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0.5)
  })

  it('⭐⭐⭐ devenir INOPÉRANT pendant l’appui restaure — un `disabled` ne dispatche plus rien', () => {
    // Même famille : la carte franchit le seuil (ou une zone est sélectionnée) pendant que
    // le doigt tient l'œil → le bouton passe `disabled` → ni `pointerup`, ni `pointerleave`,
    // ni `pointercancel` ne lui parviennent, et le premier ré-appui était muet (garde
    // d'idempotence sur une ref restée non-nulle).
    const { rerender } = rendre({ choroplethOpacity: 0.5 })
    fireEvent.pointerDown(boutonApercu())
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0)
    storeState = { ...storeState, choroplethZoomMasked: true }
    rerender(<ChoroplethControls configs={baseConfigs} defaultConfigs={baseConfigs} />)
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0.5)
  })

  it('⭐⭐ a11y — le geste est CLAVIER, pas seulement souris', () => {
    // Un bouton focusable et inerte au clavier est exactement le « contrôle qui ment » que
    // tout le lot combat, en pire : il a l'air praticable.
    rendre({ choroplethOpacity: 0.4 })
    fireEvent.keyDown(boutonApercu(), { key: ' ' })
    expect(setChoroplethOpacity).toHaveBeenCalledWith(0)
    fireEvent.keyUp(boutonApercu(), { key: ' ' })
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0.4)
  })

  it('l’auto-répétition du clavier ne re-mémorise pas 0 comme valeur précédente', () => {
    // Maintenir Espace émet des `keydown` en rafale ; sans le garde `e.repeat`, la deuxième
    // rafale mémoriserait 0 et le relâchement restaurerait… le masquage.
    rendre({ choroplethOpacity: 0.4 })
    fireEvent.keyDown(boutonApercu(), { key: ' ' })
    fireEvent.keyDown(boutonApercu(), { key: ' ', repeat: true })
    fireEvent.keyUp(boutonApercu(), { key: ' ' })
    expect(setChoroplethOpacity).toHaveBeenLastCalledWith(0.4)
  })

  it('⭐ AC8 — le curseur annonce « 0 % — analyse masquée », jamais « zéro » nu', () => {
    rendre({ choroplethOpacity: 0 })
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('0 % — analyse masquée')
  })

  it('AC8 — et un pourcentage parlant pour les autres valeurs', () => {
    rendre({ choroplethOpacity: 0.3 })
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('30 %')
  })

  it('⭐⭐ AC7/AC9 — au-delà du seuil de zoom, les contrôles sont DISABLED et VISIBLES', () => {
    const { container } = rendre({ choroplethZoomMasked: true })
    const slider = screen.getByRole('slider') as HTMLInputElement

    // `disabled` réel + `aria-disabled` (AC9) — pas un simple gris CSS.
    expect(slider.disabled).toBe(true)
    expect(slider.getAttribute('aria-disabled')).toBe('true')
    expect(boutonApercu()).toBeDisabled()

    // AC7 — jamais retirés du DOM : les cacher ferait sauter la mise en page.
    expect(container.contains(slider)).toBe(true)
    expect(container.textContent).toMatch(/zoom/i)
  })

  it('AC7 (contre-épreuve) — sous le seuil, les contrôles sont bien actifs', () => {
    rendre({ choroplethZoomMasked: false })
    expect((screen.getByRole('slider') as HTMLInputElement).disabled).toBe(false)
    expect(boutonApercu()).not.toBeDisabled()
  })

  it('⭐⭐⭐ AC7 — une SÉLECTION de territoire ne s’explique pas par le zoom', () => {
    // Correctif de revue `-g2`. Sélectionner une commune déclenche `zoomToCommune`
    // (`maxZoom: 14`), donc `choroplethZoomMasked` passe à `true` EN MÊME TEMPS que la garde
    // de peinture retire la couche. La première version ne lisait que le zoom et envoyait
    // donc le visiteur dézoomer — ce qui ne ramène rien tant que la sélection tient. C'est
    // le mensonge actionnable que `-g1` avait dû retirer de la légende, rejoué un cran plus
    // loin dans la sidebar : les deux surfaces doivent départager dans le MÊME ordre.
    const { container } = rendre({ choroplethZoomMasked: true, selectedCommune: '80001' })
    expect((screen.getByRole('slider') as HTMLInputElement).disabled).toBe(true)
    expect(container.textContent).toMatch(/territoire est sélectionné/i)
    expect(container.textContent).not.toMatch(/niveau de zoom/i)
  })

  it('AC7 — une zone sélectionnée inerte les contrôles même SANS masquage de zoom', () => {
    const { container } = rendre({
      choroplethZoomMasked: false,
      selectedZone: { type: 'epci', code: '200069433' },
    })
    expect((screen.getByRole('slider') as HTMLInputElement).disabled).toBe(true)
    expect(container.textContent).toMatch(/territoire est sélectionné/i)
  })

  it('⭐⭐ AC7×AC9 — l’explication est RATTACHÉE au curseur, sinon personne ne l’entend', () => {
    // `disabled` retire le curseur de l'ordre de tabulation : sans `aria-describedby`, la
    // phrase qui explique son inertie n'est annoncée à aucun lecteur d'écran — le reproche
    // exact que la story adresse au plancher 50 % au titre d'AC8.
    const { container } = rendre({ choroplethZoomMasked: true })
    const id = screen.getByRole('slider').getAttribute('aria-describedby')
    expect(id).toBeTruthy()
    expect(container.querySelector(`#${id}`)?.textContent).toMatch(/sans effet/i)
  })

  it('AC7 (contre-épreuve) — actif, le curseur ne pointe vers aucune explication fantôme', () => {
    rendre({ choroplethZoomMasked: false })
    expect(screen.getByRole('slider').getAttribute('aria-describedby')).toBeNull()
  })
})
