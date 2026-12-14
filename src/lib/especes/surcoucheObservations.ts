// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : **les comptes de l'accueil Espèce
 * sous un filtre d'années, de mois ou de lieux.**
 *
 * Le catalogue n'a ni temps ni lieu : ses `nb_obs` et `nb_communes` sont des totaux toutes
 * périodes, tous lieux. Sous un filtre « mai 2020 », les afficher serait un mensonge muet. La
 * route `POST /api/especes/surcouche` rend les comptes de l'état demandé, et ce module les
 * substitue à ceux du catalogue.
 *
 * ⛔ Module PUR, partagé par le client (clé, corps, jointure) et la route (validation) : ni
 * React, ni store, ni `window`, ni base. Le SQL vit au point de passage du comptage
 * (`src/lib/fiches/comptageObsDistinctes.ts`, INV-009), jamais ici.
 *
 * ## Forme du compte (Q3, tranchée sur le verdict de la story 0)
 *
 *  - **sans lieu** : observations DISTINCTES (`observatoire_espece_temporel`), exactes ;
 *  - **un lieu** : somme de la VM de zone du type, exacte (aucune frontière franchie) ;
 *  - **plusieurs lieux** : somme de la VM de zone, une observation à cheval sur deux lieux y compte
 *    deux fois. La réponse le dit (`somme_lieux`), et l'écran porte la mention
 *    {@link MENTION_SOMME_LIEUX}.
 *
 * ## `nb_communes` : `null` hors lieu communal, jamais le compte du catalogue
 *
 * Sans lieu, aucun chemin rapide (1,0 à 7,9 s mesurés, story 0) et il ne se pré-agrège pas. Sous
 * un lieu d'un autre type, la VM n'a pas de commune, seulement un nombre de zones qui ne se lit
 * pas « communes ». Dans les deux cas le compte est ABSENT (`null`), et la card ne l'affiche pas :
 * le remplacer par celui du catalogue serait présenter un total toutes périodes comme filtré.
 */
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import {
  ANNEE_MAX_PLAUSIBLE,
  ANNEE_MIN_PLAUSIBLE,
  CODE_LIEU,
  MAX_CODES_LIEU,
  TYPES_LIEU_ACCUEIL,
  type TypeLieuAccueil,
} from './filtresAccueilUrl'

// ─── Filtres d'observation ───────────────────────────────────────────────────

/** Les axes qui déclenchent la surcouche : ceux que le catalogue ne porte pas. */
export interface FiltresObservation {
  anneeMin: number | null
  anneeMax: number | null
  /** Mois 1 à 12. */
  mois: readonly number[]
  /** Plusieurs lieux d'UN même type (F6), ou rien. */
  lieu: { type: TypeLieuAccueil; codes: readonly string[] } | null
}

export const FILTRES_OBSERVATION_VIDES: FiltresObservation = Object.freeze({
  anneeMin: null,
  anneeMax: null,
  mois: Object.freeze([]) as readonly number[],
  lieu: null,
})

/**
 * Le corps du `POST`, sous sa forme NORMALISÉE : axes vides omis, mois croissants sans doublon,
 * codes de lieu triés sans doublon. Deux états équivalents (mois `5,4` et `4,5`) donnent le même
 * corps, donc la même clé de cache (AC4).
 */
export interface CorpsSurcouche {
  annee_min?: number
  annee_max?: number
  mois?: number[]
  type_lieu?: TypeLieuAccueil
  lieux?: string[]
}

function anneePlausible(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= ANNEE_MIN_PLAUSIBLE && n <= ANNEE_MAX_PLAUSIBLE
}

function moisNormalises(mois: readonly unknown[]): number[] {
  const ok = mois.filter((m): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 1 && m <= 12)
  return [...new Set(ok)].sort((a, b) => a - b)
}

function codesNormalises(codes: readonly unknown[]): string[] {
  const ok = codes.filter((c): c is string => typeof c === 'string' && CODE_LIEU.test(c))
  return [...new Set(ok)].sort()
}

/**
 * Le corps normalisé de ces filtres, ou `null` quand aucun axe d'observation n'est posé : alors
 * aucune requête ne part (AC3), l'accueil lit le catalogue comme avant la story.
 */
