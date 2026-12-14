// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * RAPPORT DES MÉTRIQUES DE SUCCÈS — story 22-5 (Epic 22), AC1/AC2.
 *
 * ⚠️ M1 (« le rituel a tiré au-delà des graines ») a été ABANDONNÉE en story 22-8 (Issue B) : son
 * sous-compteur « nés du rituel » mesurait « n'est pas une graine », pas la productivité du rituel.
 * Il reste ici les grandeurs OBSERVABLES du registre (`nb_invariants`, `graines`, `falsifiables`),
 * M2 et M3. Voir docs/invariants-metriques.md pour le motif.
 *
 * ┌────────────────────────────────────────────────────────────────────────────┐
 * │  IL RAPPORTE, IL NE GARDE PAS. Exit code TOUJOURS 0.                       │
 * └────────────────────────────────────────────────────────────────────────────┘
 *
 * ⚠️ LE PIÈGE CENTRAL DE CETTE STORY. 22-5 mesure un dispositif qui déclare lui-même ne pas
 * vérifier le sens. Un outil de mesure qui PRÉTENDRAIT mesurer ce qu'il ne mesure pas serait
 * *exactement* le mensonge que l'Epic 22 tue — la version méta, la plus difficile à voir parce
 * qu'elle porte le sceau du gardien.
 *
 * D'où la RÈGLE DURE : **chaque chiffre porte l'âge de sa preuve** et retombe sur `non mesuré`
 * quand la preuve manque ou a expiré. **Aucun `0` par défaut.** Ces mentions sont LAIDES
 * EXPRÈS : un vide confortable est ignoré, un vide inconfortable démange. Ne pas « nettoyer
 * l'affichage » plus tard — c'est l'affichage qui survit à la mort de la mesure, et c'est le
 * mode de dégradation dominant de ce dispositif.
 *
 * Usage : npx tsx scripts/inv-metrics.ts [--ci-blocks <n>]
 */
import fs from 'fs'
import path from 'path'
import { parseRegistry } from './check-anchors'
import {
  EXPIRING_SOON_DAYS,
  JOURNAL_BLOCAGES_HEADING,
  JOURNAL_PATH,
  TTL_DAYS,
  allowDeadline,
  appendToSection,
  classifyAllows,
  parseDriftBudget,
  sectionExists,
  type DriftAllow,
} from './check-doc-drift'
import { JOURNAL_VERDICTS_HEADING, MUTATIONS, type Mutation, type Verdict } from './check-inv-mutation'

// ⚠️ `LEXIQUE` n'est VOLONTAIREMENT pas importé : aucune métrique ne l'utilise. Un import mort
// survivrait à `tsc` (pas de `noUnusedLocals`) et à ESLint (qui ignore `scripts/**`) — un import
// décoratif dans le script qui chasse le décoratif.

const REPO_ROOT = path.resolve(__dirname, '..')
const REGISTRY_PATH = 'docs/invariants/README.md'
const DRIFT_BUDGET_PATH = 'docs/invariants/DRIFT-BUDGET'
const REVUES_HEADING = 'Revues'
const ITEMS_HEADING = 'Items ouverts'

/**
 * Fenêtre de fraîcheur d'un verdict de mutation. Le job `inv-mutation.yml` est HEBDOMADAIRE :
 * au-delà de deux cycles, la preuve est périmée et `falsifiables` retombe sur `non mesuré`.
 * Une entrée de table n'est pas une preuve ; un verdict de l'an dernier non plus.
 */
export const VERDICT_TTL_DAYS = 14

/**
 * Marqueur, à écrire À LA MAIN dans la colonne « Note » d'une ligne de revue, pour consigner une
 * violation trouvée **hors CI** (point 6 de la checklist). C'est le PROXY de M3 — pas M3.
 */
export const HORS_CI_MARKER = 'HORS-CI:'

/** Ce qu'on ne sait pas mesurer se dit, il ne s'arrondit pas à zéro. */
export const NON_MESURE = 'non mesuré'
export const NON_RENSEIGNE = 'non renseigné'

