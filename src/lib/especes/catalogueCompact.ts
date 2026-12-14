// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Forme **compacte** du catalogue d'espèces (`/api/especes/catalogue`) — story B4
 * (`backlog-perf-catalogue-coupe-verticale`, D1/D8).
 *
 * ## Le défaut que ce module ferme
 *
 * Le catalogue servait un **tableau d'objets plats** : une ligne par espèce, chacune
 * portant les 12 champs de sa classification taxonomique **et** le nom de chacun de
 * ces champs. Mesuré sur une base réelle le 2026-09-19, sur ses 11 340 lignes :
 *
 * - il n'existe que **912 lignées distinctes** (une ligne sur 12,4 en porte une que
 *   personne d'autre ne porte — les onze autres répètent une chaîne déjà présente) ;
 * - les 12 colonnes de classification pèsent **2 941 867 octets**, soit **58,1 %** du
 *   payload, et les **noms de clés répétés 58,7 %** ;
 * - `group1_inpn` / `group2_inpn` sont **fonctionnellement déterminés** par la lignée
 *   (le même `DISTINCT` sans eux rend 912 lui aussi) : ils voyagent donc **gratuitement**
 *   dans le dictionnaire, alors qu'ils pesaient 578 152 octets à eux deux.
 *
 * ⇒ Un **dictionnaire de lignées** + des **lignes positionnelles** : 5 059 420 octets
 * décodés deviennent **878 251** (− 82,6 %), et 392 943 octets zstd-3 deviennent
 * **245 517** (− 37,5 %). ⚠️ Ce second chiffre réfute le cahier des charges de B2, qui
 * affirmait que « la compression a déjà fait ce travail » : c'est vrai d'un champ à UNE
 * valeur distincte, et faux de 2,94 Mo répartis sur 11 340 lignes — un compresseur
 * travaille sur une fenêtre glissante et ne déduplique pas deux occurrences séparées de
 * cinq mégaoctets.
 *
 * ## ⛔ Ce module est PUR (D8)
 *
 * Ni `pool`, ni `next/cache`, ni `pg` : le **décodeur est importé par `csvLoader.ts`**,
 * c'est-à-dire par du code client. Même partition que `betaFlags.ts` contre
 * `betaFeatures.ts`, ou `statutsConfig.ts` contre `statutsConfigServer.ts`. Une garde le
 * vérifie dans `__tests__/catalogueCompact.test.ts`.
 *
 * ## Les trois pièges, tous MUETS
 *
 * 1. **Le décodeur assigne DEPUIS la lignée, il ne recopie pas (D3).** `regne: lig[0]`, et
 *    jamais `String(lig[0])`, `structuredClone`, un `.map` qui reconstruit ni un
 *    `JSON.parse(JSON.stringify(…))`.
 *    ⛔ **Mais le motif invoqué par D3 pour le justifier est FAUX, mesuré le 2026-09-19 sur
 *    Node 22 / V8** : *« V8 n'interne pas les chaînes issues de `JSON.parse` »* — si, il les
 *    interne, et `Object.is` rend `true` après chacune des quatre écritures ci-dessus **comme
 *    sur la forme plate d'aujourd'hui**. Un test d'identité de référence est donc
 *    **tautologique** : vert des deux côtés. Le gardien est **statique** (le corps du
 *    décodeur, `catalogueCompact.test.ts`), et l'assertion `Object.is` n'est qu'un témoin.
 *    ⭐ Le gain mémoire, lui, est **réel** et vient d'ailleurs : mesuré au grain de production
 *    (11 340 espèces, 912 lignées, `--expose-gc`), le tas retenu passe de **3,55 Mo** (forme
 *    plate) à **1,13 Mo** (forme compacte décodée), soit **− 68 %**, avec un pic transitoire
 *    de 2,92 Mo. ⚠️ Aucun mécanisme n'est affirmé — seuls les chiffres le sont (D9).
 * 2. ⛔ **`sp` porte l'absence de `cd_ref_sp`, jamais la valeur (D4, INV-004).** En
 *    positionnel, un trou de tableau ne distingue pas `undefined` de `null`, et les
 *    confondre est catastrophique : `null` veut dire « ce taxon n'est PAS une espèce »,
 *    donc un feed sans la colonne (chemin live, tenant `mdv`) lu comme `null` partout
 *    rend un catalogue à **0 espèce** et un **arbre du vivant vide**. Le drapeau est donc
 *    au niveau du **payload**, et le décodeur **omet la clé** quand il vaut `false`.
 * 3. ⛔ **Le règne vit dans la LIGNÉE (D5).** Le filtre `perimetre_regnes` de la route est
 *    appliqué en sortie de cache ; lire `row.regne` sur une ligne compacte rendrait
 *    `undefined`, et `estRegneInclus(undefined, …)` rend `false` ⇒ **catalogue entièrement
 *    vide** sur tout tenant à périmètre restreint (une base faune en est un). D'où `regneDeLigne`
 *    et `filtrerCatalogueParRegne` ci-dessous, qui sont le **seul** chemin autorisé.
 *
 * ## Contrat de version
 *
 * ⛔ Le décodeur **échoue bruyamment** sur une `v` qu'il ne reconnaît pas : il ne devine
 * pas, et il ne rend surtout pas un tableau vide silencieux — une page `/especes`
 * visuellement normale mais vide est le pire rendu possible.
 */
