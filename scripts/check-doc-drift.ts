// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDIEN LIBÉRABLE — story 22-2 (Epic 22, « le grand nettoyage »).
 *
 * RÉGIME DIFF : il ne regarde pas l'arbre, il regarde ce que la PR CHANGE.
 * Mécanisme : tout fichier touché qui porte une ancre `@invariant:INV-xxx` exige
 *   · soit que le diff modifie la ligne de registre de INV-xxx,
 *   · soit une valve `@invariant-unchanged:INV-xxx` (commit ou corps de PR),
 *   · soit une ligne `drift-allow:` valide, dans le budget et non expirée.
 * Sinon → exit ≠ 0.
 *
 * ⚠️ AUCUN SKIP GLOBAL (AC2). Pas de `--skip`, pas de `SKIP_INVARIANTS=1`, pas de
 * `[skip invariants]`. Une valve DOIT citer l'ID qu'elle libère : c'est ce qui la
 * rend coûteuse et visible. Un skip gratuit est un skip invisible — donc mort à l'usage.
 *
 * ⚠️ Ce script n'imprime JAMAIS le message de succès verbatim : sa source unique est
 * `check-anchors.ts` (le hard block). Voir aussi DEGRADED_PREFIX ci-dessous.
 *
 * Usage : npx tsx scripts/check-doc-drift.ts [--base <ref>]
 */
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { extractAnchorIds, isInScanScope, parseRegistry, type ScannedFile } from './check-anchors'

const REPO_ROOT = path.resolve(__dirname, '..')
const REGISTRY_PATH = 'docs/invariants/README.md'
const DRIFT_BUDGET_PATH = 'docs/invariants/DRIFT-BUDGET'

/**
 * Journal des métriques (story 22-5, décision D7).
 *
 * ⚠️ Il vit HORS de `docs/invariants/` — délibérément. `check-invariant-triggers.ts`
 * s'acquitte pour l'INTÉGRALITÉ d'un diff dès qu'une ligne sous `docs/invariants/` est
 * touchée : un journal rangé là neutraliserait le 3ᵉ gardien à chaque écriture. Le second
 * chemin d'acquittement (`/INV-\d{3}/` sur tout fichier scannable) est fermé, lui, par
 * l'entrée correspondante de `SELF_EXCLUDES`.
 */
export const JOURNAL_PATH = 'docs/invariants-metriques.md'

/** Fenêtre de tolérance d'une ligne `drift-allow:` (AC4). */
export const TTL_DAYS = 90

/**
 * Seuil « proche du TTL » — DÉRIVÉ de `TTL_DAYS`, jamais une constante magique : une
 * deuxième constante indépendante dériverait le jour où `TTL_DAYS` bouge, et le rapport
 * annoncerait une échéance fausse avec l'autorité d'un chiffre.
 */
export const EXPIRING_SOON_DAYS = Math.round(TTL_DAYS / 6)

/**
 * En-tête du MODE DÉGRADÉ. Distinct — et volontairement PAS rassurant — du message
 * de succès de check-anchors.ts : un vert dégradé qui se déguiserait en vert plein
 * reproduirait exactement la faute logique « CI verte = docs vrais ».
 */
export const DEGRADED_PREFIX = 'Vérification de dérive NON EFFECTUÉE (mode dégradé).'

// ── Résolution de la base de diff (extractible — réutilisée en 22-4) ─────────

export interface DiffBase {
  base: string
  /** D'où vient la base (message de diagnostic). */
  source: 'argument' | 'GITHUB_BASE_REF' | 'défaut'
}

/** Pure : ne touche pas à git, ne vérifie pas que la ref existe (cf. `gitDiffFiles`). */
export function resolveDiffBase(input: {
  argBase?: string
  env?: Record<string, string | undefined>
}): DiffBase {
  const env = input.env ?? {}
  if (input.argBase) return { base: input.argBase, source: 'argument' }
  if (env.GITHUB_BASE_REF) return { base: `origin/${env.GITHUB_BASE_REF}`, source: 'GITHUB_BASE_REF' }
  return { base: 'origin/main', source: 'défaut' }
}