export function corpsSurcouche(f: FiltresObservation): CorpsSurcouche | null {
  const corps: CorpsSurcouche = {}
  if (anneePlausible(f.anneeMin)) corps.annee_min = f.anneeMin
  if (anneePlausible(f.anneeMax)) corps.annee_max = f.anneeMax
  if (corps.annee_min !== undefined && corps.annee_max !== undefined && corps.annee_min > corps.annee_max) {
    // Bornes croisées : même règle que l'adresse (`analyser`), la paire est écartée.
    delete corps.annee_min
    delete corps.annee_max
  }
  const mois = moisNormalises(f.mois)
  if (mois.length > 0) corps.mois = mois
  if (f.lieu && (TYPES_LIEU_ACCUEIL as readonly string[]).includes(f.lieu.type)) {
    const lieux = codesNormalises(f.lieu.codes).slice(0, MAX_CODES_LIEU)
    if (lieux.length > 0) {
      corps.type_lieu = f.lieu.type
      corps.lieux = lieux
    }
  }
  return Object.keys(corps).length > 0 ? corps : null
}

/** Vrai si au moins un axe d'observation filtre (AC3). */
export function filtreObservationActif(f: FiltresObservation): boolean {
  return corpsSurcouche(f) !== null
}

/**
 * La clé de cache d'un état : le corps normalisé sérialisé dans un ordre FIXE de clés. ⛔ Pas
 * `JSON.stringify(corps)` sur un objet construit ailleurs : l'ordre d'insertion des clés ferait
 * deux clés pour un même état (même discipline que la clé de `facetPartage`).
 */
export function cleSurcouche(corps: CorpsSurcouche | null): string | null {
  if (corps === null) return null
  return JSON.stringify([
    corps.annee_min ?? null,
    corps.annee_max ?? null,
    corps.mois ?? [],
    corps.type_lieu ?? null,
    corps.lieux ?? [],
  ])
}

/**
 * Les filtres d'observation que porte le store (`selectedObservationEspeces`), sous forme typée.
 * Un type de lieu hors liste est écarté (le corps le serait aussi).
 */
export function filtresObservationDepuisStore(
  obs: { anneeMin: number | null; anneeMax: number | null; mois: readonly number[]; lieu: { type: string; codes: readonly string[] } | null } | null | undefined
): FiltresObservation {
  if (!obs) return FILTRES_OBSERVATION_VIDES
  const type = obs.lieu ? TYPES_LIEU_ACCUEIL.find((t) => t === obs.lieu?.type) : undefined
  return {
    anneeMin: obs.anneeMin,
    anneeMax: obs.anneeMax,
    mois: obs.mois,
    lieu: obs.lieu && type ? { type, codes: obs.lieu.codes } : null,
  }
}

/**
 * Ce qu'une adresse d'arrivée peut poser (story 1, AC4) : chaque axe d'observation n'est retenu que
 * si l'admin active son entrée (`annees`, `mois`, `lieu` de `filters_config_arbre`, story 2). Même
 * règle que la Liste rouge et le réglementaire (story 5) : un filtre que l'accueil ne propose pas
 * n'est pas appliqué en silence. Rend la forme du store, `null` quand rien n'est retenu.
 *
 * Story 9 : même règle pour le TYPE de lieu, quand la liste des types proposés est fournie
 * (`typesLieuProposes`) ; absente, aucune contrainte.
 */
export function resoudreObservationArrivee(
  demande: Pick<FiltresObservation, 'anneeMin' | 'anneeMax' | 'mois' | 'lieu'>,
  cles: readonly ArbreFilterKey[] | undefined,
  typesLieu?: readonly string[]
): { anneeMin: number | null; anneeMax: number | null; mois: number[]; lieu: { type: string; codes: string[] } | null } | null {
  const avec = (cle: ArbreFilterKey) => cles?.includes(cle) ?? false
  const retenu = {
    anneeMin: avec('annees') ? demande.anneeMin : null,
    anneeMax: avec('annees') ? demande.anneeMax : null,
    mois: avec('mois') ? [...demande.mois] : [],
    lieu:
      avec('lieu') && demande.lieu && (typesLieu === undefined || typesLieu.includes(demande.lieu.type))
        ? { type: demande.lieu.type, codes: [...demande.lieu.codes] }
        : null,
  }
  return corpsSurcouche(retenu) === null ? null : retenu
}

// ─── Validation serveur ──────────────────────────────────────────────────────

/** Ce que la route exécute : un corps validé, sa forme typée. */
export interface RequeteSurcouche {
  anneeMin: number | null
  anneeMax: number | null
  mois: number[]
  lieu: { type: TypeLieuAccueil; codes: string[] } | null
}

export type AnalyseCorps = { ok: true; requete: RequeteSurcouche } | { ok: false; erreur: string }

const CLES_CORPS = new Set(['annee_min', 'annee_max', 'mois', 'type_lieu', 'lieux'])

