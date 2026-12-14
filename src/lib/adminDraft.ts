// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Le brouillon d'une page de l'admin** : noyau pur (story backlog-admin-10, AC1, AC2, AC4).
 *
 * Par clé de configuration : la `reference` (ce que la base porte, telle que l'écran l'a lue), le
 * `brouillon` (ce que l'admin a réglé depuis) et la `version` (le jeton servi par
 * `GET /api/admin/config`, renvoyé au lot pour le contrôle 409 de la story 06). L'écran affiche le
 * brouillon ; la barre d'enregistrement compte ce qui le sépare de la référence.
 *
 * Aucune dépendance React ni réseau : le hook `useAdminDraft` et le provider `AdminDraftProvider`
 * portent l'état, ce module ne fait que le calculer. Toutes les fonctions rendent un état NEUF et
 * ne mutent jamais celui qu'elles reçoivent.
 */

export interface EntreeBrouillon {
  reference: unknown
  brouillon: unknown
  /**
   * Le jeton de version lu avec la référence. `null` affirme que la ligne n'existait pas ;
   * `undefined` signifie « inconnu » et ne contrôle rien au lot.
   */
  version: string | null | undefined
}

/** Le brouillon d'une page : une entrée par clé chargée. */
export type EtatBrouillon = Readonly<Record<string, EntreeBrouillon>>

type Objet = Record<string, unknown>

const estObjet = (v: unknown): v is Objet => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Les clés d'un objet dont la valeur n'est pas `undefined` (une clé à `undefined` vaut une clé absente). */
const clesDefinies = (o: Objet): string[] => Object.keys(o).filter((k) => o[k] !== undefined)

/**
 * Comparaison profonde : l'ordre des clés d'objet est indifférent, l'ordre des tableaux est
 * significatif (un ordre de filtres ou d'onglets est un réglage).
 */
export function egalProfond(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => egalProfond(x, b[i]))
  }
  if (!estObjet(a) || !estObjet(b)) return false
  const ka = clesDefinies(a)
  const kb = clesDefinies(b)
  if (ka.length !== kb.length) return false
  return ka.every((k) => Object.hasOwn(b, k) && egalProfond(a[k], b[k]))
}

/** Les feuilles d'une valeur : une primitive en est une, un objet ou un tableau vide aussi. */
function feuilles(v: unknown): number {
  if (Array.isArray(v)) return v.length === 0 ? 1 : v.reduce<number>((n, x) => n + feuilles(x), 0)
  if (estObjet(v)) {
    const ks = clesDefinies(v)
    return ks.length === 0 ? 1 : ks.reduce((n, k) => n + feuilles(v[k]), 0)
  }
  return 1
}

const estPrimitive = (v: unknown): boolean => v === null || typeof v !== 'object'

/**
 * L'identifiant d'un élément de liste (`key`, puis `id`, puis `cle`), s'il en porte un.
 *
 * `cle` : un bloc de `layout_config` (`{ type: 'stat', cle }`, story `backlog-sommaire-14a`). Sans
 * lui, une liste de blocs se comparait index par index, et déplacer un graphique d'une position en
 * comptait deux.
 */
function identifiant(v: unknown): string | null {
  if (!estObjet(v)) return null
  if (typeof v.key === 'string') return v.key
  if (typeof v.id === 'string') return v.id
  if (typeof v.cle === 'string') return v.cle
  return null
}

/** Des identifiants présents sur chaque élément et deux à deux distincts. */
function identifiants(l: unknown[]): string[] | null {
  const ids = l.map(identifiant)
  if (ids.some((x) => x === null)) return null
  return new Set(ids).size === ids.length ? (ids as string[]) : null
}

/**
 * Les tableaux se comptent comme l'admin les manipule, pas index par index.
 *
 * - **Une liste de primitives est une composition** (`share_config.*.tabs`, des identifiants
 *   présents ou absents) : un identifiant ajouté ou retiré compte pour un. Comparés index par
 *   index, retirer le premier onglet de deux en compterait deux, pour un seul interrupteur.
 * - **Une liste d'objets identifiés** (`filters_config`, par `key`) se compare élément par élément :
 *   désactiver un filtre compte pour une feuille, en ajouter un compte ses feuilles.
 * - Un ordre changé sans rien d'autre compte pour un : l'ordre est un réglage.
 * - Le reste (objets sans identifiant) se compare index par index.
 */
