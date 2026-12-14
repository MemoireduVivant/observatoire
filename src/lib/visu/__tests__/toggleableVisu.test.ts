// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  getActivableVisus,
  getAdminOrder,
  isVisibleByAdmin,
  availableContextsForKey,
  resolveDisponibilite,
  resolveVisibleByDefault,
  resolveVisibleByDefaultCtx,
  EMPTY_VISU_CONFIG,
  type ToggleableVisu,
  type VisuContext,
  type AdminVisuConfig,
} from '../toggleableVisu'
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'
import { FICHE_TOGGLEABLE, TERRITOIRE_TOGGLEABLE } from '@/lib/fiches/registry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { ficheGetAdminOrder } from '../ficheVisibility'
import { aplatirMonde, resolveLayoutConfig } from '@/lib/layoutConfig'

const KINDS = ['chart', 'kpi', 'map', 'table', 'editorial']
const AXES = ['temporal', 'taxonomic', 'geographic', 'none']

/** Les DEUX registres projetés dans le contrat — base des tests paramétriques (AC3). */
const REGISTRIES: Array<[VisuContext, ToggleableVisu[]]> = [
  ['territoire', TERRITOIRE_TOGGLEABLE],
  ['fiche', FICHE_TOGGLEABLE],
]

describe('AC1 — interface ToggleableVisu PROJETÉE par les 2 registres', () => {
  it('les 2 projections sont non vides (territoire + fiche)', () => {
    expect(TERRITOIRE_TOGGLEABLE.length).toBeGreaterThan(0)
    expect(FICHE_TOGGLEABLE.length).toBeGreaterThan(0)
  })

  describe.each(REGISTRIES)('registre %s', (_ctx, registry) => {
    it('chaque entrée porte les 6 champs du contrat avec des types valides', () => {
      for (const v of registry) {
        expect(typeof v.key).toBe('string')
        expect(v.key.length).toBeGreaterThan(0)
        expect(KINDS).toContain(v.kind)
        expect(AXES).toContain(v.axis)
        expect(typeof v.userToggleable).toBe('boolean')
        expect(typeof v.adminControllable).toBe('boolean')
        expect(typeof v.defaultVisible).toBe('boolean')
      }
    })
  })
})

describe('AC3 — invariants paramétriques sur les 2 registres', () => {
  describe.each(REGISTRIES)('registre %s', (_ctx, registry) => {
    it('INV-1 (anti-entrée morte) : userToggleable || adminControllable ∀ entrée', () => {
      for (const v of registry) {
        expect(
          v.userToggleable || v.adminControllable,
          `${v.key} doit être pilotable par au moins un niveau`,
        ).toBe(true)
      }
    })

    it('INV-2 (éditorial) : kind === "editorial" ⟹ !userToggleable', () => {
      for (const v of registry) {
        if (v.kind === 'editorial') {
          expect(v.userToggleable, `${v.key} (éditorial) ne doit jamais être userToggleable`).toBe(
            false,
          )
        }
      }
    })
  })

  it('C2 — getActivableVisus("territoire") ne contient AUCUN kind:"editorial" (les 2 audiences)', () => {
    for (const audience of ['user', 'admin'] as const) {
      for (const v of getActivableVisus('territoire', audience)) {
        expect(v.kind, `${v.key} territoire ne doit pas être éditorial`).not.toBe('editorial')
      }
    }
  })

  describe.each(REGISTRIES)('filtre d\'audience (registre %s)', (ctx, _registry) => {
    it('audience "user" : userToggleable:false ⟹ ABSENT', () => {
      const keys = getActivableVisus(ctx, 'user').map((v) => v.key)
      const everyUserToggleable = getActivableVisus(ctx, 'user').every((v) => v.userToggleable)
      expect(everyUserToggleable).toBe(true)
      // aucune entrée userToggleable:false du registre n'est présente
      for (const v of REGISTRIES.find(([c]) => c === ctx)![1]) {
        if (!v.userToggleable) expect(keys).not.toContain(v.key)
      }
    })

    it('audience "admin" : adminControllable:false ⟹ ABSENT', () => {
      const keys = getActivableVisus(ctx, 'admin').map((v) => v.key)
      const everyAdminControllable = getActivableVisus(ctx, 'admin').every((v) => v.adminControllable)
      expect(everyAdminControllable).toBe(true)
      for (const v of REGISTRIES.find(([c]) => c === ctx)![1]) {
        if (!v.adminControllable) expect(keys).not.toContain(v.key)
      }
    })
  })

  it('cas concret fiche : éditoriaux absents du chipset user ; fiche.especes DÉSORMAIS user+admin (18-26)', () => {
    const userKeys = getActivableVisus('fiche', 'user').map((v) => v.key)
    const adminKeys = getActivableVisus('fiche', 'admin').map((v) => v.key)
    // Éditoriaux : admin-only (jamais dans le chipset).
    expect(userKeys).not.toContain('fiche.apropos')
    expect(adminKeys).toContain('fiche.apropos')
    // Story 18-26 : la table « Espèces de ce taxon » devient userToggleable → chipset user ET admin.
    expect(userKeys).toContain('fiche.especes')
    expect(adminKeys).toContain('fiche.especes')
  })
})