import type {
  EspeceCatalogue,
  LibellesPorteesLr,
  LrParPortee,
  LrRegionale,
  StatutReglementaireCatalogue,
} from '@/types/espece-catalogue'

/**
 * Version de la forme. ⚠️ `1` n'a jamais existé : la forme d'avant B4 était un tableau nu,
 * sans enveloppe, et le décodeur la rejette explicitement (cas testé).
 */
export const CATALOGUE_FORME_VERSION = 2

/** Positions du tuple de lignée — nommées pour que personne ne compte sur ses doigts. */
export const LIG_REGNE = 0
export const LIG_PHYLUM = 1
export const LIG_CLASSE = 2
export const LIG_ORDRE = 3
export const LIG_FAMILLE = 4
export const LIG_GROUP1 = 5
export const LIG_GROUP2 = 6
export const LIG_CD_REGNE = 7
export const LIG_CD_PHYLUM = 8
export const LIG_CD_CLASSE = 9
export const LIG_CD_ORDRE = 10
export const LIG_CD_FAMILLE = 11

/** Positions du tuple d'espèce. */
export const ESP_CD_REF = 0
export const ESP_CD_REF_SP = 1
export const ESP_NOM_VALIDE = 2
export const ESP_NOM_VERN = 3
export const ESP_NB_OBS = 4
export const ESP_NB_COMMUNES = 5
export const ESP_IDX_LIGNEE = 6
export const ESP_LR_CATEGORIE = 7
export const ESP_LR_PORTEE = 8
export const ESP_LR_NB_STATUTS = 9
/*
 * ── Positions de QUEUE (story `backlog-filtres-especes-3-catalogue-statuts-annees`) ──────────
 * Ajout rétrocompatible, donc `CATALOGUE_FORME_VERSION` ne bouge pas : un décodeur d'avant la
 * story ignore ces positions, et ce décodeur-ci lit une entrée de cache d'avant le déploiement
 * (aucun drapeau) comme « colonnes absentes ». Monter la version aurait fait LEVER le décodeur
 * client sur cette entrée de cache (`revalidate` 24 h) : page `/especes` cassée jusqu'au
 * lendemain du déploiement.
 * ⛔ Elles ne se lisent QUE sous leur drapeau de payload (`an`, `rd`, `lp`), comme `cd_ref_sp`
 * sous `sp` : une position absente ne distingue pas « colonne absente » de « valeur vide ».
 * Ordre choisi pour le poids : les années (présentes sur presque toute ligne) d'abord, la Liste
 * rouge (une espèce sur cinq) en dernier, et les `null` finaux sont RETIRÉS (`sansNullsFinaux`).
 */
export const ESP_PREMIERE_ANNEE = 10
export const ESP_DERNIERE_ANNEE = 11
/** Indices dans le dictionnaire `rd` du payload. */
export const ESP_REGL = 12
/** `[nationale, européenne, mondiale, [[cd_sig, code], …]]`, `null` finaux retirés. */
export const ESP_LR_PORTEES = 13