/**
 * Lecture de `--base` dans argv. Réouverture §4.1 : `--base` SANS valeur retombait en
 * silence sur env/défaut — le gardien vérifiait un AUTRE diff que celui demandé, en vert.
 * L'erreur doit être BRUYANTE (exit 1 côté `main()`), jamais un repli.
 */
export function parseBaseArg(argv: string[]): { argBase?: string; error?: string } {
  const i = argv.indexOf('--base')
  if (i === -1) return {}
  const v = argv[i + 1]
  if (!v || v.startsWith('--')) {
    return { error: '--base exige une valeur (ref git) — un repli silencieux vérifierait un autre diff que celui demandé.' }
  }
  return { argBase: v }
}

/**
 * IDs dont la LIGNE DE REGISTRE bouge dans le patch (lignes ajoutées/retirées seulement).
 *
 * ⚠️ Réouverture §4.1 (F16) : seule une RANGÉE DE TABLE compte, identifiée par son ID en
 * 1ʳᵉ colonne. Accepter tout `INV-\d{3}` sur une ligne ± faisait qu'une typo corrigée au
 * §Mini-runbook (qui cite des IDs en prose) libérait les homes de l'ID sans valve ni
 * trace rétro. Et un ID cité dans l'ÉNONCÉ d'une autre ligne ne compte pas non plus.
 */
export function parseRegistryDiffIds(patch: string): Set<string> {
  const ids = new Set<string>()
  for (const line of patch.split('\n')) {
    if (!/^[+-]/.test(line) || /^(\+\+\+|---)/.test(line)) continue
    const row = line.slice(1).trim()
    if (!row.startsWith('|')) continue
    const firstCell = row.split('|')[1]?.trim() ?? ''
    if (/^INV-\d{3}$/.test(firstCell)) ids.add(firstCell)
  }
  return ids
}

/**
 * Valves `@invariant-unchanged:ID`. La regex EXIGE l'ID : une valve anonyme ne libère
 * rien, et aucune autre forme d'échappement n'est reconnue (AC2).
 */
export function extractValveIds(text: string): string[] {
  const ids: string[] = []
  for (const m of text.matchAll(/@invariant-unchanged:\s*(INV-\d{3})/g)) {
    if (!ids.includes(m[1])) ids.push(m[1])
  }
  return ids
}

// ── DRIFT-BUDGET ─────────────────────────────────────────────────────────────

export interface DriftAllow {
  id: string
  raison: string
  /** `YYYY-MM-DD`. */
  date: string
  line: number
}

