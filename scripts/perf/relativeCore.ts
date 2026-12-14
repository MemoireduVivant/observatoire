// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR du harnais de mesure perf relatif — story backlog-perf-harnais-relatif.
 *
 * Zéro I/O ici (ni DB, ni HTTP, ni fs) : tout ce qui est décidable sans serveur —
 * médiane, ratios, seuils, refus de comparaison, résolution de route pour le smoke.
 * L'orchestrateur `scripts/perf/relative.ts` branche l'I/O AUTOUR de ces fonctions.
 * Cette séparation est ce qui rend le harnais testable sans la base GeoNature
 * (même discipline que les helpers `src/lib/*`).
 *
 * ⚠️ Contrat de lecture (story §2) : le verdict est un RATIO cible/étalon, jamais
 * une milliseconde nue. Le RTT réseau se paie au numérateur ET au dénominateur ;
 * il s'annule à l'ordre 1 dans le ratio. Les ms restent en annexe, sous l'en-tête.
 */

export type BuildMode = 'dev' | 'prod'
export type RunMode = 'record' | 'assert'

/** Arrondi 2 décimales — un ratio de perf n'a pas besoin de plus. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Médiane p50 (story §1 — p50, PAS moyenne : un GC ou un REFRESH concurrent
 * déplace la moyenne de 200 ms, la médiane l'ignore). Moyenne des deux centraux
 * si l'échantillon est pair. NaN sur échantillon vide (jamais silencieux : le
 * NaN se propage jusqu'au verdict qui le signalera).
 *
 * ⚠️ **NaN aussi si l'échantillon contient une valeur non finie.** Sans cette
 * garde, le comparateur `(a, b) => a - b` rend `NaN` sur toute paire impliquant
 * `NaN` : l'ordre devient dépendant de l'implémentation et le résultat dépend de
 * l'**ordre d'entrée** — `median([1, 2, NaN, 4, 5])` et `median([5, 4, NaN, 2, 1])`
 * ne rendent pas la même chose. Le tri avale le `NaN` une fois sur deux, donc la
 * promesse « le NaN se propage » n'était tenue qu'à moitié, en silence.
 */