// ── Lecture du journal (fonctions PURES) ─────────────────────────────────────

/** Lignes d'une section `## <heading>` (titre exclu, section suivante exclue). */
export function sectionLines(journal: string, heading: string): string[] {
  const lines = journal.split('\n')
  const esc = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${esc}\\s*$`).test(l))
  if (start === -1) return []
  const out: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break
    out.push(lines[i])
  }
  return out
}

/** Rangées de données d'une table Markdown (en-tête et séparateur écartés). */
export function tableRows(journal: string, heading: string): string[][] {
  const rows: string[][] = []
  const lines = sectionLines(journal, heading)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|'))

  // ⚠️ L'en-tête n'est consommé QUE s'il est suivi de son séparateur. Le sauter
  // inconditionnellement faisait disparaître une rangée de DONNÉES quand l'en-tête manquait
  // (édition humaine en revue, conflit de merge) : un blocage `ci` ou un verdict `mordante`
  // s'évaporait en silence, et rien ne relit ces tables hors revue.
  const separateur = /^\|[\s:|-]+\|$/
  for (let i = 0; i < lines.length; i++) {
    if (separateur.test(lines[i])) continue
    if (i === 0 && separateur.test(lines[1] ?? '')) continue
    rows.push(lines[i].split('|').slice(1, -1).map((c) => c.trim()))
  }
  return rows
}

/**
 * `GRAINES` — CONSTANTE GELÉE lue au journal, jamais recalculée (patron « source unique lue au
 * runtime » de 22-4).
 *
 * ⚠️ Ne JAMAIS la dériver du marqueur `@inv-mutation` : le mini-runbook §6 du registre autorise
 * ce marqueur sur un futur invariant du même calibre — la dériver de là **fausserait la population
 * des graines** (un invariant non-graine porterait le marqueur et serait compté graine). `GRAINES`
 * se lit à sa source (la ligne `GRAINES:` du journal), un point c'est tout.
 * (Le sous-compteur « nés du rituel » qui exploitait autrefois cette population a été ABANDONNÉ en
 * story 22-8, Issue B ; `graines` demeure une grandeur observable affichée par ce rapport.)
 */
export function parseGraines(journal: string): string[] {
  const m = journal.match(/^\s*GRAINES:\s*(.+)$/m)
  if (!m) return []
  return m[1]
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^INV-\d{3}$/.test(s))
}

/** `PROCHAINE-REVUE` — SOURCE UNIQUE de la date (D1). Le cron s'y conditionne. */
export function parseProchaineRevue(journal: string): string | null {
  const m = journal.match(/^\s*PROCHAINE-REVUE:\s*(\d{4}-\d{2}-\d{2})\s*$/m)
  return m ? m[1] : null
}

export interface BlocageRow {
  date: string
  provenance: string
  sha: string
  files: string
  ids: string
  kind: string
}

export function parseBlocages(journal: string): BlocageRow[] {
  return tableRows(journal, JOURNAL_BLOCAGES_HEADING)
    .filter((c) => c.length >= 6)
    .map((c) => ({ date: c[0], provenance: c[1], sha: c[2], files: c[3], ids: c[4], kind: c[5] }))
}

export interface VerdictRow {
  date: string
  id: string
  why: string
  verdict: string
}

export function parseVerdicts(journal: string): VerdictRow[] {
  return tableRows(journal, JOURNAL_VERDICTS_HEADING)
    .filter((c) => c.length >= 4)
    .map((c) => ({ date: c[0], id: c[1], why: c[2], verdict: c[3] }))
}

/**
 * Items ouverts, littéralement — c'est ce qui rend le point 7 répondable sans ouvrir un fichier.
 * Les puces sur plusieurs lignes sont RECOLLÉES : un item tronqué à sa première ligne serait
 * illisible dans l'issue, et un item illisible n'est pas statué.
 */
export function parseItemsOuverts(journal: string): string[] {
  const items: string[] = []
  for (const raw of sectionLines(journal, ITEMS_HEADING)) {
    if (/^\s*-\s+\S/.test(raw)) {
      items.push(raw.trim().replace(/^-\s+/, ''))
    } else if (items.length && /^\s{2,}\S/.test(raw)) {
      items[items.length - 1] += ` ${raw.trim()}`
    }
  }
  return items
}

/**
 * Proxy de M3 : occurrences du marqueur `HORS-CI:` dans les **rangées de données** de la table
 * des revues.
 *
 * ⚠️ Compté sur les RANGÉES, jamais sur la section entière : le paragraphe qui *définit* la
 * convention vit lui aussi sous `## Revues` et se compterait lui-même — un rapport qui
 * s'auto-alimente en documentant sa propre convention, soit un `1` qui ne mesure rien.
 * (Mesuré au premier run : c'est exactement ce qui s'est produit.) La définition vit désormais
 * dans un blockquote `>` (exclu, ne commence pas par `|`) ; ce filtre reste la ceinture.
 *
 * ⚠️ Réouverture 22-5 (F23b) : compté sur la LIGNE BRUTE d'une rangée, jamais après
 * `split('|')`. Un `|` égaré dans la Note (seule cellule à la fois écrite à la main ET parsée
 * par machine) découpait la rangée en cellules parasites : sans risque pour le compte tant que
 * le `|` ne tombe pas au milieu de « HORS-CI: », mais fragile par construction. Compter le
 * marqueur sur la ligne entière est robuste à tout `|` interne.
 */
export function countHorsCi(journal: string): number {
  const separateur = /^\|[\s:|-]+\|$/
  const dataRows = sectionLines(journal, REVUES_HEADING)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|') && !separateur.test(l))
  // La 1ʳᵉ rangée `|` est l'en-tête de colonnes (« Date de revue | … | Note ») : écartée si
  // elle est suivie d'un séparateur, comme dans `tableRows`.
  const start = dataRows.length > 0 && /Date de revue/i.test(dataRows[0]) ? 1 : 0
  return dataRows
    .slice(start)
    .reduce((n, row) => n + (row.split(HORS_CI_MARKER).length - 1), 0)
}

// ── Calcul (fonction PURE — cœur pur, IO en périphérie) ──────────────────────

export interface MetricsInput {
  registrySource: string
  journalSource: string
  driftBudgetSource: string | null
  mutations: Mutation[]
  /** Fallback M2 : nombre de runs `invariants.yml` en `failure` (via `gh api`). */
  ciBlocks: number | null
  now: Date
}

export interface Metrics {
  revue: { prochaine: string | null; enRetardDepuisJours: number | null }
  // ⚠️ Le sous-compteur « nés du rituel » et son seuil `≥ 3` ont été ABANDONNÉS (story 22-8,
  // Issue B). Motif : « né du rituel » = « n'est pas une graine » — une soustraction, pas une
  // mesure ; le seuil s'atteignait sans que le rituel ait rien produit. Ce qui reste (`nbInvariants`,
  // `graines`, `falsifiables`) sont des grandeurs OBSERVABLES et honnêtes (B2), pas une métrique
  // gatée : aucun verdict « ATTEINTE » n'est plus émis ici. Voir docs/invariants-metriques.md.
  m1: {
    nbInvariants: number
    graines: string[]
    /** `null` ⇒ `non mesuré` : verdict absent ou périmé. JAMAIS `0`. */
    falsifiables: number | null
    falsifiablesRaison: string | null
  }
  m2: {
    /** `null` ⇒ `non mesuré`. JAMAIS `0` par défaut. */
    candidats: number | null
    confirmes: 0
    source: 'journal (provenance ci)' | '--ci-blocks (runs en échec)' | null
    lignesCi: BlocageRow[]
  }
  /** `null` ⇒ `non renseigné`. */
  m3: number | null
  drift: {
    budget: number | null
    actives: number
    expiringSoon: Array<{ allow: DriftAllow; joursRestants: number }>
    erreurs: string[]
  }
  itemsOuverts: string[]
  dernierRunMutation: { date: string | null; verdicts: VerdictRow[] }
}

/** Nombre de jours entiers entre deux dates (UTC). */
function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 86_400_000)
}