/**
 * Valide le corps reçu par la route. Contrairement à l'adresse (qui ignore en silence), la route
 * REFUSE (400) ce qui est hors domaine : le client envoie toujours un corps normalisé, donc un
 * corps invalide est un appel qui ne vient pas de l'accueil, et lui répondre « tout » ou « rien »
 * serait mentir. ⛔ `type_lieu` est revérifié par la whitelist `getTerritoireConfig` dans la
 * route : ce module ne voit pas la configuration serveur.
 */
export function analyserCorpsSurcouche(brut: unknown): AnalyseCorps {
  if (brut === null || typeof brut !== 'object' || Array.isArray(brut)) return { ok: false, erreur: 'corps invalide' }
  const b = brut as Record<string, unknown>
  for (const cle of Object.keys(b)) {
    if (!CLES_CORPS.has(cle)) return { ok: false, erreur: `clé inconnue : ${cle}` }
  }
  const annee = (nom: 'annee_min' | 'annee_max'): number | null | 'invalide' => {
    if (b[nom] === undefined || b[nom] === null) return null
    return anneePlausible(b[nom]) ? (b[nom] as number) : 'invalide'
  }
  const anneeMin = annee('annee_min')
  const anneeMax = annee('annee_max')
  if (anneeMin === 'invalide' || anneeMax === 'invalide') return { ok: false, erreur: 'année invalide' }
  if (anneeMin !== null && anneeMax !== null && anneeMin > anneeMax) return { ok: false, erreur: 'bornes d’années croisées' }

  let mois: number[] = []
  if (b.mois !== undefined && b.mois !== null) {
    if (!Array.isArray(b.mois) || b.mois.length > 12) return { ok: false, erreur: 'mois invalides' }
    mois = moisNormalises(b.mois)
    if (mois.length !== new Set(b.mois).size) return { ok: false, erreur: 'mois invalides' }
  }

  let lieu: RequeteSurcouche['lieu'] = null
  const avecType = b.type_lieu !== undefined && b.type_lieu !== null
  const avecLieux = b.lieux !== undefined && b.lieux !== null
  if (avecType !== avecLieux) return { ok: false, erreur: 'type_lieu et lieux vont ensemble' }
  if (avecType) {
    const type = b.type_lieu
    if (typeof type !== 'string' || !(TYPES_LIEU_ACCUEIL as readonly string[]).includes(type)) {
      return { ok: false, erreur: 'type_lieu hors liste' }
    }
    if (!Array.isArray(b.lieux) || b.lieux.length === 0 || b.lieux.length > MAX_CODES_LIEU) {
      return { ok: false, erreur: 'lieux invalides' }
    }
    const codes = codesNormalises(b.lieux)
    if (codes.length !== new Set(b.lieux).size) return { ok: false, erreur: 'lieux invalides' }
    lieu = { type: type as TypeLieuAccueil, codes }
  }

  if (anneeMin === null && anneeMax === null && mois.length === 0 && lieu === null) {
    // AC3 : sans filtre d'observation, l'accueil lit le catalogue ; la route n'a rien à servir.
    return { ok: false, erreur: 'aucun filtre d’observation' }
  }
  return { ok: true, requete: { anneeMin, anneeMax, mois, lieu } }
}

// ─── Réponse ─────────────────────────────────────────────────────────────────

/**
 * Une ligne de la réponse, positionnelle : `[cd_ref, cd_ref_sp, nb_obs, nb_communes]`.
 * `cd_ref_sp` (`null` : le taxon n'est pas une espèce, INV-004) est l'appartenance au groupe
 * espèce + sous-espèces : le catalogue servi est REPLIÉ (une ligne par groupe), le client ne
 * connaît donc pas les sous-espèces d'un groupe et ne peut pas le replier seul.
 */
export type LigneSurcouche = readonly [cdRef: number, cdRefSp: number | null, nbObs: number, nbCommunes: number | null]

/** `[cd_ref_sp, nb_communes]` : les communes DISTINCTES d'un groupe (lieu communal seulement). */
export type GroupeSurcouche = readonly [cdRefSp: number, nbCommunes: number]

export interface ReponseSurcouche {
  lignes: LigneSurcouche[]
  /**
   * Communes du groupe, `COUNT(DISTINCT insee)` sur le groupe : ⛔ jamais une somme des
   * `nb_communes` de ses membres (une commune où l'espèce et sa sous-espèce sont vues compterait
   * deux fois). Vide hors lieu communal.
   */
  groupes: GroupeSurcouche[]
  /** Plusieurs lieux : les comptes sont des sommes de zones (Q3, option A). L'écran le dit. */
  somme_lieux: boolean
}