export function median(nums: number[]): number {
  if (nums.length === 0) return NaN
  if (nums.some((v) => !Number.isFinite(v))) return NaN
  const s = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * Percentile par **rang le plus proche** (`ceil(p × n / 100)`-ième plus petit,
 * 1-indexé) — **jamais interpolé**. NaN sur échantillon vide, sur `p` hors
 * `[0, 100]`, et sur tout échantillon contenant une valeur non finie (le NaN se
 * propage jusqu'au rapport qui le signalera, même discipline que `median`).
 *
 * ⚠️ **Le refus d'interpoler est le contrat, pas un raccourci d'implémentation.**
 * La garantie qu'il achète est : **le chiffre publié est toujours une observation
 * réelle**, jamais une valeur qu'aucune run n'a produite. Elle vaut sur toute
 * distribution, et elle mord surtout sur les **bimodales** — celles de
 * l'investigation `backlog-fiche-taxon-supra-investigation-tbt-residuel`, où les
 * runs se répartissent en deux masses sans aucune valeur intermédiaire : un
 * estimateur interpolé y rend une milliseconde tombée **dans le trou entre les
 * deux modes**.
 *
 * ⚠️ **Ne pas surinterpréter ce contrat pour un `p` donné.** Le cas flagrant est
 * `p = 50` sur échantillon pair (l'interpolation rend le milieu exact du trou) ;
 * pour `p = 90` sur dix runs dont les hautes sont serrées, rang-le-plus-proche et
 * interpolation ne diffèrent que de quelques millisecondes. Ce qui est garanti est
 * la **nature** du chiffre, pas l'ampleur de l'écart avec l'autre méthode.
 *
 * ⚠️ **Diverge donc de `median()` sur un échantillon pair** (`median` moyenne les
 * deux centraux, `percentile(_, 50)` prend le plus bas des deux). Divergence
 * **voulue** : « harmoniser » les deux ré-introduirait exactement la valeur
 * fantôme que cette fonction existe pour interdire. Verrouillé par un test dédié
 * dans `scripts/perf/__tests__/relativeCore.test.ts`.
 *
 * ⚠️ `p = 0` rend le **minimum** (rang 1) — c'est le rang le plus proche par le
 * bas, pas un clamp d'erreur. Les `p` réellement hors contrat (`< 0`, `> 100`, non
 * finis) sont refusés en NaN plus haut.
 */
export function percentile(nums: number[], p: number): number {
  if (nums.length === 0) return NaN
  if (!Number.isFinite(p) || p < 0 || p > 100) return NaN
  if (nums.some((v) => !Number.isFinite(v))) return NaN
  const s = [...nums].sort((a, b) => a - b)
  // ⚠️ `(p * n) / 100`, JAMAIS `(p / 100) * n` : en IEEE-754 `0.28 * 25` vaut
  // 7.000000000000001, et `ceil` rend alors le rang **8** au lieu du 7. La faute est
  // silencieuse — la fonction rendrait une observation VOISINE de la bonne, donc
  // toujours plausible ; sur une bimodale, un rang de trop au point de bascule fait
  // passer d'un mode à l'autre. Cas divergents pour n ≤ 400 : (25, 28), (25, 56),
  // (50, 14), (50, 28), (100, 7)… — (10, 90), le seul couple testé à l'origine, est
  // sain, et c'est pourquoi le test ne pouvait pas le voir.
  const rank = Math.max(1, Math.ceil((p * s.length) / 100))
  return s[rank - 1]
}

/** Ratio cible/étalon, arrondi. NaN si l'étalon est nul/négatif (division impossible). */
export function ratio(targetP50: number, baselineP50: number): number {
  if (!(baselineP50 > 0)) return NaN
  return round2(targetP50 / baselineP50)
}

/**
 * Seuil = ratio observé × 1,5 (story §1). Un seuil serré sur du perf = flake
 * garanti ; ×1,5 laisse respirer la variance d'environnement sans laisser passer
 * une régression locale (une route qui double son coût relatif).
 */
export function thresholdFromRatio(r: number): number {
  return round2(r * 1.5)
}

/** PERF_BUILD_MODE → BuildMode | null. null = refus (story §2 : le script ne tourne pas sans). */
export function parseBuildMode(raw: string | undefined): BuildMode | null {
  return raw === 'dev' || raw === 'prod' ? raw : null
}

/**
 * Refus de comparaison inter-en-têtes (story §2 : « deux runs de build_mode
 * différents ne se soustraient pas — le harnais doit REFUSER la comparaison, pas
 * la produire silencieusement »). Renvoie le message de refus, ou null si comparable.
 */
export function refuseCrossBuildMode(current: BuildMode, recorded: BuildMode): string | null {
  if (current === recorded) return null
  return (
    `REFUS DE COMPARAISON : seuils enregistrés en build_mode="${recorded}", ` +
    `run courant en build_mode="${current}". Deux modes de build ne se soustraient pas — ` +
    `relance « npm run perf:fiches -- --record » dans le mode courant.`
  )
}

/**
 * Fichier `route.ts` attendu pour un template d'API (story §3, mode smoke sans DB).
 * `apiTemplate` = chemin App Router SANS le préfixe `/api/` ni slash de tête,
 * ex. `taxons/[rang]/[cd_ref]/structure` → `src/app/api/taxons/[rang]/[cd_ref]/structure/route.ts`.
 * Le smoke vérifie l'existence de ce fichier : c'est ce qui attrape une route
 * renommée/déplacée AVANT la panique de la veille de démo.
 */
export function routeFileForTemplate(apiTemplate: string): string {
  const clean = apiTemplate.replace(/^\/+|\/+$/g, '')
  return `src/app/api/${clean}/route.ts`
}

/**
 * run_id horodaté, sûr comme nom de fichier (`:` interdit sur certains FS).
 * Forme : `2026-07-22T14-30Z`. Porte la date (story §Périmètre : le run_id porte
 * la date, pas le nom du fichier de synthèse).
 */
export function runIdNow(now: Date): string {
  return now.toISOString().slice(0, 16).replace(/:/g, '-') + 'Z'
}

/** Classe d'hôte DB, dérivée de DB_HOST (contexte d'en-tête, pas une supposition). */
export function dbHostClass(host: string | undefined): 'local' | 'remote' {
  if (!host) return 'remote'
  return /^(localhost|127\.0\.0\.1|::1|0\.0\.0\.0)$/.test(host.trim()) ? 'local' : 'remote'
}

export interface VerdictRow {
  key: string
  ratio: number
  threshold: number | null
  pass: boolean
  reason?: string
}

/**
 * Verdict d'assertion (story §1/§5). Un seuil MANQUANT ou un ratio NaN ⇒ échec
 * (jamais un `undefined` falsy pris pour un « pass » par accident). `pass` global
 * = tous les rows passent.
 */
export function computeVerdict(
  ratios: Record<string, number>,
  thresholds: Record<string, number>,
): { pass: boolean; rows: VerdictRow[] } {
  const rows: VerdictRow[] = []
  for (const key of Object.keys(ratios)) {
    const r = ratios[key]
    const t = thresholds[key]
    if (t === undefined || t === null) {
      rows.push({ key, ratio: r, threshold: null, pass: false, reason: 'seuil manquant — relance --record' })
    } else if (!Number.isFinite(r)) {
      rows.push({ key, ratio: r, threshold: t, pass: false, reason: 'ratio non fini (étalon nul ? échantillon vide ?)' })
    } else {
      const pass = r <= t
      rows.push({ key, ratio: r, threshold: t, pass, reason: pass ? undefined : 'DÉPASSEMENT' })
    }
  }
  return { pass: rows.length > 0 && rows.every((row) => row.pass), rows }
}

export interface ExecHeader {
  run_id: string
  commit: string
  dirty: boolean
  build_mode: BuildMode
  db_host_class: 'local' | 'remote'
  db_rtt_ms: number | 'unmeasured'
  pool_warm: boolean
  machine: string
  db_schema: string
  target_url: string
  mode: RunMode
  baseline_path: string
}

/** En-tête d'exécution en YAML (story §2 — inséparable des ms qu'il précède). */
export function formatHeaderYaml(h: ExecHeader): string {
  return [
    `run_id: ${h.run_id}`,
    `commit: ${h.commit} (dirty: ${h.dirty})`,
    `build_mode: ${h.build_mode}`,
    `db_host_class: ${h.db_host_class}`,
    `db_rtt_ms: ${h.db_rtt_ms}   # médiane 10× SELECT 1 (mesuré au run, jamais supposé)`,
    `pool_warm: ${h.pool_warm}`,
    `machine: ${h.machine}`,
    `db_schema: ${h.db_schema}`,
    `target_url: ${h.target_url}`,
    `mode: ${h.mode}`,
    `baseline_path: ${h.baseline_path}`,
  ].join('\n')
}
