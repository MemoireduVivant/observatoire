// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Barrière d'accès : lecture de l'état `site_access` en base, côté Node
 * (story backlog-acces-instance-privee-1, D4 et AC3).
 *
 * Une lecture au plus par TTL et par processus, quel que soit le nombre de requêtes : la
 * barrière se pose devant TOUTES les routes de données, et le pool n'a que 5 connexions.
 * L'écriture admin (`saveSiteAccess`) appelle `invalidateSiteAccessCache()`.
 *
 * ⛔ Pas d'`unstable_cache` ici : il conserverait indéfiniment un repli pris pendant une coupure
 * de base, c'est-à-dire une barrière ouverte jusqu'à la prochaine sauvegarde admin.
 *
 * ⚠️ Portée process-local : sur un déploiement à plusieurs conteneurs, un changement de mot de
 * passe met au plus `SITE_ACCESS_TTL_MS` à atteindre les autres.
 */
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { vm } from '@/lib/dbSchema'
import type { EtatBarriere } from '@/lib/siteAccessCore'

export const SITE_ACCESS_TTL_MS = 30_000
/** Après un échec de lecture : on retente vite, en servant le dernier état connu entre-temps. */
export const SITE_ACCESS_TTL_ECHEC_MS = 5_000

/** `undefined_table` seul : une colonne absente sur `admin_config` n'est pas « aucune barrière ». */
const PG_UNDEFINED_TABLE = '42P01'

const memoire = etatProcessus('siteAccessEtat', () => ({
  cache: null as { etat: EtatBarriere; expiry: number } | null,
  dernierConnu: null as EtatBarriere | null,
  enVol: null as Promise<EtatBarriere> | null,
  generation: 0,
}))

/** Interprète la valeur JSONB de la ligne `site_access`. Pur, exporté pour les tests. */
export function interpreterSiteAccess(valeur: unknown): EtatBarriere {
  if (valeur === null || typeof valeur !== 'object' || Array.isArray(valeur)) return { kind: 'illisible' }
  const v = valeur as { enabled?: unknown; version?: unknown }
  if (v.enabled === undefined || v.enabled === false) return { kind: 'desactivee' }
  if (v.enabled !== true) return { kind: 'illisible' }
  const version = v.version === undefined ? 0 : v.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) return { kind: 'illisible' }
  return { kind: 'activee', version }
}

async function lireDepuisBase(): Promise<{ etat: EtatBarriere; echec: boolean }> {
  try {
    const r = await pool.query(`SELECT value FROM ${vm('admin_config')} WHERE key = $1`, ['site_access'])
    if (r.rows.length === 0) return { etat: { kind: 'desactivee' }, echec: false }
    return { etat: interpreterSiteAccess(r.rows[0].value), echec: false }
  } catch (err) {
    // Table admin absente : instance non bootstrappée, aucune barrière n'a jamais été posée.
    if ((err as { code?: string } | null)?.code === PG_UNDEFINED_TABLE) {
      return { etat: { kind: 'desactivee' }, echec: false }
    }
    console.error('[site_access] lecture impossible :', (err as Error)?.message ?? err)
    // D4 : le dernier état connu absorbe une micro-coupure ; jamais lu ⇒ `inconnu`.
    return { etat: memoire.dernierConnu ?? { kind: 'inconnu' }, echec: true }
  }
}

/** État courant de la barrière. Ne rejette jamais. */
export async function lireEtatSiteAccess(): Promise<EtatBarriere> {
  const now = Date.now()
  if (memoire.cache && memoire.cache.expiry > now) return memoire.cache.etat
  if (memoire.enVol) return memoire.enVol
  const gen = memoire.generation
  const p = (async () => {
    const { etat, echec } = await lireDepuisBase()
    if (gen === memoire.generation) {
      if (!echec) memoire.dernierConnu = etat
      memoire.cache = { etat, expiry: Date.now() + (echec ? SITE_ACCESS_TTL_ECHEC_MS : SITE_ACCESS_TTL_MS) }
    }
    return etat
  })()
  memoire.enVol = p
  void p.finally(() => {
    if (memoire.enVol === p) memoire.enVol = null
  })
  return p
}

/**
 * Appelé quand l'état vient de changer (écriture admin de `site_access`, retard constaté par
 * `/acces`) : la lecture suivante va en base. `etatConnu` : l'état que l'appelant vient d'écrire
 * ou de lire, qui devient le dernier état connu.
 * Piège : l'ancien dernier état connu ne survit jamais, il retarderait une révocation pendant une
 * coupure. Sans `etatConnu`, une lecture en échec rend `inconnu`, qui ouvre les pages.
 */
export function invalidateSiteAccessCache(etatConnu: EtatBarriere | null = null): void {
  memoire.cache = null
  memoire.enVol = null
  memoire.dernierConnu = etatConnu
  memoire.generation += 1
}

/** Remise à zéro complète. Tests uniquement. */
export function _reinitialiserSiteAccessEtat(): void {
  invalidateSiteAccessCache()
}
