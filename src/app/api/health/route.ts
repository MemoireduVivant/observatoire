// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: sonde Coolify ; son corps ne porte aucune donnée taxon ni territoire, et la fermer redémarrerait le conteneur en boucle (AC5).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
/**
 * Route /api/health — signal de santé liveness pour Coolify (natif) et Uptime Robot (Netlify).
 *
 * Schéma figé v2 (cf. spec backlog-runbook-healthcheck-v010 + addendum 2026-05-04 D1+D2+D3) :
 *   {
 *     status: 'ok' | 'degraded',
 *     db: boolean,
 *     vms: Record<VmKey, 'ok' | 'error' | 'skipped'>,
 *     ts: string  // ISO8601
 *   }
 *
 * Sémantique liveness (D2) — un VM joignable (query OK, count quelconque y compris 0) renvoie
 * 'ok'. Le data freshness (count > 0) n'est PAS un check de liveness ; un déploiement avec VMs
 * créées mais non encore peuplées doit pouvoir répondre 200 (sinon Coolify restart loop).
 *
 * Multi-tenant (D3) — la liste des VMs attendues est dérivée de `HEALTH_EXPECTED_VMS` (env var
 * optionnelle, CSV de clés `VmKey`). Default = TERRITOIRE_ORDER complet (les types historiques). Les types
 * absents de la liste sont marqués 'skipped' et exclus du scoring. Permet à une instance mdv
 * (sans ZNIEFF/ENS/PNR/RNN : `HEALTH_EXPECTED_VMS=com,epci,mailles`) de ne checker que ses VMs réelles.
 *
 * Privacy (D1) — pas d'info sensible : pas de hostname/version/stack, et pas de row counts
 * (principe de moindre information ; un health-check n'a pas vocation à exposer les volumes).
 *
 * ⚠️ AMENDEMENT DATÉ À D1 — 2026-08-07, story `backlog-exposition-partage-public` (AC0.bis).
 * Le champ `pool` ci-dessous EST une information de plus sur une route publique, donc une entorse
 * assumée à D1. Elle est bornée et raisonnée, pas un oubli :
 *   · ce que D1 interdit, ce sont les **volumes de données** et l'**empreinte technique**
 *     (hostname, version, stack) ; `totalCount`/`idleCount`/`waitingCount` ne disent rien des
 *     données servies ni de la pile — ils disent l'état de saturation à l'instant t ;
 *   · ce que ça concède : un observateur apprend quand le pool sature. Il l'apprendrait de toute
 *     façon en mesurant les temps de réponse — le gain pour lui est marginal ;
 *   · ce que ça rapporte : `src/lib/db.ts` déclare `max: 5` et personne ne sait si c'est la bonne
 *     valeur (le plafond réel de la base distante n'est pas mesuré, et la base a déménagé le
 *     2026-07-28). Ces trois compteurs sont ce qui permettra de trancher **avec un chiffre** au
 *     lieu d'une intuition, pendant la fenêtre où le trafic existe — un pic non observé ne se
 *     remesure pas.
 * ⛔ Si l'entorse devient gênante, la sortie est de **gater le champ**, jamais de rétablir `max`
 * à l'aveugle : le compteur est ce qui rend la décision possible.
 *
 * ⚠️ SECOND AMENDEMENT — 2026-09-14, story A7 (`backlog-perf-budget-clients-pool`, D2). Le champ
 * `pool` porte deux mesures de plus, `waitingMax` et `waitTotalMs`, **cumulées depuis le
 * démarrage du process**. Elles ne concèdent rien de neuf au regard de D1 (mêmes agrégats de
 * saturation, sans identifiant ni URL), et elles referment le trou qui a rendu la campagne A6
 * inexploitable : les trois jauges existantes sont des PHOTOS, et une file qui monte puis
 * retombe entre deux sondes ne laisse aucune trace dans une photo. `max: 5` ne se décidera
 * qu'avec ces deux chiffres-là.
 */
