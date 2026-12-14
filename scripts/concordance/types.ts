// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Concordance, lot 0 : LES TYPES PORTENT LES DÉCISIONS.
 * Story `backlog-concordance-0-harnais`, décisions D-C0-1, D-C0-2, D-C0-8.
 *
 * Une paire pose UNE question en français à DEUX surfaces du produit, et compare les deux
 * réponses. Trois décisions de type, chacune imposée par un défaut déjà payé :
 *
 *   1. `null` n'est pas `0` : une `Valeur` est présente (un nombre) OU absente (une raison).
 *      Si la mesure était un `number`, le harnais comparerait 0 à 0 et serait vert sur la
 *      branche exacte où le produit ment (les 4 orphelins à `nom_taxon = ''`, M-b).
 *   2. Une série n'est pas un scalaire : comparaison point par point, et le rapport nomme le
 *      PREMIER point divergent. Une paire sur le total aurait été verte pendant que la pente
 *      passait de +50,2 % à +8,1 %.
 *   3. Au moins un côté traverse le code livré : `Cotes` refuse deux côtés SQL à la
 *      compilation (assertion `_AC5` plus bas) et `validerPaire` au démarrage. Les goldens
 *      comparent du SQL à du SQL, ils prouvent la VM deux fois ; les défauts vivaient ENTRE
 *      le SQL et l'affichage.
 *
 * ⛔ Ce module est PUR : ni base, ni réseau, ni `src/lib/db.ts`. Le lanceur (`run.ts`) fournit
 * le `Contexte` qui porte le pool dédié et le client HTTP.
 */

// ── Valeur : absence ≠ zéro ────────────────────────────────────────────────────────────────

export type Valeur =
  | { readonly presente: true; readonly n: number }
  | { readonly presente: false; readonly pourquoi: string }

/** Une valeur présente. Refuse `NaN` et l'infini : un non-nombre n'est pas une mesure. */
export function valeur(n: number): Valeur {
  if (typeof n !== 'number' || !Number.isFinite(n)) {
    throw new Error(`valeur(): ${String(n)} n'est pas un nombre fini`)
  }
  return { presente: true, n }
}

/** Une absence. Sa raison est obligatoire : une absence muette se lirait comme un zéro. */
export function absente(pourquoi: string): Valeur {
  exigerTexte(pourquoi, 'absente(): la raison d’une absence')
  return { presente: false, pourquoi }
}

export function memeValeur(a: Valeur, b: Valeur): boolean {
  if (a.presente && b.presente) return a.n === b.n
  // Deux absences concordent : aucune des deux surfaces n'affiche de nombre.
  return !a.presente && !b.presente
}

export function formaterValeur(v: Valeur): string {
  return v.presente ? v.n.toLocaleString('fr-FR') : `absente (${v.pourquoi})`
}

// ── Mesure : scalaire ou série ────────────────────────────────────────────────────────────

export interface Point {
  /** Étiquette lisible du point : « Ardea cinerea (2506) », « 80021 », « classe Aves »… */
  readonly cle: string
  readonly v: Valeur
  /**
   * La valeur a été lue à travers un cache serveur (AC19 bis). Une divergence entre un côté
   * caché et un côté direct peut ne mesurer que l'ÂGE du cache : sans fraîcheur attestée, elle
   * ne crie pas (D-C0-3). Deux côtés lus dans le même instantané ne sont pas concernés.
   */
  readonly lectureCachee?: true
}

export type Mesure =
  | { readonly forme: 'scalaire'; readonly v: Valeur }
  | { readonly forme: 'serie'; readonly points: readonly Point[] }

export function scalaire(v: Valeur): Mesure {
  return { forme: 'scalaire', v }
}

/** Une série. Deux points de même clé sont refusés : le second écraserait le premier en silence. */
export function serie(points: readonly Point[]): Mesure {
  const vues = new Set<string>()
  for (const p of points) {
    if (vues.has(p.cle)) throw new Error(`serie(): clé en double « ${p.cle} »`)
    vues.add(p.cle)
  }
  return { forme: 'serie', points }
}

// ── Lecture : directe ou cachée (AC19 bis, case obligatoire du gabarit de sonde) ─────────

export type Lecture =
  | {
      readonly mode: 'directe'
      /** Pourquoi elle est directe : quel cache aurait pu s'interposer, et pourquoi il ne le fait pas. */
      readonly pourquoi: string
    }
  | {
      readonly mode: 'cachee'
      /** Âge maximal d'une réponse servie par le cache. */
      readonly ageMax: string
      /** Comment l'invalider, et où cette invalidation est impossible. */
      readonly invalidation: string
      /**
       * Sur quoi la clé de cache est construite. ⛔ Vérifié, jamais supposé : un cache-buster en
       * query ne contourne rien si la clé est faite des arguments d'`unstable_cache`.
       */
      readonly cle: string
    }

