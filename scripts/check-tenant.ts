// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * OUTIL D'EXPLOITATION — story 22-6 (Epic 22). **`check-tenant` : conformité d'instance.**
 *
 * Répond en UNE commande à : « ce tenant va-t-il servir des pages VIDES ou PÉRIMÉES sans
 * que personne ne s'en aperçoive ? » — le risque qui vit HORS du dépôt, et que tous les
 * gardiens de l'Epic 22 (qui lisent des diffs) sont incapables de voir par construction :
 * l'état fautif apparaît **sans qu'une ligne du dépôt ne change** (un seed jamais lancé,
 * une VM qui vieillit).
 *
 * ⚠️ Ce dispositif AGGRAVE le silence, et c'est voulu : le fallback gracieux
 * (`42P01 → {photos:[]}` / `→ null` / `→ {pays:[],nb_pays:0}` — INV-005, un BON invariant)
 * rend l'absence de seed **indiscernable d'une espèce sans photo**. Fiche vitrine vide,
 * `200 OK`, aucun log. Le seul signal possible est ici.
 *
 * ⚠️ CE QUE CE SCRIPT N'EST PAS :
 *   · pas un check de LIVENESS — `/api/health` n'est PAS étendu (AC4). Confondre
 *     conformité et liveness est exactement le réflexe qui a produit le restart-loop.
 *   · pas un INV-006 (AC5) — le registre indexe des invariants de CODE vérifiables sur un
 *     diff ; ici il n'y a aucun diff à vérifier. Sa place est dans les runbooks 06 et 07.
 *   · pas un réparateur — LECTURE SEULE (`SELECT` uniquement). Un outil de diagnostic qui
 *     répare est un outil dont on ne sait plus ce qu'il a mesuré.
 *   · pas un cron — lancement MANUEL, dernier geste du bootstrap / du seed.
 *   · pas une sortie machine — TEXTE seul. Aucun JSON tant qu'aucune machine ne le lit.
 *
 * ┌──────────────────────────────────────────────────────────────────────────────┐
 * │  CONDITION DE SUCCÈS ET CRITÈRE DE SUPPRESSION — cet outil porte sa mort.     │
 * └──────────────────────────────────────────────────────────────────────────────┘
 *
 *   SUCCÈS au 2026-10-21 : `check-tenant` a été lancé sur AU MOINS 2 INSTANCES et a
 *   remonté AU MOINS 1 ANOMALIE RÉELLE que je n'aurais pas vue autrement, consignée avec
 *   sa date et sa correction au CR du rendez-vous du 2026-10-01.
 *
 *   SUPPRESSION : s'il a tourné 0 FOIS, OU ≥ 3 FOIS avec 0 ANOMALIE DÉTECTÉE. Zéro
 *   détection = soit le risque était imaginaire, soit les contrôles ne mordent pas ; dans
 *   les deux cas il ne vaut pas ses lignes. PAS DE « on le garde au cas où ».
 *
 *   Story soumise à la condition d'arrêt de l'après-Epic-22 (`epic-22-revue-consensus.md`
 *   §1) : non terminée au 2026-10-01 ⇒ SUPPRIMÉE, pas reportée.
 *
 * Usage : npx tsx scripts/check-tenant.ts
 *   Lit `DB_SCHEMA` + `DB_*` + `HEALTH_EXPECTED_VMS` de l'environnement (et de `.env.local`).
 *   Exit 0 = conforme (⚠ compris) · exit 1 = au moins un ✖.
 */
import fs from 'fs'
import path from 'path'

// ═════════════════════════════════════════════════════════════════════════════
// Couche PURE — verdicts. Ces fonctions reçoivent des LIGNES, jamais un pool :
// c'est ce qui les rend testables sur des fixtures sales (même discipline que
// `evaluateDrift` / `evaluateTriggers`).
// ═════════════════════════════════════════════════════════════════════════════

export type Level = 'ok' | 'warn' | 'fail'

export interface Verdict {
  level: Level
  label: string
  detail: string
}

export const SIGIL: Record<Level, string> = { ok: '✔', warn: '⚠', fail: '✖' }