import { NextResponse } from 'next/server'
import { SCHEMA_ATTENDU_VMS, SQL_SCHEMA_VMS } from '@/lib/especes/catalogueSql'
import { DB_SCHEMA, vm } from '@/lib/dbSchema'
import pool, { poolCumuls } from '@/lib/db'
import { TERRITOIRE_CONFIG, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { FORME_ID_TYPE } from '@/lib/territoireConfigServeur'
import { probeNativeSqlite } from '@/lib/gpkgBuilder'
import { PARAMS_BARRIERE_SOURCE, SQL_BARRIERE_SOURCE, etatBarriere, type EtatBarriereSource } from '@/lib/barriereSource'
import { BASCULE_INDISPONIBLE, SQL_JOURNAL_BASCULE, etatBascule, type BasculeVms } from '@/lib/basculeVms'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const QUERY_TIMEOUT_MS = 2000

// Story backlog-territoires-5 (D5-7) : une clé est un type historique (`TERRITOIRE_ORDER`) ou un
// type de la base (`id_type` du registre), servi par la VM générique. Plus une union fermée.
type VmKey = string
type VmStatus = 'ok' | 'error' | 'skipped'

interface HealthBody {
  status: 'ok' | 'degraded'
  db: boolean
  vms: Record<VmKey, VmStatus>
  // Story 14-11 (AC6) — sonde ADVISORY du module natif better-sqlite3 (export GPKG).
  // ⚠️ CONTRAT NON NÉGOCIABLE (docs/configuration/env.md, boucle de redémarrage Coolify) : ce champ est
  // HORS de la map `vms`, N'entre JAMAIS dans le scoring `anyError`/`status`, n'est
  // JAMAIS dérivé de HEALTH_EXPECTED_VMS, et n'affecte PAS le code HTTP 200/503.
  // `native_gpkg:'error'` est purement informatif — il ne fait pas boucler Coolify.
  native_gpkg: 'ok' | 'error'
  // AC0.bis (story `backlog-exposition-partage-public`) — saturation du pool `pg`.
  // ⚠️ MÊME CONTRAT NON NÉGOCIABLE que `native_gpkg` ci-dessus : HORS de `vms`, JAMAIS dans le
  // scoring `anyError`/`status`, JAMAIS dérivé de HEALTH_EXPECTED_VMS, sans effet sur le
  // 200/503. Un pool saturé est un signal à LIRE, pas une raison de tuer le container : le
  // redémarrer aggraverait précisément la saturation qu'il signale (mémoire restart-loop Coolify).
  // ⚠️ A7/D2 — les trois jauges sont INSTANTANÉES, les deux cumuls ne le sont pas. Cette
  // distinction est tout l'intérêt du champ : une saturation de trois secondes n'existe pas
  // pour un superviseur qui sonde toutes les trente. Même contrat non négociable que ci-dessus
  // (hors `vms`, hors scoring, sans effet sur le 200/503), et même régime de vie privée (D1) :
  // ce sont des agrégats de process, sans identifiant, sans URL, sans volume de données.
  // Lot comptage (AC20) — forme des VMs d'agrégats dont un lot a changé le schéma. ⚠️ MÊME
  // CONTRAT NON NÉGOCIABLE que `native_gpkg` et `pool` : HORS de `vms`, JAMAIS dans le scoring,
  // sans effet sur le 200/503 (INV-005). `/api/health` comptait des VMs présentes et ne savait
  // rien de leur FORME : une VM d'ancien schéma y était invisible, pendant que la route servait
  // l'ancien comptage. `ancien_schema` NOMME les colonnes manquantes.
  schema_vms: Record<string, { etat: 'a_jour' | 'ancien_schema' | 'absente' | 'indisponible'; colonnes_manquantes: string[] }>
  // Story backlog-sensibilite-6a (AC6) : le compte de l'application lit-il la source
  // (les observations brutes) ? `rompue` sur une base à compte unique. ⚠️ MÊME CONTRAT NON
  // NÉGOCIABLE que `native_gpkg`, `pool` et `schema_vms` : HORS de `vms`, JAMAIS dans le scoring,
  // sans effet sur le 200/503 (INV-005). Chez un client, les deux comptes sont recommandés, pas
  // imposés : un avertissement à lire, jamais une raison de redémarrer le conteneur.
  barriere_source: EtatBarriereSource
  // Story backlog-sensibilite-4 (AC5) : la dernière bascule des VMs (verdict de sa sonde,
  // génération de la couche lue, contrôles non verts). ⚠️ MÊME CONTRAT NON NÉGOCIABLE que
  // `barriere_source` : HORS de `vms`, JAMAIS dans le scoring, sans effet sur le 200/503
  // (INV-005). Une bascule refusée laisse les VMs précédentes servies : à lire, jamais une
  // raison de redémarrer le conteneur.
  bascule_vms: BasculeVms
  pool: {
    totalCount: number
    idleCount: number
    waitingCount: number
    /** Plus grande file observée depuis le démarrage du process. */
    waitingMax: number
    /** Temps d'attente EN FILE cumulé depuis le démarrage du process, en millisecondes. */
    waitTotalMs: number
  }
  ts: string
}

/**
 * Lecture défensive des trois compteurs natifs du `Pool` de `pg`.
 *
 * ⚠️ Repli sur 0, jamais d'absence de clé ni d'`undefined` : ce body est parsé par des
 * superviseurs (Coolify, Uptime Robot) et par un humain en `curl` pendant un pic. Une forme
 * instable au moment où on la lit est pire qu'un chiffre approximatif.
 */
function poolCounters(): HealthBody['pool'] {
  const p = pool as unknown as Partial<Record<'totalCount' | 'idleCount' | 'waitingCount', number>>
  // ⚠️ A7/D2 — les cumuls ne sont PAS lus sur le pool : ils sont entretenus par `src/lib/db.ts`
  // sur le passage de chaque acquisition. Les lire ici comme les trois autres ferait croire
  // qu'ils sont du même genre, alors que c'est précisément leur différence qui les rend utiles.
  const cumuls = poolCumuls()
  return {
    totalCount: p.totalCount ?? 0,
    idleCount: p.idleCount ?? 0,
    waitingCount: p.waitingCount ?? 0,
    waitingMax: cumuls.waitingMax,
    waitTotalMs: cumuls.waitTotalMs,
  }
}

/**
 * Story backlog-territoires-5 (D5-7) : un type de la base n'est scoré que NOMMÉ ainsi dans
 * `HEALTH_EXPECTED_VMS` (`com,zonage:m5`). Jamais par sa seule forme : une faute de frappe ou un
 * nom de VM d'agrégat (`home_global_stats`) a la forme d'un `id_type`, et le sonder sur une instance
 * sans VM générique ferait redémarrer Coolify toutes les 90 s.
 */
const PREFIXE_TYPE_GENERIQUE = 'zonage:'

// INV-005 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-005
function getExpectedVms(): Set<VmKey> {
  const raw = process.env.HEALTH_EXPECTED_VMS?.trim()
  if (!raw) return new Set(TERRITOIRE_ORDER as VmKey[])
  const allowed = new Set(TERRITOIRE_ORDER as VmKey[])
  const parsed = raw
    .split(',')
    .map((s) => s.trim())
    .flatMap((s): VmKey[] => {
      if (allowed.has(s)) return [s]
      const id = s.startsWith(PREFIXE_TYPE_GENERIQUE) ? s.slice(PREFIXE_TYPE_GENERIQUE.length) : null
      return id !== null && !allowed.has(id) && FORME_ID_TYPE.test(id) ? [id] : []
    })
  // Fallback de sécurité : si la conf est syntaxiquement invalide (vide après filtre), on
  // retombe sur la liste complète plutôt que de marquer toutes les VMs 'skipped'.
  return parsed.length > 0 ? new Set(parsed) : new Set(TERRITOIRE_ORDER as VmKey[])
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  const wrapped = promise.catch(() => null as T | null).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  })
  return Promise.race([wrapped, timeout])
}

