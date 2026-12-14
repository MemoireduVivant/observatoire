// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  round2,
  median,
  percentile,
  ratio,
  thresholdFromRatio,
  parseBuildMode,
  refuseCrossBuildMode,
  routeFileForTemplate,
  runIdNow,
  dbHostClass,
  computeVerdict,
  formatHeaderYaml,
  type ExecHeader,
} from '../relativeCore'

describe('median (p50)', () => {
  it('renvoie l’élément central sur un échantillon impair', () => {
    expect(median([5, 1, 3])).toBe(3)
    expect(median([9, 1, 5, 2, 7])).toBe(5)
  })
  it('moyenne les deux centraux sur un échantillon pair', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5)
  })
  it('ignore un outlier haut (p50 ≠ moyenne)', () => {
    // moyenne = 208, médiane = 8 : c’est tout l’intérêt de p50.
    expect(median([7, 8, 9, 8, 1000])).toBe(8)
  })
  it('ne mute pas l’entrée', () => {
    const input = [3, 1, 2]
    median(input)
    expect(input).toEqual([3, 1, 2])
  })
  it('renvoie NaN sur échantillon vide', () => {
    expect(median([])).toBeNaN()
  })
})

describe('percentile (rang le plus proche, JAMAIS interpolé)', () => {
  it('renvoie le k-ième plus petit, k = ceil(p/100 × n)', () => {
    const s = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
    expect(percentile(s, 90)).toBe(90) // ceil(9) → 9e
    expect(percentile(s, 100)).toBe(100)
    expect(percentile(s, 10)).toBe(10)
  })
  it('trie avant de ranger (l’entrée n’est pas supposée ordonnée)', () => {
    expect(percentile([100, 10, 90, 20, 80, 30, 70, 40, 60, 50], 90)).toBe(90)
  })
  it('⚠️ NE renvoie JAMAIS une valeur absente de la série — c’est tout l’intérêt sur une bimodale', () => {
    // Cinq runs rapides, cinq runs lents, RIEN entre les deux : la figure même
    // du dossier. Ce que le rang le plus proche garantit est la NATURE du
    // chiffre — une run réelle, toujours — pas un écart numérique donné avec
    // l’interpolation.
    // ⚠️ Ne PAS écrire ici que « le p90 interpolé tomberait dans le trou » : sur
    // cette série, il vaut 13 820 (13 800 + 0,1 × 200), soit 20 ms du rang le
    // plus proche. C’est `p = 50` qui exhibe le trou (cas ci-dessous), pas p90.
    const bimodal = [520, 540, 560, 580, 600, 13000, 13400, 13600, 13800, 14000]
    const p90 = percentile(bimodal, 90)
    expect(bimodal).toContain(p90)
    expect(p90).toBe(13800)
    // LE cas où l’interpolation fabrique un fantôme : median rend 6 800 ms,
    // valeur au milieu exact du trou, qu’aucune run n’a produite.
    expect(median(bimodal)).toBe(6800)
    expect(bimodal).not.toContain(median(bimodal))
    expect(bimodal).toContain(percentile(bimodal, 50))
  })
  it('⚠️ rang exact malgré IEEE-754 — (p × n) / 100, jamais (p / 100) × n', () => {
    // 0.28 * 25 vaut 7.000000000000001 : `ceil` rendrait le rang 8 au lieu du 7.
    // Faute SILENCIEUSE — le résultat reste une observation de la série, donc
    // plausible ; sur une bimodale, un rang de trop au point de bascule fait
    // passer d’un mode à l’autre.
    const n25 = Array.from({ length: 25 }, (_, i) => i + 1) // 1..25
    expect(percentile(n25, 28)).toBe(7) // ceil(28 × 25 / 100) = 7, PAS 8
    expect(percentile(n25, 56)).toBe(14) // = 14, PAS 15
    const n100 = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(percentile(n100, 7)).toBe(7) // = 7, PAS 8
    const n50 = Array.from({ length: 50 }, (_, i) => i + 1)
    expect(percentile(n50, 14)).toBe(7)
    expect(percentile(n50, 28)).toBe(14)
  })
  it('⚠️ NaN dans la série ⇒ NaN, quel que soit l’ORDRE D’ENTRÉE', () => {
    // Sans garde, le comparateur (a, b) => a - b rend NaN sur toute paire
    // impliquant NaN : l’ordre de tri devient dépendant de l’implémentation et
    // le résultat dépend de l’ordre d’entrée. Mesuré avant correctif :
    // percentile([1, 2, NaN, 4, 5], 90) rendait 5 (NaN avalé, chiffre publié)
    // et percentile([5, 4, NaN, 2, 1], 90) rendait NaN — même multiensemble.
    expect(percentile([1, 2, NaN, 4, 5], 90)).toBeNaN()
    expect(percentile([5, 4, NaN, 2, 1], 90)).toBeNaN()
    expect(median([1, 2, NaN, 4, 5])).toBeNaN()
    expect(median([5, 4, NaN, 2, 1])).toBeNaN()
  })
  it('⚠️ Infinity dans la série ⇒ NaN (jamais un « Infinity ms » publié)', () => {
    expect(percentile([1, 2, Infinity], 90)).toBeNaN()
    expect(median([1, 2, Infinity, 4])).toBeNaN()
  })
  it('diverge VOLONTAIREMENT de median() sur un échantillon pair — ne pas « harmoniser »', () => {
    // median interpole (moyenne des deux centraux), percentile ne le fait
    // jamais. Aligner l’un sur l’autre ré-introduirait la valeur fantôme que le
    // cas ci-dessus existe pour interdire.
    const even = [1, 2, 3, 4]
    expect(median(even)).toBe(2.5)
    expect(percentile(even, 50)).toBe(2)
  })
  it('renvoie l’unique élément d’une série à un élément, quel que soit p', () => {
    expect(percentile([42], 90)).toBe(42)
    expect(percentile([42], 0)).toBe(42)
    expect(percentile([42], 100)).toBe(42)
  })
  it('renvoie NaN sur échantillon vide (comportement de median, vérifié pas supposé)', () => {
    expect(percentile([], 90)).toBeNaN()
    expect(median([])).toBeNaN()
  })
  it('renvoie NaN sur un p hors [0,100] — jamais un clamp silencieux', () => {
    expect(percentile([1, 2, 3], 101)).toBeNaN()
    expect(percentile([1, 2, 3], -1)).toBeNaN()
    expect(percentile([1, 2, 3], NaN)).toBeNaN()
    expect(percentile([1, 2, 3], Infinity)).toBeNaN()
  })
  it('p = 0 rend le MINIMUM — rang le plus proche par le bas, pas un clamp d’erreur', () => {
    // Le docblock promettait « jamais un clamp silencieux » ; ceil(0) = 0 est
    // pourtant remonté au rang 1. Ce n’est pas une erreur — c’est le contrat, et
    // il est désormais écrit des deux côtés plutôt que contredit d’un seul.
    expect(percentile([10, 20, 30], 0)).toBe(10)
  })
  it('ne mute pas l’entrée', () => {
    const input = [3, 1, 2]
    percentile(input, 90)
    expect(input).toEqual([3, 1, 2])
  })
})

