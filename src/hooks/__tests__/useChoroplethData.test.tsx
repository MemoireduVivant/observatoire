// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — useChoroplethData (story backlog-choropleth-d).
 *
 * Couvre :
 *  - Aiguillage 1D (repris de l'ex-panneau du choroplèthe, aujourd'hui `ChoroplethSection`,
 *    qui n'en porte plus le fetch) : sans filtre → loadChoroplethStats ;
 *    avec filtre → loadChoroplethFiltered. + piège 2 (self-abort) : la transition rapide
 *    null → filtre → null laisse le fetch FINAL aboutir (deux AbortController distincts).
 *  - Bootstrap (précédence appliquée au store, AC3) : un défaut admin sans signal URL déclenche
 *    setChoroplethMetric/Filtre/Enabled ; une URL gagne ; une instance vierge sans URL ne fait rien.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, waitFor } from '@testing-library/react'

vi.mock('@/lib/data/choropleth', () => ({
  loadChoroplethFiltered: vi.fn(() => Promise.resolve([])),
  loadChoroplethStats: vi.fn(() => Promise.resolve([])),
  loadChoroplethUiConfig: vi.fn(() => Promise.resolve({ allowed_ranks: ['groupe', 'ordre', 'famille', 'espece'], choropleth_default: null })),
}))

const mockState = {
  choroplethEnabled: true,
  choroplethFiltre: null as null | { kind: 'espece' | 'supra'; rang: string; id: number | string; label: string },
  activeTerritoireType: 'com' as const,
  // Story backlog-choropleth-g1 (AC3) — jeton de réessai. Le bouton « Réessayer » de la
  // légende l'incrémente ; il est dans les deps des DEUX effets de fetch.
  choroplethReloadToken: 0,
  setChoroplethData: vi.fn(),
  setChoroplethLoading: vi.fn(),
  setChoroplethError: vi.fn(),
  setChoroplethColorConfig: vi.fn(),
  setChoroplethConfigRows: vi.fn(),
  setChoroplethAllowedRanks: vi.fn(),
  setChoroplethMetric: vi.fn(),
  setChoroplethFiltre: vi.fn(),
  setChoroplethEnabled: vi.fn(),
  // ⚠️ Story backlog-rampes-librairie-et-selecteur : ces deux setters DOIVENT figurer dans
  // le mock. Le bootstrap les appelle avant sa garde anti-clobber, et son `.catch()` de
  // repli avale l'exception d'un setter manquant — le symptôme n'est PAS « setter
  // undefined », c'est « le bootstrap ne fait plus rien du tout », deux tests plus loin.
  setChoroplethRamp: vi.fn(),
  setChoroplethRampsAllowed: vi.fn(),
  // Palette DÉJÀ choisie en session. Lue via `getState()` par le bootstrap : c'est elle qui
  // décide si `?ramp=` a encore le droit de parler (revue de code — le remount de
  // `HomePageClient` rejoue le bootstrap alors que le store, lui, a survécu).
  choroplethRamp: null as string | null,
  // ⚠️ Story backlog-couches-composition-admin : MÊME PIÈGE que les deux setters ci-dessus,
  // et il est pire ici. `setLayersConfig` est appelé TÔT dans le bootstrap ; s'il manque, le
  // `.catch()` de repli avale le `TypeError` et le symptôme n'est pas « setter undefined »
  // mais « le bootstrap ne fait plus rien », des tests plus loin — y compris ceux qui
  // couvrent la précédence URL, qui deviendraient verts pour la mauvaise raison.
  setLayersConfig: vi.fn(),
  // Même piège, story backlog-admin-26 : appelé au bootstrap, à côté du style.
  setChoroplethOutlineWidthFactor: vi.fn(),
  // Lus via `getState()` : le drapeau décide si le défaut tenant 3D a encore le droit de
  // parler (ADR-08), exactement comme `choroplethRamp` pour `?ramp=`.
  show3D: false,
  show3DTouched: false,
  // ⚠️ DÉFINI, et c'est le point : le défaut tenant ne doit JAMAIS passer par ce setter
  // (il armerait `show3DTouched`). Un espion réel est ce qui rend l'assertion falsifiable —
  // l'absence de clé, elle, ne testait que la fixture.
  setShow3D: vi.fn(),
  // ─── Story backlog-choropleth-g2 (AC2) — le seed d'opacité et sa garde.
  choroplethMetric: 'obs' as string,
  choroplethColorConfig: null as null | Record<string, { fill_opacity: number }>,
  choroplethOpacity: 1,
  choroplethOpacityTouched: false,
  // ⚠️ Le spy ÉCRIT réellement dans la fixture : l'assertion d'AC2b porte sur la VALEUR
  // finale de `choroplethOpacity` (« le curseur est-il resté à 0,3 ? »), pas sur un compte
  // d'appels. Un espion muet aurait laissé passer un seed qui repose exactement la même
  // valeur — et surtout aurait rendu le test illisible pour qui le relira.
  setChoroplethOpacity: vi.fn((v: number) => { mockState.choroplethOpacity = v }),
}