export interface DriftBudget {
  budget: number
  allows: DriftAllow[]
  errors: string[]
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Parse `docs/invariants/DRIFT-BUDGET`. Erreurs SYNTAXIQUES seulement (une valve
 * illisible ne libère rien) ; les erreurs sémantiques — ID inconnu, TTL, budget —
 * sont évaluées par `evaluateDrift`, qui seul connaît le registre et `now`.
 */
export function parseDriftBudget(source: string): DriftBudget {
  const errors: string[] = []
  const allows: DriftAllow[] = []
  let budget = 0
  let budgetSeen = false

  source.split('\n').forEach((raw, i) => {
    const line = raw.trim()
    const n = i + 1
    if (!line || line.startsWith('#')) return

    const budgetMatch = line.match(/^BUDGET:\s*(\d+)$/)
    if (budgetMatch) {
      // Réouverture §4.1 : un second `BUDGET:` gagnait EN SILENCE — relever le budget
      // en fin de fichier passait inaperçu dans un diff qui n'affiche pas la 1ʳᵉ ligne.
      if (budgetSeen) {
        errors.push(`DRIFT-BUDGET l.${n} : BUDGET: dupliqué — le dernier gagnerait en silence.`)
        return
      }
      budget = Number(budgetMatch[1])
      budgetSeen = true
      return
    }

    if (!line.startsWith('drift-allow:')) {
      errors.push(`DRIFT-BUDGET l.${n} : ligne non reconnue → « ${line} »`)
      return
    }

    // ⚠️ Réouverture §4.1 : la RAISON peut elle-même contenir un tiret cadratin
    // (« refacto — voir ADR-3 »). Un split strict en 3 cassait la valve sur une ligne
    // dont les trois champs sont pourtant tous présents : ID = premier morceau,
    // DATE = dernier, raison = tout le milieu rejoint.
    const parts = line.slice('drift-allow:'.length).split('—').map((p) => p.trim())
    if (parts.length < 3) {
      errors.push(
        `DRIFT-BUDGET l.${n} : format attendu « drift-allow: INV-xxx — raison — YYYY-MM-DD » → « ${line} »`
      )
      return
    }
    const id = parts[0]
    const date = parts[parts.length - 1]
    const raison = parts.slice(1, -1).join(' — ')
    if (!/^INV-\d{3}$/.test(id)) {
      errors.push(`DRIFT-BUDGET l.${n} : ID « ${id} » non conforme au schéma INV-xxx.`)
      return
    }
    if (!raison) {
      errors.push(`DRIFT-BUDGET l.${n} : raison vide (obligatoire).`)
      return
    }
    if (!ISO_DATE_RE.test(date) || Number.isNaN(Date.parse(date))) {
      errors.push(`DRIFT-BUDGET l.${n} : date « ${date} » non ISO (YYYY-MM-DD attendu).`)
      return
    }
    allows.push({ id, raison, date, line: n })
  })

  if (!budgetSeen) errors.push('DRIFT-BUDGET : déclaration « BUDGET: n » absente.')
  return { budget, allows, errors }
}

// ── Classification TTL (extraite pour 22-5 — D6) ─────────────────────────────

export interface ClassifiedAllows {
  /** Non expirées : elles libèrent et consomment le budget. */
  active: DriftAllow[]
  /** Au-delà de `DATE + TTL_DAYS` : ne libèrent plus rien et ne consomment plus. */
  expired: DriftAllow[]
  /** Sous-ensemble d'`active` dont l'échéance tombe dans les `EXPIRING_SOON_DAYS` jours. */
  expiringSoon: DriftAllow[]
}

/** Échéance UTC d'une ligne `drift-allow:` (`date + TTL_DAYS`). */
export function allowDeadline(allow: DriftAllow): Date {
  const d = new Date(`${allow.date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + TTL_DAYS)
  return d
}

/**
 * Fonction PURE, extraite d'`evaluateDrift` pour la story 22-5 : le rapport de métriques
 * (`scripts/inv-metrics.ts`) doit nommer les dérives proches du TTL, et re-dériver la
 * logique de son côté aurait produit deux vérités sur la même échéance — « une constante
 * dupliquée est un mensonge en attente ».
 *
 * ⚠️ Elle ne connaît NI le registre NI le budget : les lignes d'ID inconnu sont écartées
 * en amont par `evaluateDrift` (seul détenteur du registre), et le dépassement de budget
 * se compte sur les LIGNES actives, pas ici.
 */
export function classifyAllows(input: { allows: DriftAllow[]; now: Date }): ClassifiedAllows {
  const active: DriftAllow[] = []
  const expired: DriftAllow[] = []
  const expiringSoon: DriftAllow[] = []
  const soonMs = EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000

  for (const allow of input.allows) {
    const deadline = allowDeadline(allow)
    if (input.now.getTime() > deadline.getTime()) {
      expired.push(allow)
      continue
    }
    active.push(allow)
    if (deadline.getTime() - input.now.getTime() <= soonMs) expiringSoon.push(allow)
  }

  return { active, expired, expiringSoon }
}

// ── Évaluation ───────────────────────────────────────────────────────────────

export interface Release {
  /** `inv-none` est produit par `check-invariant-triggers.ts` (22-4), pas par ce script. */
  marker: '@invariant-unchanged' | 'drift-allow' | 'inv-none'
  /**
   * Absent pour `inv-none` SEULEMENT : ce marqueur déclare précisément qu'AUCUN invariant
   * n'est en jeu — lui inventer un ID de remplissage rendrait la trace rétro mensongère.
   */
  id?: string
  detail: string
  date?: string
}

export interface EvaluateDriftInput {
  registrySource: string
  /** Fichiers touchés par le diff, avec leur contenu (les supprimés sont omis). */
  changedFiles: ScannedFile[]
  registryDiffIds: Set<string>
  valveIds: Set<string>
  driftBudgetSource: string | null
  /** Injecté : sinon le TTL ne serait pas testable et le test pourrirait tout seul. */
  now: Date
}

/**
 * Régime d'une erreur (story 22-5, décision D6).
 *
 * ⚠️ CE TYPAGE N'EST PAS COSMÉTIQUE. Sans lui, les quatre régimes tombent dans le même
 * tableau et M2 (« un mensonge doc attrapé avant merge ») compterait un TTL périmé un mardi
 * comme un mensonge documentaire attrapé. **Seul `drift` est une vraie dérive** — c'est-à-dire
 * un fichier ancré touché sans mise à jour de sa ligne de registre.
 *
 * ⚠️ Et même `drift` reste PROCÉDURAL : « tu as touché un fichier ancré sans mettre à jour
 * la ligne », pas « tu as écrit un mensonge ». D'où le libellé « candidat » côté rapport.
 */
export type DriftErrorKind = 'drift' | 'budget' | 'ttl' | 'syntax'

export interface DriftError {
  kind: DriftErrorKind
  /** Message VERBATIM, inchangé depuis 22-2 (contrat de sortie, sous assertion de test). */
  message: string
  /** Renseignés pour `kind === 'drift'` uniquement (matière de la ligne de blocage). */
  id?: string
  path?: string
}

export interface DriftResult {
  /** Projection texte, ORDRE ET CONTENU INCHANGÉS depuis 22-2 (le contrat de `main()`). */
  errors: string[]
  /** Même liste, typée par régime (D6). Source unique : `errors` en est dérivé. */
  typedErrors: DriftError[]
  releases: Release[]
}

/** Fonction PURE : aucun accès disque, aucun git, aucune horloge implicite. */
export function evaluateDrift(input: EvaluateDriftInput): DriftResult {
  const typedErrors: DriftError[] = []
  const fail = (kind: DriftErrorKind, message: string, extra: { id?: string; path?: string } = {}) =>
    typedErrors.push({ kind, message, ...extra })
  const releases: Release[] = []
  const known = new Set(parseRegistry(input.registrySource).entries.map((e) => e.id))

  // 1. DRIFT-BUDGET : syntaxe, ID connu, TTL, budget.
  const activeAllows = new Map<string, DriftAllow>()
  // Compté sur les LIGNES, pas sur les IDs : deux lignes actives pour le même ID
  // consomment deux unités de budget. Sinon on pourrait empiler des dérives
  // gratuitement en recyclant un ID — le budget cesserait d'être un frein.
  let activeCount = 0
  if (input.driftBudgetSource !== null) {
    const parsed = parseDriftBudget(input.driftBudgetSource)
    for (const e of parsed.errors) fail('syntax', e)

    // ⚠️ Les lignes sont re-parcourues DANS L'ORDRE DU FICHIER : `classifyAllows` groupe
    // par régime, or l'ordre des messages est un contrat de 22-2 (lu par un humain qui
    // corrige le fichier de haut en bas).
    const eligible = parsed.allows.filter((a) => known.has(a.id))
    const expiredLines = new Set(classifyAllows({ allows: eligible, now: input.now }).expired.map((a) => a.line))

    for (const allow of parsed.allows) {
      if (!known.has(allow.id)) {
        // Un ID absent du registre n'est pas une dérive : c'est une valve ILLISIBLE.
        fail('syntax', `DRIFT-BUDGET l.${allow.line} : ${allow.id} est inconnu du registre.`)
        continue
      }
      // ⚠️ Réouverture §4.1 (F17) : le TTL borne la FIN de vie, pas le début — sans borne
      // supérieure, « drift-allow: INV-001 — flemme — 2099-01-01 » restait active 26 000
      // jours. Une dérive s'horodate au jour où elle est constatée, jamais en avance.
      // Kind `syntax` (valve invalide), pas `ttl` : M2 ne doit pas la compter.
      if (new Date(`${allow.date}T00:00:00Z`).getTime() > input.now.getTime()) {
        fail(
          'syntax',
          `DRIFT-BUDGET l.${allow.line} : date « ${allow.date} » dans le FUTUR — le TTL serait contourné. ` +
            `Dater du jour de la constatation.`
        )
        continue // ne libère rien et ne consomme pas le budget
      }
      if (expiredLines.has(allow.line)) {
        fail(
          'ttl',
          `DRIFT-BUDGET l.${allow.line} : ${allow.id} a EXPIRÉ (TTL ${TTL_DAYS} j depuis ${allow.date}). ` +
            `Résoudre la dérive ou re-dater consciemment.`
        )
        continue // une ligne expirée ne libère plus et ne consomme plus le budget
      }
      activeCount++
      activeAllows.set(allow.id, allow)
    }

    if (activeCount > parsed.budget) {
      fail(
        'budget',
        `DRIFT-BUDGET : ${activeCount} dérive(s) active(s) pour un budget de ${parsed.budget}. ` +
          `Relever BUDGET est un acte conscient et visible dans le diff — c'est le but.`
      )
    }
  }

  // 2. Libération par registre ou valve : tout fichier ancré touché exige registre OU valve OU drift-allow.
  for (const file of input.changedFiles) {
    // §4.1 : même surface que le hard block (SCAN_ROOTS + exclusions), via la définition
    // COMMUNE — un fichier hors racine est invisible à check-anchors, exiger une ligne de
    // registre que le hard block ne peut pas vérifier rendrait les deux gardiens incohérents.
    if (!isInScanScope(file.path)) continue
    for (const id of extractAnchorIds(file.content)) {
      if (input.registryDiffIds.has(id)) continue

      if (input.valveIds.has(id)) {
        releases.push({
          marker: '@invariant-unchanged',
          id,
          detail: `${file.path} — invariant déclaré intact par la valve du diff`,
        })
        continue
      }

      const allow = activeAllows.get(id)
      if (allow) {
        releases.push({
          marker: 'drift-allow',
          id,
          detail: `${file.path} — ${allow.raison}`,
          date: allow.date,
        })
        continue
      }

      fail(
        'drift',
        `${file.path} porte @invariant:${id} : mettre à jour la ligne de registre de ${id}, ` +
          `ou porter @invariant-unchanged:${id} dans le commit / le corps de PR.`,
        { id, path: file.path }
      )
    }
  }

  return { errors: typedErrors.map((e) => e.message), typedErrors, releases }
}