/**
 * Seuil de couverture d'enrichissement.
 *
 * ⚠️ ARBITRAIRE, et il DOIT être présenté comme tel dans la sortie (`SEUIL_ARBITRAIRE_NOTE`).
 * Aucune mesure ne le fonde : il n'existe pas de « bonne » couverture connue. Un seuil non
 * justifié présenté comme une mesure est exactement le défaut que la revue de 22-5 a
 * corrigé six fois. Il sépare « clairement partiel » de « probablement complet », rien de plus.
 */
export const COVERAGE_WARN_THRESHOLD = 0.5

export const SEUIL_ARBITRAIRE_NOTE =
  '[seuil ARBITRAIRE 50 %, aucune mesure ne le fonde — ne pas le lire comme une norme]'

/** TTL au-delà duquel l'absence d'ANALYZE devient un ⚠. Arbitraire lui aussi (trimestre). */
export const ANALYZE_WARN_DAYS = 90

/** Phrase EXACTE exigée par la story (AC 2.4) — risque juridique, pas technique. */
export const PHOTOS_NC_PHRASE =
  'NC exposé (défaut). Si cette instance est revendue, poser `photos_nc_allowed:false`.'

// ── Contrôle 1 — enrichissement présent ET non vide ──────────────────────────

/**
 * Les 3 tables d'enrichissement du produit. Toutes servies par des routes à FALLBACK
 * GRACIEUX documenté (`42P01 → {photos:[]}` / `→ null` / `→ {pays:[],nb_pays:0}`) : elles
 * ne rougiront JAMAIS d'elles-mêmes. C'est pourquoi ce contrôle est le n°1.
 */
export const ENRICHMENT_TABLES = ['taxon_media', 'taxon_repartition', 'taxon_descriptions'] as const

export interface EnrichmentProbe {
  table: string
  /** `false` ⇒ `42P01` (relation absente). */
  present: boolean
  /** `COUNT(*)`. `null` = requête en échec (droits, erreur) — jamais assimilé à 0. */
  rows: number | null
  /** `COUNT(DISTINCT cd_ref)` de la table ∩ catalogue. `null` = non mesurable. */
  covered: number | null
  /** `COUNT(DISTINCT cd_ref)` du catalogue. `null`/`0` = non mesurable. */
  catalogue: number | null
}

const pct = (n: number) => `${Math.round(n * 100)} %`
const fr = (n: number) => n.toLocaleString('fr-FR')

export function verdictEnrichment(p: EnrichmentProbe): Verdict {
  const label = p.table

  if (!p.present) {
    return {
      level: 'fail',
      label,
      detail:
        'ABSENTE (42P01) — 0 ligne servie, et la route répond 200 avec un contenu vide. ' +
        'Aucun log ne le dira : voir runbook 07 (seed).',
    }
  }
  if (p.rows === null) {
    return { level: 'fail', label, detail: 'présente mais ILLISIBLE (erreur de requête ou droits) — non mesurée.' }
  }
  if (p.rows === 0) {
    return {
      level: 'fail',
      label,
      detail: 'présente mais VIDE (0 ligne) — indiscernable d’une espèce sans donnée côté UI. Seed jamais lancé ?',
    }
  }
  if (p.catalogue === null || p.catalogue === 0 || p.covered === null) {
    return {
      level: 'warn',
      label,
      detail:
        `${fr(p.rows)} lignes — couverture NON MESURABLE ` +
        '(observatoire_especes_catalogue absente ou vide : rien à quoi comparer).',
    }
  }

  const ratio = p.covered / p.catalogue
  const chiffres = `${fr(p.rows)} lignes, ${fr(p.covered)}/${fr(p.catalogue)} cd_ref du catalogue couverts (${pct(ratio)})`

  if (p.covered === 0) {
    return {
      level: 'fail',
      label,
      detail: `${chiffres} — 0 % : la table est peuplée mais AUCUN cd_ref du catalogue de cette instance n’est couvert (seed d’une autre base ?).`,
    }
  }
  if (ratio < COVERAGE_WARN_THRESHOLD) {
    return { level: 'warn', label, detail: `${chiffres} — sous le seuil. ${SEUIL_ARBITRAIRE_NOTE}` }
  }
  return { level: 'ok', label, detail: chiffres }
}

// ── Contrôle 2 — HEALTH_EXPECTED_VMS ↔ réalité ───────────────────────────────

export type VmKey = 'com' | 'znieff' | 'ens' | 'pnr' | 'rnn' | 'epci' | 'mailles'
/**
 * Une clé attendue : un type historique, ou un type de la base nommé `zonage:<id_type>` dans
 * `HEALTH_EXPECTED_VMS` (story backlog-territoires-5, D5-7), servi par la VM générique.
 */
