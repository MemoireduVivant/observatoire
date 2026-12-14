// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais de mesure perf RELATIF — story backlog-perf-harnais-relatif.
 *
 * « Une mesure sans son contexte d'exécution est une mesure fausse. » Ce script
 * rejoue une mesure comparable en une commande, avec son en-tête d'exécution
 * ATTACHÉ, et publie des RATIOS (cible/étalon) — jamais des millisecondes nues.
 * Le RTT réseau se paie au numérateur et au dénominateur : il s'annule à l'ordre 1.
 *
 * Patron repris de scripts/spike_perf_taxon_golden.ts : parser .env.local maison
 * (`dotenv` non installé), wrapper main() (top-level await KO sous tsx CJS).
 *
 * Modes :
 *   npm run perf:fiches                 → assert contre les seuils enregistrés
 *   npm run perf:fiches -- --record     → mesure et (ré)écrit les seuils (ratio ×1,5)
 *   npm run perf:fiches -- --smoke      → wiring sans DB ni serveur (CI)
 *
 * Cible surchargeable : PERF_BASE (dev / prod-local / instance déployée),
 * PERF_BASELINE_PATH, PERF_WARMUP, PERF_SAMPLES. Voir docs/runbooks/08-mesurer-la-perf.md.
 */
import fs from 'fs'
import path from 'path'
import os from 'os'
import { execFileSync } from 'child_process'
import {
  median,
  ratio as computeRatio,
  thresholdFromRatio,
  parseBuildMode,
  refuseCrossBuildMode,
  routeFileForTemplate,
  runIdNow,
  dbHostClass,
  computeVerdict,
  formatHeaderYaml,
  type BuildMode,
  type RunMode,
  type ExecHeader,
} from './relativeCore'

// ── racine projet + .env.local façon maison (parité spikes voisins) ──────────
const ROOT = path.join(__dirname, '..', '..')
const envPath = path.join(ROOT, '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    if (k && !(k in process.env)) process.env[k] = v
  }
}

// ── configuration ────────────────────────────────────────────────────────────
const BASE = process.env.PERF_BASE || 'http://localhost:3000'
const BASELINE_PATH = process.env.PERF_BASELINE_PATH || '/api/especes/24337/identite'
const WARMUP = parseInt(process.env.PERF_WARMUP ?? '3', 10)
const SAMPLES = parseInt(process.env.PERF_SAMPLES ?? '11', 10)
const DB_SCHEMA = process.env.DB_SCHEMA ?? 'web'
const THRESHOLDS_FILE = path.join(ROOT, 'scripts', 'perf', 'thresholds.json')
const RUNS_DIR = path.join(ROOT, 'docs', 'perf', 'runs')

interface Item {
  key: string
  apiTemplate: string // sans /api/ ni slash de tête (pour la résolution route.ts du smoke)
  routePath: string // chemin concret canonique (l'app est en trailingSlash: true → slash final obligatoire, sinon 308)
  isBaseline?: boolean
}

// L'app tourne en `trailingSlash: true` : sans slash final, chaque route répond 308
// puis 200 — un hop réseau parasite dans la mesure. On cible l'URL canonique directement.
const slash = (p: string) => (p.endsWith('/') ? p : p + '/')

const taxon = (label: string, rang: string, cdRef: number, feed: string): Item => ({
  key: `${label}:${feed}`,
  apiTemplate: `taxons/[rang]/[cd_ref]/${feed}`,
  routePath: slash(`/api/taxons/${rang}/${cdRef}/${feed}`),
})
const espece = (label: string, cdRef: number, feed: string): Item => ({
  key: `${label}:${feed}`,
  apiTemplate: `especes/[cd_ref]/${feed}`,
  routePath: slash(`/api/especes/${cdRef}/${feed}`),
})

