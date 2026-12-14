// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur de la clé `admin_config['seuil_emprise']` (story `backlog-territoires-6`) : quelles
 * zones l'accueil Territoire montre autour du territoire de l'instance. Sans `pool` ni import
 * serveur : l'écran admin calcule son aperçu avec les mêmes fonctions que les routes.
 *
 * Règle de lecture (D6-2), dans cet ordre : zone dans `jamais` ⇒ cachée ; dans `toujours` ⇒
 * montrée ; part inconnue ⇒ montrée ; sinon montrée si `part > 0` et `part × 100 ≥ seuil_pct`. La
 * part est celle que la fabrication publie dans `diffusion.zonage_zone.part_emprise` (surface de la
 * zone dans l'emprise, de 0 à 1 ; un contact par une arête vaut 0).
 *
 * Repli (D6-3) : une valeur illisible rend le défaut de la clé, « dès qu'elle déborde », sans
 * exception. Ce défaut ne rompt le statu quo qu'une fois une emprise publiée : sans emprise, les
 * routes n'appliquent aucun filtre (`lireEtatEmprise`, `src/lib/seuilEmprise.ts`).
 *
 * Le réglage choisit les zones affichées, jamais un chiffre (D6-4).
 */

/** Une zone nommée par l'admin : `type` est l'`id_type` (la clé d'un type servi), `code` le code du contrat. */
export interface ZoneNommee {
  type: string
  code: string
}

/** Forme stockée sous `admin_config['seuil_emprise']` (D6-1). */
export interface SeuilEmprise {
  /** Part minimale de la surface d'une zone dans l'emprise, en %, entier de 0 à 100. 0 : dès qu'elle déborde. */
  seuil_pct: number
  toujours: readonly ZoneNommee[]
  jamais: readonly ZoneNommee[]
}

/** Défaut : « dès qu'elle déborde », sans exception. Aucune ligne DB requise. */
export const SEUIL_EMPRISE_DEFAUT: SeuilEmprise = { seuil_pct: 0, toujours: [], jamais: [] }

/** Borne de chaque liste d'exceptions, à l'écriture comme à la lecture. */
export const SEUIL_EMPRISE_MAX_EXCEPTIONS = 500

/** Forme d'un `id_type` (celle de `resolveTerritoireConfig`). */
export const FORME_TYPE_ZONE = /^[a-z][a-z0-9_]{0,31}$/

/** Le type de l'emprise (famille `instance`) n'est jamais une zone affichée, donc jamais une exception. */
const TYPE_EMPRISE_ID = 'emprise'

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** `seuil_pct` lisible : entier de 0 à 100. */
export function estSeuilLisible(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100
}

/** Une entrée d'exception lisible, normalisée (code rogné), ou `null`. */
function zoneNommee(v: unknown): ZoneNommee | null {
  if (!estObjet(v)) return null
  const { type, code } = v
  if (typeof type !== 'string' || !FORME_TYPE_ZONE.test(type) || type === TYPE_EMPRISE_ID) return null
  if (typeof code !== 'string') return null
  const c = code.trim()
  return c ? { type, code: c } : null
}

const cle = (z: ZoneNommee) => `${z.type}:${z.code}`

/** Liste d'exceptions lisible : entrées illisibles écartées, doublons retirés, bornée. */
function listeExceptions(v: unknown): ZoneNommee[] {
  if (!Array.isArray(v)) return []
  const vues = new Map<string, ZoneNommee>()
  for (const brut of v) {
    const z = zoneNommee(brut)
    if (z && !vues.has(cle(z))) vues.set(cle(z), z)
    if (vues.size >= SEUIL_EMPRISE_MAX_EXCEPTIONS) break
  }
  return [...vues.values()]
}

/**
 * Le réglage effectif depuis la valeur brute de la base. `seuil_pct` illisible ⇒ défaut de la clé
 * entière (D6-3 : on ne garde pas des exceptions d'une valeur qu'on ne sait pas lire). Un membre
 * inconnu (un futur seuil par famille) est ignoré.
 */
export function resolveSeuilEmprise(raw: unknown): SeuilEmprise {
  if (!estObjet(raw)) return SEUIL_EMPRISE_DEFAUT
  const seuil = raw.seuil_pct === undefined ? 0 : raw.seuil_pct
  if (!estSeuilLisible(seuil)) return SEUIL_EMPRISE_DEFAUT
  return { seuil_pct: seuil, toujours: listeExceptions(raw.toujours), jamais: listeExceptions(raw.jamais) }
}

/** La zone est-elle montrée par l'accueil ? (D6-2) */
export function zoneAffichee(
  zone: { part: number | null | undefined; type: string; code: string },
  r: SeuilEmprise,
): boolean {
  const k = `${zone.type}:${zone.code}`
  if (r.jamais.some((z) => cle(z) === k)) return false
  if (r.toujours.some((z) => cle(z) === k)) return true
  const part = zone.part
  if (part === null || part === undefined || !Number.isFinite(part)) return true
  return part > 0 && part * 100 >= r.seuil_pct
}

/** Les codes d'exception d'un type, triés : ce que la route passe en paramètres positionnels. */
export function exceptionsDuType(r: SeuilEmprise, type: string): { toujours: string[]; jamais: string[] } {
  const codes = (l: readonly ZoneNommee[]) => l.filter((z) => z.type === type).map((z) => z.code).sort()
  return { toujours: codes(r.toujours), jamais: codes(r.jamais) }
}

/** Les zones posées dans les deux listes (`type:code`), refusées à l'écriture (422). */
export function exceptionsEnConflit(raw: unknown): string[] {
  if (!estObjet(raw)) return []
  const jamais = new Set(listeExceptions(raw.jamais).map(cle))
  return listeExceptions(raw.toujours).map(cle).filter((k) => jamais.has(k)).sort()
}

/** FNV-1a 32 bits : pur, sans `crypto`, importable côté client. */
function fnv1a(texte: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

/**
 * Empreinte courte du réglage effectif, portée dans l'URL des loaders de l'accueil (`?se=`) pour
 * que deux réglages ne partagent jamais une entrée de cache (D6-7). Égale pour deux réglages
 * équivalents : exceptions triées. La route ne s'y fie jamais pour filtrer, elle relit le réglage.
 */
export function empreinteSeuilEmprise(r: SeuilEmprise): string {
  const liste = (l: readonly ZoneNommee[]) => l.map(cle).sort().join('|')
  const canon = `${r.seuil_pct}#${liste(r.toujours)}#${liste(r.jamais)}`
  return `${r.seuil_pct.toString(36)}${fnv1a(canon).toString(36)}`
}

/**
 * Ce que l'écran admin re-poste (méta-patron 6) : préserve l'absence de chaque champ, écarte ce que
 * le schéma d'écriture refuserait. Jamais la sortie du résolveur, qui figerait le défaut.
 */
export function sanitizeStoredSeuilEmprise(stored: unknown): Partial<SeuilEmprise> {
  if (!estObjet(stored)) return {}
  const propre: { seuil_pct?: number; toujours?: ZoneNommee[]; jamais?: ZoneNommee[] } = {}
  if (estSeuilLisible(stored.seuil_pct)) propre.seuil_pct = stored.seuil_pct
  if (Array.isArray(stored.toujours)) propre.toujours = listeExceptions(stored.toujours)
  if (Array.isArray(stored.jamais)) propre.jamais = listeExceptions(stored.jamais)
  return propre
}

/**
 * Les paramètres que les loaders de l'accueil ajoutent à leur URL (D6-4, D6-7) : `&accueil=1&se=…`
 * quand la page leur passe une empreinte, rien sinon (aucune emprise publiée : URLs et entrées de
 * cache d'avant la story).
 *
 * `avecVides` (story `backlog-zones-vides-2-communes`) : l'accueil montre aussi les zones sans
 * observation de ce type, `&zv=1`. Comme `se`, il sépare les entrées de cache des deux modes ; la
 * route ne s'y fie jamais, elle relit le réglage. Faux : URL identique à avant la story.
 */
export function paramsZonesAccueil(empreinte: string | null | undefined, avecVides = false): string {
  const se = empreinte ? `&se=${encodeURIComponent(empreinte)}` : ''
  const zv = avecVides ? '&zv=1' : ''
  return se || zv ? `&accueil=1${se}${zv}` : ''
}