function compterTableaux(a: unknown[], b: unknown[]): number {
  if (egalProfond(a, b)) return 0
  if (a.every(estPrimitive) && b.every(estPrimitive)) {
    const reste = [...b]
    let retires = 0
    for (const x of a) {
      const i = reste.findIndex((y) => Object.is(x, y))
      if (i === -1) retires += 1
      else reste.splice(i, 1)
    }
    const n = retires + reste.length
    return n === 0 ? 1 : n
  }
  const ida = identifiants(a)
  const idb = identifiants(b)
  if (ida && idb) {
    const parId = new Map(b.map((x, i) => [idb[i], x]))
    let n = 0
    a.forEach((x, i) => {
      n += parId.has(ida[i]) ? compterFeuillesDifferentes(x, parId.get(ida[i])) : feuilles(x)
    })
    const connus = new Set(ida)
    b.forEach((x, i) => {
      if (!connus.has(idb[i])) n += feuilles(x)
    })
    return n === 0 ? 1 : n
  }
  let n = 0
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (i >= a.length) n += feuilles(b[i])
    else if (i >= b.length) n += feuilles(a[i])
    else n += compterFeuillesDifferentes(a[i], b[i])
  }
  return n
}

/**
 * Le nombre de **feuilles** qui diffèrent entre deux valeurs (AC2) : trois interrupteurs
 * basculés dans `features` font 3.
 */
export function compterFeuillesDifferentes(a: unknown, b: unknown): number {
  if (egalProfond(a, b)) return 0
  if (Array.isArray(a) && Array.isArray(b)) return compterTableaux(a, b)
  if (estObjet(a) && estObjet(b)) {
    let n = 0
    for (const k of new Set([...clesDefinies(a), ...clesDefinies(b)])) {
      const dansA = a[k] !== undefined
      const dansB = b[k] !== undefined
      if (dansA && dansB) n += compterFeuillesDifferentes(a[k], b[k])
      else n += feuilles(dansA ? a[k] : b[k])
    }
    return n
  }
  // Une primitive devenue objet (ou l'inverse) : les feuilles du côté le plus fourni.
  return Math.max(feuilles(a), feuilles(b))
}

/**
 * Charge une clé lue en base. ⛔ **Si la clé porte déjà des modifications, le brouillon et sa
 * version sont gardés** : c'est ce qui fait survivre un réglage au changement d'onglet (AC5),
 * quand l'écran remonte et relit la configuration. Une clé sans modification prend la valeur et
 * la version fraîches.
 */
export function charger(etat: EtatBrouillon, cle: string, valeur: unknown, version: string | null | undefined): EtatBrouillon {
  const actuelle = etat[cle]
  if (actuelle && !egalProfond(actuelle.reference, actuelle.brouillon)) return etat
  return { ...etat, [cle]: { reference: valeur, brouillon: valeur, version } }
}

/** Applique `f` au brouillon d'une clé. Une clé jamais chargée est ignorée. */
export function modifier(etat: EtatBrouillon, cle: string, f: (brouillon: unknown) => unknown): EtatBrouillon {
  const actuelle = etat[cle]
  if (!actuelle) return etat
  return { ...etat, [cle]: { ...actuelle, brouillon: f(actuelle.brouillon) } }
}

/** Les clés dont le brouillon s'écarte de la référence, dans l'ordre de chargement. */
export function clesModifiees(etat: EtatBrouillon): string[] {
  return Object.keys(etat).filter((k) => !egalProfond(etat[k].reference, etat[k].brouillon))
}

/**
 * Le nombre de modifications en cours : la somme des feuilles différentes de chaque clé.
 *
 * `projeter` (story `backlog-sommaire-14a`) : la vue d'une valeur que la barre compte, pour une clé
 * dont la valeur brute compterait mal (le monde stocké de `layout_config`, compté sur ses blocs
 * affichés). Seules les clés MODIFIÉES sont projetées : une clé égale à sa référence ne compte rien.
 */