/**
 * Cœur PUR : registre + journal + drift-budget + `MUTATIONS` + `now` INJECTÉS.
 * Aucun accès disque, aucune horloge implicite — sinon le test du TTL pourrirait tout seul.
 */
export function computeMetrics(input: MetricsInput): Metrics {
  const { entries } = parseRegistry(input.registrySource)
  const graines = parseGraines(input.journalSource)
  const verdicts = parseVerdicts(input.journalSource)

  // ── M1 — grandeurs OBSERVABLES restantes (D5, moins le sous-compteur abandonné en 22-8).
  // `nbInvariants` (brut) et `graines` (constante gelée) restent affichés tels quels : ce sont des
  // faits, pas une déduction. Le sous-compteur `nés du rituel = nbInvariants − |graines|` a été
  // RETIRÉ (Issue B) — il mesurait « n'est pas une graine », pas la productivité du rituel : le
  // seuil `≥ 3` s'atteignait sans qu'aucun trigger n'ait jamais tiré. Aucun verdict « ATTEINTE »
  // n'est plus émis pour M1. Motif consigné au gel §4 et à docs/invariants-metriques.md.
  const nbInvariants = entries.length

  // `falsifiable` = mutation DÉCLARÉE **et** PROUVÉE ROUGE au dernier run. Une entrée de table
  // n'est pas une preuve, et une preuve périmée n'en est plus une.
  let falsifiables: number | null = null
  let falsifiablesRaison: string | null = null
  if (!verdicts.length) {
    falsifiablesRaison = 'aucun verdict de mutation persisté au journal'
  } else {
    // ⚠️ FRAÎCHEUR PAR RANGÉE, jamais un `max` global. Le journal est append-only : un seul
    // verdict récent rajeunirait sinon des lignes de plusieurs mois, et une mutation retirée
    // de `MUTATIONS` resterait comptée « prouvée » indéfiniment.
    const ageDe = (v: VerdictRow): number => {
      const t = Date.parse(`${v.date}T00:00:00Z`)
      return Number.isNaN(t) ? Infinity : daysBetween(new Date(t), input.now)
    }
    const frais = verdicts.filter((v) => ageDe(v) < VERDICT_TTL_DAYS)
    if (!frais.length) {
      const plusJeune = Math.min(...verdicts.map(ageDe))
      falsifiablesRaison = `dernier verdict vieux de ${plusJeune} j (≥ ${VERDICT_TTL_DAYS} j — le job est hebdomadaire)`
    } else {
      // Dernier verdict PAR MUTATION (clé `id + why`) : un invariant à deux moitiés n'est
      // falsifiable que si LES DEUX mordent. Compter la moitié qui mord suffirait à faire
      // disparaître la Completion Note 6 de 22-3 — le trou exact qu'on instrumente.
      // Clé = mutation, pas invariant. Le séparateur est EXPLICITE : la version précédente
      // employait un octet NUL brut, littéral et invisible dans le source — indétectable en
      // relecture, et cassé par toute réécriture du fichier.
      const cle = (id: string, why: string) => `${id}\u0000${why}`
      const last = new Map<string, string>()
      for (const v of frais) last.set(cle(v.id, v.why), v.verdict)

      // ⚠️ ON ÉNUMÈRE `MUTATIONS`, JAMAIS LE JOURNAL. Énumérer les rangées présentes ne voit
      // que les moitiés ÉCRITES : une moitié DÉCLARÉE mais sans verdict frais (run interrompu,
      // « table périmée », `why` réécrit) serait silencieusement ignorée au lieu de faire
      // tomber l'invariant — très exactement la Completion Note 6 de 22-3, reproduite dans
      // l'outil bâti pour l'attraper. Absence de preuve n'est pas absence de problème.
      const parInvariant = new Map<string, boolean>()
      for (const m of input.mutations) {
        const prouvee = last.get(cle(m.id, m.why)) === ('mordante' satisfies Verdict)
        parInvariant.set(m.id, (parInvariant.get(m.id) ?? true) && prouvee)
      }
      falsifiables = [...parInvariant.values()].filter(Boolean).length
    }
  }

  // ── M2 — DEUX sources, toutes deux des CANDIDATS.
  const lignesCi = parseBlocages(input.journalSource).filter((b) => b.provenance === 'ci' && b.kind === 'drift')
  let candidats: number | null = null
  let source: Metrics['m2']['source'] = null
  if (lignesCi.length > 0) {
    candidats = lignesCi.length
    source = 'journal (provenance ci)'
  } else if (input.ciBlocks !== null) {
    candidats = input.ciBlocks
    source = '--ci-blocks (runs en échec)'
  }

  // ── M3 — proxy explicite, jamais un `0` non falsifiable.
  const horsCi = countHorsCi(input.journalSource)
  const m3 = horsCi > 0 ? horsCi : null

  // ── Drift-budget — lu À SA SOURCE, jamais recopié au journal.
  const drift: Metrics['drift'] = { budget: null, actives: 0, expiringSoon: [], erreurs: [] }
  if (input.driftBudgetSource !== null) {
    const parsed = parseDriftBudget(input.driftBudgetSource)
    drift.budget = parsed.budget
    drift.erreurs = parsed.errors
    // ⚠️ MÊME POPULATION QUE LE GARDIEN. `evaluateDrift` écarte les lignes d'ID inconnu du
    // registre AVANT de compter les actives (une valve illisible ne libère rien) ; le JSDoc de
    // `classifyAllows` pose d'ailleurs ce filtrage comme un prérequis à sa charge. Sans lui ici,
    // le rapport annonçait plus de lignes actives que le gardien n'en honore : deux vérités sur
    // la même grandeur, dans l'outil dont la raison d'être est qu'il n'y en ait qu'une.
    const connus = new Set(entries.map((e) => e.id))
    const classified = classifyAllows({ allows: parsed.allows.filter((a) => connus.has(a.id)), now: input.now })
    drift.actives = classified.active.length
    drift.expiringSoon = classified.expiringSoon.map((allow) => ({
      allow,
      joursRestants: daysBetween(input.now, allowDeadline(allow)),
    }))
  }

  // ── Revue en retard (D4) — avertir, jamais bloquer.
  const prochaine = parseProchaineRevue(input.journalSource)
  // ⚠️ EN RETARD À PARTIR DU LENDEMAIN, pas dès 00:00 du jour dit. Comparer à l'instant
  // (`now > minuit UTC`) faisait imprimer « ⚠ REVUE EN RETARD depuis 0 jours » le jour même —
  // et systématiquement au cron de 08:00 UTC, c'est-à-dire pendant la revue qui est à l'heure.
  // L'avertissement le plus fort du rapport ne doit pas crier sur le cas nominal : c'est ainsi
  // qu'un avertissement devient du décor.
  const dueMs = prochaine ? Date.parse(`${prochaine}T00:00:00Z`) : NaN
  const retard = Number.isNaN(dueMs) ? null : daysBetween(new Date(dueMs), input.now)
  const enRetardDepuisJours = retard !== null && retard >= 1 ? retard : null

  const datesVerdicts = verdicts.map((v) => v.date).filter(Boolean).sort()
  const derniereDate = datesVerdicts.length ? datesVerdicts[datesVerdicts.length - 1] : null

  return {
    revue: { prochaine, enRetardDepuisJours },
    m1: {
      nbInvariants,
      graines,
      falsifiables,
      falsifiablesRaison,
    },
    m2: { candidats, confirmes: 0, source, lignesCi },
    m3,
    drift,
    itemsOuverts: parseItemsOuverts(input.journalSource),
    dernierRunMutation: { date: derniereDate, verdicts: verdicts.filter((v) => v.date === derniereDate) },
  }
}

