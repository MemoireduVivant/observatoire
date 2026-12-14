// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lectures partagées par les paires. Elles vivent HORS de `paires/`, qui est le registre.
 *
 * ⛔ Chaque lecture passe par le code LIVRÉ : la route HTTP du serveur visé, et, pour le
 * catalogue, son décodeur unique `decoderCatalogue`. Aucune requête n'est recopiée ici.
 */
import { decoderCatalogue } from '@/lib/especes/catalogueCompact'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { absente, Indetermine, valeur, type Contexte, type Valeur } from './types'

/**
 * Le feed de `/especes`, décodé comme le navigateur le décode. Lu UNE fois par run et partagé
 * (P1 et P3), mais imputé au budget de CHAQUE paire qui le lit.
 */
export async function lireCatalogue(ctx: Contexte): Promise<EspeceCatalogue[]> {
  const lignes = await ctx.memo('catalogue', async () => {
    // catalogue-forme-exempt: la sonde lit la forme compacte et la décode par decoderCatalogue,
    // exactement comme `loadCatalogueEspeces` ; elle ne réinterprète aucun champ.
    const r = await ctx.get('/api/especes/catalogue/')
    if (r.statut !== 200) throw new Indetermine(`/api/especes/catalogue/ a répondu ${r.statut}`)
    return decoderCatalogue(r.corps)
  })
  ctx.compter(lignes.length)
  return lignes
}

/** Lit un tableau JSON servi par une route ; tout autre statut que 200 est INDÉTERMINÉ. */
export async function lireTableau(ctx: Contexte, chemin: string): Promise<Record<string, unknown>[]> {
  const r = await ctx.get(chemin)
  if (r.statut !== 200) throw new Indetermine(`${chemin} a répondu ${r.statut}`)
  if (!Array.isArray(r.corps)) throw new Indetermine(`${chemin} n’a pas servi un tableau`)
  ctx.compter(r.corps.length)
  return r.corps as Record<string, unknown>[]
}

/**
 * Une valeur telle que le visiteur la lit. Un `bigint` PostgreSQL arrive en chaîne dans le
 * JSON : « 12 » et 12 affichent la même chose, ils concordent. `null` et `undefined` sont des
 * ABSENCES, jamais des zéros (D-C0-1).
 */
export function lireNombre(x: unknown, quoi: string): Valeur {
  if (typeof x === 'number') return Number.isFinite(x) ? valeur(x) : absente(`${quoi} non fini`)
  if (typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x.trim())) return valeur(Number(x))
  if (x === null) return absente(`${quoi} vaut null`)
  if (x === undefined) return absente(`${quoi} absent de la réponse`)
  return absente(`${quoi} illisible (${typeof x})`)
}

/** Accès défensif à un champ d'objet JSON. */
export function champ(o: unknown, ...chemin: string[]): unknown {
  let cur: unknown = o
  for (const k of chemin) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[k]
  }
  return cur
}

/** Tri stable « le plus observé d'abord », départagé par `cd_ref` : l'échantillon est déterministe. */
export function parVolume(a: EspeceCatalogue, b: EspeceCatalogue): number {
  return (b.nb_obs ?? 0) - (a.nb_obs ?? 0) || a.cd_ref - b.cd_ref
}
