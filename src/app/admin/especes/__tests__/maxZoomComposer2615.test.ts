// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-15 — **AC-3, LE test bloquant : le plafond de zoom SURVIT-il à un « Enregistrer » de
 * composition ?**
 *
 * ⭐ **Test de PRÉSERVATION, pas de lecture.** `toStatePayload` sérialise l'ÉTAT et
 * `saveAdminSection` écrit la sortie du parse Zod : toute valeur qui ne transite pas par
 * `ComposerState` est **effacée** au premier enregistrement — l'admin réordonne ses tuiles, clique
 * Enregistrer, le POST rend 200, le toast est vert, et le plafond retombe au défaut. C'est le mode
 * de défaillance documenté verbatim en tête d'`arbreComposerReducers.ts` (26-11).
 *
 * ⚠️ **Ici le risque est PIRE qu'en 26-11 : il est N-AIRE et ASYMÉTRIQUE.** Il y a une valeur par
 * représentation, et on teste naturellement celle qu'on vient d'écrire, pas les quatre autres. Un
 * seul `max_zoom` oublié dans l'état et **ce plafond-là** disparaît, silencieusement, des jours plus
 * tard. D'où les boucles sur `ZOOMABLE_REPRESENTATION_IDS` plutôt qu'un cas nommé.
 *
 * ⚠️ **Sans ce fichier, le bug n'est détectable qu'à l'usage** — il ne produit ni erreur, ni type
 * cassé, ni test rouge « naturel ». Et l'E2E n'y peut rien : le serveur Playwright tourne sans base
 * de données (D7).
 */
import { describe, it, expect } from 'vitest'
import {
  REPRESENTATION_IDS,
  REPRESENTATION_PRESETS,
  type RepresentationId,
} from '@/lib/representationsCatalog'
import {
  DEFAULT_MAX_ZOOM_BY_REPR,
  MAX_ZOOM_CEILING,
  MAX_ZOOM_FLOOR,
  ZOOMABLE_REPRESENTATION_IDS,
  getMaxZoom,
  readStoredMaxZooms,
} from '@/lib/especes/zoomLimits'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'
import { getRadialDepth } from '@/lib/especes/radialTreeDepth'
import {
  activateAll,
  applyConfig,
  moveCard,
  reorderCard,
  seedFromRaw,
  setDefault,
  setMaxZoom,
  toStatePayload,
  toggleCard,
  type ComposerState,
} from '../arbreComposerReducers'

/** Un plafond DIFFÉRENT par représentation — pour qu'aucune valeur perdue ne puisse se cacher
 *  derrière la valeur d'une voisine, ni derrière le défaut (aucune n'est égale au défaut). */
const REGLAGES: Partial<Record<RepresentationId, number>> = Object.fromEntries(
  ZOOMABLE_REPRESENTATION_IDS.map((r, i) => [r, 3 + i * 2])
)

/** La valeur BRUTE telle qu'elle vit en base : composition + profondeur 26-11 + N plafonds 26-15. */
function rawSeede(): Record<string, unknown> {
  const blocs: Record<string, unknown> = {}
  for (const [repr, v] of Object.entries(REGLAGES)) blocs[repr] = { max_zoom: v }
  return {
    available: ['tree', 'table', 'radial', 'treemap'],
    default: 'tree',
    ...blocs,
    radial: { ...(blocs.radial as object), default_depth: 'ordre' },
  }
}

/** Assertion centrale : **toutes** les valeurs sont encore là, et relisibles par le résolveur public. */
function assertToutSurvit(state: ComposerState, contexte: string) {
  const payload = toStatePayload(state)
  for (const repr of ZOOMABLE_REPRESENTATION_IDS) {
    expect(getMaxZoom(payload, repr), `${contexte} → ${repr}`).toBe(REGLAGES[repr])
  }
  // AC-11 — et la profondeur de 26-11, sous la même clé, n'a pas été écrasée au passage.
  expect(getRadialDepth(payload), `${contexte} → radial.default_depth`).toBe('ordre')
}