describe('ratio', () => {
  it('divise cible par étalon et arrondit à 2 décimales', () => {
    expect(ratio(6000, 80)).toBe(75)
    expect(ratio(100, 3)).toBe(33.33)
  })
  it('renvoie NaN si l’étalon est nul ou négatif', () => {
    expect(ratio(100, 0)).toBeNaN()
    expect(ratio(100, -5)).toBeNaN()
  })
})

describe('thresholdFromRatio', () => {
  it('applique ×1,5', () => {
    expect(thresholdFromRatio(2)).toBe(3)
    expect(thresholdFromRatio(75)).toBe(112.5)
    expect(thresholdFromRatio(33.33)).toBe(50)
  })
})

describe('round2', () => {
  it('arrondit à 2 décimales', () => {
    expect(round2(1.23456)).toBe(1.23)
    expect(round2(1.005)).toBe(1.0) // flottant : Math.round(100.5)/100 → 1.0 (documenté, non critique)
  })
})

describe('parseBuildMode', () => {
  it('accepte dev et prod', () => {
    expect(parseBuildMode('dev')).toBe('dev')
    expect(parseBuildMode('prod')).toBe('prod')
  })
  it('refuse tout le reste (null = le script ne tourne pas)', () => {
    expect(parseBuildMode(undefined)).toBeNull()
    expect(parseBuildMode('')).toBeNull()
    expect(parseBuildMode('production')).toBeNull()
    expect(parseBuildMode('DEV')).toBeNull()
  })
})

describe('refuseCrossBuildMode', () => {
  it('laisse passer deux modes identiques', () => {
    expect(refuseCrossBuildMode('dev', 'dev')).toBeNull()
    expect(refuseCrossBuildMode('prod', 'prod')).toBeNull()
  })
  it('refuse deux modes différents avec un message nommant les deux', () => {
    const msg = refuseCrossBuildMode('dev', 'prod')
    expect(msg).toContain('REFUS')
    expect(msg).toContain('build_mode="prod"')
    expect(msg).toContain('build_mode="dev"')
  })
})