async function pingDb(): Promise<boolean> {
  const result = await withTimeout(pool.query('SELECT 1'), QUERY_TIMEOUT_MS)
  return result !== null
}

async function checkVm(type: VmKey): Promise<VmStatus> {
  // Story backlog-territoires-5 (D5-7) : un type de la base se sonde sur la VM générique, sa valeur
  // en paramètre. Le health ne lit pas le registre : la liveness de la chaîne DB→VM→app suffit.
  if (!Object.hasOwn(TERRITOIRE_CONFIG, type)) {
    const res = await withTimeout(pool.query(`SELECT 1 FROM ${vm('observatoire_zonage')} WHERE type_zone = $1 LIMIT 1`, [type]), QUERY_TIMEOUT_MS)
    return res !== null ? 'ok' : 'error'
  }
  const cfg = TERRITOIRE_CONFIG[type]
  if (!cfg) return 'error'
  // typeVal pour pnr/rnn (VM partagée observatoire_protection avec colonne discriminante
  // type_zone) → param positionnel $1. cfg.vm et cfg.typeCol sont des constantes serveur
  // statiques (whitelist via TERRITOIRE_CONFIG), safe à interpoler.
  const sql = cfg.typeCol && cfg.typeVal
    ? `SELECT 1 FROM ${cfg.vm} WHERE ${cfg.typeCol} = $1 LIMIT 1`
    : `SELECT 1 FROM ${cfg.vm} LIMIT 1`
  const params = cfg.typeCol && cfg.typeVal ? [cfg.typeVal] : []
  const result = await withTimeout(pool.query(sql, params), QUERY_TIMEOUT_MS)
  // Liveness (D2) : query a abouti (peu importe que LIMIT 1 retourne 0 ou 1 ligne) → 'ok'.
  // Une VM vide reste un signe que la chaîne DB→VM→app est saine.
  return result !== null ? 'ok' : 'error'
}

