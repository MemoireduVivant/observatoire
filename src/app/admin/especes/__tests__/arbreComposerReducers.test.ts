// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-4 — la logique de composition est UNITAIRE (l'E2E admin est infaisable : auth-gate,
 * aucun bypass admin, zéro spec admin dans le repo — cf. Completion Notes). Ce fichier EST la
 * preuve des garde-fous : « au moins une vue », default suit available[0], preset re-seed, « Tout
 * activer », et l'invariant permanent `default ∈ available` du payload de save.
 */
import { describe, it, expect } from 'vitest'
import {
  seedFromConfig,
  applyConfig,
  toggleCard,
  moveCard,
  reorderCard,
  setDefault,
  activateAll,
  toStatePayload,
  enabledCount,
  isLastEnabled,
  type ComposerState,
} from '../arbreComposerReducers'
import {
  REPRESENTATION_IDS,
  REPRESENTATION_PRESETS,
  getRepresentationsConfig,
} from '@/lib/representationsCatalog'
import { DEFAULT_RADIAL_DEPTH } from '@/lib/especes/radialTreeDepth'

describe('seedFromConfig — cartes activées d’abord, désactivées appended', () => {
  it('respecte l’ordre de available puis appende le reste désactivé', () => {
    const s = seedFromConfig({ available: ['table'], default: 'table' })
    // `REPRESENTATION_IDS \ available` = [tree, icicle, sunburst, treemap, galaxie, radial] appended
    // désactivés (ordre REPRESENTATION_IDS). ⚠️ Story 26-11 : la Couronne (`radial`) ferme la liste.
    expect(s.cards).toEqual([
      { id: 'table', enabled: true },
      { id: 'tree', enabled: false },
      { id: 'icicle', enabled: false },
      { id: 'sunburst', enabled: false },
      { id: 'treemap', enabled: false },
      { id: 'galaxie', enabled: false },
      { id: 'radial', enabled: false },
    ])
    expect(s.default).toBe('table')
  })

  it('deux activées → ordre préservé, les 5 autres constructibles appended désactivés', () => {
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    expect(s.cards).toEqual([
      { id: 'tree', enabled: true },
      { id: 'table', enabled: true },
      { id: 'icicle', enabled: false },
      { id: 'sunburst', enabled: false },
      { id: 'treemap', enabled: false },
      { id: 'galaxie', enabled: false },
      { id: 'radial', enabled: false },
    ])
  })
})

describe('toggleCard — garde « au moins une vue »', () => {
  it('désactiver la dernière carte activée = NO-OP', () => {
    const s = seedFromConfig({ available: ['tree'], default: 'tree' })
    expect(enabledCount(s)).toBe(1)
    expect(isLastEnabled(s, 'tree')).toBe(true)
    const next = toggleCard(s, 'tree')
    expect(next).toBe(s) // référence inchangée
    expect(enabledCount(next)).toBe(1)
  })

  it('réactiver une carte désactivée fonctionne', () => {
    const s = seedFromConfig({ available: ['tree'], default: 'tree' })
    const next = toggleCard(s, 'table')
    expect(next.cards.find((c) => c.id === 'table')!.enabled).toBe(true)
    expect(next.default).toBe('tree') // activation ne touche pas le default
  })
})

describe('toggleCard — décocher le default le déplace sur available[0]', () => {
  it('default coupé → premier activé restant dans l’ordre grille', () => {
    // grille : [tree(on,default), table(on)] — on coupe tree
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    const next = toggleCard(s, 'tree')
    expect(next.cards.find((c) => c.id === 'tree')!.enabled).toBe(false)
    expect(next.default).toBe('table') // déplacé automatiquement
  })

  it('couper une carte NON-default ne bouge pas le default', () => {
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    const next = toggleCard(s, 'table')
    expect(next.default).toBe('tree')
  })
})

