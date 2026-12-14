// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Équivalence PURE de la dérivation historique de `resolveLayoutConfig` : sans ligne
 * `layout_config`, l'ordre dérivé de `stats_config[].order` et de `visu_config.order.fiche` est
 * celui que les pages rendaient avant la bascule.
 *
 * ⛔ **L'oracle est une copie figée, jamais le code vivant.** Après la bascule des lecteurs, les
 * fonctions vivantes liront `layout_config` : la dérivation se comparerait à elle-même et le test
 * passerait sur n'importe quelle régression. Chaque copie porte son SHA, son fichier et ses lignes.
 * Ce qui reste vivant dans l'oracle est de la DONNÉE (le registre, `ficheReadingOrder`, l'appartenance
 * d'une clé au catalogue rendable), jamais un algorithme d'ordre.
 *
 * Sans store ni rendu. Le bout en bout (store, fonctions de fiche, `?stats=`) se prouve à la bascule
 * de chaque monde.
 *
 * Doc : `docs/admin-config/layout-config.md`, § « La dérivation historique ».
 */
import { describe, it, expect } from 'vitest'
import { resolveLayoutConfig, aplatirMonde } from '@/lib/layoutConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_PROMOTED_KEYS, ficheReadingOrder } from '@/lib/fiches/registry'
import { getActivableVisus } from '@/lib/visu/toggleableVisu'
import { ficheRenderableVisus } from '@/lib/visu/ficheVisibility'
import type { AdminVisuConfigHistorique, StatsConfigItemHistorique } from '@/test/ordreHistorique'
import type { FicheContext } from '@/lib/fiches/types'
import { TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

// ─── Oracles figés ───────────────────────────────────────────────────────────

/**
 * COPIE FIGÉE, SHA 4ed7821b, `src/store/slices/adminSlice.ts:102-130` (ordre de `statsOrder`
 * posé par `initFromAdminConfig`), et l'état initial `src/store/slices/statsSlice.ts:34` pour
 * l'early return d'une `stats_config` vide. Identique au HEAD du 2026-10-18.
 */
function oracleStatsOrderTerritoire(statsConfig: readonly StatsConfigItemHistorique[]): string[] {
  if (statsConfig.length === 0) return STATS_REGISTRY.filter((s) => s.defaultVisible).map((s) => s.key)
  const enabledStats = statsConfig.filter((s) => s.enabled)
  const savedKeys = new Set(statsConfig.map((s) => s.key))
  const newStatsOrder = enabledStats
    .filter((s) => s.visible_by_default)
    .sort((a, b) => (a.order as number) - (b.order as number))
    .map((s) => s.key)
  const newRegistryDefaults = STATS_REGISTRY.filter((s) => !savedKeys.has(s.key) && s.defaultVisible).map((s) => s.key)
  newStatsOrder.push(...newRegistryDefaults)
  return newStatsOrder
}

/**
 * COPIE FIGÉE, SHA 4ed7821b, `src/app/admin/_graphiques/StatistiquesPanel.tsx:113-137`
 * (`mergeStatsWithRegistry`), réduite à la suite des clés : l'ordre que l'écran affiche.
 */
function oracleOrdreEcran(saved: readonly StatsConfigItemHistorique[]): string[] {
  if (saved.length === 0) return STATS_REGISTRY.map((s) => s.key)
  const savedKeys = new Set(saved.map((s) => s.key))
  const nouvelles = STATS_REGISTRY.filter((s) => !savedKeys.has(s.key))
  return [...saved.map((s) => s.key), ...nouvelles.map((s) => s.key)]
}

/**
 * COPIE FIGÉE, SHA 4ed7821b, `src/lib/visu/toggleableVisu.ts:222-237` (`getAdminOrder`), qui
 * ordonne l'entrée native du catalogue fiche. `staticKeys` est l'appartenance vivante.
 */
function oracleGetAdminOrder(staticKeys: string[], cfg: AdminVisuConfigHistorique, context: 'fiche'): string[] {
  const customOrder = cfg.order?.[context]
  if (!customOrder) return staticKeys
  const staticSet = new Set(staticKeys)
  const ordered = customOrder.filter((k) => staticSet.has(k))
  const orderedSet = new Set(ordered)
  const appended = staticKeys.filter((k) => !orderedSet.has(k))
  return [...ordered, ...appended]
}

/** COPIE FIGÉE, SHA 4ed7821b, `src/lib/visu/ficheVisibility.ts:489-502` (`orderFicheCatalog`). */
function oracleOrderFicheCatalog(keys: string[], cfg: AdminVisuConfigHistorique): string[] {
  const custom = cfg.order?.fiche
  if (!custom) {
    return [...keys].sort((a, b) => ficheReadingOrder(a) - ficheReadingOrder(b))
  }
  const idx = new Map(custom.map((k, i) => [k, i] as const))
  return [...keys].sort((a, b) => {
    const ai = idx.get(a)
    const bi = idx.get(b)
    if (ai != null && bi != null) return ai - bi
    if (ai != null) return -1
    if (bi != null) return 1
    return ficheReadingOrder(a) - ficheReadingOrder(b)
  })
}

/**
 * L'ordre de la fiche avant la bascule : `[...natives, ...promues]` trié par `orderFicheCatalog`,
 * puis restreint aux clés rendables (tri stable par clé, donc filtrer avant ou après donne le même
 * ordre relatif).
 */
function oracleOrdreFiche(cfg: AdminVisuConfigHistorique, rendables: ReadonlySet<string>): string[] {
  const natives = oracleGetAdminOrder(getActivableVisus('fiche', 'admin', cfg).map((v) => v.key), cfg, 'fiche')
  return oracleOrderFicheCatalog([...natives, ...FICHE_PROMOTED_KEYS], cfg).filter((k) => rendables.has(k))
}

// ─── La dérivation, lue comme les pages la liront ────────────────────────────

const REGISTRE = new Set(STATS_REGISTRY.map((s) => s.key))
const DEFAUT_VISIBLE = new Map(STATS_REGISTRY.map((s) => [s.key as string, s.defaultVisible]))

function deriveTerritoire(statsConfig: unknown): readonly string[] {
  return aplatirMonde(resolveLayoutConfig('territoire', undefined, { stats_config: statsConfig, visu_config: undefined }))
}

/** Le filtre de `adminSlice.ts:124-133` appliqué à l'ordre dérivé : activée et visible, ou absente et visible par défaut. */
function filtreCommeLeStore(cles: readonly string[], statsConfig: readonly StatsConfigItemHistorique[]): string[] {
  const parCle = new Map(statsConfig.map((s) => [s.key, s]))
  return cles.filter((k) => {
    const s = parCle.get(k)
    return s ? s.enabled && s.visible_by_default : DEFAUT_VISIBLE.get(k) === true
  })
}

function deriveEspece(visuConfig: unknown): readonly string[] {
  return aplatirMonde(resolveLayoutConfig('espece', undefined, { stats_config: undefined, visu_config: visuConfig }))
}

// ─── Corpus ──────────────────────────────────────────────────────────────────

const CLES = STATS_REGISTRY.map((s) => s.key as string)
const item = (key: string, order: number, over: Partial<StatsConfigItemHistorique> = {}): StatsConfigItemHistorique => ({
  key,
  label: key,
  enabled: true,
  visible_by_default: DEFAUT_VISIBLE.get(key) ?? true,
  order,
  ...over,
})

/** Le corpus territoire. Sans `order` non numérique ni clé dupliquée : voir les exclusions. */
const CORPUS_TERRITOIRE: Record<string, StatsConfigItemHistorique[]> = {
  vide: [],
  ordonne: CLES.map((k, i) => item(k, i)),
  melange: CLES.map((k, i) => item(k, (i * 7) % CLES.length)).reverse(),
  'order ex aequo': CLES.map((k, i) => item(k, Math.floor(i / 3))),
  'enabled: false': CLES.map((k, i) => item(k, CLES.length - i, { enabled: i % 4 !== 0 })),
  'visible_by_default: false': CLES.map((k, i) => item(k, i, { visible_by_default: i % 3 === 0 })),
  'stats absentes': CLES.filter((_, i) => i % 2 === 0).map((k, i) => item(k, 100 - i)),
  'clé morte': [item('cleMorteRetireeDuRegistre', 0, { visible_by_default: true }), ...CLES.slice(0, 10).map((k, i) => item(k, 10 - i))],
}

const FICHE_CATALOGUE = getActivableVisus('fiche', 'admin').map((v) => v.key)
const CORPUS_ESPECE: Record<string, AdminVisuConfigHistorique> = {
  'order.fiche absent': {},
  complet: { order: { fiche: [...FICHE_CATALOGUE, ...FICHE_PROMOTED_KEYS].reverse() } },
  partiel: { order: { fiche: [FICHE_PROMOTED_KEYS[5], FICHE_CATALOGUE[2], FICHE_PROMOTED_KEYS[0], FICHE_CATALOGUE[0]] } },
  'clés inconnues': { order: { fiche: ['cleInconnue', FICHE_PROMOTED_KEYS[3], 'fiche.inexistante', FICHE_CATALOGUE[1]] } },
}

const CAS_FICHE: { context: FicheContext; rang: TaxonRangSupra | null }[] = [
  { context: 'espece', rang: null },
  { context: 'taxon', rang: null },
  ...TAXON_RANGS_SUPRA.map((rang) => ({ context: 'taxon' as const, rang })),
]

// ─── Territoire ──────────────────────────────────────────────────────────────

describe('dérivation territoire : même ordre que `statsOrder` avant la bascule', () => {
  for (const [nom, statsConfig] of Object.entries(CORPUS_TERRITOIRE)) {
    it(`corpus « ${nom} »`, () => {
      const derive = filtreCommeLeStore(deriveTerritoire(statsConfig), statsConfig)
      // Comparaison sur les clés du registre : la dérivation écarte une clé morte, le store la rendait.
      const oracle = oracleStatsOrderTerritoire(statsConfig).filter((k) => REGISTRE.has(k))
      expect(derive).toEqual(oracle)
    })
  }

  it('écart nommé : une clé morte, rendue par le store, est écartée par la dérivation', () => {
    const statsConfig = CORPUS_TERRITOIRE['clé morte']
    expect(oracleStatsOrderTerritoire(statsConfig)).toContain('cleMorteRetireeDuRegistre')
    expect(deriveTerritoire(statsConfig)).not.toContain('cleMorteRetireeDuRegistre')
  })

  it('l’écran : sur le corpus qu’il écrit (`order: i` dans l’ordre du tableau), la dérivation rend son ordre', () => {
    const ecrit = [...CLES].reverse().slice(0, 20).map((k, i) => item(k, i))
    expect(deriveTerritoire(ecrit)).toEqual(oracleOrdreEcran(ecrit))
  })

  it('l’écran, exclu par écrit : une valeur posée en `psql` sépare l’écran de la page publique, la référence est la page', () => {
    // L'écran garde l'ordre du tableau, la page publique trie par `order` : la dérivation suit la page.
    const psql = CLES.map((k, i) => item(k, CLES.length - i))
    expect(deriveTerritoire(psql)).not.toEqual(oracleOrdreEcran(psql))
    expect(filtreCommeLeStore(deriveTerritoire(psql), psql)).toEqual(oracleStatsOrderTerritoire(psql))
  })
})

// ─── Espèce ──────────────────────────────────────────────────────────────────

describe('dérivation espèce : même ordre relatif que la fiche avant la bascule', () => {
  for (const [nom, cfg] of Object.entries(CORPUS_ESPECE)) {
    for (const { context, rang } of CAS_FICHE) {
      it(`corpus « ${nom} », ${context}${rang ? `, rang ${rang}` : ''}`, () => {
        const rendables = new Set(ficheRenderableVisus(context, cfg, ordreHistoriqueFiche(cfg), rang))
        const derive = deriveEspece(cfg).filter((k) => rendables.has(k))
        // Aucune clé rendable ne manque à la dérivation.
        expect(derive).toHaveLength(rendables.size)
        expect(derive).toEqual(oracleOrdreFiche(cfg, rendables))
      })
    }
  }

  describe('ex aequo de `FICHE_PLACEMENT`, sans `order.fiche`', () => {
    const EX_AEQUO = [
      ['effortRichesse', 'decouvertesAnnuelles'],
      ['funnelFraicheur', 'topEspeces'],
      ['evolutionGroupes', 'scatterRichesse'],
    ] as const

    it('les paires sont bien ex aequo dans le registre (sinon ce bloc ne prouve rien)', () => {
      for (const [a, b] of EX_AEQUO) expect(ficheReadingOrder(a)).toBe(ficheReadingOrder(b))
    })

    let pairesVues = 0
    for (const { context, rang } of CAS_FICHE) {
      it(`${context}${rang ? `, rang ${rang}` : ''} : chaque paire garde l’ordre relatif de l’oracle`, () => {
        const rendables = new Set(ficheRenderableVisus(context, {}, [], rang))
        const derive = deriveEspece({}).filter((k) => rendables.has(k))
        const oracle = oracleOrdreFiche({}, rendables)
        for (const [a, b] of EX_AEQUO) {
          if (!rendables.has(a) || !rendables.has(b)) continue
          pairesVues++
          expect(derive.indexOf(a) < derive.indexOf(b)).toBe(oracle.indexOf(a) < oracle.indexOf(b))
        }
      })
    }

    it('au moins une paire ex aequo est rendue dans les cas parcourus', () => {
      expect(pairesVues).toBeGreaterThan(0)
    })
  })
})

// ─── Exclusions ──────────────────────────────────────────────────────────────

describe('exclusions de l’équivalence, chacune avec sa raison', () => {
  it('`order` non numérique : le tri du store rend `NaN`, ordre non spécifié ; la dérivation range l’entrée en fin, à son indice', () => {
    const statsConfig = [item(CLES[0], 0), { ...item(CLES[1], 0), order: 'x' as unknown as number }, item(CLES[2], 1)]
    expect(deriveTerritoire(statsConfig).slice(0, 3)).toEqual([CLES[0], CLES[2], CLES[1]])
    expect(Object.values(CORPUS_TERRITOIRE).flat().every((s) => typeof s.order === 'number')).toBe(true)
  })

  it('clé dupliquée dans `stats_config` : le store la rend deux fois, la dérivation une fois', () => {
    const statsConfig = [item(CLES[0], 0), item(CLES[1], 1), item(CLES[0], 2)]
    expect(oracleStatsOrderTerritoire(statsConfig).filter((k) => k === CLES[0])).toHaveLength(2)
    expect(deriveTerritoire(statsConfig).filter((k) => k === CLES[0])).toHaveLength(1)
    for (const corpus of Object.values(CORPUS_TERRITOIRE)) {
      expect(new Set(corpus.map((s) => s.key)).size).toBe(corpus.length)
    }
  })

  it('doublon dans `order.fiche` : la dernière occurrence gagne aujourd’hui (`new Map`), la dérivation en hérite ; un layout réglé garderait la première', () => {
    const [a, b] = FICHE_PROMOTED_KEYS
    const cfg: AdminVisuConfigHistorique = { order: { fiche: [a, b, a] } }
    const derive = deriveEspece(cfg)
    expect(derive.indexOf(b)).toBeLessThan(derive.indexOf(a))
    for (const c of Object.values(CORPUS_ESPECE)) {
      const fiche = c.order?.fiche ?? []
      expect(new Set(fiche).size).toBe(fiche.length)
    }
  })
})