/** Liste rouge par portée, en positions (voir `ESP_LR_PORTEES`). */
export type LrPorteesCompactes = Array<string | null | Array<[string, string]>>

/** Une lignée taxonomique : 7 textes puis 5 `cd_ref` supra. 912 exemplaires sur une base réelle. */
export type LigneeCompacte = [
  string | null, // 0  regne
  string | null, // 1  phylum
  string | null, // 2  classe
  string | null, // 3  ordre
  string | null, // 4  famille
  string | null, // 5  group1_inpn
  string | null, // 6  group2_inpn
  number | null, // 7  cd_ref_regne
  number | null, // 8  cd_ref_phylum
  number | null, // 9  cd_ref_classe
  number | null, // 10 cd_ref_ordre
  number | null, // 11 cd_ref_famille
]

/**
 * Une espèce. ⚠️ La position 1 (`cd_ref_sp`) n'est lue **que si** `payload.sp` vaut
 * `true` — voir le piège n° 2 de l'en-tête (INV-004).
 */
export type EspeceCompacte = [
  number,        // 0 cd_ref
  number | null, // 1 cd_ref_sp  (⚠️ n'a de sens que sous `sp: true`)
  string | null, // 2 nom_valide
  string | null, // 3 nom_vern
  number,        // 4 nb_obs
  number | null, // 5 nb_communes (le catalogue servi en porte toujours un ; `null` = type de la surcouche, story 7)
  number,        // 6 idx_lignee → index dans `l`
  string | null, // 7 lr_categorie
  string | null, // 8 lr_portee
  number,        // 9 lr_nb_statuts
  (number | null)?,               // 10 premiere_annee   (sous `an`)
  (number | null)?,               // 11 derniere_annee   (sous `an`)
  (number[] | null)?,             // 12 statuts_regl     (sous `rd`, indices du dictionnaire)
  (LrPorteesCompactes | null)?,   // 13 lr_portees       (sous `lp`)
]

export interface CataloguePayload {
  /** Version de forme. Un décodeur qui ne la reconnaît pas ÉCHOUE, il ne devine pas. */
  v: number
  /**
   * Ce feed porte-t-il la colonne `cd_ref_sp` ? ⛔ C'est ICI, et nulle part dans les
   * valeurs, que vit la distinction `undefined` (colonne absente) / `null` (pas une
   * espèce) d'INV-004.
   */
  sp: boolean
  /** Dictionnaire des lignées, indexé par la position. Ordre = première rencontre (D11). */
  l: LigneeCompacte[]
  /** Les espèces, dans l'ordre servi par le SQL. ⛔ Jamais trié ni regroupé (D11). */
  e: EspeceCompacte[]
  /**
   * Story `backlog-filtres-especes-3` : ce que le flux porte. ⛔ Clés ÉMISES SEULEMENT quand la
   * colonne est là : un flux sans elles est octet pour octet celui d'avant la story.
   * `lp` : Liste rouge par portée · `an` : années · `rd` : dictionnaire des statuts
   * réglementaires `[cd_type_statut, label]`, indexé par la position 12.
   */
  lp?: true
  an?: true
  rd?: Array<[string, string]>
  /**
   * Story `backlog-lr-regionale-noms-de-lieux` (AC1) : noms de lieux des portées Liste rouge
   * servies (`lb_adm_tr`). Champ de tête OPTIONNEL : une entrée de cache d'avant le déploiement ne
   * l'a pas, et c'est le repli générique de l'AC3, pas une erreur. Aucune montée de version.
   * Lu par `decoderLibellesPorteesLr`, jamais par `decoderCatalogue`.
   */
  pl?: LibellesPorteesLr
}

/** Retire les `null` de fin d'un tuple : une position absente se relit `null` sous son drapeau. */
function sansNullsFinaux<T>(t: T[]): T[] {
  let n = t.length
  while (n > 0 && t[n - 1] === null) n--
  return n === t.length ? t : t.slice(0, n)
}

function lrVersCompact(lr: LrParPortee): LrPorteesCompactes {
  return sansNullsFinaux<string | null | Array<[string, string]>>([
    lr.nationale,
    lr.europeenne,
    lr.mondiale,
    lr.regionale.length > 0 ? lr.regionale.map((r): [string, string] => [r.cd_sig, r.code]) : null,
  ])
}

