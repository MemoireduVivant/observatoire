// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-15 — **la SOURCE du plafond de zoom : `representations_config.{repr}.max_zoom`.**
 *
 * Ce fichier couvre la seule chose que 26-15 ajoute au noyau de 26-14 : la lecture d'une valeur
 * brute d'`admin_config`. Le noyau lui-même (`resolveMaxZoom`, `maxScaleFor`, l'unité relative au
 * fit) reste couvert par `zoomLimits.test.ts`, **inchangé** — AC-1.
 *
 * ⚠️ **Ces preuves sont UNITAIRES parce qu'elles ne peuvent pas être autre chose** (D7). Le serveur
 * Playwright tourne sans base de données : il ne voit que la branche « défauts ». Un E2E vert sur
 * `/admin/arbre-vivant` ne dirait donc **rien** de ce réglage — même précédent que le shim
 * `share_menu` et `default_world`, tous deux documentés dans docs/admin-config/ comme *« dont la seule
 * preuve est unitaire »*.
 */
import { describe, it, expect } from 'vitest'
import { REPRESENTATION_IDS, type RepresentationId } from '@/lib/representationsCatalog'
import {
  DEFAULT_MAX_ZOOM_BY_REPR,
  MAX_ZOOM_CEILING,
  MAX_ZOOM_FLOOR,
  MAX_ZOOM_PRESETS_BY_REPR,
  MAX_ZOOM_PRESET_IDS,
  MAX_ZOOM_PRESET_LABEL,
  ZOOMABLE_REPRESENTATION_IDS,
  getMaxZoom,
  isZoomableRepresentation,
  readStoredMaxZooms,
} from '@/lib/especes/zoomLimits'

describe('AC-2 — la table des représentations RÉGLABLES', () => {
  it('couvre exactement les 5 surfaces à viewport zoomable (ni le Tableau, ni la Galaxie)', () => {
    expect([...ZOOMABLE_REPRESENTATION_IDS].sort()).toEqual([
      'icicle',
      'radial',
      'sunburst',
      'tree',
      'treemap',
    ])
    // …et chacune est un id du catalogue, pas une chaîne inventée (D6.1 : afficher un réglage
    // inapplicable est la première source de confusion — encore faut-il que la liste soit vraie).
    for (const id of ZOOMABLE_REPRESENTATION_IDS) expect(REPRESENTATION_IDS).toContain(id)
    expect(isZoomableRepresentation('table')).toBe(false)
    expect(isZoomableRepresentation('galaxie')).toBe(false)
    expect(isZoomableRepresentation('trapèze' as RepresentationId)).toBe(false)
  })
})

describe('AC-1/AC-2 — `readStoredMaxZooms` lit la clé, et rien d’autre', () => {
  it('extrait la valeur posée sous `{repr}.max_zoom`', () => {
    const raw = { available: ['tree'], default: 'tree', tree: { max_zoom: 12 }, treemap: { max_zoom: 4 } }
    expect(readStoredMaxZooms(raw)).toEqual({ tree: 12, treemap: 4 })
  })

  it('⭐ cohabite avec `radial.default_depth` (26-11) SOUS LA MÊME CLÉ, sans le lire ni le perdre', () => {
    const raw = { radial: { default_depth: 'ordre', max_zoom: 16 } }
    expect(readStoredMaxZooms(raw)).toEqual({ radial: 16 })
  })

  it('ignore les blocs des représentations NON zoomables (aucun réglage pour Tableau/Galaxie)', () => {
    const raw = { table: { max_zoom: 8 }, galaxie: { max_zoom: 8 } }
    expect(readStoredMaxZooms(raw)).toEqual({})
  })

  it('n’invente jamais d’entrée : instance vierge ⇒ objet VIDE (≠ objet rempli de défauts)', () => {
    // ⚠️ Distinction structurante pour l'écran admin (D6.2) : « rien de posé » doit rester
    // discernable de « posé à la valeur du défaut », sinon le défaut ne se LIT plus comme un défaut.
    for (const vide of [undefined, null, {}, { available: ['tree'], default: 'tree' }]) {
      expect(readStoredMaxZooms(vide)).toEqual({})
    }
  })
})

