// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sites partenaires autorisés à afficher les graphiques de l'instance dans leurs pages.
 * Story `backlog-embed-sites-autorises`. NOYAU **PUR** (aucun `pool`) : consommé par le
 * schéma d'écriture, par l'écran admin (Client Component), par le lecteur serveur
 * (`embedConfig.ts`) et par le middleware. Même partition que `perimetreRegnesCore.ts` /
 * `perimetreRegnes.ts`.
 *
 * ⚠️ **Une seule forme acceptée : l'origine `https://` stricte.** Pas de joker (D3) : une
 * ligne = un site que le gestionnaire connaît. Pas de `'self'` stocké (D4) : la
 * sérialisation l'ajoute d'office.
 *
 * ⚠️ **Normaliser à la lecture, jamais réparer à l'écriture (AC3).** Le schéma Zod refuse
 * en 422 et stocke tel quel ; la lecture met en forme et écarte en silence ce qui ne passe
 * pas. La sérialisation REVALIDE chaque entrée : une ligne écrite en SQL à la main ne peut
 * jamais injecter une directive ni un saut de ligne dans l'en-tête.
 *
 * ⚠️ **Repli fermé partout (D6).** Une valeur illisible donne la liste vide, donc
 * `frame-ancestors 'self'` : le statu quo de la story 19-0, le seul repli sûr.
 */

/** Forme stockée sous `admin_config['embed_config']`. */
export interface EmbedConfig {
  /** Origines `https://` autorisées à encadrer `/embed/*`. VIDE = ce site seul. */
  frame_ancestors: readonly string[]
}

/** Défaut sans ligne en base : aucun site tiers. */
export const EMBED_CONFIG_DEFAUT: EmbedConfig = { frame_ancestors: [] }

/** Plafond d'entrées : refus à l'écriture, coupe à la lecture. */
export const EMBED_MAX_ENTREES = 20

/** Longueur maximale d'une entrée (celle d'un nom d'hôte DNS). */
export const EMBED_MAX_LONGUEUR = 253

/**
 * La SEULE règle de forme d'une origine autorisée (AC2) : `https://`, hôte ASCII à labels
 * `[a-z0-9-]` séparés par des points (au moins un point), port optionnel 1-65535, slash
 * final toléré. Insensible à la casse, sans drapeau `g` (aucun état entre deux appels).
 * Le schéma Zod l'importe ; l'écran aussi, par `simplifierSaisieOrigine`.
 */
export const ORIGINE_AUTORISEE =
  /^https:\/\/(?:[a-z0-9-]+\.)+[a-z0-9-]+(?::(?:6553[0-5]|655[0-2]\d|65[0-4]\d{2}|6[0-4]\d{3}|[1-5]\d{4}|[1-9]\d{0,3}))?\/?$/i

/** Vrai si `v` est une origine autorisée, longueur comprise. */
export function estOrigineAutorisee(v: unknown): v is string {
  return typeof v === 'string' && v.length <= EMBED_MAX_LONGUEUR && ORIGINE_AUTORISEE.test(v)
}

/** Mise en forme d'une origine DÉJÀ valide : minuscules, sans slash final. */
export function normaliserOrigine(v: string): string {
  return v.toLowerCase().replace(/\/$/, '')
}

/** Filtre, normalise, dédoublonne et coupe une liste brute. Ne lève jamais. */
function originesValides(brut: readonly unknown[]): string[] {
  const vues = new Set<string>()
  for (const v of brut) {
    if (!estOrigineAutorisee(v)) continue
    vues.add(normaliserOrigine(v))
    if (vues.size >= EMBED_MAX_ENTREES) break
  }
  return [...vues]
}

/**
 * Normalise une valeur brute de `admin_config` (AC3). Toute forme inattendue (`null`,
 * chaîne, tableau nu, objet sans `frame_ancestors`) donne le défaut fermé.
 */
export function resolveEmbedConfig(raw: unknown): EmbedConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMBED_CONFIG_DEFAUT
  const brut = (raw as { frame_ancestors?: unknown }).frame_ancestors
  if (!Array.isArray(brut)) return EMBED_CONFIG_DEFAUT
  return { frame_ancestors: originesValides(brut) }
}

/**
 * Valeur de l'en-tête `Content-Security-Policy` des pages `/embed/*` (AC4) :
 * `frame-ancestors 'self'` toujours (D4), suivi des origines valides. Chaque entrée est
 * revalidée ici, même si elle sort de `resolveEmbedConfig` : la forme de la sortie ne
 * dépend d'aucun appelant.
 */
export function serialiserFrameAncestors(liste: readonly unknown[]): string {
  const origines = originesValides(Array.isArray(liste) ? liste : [])
  return ["frame-ancestors 'self'", ...origines].join(' ')
}

/** Verdict de l'aide à la saisie de l'écran admin (AC14). */
export type SaisieOrigine =
  | { ok: true; origine: string; simplifiee: boolean }
  | { ok: false; raison: 'http' | 'joker' | 'invalide' }

/**
 * Aide à la saisie, côté écran seulement (AC14) : réduit une URL à son origine et complète
 * un hôte nu en `https://`. Le serveur, lui, reste strict. Le verdict final passe TOUJOURS
 * par `estOrigineAutorisee` : aucune seconde règle de forme.
 */
export function simplifierSaisieOrigine(saisie: string): SaisieOrigine {
  const brut = saisie.trim()
  if (!brut) return { ok: false, raison: 'invalide' }
  if (brut.includes('*')) return { ok: false, raison: 'joker' }
  if (/^http:\/\//i.test(brut)) return { ok: false, raison: 'http' }
  // IDN : le punycode se saisit à la main (AC2), aucune conversion silencieuse.
  if (/[^\x00-\x7f]/.test(brut) || /\s/.test(hoteDe(brut))) return { ok: false, raison: 'invalide' }

  let candidat = brut
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(brut)) {
    // Un schéma sans `//` (`data:`, `javascript:`, `mailto:`) n'est pas un hôte nu.
    // `gon.fr:8443` en est un : le `:` y est suivi d'un chiffre.
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(brut)) return { ok: false, raison: 'invalide' }
    candidat = `https://${brut}`
  }

  let url: URL
  try {
    url = new URL(candidat)
  } catch {
    return { ok: false, raison: 'invalide' }
  }
  if (url.protocol !== 'https:') return { ok: false, raison: 'invalide' }
  const origine = url.origin
  if (!estOrigineAutorisee(origine)) return { ok: false, raison: 'invalide' }
  return { ok: true, origine, simplifiee: origine !== normaliserOrigine(brut) }
}

/** Partie hôte d'une saisie, schéma et chemin retirés (pour repérer un espace dans l'hôte). */
function hoteDe(s: string): string {
  return s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/[/?#].*$/, '')
}