vi.mock('@/store/useAppStore', () => {
  const useAppStore = <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState
  // Le hook lit l'état LIVE via `useAppStore.getState()` dans la garde anti-clobber du bootstrap.
  useAppStore.getState = () => mockState
  // ⚠️ `setState` et NON `setShow3D` : le défaut tenant 3D est posé par une écriture DIRECTE
  // (ADR-08). Passer par `setShow3D` armerait `show3DTouched`, le drapeau que le bootstrap
  // vient de consulter — le défaut se prendrait lui-même pour une interaction utilisateur.
  useAppStore.setState = vi.fn((patch: Partial<typeof mockState>) => Object.assign(mockState, patch))
  return { useAppStore }
})

import { useChoroplethData } from '../useChoroplethData'
import { loadChoroplethFiltered, loadChoroplethStats, loadChoroplethUiConfig } from '@/lib/data/choropleth'
// Le mock ci-dessus expose `setState` — c'est par LUI que passe le défaut tenant 3D
// (écriture directe, ADR-08). On l'importe pour pouvoir l'inspecter.
import { useAppStore } from '@/store/useAppStore'

function Harness() {
  useChoroplethData()
  return null
}

beforeEach(() => {
  vi.clearAllMocks()
  mockState.choroplethEnabled = true
  mockState.choroplethFiltre = null
  mockState.choroplethRamp = null
  // Sans ce reset, le jeton incrémenté par un test de réessai fuiterait dans les suivants
  // (le mock est un objet MUTABLE partagé) — et un fetch de plus y passerait inaperçu.
  mockState.choroplethReloadToken = 0
  mockState.show3D = false
  mockState.show3DTouched = false
  mockState.choroplethMetric = 'obs'
  mockState.choroplethColorConfig = null
  mockState.choroplethOpacity = 1
  mockState.choroplethOpacityTouched = false
  window.history.pushState({}, '', '/')
  vi.mocked(loadChoroplethUiConfig).mockResolvedValue({ allowed_ranks: ['groupe', 'ordre', 'famille', 'espece'], choropleth_default: null })
})

afterEach(() => cleanup())

// ─── Aiguillage 1D + piège 2 (cicatrices reprises du panneau) ───