/** Sonde de FORME des VMs d'agrégats (lot comptage). Ne throw jamais : `indisponible` au pire. */
async function schemaVms(): Promise<HealthBody['schema_vms']> {
  const vms = Object.keys(SCHEMA_ATTENDU_VMS)
  const indispo = Object.fromEntries(vms.map((v) => [v, { etat: 'indisponible' as const, colonnes_manquantes: [] }]))
  const noms: string[] = []
  const cols: string[] = []
  for (const [v, cs] of Object.entries(SCHEMA_ATTENDU_VMS)) for (const c of cs) { noms.push(v); cols.push(c) }
  // `Promise.resolve().then(…)` : un throw SYNCHRONE du driver devient un rejet, que `withTimeout`
  // rabat sur `null`. Ce champ ne doit jamais pouvoir faire échouer le handler.
  const res = await withTimeout(
    Promise.resolve().then(() =>
      pool.query<{ vm: string; existe: boolean; manquantes: string[] }>(SQL_SCHEMA_VMS, [DB_SCHEMA, noms, cols])
    ),
    QUERY_TIMEOUT_MS
  )
  if (!res || !Array.isArray(res.rows)) return indispo
  const out: HealthBody['schema_vms'] = { ...indispo }
  for (const r of res.rows) {
    out[r.vm] = !r.existe
      ? { etat: 'absente', colonnes_manquantes: [] }
      : r.manquantes.length
        ? { etat: 'ancien_schema', colonnes_manquantes: r.manquantes }
        : { etat: 'a_jour', colonnes_manquantes: [] }
  }
  return out
}

