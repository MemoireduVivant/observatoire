// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-9-bascule-lecteurs-territoire` (AC4) : sans ligne `layout_config`, le
 * store territoire posé par `initFromAdminConfig` est **celui d'avant la bascule**, et le paramètre
 * `stats` de `generateTerritoireShareLink` est identique octet pour octet.
 *
 * Le chemin éprouvé est celui de la prod : la page résout le monde (`resolveLayoutConfig` sur la
 * ligne absente, donc la dérivation historique), en garde la projection publique, et le slice le
 * reçoit en onzième paramètre.
 *
 * ⛔ **L'oracle est une copie figée, jamais le code vivant** : le slice lit désormais l'ordre du
 * layout, il se comparerait à lui-même. Ce qui reste vivant dans l'oracle est de la donnée (le
 * registre).
 *
 * Écarts nommés (R9-8, Q1), chacun avec sa valeur attendue écrite à la main : une clé inconnue du
 * registre, une clé en double, un `order` absent ou non numérique. Hors de ces cas, égalité stricte.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { StatsConfigItem } from '@/lib/adminConfig'
import type { StatsConfigItemHistorique } from '@/test/ordreHistorique'
import { DEFAULT_LAYOUT_CONFIG, resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'
import { generateTerritoireShareLink } from '@/utils/urlUtils'
import { useAppStore } from '../useAppStore'
import type { AppState } from '../slices/types'

// ─── Oracle figé ─────────────────────────────────────────────────────────────

type EtatStats = Pick<AppState, 'statsOrder' | 'visibleStats' | 'adminEnabledStats' | 'adminStatsLabels' | 'adminStatsOverrides'>

/**
 * COPIE FIGÉE, SHA 4ed7821b, `src/store/slices/adminSlice.ts:102-160` (`initFromAdminConfig`, partie
 * stats), avant la série sommaire. `avant` est l'état laissé en place par le retour anticipé.
 * Seuls les types sont adaptés (`order` lu sur le type stocké).
 */
function oracleAvantBascule(statsConfig: readonly StatsConfigItemHistorique[], avant: EtatStats): EtatStats {
  if (statsConfig.length === 0) return { ...avant, adminStatsOverrides: null }

  const enabledStats = statsConfig.filter(s => s.enabled)
  const enabledKeys = enabledStats.map(s => s.key)

  const savedKeys = new Set(statsConfig.map(s => s.key))
  const newVisibleStats = Object.fromEntries(
    STATS_REGISTRY.map(s => {
      const adminStat = enabledStats.find(a => a.key === s.key)
      if (!adminStat) {
        return [s.key, savedKeys.has(s.key) ? false : s.defaultVisible]
      }
      return [s.key, adminStat.visible_by_default]
    })
  ) as AppState['visibleStats']

  const newStatsOrder = enabledStats
    .filter(s => s.visible_by_default)
    .sort((a, b) => (a.order as number) - (b.order as number))
    .map(s => s.key) as AppState['statsOrder']

  const newRegistryDefaults = STATS_REGISTRY
    .filter(s => !savedKeys.has(s.key) && s.defaultVisible)
    .map(s => s.key) as AppState['statsOrder']
  newStatsOrder.push(...newRegistryDefaults)

  const newRegistryKeys = STATS_REGISTRY.filter(s => !savedKeys.has(s.key)).map(s => s.key)
  const allEnabledKeys = [...enabledKeys, ...newRegistryKeys]

  const newStatsLabels: Record<string, string> = {}
  for (const item of statsConfig) {
    const registryStat = STATS_REGISTRY.find(s => s.key === item.key)
    if (registryStat && item.label !== registryStat.title) {
      newStatsLabels[item.key] = item.label
    }
  }

  const overrides = new Map<string, { icone?: string; titre_alt?: string }>()
  statsConfig.forEach(s => {
    if (s.icone || s.titre_alt) {
      overrides.set(s.key, { icone: s.icone, titre_alt: s.titre_alt })
    }
  })

  return {
    visibleStats: newVisibleStats,
    statsOrder: newStatsOrder,
    adminEnabledStats: allEnabledKeys,
    adminStatsLabels: newStatsLabels,
    adminStatsOverrides: overrides.size > 0 ? overrides : null,
  }
}

// ─── Le chemin de la prod ────────────────────────────────────────────────────

const INITIAL = useAppStore.getState()
beforeEach(() => useAppStore.setState(INITIAL, true))

/** Ce que fait la page serveur : résoudre sans ligne `layout_config`, ne descendre que la projection. */
function layoutSansLigne(statsConfig: unknown): LayoutMondePublic<'territoire'> {
  const { blocs, presentation, origine } = resolveLayoutConfig('territoire', DEFAULT_LAYOUT_CONFIG, {
    stats_config: statsConfig,
    visu_config: undefined,
  })
  return { blocs, presentation, origine }
}

function etat(): EtatStats {
  const s = useAppStore.getState()
  return {
    statsOrder: s.statsOrder,
    visibleStats: s.visibleStats,
    adminEnabledStats: s.adminEnabledStats,
    adminStatsLabels: s.adminStatsLabels,
    adminStatsOverrides: s.adminStatsOverrides,
  }
}

/** Le slice, au travers du chemin de la prod. */
function parLeSlice(statsConfig: readonly StatsConfigItemHistorique[]): EtatStats {
  const layout = layoutSansLigne(statsConfig)
  expect(layout.origine).toBe('derivee')
  useAppStore
    .getState()
    .initFromAdminConfig(statsConfig as StatsConfigItem[], [], undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, layout)
  return etat()
}

const lienPartage = (statsOrder: readonly string[]) =>
  generateTerritoireShareLink('com', '80021', useAppStore.getState().filters, [...statsOrder])

const parametreStats = (lien: string) => new URL(lien).searchParams.get('stats')

// ─── Le corpus ───────────────────────────────────────────────────────────────

const ligne = (key: string, order: unknown, enabled = true, visible_by_default = true, extra: Partial<StatsConfigItemHistorique> = {}) =>
  ({ key, label: STATS_REGISTRY.find(s => s.key === key)?.title ?? key, order, enabled, visible_by_default, ...extra }) as StatsConfigItemHistorique

/**
 * `stats_config` de bas-biodivhdf, relevée le 2026-10-18 par `GET /api/admin/config/` (bac à sable,
 * sans authentification). Seuls les clés, les booléens, les ordres, les libellés et les surcharges
 * d'icône et de titre sont recopiés.
 */
const BAS_BIODIVHDF_2026_10_18: readonly StatsConfigItemHistorique[] = [
  { key: 'kpiCards', label: 'Indicateurs clés', order: 0, enabled: true, visible_by_default: true },
  { key: 'groupes', label: 'Groupes taxonomiques', order: 1, enabled: true, visible_by_default: true, icone: 'Leaf', titre_alt: 'Groupes taxonomiques' },
  { key: 'funnelFraicheur', label: 'Fraîcheur des connaissances', order: 2, enabled: true, visible_by_default: true },
  { key: 'radialBarPheno', label: 'Rose phénologique', order: 3, enabled: true, visible_by_default: true },
  { key: 'phenologie', label: 'Phénologie mensuelle', order: 4, enabled: true, visible_by_default: true },
  { key: 'sunburstTaxo', label: 'Hiérarchie taxonomique', order: 5, enabled: true, visible_by_default: false },
  { key: 'treemapTaxo', label: 'Treemap taxonomique', order: 6, enabled: true, visible_by_default: true },
  { key: 'scatterRichesse', label: 'Richesse vs Abondance', order: 7, enabled: true, visible_by_default: true },
  { key: 'parallelCoordFamilles', label: 'Profil multi-axes familles', order: 8, enabled: true, visible_by_default: false },
  { key: 'networkGalaxie', label: 'Galaxie taxonomique', order: 9, enabled: true, visible_by_default: false },
  { key: 'swarmplotEspeces', label: 'Distribution individuelle espèces', order: 10, enabled: true, visible_by_default: true },
  { key: 'heatmapGroupe', label: 'Saisonnalité par groupe', order: 11, enabled: true, visible_by_default: false },
  { key: 'listesRouges', label: 'Statuts listes rouges', order: 12, enabled: true, visible_by_default: true },
  { key: 'waffleStatuts', label: 'Statuts de conservation', order: 13, enabled: true, visible_by_default: true },
  { key: 'statutsReglementaires', label: 'Statuts réglementaires', order: 14, enabled: true, visible_by_default: true },
  { key: 'radarComparaison', label: 'Profil biodiversité', order: 15, enabled: true, visible_by_default: true },
  { key: 'chordStatuts', label: 'Groupes × Statuts LR', order: 16, enabled: true, visible_by_default: false },
  { key: 'sankeyGroupesStatuts', label: 'Sankey Groupes → Statuts', order: 17, enabled: true, visible_by_default: true },
  { key: 'bumpStatutsLR', label: 'Évolution espèces menacées', order: 18, enabled: true, visible_by_default: false },
  { key: 'observationsAnnuelles', label: 'Observations par année', order: 19, enabled: true, visible_by_default: true },
  { key: 'richesseAnnuelle', label: 'Richesse spécifique par année', order: 20, enabled: true, visible_by_default: true },
  { key: 'evolutionGroupes', label: 'Évolution des groupes', order: 21, enabled: true, visible_by_default: true },
  { key: 'bumpFamilles', label: 'Classement des familles', order: 22, enabled: true, visible_by_default: true },
  { key: 'cartePointages', label: 'Carte des observations', order: 23, enabled: true, visible_by_default: true },
  { key: 'listeEspeces', label: 'Liste des espèces', order: 24, enabled: true, visible_by_default: true },
  { key: 'areaBumpFamilles', label: 'Évolution des familles (aires)', order: 25, enabled: true, visible_by_default: true },
  { key: 'calendarObs', label: "Calendrier d'observations", order: 26, enabled: true, visible_by_default: true },
  { key: 'marimekkoGroupesStatuts', label: 'Marimekko Groupes × Statuts', order: 27, enabled: true, visible_by_default: false },
  { key: 'pieGroupes', label: 'Répartition groupes (Pie)', order: 28, enabled: true, visible_by_default: false },
  { key: 'treeTaxo', label: 'Arbre du vivant', order: 29, enabled: true, visible_by_default: true },
  { key: 'accumulationCurve', label: "Accumulation d'espèces", order: 30, enabled: true, visible_by_default: true },
  { key: 'effortRichesse', label: 'Effort vs Richesse', order: 31, enabled: true, visible_by_default: true },
  { key: 'topEspeces', label: 'Top espèces', order: 32, enabled: true, visible_by_default: true },
  { key: 'decouvertesAnnuelles', label: 'Rythme de découverte', order: 33, enabled: true, visible_by_default: true },
  { key: 'listePatrimoniale', label: 'Espèces patrimoniales', order: 34, enabled: true, visible_by_default: true },
]

/** Le registre entier, ordre retourné, une ligne sur trois masquée, une sur cinq désactivée. */
const TOUT_LE_REGISTRE: readonly StatsConfigItemHistorique[] = STATS_REGISTRY.map((s, i) =>
  ligne(s.key, STATS_REGISTRY.length - i, i % 5 !== 0, i % 3 !== 0, i % 4 === 0 ? { label: `${s.title} (renommé)` } : {})
)

const CORPUS: readonly { nom: string; statsConfig: readonly StatsConfigItemHistorique[] }[] = [
  { nom: '`stats_config` vide', statsConfig: [] },
  { nom: 'ordre croissant', statsConfig: [ligne('groupes', 0), ligne('phenologie', 1), ligne('listesRouges', 2)] },
  { nom: 'ordre mélangé', statsConfig: [ligne('listesRouges', 2), ligne('groupes', 0), ligne('kpiCards', 5), ligne('phenologie', 1)] },
  {
    nom: 'deux `order` égaux : le tri garde l’ordre du tableau',
    statsConfig: [ligne('phenologie', 1), ligne('groupes', 1), ligne('kpiCards', 0), ligne('listesRouges', 1)],
  },
  { nom: '`enabled: false`', statsConfig: [ligne('groupes', 0), ligne('phenologie', 1, false), ligne('listesRouges', 2)] },
  {
    nom: '`visible_by_default: false`',
    statsConfig: [ligne('groupes', 0), ligne('phenologie', 1, true, false), ligne('listesRouges', 2)],
  },
  {
    nom: 'stats du registre absentes de `stats_config`, libellé et surcharges',
    statsConfig: [
      ligne('evolutionGroupes', 0, true, true, { label: 'Évolution (renommée)', icone: 'Waves' }),
      ligne('kpiCards', 1, true, true, { titre_alt: 'Chiffres' }),
    ],
  },
  { nom: 'toutes les stats du registre', statsConfig: TOUT_LE_REGISTRE },
  { nom: 'bas-biodivhdf, relevée le 2026-10-18', statsConfig: BAS_BIODIVHDF_2026_10_18 },
]

describe('AC4, sans ligne `layout_config` : le store et le lien partagé d’avant la bascule', () => {
  it.each(CORPUS.map(c => [c.nom, c.statsConfig] as const))('%s', (_nom, statsConfig) => {
    const attendu = oracleAvantBascule(statsConfig, etat())
    const obtenu = parLeSlice(statsConfig)
    expect(obtenu).toEqual(attendu)
    expect(lienPartage(obtenu.statsOrder)).toBe(lienPartage(attendu.statsOrder))
  })

  it('le corpus est non vide et ses noms sont uniques', () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(9)
    expect(new Set(CORPUS.map(c => c.nom)).size).toBe(CORPUS.length)
  })

  it('le lien porte bien un paramètre `stats` (la comparaison n’est pas vide)', () => {
    const obtenu = parLeSlice(BAS_BIODIVHDF_2026_10_18)
    expect(parametreStats(lienPartage(obtenu.statsOrder))?.split(',').length).toBeGreaterThan(20)
  })
})