/**
 * Clé de dédoublonnage d'une lignée. `JSON.stringify` plutôt qu'un `join` : un `join`
 * ferait collider `regne: null` avec `regne: 'null'`, et une famille réellement nommée
 * comme le séparateur choisi. Le coût (11 340 `stringify` de 12 éléments) est payé **une
 * fois par entrée de cache**, jamais par visiteur — c'est précisément l'échange que la
 * story achète.
 */
function cleLignee(l: LigneeCompacte): string {
  return JSON.stringify(l)
}

/**
 * Forme plate → forme compacte. **Exporté et partagé** (D6) : la fixture E2E encode par
 * cette fonction, jamais par une copie littérale de la forme — sans quoi elle divergerait
 * au premier changement, en silence (mode d'échec réellement survenu à la livraison de B2).
 */
export function encoderCatalogue(
  especes: readonly EspeceCatalogue[],
  libellesLr: LibellesPorteesLr | null = null
): CataloguePayload {
  // ⛔ `every`, PAS `some` (D4, INV-004). Un feed MIXTE ne peut pas naître d'un chemin SQL
  // unique, mais s'il naissait, `every` replie vers `sp: false` — c'est-à-dire vers le
  // comptage HISTORIQUE sur `cd_ref` (repli gracieux documenté), et non vers le `null` qui
  // déclarerait chaque ligne « pas une espèce » et rendrait un catalogue à 0 espèce.
  // ⛔ ET `!== undefined` : la clé peut être PRÉSENTE et porter `undefined` (objet
  // construit à la main, fixture). Sans cette seconde condition, elle serait encodée en
  // `null` à la sérialisation — c'est-à-dire « ce taxon n'est PAS une espèce », le sens
  // EXACTEMENT INVERSE. Relevé par la garde statique d'INV-004 le 2026-09-19.
  const sp = especes.every((e) => 'cd_ref_sp' in e && e.cd_ref_sp !== undefined)
  // Story `backlog-filtres-especes-3`, même règle que `sp`, pour la même raison : `every`, et un
  // flux MIXTE replie vers « colonne absente » (filtre masqué), jamais vers « valeur vide »
  // (filtre qui écarterait les lignes où la colonne manquait).
  const presente = (f: (e: EspeceCatalogue) => unknown) => especes.length > 0 && especes.every((e) => f(e) !== undefined)
  const an = presente((e) => e.premiere_annee) && presente((e) => e.derniere_annee)
  const lp = presente((e) => e.lr_portees)
  const rg = presente((e) => e.statuts_regl)
  const rd: Array<[string, string]> = []
  const indexRegl = new Map<string, number>()

  const l: LigneeCompacte[] = []
  const index = new Map<string, number>()
  const e: EspeceCompacte[] = []

  for (const esp of especes) {
    const lignee: LigneeCompacte = [
      esp.regne,
      esp.phylum,
      esp.classe,
      esp.ordre,
      esp.famille,
      esp.group1_inpn,
      esp.group2_inpn,
      esp.cd_ref_regne,
      esp.cd_ref_phylum,
      esp.cd_ref_classe,
      esp.cd_ref_ordre,
      esp.cd_ref_famille,
    ]
    const cle = cleLignee(lignee)
    let idx = index.get(cle)
    if (idx === undefined) {
      // ⛔ Indexation à la PREMIÈRE RENCONTRE (D11) : ni tri, ni regroupement. Un
      // encodeur qui trierait changerait l'ordre des cartes de `/especes` sans qu'aucun
      // autre test ne le dise.
      idx = l.length
      l.push(lignee)
      index.set(cle, idx)
    }
    e.push([
      esp.cd_ref,
      // ⛔ INV-004 — **aucun `??` ici, et ce n'est pas du style.** Sous `sp: true`, le
      // `every` ci-dessus garantit que la valeur est `number | null`, jamais `undefined` :
      // elle est transportée TELLE QUELLE, `null` compris (« ce taxon n'est pas une
      // espèce »). Sous `sp: false`, la position n'a aucun sens — le décodeur ne la lit
      // pas —, on y écrit `null` comme REMPLISSAGE, jamais comme valeur.
      // Un `esp.cd_ref_sp ?? null` replierait un `undefined` sur `null`, c'est-à-dire
      // transformerait « ce feed ne porte pas la colonne » en « ce taxon n'est pas une
      // espèce » : catalogue à 0 espèce, arbre du vivant vide, aucun bruit.
      sp && esp.cd_ref_sp !== undefined ? esp.cd_ref_sp : null,
      esp.nom_valide,
      esp.nom_vern,
      esp.nb_obs,
      esp.nb_communes,
      idx,
      // ⚠️ SEULE normalisation de tout le module, et elle est sûre : le type dit lui-même
      // que `null` et l'absence rendent la MÊME card pour les trois `lr_*` (contrairement
      // à `cd_ref_sp`, dont les deux replis ont des sens OPPOSÉS). Les trois chemins SQL
      // passent d'ailleurs par `mapRow`, qui émet toujours les trois clés.
      esp.lr_categorie ?? null,
      esp.lr_portee ?? null,
      esp.lr_nb_statuts ?? 0,
    ])
    if (!an && !rg && !lp) continue
    // Positions de queue. Sous drapeau `false`, la position est un REMPLISSAGE `null`, jamais une
    // valeur (même doctrine que `cd_ref_sp`) et les `null` finaux disparaissent.
    let regl: number[] | null = null
    if (rg && esp.statuts_regl && esp.statuts_regl.length > 0) {
      regl = esp.statuts_regl.map((st) => {
        const cle = JSON.stringify([st.cd_type_statut, st.label])
        let k = indexRegl.get(cle)
        if (k === undefined) {
          k = rd.length
          rd.push([st.cd_type_statut, st.label])
          indexRegl.set(cle, k)
        }
        return k
      })
    }
    const queue = sansNullsFinaux<number | null | number[] | LrPorteesCompactes>([
      an ? (esp.premiere_annee as number | null) : null,
      an ? (esp.derniere_annee as number | null) : null,
      regl,
      lp && esp.lr_portees ? lrVersCompact(esp.lr_portees) : null,
    ])
    if (queue.length > 0) (e[e.length - 1] as unknown[]).push(...queue)
  }

  return {
    v: CATALOGUE_FORME_VERSION,
    sp,
    l,
    e,
    ...(lp ? { lp: true as const } : {}),
    ...(an ? { an: true as const } : {}),
    ...(rg ? { rd } : {}),
    ...(libellesLr ? { pl: libellesLr } : {}),
  }
}