// Étalon : lookup 1 ligne, plancher stable, HORS du jeu de cibles.
const BASELINE: Item = {
  key: 'baseline',
  apiTemplate: BASELINE_PATH.replace(/^\/api\//, '').replace(/\/+$/, '').replace(/\/\d+\//g, '/[cd_ref]/'),
  routePath: slash(BASELINE_PATH),
  isBaseline: true,
}

// Cibles v1 (§Périmètre) : supra Aves 185961 + Animalia 183716 × 4 feeds ; espèce rare 24337 × 2 feeds.
const TARGETS: Item[] = [
  ...['stats', 'especes', 'structure', 'statuts'].map((f) => taxon('aves', 'classe', 185961, f)),
  ...['stats', 'especes', 'structure', 'statuts'].map((f) => taxon('animalia', 'regne', 183716, f)),
  espece('espece-rare', 24337, 'stats'),
  espece('espece-rare', 24337, 'observations'),
]

const ITEMS: Item[] = [BASELINE, ...TARGETS]

const log = (s = '') => console.log(s)

// ── mode smoke : sans DB ni serveur (story §3) ──────────────────────────────
function smoke(): number {
  log('═'.repeat(72))
  log('SMOKE — wiring du harnais perf (sans DB, sans serveur)')
  log('═'.repeat(72))
  let broken = 0
  for (const it of ITEMS) {
    const file = routeFileForTemplate(it.apiTemplate)
    const exists = fs.existsSync(path.join(ROOT, file))
    log(`  ${exists ? '✓' : '✗'} ${it.key.padEnd(22)} → ${file}${exists ? '' : '  ⟵ INTROUVABLE (route renommée/déplacée ?)'}`)
    if (!exists) broken++
  }

  // thresholds.json optionnel — s'il existe, il doit être bien formé.
  if (fs.existsSync(THRESHOLDS_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(THRESHOLDS_FILE, 'utf8'))
      const ok = raw && typeof raw.build_mode === 'string' && raw.targets && typeof raw.targets === 'object'
      log(`  ${ok ? '✓' : '✗'} thresholds.json bien formé (build_mode=${raw?.build_mode})`)
      if (!ok) broken++
    } catch (e) {
      log(`  ✗ thresholds.json ILLISIBLE : ${(e as Error).message}`)
      broken++
    }
  } else {
    log('  · thresholds.json absent (normal en CI — aucune assertion de temps ici)')
  }

  log('─'.repeat(72))
  if (broken === 0) {
    log(`SMOKE OK — ${ITEMS.length} routes résolues, wiring intact. (aucune mesure de temps : c'est voulu)`)
    return 0
  }
  log(`SMOKE ÉCHEC — ${broken} problème(s) de wiring. L'instrument de mesure est cassé, réparer AVANT de mesurer.`)
  return 1
}

// ── mesure d'un GET (wall-clock request→body complet) ────────────────────────
interface Hit {
  ms: number
  status: number
  bytes: number
}
async function timeGet(url: string): Promise<Hit> {
  const t0 = performance.now()
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' } })
    const buf = await res.arrayBuffer()
    return { ms: performance.now() - t0, status: res.status, bytes: buf.byteLength }
  } catch {
    return { ms: performance.now() - t0, status: 0, bytes: 0 }
  }
}

// ── RTT DB mesuré (médiane 10× SELECT 1) — best-effort, jamais supposé ───────
async function measureRttMs(): Promise<number | 'unmeasured'> {
  let PoolCtor: typeof import('pg').Pool
  try {
    PoolCtor = (await import('pg')).Pool
  } catch {
    return 'unmeasured'
  }
  const pool = new PoolCtor({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    max: 2,
    connectionTimeoutMillis: 4000,
  })
  try {
    await pool.query('SELECT 1') // handshake + warm (jeté)
    const samples: number[] = []
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now()
      await pool.query('SELECT 1')
      samples.push(performance.now() - t0)
    }
    return Math.round(median(samples))
  } catch {
    return 'unmeasured'
  } finally {
    await pool.end().catch(() => {})
  }
}

function gitInfo(): { commit: string; dirty: boolean } {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', cwd: ROOT }).trim()
    const status = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8', cwd: ROOT }).trim()
    return { commit, dirty: status.length > 0 }
  } catch {
    return { commit: 'NO_VCS', dirty: false }
  }
}

interface Measured {
  key: string
  isBaseline: boolean
  p50: number
  min: number
  max: number
  n: number
  routePath: string
  badStatus: number[] // statuts != 200 rencontrés
}