describe('AC1/AC2 (12-2) — isVisibleByAdmin : lecture réelle de adminConfig.hidden', () => {
  it('clé absente / config vide → true (INV-E, comportement actuel)', () => {
    expect(isVisibleByAdmin('fiche.apropos')).toBe(true)
    expect(isVisibleByAdmin("n'importe quoi")).toBe(true)
    expect(isVisibleByAdmin('fiche.kpi', {})).toBe(true)
    expect(isVisibleByAdmin('fiche.kpi', { hidden: {} })).toBe(true)
  })

  it('hidden[key] === true → false (masquage admin réel)', () => {
    expect(isVisibleByAdmin('fiche.kpi', { hidden: { 'fiche.kpi': true } })).toBe(false)
  })

  it('hidden[key] === false ou absent du Record → true (seul `true` masque)', () => {
    expect(isVisibleByAdmin('fiche.kpi', { hidden: { 'fiche.kpi': false } })).toBe(true)
    expect(isVisibleByAdmin('fiche.kpi', { hidden: { 'fiche.pheno': true } })).toBe(true)
  })

  it('config PARTIELLE (une surface configurée, l\'autre non) → défaut true pour la non configurée', () => {
    // hidden ne porte que des clés fiche.* → les clés territoire nues restent visibles
    const cfg = { hidden: { 'fiche.kpi': true } }
    expect(isVisibleByAdmin('especes-par-groupe', cfg)).toBe(true) // clé territoire nue
    expect(isVisibleByAdmin('fiche.pheno', cfg)).toBe(true)
  })

  it('getActivableVisus compose le hidden réel (la visu masquée disparaît de l\'ensemble admin)', () => {
    // sans config : tout le registre (toutes adminControllable, aucune masquée)
    expect(getActivableVisus('territoire', 'admin').map((v) => v.key)).toEqual(
      TERRITOIRE_TOGGLEABLE.map((v) => v.key),
    )
    // avec un masquage fiche : la clé masquée sort de getActivableVisus('fiche', 'admin')
    const adminKeys = getActivableVisus('fiche', 'admin', { hidden: { 'fiche.kpi': true } }).map(
      (v) => v.key,
    )
    expect(adminKeys).not.toContain('fiche.kpi')
    expect(adminKeys).toContain('fiche.map')
  })
})

describe('AC1/AC2bis (12-2) — getAdminOrder : réordonnancement réel + fallbacks', () => {
  it('config absente → ordre statique du registre (clés adminControllable du contexte)', () => {
    expect(getAdminOrder('territoire')).toEqual(
      getActivableVisus('territoire', 'admin').map((v) => v.key),
    )
    expect(getAdminOrder('fiche')).toEqual(getActivableVisus('fiche', 'admin').map((v) => v.key))
  })

  it('AC2 — non-régression dure : getAdminOrder("territoire", EMPTY) === ORIGINAL_ORDER (compat ?stats=)', () => {
    expect(getAdminOrder('territoire', EMPTY_VISU_CONFIG)).toEqual(STATS_REGISTRY.map((s) => s.key))
    expect(getAdminOrder('territoire')).toEqual(STATS_REGISTRY.map((s) => s.key))
  })

  // Story `backlog-sommaire-10` (AC6) : les trois tests qui prouvaient le réordonnancement par
  // `order.fiche` (ordre custom en tête, entrées inconnues ignorées, config partielle) sont réécrits
  // contre le layout. Le levier « réordonner » du contrat C8 a déménagé dans `layout_config`
  // (ADR-SOMMAIRE-01) : `getAdminOrder` ne lit plus `order`, et ce qui réordonne la fiche est
  // l'ordre aplati du monde `espece`, reçu par `ficheGetAdminOrder`.
  it('un `order` stocké ne déplace plus rien : getAdminOrder rend l’ordre statique', () => {
    const staticFiche = getActivableVisus('fiche', 'admin').map((v) => v.key)
    const cfg: AdminVisuConfigHistorique = { order: { fiche: ['fiche.map', 'fiche.statutsDetail'], territoire: ['carte'] } }
    expect(getAdminOrder('fiche', cfg)).toEqual(staticFiche)
    expect(getAdminOrder('territoire', cfg)).toEqual(STATS_REGISTRY.map((s) => s.key))
  })

  it('réordonner passe par layout_config : clés rangées en tête, le reste après, sans perte ni doublon', () => {
    const custom = ['fiche.map', 'fiche.statutsDetail']
    const stored = { version: 1, mondes: { espece: { blocs: custom.map((cle) => ({ type: 'stat', cle })) } } }
    const ordre = aplatirMonde(resolveLayoutConfig('espece', stored, { stats_config: [], visu_config: {} }))
    const result = ficheGetAdminOrder('espece', {}, ordre)
    expect(result.slice(0, 2)).toEqual(custom)
    expect([...result].sort()).toEqual([...ficheGetAdminOrder('espece', {}, [])].sort())
    expect(new Set(result).size).toBe(result.length)
  })

  it('une clé inconnue dans l’ordre reçu est ignorée sans crash : l’ordre trie le catalogue, il ne le construit pas', () => {
    const result = ficheGetAdminOrder('espece', {}, ['fiche.kpi', 'cle.inexistante', 'autre.fantome'])
    expect(result).not.toContain('cle.inexistante')
    expect(result).not.toContain('autre.fantome')
    expect(result[0]).toBe('fiche.kpi')
  })

  it('une visu masquée (hidden) disparaît AUSSI de l\'ordre admin', () => {
    const result = getAdminOrder('fiche', { hidden: { 'fiche.kpi': true } })
    expect(result).not.toContain('fiche.kpi')
  })
})