describe('useChoroplethData — aiguillage filtre 1D', () => {
  it('aucun filtre → loadChoroplethStats, jamais loadChoroplethFiltered', async () => {
    mockState.choroplethFiltre = null
    render(<Harness />)
    await waitFor(() => expect(loadChoroplethStats).toHaveBeenCalled())
    expect(loadChoroplethFiltered).not.toHaveBeenCalled()
  })

  it('filtre actif → loadChoroplethFiltered({filtre}), jamais loadChoroplethStats', async () => {
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }
    render(<Harness />)
    await waitFor(() => expect(loadChoroplethFiltered).toHaveBeenCalled())
    expect(loadChoroplethStats).not.toHaveBeenCalled()
    expect(vi.mocked(loadChoroplethFiltered).mock.calls[0][0].filtre.id).toBe('Oiseaux')
  })

  it('transition rapide null → filtre → null : le fetch final aboutit (piège 2)', async () => {
    mockState.choroplethFiltre = null
    const { rerender } = render(<Harness />)
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }
    rerender(<Harness />)
    mockState.choroplethFiltre = null
    rerender(<Harness />)
    await waitFor(() => expect(loadChoroplethStats).toHaveBeenCalled())
    await waitFor(() => {
      const dataCalls = vi.mocked(mockState.setChoroplethData).mock.calls
      expect(dataCalls.some((c) => Array.isArray(c[0]))).toBe(true)
    })
  })
})

// ─── Bootstrap (précédence appliquée au store, AC3) ───

describe('useChoroplethData — bootstrap précédence (AC3)', () => {
  it('défaut admin sans signal URL → applique metric + filtre + enable', async () => {
    mockState.choroplethEnabled = false // fresh load : le store part désengagé (valeur réelle)
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe', 'ordre', 'famille', 'espece'],
      choropleth_default: { metric: 'species', filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' } },
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethEnabled).toHaveBeenCalledWith(true))
    expect(mockState.setChoroplethMetric).toHaveBeenCalledWith('species')
    expect(mockState.setChoroplethFiltre).toHaveBeenCalledWith({ kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' })
    expect(mockState.setChoroplethAllowedRanks).toHaveBeenCalledWith(['groupe', 'ordre', 'famille', 'espece'])
  })

  it('URL avec metric+filtre GAGNE sur le défaut admin', async () => {
    mockState.choroplethEnabled = false // fresh load
    window.history.pushState({}, '', '/?metric=obs&choroRang=famille&choroValeur=Canidae&choroLabel=Canidae')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe', 'ordre', 'famille', 'espece'],
      choropleth_default: { metric: 'species', filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' } },
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethMetric).toHaveBeenCalledWith('obs'))
    expect(mockState.setChoroplethFiltre).toHaveBeenCalledWith({ kind: 'supra', rang: 'famille', id: 'Canidae', label: 'Canidae' })
  })

  it('vierge (défaut null) sans signal URL → n\'active RIEN (AC7)', async () => {
    mockState.choroplethEnabled = false // fresh load
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({ allowed_ranks: ['groupe', 'ordre', 'famille', 'espece'], choropleth_default: null })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethAllowedRanks).toHaveBeenCalled())
    expect(mockState.setChoroplethEnabled).not.toHaveBeenCalled()
    expect(mockState.setChoroplethMetric).not.toHaveBeenCalled()
    expect(mockState.setChoroplethFiltre).not.toHaveBeenCalled()
  })

  // ─── Garde anti-clobber (fix revue) : ne jamais écraser un choroplèthe DÉJÀ engagé ───
  // `bootstrappedRef` meurt au remount de HomePageClient (nav SPA aller/retour sur `/`) mais le
  // store Zustand (singleton) SURVIT : sans garde d'état live, le retour sur l'accueil rejouerait
  // le bootstrap et écraserait le filtre choisi en session. Idem TOCTOU pendant le vol du fetch.
  it('choroplèthe DÉJÀ engagé (enabled) + défaut admin → n\'écrase RIEN (allowed_ranks seul)', async () => {
    mockState.choroplethEnabled = true // l'utilisateur (ou un bootstrap antérieur) a déjà engagé
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe', 'ordre', 'famille', 'espece'],
      choropleth_default: { metric: 'species', filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' } },
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethAllowedRanks).toHaveBeenCalled())
    expect(mockState.setChoroplethMetric).not.toHaveBeenCalled()
    expect(mockState.setChoroplethFiltre).not.toHaveBeenCalled()
    expect(mockState.setChoroplethEnabled).not.toHaveBeenCalled()
  })
})

// ─── Palette visiteur au bootstrap (story backlog-rampes-librairie-et-selecteur) ──────