function refuser(raison: string): never {
  throw new Error(`catalogue: forme de payload inattendue — ${raison}`)
}

/**
 * Forme compacte → forme plate. **Point de traduction unique** : `loadCatalogueEspeces`
 * l'appelle, et une garde statique (`catalogueFormeCablage.test.ts`) interdit tout autre
 * chemin d'accès à la route.
 *
 * ⛔ **Les sept champs de lignée sont assignés DIRECTEMENT depuis `lig`** (D3) : c'est
 * cette ligne, et elle seule, qui fait tenir le gain mémoire. Ne pas y introduire de
 * `String(…)`, de `structuredClone`, ni de `.map` qui reconstruit.
 */
export function decoderCatalogue(payload: unknown): EspeceCatalogue[] {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    // ⚠️ Le tableau est explicitement refusé : c'est l'ANCIENNE forme, et la servir en
    // silence ferait passer les E2E « sans rien prouver de la nouvelle » (R4).
    refuser(`attendu un objet, reçu ${Array.isArray(payload) ? 'un tableau' : typeof payload}`)
  }
  const p = payload as Partial<CataloguePayload>
  if (p.v !== CATALOGUE_FORME_VERSION) {
    refuser(`version ${String(p.v)} inconnue (attendu ${CATALOGUE_FORME_VERSION})`)
  }
  if (!Array.isArray(p.l)) refuser('dictionnaire de lignées `l` absent')
  if (!Array.isArray(p.e)) refuser('tableau d’espèces `e` absent')

  const sp = p.sp === true
  const dict = p.l
  const lignes = p.e
  const out: EspeceCatalogue[] = new Array(lignes.length)
  // Story `backlog-filtres-especes-3` : drapeaux ABSENTS sur une entrée de cache d'avant le
  // déploiement : les colonnes sont alors absentes, et les filtres masqués (AC6).
  const an = p.an === true
  const lp = p.lp === true
  // Un objet par statut, PARTAGÉ par toutes les espèces qui le portent (même échange que les
  // lignées) et gelé : un consommateur qui le muterait le muterait pour toutes.
  const regl: ReadonlyArray<StatutReglementaireCatalogue> | null = Array.isArray(p.rd)
    ? p.rd.map(([cd_type_statut, label]) => Object.freeze({ cd_type_statut, label }))
    : null

  for (let i = 0; i < lignes.length; i++) {
    const row = lignes[i]
    const lig = dict[row[ESP_IDX_LIGNEE]]
    if (lig === undefined) {
      // Jamais une espèce sans règne servie en silence : elle passerait le filtre de
      // périmètre à `false` et disparaîtrait, ou peuplerait l'arbre d'un nœud fantôme.
      throw new Error(
        `catalogue: lignée ${String(row[ESP_IDX_LIGNEE])} absente du dictionnaire (${dict.length} entrées)`
      )
    }
    out[i] = {
      cd_ref: row[ESP_CD_REF],
      // ⛔ INV-004 — la clé est ABSENTE sous `sp: false` (signal « colonne absente »),
      // jamais `null` (qui veut dire « pas une espèce »).
      ...(sp ? { cd_ref_sp: row[ESP_CD_REF_SP] } : {}),
      nom_valide: row[ESP_NOM_VALIDE],
      nom_vern: row[ESP_NOM_VERN],
      // ⛔ D3 — assignation DIRECTE, la même chaîne pour toutes les espèces de la lignée.
      group1_inpn: lig[LIG_GROUP1],
      group2_inpn: lig[LIG_GROUP2],
      regne: lig[LIG_REGNE],
      phylum: lig[LIG_PHYLUM],
      classe: lig[LIG_CLASSE],
      ordre: lig[LIG_ORDRE],
      famille: lig[LIG_FAMILLE],
      cd_ref_regne: lig[LIG_CD_REGNE],
      cd_ref_phylum: lig[LIG_CD_PHYLUM],
      cd_ref_classe: lig[LIG_CD_CLASSE],
      cd_ref_ordre: lig[LIG_CD_ORDRE],
      cd_ref_famille: lig[LIG_CD_FAMILLE],
      nb_obs: row[ESP_NB_OBS],
      nb_communes: row[ESP_NB_COMMUNES],
      lr_categorie: row[ESP_LR_CATEGORIE],
      lr_portee: row[ESP_LR_PORTEE],
      lr_nb_statuts: row[ESP_LR_NB_STATUTS],
    }
    // ⛔ Sous drapeau SEULEMENT : sans lui la clé reste ABSENTE (filtre masqué), jamais `null`.
    if (an) {
      out[i].premiere_annee = row[ESP_PREMIERE_ANNEE] ?? null
      out[i].derniere_annee = row[ESP_DERNIERE_ANNEE] ?? null
    }
    if (regl !== null) out[i].statuts_regl = statutsDeLigne(row[ESP_REGL], regl)
    if (lp) out[i].lr_portees = lrDeLigne(row[ESP_LR_PORTEES])
  }
  return out
}

