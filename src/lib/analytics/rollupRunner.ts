// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Exécution du rollup quotidien — **server-only** (story analytics-3, AC3). Importe `pool` :
 * ne JAMAIS l'importer depuis un Client Component. Les helpers PURS (SQL, bornes, KPI) vivent
 * dans `./rollup.ts` ; même discipline qu'`analyticsConfigCore.ts` ↔ `analyticsConfig.ts`.
 *
 * ⚠️ **Déclenchement PARESSEUX, dans la route de lecture — pas dans le layout admin.**
 * `GET /api/admin/analytics` n'est atteinte que par un admin authentifié qui ouvre l'écran
 * « Fréquentation » ; le layout, lui, est traversé par CHAQUE page admin — un rollup y
 * pendrait au cou de tous les écrans de configuration.
 *
 * ⚠️ **Ce rollup EST attendu (`await`) — contrat OPPOSÉ à celui du pixel.** `/api/track` est
 * fire-and-forget (204 immédiat, erreurs avalées, jamais attendu) ; ici, ne pas attendre
 * afficherait un écran vide au premier chargement qui se corrigerait au refresh suivant —
 * ce qui ressemble à un bug. L'attente est bornée : seuls les jours encore ouverts sont
 * recalculés, et le filtre porte sur `ts` (index).
 *
 * ⚠️ **Fail-safe : ne throw JAMAIS.** Table absente (`42P01` sur une instance mdv non
 * seedée), base en lecture seule, timeout ⇒ l'erreur est avalée et la route sert ce qui
 * existe (souvent : rien ⇒ l'état vide de l'écran). Le rollup ne doit jamais faire échouer
 * la lecture.
 *
 * ⚠️ **Ne PAS utiliser `queryWithTimeout`** : il checkout un client dédié sur un pool
 * `max: 5`. `pool.query` simple.
 */
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import { bornePremierPassage, buildRollupUpsertSql, computeRollupFrom } from './rollup'
import { jourParis } from './jour'

/**
 * Fraîcheur maximale tolérée avant de rejouer le rollup.
 *
 * ⚠️⚠️ **Ce n'est PAS un mémo « un par jour ».** Un mémo journalier serait une contradiction
 * frontale avec l'AC3 (« le jour courant est TOUJOURS recalculé ») et avec le commentaire de
 * `computeRollupFrom` : sur un process long (Coolify `node server.js`, conteneur serverless
 * chaud), le rollup ne tournerait qu'**une fois par jour**. L'admin qui ouvre l'écran à 9 h
 * puis le recharge à 18 h pour le montrer à son élu verrait **exactement les mêmes chiffres**,
 * F5 compris — le symptôme « visites d'avant 9 h, éternellement » que la borne inclusive de
 * `computeRollupFrom` existe précisément pour empêcher. Un chiffre plausible, stable, et faux.
 *
 * 60 s suffisent à absorber une tempête (rechargements, deux admins simultanés, préchargement
 * Next) sans jamais laisser vieillir l'écran de façon visible.
 */
const FRAICHEUR_MS = 60_000

/**
 * Délai d'attente après un échec, avant de retenter.
 *
 * ⚠️ Sans lui, la purge du mémo à l'échec transforme une panne en **martèlement** : sur une
 * instance où le rollup échoue structurellement (table absente, base en lecture seule,
 * collision `21000`), *chaque* chargement de l'écran relancerait deux requêtes — dont, tant
 * que `analytics_daily` reste vide, le passage de backfill. La protection anti-tempête ne
 * doit pas exister uniquement sur le chemin nominal, c'est-à-dire là où elle ne sert à rien.
 */
const BACKOFF_ECHEC_MS = 120_000

/**
 * Mémo module-level : **une seule exécution en vol, et pas plus d'une par fenêtre de
 * fraîcheur**. Deux admins qui ouvrent l'écran en même temps partagent la même promesse (pas
 * deux upserts concurrents sur un pool de 5 connexions).
 *
 * ⚠️ Portée = **le process**. Sur Netlify (une lambda par instance) ou en réplicas Coolify,
 * chaque process a son propre mémo : c'est un garde-fou anti-tempête local, pas un verrou
 * distribué. L'upsert est idempotent (`ON CONFLICT DO UPDATE`), donc deux passages concurrents
 * convergent — ils ne se corrompent pas.
 */
const memoire = etatProcessus('analytics.rollupRunner', () => ({
  memo: null as { debut: number; promesse: Promise<void>; echec: boolean } | null,
}))

/** Purge du mémo — réservé aux tests. */
export function resetRollupMemo(): void {
  memoire.memo = null
}

async function runRollup(): Promise<void> {
  const daily = vm('analytics_daily')
  const raw = vm('analytics_events')
  const aujourdhui = jourParis()

  // Dernier jour déjà roulé. `::text` : `pg` rendrait sinon un objet `Date` interprété dans
  // le fuseau du process — exactement le décalage que cette story existe pour supprimer.
  const dernier = await pool.query<{ m: string | null }>(
    `SELECT MAX(jour)::text AS m FROM ${daily}`,
  )
  const lastRolledDay = dernier.rows[0]?.m ?? null
  // Table vide ⇒ premier passage : borné aux mois que l'écran sait afficher, jamais `null`
  // (= tout l'historique d'une table sans purge, `await`é dans la requête HTTP).
  const depuis =
    lastRolledDay === null
      ? bornePremierPassage(aujourdhui)
      : computeRollupFrom(lastRolledDay, aujourdhui)

  await pool.query(buildRollupUpsertSql(raw, daily), [depuis])
}

/**
 * Garantit que le rollup a tourné récemment dans ce process, puis rend la main.
 *
 * Fail-safe : ne rejette **jamais**. En cas d'échec le mémo est conservé mais marqué, et la
 * prochaine tentative n'aura lieu qu'après `BACKOFF_ECHEC_MS` — ni condamner l'écran jusqu'au
 * lendemain, ni marteler une base déjà en difficulté.
 */
export async function ensureRollup(now: number = Date.now()): Promise<void> {
  if (memoire.memo) {
    const age = now - memoire.memo.debut
    if (age < (memoire.memo.echec ? BACKOFF_ECHEC_MS : FRAICHEUR_MS)) return memoire.memo.promesse
  }

  const courant: { debut: number; promesse: Promise<void>; echec: boolean } = {
    debut: now,
    promesse: Promise.resolve(),
    echec: false,
  }
  courant.promesse = runRollup().catch(() => {
    // Fail-safe : l'erreur est avalée ici (jamais propagée à la route). Aucun log de contenu :
    // rien de ce qui transite ici n'est nominatif, mais la discipline du sous-système est de
    // ne rien écrire.
    courant.echec = true
  })

  memoire.memo = courant
  return courant.promesse
}