describe('useChoroplethData — curation et ?ramp= (AC7/AC12)', () => {
  it('sert la curation tenant TELLE QUELLE — `null` et `[]` ne sont pas confondus', async () => {
    // ⚠️ `null` = aucune curation ⇒ 7 rampes en aval ; `[]` = aucun sélecteur. Coercer
    // l'absence en tableau vide couperait le sélecteur de toute instance vierge.
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: null,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRampsAllowed).toHaveBeenCalledWith(null))
    cleanup()

    vi.clearAllMocks()
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: [],
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRampsAllowed).toHaveBeenCalledWith([]))
  })

  it('AC12 — `?ramp=` d\'une rampe PROPOSÉE est appliquée', async () => {
    window.history.pushState({}, '', '/?ramp=viridis')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: null,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRamp).toHaveBeenCalledWith('viridis'))
  })

  it('AC12 — `?ramp=` d\'une rampe DÉCURÉE est ignorée SILENCIEUSEMENT', async () => {
    // Le lien a été partagé quand la rampe était proposée ; le tenant l'a retirée depuis.
    // On retombe sur ses couleurs, sans erreur ni toast : jamais de carte cassée pour une
    // couleur. C'est le SEUL filet qui connaisse la curation — les deux autres
    // (`parseChoroplethRampFromParams`, `rampStopsFor`) ne voient que le catalogue.
    window.history.pushState({}, '', '/?ramp=turbo')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: ['greens', 'blues'],
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRampsAllowed).toHaveBeenCalled())
    expect(mockState.setChoroplethRamp).not.toHaveBeenCalled()
    // ⚠️ On assert l'absence de MESSAGE, pas l'absence d'appel : le fetch de données appelle
    // `setChoroplethError(null)` pour réarmer avant chaque requête. Asserter « jamais
    // appelé » aurait rougi sur du code juste — et poussé à affaiblir la mauvaise assertion.
    const messages = vi.mocked(mockState.setChoroplethError).mock.calls.map((c) => c[0])
    expect(messages.filter((m) => typeof m === 'string')).toEqual([])
  })

  it('AC12 — `?ramp=` INCONNUE au catalogue est ignorée, sans casser le bootstrap', async () => {
    window.history.pushState({}, '', '/?ramp=nawak')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: null,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRampsAllowed).toHaveBeenCalled())
    expect(mockState.setChoroplethRamp).not.toHaveBeenCalled()
  })

  it('⚠️ `?ramp=` SEULE n\'auto-active PAS le choroplèthe d\'une instance vierge', async () => {
    // Une palette est une PRÉSENTATION, pas une analyse. Sans cette règle, le destinataire
    // verrait une carte colorée que l'expéditeur n'a jamais partagée.
    mockState.choroplethEnabled = false
    window.history.pushState({}, '', '/?ramp=viridis')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: null,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRamp).toHaveBeenCalledWith('viridis'))
    expect(mockState.setChoroplethEnabled).not.toHaveBeenCalled()
  })

  it('`?ramp=` n\'écrase JAMAIS une palette déjà choisie en session (revue de code)', async () => {
    // ⚠️ Le scénario n'est pas exotique, c'est le plus courant : le visiteur ouvre un lien
    // `?ramp=viridis`, change pour « Ardoise », clique une commune (page territoire), revient
    // sur l'accueil. `bootstrappedRef` est mort au démontage de `HomePageClient`, le store
    // Zustand (singleton module) a survécu, et l'URL porte TOUJOURS `?ramp=viridis` — le
    // bootstrap rejouait et réimposait viridis, effaçant le choix du visiteur sans un mot.
    // Même raison d'être que la garde anti-clobber de `choroplethEnabled` deux lignes plus bas.
    mockState.choroplethRamp = 'greys'
    window.history.pushState({}, '', '/?ramp=viridis')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: null,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRampsAllowed).toHaveBeenCalled())
    expect(mockState.setChoroplethRamp).not.toHaveBeenCalled()
  })

  it('une palette de session DÉCURÉE depuis retombe sur les couleurs du tenant', async () => {
    // L'admin retire « Bruyère » de la curation pendant que le visiteur l'a en session. Sans
    // réconciliation : la carte continuait de peindre une palette explicitement décurée, ET la
    // galerie n'avait plus AUCUNE cellule `aria-checked` — un radiogroup sans radio coché
    // pendant que la carte, elle, affichait bien quelque chose.
    mockState.choroplethRamp = 'purples'
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: ['greens', 'blues'],
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRamp).toHaveBeenCalledWith(null))
  })

  it('une palette de session TOUJOURS curée n\'est pas touchée', async () => {
    // Le pendant du test ci-dessus : la réconciliation ne doit pas devenir un reset général.
    mockState.choroplethRamp = 'greens'
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, ramps_allowed: ['greens', 'blues'],
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethRampsAllowed).toHaveBeenCalled())
    expect(mockState.setChoroplethRamp).not.toHaveBeenCalled()
  })
})