describe('moveCard / reorderCard — réordonnancement', () => {
  it('moveCard descend une carte, NO-OP aux extrémités', () => {
    // Grille seed : [tree(on), table(on), icicle(off), sunburst(off), treemap(off), galaxie(off)].
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    const down = moveCard(s, 'tree', 1)
    expect(down.cards.map((c) => c.id)).toEqual(['table', 'tree', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial'])
    expect(moveCard(s, 'tree', -1)).toBe(s) // déjà en haut → NO-OP
    // ⚠️ Story 26-11 — `galaxie` n'est PLUS la dernière carte : la Couronne (`radial`) ferme
    // désormais `REPRESENTATION_IDS`. Le NO-OP « déjà en bas » se teste donc sur elle, sinon
    // l'assertion cesserait silencieusement de tester ce qu'elle prétend (descendre `galaxie` est
    // maintenant un mouvement LÉGAL).
    expect(moveCard(s, 'radial', 1)).toBe(s) // radial déjà en bas → NO-OP
  })

  it('moveCard préserve le default (seul l’ordre bouge)', () => {
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    expect(moveCard(s, 'tree', 1).default).toBe('tree')
  })

  it('reorderCard déplace vers un index absolu (drag)', () => {
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    const r = reorderCard(s, 'table', 0)
    expect(r.cards.map((c) => c.id)).toEqual(['table', 'tree', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial'])
    expect(reorderCard(s, 'table', 1)).toBe(s) // même position → NO-OP
  })
})

describe('setDefault — n’accepte que des cartes activées', () => {
  it('carte activée → default change', () => {
    const s = seedFromConfig({ available: ['tree', 'table'], default: 'tree' })
    expect(setDefault(s, 'table').default).toBe('table')
  })

  it('carte désactivée → NO-OP (on n’ouvre pas sur une vue coupée)', () => {
    const s = seedFromConfig({ available: ['tree'], default: 'tree' })
    expect(setDefault(s, 'table')).toBe(s)
  })
})

describe('activateAll — action calculée', () => {
  it('active toutes les cartes, conserve l’ordre et le default', () => {
    const s = seedFromConfig({ available: ['table'], default: 'table' })
    const all = activateAll(s)
    expect(all.cards.every((c) => c.enabled)).toBe(true)
    expect(all.cards.map((c) => c.id)).toEqual(['table', 'tree', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial']) // ordre conservé
    expect(all.default).toBe('table')
    expect(toStatePayload(all).available).toEqual([...s.cards.map((c) => c.id)])
  })
})

describe('applyConfig (presets) — re-seed via le résolveur', () => {
  // ⚠️ Story 26-11 (T4) — le payload porte désormais un bloc `radial` EN PLUS de la composition
  // (sans lui, chaque enregistrement effacerait la profondeur tenant, cf. `toStatePayload`).
  // ⛔ **Rester en égalité STRICTE, jamais `toMatchObject`.** C'est ce `toEqual` qui vérifie « rien
  // de plus, rien de moins » : sous `toMatchObject`, un payload qui PERDRAIT le bloc `radial`
  // resterait vert, et la profondeur tenant serait effacée à chaque enregistrement sans qu'aucun
  // test ne rougisse — exactement l'échec muet que T4 existe pour fermer.
  it('chaque preset réel produit un état dont le payload = le preset + la profondeur (idempotent)', () => {
    for (const preset of REPRESENTATION_PRESETS) {
      const state = applyConfig(preset.config)
      expect(toStatePayload(state)).toEqual({
        ...preset.config,
        radial: { default_depth: DEFAULT_RADIAL_DEPTH },
      })
    }
  })

  it('re-normalise un raw sale (id inconnu droppé, default gaté)', () => {
    const state = applyConfig({ available: ['zzz', 'table'], default: 'zzz' })
    expect(toStatePayload(state)).toEqual({
      available: ['table'],
      default: 'table',
      radial: { default_depth: DEFAULT_RADIAL_DEPTH },
    })
  })

  it('⭐ un preset ne RÉINITIALISE PAS la profondeur de la Couronne (question orthogonale)', () => {
    // Un preset curate une COMPOSITION ; la densité du premier écran n'en fait pas partie. La
    // remettre au défaut au passage ferait perdre un réglage que l'admin n'a pas touché — et il
    // n'aurait aucune raison de le soupçonner.
    const state = applyConfig(REPRESENTATION_PRESETS[0].config, 'classe')
    expect(state.radialDepth).toBe('classe')
    expect(toStatePayload(state).radial).toEqual({ default_depth: 'classe' })
  })
})

describe('INVARIANT permanent — toStatePayload : available non vide ET default ∈ available', () => {
  // Balaie une séquence d'opérations depuis chaque seed et vérifie l'invariant après CHAQUE étape.
  const seeds: ComposerState[] = [
    seedFromConfig(getRepresentationsConfig(undefined)),
    seedFromConfig({ available: ['table'], default: 'table' }),
    seedFromConfig({ available: ['tree', 'table'], default: 'tree' }),
  ]

  function assertInvariant(state: ComposerState) {
    const payload = toStatePayload(state)
    expect(payload.available.length).toBeGreaterThan(0)
    expect(payload.available).toContain(payload.default)
    for (const id of payload.available) expect(REPRESENTATION_IDS).toContain(id)
  }

  it('∀ séquence d’opérations : l’invariant tient à chaque étape', () => {
    for (const seed of seeds) {
      let s = seed
      assertInvariant(s)
      for (const id of REPRESENTATION_IDS) {
        s = toggleCard(s, id)
        assertInvariant(s)
        s = setDefault(s, id)
        assertInvariant(s)
        s = moveCard(s, id, 1)
        assertInvariant(s)
        s = toggleCard(s, id)
        assertInvariant(s)
      }
      assertInvariant(activateAll(s))
    }
  })
})

// Story `backlog-bac-a-sable-admin-13` (partie B, AC7) : l'ordre d'une carte inactive n'existe nulle
// part (`toStatePayload` n'écrit que les actives, le seed range les inactives dans l'ordre du
// registre). Le brouillon EST ce qui part au lot : chaque geste rend un état normalisé, et un geste
// qui ne change pas le payload ne change pas l'état (sinon « 1 modification » que rien ne retient).
describe('normalisation après chaque geste (story backlog-bac-a-sable-admin-13, partie B)', () => {
  const s = seedFromConfig({ available: ['tree', 'table', 'icicle'], default: 'tree' })
  const grille = (st: ComposerState) => st.cards.map((c) => `${c.id}${c.enabled ? '+' : '-'}`)
  const estNormalise = (st: ComposerState) => {
    const actives = st.cards.filter((c) => c.enabled)
    const inactives = st.cards.filter((c) => !c.enabled)
    const rangs = inactives.map((c) => REPRESENTATION_IDS.indexOf(c.id))
    return (
      st.cards.slice(0, actives.length).every((c) => c.enabled) &&
      rangs.every((r, i) => i === 0 || rangs[i - 1] < r)
    )
  }

  it('échanger une active avec l’inactive voisine est un no-op', () => {
    expect(moveCard(s, 'icicle', 1)).toBe(s)
    expect(moveCard(s, 'sunburst', -1)).toBe(s)
  })

  it('monter ou descendre une inactive est un no-op', () => {
    expect(moveCard(s, 'treemap', 1)).toBe(s)
    expect(moveCard(s, 'treemap', -1)).toBe(s)
  })

  it('glisser une inactive parmi les actives est un no-op ; une active glissée chez les inactives devient la dernière active', () => {
    expect(reorderCard(s, 'galaxie', 0)).toBe(s)
    expect(grille(reorderCard(s, 'tree', 5))).toEqual([
      'table+', 'icicle+', 'tree+', 'sunburst-', 'treemap-', 'galaxie-', 'radial-',
    ])
  })

  it('désactiver une carte du milieu la place après les actives, à son rang du registre', () => {
    expect(grille(toggleCard(s, 'table'))).toEqual([
      'tree+', 'icicle+', 'table-', 'sunburst-', 'treemap-', 'galaxie-', 'radial-',
    ])
  })

  it('la réactiver en fait la dernière active', () => {
    const avant = toggleCard(seedFromConfig({ available: ['icicle', 'tree'], default: 'icicle' }), 'table')
    expect(grille(avant)).toEqual(['icicle+', 'tree+', 'table+', 'sunburst-', 'treemap-', 'galaxie-', 'radial-'])
    expect(grille(toggleCard(toggleCard(s, 'table'), 'table'))).toEqual([
      'tree+', 'icicle+', 'table+', 'sunburst-', 'treemap-', 'galaxie-', 'radial-',
    ])
  })

  it('∀ état atteint, ∀ geste : l’état rendu est normalisé, et un payload inchangé laisse l’état inchangé', () => {
    const gestes = (id: (typeof REPRESENTATION_IDS)[number]) => [
      (st: ComposerState) => moveCard(st, id, -1),
      (st: ComposerState) => moveCard(st, id, 1),
      (st: ComposerState) => toggleCard(st, id),
      ...REPRESENTATION_IDS.map((_, to) => (st: ComposerState) => reorderCard(st, id, to)),
    ]
    let etats = [
      s,
      seedFromConfig(getRepresentationsConfig(undefined)),
      seedFromConfig({ available: ['radial', 'table'], default: 'radial' }),
    ]
    // Deux générations de gestes depuis chaque amorce : couvre les états que l'écran atteint.
    for (let generation = 0; generation < 2; generation++) {
      const suivants: ComposerState[] = []
      for (const etat of etats) {
        for (const id of REPRESENTATION_IDS) {
          for (const geste of gestes(id)) {
            const apres = geste(etat)
            expect(estNormalise(apres), grille(apres).join(' ')).toBe(true)
            if (JSON.stringify(toStatePayload(apres)) === JSON.stringify(toStatePayload(etat))) expect(apres).toBe(etat)
            suivants.push(apres)
          }
        }
      }
      etats = suivants.filter((_, i) => i % 7 === 0)
    }
  })
})