export type CleAttendue = VmKey | (string & {})

/** Préfixe d'un type de la base dans `HEALTH_EXPECTED_VMS` : miroir de `health/route.ts`. */
const PREFIXE_TYPE_GENERIQUE = 'zonage:'
/** Miroir de `FORME_ID_TYPE` (`src/lib/territoireConfigServeur.ts`), sans importer le module serveur. */
const FORME_ID_TYPE = /^[a-z][a-z0-9_]{0,31}$/
/** La VM d'une clé attendue : celle du type historique, sinon la VM générique. */
export function vmDeCle(k: CleAttendue): string {
  return Object.hasOwn(TERRITOIRE_VM, k) ? TERRITOIRE_VM[k as VmKey] : 'observatoire_zonage'
}

/**
 * Clé territoire → nom de matview (SANS le schéma : `vm()` le préfixe à l'exécution).
 *
 * ⚠️ `pnr` et `rnn` partagent `observatoire_protection` (colonne discriminante `type_zone`).
 * Conséquence sur la divergence « présente non déclarée » : la matview partagée n'est
 * signalée que si AUCUNE des deux clés n'est déclarée — sinon on reprocherait à un tenant
 * légitime (PNR seul) une matview qu'il utilise réellement.
 */
export const TERRITOIRE_VM: Record<VmKey, string> = {
  com: 'observatoire_commune',
  znieff: 'observatoire_znieff',
  ens: 'observatoire_ens',
  pnr: 'observatoire_protection',
  rnn: 'observatoire_protection',
  epci: 'observatoire_epci',
  mailles: 'observatoire_mailles',
}

const VM_ORDER: VmKey[] = ['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles']

/**
 * Miroir EXACT de `getExpectedVms()` (`src/app/api/health/route.ts`) : défaut = les 7 VMs
 * historiques, et repli sur les 7 si le CSV ne contient aucune clé connue. Reproduire la
 * sémantique de la route est le point : un check qui parserait autrement mesurerait une
 * configuration que l'application ne voit pas.
 */
export function parseExpectedVms(raw: string | undefined): { keys: CleAttendue[]; defaulted: boolean } {
  const trimmed = raw?.trim()
  if (!trimmed) return { keys: [...VM_ORDER], defaulted: true }
  const allowed = new Set<string>(VM_ORDER)
  const parsed = trimmed
    .split(',')
    .map((s) => s.trim())
    .flatMap((s): CleAttendue[] => {
      if (allowed.has(s)) return [s]
      const id = s.startsWith(PREFIXE_TYPE_GENERIQUE) ? s.slice(PREFIXE_TYPE_GENERIQUE.length) : null
      return id !== null && !allowed.has(id) && FORME_ID_TYPE.test(id) ? [id] : []
    })
  return parsed.length > 0 ? { keys: parsed, defaulted: false } : { keys: [...VM_ORDER], defaulted: true }
}

/**
 * Matviews AGRÉGATS + utilitaires : JAMAIS signalées « non déclarées ».
 *
 * ⚠️ Leur absence de `HEALTH_EXPECTED_VMS` est VOULUE (moitié 2 d'INV-005) : elles ont un
 * fallback gracieux, et les déclarer ferait boucler Coolify en restart toutes les 90 s.
 * Cette liste existe pour que ce script NE CONTREDISE PAS l'invariant depuis l'extérieur.
 */
export const AGGREGATE_VMS_HORS_HEALTH = new Set([
  'observatoire_taxon_rangs',
  'observatoire_taxon_especes',
  'observatoire_espece_temporel',
  'observatoire_taxon_temporel_distinct',
  'observatoire_especes_catalogue',
  'home_global_stats',
  'home_commune_stats',
  'territoire_stats_summary',
  'calendrier_densite',
  'taxref_species_map',
  'geom_simplified',
])