export interface Surface {
  /** Ce que voit le visiteur, et la route qui le sert. */
  readonly nom: string
  readonly lecture: Lecture
}

// ── Côtés : au moins un traverse le code livré ────────────────────────────────────────────

/** Un côté lu par la ROUTE HTTP du serveur : le code livré, celui qui sert le visiteur. */
export interface CoteRoute {
  readonly nature: 'route'
  readonly surfaces: readonly Surface[]
}

/** Un côté lu en SQL direct sur la base. Jamais les deux côtés d'une même paire. */
export interface CoteSql {
  readonly nature: 'sql'
  readonly surfaces: readonly Surface[]
}

export type Cote = CoteRoute | CoteSql

export type Cotes =
  | { readonly A: CoteRoute; readonly B: Cote }
  | { readonly A: Cote; readonly B: CoteRoute }

// AC5, preuve À LA COMPILATION : deux côtés SQL ne forment pas des `Cotes`. Si quelqu'un
// élargit l'union, `npm run typecheck` rougit ici avant qu'une seule paire ne soit écrite.
type _DeuxSqlRefuses = { readonly A: CoteSql; readonly B: CoteSql } extends Cotes ? false : true
export const _AC5: _DeuxSqlRefuses = true

// ── Declaration : un écart connu, assumé, chiffré, et qui EXPIRE (D-C0-8) ─────────────────

/** Date ISO `AAAA-MM-JJ`. */
export type DateIso = `${number}-${number}-${number}`

export interface Declaration {
  /** Clé du point visé (`''` pour une mesure scalaire). */
  readonly cle: string
  /** Écart attendu, `B − A`, EXACT. Il est revérifié à chaque exécution. */
  readonly ecart: number
  /** Pourquoi cet écart est assumé, et où il est consigné. */
  readonly motif: string
  /**
   * ⛔ Obligatoire, non défaultée : sans elle, au bout de deux ans, tout est déclaré.
   * Valable jusqu'à ce jour INCLUS : le lendemain, l'écart redevient ROUGE.
   */
  readonly expireLe: DateIso
}

// ── Verdicts : quatre états, dont deux ne crient pas (D-C0-2) ─────────────────────────────

export type Etat = 'VERT' | 'ROUGE' | 'NON_APPLICABLE' | 'INDETERMINE'

export interface PointDivergent {
  /** Rang du point, à partir de 1, dans l'ordre de la série (A d'abord, puis les clés de B seules). */
  readonly numero: number
  readonly cle: string
  readonly a: Valeur
  readonly b: Valeur
  /** Ce qui fait de ce point une anomalie : un écart, ou une déclaration qui ne tient plus. */
  readonly motif: string
}

export type Verdict =
  | { readonly etat: 'VERT'; readonly points: number; readonly note: string | null }
  | {
      readonly etat: 'ROUGE'
      readonly raison: string
      readonly premier: PointDivergent | null
      readonly divergents: number
      readonly points: number
    }
  | { readonly etat: 'NON_APPLICABLE'; readonly raison: string }
  | { readonly etat: 'INDETERMINE'; readonly raison: string }

/** Précondition absente, propriété STABLE de l'instance (elle n'a pas cette VM, ce type…). */
export function nonApplicable(raison: string): Verdict {
  exigerTexte(raison, 'NON APPLICABLE')
  return { etat: 'NON_APPLICABLE', raison }
}

/** Propriété de l'INSTANT : timeout, refresh en cours, verrou non obtenu. Ne crie pas. */
export function indetermine(raison: string): Verdict {
  exigerTexte(raison, 'INDÉTERMINÉ')
  return { etat: 'INDETERMINE', raison }
}

/** Vérifie qu'un verdict construit à la main porte bien sa raison (AC10). */
export function verifierVerdict(v: Verdict): Verdict {
  if (v.etat === 'NON_APPLICABLE' || v.etat === 'INDETERMINE' || v.etat === 'ROUGE') {
    exigerTexte(v.raison, `verdict ${v.etat}`)
  }
  return v
}

// ── Comparaison ───────────────────────────────────────────────────────────────────────────