// ── Trace rétro (AC5) ────────────────────────────────────────────────────────

/**
 * Bloc de trace des libérations effectives. Imprimé MÊME QUAND LE RUN EST VERT :
 * une désactivation silencieuse est précisément le trou que l'AC5 ferme.
 * Aucune écriture de fichier — le log CI est le support (lecteur : story 22-5).
 */
export function formatTraceRetro(releases: Release[]): string {
  if (!releases.length) return ''
  const lines = releases.map(
    (r) => `  · ${r.marker}${r.id ? `  ${r.id}` : ''}${r.date ? `  (${r.date})` : ''}  ${r.detail}`
  )
  return ['── TRACE RÉTRO ──', ...lines, '─────────────────'].join('\n')
}

// ── Blocages enregistrés (story 22-5, décisions D2/D6) ───────────────────────

/**
 * ⚠️ CE BLOC CASSE DÉLIBÉRÉMENT UN INVARIANT DE DESIGN DE 22-2 (« les gardiens n'écrivent
 * aucun fichier », cf. `formatTraceRetro` ci-dessus). Décision D2, prise en connaissance de
 * cause : sans persistance, la métrique M2 (« ≥ 1 mensonge doc attrapé avant merge, prouvé
 * par un log CI ») dépend d'une saisie manuelle qui n'aura jamais lieu — et les logs GitHub
 * Actions expirent à 90 jours. Un dispositif qui mesure avec une preuve périmable ne mesure
 * rien ; il affiche.
 *
 * ⚠️ Deux limites, ÉCRITES et non tues (cf. en-tête du journal) :
 *   (a) le commit d'enregistrement porte `[skip ci]` — donc il saute TOUS les workflows,
 *       `e2e.yml` et `native-abi-guard.yml` compris ;
 *   (b) la ligne est écrite sur la BRANCHE DE PR : un squash-merge, un rebase ou une branche
 *       abandonnée peuvent la faire disparaître — exactement comme le log qu'elle remplace.
 */