export function verdictHealthVms(expected: CleAttendue[], matviews: string[]): Verdict {
  const present = new Set(matviews)
  const declared = new Set<string>(expected)

  const manquantes = expected.filter((k) => !present.has(vmDeCle(k)))

  // Une matview territoire présente est « non déclarée » si AUCUNE clé qui la sert n'est
  // dans HEALTH_EXPECTED_VMS (cf. cas pnr/rnn partagé ci-dessus).
  const nonDeclarees = [...new Set(Object.values(TERRITOIRE_VM))].filter(
    (name) =>
      present.has(name) &&
      !AGGREGATE_VMS_HORS_HEALTH.has(name) &&
      !VM_ORDER.some((k) => TERRITOIRE_VM[k] === name && declared.has(k)),
  )

  const label = 'HEALTH_EXPECTED_VMS ↔ pg_matviews'
  const parts: string[] = []

  if (manquantes.length) {
    parts.push(
      `${manquantes.length} VM attendue(s) ABSENTE(S) : ` +
        manquantes.map((k) => `${k} → ${vmDeCle(k)}`).join(', ') +
        ' — /api/health rendra "error" en PERMANENCE ⇒ restart-loop Coolify toutes les 90 s.',
    )
  }
  if (nonDeclarees.length) {
    parts.push(
      `${nonDeclarees.length} VM présente(s) NON DÉCLARÉE(S) : ${nonDeclarees.join(', ')}` +
        ' — servie(s) par l’app mais hors du scoring health ⇒ NON SURVEILLÉE(S).',
    )
  }
  if (!parts.length) {
    // ⚠️ Le second chiffre est MESURÉ (matviews distinctes réellement vues dans pg_matviews),
    // pas recopié du premier : `pnr`+`rnn` sont 2 clés pour 1 matview, et un « N attendues,
    // N présentes » recopié serait une tautologie déguisée en mesure.
    const vues = new Set(expected.map(vmDeCle).filter((name) => present.has(name)))
    return {
      level: 'ok',
      label,
      detail: `${expected.length} clé(s) attendue(s) → ${vues.size} matview(s) présente(s) (mesuré), 0 divergence.`,
    }
  }
  // Le ✖ prime : un ⚠ ne doit jamais pouvoir noyer une absence bloquante.
  return { level: manquantes.length ? 'fail' : 'warn', label, detail: parts.join(' · ') }
}

// ── Contrôle 3 — fraîcheur ───────────────────────────────────────────────────

export interface FreshnessProbe {
  vm: string
  /** `MAX(an_obs)`. `null` = VM vide ou colonne absente — jamais assimilé à 0. */
  maxAnObs: number | null
  /** `last_analyze` ?? `last_autoanalyze` de `pg_stat_all_tables`. */
  lastAnalyze: Date | null
}

/**
 * ⚠️ Ne produit JAMAIS de ✖ : une VM périmée sert des chiffres faux avec aplomb, ce qui
 * mérite un signal — mais le verdict « périmé » repose sur des seuils arbitraires (1 an,
 * 90 j) qui ne peuvent pas décider seuls de l'échec d'un bootstrap.
 *
 * ⚠️ Ne re-vérifie PAS la parité VM ≡ live : `spike_perf_taxon_golden.ts` et
 * `spike_perf_accueil_stats_golden.ts` le font déjà. Dupliquer une vérification, c'est
 * créer une seconde vérité sur la même grandeur.
 */
export function verdictFreshness(p: FreshnessProbe, now: Date): Verdict {
  const raisons: string[] = []
  const anneeCourante = now.getUTCFullYear()

  if (p.maxAnObs === null) {
    raisons.push('MAX(an_obs) INDÉTERMINÉ (VM vide ?)')
  } else if (p.maxAnObs < anneeCourante - 1) {
    raisons.push(`MAX(an_obs) = ${p.maxAnObs} (< ${anneeCourante - 1})`)
  }

  if (p.lastAnalyze === null) {
    raisons.push('aucun ANALYZE enregistré')
  } else {
    const jours = Math.floor((now.getTime() - p.lastAnalyze.getTime()) / 86_400_000)
    if (jours > ANALYZE_WARN_DAYS) raisons.push(`dernier ANALYZE il y a ${jours} j (> ${ANALYZE_WARN_DAYS})`)
  }

  const chiffres = `MAX(an_obs) = ${p.maxAnObs ?? 'null'}, ANALYZE = ${p.lastAnalyze?.toISOString().slice(0, 10) ?? 'jamais'}`
  return raisons.length
    ? { level: 'warn', label: p.vm, detail: `${chiffres} — ${raisons.join(' ; ')}.` }
    : { level: 'ok', label: p.vm, detail: chiffres }
}