/** La mention que l'écran porte sous les comptes quand `somme_lieux` (AC2). */
export const MENTION_SOMME_LIEUX = 'Une observation qui s’étend sur plusieurs lieux est comptée dans chacun.'

function nombre(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/** Relit une réponse reçue : toute ligne mal formée est écartée, jamais propagée en `NaN`. */
export function lireReponseSurcouche(brut: unknown): ReponseSurcouche | null {
  if (brut === null || typeof brut !== 'object') return null
  const b = brut as Record<string, unknown>
  if (!Array.isArray(b.lignes) || !Array.isArray(b.groupes)) return null
  const lignes: LigneSurcouche[] = []
  for (const l of b.lignes) {
    if (!Array.isArray(l) || l.length !== 4) continue
    const cdRef = nombre(l[0])
    const nbObs = nombre(l[2])
    if (cdRef === null || nbObs === null) continue
    lignes.push([cdRef, nombre(l[1]), nbObs, nombre(l[3])])
  }
  const groupes: GroupeSurcouche[] = []
  for (const g of b.groupes) {
    if (!Array.isArray(g) || g.length !== 2) continue
    const sp = nombre(g[0])
    const n = nombre(g[1])
    if (sp !== null && n !== null) groupes.push([sp, n])
  }
  return { lignes, groupes, somme_lieux: b.somme_lieux === true }
}

// ─── Jointure (AC5) ──────────────────────────────────────────────────────────

/**
 * Le catalogue est-il REPLIÉ (une ligne par groupe espèce + sous-espèces) ? Même règle que la
 * route qui le sert (`garderRepresentants`) : replié quand chaque ligne porte `cd_ref_sp` et
 * qu'aucun groupe n'y a deux lignes. Une VM d'ancien schéma (`cd_ref_sp` absent) ou un catalogue
 * servi non replié (F3) se joignent ligne à ligne.
 */
function catalogueReplie(catalogue: readonly EspeceCatalogue[]): boolean {
  const vus = new Set<number>()
  for (const e of catalogue) {
    if (e.cd_ref_sp === undefined) return false
    if (e.cd_ref_sp === null) continue
    if (vus.has(e.cd_ref_sp)) return false
    vus.add(e.cd_ref_sp)
  }
  return true
}

/**
 * **Le catalogue sous filtre d'observation** (AC5) : seules les espèces présentes dans la
 * surcouche restent, chacune avec les comptes de la surcouche à la place des siens. Tout ce qui
 * lit le catalogue en aval (liste, cards, tri, KPI de l'en-tête, KPI d'un nœud de l'arbre, comptes
 * des champs de filtre) lit donc les comptes filtrés sans un site de plus.
 *
 * Mesure servie, même règle que `mesuresServiesCatalogue` côté route :
 *  - catalogue replié, ligne d'espèce : le GROUPE (somme des `nb_obs` de ses membres, exacte
 *    puisqu'une observation a un seul `cd_ref` ; communes distinctes du groupe) ;
 *  - sinon (non-espèce, catalogue non replié) : la ligne seule.
 *
 * ⛔ Une espèce absente de la surcouche DISPARAÎT, jamais gardée avec ses comptes du catalogue.
 * L'ordre du catalogue est conservé. Pur.
 */
export function appliquerSurcouche(catalogue: readonly EspeceCatalogue[], reponse: ReponseSurcouche): EspeceCatalogue[] {
  const parCdRef = new Map<number, LigneSurcouche>()
  const obsGroupe = new Map<number, number>()
  for (const l of reponse.lignes) {
    parCdRef.set(l[0], l)
    if (l[1] !== null) obsGroupe.set(l[1], (obsGroupe.get(l[1]) ?? 0) + l[2])
  }
  const communesGroupe = new Map<number, number>(reponse.groupes.map(([sp, n]) => [sp, n]))
  const replie = catalogueReplie(catalogue)

  const out: EspeceCatalogue[] = []
  for (const e of catalogue) {
    if (replie && typeof e.cd_ref_sp === 'number') {
      const nbObs = obsGroupe.get(e.cd_ref_sp)
      if (nbObs === undefined) continue
      out.push({ ...e, nb_obs: nbObs, nb_communes: communesGroupe.get(e.cd_ref_sp) ?? null })
      continue
    }
    const l = parCdRef.get(e.cd_ref)
    if (l === undefined) continue
    out.push({ ...e, nb_obs: l[2], nb_communes: l[3] })
  }
  return out
}