// ─── Les écarts nommés ───────────────────────────────────────────────────────

/** Ce qui suit les clés réglées dans `statsOrder` : les clés du registre absentes, visibles par défaut. */
const absentesVisibles = (statsConfig: readonly StatsConfigItemHistorique[]) => {
  const vues = new Set(statsConfig.map(s => s.key))
  return STATS_REGISTRY.filter(s => !vues.has(s.key) && s.defaultVisible).map(s => s.key)
}

/** Hors `statsOrder`, un écart nommé ne déplace rien : attributs calculés comme avant. */
function attributsInchanges(obtenu: EtatStats, attendu: EtatStats) {
  const { statsOrder: _o, ...resteObtenu } = obtenu
  const { statsOrder: _a, ...resteAttendu } = attendu
  expect(resteObtenu).toEqual(resteAttendu)
}

describe('AC4, écarts nommés (R9-8, Q1) : seul `statsOrder` diffère, et dans le sens écrit ici', () => {
  it('Q1, clé inconnue du registre : elle sort de `statsOrder` et de `?stats=`, rien d’autre ne bouge', () => {
    const statsConfig = [ligne('cleMorte', 0), ligne('groupes', 1), ligne('phenologie', 2)]
    const attendu = oracleAvantBascule(statsConfig, etat())
    const obtenu = parLeSlice(statsConfig)
    expect(attendu.statsOrder[0]).toBe('cleMorte')
    expect(obtenu.statsOrder).toEqual(['groupes', 'phenologie', ...absentesVisibles(statsConfig)])
    expect(parametreStats(lienPartage(obtenu.statsOrder))).toBe(parametreStats(lienPartage(attendu.statsOrder))!.replace('cleMorte,', ''))
    attributsInchanges(obtenu, attendu)
  })

  it('R9-8, clé en double (première désactivée, seconde activée) : la clé reste, à sa première place triée', () => {
    const statsConfig = [ligne('groupes', 0, false), ligne('phenologie', 1), ligne('groupes', 2)]
    const attendu = oracleAvantBascule(statsConfig, etat())
    const obtenu = parLeSlice(statsConfig)
    expect(attendu.statsOrder.slice(0, 2)).toEqual(['phenologie', 'groupes'])
    // `enabled` et `visible_by_default` se lisent sur l'entrée de `enabledStats` : la clé ne se perd pas.
    expect(obtenu.statsOrder).toEqual(['groupes', 'phenologie', ...absentesVisibles(statsConfig)])
    attributsInchanges(obtenu, attendu)
  })

  it('R9-8, clé en double (deux entrées activées) : une seule occurrence, là où l’ancien code en mettait deux', () => {
    const statsConfig = [ligne('groupes', 0), ligne('phenologie', 1), ligne('groupes', 2)]
    const attendu = oracleAvantBascule(statsConfig, etat())
    const obtenu = parLeSlice(statsConfig)
    expect(attendu.statsOrder.filter(k => k === 'groupes')).toHaveLength(2)
    expect(obtenu.statsOrder).toEqual(['groupes', 'phenologie', ...absentesVisibles(statsConfig)])
    attributsInchanges(obtenu, attendu)
  })

  it.each([
    ['absent', undefined],
    ['non numérique', 'deux'],
    ['null', null],
  ])('R9-8, `order` %s : la stat est rangée en fin des clés réglées, plus selon un comparateur qui rend NaN', (_nom, order) => {
    const statsConfig = [ligne('groupes', order), ligne('phenologie', 0), ligne('listesRouges', 1)]
    const attendu = oracleAvantBascule(statsConfig, etat())
    const obtenu = parLeSlice(statsConfig)
    expect(obtenu.statsOrder).toEqual(['phenologie', 'listesRouges', 'groupes', ...absentesVisibles(statsConfig)])
    attributsInchanges(obtenu, attendu)
  })
})