// ── Contrôle 4 — admin_config ────────────────────────────────────────────────

export interface AdminConfigProbe {
  /**
   * ⚠️ TROIS états, jamais deux. `unreadable` (droits, timeout, erreur non-42P01) ne doit
   * JAMAIS être rendu comme `absent` : « instance non bootstrapée » est un ✖ alarmiste qui
   * ferait échouer un bootstrap parfaitement sain sur un hoquet de connexion. Le script a le
   * droit de dire « je n'ai pas pu mesurer » ; il n'a pas le droit de conclure à sa place.
   */
  tableState: 'present' | 'absent' | 'unreadable'
  enrichmentConfig: { photos_nc_allowed?: boolean | null } | null
  territoriesConfig: unknown
}

/**
 * ⚠️ Ne vérifie PAS les licences ligne à ligne : le filtre au serving est déjà testé, et
 * ce serait du contrôle de CODE — le job du registre d'invariants, pas celui-ci.
 */
export function verdictAdminConfig(p: AdminConfigProbe): Verdict[] {
  if (p.tableState === 'absent') {
    return [
      {
        level: 'fail',
        label: 'admin_config',
        detail:
          'table ABSENTE (42P01) — instance non bootstrapée : tout réglage admin retombe sur les défauts EN SILENCE ' +
          '(getAdminConfig catche). Voir runbook 06 §tables admin.',
      },
    ]
  }
  if (p.tableState === 'unreadable') {
    return [
      {
        level: 'fail',
        label: 'admin_config',
        detail:
          'ILLISIBLE (erreur de requête ou droits) — contrôle 4 NON EXÉCUTÉ. ' +
          'Ce n’est PAS « absente » : ne pas en conclure que l’instance n’est pas bootstrapée.',
      },
    ]
  }

  const verdicts: Verdict[] = []

  // photos_nc_allowed — absent/null ⇒ `true` (cible AuRA libre), cf. getPhotosNcAllowed.
  // Ce n'est PAS une anomalie en soi : l'anomalie est CONTEXTUELLE (instance revendue).
  const nc = p.enrichmentConfig?.photos_nc_allowed
  verdicts.push(
    nc === false
      ? {
          level: 'ok',
          label: 'enrichment_config.photos_nc_allowed',
          detail: 'false — seules les licences commerciales (cc0/cc-by/cc-by-sa) sont servies.',
        }
      : {
          level: 'warn',
          label: 'enrichment_config.photos_nc_allowed',
          detail: `${nc === true ? 'true (explicite)' : 'absent/null ⇒ true'} — ${PHOTOS_NC_PHRASE}`,
        },
  )

  // territories_config — vide ⇒ tous les types restent proposés côté UI, y compris ceux
  // dont la VM n'existe pas sur cette instance (fiche vide, pas d'erreur).
  const tc = p.territoriesConfig
  if (Array.isArray(tc) && tc.length > 0) {
    const actifs = tc.filter((t) => (t as { enabled?: boolean })?.enabled !== false).length
    verdicts.push({
      level: 'ok',
      label: 'territories_config',
      detail: `${actifs} / ${tc.length} type(s) de territoire activé(s).`,
    })
  } else {
    verdicts.push({
      level: 'warn',
      label: 'territories_config',
      detail:
        '0 entrée (absent ou vide) — TOUS les types restent proposés côté UI, y compris ceux dont la VM ' +
        'n’existe pas sur cette instance : listes vides sans erreur. Voir runbook 06 §désactivation UI.',
    })
  }

  return verdicts
}

// ── Contrôle 5 — cohérence cd_ref des tables d'enrichissement ────────────────

/**
 * Story backlog-instances-gbif-6 (AC11). Compte les `cd_ref` DISTINCTS dont le `cd_ref`
 * n'est pas un taxon VALIDE de `taxonomie.taxref` (absent, ou `cd_nom <> cd_ref`).
 * Distincts, pas des lignes (revue A6) : `taxon_repartition` porte une ligne par pays et
 * `taxon_media` une par photo, un seul `cd_ref` faux s'affichait « 87 lignes ». Précédent :
 * `taxon_facts` livré avec 8 `cd_ref` faux sur 30, parce que devinés. Un `cd_ref` faux sert
 * la photo, la carte ou le texte d'un AUTRE taxon, `200 OK`, sans un message.
 *
 * TOUTES les lignes, passe supra de `taxon_descriptions` comprise : aucun filtre de rang.
 * `table` est un `vm(...)` (constante serveur) ; `taxonomie.taxref` est un schéma source.
 */