export function nbModifications(etat: EtatBrouillon, projeter?: (cle: string, valeur: unknown) => unknown): number {
  return Object.entries(etat).reduce((n, [cle, e]) => {
    if (egalProfond(e.reference, e.brouillon)) return n
    if (!projeter) return n + compterFeuillesDifferentes(e.reference, e.brouillon)
    // Une clé modifiée compte au moins un, même si sa vue projetée ne bouge pas.
    return n + Math.max(1, compterFeuillesDifferentes(projeter(cle, e.reference), projeter(cle, e.brouillon)))
  }, 0)
}

/** « Annuler » : chaque brouillon revient à sa référence. */
export function annuler(etat: EtatBrouillon): EtatBrouillon {
  return Object.fromEntries(Object.entries(etat).map(([k, e]) => [k, { ...e, brouillon: e.reference }]))
}

/**
 * Après un enregistrement passé (AC4) : la référence prend la valeur **envoyée** et la version
 * celle que le serveur rend. Une capture du bac à sable passe ici aussi, sans versions : rien n'a
 * été écrit, mais la référence avance (précédent `FonctionnalitesPanel`), sinon la barre resterait
 * affichée sur un réglage que la bannière annonce déjà emporté.
 *
 * `envoyes` (par clé, la valeur postée) : sans lui, le brouillon courant. ⚠️ Avec lui, une
 * modification faite PENDANT l'écriture reste comptée : la référence ne prend que ce qui est parti.
 */
export function appliquerSucces(
  etat: EtatBrouillon,
  versions: Readonly<Record<string, string | null | undefined>>,
  envoyes?: Readonly<Record<string, unknown>>
): EtatBrouillon {
  const cles = envoyes ? Object.keys(envoyes) : Object.keys(etat)
  const suivant: Record<string, EntreeBrouillon> = { ...etat }
  for (const k of cles) {
    const e = etat[k]
    if (!e) continue
    suivant[k] = {
      ...e,
      reference: envoyes ? envoyes[k] : e.brouillon,
      version: Object.hasOwn(versions, k) ? versions[k] : e.version,
    }
  }
  return suivant
}

/**
 * **Avance la référence et la version d'une clé, modifiée ou non** (story `backlog-sommaire-14a`).
 *
 * Pour une écriture que l'écran fait au nom d'une clé SANS qu'elle soit au lot : le transfert de
 * l'ordre part avec la clé d'attributs, et la clé du layout n'est pas dans `envoyes`. ⚠️ `charger`
 * n'y suffit pas : un geste fait PENDANT l'écriture modifie la clé, `charger` la garde telle quelle,
 * et le lot suivant reposte l'ancien jeton sur un monde que la base porte désormais (409).
 * Une clé non modifiée prend la valeur, comme `charger` ; une clé modifiée garde son brouillon.
 */
export function rebaser(etat: EtatBrouillon, cle: string, reference: unknown, version: string | null | undefined): EtatBrouillon {
  const actuelle = etat[cle]
  if (!actuelle || egalProfond(actuelle.reference, actuelle.brouillon)) {
    return { ...etat, [cle]: { reference, brouillon: reference, version } }
  }
  return { ...etat, [cle]: { ...actuelle, reference, version } }
}

/**
 * La version d'une clé de table dans une charge `GET /api/admin/config` : `null` quand la charge
 * porte des versions mais pas celle-ci (la ligne n'existe pas encore, le lot l'affirmera), et
 * `undefined` quand la charge n'en porte aucune (rien à contrôler).
 */
export function versionLue(
  charge: { versions?: Readonly<Record<string, string | null>> } | null | undefined,
  cle: string
): string | null | undefined {
  if (!charge?.versions) return undefined
  return charge.versions[cle] ?? null
}

/** « Quitter sans enregistrer » : le brouillon de la page est abandonné (AC7). */
export function abandonner(_etat: EtatBrouillon): EtatBrouillon {
  return {}
}

/** Le texte de la barre, accordé (AC2) : « 1 modification non enregistrée », « 3 modifications… ». */
export function libelleModifications(n: number): string {
  return n > 1 ? `${n} modifications non enregistrées` : `${n} modification non enregistrée`
}