export const JOURNAL_BLOCAGES_HEADING = 'Blocages enregistrés'

export interface BlocageLine {
  /** `YYYY-MM-DD`. */
  date: string
  /**
   * ⚠️ DISCRIMINANT DE M2 : « prouvé par un log CI ». Une ligne écrite par un run LOCAL
   * n'est pas une preuve — elle est enregistrée quand même (elle documente un vrai blocage)
   * mais `inv-metrics.ts` ne la compte PAS.
   */
  provenance: 'ci' | 'local'
  sha: string
  files: string[]
  ids: string[]
  kind: DriftErrorKind
}

/**
 * Neutralise un champ avant écriture dans `docs/invariants-metriques.md`.
 *
 * ⚠️ `docs/` est dans `SCAN_ROOTS` de `check-anchors.ts` : une ancre littérale écrite ici
 * — par exemple un chemin de fichier qui contiendrait la séquence du marqueur — serait lue
 * comme une VRAIE ancre et produirait une référence morte fantôme, donc une CI rouge sur un
 * repo sain. Et `[skip ci]` fait que PERSONNE ne relit ce commit : le rouge n'apparaîtrait
 * qu'au run suivant, sur le dos de quelqu'un d'autre.
 *
 * Le `|` est échappé (la ligne est une rangée de table Markdown) et les sauts de ligne
 * écrasés (une ligne = une ligne).
 */