/** Les 7 historiques, puis les types de la base attendus : les clés de `vms`, toujours. */
function clesVms(expected: Set<VmKey>): VmKey[] {
  return [...TERRITOIRE_ORDER, ...[...expected].filter((k) => !Object.hasOwn(TERRITOIRE_CONFIG, k))]
}

function emptyVms(status: VmStatus, cles: readonly VmKey[]): Record<VmKey, VmStatus> {
  return Object.fromEntries(cles.map((k) => [k, status]))
}

export async function GET() {
  const expected = getExpectedVms()
  const cles = clesVms(expected)
  const body: HealthBody = {
    status: 'degraded',
    db: false,
    vms: emptyVms('error', cles),
    native_gpkg: 'error',
    schema_vms: {},
    barriere_source: 'indisponible',
    bascule_vms: BASCULE_INDISPONIBLE,
    pool: { totalCount: 0, idleCount: 0, waitingCount: 0, waitingMax: 0, waitTotalMs: 0 },
    ts: '',
  }

  // Sonde advisory du module natif GPKG (Story 14-11, AC6) — indépendante de la DB
  // (better-sqlite3 sur :memory:). Renseignée AVANT le scoring, mais VOLONTAIREMENT
  // exclue de `anyError`/`status` ci-dessous : un natif KO ne doit jamais faire
  // basculer le health en 503 (sinon restart-loop Coolify).
  body.native_gpkg = await probeNativeSqlite()

  body.db = await pingDb()
  if (body.db) {
    const types = cles
    // Sérialisation (P1 fix) : pool max=5, on évite Promise.all sur 7 queries qui satureraient
    // le pool et bloqueraient les autres routes API. Latence cumulative ≈ 100-200ms en live,
    // négligeable pour un health-check 30s interval.
    for (const t of types) {
      if (!expected.has(t)) {
        body.vms[t] = 'skipped'
        continue
      }
      body.vms[t] = await checkVm(t)
    }
  }

  // Scoring : 'ok' si DB ✅ ET aucune VM attendue n'est en 'error'. Les 'skipped' sont
  // ignorés (par construction : non attendues pour cette instance multi-tenant).
  const anyError = (Object.values(body.vms) as VmStatus[]).some((v) => v === 'error')
  body.status = body.db && !anyError ? 'ok' : 'degraded'

  // AC0.bis — lu APRÈS les sondes (donc au moment le plus chargé du handler, ce qui rend
  // `waitingCount` significatif) et APRÈS le scoring, pour qu'il soit structurellement
  // impossible de le faire entrer dans `anyError` par une édition future distraite.
  body.pool = poolCounters()

  // Lot comptage (AC20) — sondé APRÈS le scoring, pour la même raison que `pool` : qu'il soit
  // structurellement impossible de le faire entrer dans `anyError` (INV-005, restart-loop Coolify).
  if (body.db) body.schema_vms = await schemaVms()

  // Story backlog-sensibilite-6a (AC6), après le scoring, pour la même raison que `pool` et
  // `schema_vms`. Lecture du catalogue seulement, jamais de la source elle-même.
  if (body.db) {
    const res = await withTimeout(Promise.resolve().then(() => pool.query(SQL_BARRIERE_SOURCE, [...PARAMS_BARRIERE_SOURCE])), QUERY_TIMEOUT_MS)
    body.barriere_source = etatBarriere(res)
  }

  // Story backlog-sensibilite-4 (AC5), après le scoring, pour la même raison. Table absente
  // (instance d'avant la bascule, `42P01`) ou délai : `withTimeout` rend `null`, d'où `indisponible`.
  if (body.db) {
    const res = await withTimeout(Promise.resolve().then(() => pool.query(SQL_JOURNAL_BASCULE)), QUERY_TIMEOUT_MS)
    body.bascule_vms = etatBascule(res)
  }

  body.ts = new Date().toISOString()

  return NextResponse.json(body, {
    status: body.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}