async function runRoundRobin(): Promise<Measured[]> {
  const samples = new Map<string, number[]>()
  const bad = new Map<string, Set<number>>()
  for (const it of ITEMS) {
    samples.set(it.key, [])
    bad.set(it.key, new Set())
  }
  const rounds = WARMUP + SAMPLES
  for (let r = 0; r < rounds; r++) {
    const phase = r < WARMUP ? 'warmup' : 'mesuré'
    for (const it of ITEMS) {
      const hit = await timeGet(BASE + it.routePath)
      if (r >= WARMUP) {
        samples.get(it.key)!.push(hit.ms)
        if (hit.status !== 200) bad.get(it.key)!.add(hit.status)
      }
    }
    log(`  round ${String(r + 1).padStart(2)}/${rounds} (${phase})`)
  }
  return ITEMS.map((it) => {
    const s = samples.get(it.key)!
    return {
      key: it.key,
      isBaseline: !!it.isBaseline,
      p50: Math.round(median(s)),
      min: s.length ? Math.round(Math.min(...s)) : NaN,
      max: s.length ? Math.round(Math.max(...s)) : NaN,
      n: s.length,
      routePath: it.routePath,
      badStatus: [...bad.get(it.key)!],
    }
  })
}

interface ThresholdsFile {
  build_mode: BuildMode
  recorded_at: string
  commit: string
  baseline_path: string
  warmup: number
  samples: number
  targets: Record<string, { ratio: number; threshold: number }>
}

function readThresholds(): ThresholdsFile | null {
  if (!fs.existsSync(THRESHOLDS_FILE)) return null
  return JSON.parse(fs.readFileSync(THRESHOLDS_FILE, 'utf8')) as ThresholdsFile
}

function writeRunFile(header: ExecHeader, baselineP50: number, ratioRows: RatioRow[], measured: Measured[]) {
  fs.mkdirSync(RUNS_DIR, { recursive: true })
  const isRecord = header.mode === 'record'
  const verdictHead = isRecord ? 'seuil (×1,5)' : 'seuil'
  const verdictCol = isRecord ? 'enregistré' : 'verdict'
  const ratioTable = [
    `| Cible | ratio p50 | ${verdictHead} | ${verdictCol} |`,
    `|---|--:|--:|:--|`,
    ...ratioRows.map((r) => `| ${r.key} | ${fmt(r.ratio)} | ${r.threshold === null ? '—' : fmt(r.threshold)} | ${r.verdict} |`),
  ].join('\n')
  const msTable = [
    `| Item | p50 ms | min | max | n | statuts≠200 |`,
    `|---|--:|--:|--:|--:|:--|`,
    ...measured.map((m) => `| ${m.key} | ${fmt(m.p50)} | ${fmt(m.min)} | ${fmt(m.max)} | ${m.n} | ${m.badStatus.length ? m.badStatus.join(',') : '—'} |`),
  ].join('\n')

  const content = [
    `# Perf run ${header.run_id}`,
    ``,
    `## En-tête d'exécution`,
    '```yaml',
    formatHeaderYaml(header),
    '```',
    ``,
    `## Verdict — RATIOS (le contrat de lecture : jamais une ms comme verdict)`,
    ``,
    `Étalon \`${header.baseline_path}\` — p50 = ${baselineP50} ms. Les ratios ci-dessous sont cible/étalon.`,
    ``,
    ratioTable,
    ``,
    `## Annexe — millisecondes (INSÉPARABLE de l'en-tête ci-dessus, jamais citée seule)`,
    ``,
    `> ⚠️ Ces ms ne valent QUE sous l'en-tête d'exécution ci-dessus (target_url, build_mode, db_rtt_ms).`,
    `> Recopiées ailleurs sans lui, elles redeviennent le mensonge que ce harnais existe pour tuer.`,
    ``,
    msTable,
    ``,
  ].join('\n')

  const file = path.join(RUNS_DIR, `${header.run_id}.md`)
  fs.writeFileSync(file, content, 'utf8')
  return file
}

const fmt = (n: number) => (Number.isFinite(n) ? String(n) : 'NaN')

interface RatioRow {
  key: string
  ratio: number
  threshold: number | null
  verdict: string
}