describe('AC-3 🔴 — le plafond survit à toute mutation de COMPOSITION SEULE', () => {
  it('seedFromRaw lit les N valeurs (sinon tout le reste du fichier est vacu)', () => {
    const state = seedFromRaw(rawSeede())
    expect(state.maxZooms).toEqual(REGLAGES)
    assertToutSurvit(state, 'seed')
  })

  it('⭐ toggle d’une carte ⇒ les N plafonds survivent', () => {
    let s = seedFromRaw(rawSeede())
    for (const id of REPRESENTATION_IDS) {
      s = toggleCard(s, id)
      assertToutSurvit(s, `toggle ${id}`)
    }
  })

  it('⭐ réordonner (flèches ET drag) ⇒ les N plafonds survivent', () => {
    let s = seedFromRaw(rawSeede())
    s = moveCard(s, s.cards[2].id, -1)
    assertToutSurvit(s, 'moveCard')
    s = reorderCard(s, s.cards[0].id, 4)
    assertToutSurvit(s, 'reorderCard')
  })

  it('⭐ changer la vue d’ouverture ⇒ les N plafonds survivent', () => {
    const s = seedFromRaw(rawSeede())
    assertToutSurvit(setDefault(s, 'table'), 'setDefault')
  })

  it('⭐ « Tout activer » ⇒ les N plafonds survivent', () => {
    assertToutSurvit(activateAll(seedFromRaw(rawSeede())), 'activateAll')
  })

  it('⭐ appliquer un PRESET ⇒ les N plafonds survivent (un preset curate une composition)', () => {
    // Même raison qu'en 26-11 pour la profondeur : un preset dit *quelles vues existent*, pas
    // jusqu'où on peut zoomer dedans. Réinitialiser au passage ferait perdre un réglage que
    // l'admin n'a pas touché — et il n'aurait aucune raison de le soupçonner.
    const seed = seedFromRaw(rawSeede())
    for (const preset of REPRESENTATION_PRESETS) {
      assertToutSurvit(applyConfig(preset.config, seed.radialDepth, seed.maxZooms), preset.id)
    }
  })

  it('⭐ séquence longue et mêlée (le vrai usage : on ne fait pas UNE mutation)', () => {
    let s = seedFromRaw(rawSeede())
    s = toggleCard(s, 'icicle')
    s = moveCard(s, 'icicle', -1)
    s = setDefault(s, 'table')
    s = activateAll(s)
    s = reorderCard(s, 'radial', 0)
    s = toggleCard(s, 'sunburst')
    assertToutSurvit(s, 'séquence')
  })
})

describe('AC-3 — `setMaxZoom` : une valeur, une représentation, et rien d’autre', () => {
  it('pose une valeur sans toucher aux autres ni à la composition', () => {
    const avant = seedFromRaw(rawSeede())
    const apres = setMaxZoom(avant, 'treemap', 12)
    expect(apres.maxZooms.treemap).toBe(12)
    for (const r of ZOOMABLE_REPRESENTATION_IDS.filter((x) => x !== 'treemap')) {
      expect(apres.maxZooms[r], r).toBe(REGLAGES[r])
    }
    expect(apres.cards).toEqual(avant.cards)
    expect(apres.default).toBe(avant.default)
    expect(apres.radialDepth).toBe(avant.radialDepth)
  })

  it('⭐ « Réinitialiser » (valeur `undefined`) RETIRE la propriété — il ne la fige pas au défaut', () => {
    // D6.5 : la vraie sécurité est la réversibilité VISIBLE. Écrire le défaut au lieu de retirer la
    // clé rendrait le retour arrière indiscernable d'un choix — et figerait ce tenant sur la valeur
    // du jour, y compris si le défaut de code changeait plus tard.
    const s = setMaxZoom(seedFromRaw(rawSeede()), 'treemap', undefined)
    expect(s.maxZooms).not.toHaveProperty('treemap')
    const payload = toStatePayload(s)
    expect(payload).not.toHaveProperty('treemap')
    expect(getMaxZoom(payload, 'treemap')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.treemap)
    // …et les voisines n'ont pas bougé.
    expect(getMaxZoom(payload, 'tree')).toBe(REGLAGES.tree)
  })

  it('⛔ refuse une représentation SANS viewport (le réglage n’existe pas pour elle — D6.1)', () => {
    const s = setMaxZoom(seedFromRaw(rawSeede()), 'table', 12)
    expect(s.maxZooms).not.toHaveProperty('table')
    expect(toStatePayload(s)).not.toHaveProperty('table')
  })
})