// ── Rendu ────────────────────────────────────────────────────────────────────

/**
 * ⚠️ BLOC DE DÉCLARATION DE PÉRIMÈTRE — non supprimable. Ce rapport compte des LIGNES et des
 * VERDICTS ; il ne lit AUCUN énoncé.
 *
 * ⚠️ Il ne réimprime PAS la chaîne de succès verbatim de `check-anchors.ts` : elle a une source
 * unique dans le repo (test de disjonction existant). Deux exemplaires d'une même phrase de
 * contrat, c'est un mensonge qui attend son tour.
 */
export const PERIMETRE_RAPPORT = [
  '── PÉRIMÈTRE DE CE RAPPORT ──',
  '  Il compte des LIGNES de registre et des VERDICTS de mutation. Il ne lit AUCUN énoncé et',
  '  ne dit RIEN de leur vérité. Un chiffre vert ici n’est pas une garantie sémantique.',
  '  Tout chiffre dont la preuve manque ou a expiré s’affiche « non mesuré », jamais « 0 ».',
  '─────────────────────────────',
].join('\n')

export function formatReport(m: Metrics): string {
  const out: string[] = []

  // ⚠ EN TÊTE (D4) — et sans jamais changer l'exit code.
  if (m.revue.enRetardDepuisJours !== null) {
    out.push(`⚠ REVUE EN RETARD depuis ${m.revue.enRetardDepuisJours} jours (PROCHAINE-REVUE: ${m.revue.prochaine}).`)
    out.push('  Aucun cliquet ne l’impose (décision D4, risque accepté) : si elle n’a pas lieu, le dispositif se tait.')
    out.push('')
  }

  // ⚠️ La disparition de la SOURCE UNIQUE de la date (D1) doit être visible ICI, sur la surface
  // lue à chaque run du mutation-check. Sans cette ligne, seul le cron trimestriel la détecte —
  // soit 4 fois par an, et en échouant au moment précis où le rendez-vous devait avoir lieu.
  if (m.revue.prochaine === null) {
    out.push('⚠ PROCHAINE-REVUE ABSENTE ou illisible du journal — la source unique de la date a disparu.')
    out.push('  Le rendez-vous trimestriel ne peut plus se conditionner : il ne tirera pas.')
    out.push('')
  }

  out.push(PERIMETRE_RAPPORT, '')

  const { m1 } = m
  // ⚠️ M1 (« le rituel a-t-il tiré au-delà des graines ? ») a été ABANDONNÉE — story 22-8, Issue B.
  // Ce bloc n'émet plus aucun verdict de seuil : il affiche des grandeurs observables. Ne PAS
  // réintroduire « nés du rituel », « ⇒ M1 ATTEINTE » ni un seuil `≥ 3`/`≥ 8` — c'était une
  // soustraction déguisée en mesure (motif : docs/invariants-metriques.md).
  out.push('REGISTRE — grandeurs observables  (l’ancienne métrique M1 a été ABANDONNÉE — motif : docs/invariants-metriques.md, story 22-8)')
  out.push(`  nb_invariants      : ${m1.nbInvariants}`)
  out.push(`  graines (gelées)   : ${m1.graines.length}${m1.graines.length ? `  [${m1.graines.join(', ')}]` : '  ⚠ GRAINES absent du journal'}`)
  out.push(
    `  falsifiables       : ${m1.falsifiables === null ? `${NON_MESURE} — ${m1.falsifiablesRaison}` : m1.falsifiables}` +
      `   (signal de QUALITÉ — l’ÉCART avec le brut est l’information utile)`
  )
  out.push('')

  out.push('M2 — un mensonge doc attrapé avant merge ?')
  if (m.m2.candidats === null) {
    out.push(`  ${NON_MESURE} — aucune ligne de blocage « ci » au journal, et aucun --ci-blocks fourni.`)
  } else {
    out.push(`  ${m.m2.candidats} candidat(s) · ${m.m2.confirmes} confirmé(s)   [source : ${m.m2.source}]`)
    for (const l of m.m2.lignesCi) out.push(`    · ${l.date}  ${l.sha}  ${l.ids}  ${l.files}`)
    // ⚠️ Réouverture 22-5 (G5) : `--ci-blocks` est le nombre de runs `invariants.yml` en
    // `failure` — il inclut les échecs d'INFRA (`npm ci` cassé, timeout runner), pas seulement
    // les blocages de dérive. C'est une BORNE HAUTE, pas la grandeur mesurée : l'API des runs ne
    // donne pas la cause de l'échec. La source `journal (provenance ci)` — les vraies lignes de
    // blocage `drift` — est la seule exacte. Ne pas lire ce nombre comme « n mensonges doc ».
    if (m.m2.source === '--ci-blocks (runs en échec)') {
      out.push('  ⚠️ BORNE HAUTE : ce compte inclut les échecs d’infra (npm ci, timeout), pas seulement')
      out.push('     les blocages de dérive. Le journal (provenance ci) est la seule source exacte.')
    }
  }
  out.push(
    '  ⚠️ Ce que check-doc-drift bloque est PROCÉDURAL (« fichier ancré touché sans mise à jour de'
  )
  out.push('     la ligne »), pas nécessairement un mensonge — d’où « candidat », et 0 confirmé.')
  out.push('  ⚠️ M2 ne couvre QUE le régime « dérive » : ni les hard blocks de check-anchors (référence')
  out.push('     morte — le mensonge documentaire canonique), ni le rituel. Les steps sont fail-fast.')
  out.push('')

  out.push('M3 — zéro mensonge sémantique livré ?')
  out.push(
    m.m3 === null
      ? `  ${NON_RENSEIGNE} — aucune violation « ${HORS_CI_MARKER} » consignée au journal.`
      : `  ${m.m3} violation(s) trouvée(s) HORS CI et consignée(s) (proxy).`
  )
  out.push('  ⚠️ M3 est une INTENTION adossée à un proxy, pas un seuil vérifiable : un mensonge livré')
  out.push('     non détecté est indiscernable de zéro mensonge livré.')
  out.push('')

  out.push('DRIFT-BUDGET (lu à sa source, jamais recopié)')
  if (m.drift.budget === null) {
    out.push('  fichier absent.')
  } else {
    out.push(`  BUDGET: ${m.drift.budget} · ${m.drift.actives} ligne(s) active(s)`)
    if (m.drift.expiringSoon.length) {
      out.push(`  ⚠ proche(s) du TTL (< ${EXPIRING_SOON_DAYS} j, dérivé de TTL_DAYS = ${TTL_DAYS}) :`)
      for (const e of m.drift.expiringSoon) {
        out.push(`    · l.${e.allow.line}  ${e.allow.id}  ${e.allow.date}  → ${e.joursRestants} j restants  — ${e.allow.raison}`)
      }
    }
    for (const e of m.drift.erreurs) out.push(`  ⚠ ${e}`)
  }
  out.push('')

  out.push('DERNIER RUN DE MUTATION')
  if (!m.dernierRunMutation.date) {
    out.push(`  ${NON_MESURE} — aucun verdict persisté. ⚠️ Un cron mort est INVISIBLE sans cette ligne.`)
  } else {
    out.push(`  ${m.dernierRunMutation.date}`)
    for (const v of m.dernierRunMutation.verdicts) out.push(`    · ${v.id}  ${v.verdict}  — ${v.why}`)
  }
  out.push('')

  out.push('ITEMS OUVERTS (à statuer — point 7 de la checklist)')
  if (!m.itemsOuverts.length) out.push('  aucun.')
  for (const i of m.itemsOuverts) out.push(`  · ${i}`)

  return out.join('\n')
}