describe('W-4 (12-2) — disjonction des espaces de clés territoire / fiche', () => {
  it('aucune clé commune entre les 2 projections (le `hidden` plat namespacé est sûr)', () => {
    const territoireKeys = new Set(TERRITOIRE_TOGGLEABLE.map((v) => v.key))
    const ficheKeys = FICHE_TOGGLEABLE.map((v) => v.key)
    for (const k of ficheKeys) {
      expect(territoireKeys.has(k), `collision de clé : ${k}`).toBe(false)
    }
  })

  it('toutes les clés fiche sont préfixées `fiche.` (namespace), aucune clé territoire ne l\'est', () => {
    for (const v of FICHE_TOGGLEABLE) expect(v.key.startsWith('fiche.')).toBe(true)
    for (const v of TERRITOIRE_TOGGLEABLE) expect(v.key.startsWith('fiche.')).toBe(false)
  })
})

describe('AC4 — gardes durs reconduits', () => {
  const SOURCE = readFileSync(
    resolve(process.cwd(), 'src/lib/visu/toggleableVisu.ts'),
    'utf8',
  )

  it('AUCUN import de store dans le contrat (convergence par contrat, jamais par store)', () => {
    const importLines = SOURCE.split('\n').filter((l) => /^\s*import\b/.test(l))
    for (const line of importLines) {
      expect(line, `import interdit : ${line}`).not.toMatch(/useAppStore|ficheStore|\/store\b/)
    }
  })

  it('AUCUN import db/vm (12-2) : le contrat reste importable côté client (`use client`)', () => {
    const importLines = SOURCE.split('\n').filter((l) => /^\s*import\b/.test(l))
    for (const line of importLines) {
      expect(line, `import serveur interdit côté contrat : ${line}`).not.toMatch(
        /@\/lib\/db|dbSchema|\bvm\b|pg\b/,
      )
    }
  })

  it('n\'expose ni n\'utilise setFilter (mutateur de filtre)', () => {
    expect(SOURCE).not.toMatch(/\bsetFilter\b/)
  })

  it('ORIGINAL_ORDER territoire INCHANGÉ : la projection préserve l\'ordre de STATS_REGISTRY', () => {
    expect(TERRITOIRE_TOGGLEABLE.map((v) => v.key)).toEqual(STATS_REGISTRY.map((s) => s.key))
  })
})

// ─── Capability à 2 étages (story 16-4, AC3/AC5) ─────────────────────────────

describe('availableContextsForKey (16-4, AC3) — résolveur de capability UNIQUE', () => {
  it('clé territoire connue → StatDefinition.availableContexts', () => {
    // listesRouges = taxon-only (A.5), kpiCards = bi-contexte, treeTaxo = écartée
    // (story 18-55 : `pieGroupes` n'est plus écartée — passée à ['taxon'] ; `treeTaxo` reste []).
    expect(availableContextsForKey('listesRouges')).toEqual(['taxon'])
    expect([...availableContextsForKey('kpiCards')].sort()).toEqual(['espece', 'taxon'])
    expect(availableContextsForKey('treeTaxo')).toEqual([])
  })

  it('clé fiche.* → FicheVisuEntry.contexts ∩ {espece, taxon}', () => {
    expect(availableContextsForKey('fiche.statutsDetail')).toEqual(['espece'])
    expect(availableContextsForKey('fiche.especes')).toEqual(['taxon'])
    expect([...availableContextsForKey('fiche.kpi')].sort()).toEqual(['espece', 'taxon'])
  })

  it('clé inconnue (territoire ou fiche.*) → []', () => {
    expect(availableContextsForKey('clef-bidon')).toEqual([])
    expect(availableContextsForKey('fiche.inexistante')).toEqual([])
  })
})