const texte = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

/**
 * Les noms de lieux du payload (`pl`), ou `null` : ancien payload, base sans
 * `bdc_statut_text`, ou rien de sûr à nommer. ⚠️ Contrairement à `decoderCatalogue`, ce décodeur
 * ne LÈVE pas : un nom absent rend le libellé générique (AC3), jamais une page cassée. Toute
 * valeur qui n'est pas un texte est écartée.
 */
export function decoderLibellesPorteesLr(payload: unknown): LibellesPorteesLr | null {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null
  const pl = (payload as { pl?: unknown }).pl
  if (pl === null || typeof pl !== 'object' || Array.isArray(pl)) return null
  const src = pl as Record<string, unknown>
  const out: LibellesPorteesLr = {}
  for (const p of ['nationale', 'europeenne', 'mondiale'] as const) if (texte(src[p])) out[p] = src[p]
  if (src.regions !== null && typeof src.regions === 'object' && !Array.isArray(src.regions)) {
    const regions: Record<string, string> = {}
    for (const [sig, nom] of Object.entries(src.regions as Record<string, unknown>)) if (texte(nom)) regions[sig] = nom
    if (Object.keys(regions).length > 0) out.regions = regions
  }
  return Object.keys(out).length > 0 ? out : null
}

/** Partagés par toutes les espèces sans statut / sans LR régionale. Gelés pour la même raison. */
const AUCUN_STATUT: ReadonlyArray<StatutReglementaireCatalogue> = Object.freeze([])
const AUCUNE_REGION: ReadonlyArray<LrRegionale> = Object.freeze([])