// ── Ligne de revue auto-écrite (D1 — le job trimestriel, pas l'humain) ───────

/**
 * Rangée pré-remplie du §Revues, que l'humain vient ensuite CORRIGER.
 *
 * ⚠️ Pourquoi la machine l'écrit : `nb_invariants` est **100 % calculable**. Laisser AC2
 * (« `nb_invariants` daté, suivi comme métrique anti-gel ») dépendre d'une saisie serait la
 * même asymétrie que D2 corrige pour M2. Une revue sautée laisse alors une **ligne datée**,
 * pas un trou — et un registre figé à 5 pendant 6 mois devient visible.
 *
 * La colonne M3 reste `non renseigné` : elle n'est PAS calculable, c'est l'humain qui répond
 * au point 6. Prétendre le contraire remettrait un `0` là où il n'y a pas de mesure.
 */
export function formatRevueLine(m: Metrics, date: string): string {
  const falsifiables = m.m1.falsifiables === null ? NON_MESURE : String(m.m1.falsifiables)
  // ⚠️ Plus de sous-compteur « rituel » : M1 « nés du rituel » abandonnée (story 22-8, Issue B).
  const chiffres = `${m.m1.nbInvariants} (${m.m1.graines.length} graines / ${falsifiables} falsifiables)`
  const m2 = m.m2.candidats === null ? NON_MESURE : `${m.m2.candidats} candidat(s) · ${m.m2.confirmes} confirmé(s)`
  return `| ${date} | ${chiffres} | ${m2} | _auto-écrite — à corriger en revue._ M3 : ${NON_RENSEIGNE}. |`
}