describe('AC-6 — fail-open sur le STATU QUO : jamais 0, jamais l’infini, jamais le permissif', () => {
  const repr: RepresentationId = 'treemap'
  const defaut = DEFAULT_MAX_ZOOM_BY_REPR[repr]

  it('clé absente / DB muette (42P01 ⇒ `getAdminConfig` rend le défaut) ⇒ défaut de la repr', () => {
    for (const vide of [undefined, null, {}]) {
      expect(getMaxZoom(vide, repr)).toBe(defaut)
    }
  })

  it('JSON illisible (chaîne, tableau, nombre, booléen à la place de l’objet) ⇒ défaut', () => {
    for (const pourri of ['{"treemap"', 42, true, [], () => 8]) {
      expect(getMaxZoom(pourri, repr), String(pourri)).toBe(defaut)
    }
  })

  it('bloc de repr illisible ⇒ défaut (et surtout : pas de throw)', () => {
    for (const pourri of ['x', 3, null, [], true]) {
      expect(getMaxZoom({ treemap: pourri }, repr), String(pourri)).toBe(defaut)
    }
  })

  it('valeur non numérique ou non finie (`"8"`, `NaN`, `Infinity`) ⇒ défaut', () => {
    // ⚠️ `NaN` est testé explicitement : il traverse n'importe quelle garde écrite en inégalités.
    for (const pourri of ['8', NaN, Infinity, -Infinity, null, {}]) {
      expect(getMaxZoom({ treemap: { max_zoom: pourri } }, repr), String(pourri)).toBe(defaut)
    }
  })

  it('⭐ valeur HORS BORNES ⇒ défaut, JAMAIS un clamp sur la borne la plus proche (AC-9)', () => {
    // Le test n'a de sens que si le défaut n'est ni le plancher ni le plafond — sans quoi « clampé »
    // et « rejeté » rendraient le même nombre et l'assertion serait vide de contenu.
    expect(defaut).not.toBe(MAX_ZOOM_FLOOR)
    expect(defaut).not.toBe(MAX_ZOOM_CEILING)
    for (const hors of [-1, 0, 1, MAX_ZOOM_FLOOR - 0.5, MAX_ZOOM_CEILING + 1, 400]) {
      expect(getMaxZoom({ treemap: { max_zoom: hors } }, repr), `${hors} clampé au lieu d’être rejeté`).toBe(defaut)
    }
  })

  it('valeur légale ⇒ elle est servie telle quelle, y compris aux bornes', () => {
    expect(getMaxZoom({ treemap: { max_zoom: 12 } }, repr)).toBe(12)
    expect(getMaxZoom({ treemap: { max_zoom: MAX_ZOOM_FLOOR } }, repr)).toBe(MAX_ZOOM_FLOOR)
    expect(getMaxZoom({ treemap: { max_zoom: MAX_ZOOM_CEILING } }, repr)).toBe(MAX_ZOOM_CEILING)
  })

  it('⭐ le réglage d’une repr n’affecte AUCUNE autre (N valeurs indépendantes, D2)', () => {
    const raw = { tree: { max_zoom: MAX_ZOOM_CEILING } }
    expect(getMaxZoom(raw, 'tree')).toBe(MAX_ZOOM_CEILING)
    for (const autre of ZOOMABLE_REPRESENTATION_IDS.filter((r) => r !== 'tree')) {
      expect(getMaxZoom(raw, autre), autre).toBe(DEFAULT_MAX_ZOOM_BY_REPR[autre])
    }
  })
})

describe('AC-7 — instance vierge : comportement BYTE-IDENTIQUE à 26-14', () => {
  it('sans aucune ligne `admin_config`, chaque repr rend exactement son défaut de 26-14', () => {
    for (const id of REPRESENTATION_IDS) {
      expect(getMaxZoom(undefined, id), id).toBe(DEFAULT_MAX_ZOOM_BY_REPR[id])
    }
  })
})

describe('AC-10 — paliers nommés par INTENTION (D6.3)', () => {
  it('trois paliers, nommés, dans l’ordre croissant d’intention', () => {
    expect(MAX_ZOOM_PRESET_IDS).toEqual(['apercu', 'standard', 'exploration'])
    for (const p of MAX_ZOOM_PRESET_IDS) expect(MAX_ZOOM_PRESET_LABEL[p]).toBeTruthy()
  })

  it('⭐ chaque repr zoomable a ses TROIS paliers, tous dans les bornes dures', () => {
    for (const id of ZOOMABLE_REPRESENTATION_IDS) {
      const paliers = MAX_ZOOM_PRESETS_BY_REPR[id]
      for (const p of MAX_ZOOM_PRESET_IDS) {
        expect(paliers[p], `${id}.${p}`).toBeGreaterThanOrEqual(MAX_ZOOM_FLOOR)
        expect(paliers[p], `${id}.${p}`).toBeLessThanOrEqual(MAX_ZOOM_CEILING)
        // Un palier hors bornes serait rejeté par le résolveur : l'écran proposerait un choix qui
        // ne s'applique jamais — le pire des trois échecs muets de cette story.
        expect(getMaxZoom({ [id]: { max_zoom: paliers[p] } }, id), `${id}.${p}`).toBe(paliers[p])
      }
      expect(paliers.apercu, id).toBeLessThan(paliers.standard)
      expect(paliers.standard, id).toBeLessThan(paliers.exploration)
    }
  })

  it('⭐ le palier « Standard » EST le défaut de la repr — sinon le défaut ne se lit plus comme tel', () => {
    // D6.2 : l'admin qui n'a jamais rien touché lit « Zoom maximal : Standard ». Si `standard`
    // divergeait du défaut, cette phrase serait un mensonge, et personne ne le verrait.
    for (const id of ZOOMABLE_REPRESENTATION_IDS) {
      expect(MAX_ZOOM_PRESETS_BY_REPR[id].standard, id).toBe(DEFAULT_MAX_ZOOM_BY_REPR[id])
    }
  })
})