function statutsDeLigne(
  idx: number[] | null | undefined,
  dict: ReadonlyArray<StatutReglementaireCatalogue>
): ReadonlyArray<StatutReglementaireCatalogue> {
  if (!idx || idx.length === 0) return AUCUN_STATUT
  return idx.map((k) => {
    const st = dict[k]
    // Jamais un index perdu lu comme « aucun statut » : l'espèce passerait pour non réglementée.
    if (st === undefined) throw new Error(`catalogue: statut ${k} absent du dictionnaire (${dict.length} entrées)`)
    return st
  })
}

function lrDeLigne(t: LrPorteesCompactes | null | undefined): LrParPortee | null {
  if (!t) return null
  const reg = t[3] as Array<[string, string]> | null | undefined
  return {
    nationale: (t[0] as string | null | undefined) ?? null,
    europeenne: (t[1] as string | null | undefined) ?? null,
    mondiale: (t[2] as string | null | undefined) ?? null,
    regionale: reg ? reg.map(([cd_sig, code]) => ({ cd_sig, code })) : AUCUNE_REGION,
  }
}

/**
 * Le règne d'une ligne compacte. ⛔ **Passage obligé du filtre de périmètre** (D5) : il
 * n'y a plus de `row.regne` à lire, et `estRegneInclus(undefined, …)` rend `false`, donc
 * une lecture naïve viderait le catalogue **entier** sur tout tenant à périmètre restreint.
 */
export function regneDeLigne(payload: CataloguePayload, row: EspeceCompacte): string | null {
  const lig = payload.l[row[ESP_IDX_LIGNEE]]
  if (lig === undefined) {
    // ⛔ Même exigence que `decoderCatalogue` (§ en-tête) : un `?? null` ici absorberait un
    // index de lignée corrompu en silence, `estRegneInclus(null, …)` rendrait `false`, et
    // l'espèce disparaîtrait du catalogue SANS AUCUNE ERREUR sur un tenant à périmètre
    // restreint — alors que la même corruption fait déjà lever `decoderCatalogue` côté
    // client sur un tenant à périmètre libre. Trouvé en revue adversariale du 2026-09-20 :
    // le même défaut ne doit pas produire deux issues opposées (silence vs échec visible)
    // selon le réglage `perimetre_regnes` du tenant.
    throw new Error(
      `catalogue: lignée ${String(row[ESP_IDX_LIGNEE])} absente du dictionnaire (${payload.l.length} entrées)`
    )
  }
  return lig[LIG_REGNE]
}

/**
 * Filtre les espèces par règne, **sans élaguer le dictionnaire** (D5.1) : les lignées
 * orphelines restent (quelques kilooctets), parce qu'élaguer imposerait de réindexer les
 * 11 340 lignes pour rien.
 *
 * ⚠️ **Corollaire** : le dictionnaire est « les lignées de la VM », **pas** « les lignées
 * servies ». Aucun consommateur ne doit l'énumérer pour bâtir un menu — les cinq menus de
 * `FiltresTaxoDropdowns` dérivent leurs options du **catalogue**, et c'est ce qui doit rester.
 */
export function filtrerCatalogueParRegne(
  payload: CataloguePayload,
  inclus: (regne: string | null) => boolean
): CataloguePayload {
  return { ...payload, e: payload.e.filter((row) => inclus(regneDeLigne(payload, row))) }
}