// ─── Composition du panneau « Couches » (story backlog-couches-composition-admin) ───

describe('useChoroplethData — composition du panneau (AC9/AC10)', () => {
  // ⚠️ Écrite EN DUR, et mise à jour à la main à chaque bloc ajouté au registre (6ᵉ bloc
  // `terrain3d` : story `backlog-carte-terrain-3d`). La dériver de `resolveLayersConfig`
  // rendrait ce test tautologique — il resterait vert quel que soit le nouveau statu quo,
  // c'est-à-dire précisément le jour où il devrait parler. Même arbitrage que la constante
  // jumelle de `src/app/api/__tests__/choropleth-ui.test.ts`.
  const STATU_QUO = {
    enabled: true,
    blocks: ['basemaps', 'terrain3d', 'buildings3d', 'choropleth', 'opacity', 'choropleth_filters'],
    defaults: { buildings3d: false, terrain3d: false },
  } as const

  it('la composition servie est poussée au store, RÉSOLUE', async () => {
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, layers: { ...STATU_QUO, blocks: ['choropleth'] } as never,
    })
    render(<Harness />)
    await waitFor(() =>
      expect(mockState.setLayersConfig).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: true, blocks: ['choropleth'] }),
      ),
    )
  })

  it('réponse SANS clé `layers` ⇒ repli sur le STATU QUO, jamais un panneau vide', async () => {
    // Cas réel : serveur d'une version antérieure à cette story, ou réponse tronquée. Le
    // repli d'un fail-open n'est ici ni « permissif » ni « OFF » : c'est « comme avant ».
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({ allowed_ranks: ['groupe'], choropleth_default: null })
    render(<Harness />)
    await waitFor(() =>
      expect(mockState.setLayersConfig).toHaveBeenCalledWith(expect.objectContaining(STATU_QUO)),
    )
  })

  it('AC9 — bloc `choropleth` masqué + choroplèthe DÉJÀ actif ⇒ on l\'éteint', async () => {
    // Arbitrage produit assumé : mieux vaut une carte nue qu'un visiteur coincé devant une
    // carte colorée sans aucune affordance pour l'éteindre (le panneau a disparu).
    // ⚠️ Ce chemin est EN AMONT de la garde anti-clobber, qui sort tôt quand le choroplèthe
    // est engagé — le mettre après le rendrait mort exactement dans le cas qu'il vise.
    mockState.choroplethEnabled = true
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, layers: { ...STATU_QUO, blocks: ['basemaps'] } as never,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethEnabled).toHaveBeenCalledWith(false))
  })

  it('AC9 (contre-épreuve) — bloc présent ⇒ un choroplèthe actif n\'est PAS éteint', async () => {
    mockState.choroplethEnabled = true
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, layers: STATU_QUO as never,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setLayersConfig).toHaveBeenCalled())
    expect(mockState.setChoroplethEnabled).not.toHaveBeenCalledWith(false)
  })

  it('AC9 (VERROU) — `enabled: false` éteint aussi, alors que `blocks` contient le bloc', async () => {
    // ⚠️ Le piège : masquer l'encart ne vide PAS `blocks` (l'admin n'a pas eu à le faire),
    // donc `blocks.includes('choropleth')` reste VRAI. Un gate écrit sur le seul tableau
    // laissait la carte peinte sur un tenant qui a masqué le panneau ENTIER — même
    // cul-de-sac qu'ADR-04, atteint par l'autre porte.
    mockState.choroplethEnabled = true
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null,
      layers: { ...STATU_QUO, enabled: false } as never,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethEnabled).toHaveBeenCalledWith(false))
  })

  it('VERROU — un LIEN PARTAGÉ ne rallume pas un choroplèthe que le tenant a masqué', async () => {
    // ⚠️ Le trou par lequel le cul-de-sac revenait, et le seul que le serveur ne peut PAS
    // fermer : `/api/choropleth-ui` gate `choropleth_default`, jamais l'URL. À froid,
    // `choroplethEnabled` part à `false`, donc l'extinction est un no-op, la garde
    // anti-clobber laisse passer, et `decideChoroplethBootstrap` auto-active sur le seul
    // signal URL. Décision silencieuse : une URL périmée n'est pas une erreur.
    mockState.choroplethEnabled = false
    window.history.pushState({}, '', '/?metric=species')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null,
      layers: { ...STATU_QUO, blocks: ['basemaps'] } as never,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setLayersConfig).toHaveBeenCalled())
    expect(mockState.setChoroplethEnabled).not.toHaveBeenCalledWith(true)
    expect(mockState.setChoroplethMetric).not.toHaveBeenCalled()
  })

  it('contre-épreuve — bloc exposé ⇒ le lien partagé auto-active bien', async () => {
    mockState.choroplethEnabled = false
    window.history.pushState({}, '', '/?metric=species')
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, layers: STATU_QUO as never,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethEnabled).toHaveBeenCalledWith(true))
    expect(mockState.setChoroplethMetric).toHaveBeenCalledWith('species')
  })

  it('AC10 — `defaults.buildings3d: true` ⇒ la 3D est allumée au premier rendu', async () => {
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null,
      layers: { ...STATU_QUO, defaults: { buildings3d: true } } as never,
    })
    render(<Harness />)
    await waitFor(() => expect(useAppStore.setState).toHaveBeenCalledWith({ show3D: true }))
    // ⚠️ JAMAIS via `setShow3D` : ce setter arme `show3DTouched`, le drapeau que le
    // bootstrap vient de lire — le défaut se prendrait pour une interaction utilisateur.
    // ⚠️ Le setter est un espion RÉEL, et non `toBeUndefined()` : cette dernière forme ne
    // testait que la fixture (la clé n'y a jamais été définie), restait verte quoi que fasse
    // la production, et le `.catch()` du bootstrap aurait de toute façon avalé le
    // `undefined is not a function` qu'un vrai appel aurait produit.
    expect(mockState.setShow3D).not.toHaveBeenCalled()
  })

  it('AC10 (VERROU) — le visiteur a décoché ⇒ la 3D NE se recoche JAMAIS', async () => {
    // Sans le drapeau : l'utilisateur décoche « Bâtiments 3D », le panneau se remonte
    // (nav SPA — `bootstrappedRef` meurt, le store SURVIT), et le toggle se rallume tout
    // seul. Il conclura que c'est cassé.
    mockState.show3DTouched = true
    mockState.show3D = false
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null,
      layers: { ...STATU_QUO, defaults: { buildings3d: true } } as never,
    })
    render(<Harness />)
    await waitFor(() => expect(mockState.setLayersConfig).toHaveBeenCalled())
    expect(useAppStore.setState).not.toHaveBeenCalledWith(expect.objectContaining({ show3D: true }))
    expect(mockState.show3D).toBe(false)
  })

  it('AC1 — statu quo ⇒ la 3D est posée à `false` (le défaut d\'avant la story)', async () => {
    vi.mocked(loadChoroplethUiConfig).mockResolvedValue({
      allowed_ranks: ['groupe'], choropleth_default: null, layers: STATU_QUO as never,
    })
    render(<Harness />)
    await waitFor(() => expect(useAppStore.setState).toHaveBeenCalledWith({ show3D: false }))
  })
})