export function sanitizeJournalField(value: string): string {
  return value
    .replace(/@(?=invariant)/gi, '[at]')
    .replace(/\|/g, '¦')
    .replace(/[\r\n]+/g, ' ')
    .trim()
}

/** Rangée de table Markdown, append-only. Fonction PURE — l'écriture disque vit dans `main()`. */
export function formatBlocageLine(b: BlocageLine): string {
  const cell = (v: string) => sanitizeJournalField(v) || '—'
  return `| ${cell(b.date)} | ${cell(b.provenance)} | ${cell(b.sha)} | ${cell(b.files.join(', '))} | ${cell(
    b.ids.join(', ')
  )} | ${cell(b.kind)} |`
}

/**
 * Insère `line` à la FIN de la section `## <heading>` (juste avant le titre suivant, ou en
 * fin de fichier). Fonction PURE, partagée avec `check-inv-mutation.ts` (22-5).
 *
 * Retourne la source inchangée si la section est absente : un journal amputé ne doit pas
 * faire échouer un gardien — mais l'appelant est prévenu par `sectionExists`.
 */
export function appendToSection(source: string, heading: string, line: string): string {
  const lines = source.split('\n')
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`).test(l))
  if (start === -1) return source

  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      end = i
      break
    }
  }
  // ⚠️ On colle la rangée à la FIN DE LA TABLE, pas à la fin de la section.
  //
  // Reculer sur les seules lignes VIDES ne suffit pas : les sections du journal se terminent
  // par une règle horizontale `---`, qui n'est pas vide. La rangée atterrissait alors SOUS le
  // trait, donc HORS de la table — rendue en texte brut par Markdown, sur le seul document
  // qu'un humain est censé lire 15 min par trimestre. Le §Verdicts y échappait par accident
  // (dernière section du fichier), et la fixture du test n'avait pas de `---` : la panne était
  // silencieuse côté machine et visible côté humain, soit exactement le mauvais sens.
  let insert = -1
  for (let i = end - 1; i > start; i--) {
    if (lines[i].trim().startsWith('|')) {
      insert = i + 1
      break
    }
  }
  if (insert === -1) {
    // Aucune rangée : la table n'existe pas encore. Repli sur la fin de section utile.
    insert = end
    while (insert > start + 1 && lines[insert - 1].trim() === '') insert--
  }

  return [...lines.slice(0, insert), line, ...lines.slice(insert)].join('\n')
}

/** `true` si la section auto-écrite existe — sinon l'appelant doit échouer BRUYAMMENT. */
export function sectionExists(source: string, heading: string): boolean {
  return source.split('\n').some((l) => new RegExp(`^##\\s+${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`).test(l))
}