async function timedRun(mode: RunMode): Promise<number> {
  // ── refus n°1 : pas de build_mode, pas de mesure (story §2) ───────────────
  const buildMode = parseBuildMode(process.env.PERF_BUILD_MODE)
  if (!buildMode) {
    log('REFUS : PERF_BUILD_MODE absent ou invalide (attendu: dev | prod).')
    log('Une mesure sans son mode de build est une mesure fausse (story §2). Exemples :')
    log('  PERF_BUILD_MODE=dev  npm run perf:fiches -- --record          # contre next dev')
    log('  PERF_BUILD_MODE=prod PERF_BASE=https://…netlify.app npm run perf:fiches')
    return 2
  }

  log('═'.repeat(72))
  log(`Harnais perf RELATIF — mode ${mode} — cible ${BASE}`)
  log(`warm-up ${WARMUP} jetés + ${SAMPLES} mesurés, round-robin, verdict médiane p50`)
  log('═'.repeat(72))

  // ── en-tête d'exécution (mesuré, jamais supposé) ──────────────────────────
  log('Mesure du RTT DB (médiane 10× SELECT 1)…')
  const dbRtt = await measureRttMs()
  const { commit, dirty } = gitInfo()
  const header: ExecHeader = {
    run_id: runIdNow(new Date()),
    commit,
    dirty,
    build_mode: buildMode,
    db_host_class: dbHostClass(process.env.DB_HOST),
    db_rtt_ms: dbRtt,
    pool_warm: WARMUP > 0,
    machine: `${os.platform()} ${os.arch()}, ${os.release()}`,
    db_schema: DB_SCHEMA,
    target_url: BASE,
    mode,
    baseline_path: BASELINE_PATH,
  }

  log('\nEn-tête d\'exécution :')
  log(formatHeaderYaml(header).split('\n').map((l) => '  ' + l).join('\n'))

  // ── mesure ────────────────────────────────────────────────────────────────
  log('\nMesure round-robin :')
  const measured = await runRoundRobin()
  const baseline = measured.find((m) => m.isBaseline)!
  // ⚠️ La garde regarde le STATUT, pas seulement le temps : `timeGet` attrape l'exception
  // réseau et renvoie {status:0, ms:>0}. Un serveur down ou une route 500 rapide donne un
  // p50>0 et n>0 — sans ce test sur badStatus, le ratio serait calculé sur des réponses
  // d'erreur et le verdict pourrait sortir VERT. C'est précisément le faux-négatif que ce
  // harnais existe pour tuer.
  if (!(baseline.p50 > 0) || baseline.n === 0 || baseline.badStatus.length > 0) {
    const statusNote = baseline.badStatus.length
      ? ` L'étalon a renvoyé des statuts ≠ 200 (${baseline.badStatus.join(',')}) — serveur down, route cassée ou 308 non suivi : la mesure n'est PAS fiable.`
      : ''
    log(`\nÉCHEC : l'étalon (${BASELINE_PATH}) n'a pas répondu correctement (p50=${baseline.p50}, n=${baseline.n}).` +
      `${statusNote} Le serveur cible tourne-t-il sur ${BASE} ? Pas de ratio fiable sans étalon sain.`)
    return 1
  }

  const ratios: Record<string, number> = {}
  for (const m of measured) {
    if (m.isBaseline) continue
    ratios[m.key] = computeRatio(m.p50, baseline.p50)
  }

  // ── mode record : (ré)écrit les seuils (ratio ×1,5) ───────────────────────
  if (mode === 'record') {
    // Ne jamais calibrer des seuils sur des réponses d'erreur : un seuil ×1,5 issu d'un 500
    // rapide empoisonnerait SILENCIEUSEMENT toutes les assertions futures. On refuse, on ne récolte pas.
    const poisoned = measured.filter((m) => !m.isBaseline && m.badStatus.length > 0)
    if (poisoned.length) {
      log(`\n❌ REFUS D'ENREGISTREMENT : ${poisoned.length} cible(s) ont renvoyé des statuts ≠ 200 ` +
        `(${poisoned.map((m) => `${m.key}:${m.badStatus.join('/')}`).join(', ')}).`)
      log(`Calibrer des seuils sur des réponses d'erreur empoisonnerait toutes les assertions futures. ` +
        `Corriger les routes (serveur lancé ? build à jour ?) puis relancer --record.`)
      return 1
    }
    const targets: Record<string, { ratio: number; threshold: number }> = {}
    const ratioRows: RatioRow[] = []
    for (const [key, r] of Object.entries(ratios)) {
      const th = thresholdFromRatio(r)
      targets[key] = { ratio: r, threshold: th }
      ratioRows.push({ key, ratio: r, threshold: th, verdict: 'enregistré' })
    }
    const file: ThresholdsFile = {
      build_mode: buildMode,
      recorded_at: header.run_id,
      commit,
      baseline_path: BASELINE_PATH,
      warmup: WARMUP,
      samples: SAMPLES,
      targets,
    }
    fs.mkdirSync(path.dirname(THRESHOLDS_FILE), { recursive: true })
    fs.writeFileSync(THRESHOLDS_FILE, JSON.stringify(file, null, 2) + '\n', 'utf8')
    printRatios(baseline.p50, ratioRows)
    const runFile = writeRunFile(header, baseline.p50, ratioRows, measured)
    log(`\n✅ Seuils enregistrés (${Object.keys(targets).length} cibles, ×1,5) → ${rel(THRESHOLDS_FILE)}`)
    log(`   Run archivé → ${rel(runFile)}`)
    log(`   Relance sans --record pour asserter contre ces seuils (même build_mode="${buildMode}").`)
    return 0
  }

  // ── mode assert : compare aux seuils enregistrés ──────────────────────────
  const thresholds = readThresholds()
  if (!thresholds) {
    log(`\nREFUS D'ASSERTION : aucun seuil enregistré (${rel(THRESHOLDS_FILE)} absent).`)
    log('Les seuils ne sont jamais inventés a priori (story §1). Lance d\'abord :')
    log('  npm run perf:fiches -- --record')
    return 1
  }
  // refus n°2 : deux build_mode ne se soustraient pas (story §2)
  const refusal = refuseCrossBuildMode(buildMode, thresholds.build_mode)
  if (refusal) {
    log('\n' + refusal)
    return 1
  }
  const thMap: Record<string, number> = {}
  for (const [key, v] of Object.entries(thresholds.targets)) thMap[key] = v.threshold
  const verdict = computeVerdict(ratios, thMap)
  // Un ratio calculé sur une réponse ≠ 200 n'est pas une mesure de perf : il ne doit JAMAIS
  // pouvoir passer. On force l'échec de la ligne concernée, indépendamment du seuil.
  const badByKey = new Map(measured.map((m) => [m.key, m.badStatus]))
  let anyBad = false
  const ratioRows: RatioRow[] = verdict.rows.map((row) => {
    const bad = badByKey.get(row.key) ?? []
    if (bad.length) {
      anyBad = true
      return { key: row.key, ratio: row.ratio, threshold: row.threshold, verdict: `✗ statuts≠200 (${bad.join(',')}) — ratio NON fiable` }
    }
    return {
      key: row.key,
      ratio: row.ratio,
      threshold: row.threshold,
      verdict: row.pass ? '✓ PASS' : `✗ ${row.reason ?? 'FAIL'}`,
    }
  })
  printRatios(baseline.p50, ratioRows)
  const runFile = writeRunFile(header, baseline.p50, ratioRows, measured)
  log(`\nRun archivé → ${rel(runFile)}`)
  log(`Seuils : enregistrés le ${thresholds.recorded_at} (commit ${thresholds.commit}, build_mode="${thresholds.build_mode}").`)
  if (verdict.pass && !anyBad) {
    log(`\n✅ VERDICT : tous les ratios sous leur seuil. Pas de régression relative.`)
    return 0
  }
  if (anyBad) {
    log(`\n❌ VERDICT : au moins une cible a renvoyé des statuts ≠ 200 — un ratio calculé sur une réponse d'erreur n'est PAS une mesure de perf. Corriger la route AVANT de conclure.`)
  }
  const off = verdict.rows.filter((r) => !r.pass).length
  if (off) log(`\n❌ VERDICT : ${off} cible(s) hors seuil. Régression relative (ou re-calibrer si l'env a changé).`)
  return 1
}

function printRatios(baselineP50: number, rows: RatioRow[]) {
  log(`\nRATIOS (étalon p50 = ${baselineP50} ms) :`)
  log('  ' + 'Cible'.padEnd(24) + 'ratio'.padStart(9) + 'seuil'.padStart(9) + '  verdict')
  for (const r of rows) {
    log('  ' + r.key.padEnd(24) + fmt(r.ratio).padStart(9) + (r.threshold === null ? '—' : fmt(r.threshold)).padStart(9) + '  ' + r.verdict)
  }
}

const rel = (p: string) => path.relative(ROOT, p)

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes('--smoke')) {
    process.exit(smoke())
  }
  const mode: RunMode = argv.includes('--record') ? 'record' : 'assert'
  process.exit(await timedRun(mode))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