export function buildCdRefOrphelinsSql(table: string): string {
  return `SELECT COUNT(DISTINCT x.cd_ref) AS n
            FROM ${table} x
           WHERE NOT EXISTS (SELECT 1 FROM taxonomie.taxref t
                              WHERE t.cd_nom = x.cd_ref AND t.cd_nom = t.cd_ref)`
}

/** Sonde de `taxonomie.taxref` : sans elle, son absence (`42P01`) se lisait « table d'enrichissement absente ». */
export const TAXREF_SONDE_SQL = 'SELECT 1 FROM taxonomie.taxref LIMIT 1'

export function verdictCdRef(table: string, orphelins: number | null | 'absente' | 'taxref-absente'): Verdict {
  const label = `${table} · cd_ref`
  if (orphelins === 'taxref-absente') {
    return { level: 'fail', label, detail: 'NON MESURÉ : taxonomie.taxref introuvable, aucun cd_ref ne peut être vérifié.' }
  }
  if (orphelins === 'absente') {
    return { level: 'warn', label, detail: 'table absente, rien à vérifier (l’absence est déjà un ✖ du contrôle 1).' }
  }
  if (orphelins === null) {
    return { level: 'fail', label, detail: 'NON MESURÉ (erreur de requête ou droits) — ce n’est pas « 0 orphelin ».' }
  }
  if (orphelins > 0) {
    return {
      level: 'fail',
      label,
      detail:
        `${fr(orphelins)} cd_ref absent(s) de taxonomie.taxref ou non valide(s) ` +
        '— elles servent le contenu d’un autre taxon (ou d’aucun), sans message.',
    }
  }
  return { level: 'ok', label, detail: '0 cd_ref hors taxon valide TaxRef.' }
}

// ── Sortie ───────────────────────────────────────────────────────────────────

/** Exit 1 dès un ✖. Un ⚠ (couverture faible mais non nulle) n'échoue pas : il informe. */
export function exitCodeFor(verdicts: Verdict[]): number {
  return verdicts.some((v) => v.level === 'fail') ? 1 : 0
}

export function formatSection(title: string, verdicts: Verdict[]): string {
  const lines = [`── ${title} ${'─'.repeat(Math.max(0, 74 - title.length))}`]
  for (const v of verdicts) lines.push(`  ${SIGIL[v.level]} ${v.label} : ${v.detail}`)
  return lines.join('\n')
}

// ═════════════════════════════════════════════════════════════════════════════
// Couche IMPURE — accès DB. LECTURE SEULE.
// ═════════════════════════════════════════════════════════════════════════════

/**
 * `.env.local` façon maison (précédent : `spike_perf_taxon_golden.ts` et voisins).
 *
 * ⚠️ Nécessaire : `psql` n'est pas installé sur la machine de dev, les scripts de ce dépôt
 * tournent en `npx tsx` et lisent `.env.local` eux-mêmes. Doit être appelé AVANT
 * l'import de `src/lib/db.ts` et `src/lib/dbSchema.ts`, qui figent `process.env` à
 * l'évaluation du module — d'où les `await import()` dans `main()`.
 */
function loadEnvLocal(): void {
  const envPath = path.join(__dirname, '..', '.env.local')
  if (!fs.existsSync(envPath)) return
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

/** Code d'erreur PostgreSQL « relation inexistante ». */
const UNDEFINED_TABLE = '42P01'

type Queryable = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }

/** `SELECT` protégé : renvoie `null` sur 42P01, `undefined` sur toute autre erreur. */
async function select(
  pool: Queryable,
  sql: string,
  params: unknown[] = [],
): Promise<Record<string, unknown>[] | null | undefined> {
  try {
    const r = await pool.query(sql, params)
    return r.rows
  } catch (e) {
    if ((e as { code?: string })?.code === UNDEFINED_TABLE) return null
    console.error(`  [erreur SQL] ${(e as Error).message}`)
    return undefined
  }
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

async function main(): Promise<void> {
  loadEnvLocal()

  // Imports DIFFÉRÉS : `db.ts` construit le Pool et `dbSchema.ts` fige `DB_SCHEMA` à
  // l'évaluation du module. Les importer en tête lirait un `process.env` sans `.env.local`.
  // ⚠️ INV-003 : on réutilise `vm()`, on n'en reconstruit pas un second ici.
  const { default: pool } = await import('../src/lib/db')
  const { vm, DB_SCHEMA } = await import('../src/lib/dbSchema')
  const p = pool as unknown as Queryable

  const now = new Date()
  const tous: Verdict[] = []

  console.log('')
  console.log(`check-tenant — DB_SCHEMA=${DB_SCHEMA} · base=${process.env.DB_NAME ?? '?'} · ${now.toISOString()}`)
  console.log('LECTURE SEULE. Conformité d’instance, PAS un check de liveness (cf. /api/health).')
  console.log('')

  // ── Contrôle 1 — enrichissement ────────────────────────────────────────────
  const catRows = await select(p, `SELECT COUNT(DISTINCT cd_ref) AS n FROM ${vm('observatoire_especes_catalogue')}`)
  const catalogue = catRows ? num(catRows[0]?.n) : null

  const v1: Verdict[] = []
  for (const table of ENRICHMENT_TABLES) {
    const rows = await select(p, `SELECT COUNT(*) AS n FROM ${vm(table)}`)
    if (rows === null) {
      v1.push(verdictEnrichment({ table, present: false, rows: null, covered: null, catalogue }))
      continue
    }
    const n = rows === undefined ? null : num(rows[0]?.n)
    let covered: number | null = null
    if (n !== null && n > 0 && catalogue !== null && catalogue > 0) {
      const cov = await select(
        p,
        `SELECT COUNT(DISTINCT t.cd_ref) AS n
           FROM ${vm(table)} t
           JOIN ${vm('observatoire_especes_catalogue')} c ON c.cd_ref = t.cd_ref`,
      )
      covered = cov ? num(cov[0]?.n) : null
    }
    v1.push(verdictEnrichment({ table, present: true, rows: n, covered, catalogue }))
  }
  console.log(formatSection('Contrôle 1 — enrichissement (le seul échec 100 % muet)', v1))
  console.log(
    `     catalogue de référence : ${catalogue === null ? 'observatoire_especes_catalogue ABSENTE' : `${fr(catalogue)} cd_ref`}`,
  )
  console.log('')
  tous.push(...v1)

  // ── Contrôle 2 — HEALTH_EXPECTED_VMS ↔ réalité ─────────────────────────────
  const { keys: expected, defaulted } = parseExpectedVms(process.env.HEALTH_EXPECTED_VMS)
  const mvRows = await select(p, `SELECT matviewname FROM pg_matviews WHERE schemaname = $1`, [DB_SCHEMA])
  // ⚠️ `pg_matviews` illisible ⇒ liste VIDE ⇒ « toutes les VMs attendues sont ABSENTES ⇒
  // restart-loop Coolify ». Ce serait le PIRE faux positif du script : un ✖ alarmiste,
  // bloquant (exit 1), sur une base parfaitement saine dont on n'a simplement pas pu lire le
  // catalogue. Une liste non lue n'est pas une liste vide — on le dit, on ne conclut pas.
  const matviewsLues = Array.isArray(mvRows)
  const matviews = matviewsLues ? mvRows.map((r) => String(r.matviewname)) : []
  const v2 = matviewsLues
    ? [verdictHealthVms(expected, matviews)]
    : [
        {
          level: 'fail' as Level,
          label: 'HEALTH_EXPECTED_VMS ↔ pg_matviews',
          detail:
            'pg_matviews ILLISIBLE — contrôles 2 ET 3 NON EXÉCUTÉS. ' +
            'Ce n’est PAS « aucune VM » : ne pas en conclure à un restart-loop Coolify.',
        },
      ]
  console.log(formatSection('Contrôle 2 — HEALTH_EXPECTED_VMS ↔ pg_matviews', v2))
  console.log(
    `     déclaré : ${expected.join(',')}${defaulted ? ' (DÉFAUT — variable absente ou invalide)' : ''} · ` +
      (matviewsLues ? `${matviews.length} matview(s) dans ${DB_SCHEMA}` : `catalogue de ${DB_SCHEMA} NON LU`),
  )
  console.log('')
  tous.push(...v2)

  // ── Contrôle 3 — fraîcheur ─────────────────────────────────────────────────
  const v3: Verdict[] = []
  const vmsTerritoire = [...new Set(Object.values(TERRITOIRE_VM))].filter((n) => matviews.includes(n))
  for (const name of vmsTerritoire) {
    const anRows = await select(p, `SELECT MAX(an_obs) AS an FROM ${vm(name)}`)
    const statRows = await select(
      p,
      `SELECT GREATEST(COALESCE(last_analyze, '-infinity'::timestamptz),
                       COALESCE(last_autoanalyze, '-infinity'::timestamptz)) AS a
         FROM pg_stat_all_tables WHERE schemaname = $1 AND relname = $2`,
      [DB_SCHEMA, name],
    )
    const rawA = statRows?.[0]?.a as Date | string | null | undefined
    const parsed = rawA ? new Date(rawA) : null
    v3.push(
      verdictFreshness(
        {
          vm: name,
          maxAnObs: anRows ? num(anRows[0]?.an) : null,
          lastAnalyze: parsed && Number.isFinite(parsed.getTime()) ? parsed : null,
        },
        now,
      ),
    )
  }
  if (!v3.length)
    v3.push(
      matviewsLues
        ? { level: 'warn', label: '(aucune VM territoire)', detail: '0 matview territoire présente — rien à dater.' }
        : { level: 'warn', label: '(non exécuté)', detail: 'pg_matviews illisible — fraîcheur NON MESURÉE (≠ « périmée »).' },
    )
  console.log(formatSection('Contrôle 3 — fraîcheur des VMs territoire', v3))
  console.log('     parité VM ≡ live NON re-vérifiée ici (spike_perf_*_golden.ts la couvre déjà).')
  console.log('')
  tous.push(...v3)

  // ── Contrôle 4 — admin_config ──────────────────────────────────────────────
  const cfgRows = await select(p, `SELECT key, value FROM ${vm('admin_config')} WHERE key = ANY($1)`, [
    ['enrichment_config', 'territories_config'],
  ])
  const byKey = new Map((cfgRows ?? []).map((r) => [String(r.key), r.value]))
  const v4 = verdictAdminConfig({
    tableState: cfgRows === null ? 'absent' : cfgRows === undefined ? 'unreadable' : 'present',
    enrichmentConfig: (byKey.get('enrichment_config') as { photos_nc_allowed?: boolean | null } | undefined) ?? null,
    territoriesConfig: byKey.get('territories_config') ?? null,
  })
  console.log(formatSection('Contrôle 4 — admin_config (risque juridique)', v4))
  console.log('')
  tous.push(...v4)

  // ── Contrôle 5 — cohérence cd_ref ─────────────────────────────────────────
  const v5: Verdict[] = []
  const taxref = await select(p, TAXREF_SONDE_SQL)
  for (const table of ENRICHMENT_TABLES) {
    if (taxref === null) {
      v5.push(verdictCdRef(table, 'taxref-absente'))
      continue
    }
    const rows = await select(p, buildCdRefOrphelinsSql(vm(table)))
    v5.push(verdictCdRef(table, rows === null ? 'absente' : rows === undefined ? null : num(rows[0]?.n)))
  }
  console.log(formatSection('Contrôle 5 — cd_ref des tables d’enrichissement ↔ TaxRef', v5))
  console.log('')
  tous.push(...v5)

  // ── Bilan ──────────────────────────────────────────────────────────────────
  const n = (l: Level) => tous.filter((v) => v.level === l).length
  const code = exitCodeFor(tous)
  console.log(`Bilan : ${n('ok')} ✔ · ${n('warn')} ⚠ · ${n('fail')} ✖  →  exit ${code}`)
  console.log(
    code === 0
      ? 'Aucun ✖. Les ⚠ informent, ils ne bloquent pas. Ce vert ne prouve RIEN sur l’exactitude des données servies.'
      : 'Au moins un ✖ : cette instance servira des pages vides ou fera boucler Coolify, SANS le dire.',
  )
  console.log('')

  await (pool as unknown as { end: () => Promise<void> }).end()
  process.exitCode = code
}

// Garde d'entrée directe : `main()` ne tourne que sous `npx tsx scripts/check-tenant.ts`,
// jamais à l'import (tests) — sinon les tests des fonctions pures ouvriraient un pool.
if (process.argv[1] && /check-tenant\.ts$/.test(process.argv[1])) main()