// ── Exécution ────────────────────────────────────────────────────────────────

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' })
}

/** Corps de PR (GitHub Actions), s'il est disponible. */
function prBody(): string {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventPath || !fs.existsSync(eventPath)) return ''
  try {
    const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'))
    return typeof event?.pull_request?.body === 'string' ? event.pull_request.body : ''
  } catch {
    return ''
  }
}

/**
 * Écrit UNE rangée par run bloqué dans « Blocages enregistrés » (D2/D6).
 *
 * ⚠️ N'écrit RIEN quand aucune erreur n'est de `kind: 'drift'` — c'est tout l'objet du
 * typage : un TTL périmé ou une syntaxe cassée sont des défauts d'entretien, pas des
 * mensonges documentaires attrapés. Et rien du tout sur un run vert.
 */
function recordBlocage(typedErrors: DriftError[]): void {
  const drifts = typedErrors.filter((e) => e.kind === 'drift')
  if (!drifts.length) return

  const journalAbs = path.join(REPO_ROOT, JOURNAL_PATH)
  const warn = (why: string) =>
    console.error(`  ⚠ blocage NON enregistré (${why}) — M2 est aveugle sur ce run : ${JOURNAL_PATH}`)

  if (!fs.existsSync(journalAbs)) return warn('journal introuvable')
  const source = fs.readFileSync(journalAbs, 'utf8')
  if (!sectionExists(source, JOURNAL_BLOCAGES_HEADING)) return warn(`section « ${JOURNAL_BLOCAGES_HEADING} » absente`)

  let sha = process.env.GITHUB_SHA ?? ''
  if (!sha) {
    try {
      sha = git(['rev-parse', 'HEAD']).trim()
    } catch {
      sha = ''
    }
  }

  const line = formatBlocageLine({
    date: new Date().toISOString().slice(0, 10),
    provenance: process.env.GITHUB_ACTIONS === 'true' ? 'ci' : 'local',
    sha: sha.slice(0, 8),
    files: [...new Set(drifts.map((e) => e.path ?? ''))].filter(Boolean),
    ids: [...new Set(drifts.map((e) => e.id ?? ''))].filter(Boolean),
    kind: 'drift',
  })
  fs.writeFileSync(journalAbs, appendToSection(source, JOURNAL_BLOCAGES_HEADING, line), 'utf8')
  console.error(`  ↳ blocage enregistré dans ${JOURNAL_PATH} :\n      ${line}`)
}

