// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Une mesure qui échoue ne crie pas : elle rend INDÉTERMINÉ, avec une raison lisible (D-C0-2,
 * D-C0-3). Ce module traduit l'erreur en raison, rien de plus.
 *
 * Les codes PostgreSQL sont ceux que `src/lib/db.ts` nomme déjà (`PG_STATEMENT_TIMEOUT`, motifs
 * de coupure). ⛔ Ils sont recopiés ICI plutôt qu'importés : importer `db.ts` CRÉE le pool
 * applicatif (`max: 5`), et la sonde ne doit jamais y toucher (D-C0-6, AC8).
 */
import { Indetermine } from './types'

/** Codes PostgreSQL d'une mesure qui n'a pas pu conclure. */
const CODES_PG: Readonly<Record<string, string>> = {
  '57014': 'statement_timeout de 30 s atteint : la sonde conclut ou se tait',
  '55P03': 'verrou de relation non obtenu',
  '40P01': 'interblocage détecté par PostgreSQL',
  '40001': 'conflit de sérialisation',
  '55000': 'vue matérialisée non peuplée au moment de la lecture',
  '42P01': 'relation disparue pendant la mesure (course de DDL ?)',
  '42703': 'colonne absente pendant la mesure (course de DDL ?)',
  '57P01': 'connexion coupée par le serveur (arrêt administrateur)',
  '53300': 'plus de connexion disponible sur la base (too many clients)',
}

const CODES_RESEAU = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EHOSTUNREACH', 'ENOTFOUND'])

export function raisonIndetermine(err: unknown): string {
  if (err instanceof Indetermine) return err.message
  const e = (err ?? {}) as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown }
  const code = typeof e.code === 'string' ? e.code : undefined
  if (code && CODES_PG[code]) return `${CODES_PG[code]} (${code})`
  if (code && CODES_RESEAU.has(code)) return `connexion impossible ou perdue (${code})`
  if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'délai HTTP dépassé : la route n’a pas répondu à temps'
  const message = typeof e.message === 'string' ? e.message : String(err)
  if (/Connection terminated|connection timeout|timeout exceeded when trying to connect/i.test(message)) {
    return `connexion à la base perdue ou impossible (${message})`
  }
  if (e.cause) {
    const cause = e.cause as { code?: unknown }
    if (typeof cause.code === 'string' && CODES_RESEAU.has(cause.code)) {
      return `serveur injoignable (${cause.code}) : le serveur visé tourne-t-il ?`
    }
  }
  // D-C0-3 : une erreur que l'on ne sait pas classer n'est pas une preuve de divergence.
  return `erreur inattendue pendant la mesure : ${message}`
}