// ─── Réessai + vrai zéro (story backlog-choropleth-g1, AC3/AC4) ───

describe('useChoroplethData — réessai et vrai zéro (g1)', () => {
  it('⭐ AC3 — incrémenter le jeton de réessai relance le fetch NON filtré', async () => {
    // Le bouton « Réessayer » de la légende n'a aucun autre levier : sans jeton dans les
    // deps, il serait un bouton qui ne réessaie rien — un mensonge de plus, exactement du
    // genre que cette story supprime. L'ancien message disait d'ailleurs au visiteur de
    // « désactiver puis réactiver pour réessayer ».
    mockState.choroplethFiltre = null
    const { rerender } = render(<Harness />)
    await waitFor(() => expect(loadChoroplethStats).toHaveBeenCalledTimes(1))

    mockState.choroplethReloadToken = 1
    rerender(<Harness />)
    await waitFor(() => expect(loadChoroplethStats).toHaveBeenCalledTimes(2))
  })

  it('AC3 — et relance aussi le fetch FILTRÉ (les deux effets, pas un seul)', async () => {
    // Deux effets distincts (cicatrice du piège 2 : deux AbortController). Câbler le jeton
    // sur un seul rendrait le bouton inerte exactement quand un filtre est actif — donc
    // dans le cas le plus fréquent d'un écran vide.
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }
    const { rerender } = render(<Harness />)
    await waitFor(() => expect(loadChoroplethFiltered).toHaveBeenCalledTimes(1))

    mockState.choroplethReloadToken = 2
    rerender(<Harness />)
    await waitFor(() => expect(loadChoroplethFiltered).toHaveBeenCalledTimes(2))
  })

  it('⭐⭐ AC4 — un vrai zéro n’est PLUS posé comme une erreur', async () => {
    // Cicatrice inversée : ce hook écrivait « Aucune observation de « X » sur ce territoire »
    // dans `choroplethError`, ce qui produisait un bandeau ROUGE d'erreur en sidebar pour un
    // résultat parfaitement légitime — `empty` confondu avec `error` À LA SOURCE, avant même
    // qu'un réducteur puisse les distinguer. Le vrai zéro est désormais dit par la légende,
    // à partir de la DONNÉE (`values` sans valeur positive).
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Amphibiens', label: 'Amphibiens' }
    vi.mocked(loadChoroplethFiltered).mockResolvedValueOnce([
      { code: '80021', nb_obs: 0, nb_esp: 0 },
    ] as never)

    render(<Harness />)
    await waitFor(() => expect(mockState.setChoroplethData).toHaveBeenCalled())

    const erreursPosees = vi
      .mocked(mockState.setChoroplethError)
      .mock.calls.map((c) => c[0])
      .filter(Boolean)
    expect(erreursPosees).toEqual([])
  })

  it('contre-épreuve — un ÉCHEC réel pose toujours une erreur', async () => {
    // Le test précédent ne doit pas pouvoir être satisfait en supprimant tout `setChoroplethError`.
    mockState.choroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }
    vi.mocked(loadChoroplethFiltered).mockRejectedValueOnce(new Error('500'))

    render(<Harness />)
    await waitFor(() => {
      const erreurs = vi.mocked(mockState.setChoroplethError).mock.calls.map((c) => c[0]).filter(Boolean)
      expect(erreurs.length).toBeGreaterThan(0)
    })
  })
})