/** Sortie en mode dégradé HONNÊTE — exit 0, et JAMAIS la chaîne de succès verbatim. */
function degraded(base: string, source: string, why: string): never {
  console.log(DEGRADED_PREFIX)
  console.log(
    `  Base de diff « ${base} » (${source}) : ${why} — aucun fichier ancré n'a été confronté ` +
      `au registre. Les hard blocks de check-anchors.ts, eux, ont bien tourné.`
  )
  process.exit(0)
}

function main(): void {
  const { argBase, error: baseError } = parseBaseArg(process.argv)
  if (baseError) {
    console.error(`✖ ${baseError}`)
    process.exit(1)
  }
  const { base, source } = resolveDiffBase({ argBase, env: process.env })

  const registryAbs = path.join(REPO_ROOT, REGISTRY_PATH)
  if (!fs.existsSync(registryAbs)) {
    console.error(`✖ Registre introuvable : ${REGISTRY_PATH}`)
    process.exit(1)
  }

  // Mode dégradé HONNÊTE : base inexistante (push direct, workflow_dispatch, shallow clone).
  try {
    git(['rev-parse', '--verify', base])
  } catch {
    degraded(base, source, 'ref introuvable')
  }

  // ⚠️ `rev-parse` peut réussir là où `<base>...HEAD` échoue : sur un clone SHALLOW,
  // la ref existe mais l'ancêtre commun a été tronqué (« no merge base »). Sans ce
  // filet, le gardien planterait en exit 1 sur une CI mal configurée — un rouge qui
  // ne dit rien, et qu'on désactive. Le dégradé, lui, dit ce qu'il n'a PAS vérifié.
  let changedPaths: string[]
  let registryPatch: string
  let commitMessages: string
  try {
    changedPaths = git(['diff', '--name-only', `${base}...HEAD`]).split('\n').filter(Boolean)
    registryPatch = git(['diff', `${base}...HEAD`, '--', REGISTRY_PATH])
    commitMessages = git(['log', '--format=%B', `${base}..HEAD`])
  } catch {
    degraded(base, source, 'aucun ancêtre commun avec HEAD (clone shallow ?)')
  }

  const changedFiles: ScannedFile[] = changedPaths
    .filter((p) => fs.existsSync(path.join(REPO_ROOT, p))) // les supprimés ne portent plus d'ancre
    .map((p) => ({ path: p, content: fs.readFileSync(path.join(REPO_ROOT, p), 'utf8') }))

  const budgetAbs = path.join(REPO_ROOT, DRIFT_BUDGET_PATH)

  const result = evaluateDrift({
    registrySource: fs.readFileSync(registryAbs, 'utf8'),
    changedFiles,
    registryDiffIds: parseRegistryDiffIds(registryPatch),
    valveIds: new Set(extractValveIds(`${commitMessages}\n${prBody()}`)),
    driftBudgetSource: fs.existsSync(budgetAbs) ? fs.readFileSync(budgetAbs, 'utf8') : null,
    now: new Date(),
  })

  const trace = formatTraceRetro(result.releases)
  if (trace) console.log(trace)

  if (result.errors.length) {
    console.error('✖ Dérive documentaire — bloquant (libérable via une valve NOMMANT l’ID) :')
    for (const e of result.errors) console.error(`  · ${e}`)
    recordBlocage(result.typedErrors)
    process.exit(1)
  }

  console.log(
    `Dérive vérifiée sur ${changedFiles.length} fichier(s) du diff (base ${base}, ${source}). ` +
      `Aucune ligne de registre manquante.`
  )
}

// Garde d'entrée directe : `main()` ne tourne que sous
// `npx tsx scripts/check-doc-drift.ts`, jamais à l'import (tests).
if (process.argv[1] && /check-doc-drift\.ts$/.test(process.argv[1])) main()