export interface OptionsComparaison {
  /**
   * La fraîcheur des lectures cachées est-elle attestée (cache revalidé après le dernier
   * refresh) ? Sans attestation, une divergence entre un côté caché et un côté direct devient
   * INDÉTERMINÉ : elle peut ne mesurer que l'âge du cache (D-C0-3).
   */
  readonly fraicheurAttestee: boolean
}

/**
 * Compare deux mesures. Pure, déterministe, testée sans base.
 *
 * ⚠️ D-C0-3 : le dispositif tolère les faux négatifs et refuse les faux positifs. Dans le
 * doute, INDÉTERMINÉ, jamais ROUGE.
 */
export function comparer(
  a: Mesure,
  b: Mesure,
  declarations: readonly Declaration[],
  aujourdhui: DateIso,
  options: OptionsComparaison = { fraicheurAttestee: true }
): Verdict {
  if (a.forme !== b.forme) {
    return indetermine(`formes incompatibles (A ${a.forme}, B ${b.forme}) : la paire est mal écrite`)
  }
  const pa = versPoints(a)
  const pb = versPoints(b)
  // Une paire qui n'a rien mesuré ne se déclare pas verte : un feed vide, deux listes vides
  // (VM peuplée à zéro ligne) rendraient sinon « 0 point concordant » et le code 0.
  if (pa.length === 0 && pb.length === 0) {
    return indetermine('aucun point mesuré de part et d’autre : rien n’est prouvé (feed ou listes vides ?)')
  }
  const parCleB = new Map(pb.map((p) => [p.cle, p]))
  const parCleA = new Map(pa.map((p) => [p.cle, p]))
  const cles = [...pa.map((p) => p.cle), ...pb.filter((p) => !parCleA.has(p.cle)).map((p) => p.cle)]
  const declParCle = new Map(declarations.map((d) => [d.cle, d]))
  const manquant = (cote: string): Point['v'] => absente(`point absent du côté ${cote}`)

  const anomalies: (PointDivergent & { artefactCache: boolean })[] = []
  let declares = 0
  cles.forEach((cle, i) => {
    const pA = parCleA.get(cle)
    const pB = parCleB.get(cle)
    const va = pA?.v ?? manquant('A')
    const vb = pB?.v ?? manquant('B')
    const artefactCache = (pA?.lectureCachee ?? false) !== (pB?.lectureCachee ?? false)
    const decl = declParCle.get(cle)
    const base = { numero: i + 1, cle, a: va, b: vb, artefactCache }
    if (memeValeur(va, vb)) {
      if (decl) {
        anomalies.push({ ...base, motif: `écart déclaré de ${decl.ecart} qui ne se retrouve pas (${decl.motif})` })
      }
      return
    }
    if (!decl) {
      anomalies.push({ ...base, motif: 'écart' })
      return
    }
    if (decl.expireLe < aujourdhui) {
      // D-C0-8 : l'expiration est un fait de CALENDRIER, pas une valeur lue à travers un cache.
      // Elle crie même sans fraîcheur attestée, sinon le mécanisme d'expiration ne mord jamais.
      anomalies.push({ ...base, artefactCache: false, motif: `déclaration expirée le ${decl.expireLe} (${decl.motif})` })
      return
    }
    if (!va.presente || !vb.presente) {
      anomalies.push({ ...base, motif: 'une absence ne se déclare pas comme un écart chiffré' })
      return
    }
    const mesure = vb.n - va.n
    if (mesure !== decl.ecart) {
      anomalies.push({
        ...base,
        motif: `écart déclaré de ${fmt(decl.ecart)}, mesuré ${fmt(mesure)} (${decl.motif})`,
      })
      return
    }
    declares++
  })

  // Une déclaration dont la clé n'existe d'aucun côté ne se retrouve pas non plus.
  for (const d of declarations) {
    if (!parCleA.has(d.cle) && !parCleB.has(d.cle)) {
      anomalies.push({
        numero: cles.length + 1,
        cle: d.cle,
        a: manquant('A'),
        b: manquant('B'),
        artefactCache: false,
        motif: `écart déclaré de ${d.ecart} sur un point qui n'existe plus (${d.motif})`,
      })
    }
  }

  const retenues = options.fraicheurAttestee ? anomalies : anomalies.filter((x) => !x.artefactCache)
  const ecartees = anomalies.length - retenues.length

  if (retenues.length === 0 && ecartees > 0) {
    const p = anomalies[0]
    return indetermine(
      `${ecartees} divergence(s) entre un côté lu à travers un cache et un côté direct, fraîcheur du ` +
        `cache non attestée : l'écart peut n'être que l'âge du cache. Premier : ${decrire(p)}`
    )
  }
  if (retenues.length === 0) {
    return {
      etat: 'VERT',
      points: cles.length,
      note: declares > 0 ? `${declares} écart(s) déclaré(s), retrouvé(s) à l’identique` : null,
    }
  }
  const premier = retenues[0]
  const premierPropre: PointDivergent = {
    numero: premier.numero,
    cle: premier.cle,
    a: premier.a,
    b: premier.b,
    motif: premier.motif,
  }
  const suffixe = ecartees > 0 ? ` ; +${ecartees} divergence(s) lue(s) à travers un cache non attesté, non comptée(s)` : ''
  return {
    etat: 'ROUGE',
    raison: `${retenues.length} point(s) divergent(s) sur ${cles.length} ; premier : ${decrire(premier)}${suffixe}`,
    premier: premierPropre,
    divergents: retenues.length,
    points: cles.length,
  }
}