describe('routeFileForTemplate', () => {
  it('mappe un template supra vers son route.ts', () => {
    expect(routeFileForTemplate('taxons/[rang]/[cd_ref]/structure')).toBe(
      'src/app/api/taxons/[rang]/[cd_ref]/structure/route.ts',
    )
  })
  it('mappe une route espèce', () => {
    expect(routeFileForTemplate('especes/[cd_ref]/identite')).toBe(
      'src/app/api/especes/[cd_ref]/identite/route.ts',
    )
  })
  it('tolère des slashs de tête/queue', () => {
    expect(routeFileForTemplate('/especes/[cd_ref]/stats/')).toBe(
      'src/app/api/especes/[cd_ref]/stats/route.ts',
    )
  })
})

describe('runIdNow', () => {
  it('produit un run_id sûr comme nom de fichier (pas de « : »)', () => {
    const id = runIdNow(new Date('2026-07-22T14:30:12.345Z'))
    expect(id).toBe('2026-07-22T14-30Z')
    expect(id).not.toContain(':')
  })
})

describe('dbHostClass', () => {
  it('classe localhost / 127.0.0.1 en local', () => {
    expect(dbHostClass('localhost')).toBe('local')
    expect(dbHostClass('127.0.0.1')).toBe('local')
    expect(dbHostClass('::1')).toBe('local')
  })
  it('classe un hôte distant en remote', () => {
    // Hostname FICTIF volontaire : ne jamais écrire ici la valeur réelle de DB_HOST.
    // Le secret scanner Netlify cherche la valeur littérale des variables d'env du site
    // dans les fichiers du repo — une vraie valeur ici fait échouer le deploy de
    // l'instance concernée, et d'elle seule (cf. SECRETS_SCAN_OMIT_PATHS, netlify.toml).
    expect(dbHostClass('srv000000.example.net')).toBe('remote')
    expect(dbHostClass(undefined)).toBe('remote')
  })
})

describe('computeVerdict', () => {
  it('passe quand tous les ratios sont ≤ seuil', () => {
    const v = computeVerdict({ a: 2, b: 10 }, { a: 3, b: 15 })
    expect(v.pass).toBe(true)
    expect(v.rows.every((r) => r.pass)).toBe(true)
  })
  it('échoue sur un dépassement', () => {
    const v = computeVerdict({ a: 4 }, { a: 3 })
    expect(v.pass).toBe(false)
    expect(v.rows[0].reason).toBe('DÉPASSEMENT')
  })
  it('échoue sur un seuil manquant (jamais un undefined falsy pris pour un pass)', () => {
    const v = computeVerdict({ a: 2, b: 5 }, { a: 3 })
    expect(v.pass).toBe(false)
    const bRow = v.rows.find((r) => r.key === 'b')!
    expect(bRow.pass).toBe(false)
    expect(bRow.threshold).toBeNull()
    expect(bRow.reason).toContain('seuil manquant')
  })
  it('échoue sur un ratio non fini (étalon nul)', () => {
    const v = computeVerdict({ a: NaN }, { a: 3 })
    expect(v.pass).toBe(false)
    expect(v.rows[0].reason).toContain('non fini')
  })
  it('échoue si aucun ratio (jamais un pass vide)', () => {
    const v = computeVerdict({}, {})
    expect(v.pass).toBe(false)
  })
})

describe('formatHeaderYaml', () => {
  const header: ExecHeader = {
    run_id: '2026-07-22T14-30Z',
    commit: '6f287581',
    dirty: true,
    build_mode: 'prod',
    db_host_class: 'remote',
    db_rtt_ms: 60,
    pool_warm: true,
    machine: 'darwin arm64, 26.5.0',
    db_schema: 'web',
    target_url: 'https://example.netlify.app',
    mode: 'record',
    baseline_path: '/api/especes/24337/identite',
  }
  it('rend chaque champ obligatoire', () => {
    const y = formatHeaderYaml(header)
    for (const field of [
      'run_id:', 'commit:', 'build_mode:', 'db_host_class:', 'db_rtt_ms:',
      'pool_warm:', 'machine:', 'db_schema:', 'target_url:', 'mode:', 'baseline_path:',
    ]) {
      expect(y).toContain(field)
    }
    expect(y).toContain('(dirty: true)')
  })
  it('supporte db_rtt_ms = unmeasured (jamais une valeur supposée)', () => {
    const y = formatHeaderYaml({ ...header, db_rtt_ms: 'unmeasured' })
    expect(y).toContain('db_rtt_ms: unmeasured')
  })
})