describe('resolveDisponibilite (16-4, AC5) — défaut clampé + tolérance legacy', () => {
  it('config absente → "both" clampé à la capability (pas de throw)', () => {
    // legacy JSONB {hidden, order} → disponibilité résolue = capability
    expect(resolveDisponibilite('fiche.kpi', { hidden: { x: true } })).toBe('both')
    expect(resolveDisponibilite('fiche.statutsDetail')).toBe('espece') // capability ['espece']
    expect(resolveDisponibilite('fiche.especes')).toBe('taxon') // capability ['taxon']
  })

  it('override in-capability respecté', () => {
    expect(resolveDisponibilite('fiche.kpi', { disponibilite: { 'fiche.kpi': 'taxon' } })).toBe('taxon')
  })

  it('override "both" sur stat taxon-only → CLAMPÉ à "taxon" (défense lecture, double le writer)', () => {
    expect(resolveDisponibilite('fiche.especes', { disponibilite: { 'fiche.especes': 'both' } })).toBe('taxon')
  })

  it('override "espece" hors-capability (legacy) → retombe sur la capability sans throw', () => {
    expect(resolveDisponibilite('fiche.especes', { disponibilite: { 'fiche.especes': 'espece' } })).toBe('taxon')
  })

  it('capability vide → "both" dégénéré, jamais de throw', () => {
    // story 18-55 : `pieGroupes` n'est plus écartée — `treeTaxo` reste la stat de capability vide.
    expect(resolveDisponibilite('treeTaxo', { disponibilite: { treeTaxo: 'both' } })).toBe('both')
  })
})

describe('resolveVisibleByDefault (16-4, AC5)', () => {
  it('override présent → valeur admin ; absent → registryDefault', () => {
    expect(resolveVisibleByDefault('fiche.kpi', { visible_by_default: { 'fiche.kpi': false } }, true)).toBe(false)
    expect(resolveVisibleByDefault('fiche.kpi', {}, true)).toBe(true)
    expect(resolveVisibleByDefault('fiche.kpi', EMPTY_VISU_CONFIG, false)).toBe(false)
  })
})

describe('resolveVisibleByDefaultCtx (18-22, AC1) — défaut visible PAR CONTEXTE', () => {
  it('override absent → curatedDefault du contexte (INV-E)', () => {
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', {}, false)).toBe(false)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'taxon', {}, true)).toBe(true)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', EMPTY_VISU_CONFIG, true)).toBe(true)
  })

  it('legacy boolean true → "both" (visible sur les 2 contextes, rétro-compat)', () => {
    const cfg = { visible_by_default: { radialBarPheno: true } }
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', cfg, false)).toBe(true)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'taxon', cfg, false)).toBe(true)
  })

  it('legacy boolean false → "none" (masqué partout, écrase la curation)', () => {
    const cfg = { visible_by_default: { radialBarPheno: false } }
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', cfg, true)).toBe(false)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'taxon', cfg, true)).toBe(false)
  })

  it('enum "espece" → vrai espèce / faux taxon (écrase la curation taxon)', () => {
    const cfg: AdminVisuConfig = { visible_by_default: { radialBarPheno: 'espece' } }
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', cfg, false)).toBe(true)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'taxon', cfg, true)).toBe(false)
  })

  it('enum "taxon" → faux espèce / vrai taxon', () => {
    const cfg: AdminVisuConfig = { visible_by_default: { calendarObs: 'taxon' } }
    expect(resolveVisibleByDefaultCtx('calendarObs', 'espece', cfg, true)).toBe(false)
    expect(resolveVisibleByDefaultCtx('calendarObs', 'taxon', cfg, false)).toBe(true)
  })

  it('enum "both" → vrai partout ; "none" → faux partout', () => {
    const both: AdminVisuConfig = { visible_by_default: { radialBarPheno: 'both' } }
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', both, false)).toBe(true)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'taxon', both, false)).toBe(true)
    const none: AdminVisuConfig = { visible_by_default: { radialBarPheno: 'none' } }
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'espece', none, true)).toBe(false)
    expect(resolveVisibleByDefaultCtx('radialBarPheno', 'taxon', none, true)).toBe(false)
  })
})