function versPoints(m: Mesure): readonly Point[] {
  return m.forme === 'serie' ? m.points : [{ cle: '', v: m.v }]
}

function decrire(p: PointDivergent): string {
  const cle = p.cle === '' ? '' : ` « ${p.cle} »`
  const motif = p.motif === 'écart' ? '' : ` : ${p.motif}`
  return `#${p.numero}${cle} A=${formaterValeur(p.a)}, B=${formaterValeur(p.b)}${motif}`
}

function fmt(n: number): string {
  return n.toLocaleString('fr-FR')
}

// ── Paire ────────────────────────────────────────────────────────────────────────────────

/** Réponse HTTP telle que la voit une paire : le 5xx et le réseau sont déjà traités en INDÉTERMINÉ. */
export interface ReponseHttp {
  readonly statut: number
  readonly corps: unknown
}

/** Ce que le lanceur met à la disposition d'une paire. */
export interface Contexte {
  readonly aujourdhui: DateIso
  /** Schéma applicatif (`DB_SCHEMA`), pour les messages. */
  readonly schema: string
  /** Périmètre de règnes du tenant, résolu comme l'application le résout. */
  readonly perimetre: { readonly regnes: readonly string[] }
  /** GET sur le serveur visé. Un 5xx, un timeout ou une erreur réseau lèvent `Indetermine`. */
  get(chemin: string): Promise<ReponseHttp>
  /** SELECT sur le pool dédié. ⛔ Lecture seule. */
  sql<T extends Record<string, unknown>>(texte: string, params?: readonly unknown[]): Promise<T[]>
  /** Imputer des lignes au budget de la paire. Au-delà, INDÉTERMINÉ. */
  compter(lignes: number): void
  /** Partager une lecture coûteuse entre paires (le feed du catalogue, par exemple). */
  memo<T>(cle: string, f: () => Promise<T>): Promise<T>
}

export interface Prerequis {
  /** Relations du schéma applicatif (VM, tables) sans lesquelles la paire n'a pas de sens. */
  readonly relations: readonly string[]
  /** Types de territoire que la paire interroge, vérifiés par `getTerritoireConfig`. */
  readonly territoires?: readonly string[]
}

export interface MesurePaire {
  readonly A: Mesure
  readonly B: Mesure
}

export interface Rejeu extends MesurePaire {
  /** Le relevé archivé atteste-t-il la fraîcheur de ses lectures cachées ? Et comment. */
  readonly fraicheur: { readonly attestee: boolean; readonly comment: string }
}

export interface Paire {
  /** Identifiant court, repris dans le rapport (`P1`). */
  readonly id: string
  /** LA question, en français, en une phrase. Sans elle, on compare deux implémentations. */
  readonly question: string
  /**
   * D-C0-5 : pourquoi aucune fixture ne prouve cette paire. Critère à citer : la paire dépend
   * d'une propriété de la distribution réelle qu'il faudrait inventer pour la fixturer, et
   * l'inventer est exactement le bug.
   */
  readonly etageCher: string
  /** Lignes lues au plus (HTTP et SQL confondus). Au-delà, INDÉTERMINÉ. */
  readonly budgetLignes: number
  readonly cotes: Cotes
  readonly prerequis: Prerequis
  readonly declarations?: readonly Declaration[]
  mesurer(ctx: Contexte): Promise<MesurePaire>
  /** Rejouer la paire sur un relevé archivé (`baseline-concordance.json`). `null` : rien d'archivé. */
  rejouer?(releve: unknown): Rejeu | null
}

// ── Validation au démarrage ──────────────────────────────────────────────────────────────

/**
 * Refuse, au démarrage, une paire qui ne tient pas le contrat. Doublon runtime des garanties
 * de type : une paire écrite en JS ou forcée par un cast ne passe pas davantage.
 */