describe('AC-7 — instance vierge : aucun bloc émis, zéro ligne DB requise', () => {
  it('un seed vierge produit un payload SANS aucune clé de plafond', () => {
    const payload = toStatePayload(seedFromRaw(undefined))
    expect(readStoredMaxZooms(payload)).toEqual({})
    for (const r of ZOOMABLE_REPRESENTATION_IDS) {
      // ⚠️ `radial` FAIT exception : son bloc est toujours émis depuis 26-11 (`default_depth`), et
      // il doit le rester. Ce qu'on exige ici, c'est qu'il n'y ait pas de `max_zoom` dedans.
      if (r === 'radial') expect(payload.radial).toEqual({ default_depth: 'famille' })
      else expect(payload).not.toHaveProperty(r)
      expect(getMaxZoom(payload, r), r).toBe(DEFAULT_MAX_ZOOM_BY_REPR[r])
    }
  })

  it('⭐ un enregistrement de composition sur une instance vierge n’INVENTE pas de plafond', () => {
    // Sinon le premier « Enregistrer » figerait les défauts du jour en base : un futur ajustement
    // du défaut de code ne toucherait plus jamais ce tenant, sans que personne ne l'ait décidé.
    // Même faute que matérialiser `layers_config.blocks` au premier enregistrement.
    const payload = toStatePayload(toggleCard(seedFromRaw(undefined), 'icicle'))
    expect(readStoredMaxZooms(payload)).toEqual({})
  })
})

describe('AC-6 — seed défensif : une valeur illisible en base ne casse pas l’écran d’admin', () => {
  it.each([
    { treemap: { max_zoom: '12' } },
    { treemap: { max_zoom: null } },
    { treemap: { max_zoom: 400 } },
    { treemap: 'nawak' },
    { treemap: null },
    'pas un objet',
    42,
    null,
  ])('raw = %j ⇒ seed sans throw, plafond au défaut', (raw) => {
    const s = seedFromRaw(raw)
    expect(getMaxZoom(toStatePayload(s), 'treemap')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.treemap)
  })

  /**
   * ⛔⛔ **CODE REVIEW 2026-08-01 — cette assertion verrouillait un VERROUILLAGE d'écran.**
   * La version d'origine exigeait `expect(s.maxZooms.treemap).toBe(400)` : le seed reprenait la
   * valeur illégale (« la valeur stockée est une intention »), `toStatePayload` la ré-émettait, et
   * `reprZoomBlockSchema` la rejetait en 400. Conséquence sur un tenant dont un `max_zoom` a été
   * posé par psql/seed — ou simplement mis hors-bande par un resserrement futur des bornes :
   * **plus aucun enregistrement de `/admin/arbre-vivant` ne passait**, ni composition, ni vue
   * d'ouverture, ni densité de la Couronne, avec un toast rouge générique désignant aucun champ.
   * Et l'écran peignait « Personnalisé (×400) », c'est-à-dire un réglage EN VIGUEUR, pendant que le
   * public voyait le défaut.
   */
  it('⛔ une valeur hors bornes est ÉCARTÉE du seed (pas clampée) — l’écran ne se verrouille pas', () => {
    const s = seedFromRaw({ treemap: { max_zoom: 400 } })
    // Pas de clamp : on ne substitue JAMAIS une borne à la valeur saisie (D5/AC-9). On écarte.
    expect(s.maxZooms).not.toHaveProperty('treemap')
    expect(s.maxZooms.treemap).not.toBe(MAX_ZOOM_CEILING)
    // L'écran montre donc « Standard (par défaut) » — exactement ce que le visiteur obtient.
    expect(getMaxZoom(toStatePayload(s), 'treemap')).toBe(DEFAULT_MAX_ZOOM_BY_REPR.treemap)
  })

  it('⭐ …et le payload qui en sort est ACCEPTÉ par le schéma d’écriture (sinon écran mort)', () => {
    // LE point : c'est ce parse qui rendait 400 pour toute la page. Il doit passer, et la valeur
    // illégale ne doit pas y être.
    const payload = toStatePayload(toggleCard(seedFromRaw({ treemap: { max_zoom: 400 } }), 'icicle'))
    const parsed = ADMIN_SCHEMAS.representations_config.safeParse(payload)
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true)
    expect(payload).not.toHaveProperty('treemap')
  })

  it('⛔ une valeur LÉGALE, elle, survit intacte (la garde borne, elle n’aplatit pas)', () => {
    for (const v of [MAX_ZOOM_FLOOR, 12, MAX_ZOOM_CEILING]) {
      const s = seedFromRaw({ treemap: { max_zoom: v } })
      expect(s.maxZooms.treemap, String(v)).toBe(v)
    }
  })
})