// ── Exécution ────────────────────────────────────────────────────────────────

function readOrNull(rel: string): string | null {
  const abs = path.join(REPO_ROOT, rel)
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null
}

function main(): void {
  const i = process.argv.indexOf('--ci-blocks')
  const rawCi = i !== -1 ? process.argv[i + 1] : undefined
  const ciBlocks = rawCi !== undefined && /^\d+$/.test(rawCi) ? Number(rawCi) : null

  const registrySource = readOrNull(REGISTRY_PATH)
  const journalSource = readOrNull(JOURNAL_PATH)
  if (registrySource === null) {
    console.log(`⚠ Registre introuvable (${REGISTRY_PATH}) — rapport impossible. Exit 0 : il rapporte, il ne garde pas.`)
    process.exitCode = 0
    return
  }
  if (journalSource === null) {
    console.log(`⚠ Journal introuvable (${JOURNAL_PATH}) — toutes les métriques sont « ${NON_MESURE} ».`)
  }

  const now = new Date()
  const metrics = computeMetrics({
    registrySource,
    journalSource: journalSource ?? '',
    driftBudgetSource: readOrNull(DRIFT_BUDGET_PATH),
    mutations: MUTATIONS,
    ciBlocks,
    now,
  })
  console.log(formatReport(metrics))

  // `--ecrire-revue` : réservé au job trimestriel. Sans lui, le rapport ne touche à RIEN.
  if (process.argv.includes('--ecrire-revue') && journalSource !== null) {
    if (!sectionExists(journalSource, REVUES_HEADING)) {
      console.log(`\n⚠ section « ${REVUES_HEADING} » absente — ligne de revue NON écrite.`)
    } else {
      const line = formatRevueLine(metrics, now.toISOString().slice(0, 10))
      fs.writeFileSync(
        path.join(REPO_ROOT, JOURNAL_PATH),
        appendToSection(journalSource, REVUES_HEADING, line),
        'utf8'
      )
      console.log(`\n↳ ligne de revue écrite dans ${JOURNAL_PATH} :\n  ${line}`)
    }
  }

  // Exit code TOUJOURS 0 — y compris revue en retard, y compris M1 non atteinte.
  //
  // ⚠️ `process.exitCode`, jamais `process.exit()` : la sortie de ce script est TUBÉE
  // (`| tee /tmp/rapport.txt`) puis collée dans l'issue trimestrielle. Sur un pipe, l'écriture
  // stdout de Node est asynchrone et `process.exit()` n'attend pas le drain — le rapport
  // pouvait arriver amputé de sa fin, c'est-à-dire de DERNIER RUN DE MUTATION et ITEMS
  // OUVERTS : les points 1 et 7 de la checklist, disparus sans que rien ne le signale.
  process.exitCode = 0
}

// Garde d'entrée directe : `main()` ne tourne que sous
// `npx tsx scripts/inv-metrics.ts`, jamais à l'import (tests).
if (process.argv[1] && /inv-metrics\.ts$/.test(process.argv[1])) main()