// ─── Story backlog-choropleth-g2 (AC2) — le curseur d'opacité ne bouge jamais tout seul ───

describe('seed d’opacité — le réglage admin est une valeur INITIALE, pas imposée', () => {
  const style = (fill_opacity: number) => ({ obs: { fill_opacity } })

  it('sème l’opacité admin tant que le visiteur n’a rien touché', () => {
    // Contre-épreuve indispensable : sans elle, la garde d'AC2b serait satisfaite en
    // supprimant purement et simplement le seed — c'est-à-dire en cassant le réglage tenant.
    mockState.choroplethColorConfig = style(0.6)
    render(<Harness />)
    expect(mockState.choroplethOpacity).toBe(0.6)
  })

  it('⭐⭐ AC2b — après un réglage visiteur, trois re-rendus à IDENTITÉ changée ne le bougent pas', () => {
    mockState.choroplethColorConfig = style(0.5)
    const { rerender } = render(<Harness />)
    expect(mockState.choroplethOpacity).toBe(0.5)

    // Le visiteur règle à 30 % (ce que fait `setChoroplethOpacityByUser` dans le vrai store).
    mockState.choroplethOpacity = 0.3
    mockState.choroplethOpacityTouched = true

    // ⚠️ Trois NOUVELLES références d'objet, valeurs IDENTIQUES : c'est exactement ce que
    // produit le `.then()` du fetch de config admin, qui reconstruit `choroplethColorConfig`
    // par `Object.fromEntries(...)` à chaque résolution. L'effet de seed a cet objet dans ses
    // deps, donc il se rejoue sur l'identité — pas sur un changement de valeur.
    for (let i = 0; i < 3; i++) {
      mockState.choroplethColorConfig = style(0.5)
      rerender(<Harness />)
    }

    expect(mockState.choroplethOpacity).toBe(0.3)
  })

  it('⭐⭐ AC2b (discriminante) — SANS réglage visiteur, une identité changée RE-SÈME la nouvelle valeur', () => {
    // ⚠️ Correctif de revue `-g2` : sans ce test, l'assertion d'AC2b ci-dessus resterait
    // verte si l'effet de seed était entièrement MORT après le premier rendu — `[]` en deps,
    // `choroplethColorConfig` sorti des deps, ou seed supprimé après montage. La contre-
    // épreuve voisine ne couvre que le PREMIER rendu. Seule une re-exécution à valeur
    // DIFFÉRENTE prouve que la garde ferme le bon chemin, et pas tous.
    mockState.choroplethColorConfig = style(0.5)
    const { rerender } = render(<Harness />)
    expect(mockState.choroplethOpacity).toBe(0.5)

    // Le visiteur n'a rien touché : le réglage tenant a toujours le droit de parler.
    mockState.choroplethColorConfig = style(0.7)
    rerender(<Harness />)
    expect(mockState.choroplethOpacity).toBe(0.7)
  })

  it('un changement de métrique ne réécrase pas non plus un réglage visiteur', () => {
    mockState.choroplethColorConfig = { obs: { fill_opacity: 0.5 }, especes: { fill_opacity: 0.8 } }
    const { rerender } = render(<Harness />)

    mockState.choroplethOpacity = 0.3
    mockState.choroplethOpacityTouched = true

    mockState.choroplethMetric = 'especes'
    rerender(<Harness />)

    expect(mockState.choroplethOpacity).toBe(0.3)
  })

  it('AC4 — une opacité admin hors domaine est CLAMPÉE avant d’atteindre le store', () => {
    // Un admin qui pose 0,2 produisait `<input min=… value={0.2}>` : le curseur s'affichait au
    // plancher pendant que la peinture était à 0,2. Le clamp au domaine ADMIN (0,5) est ce qui
    // rend le curseur et la carte à nouveau d'accord.
    mockState.choroplethColorConfig = style(0.2)
    render(<Harness />)
    expect(mockState.choroplethOpacity).toBe(0.5)
  })

  it('AC4 — une opacité admin absente retombe sur le défaut, jamais sur NaN', () => {
    mockState.choroplethColorConfig = { obs: { fill_opacity: undefined as unknown as number } }
    render(<Harness />)
    expect(mockState.choroplethOpacity).toBe(1)
  })
})