export function validerPaire(p: Paire): Paire {
  const ou = `paire ${p?.id ?? '(sans id)'}`
  exigerTexte(p.id, `${ou} : id`)
  exigerTexte(p.question, `${ou} : la question`)
  if (!/\?\s*$/.test(p.question)) {
    throw new Error(`${ou} : la question doit être une phrase en français terminée par « ? » (reçu « ${p.question} »)`)
  }
  exigerTexte(p.etageCher, `${ou} : le critère de l’étage cher (D-C0-5)`)
  if (!Number.isInteger(p.budgetLignes) || p.budgetLignes <= 0) {
    throw new Error(`${ou} : le budget de lignes doit être un entier strictement positif (reçu ${p.budgetLignes})`)
  }
  if (!p.cotes || (p.cotes.A?.nature !== 'route' && p.cotes.B?.nature !== 'route')) {
    throw new Error(
      `${ou} : au moins un côté doit traverser le code livré (D-C0-1). Deux côtés SQL prouvent la VM ` +
        'deux fois, et les défauts vivaient entre le SQL et l’affichage.'
    )
  }
  for (const nom of ['A', 'B'] as const) {
    const cote = p.cotes[nom]
    if (!Array.isArray(cote.surfaces) || cote.surfaces.length === 0) {
      throw new Error(`${ou} : le côté ${nom} ne déclare aucune surface`)
    }
    for (const s of cote.surfaces) {
      exigerTexte(s.nom, `${ou}, côté ${nom} : nom de surface`)
      validerLecture(s.lecture, `${ou}, côté ${nom}, « ${s.nom} »`)
    }
  }
  if (!p.prerequis || !Array.isArray(p.prerequis.relations)) {
    throw new Error(`${ou} : prérequis non déclarés`)
  }
  const clesDeclarees = new Set<string>()
  for (const d of p.declarations ?? []) {
    validerDeclaration(d, ou)
    // Deux déclarations sur un même point : la seconde écraserait la première en silence.
    if (clesDeclarees.has(d.cle)) throw new Error(`${ou} : deux déclarations sur le même point « ${d.cle} »`)
    clesDeclarees.add(d.cle)
  }
  if (typeof p.mesurer !== 'function') throw new Error(`${ou} : mesurer() absente`)
  return p
}

function validerLecture(l: Lecture | undefined, ou: string): void {
  if (!l || (l.mode !== 'directe' && l.mode !== 'cachee')) {
    throw new Error(`${ou} : la lecture doit être déclarée « directe » ou « cachee » (AC19 bis)`)
  }
  if (l.mode === 'directe') {
    exigerTexte(l.pourquoi, `${ou} : pourquoi la lecture est directe`)
  } else {
    exigerTexte(l.ageMax, `${ou} : âge maximal du cache`)
    exigerTexte(l.invalidation, `${ou} : méthode d’invalidation du cache`)
    exigerTexte(l.cle, `${ou} : construction de la clé de cache`)
  }
}

function validerDeclaration(d: Declaration, ou: string): void {
  if (typeof d.expireLe !== 'string' || !estDateIso(d.expireLe)) {
    throw new Error(`${ou} : une déclaration porte une date d’expiration obligatoire, AAAA-MM-JJ (reçu ${String(d.expireLe)})`)
  }
  if (typeof d.cle !== 'string') throw new Error(`${ou} : déclaration sans clé de point`)
  if (!Number.isFinite(d.ecart) || d.ecart === 0) {
    throw new Error(`${ou} : l’écart déclaré doit être un nombre non nul (reçu ${String(d.ecart)})`)
  }
  exigerTexte(d.motif, `${ou} : motif de la déclaration « ${d.cle} »`)
}

/** `AAAA-MM-JJ` ET une date qui existe (le 30 février n'en est pas une). */
export function estDateIso(s: string): s is DateIso {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(a, mo - 1, j))
  return d.getUTCFullYear() === a && d.getUTCMonth() === mo - 1 && d.getUTCDate() === j
}

function exigerTexte(s: unknown, quoi: string): void {
  if (typeof s !== 'string' || s.trim() === '') throw new Error(`${quoi} est obligatoire et ne peut pas être vide`)
}

// ── Erreur de mesure qui ne crie pas ────────────────────────────────────────────────────

/** Levée par le contexte ou une paire quand la mesure ne peut pas conclure : INDÉTERMINÉ. */
export class Indetermine extends Error {
  constructor(raison: string) {
    super(raison)
    this.name = 'Indetermine'
  }
}
