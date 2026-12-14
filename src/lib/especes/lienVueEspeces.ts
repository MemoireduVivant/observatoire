// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-partage-vue-filtree` : **le lien qui partage une vue de `/especes`.**
 * Module PUR : aucun React, aucun `window`, aucun store, aucun `pool`. Il écrit un lien, le lit,
 * le résout contre le catalogue chargé, et retire ses paramètres d'une adresse.
 *
 * Doctrine (D1, RÉVISÉE le 2026-10-01) : le lien est **fabriqué au clic** sur « Partager » et
 * **lu une fois** à l'arrivée. Depuis la story `backlog-filtres-especes-1-etat-url`
 * (« converger »), les FILTRES vivent dans l'adresse à l'état stable (`filtresAccueilUrl.ts`,
 * source de vérité) : le lien de vue n'en est plus qu'une photographie, et seul `zoom` quitte
 * l'adresse à l'arrivée. La racine de zoom, le nœud actif et l'historique de l'arbre restent dans
 * `history.state` (`historiqueVueArbre.ts`) : la décision du 2026-09-24 vaut
 * toujours pour eux. Même patron que la lecture de compatibilité de `?open=` (`lienOpenHerite.ts`).
 *
 * Ce que le lien porte (D2), et rien d'autre :
 *  - les 5 clés de lignée, sous des noms courts (`regne` … `famille`), valeur = nom LATIN ;
 *  - `groupe` (le `group2_inpn` de `selectedGroup2`) ;
 *  - `zoom=<rang>:<lbNom>`, la racine EFFECTIVE (`racineVue`), jamais la racine stockée : filtre
 *    et racine sont deux informations (zoomé sur Oiseaux, un clic sur Passériformes déplace le
 *    filtre et pas la vue) ;
 *  - `repr`, seulement s'il diffère du défaut du tenant (même règle que `handleReprChange`).
 *
 * ⛔ **Liste BLANCHE, jamais `encodeFiltersToParams`** (D3) : celui-ci écrit toute clé non nulle
 * de `FilterState`, donc `anneeDebut` (que `clearFilters` remet au défaut admin) et, demain, tout
 * filtre privé. ⛔ Et pas les noms `selectedClasse` du partage territoire : sa grammaire sépare
 * les valeurs par une virgule, celle-ci RÉPÈTE le paramètre. Deux grammaires sous les mêmes noms
 * seraient pires que deux noms.
 * ⭐ La grammaire des filtres a UN foyer, `filtresAccueilUrl.ts` : ce module l'écrit et la lit par
 * lui (`serialiser`, `analyser`), il n'en porte plus de copie.
 */
import type { SupraCoord } from '@/components/dashboards/representations/types'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { LigneeFiltre, TaxoLineageKey } from '@/store/slices/types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { isUnknownTaxon } from '@/utils/filterHelpers'
import type { TaxonDatum } from './buildTaxoTree'
import {
  MAX_LONGUEUR_VALEUR,
  MAX_VALEURS_PAR_CLE,
  analyser,
  etatDepuisFiltres,
  serialiser,
  TRI_ACCUEIL_DEFAUT,
  type EtatFiltresAccueil,
  type FiltresTaxoStore,
  type TriAccueil,
} from './filtresAccueilUrl'
import { ciblesDepuisFiltre, racineEffective } from './vueArbre'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { domaineStatutsCatalogue, resoudreStatutsArrivee } from './filtresStatutsAccueil'
import { triEffectif, trisOfferts } from './triListeEspeces'
import { resoudreObservationArrivee } from './surcoucheObservations'
import { observationSuivante } from './filtresObservationAccueil'
import {
  moisAdmisParRaccourci,
  raccourcisActives,
  raccourcisProposes,
  resoudreRaccourcisArrivee,
  seuilsRaccourcis,
  type FiltreRaccourcis,
  type Maintenant,
} from './raccourcisAccueil'
import type { ParametresRaccourcis } from './raccourcisParametres'
import type { RaccourciAccueil } from './filtresAccueilUrl'
import type { FilterState } from '@/types'

/** Colonne du catalogue portant le nom du taxon pour chaque rang supra. */
export const RANG_TO_COL: Record<TaxonRangSupra, keyof EspeceCatalogue> = {
  regne: 'regne',
  phylum: 'phylum',
  classe: 'classe',
  ordre: 'ordre',
  famille: 'famille',
}

/** Clé lignée (`TaxoLineageKey`) par rang supra, typée pour `setLineageFocus`. Story 10-10. */
export const RANG_TO_LINEAGE_KEY: Record<TaxonRangSupra, TaxoLineageKey> = {
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
}

/**
 * Paramètre d'URL de chaque clé de lignée, du règne à la famille. Le nom du paramètre EST le rang
 * (`classe=Aves`) : c'est ce qui rend le lien lisible dans un courriel de démonstration.
 */
export const PARAMS_LIGNEE: ReadonlyArray<readonly [TaxonRangSupra, TaxoLineageKey]> = [
  ['regne', 'selectedRegne'],
  ['phylum', 'selectedPhylum'],
  ['classe', 'selectedClasse'],
  ['ordre', 'selectedOrdre'],
  ['famille', 'selectedFamille'],
]
export const PARAM_GROUPE = 'groupe'
export const PARAM_ZOOM = 'zoom'
/** Les 7 paramètres de VUE : ceux que le lien porte et que l'arrivée lit. `repr` n'en est pas (AC14). */
export const PARAMS_VUE: readonly string[] = [...PARAMS_LIGNEE.map(([rang]) => rang), PARAM_GROUPE, PARAM_ZOOM]
/**
 * Story `backlog-filtres-especes-5` : la Liste rouge et le réglementaire. Des filtres, pas des
 * paramètres de vue (la vue de l'arbre n'en dépend pas), mais l'arrivée les confronte au catalogue
 * comme la taxonomie : un lien qui ne porte qu'eux est un lien à résoudre.
 */
export const PARAMS_STATUTS: readonly string[] = ['lr', 'regl']
/**
 * Story `backlog-filtres-especes-6` : le tri de la liste. Ni un filtre ni un paramètre de vue, mais
 * un lien qui ne porte que lui doit être lu : sinon la première écriture de l'adresse (l'état du
 * store, vidé au montage) l'effacerait.
 */
export const PARAMS_LISTE: readonly string[] = ['tri']
/**
 * Story `backlog-filtres-especes-7` : les filtres d'observation (années, mois, lieux), ceux qui
 * déclenchent la surcouche. Un lien qui ne porte qu'eux doit être lu, pour la même raison que le tri.
 */
export const PARAMS_OBSERVATION: readonly string[] = ['annee_min', 'annee_max', 'mois', 'type_lieu', 'lieu']
/**
 * Story `backlog-filtres-especes-12` : les raccourcis. Un lien qui ne porte qu'eux doit être lu,
 * pour la même raison que le tri.
 */
export const PARAMS_RACCOURCIS: readonly string[] = ['raccourci']
/**
 * Les paramètres du lien qui QUITTENT l'adresse à l'arrivée (story `backlog-filtres-especes-1`) :
 * `zoom` seul. Les 6 autres sont des filtres, que l'adresse garde (`filtresAccueilUrl.ts`).
 */
export const PARAMS_LIEN_SEULS: readonly string[] = [PARAM_ZOOM]

export { MAX_LONGUEUR_VALEUR, MAX_VALEURS_PAR_CLE }

const RANGS_SUPRA: ReadonlySet<string> = new Set(PARAMS_LIGNEE.map(([rang]) => rang))

/** Sous-ensemble des filtres que le lien lit : la lignée, le groupe, la Liste rouge, le réglementaire. */
export type FiltresLienVue = FiltresTaxoStore

// ─── Écriture ────────────────────────────────────────────────────────────────

/**
 * Composant de requête LISIBLE : `encodeURIComponent`, puis `:` rendu en clair (autorisé dans une
 * requête par la RFC 3986). `zoom=classe:Aves` se lit, `zoom=classe%3AAves` beaucoup moins, et le
 * lien finira collé dans un courriel. `URLSearchParams` relit les deux formes à l'identique.
 */
function composant(s: string): string {
  return encodeURIComponent(s).replace(/%3A/gi, ':')
}

export interface EcrireLienVueEspecesArgs {
  /** `window.location.origin` au site d'appel. ⛔ Jamais `NEXT_PUBLIC_BASE_URL` (pas forcément posé, repli sur l'URL générique du produit, jamais l'instance courante). */
  origin: string
  filtres: FiltresLienVue
  /** Racine EFFECTIVE de la vue (`racineVue`), `null` en vue globale. */
  racineVue: SupraCoord | null
  repr: string
  reprDefaut: string
}

/**
 * Le lien de la vue courante. ⛔ Construit depuis l'origine et une liste blanche, JAMAIS depuis
 * l'adresse courante (D7) : aucun paramètre de la session (`preview`, `open`, un paramètre
 * inconnu) ne peut y fuir, par construction.
 */
export function ecrireLienVueEspeces({ origin, filtres, racineVue, repr, reprDefaut }: EcrireLienVueEspecesArgs): string {
  const paires: string[] = []
  // Les filtres, par le foyer unique de la grammaire ; la lisibilité (`composant`) reste celle du lien.
  for (const [nom, v] of serialiser(etatDepuisFiltres(filtres))) paires.push(`${nom}=${composant(v)}`)
  if (racineVue) paires.push(`${PARAM_ZOOM}=${composant(`${racineVue.rang}:${racineVue.lbNom}`)}`)
  if (repr !== reprDefaut) paires.push(`repr=${composant(repr)}`)
  const base = `${origin}/especes`
  return paires.length > 0 ? `${base}?${paires.join('&')}` : base
}

// ─── Lecture ─────────────────────────────────────────────────────────────────

/**
 * Ce que l'adresse d'arrivée porte, NETTOYÉ mais pas encore confronté au catalogue. Les clés sans
 * valeur retenue sont absentes (`lignee`) ou vides (`groupe`).
 */
export interface LienVueBrut {
  lignee: Partial<Record<TaxoLineageKey, string[]>>
  groupe: string[]
  zoom: { rang: TaxonRangSupra; lbNom: string } | null
  /** Story 5 : la Liste rouge et le réglementaire demandés (absents d'un lien qui n'en porte pas). */
  lr?: EtatFiltresAccueil['lr']
  regl?: readonly string[]
  /** Story 6 : le tri demandé, absent quand c'est le défaut. */
  tri?: TriAccueil
  /** Story 7 : les filtres d'observation demandés, absents d'un lien qui n'en porte pas. */
  observation?: Pick<EtatFiltresAccueil, 'anneeMin' | 'anneeMax' | 'mois' | 'lieu'>
  /** Story 12 : les raccourcis demandés, absents d'un lien qui n'en porte pas. */
  raccourcis?: readonly RaccourciAccueil[]
}

/** Une valeur lisible et plausible, ou `null` : vide, « Inconnu », trop longue (racine de zoom). */
function valeurPropre(brute: string): string | null {
  const v = brute.trim()
  if (v === '' || v.length > MAX_LONGUEUR_VALEUR || isUnknownTaxon(v)) return null
  return v
}

/**
 * Lit les paramètres de vue d'une chaîne de recherche, ou `null` si AUCUN des 7 n'est présent
 * (même vide : `?classe=` seul est un lien de vue, entièrement écarté, et prend le pas sur
 * `?open=`). Les valeurs taxonomiques sont celles qu'`analyser` retient (nettoyées, dédoublonnées,
 * bornées). Ne lève jamais : `URLSearchParams` tolère tout, y compris un encodage invalide (AC12).
 */
export function lireLienVueEspeces(search: string): LienVueBrut | null {
  const params = new URLSearchParams(search)
  if (![...PARAMS_VUE, ...PARAMS_STATUTS, ...PARAMS_LISTE, ...PARAMS_OBSERVATION, ...PARAMS_RACCOURCIS].some((p) => params.has(p))) return null
  const { taxo, lr, regl, tri, anneeMin, anneeMax, mois, lieu, raccourcis } = analyser(params)
  const lignee: LienVueBrut['lignee'] = {}
  for (const [rang, cle] of PARAMS_LIGNEE) {
    if (taxo[rang].length > 0) lignee[cle] = [...taxo[rang]]
  }
  const brut: LienVueBrut = { lignee, groupe: [...taxo.groupe], zoom: zoomDepuis(params.get(PARAM_ZOOM)) }
  if (lr) brut.lr = lr
  if (regl.length > 0) brut.regl = [...regl]
  if (tri !== TRI_ACCUEIL_DEFAUT) brut.tri = tri
  if (anneeMin !== null || anneeMax !== null || mois.length > 0 || lieu !== null) {
    brut.observation = { anneeMin, anneeMax, mois, lieu }
  }
  if (raccourcis.length > 0) brut.raccourcis = [...raccourcis]
  return brut
}

/** `rang:lbNom`, coupé au PREMIER `:` (un rang n'en contient pas, un nom pourrait). */
function zoomDepuis(brut: string | null): LienVueBrut['zoom'] {
  if (brut === null) return null
  const i = brut.indexOf(':')
  if (i <= 0) return null
  const rang = brut.slice(0, i).trim()
  const lbNom = valeurPropre(brut.slice(i + 1))
  if (!RANGS_SUPRA.has(rang) || lbNom === null) return null
  return { rang: rang as TaxonRangSupra, lbNom }
}

// ─── Résolution ──────────────────────────────────────────────────────────────

/** La vue que la page pose à l'arrivée. */
export interface VueResolue {
  /** Les 5 clés : `string` pour une valeur, `string[]` au-delà, `null` sinon (forme du store). */
  lignee: LigneeFiltre
  groupe: string | string[] | null
  racineZoom: SupraCoord | null
  /** Nœud actif à poser (D5), sans KPI ni `cdRef` : la page les calcule avec ses fonctions. */
  noeudActif: { rang: TaxonRangSupra; nom: string } | null
  /** Story 5 : la Liste rouge retenue (portée PROPOSÉE, catégories présentes), forme du store. */
  lr: { portee: string; region: string | null; categories: string | string[] } | null
  /** Story 5 : les valeurs réglementaires retenues, forme du store. */
  regl: string | string[] | null
  /** Story 6 : le tri retenu (l'admin active `tri`), `null` sinon : la liste garde son tri par défaut. */
  tri: TriAccueil | null
  /**
   * Story 7 : les filtres d'observation retenus (entrées admin actives), forme du store, ou `null`.
   * Story 12 : le mois courant d'un `raccourci=en_ce_moment` proposé y est ajouté.
   */
  observation: FilterState['selectedObservationEspeces']
  /** Story 12 : les raccourcis-filtres proposés, seuils du jour de l'arrivée, ou `null`. */
  raccourcis: FiltreRaccourcis | null
}

/** Forme du store : une valeur ⇒ chaîne, plusieurs ⇒ tableau (`memeVue` compare le type). */
function formeStore(valeurs: string[]): string | string[] | null {
  if (valeurs.length === 0) return null
  return valeurs.length === 1 ? valeurs[0] : valeurs
}

/** Les valeurs présentes d'une colonne du catalogue, calculées à la demande (une fois par colonne). */
function domaine(catalogue: readonly EspeceCatalogue[], col: keyof EspeceCatalogue): Set<unknown> {
  const s = new Set<unknown>()
  for (const e of catalogue) s.add(e[col])
  return s
}

/**
 * Confronte un lien au catalogue chargé (D4). Tout ce qui ne se résout pas DISPARAÎT, en silence ;
 * jamais un écran vide :
 *  - une valeur est gardée si elle figure, à l'identique, dans la colonne du catalogue sur
 *    laquelle `facetCatalogue` filtre (une valeur absente filtrerait vers zéro espèce) ;
 *  - `zoom` est gardé si son rang n'est pas la famille (une famille ne devient jamais racine,
 *    D2 de la story 1) et si `racineEffective` le retient pour le filtre RESTAURÉ : l'invariant
 *    « vue zoomée ⇒ filtre posé » ne peut donc pas être violé par un lien ;
 *  - nœud actif (D5) : si exactement une clé de lignée porte exactement une valeur, c'est l'état
 *    que produit un clic ; sinon aucun.
 */
export function resoudreLienVueEspeces(
  brut: LienVueBrut,
  {
    catalogue,
    arbreTaxo,
    arbreFilterKeys,
    typesLieu,
    raccourcis: contexteRaccourcis,
  }: {
    catalogue: readonly EspeceCatalogue[]
    arbreTaxo: TaxonDatum | null
    /**
     * Story 5 : entrées activées par l'admin (`filters_config_arbre`). Une Liste rouge, un
     * réglementaire ou un tri (story 6) que l'accueil ne rend pas est écarté : le visiteur ne
     * pourrait pas le retirer.
     */
    arbreFilterKeys?: readonly ArbreFilterKey[]
    /**
     * Story 9 : types de lieu que l'instance propose (`territories_config`). Un lieu d'un autre
     * type est écarté, comme une entrée éteinte. Absent ⇒ aucune contrainte.
     */
    typesLieu?: readonly string[]
    /**
     * Story 12 : les paramètres N de l'admin et l'instant de l'arrivée, qui fixent les seuils
     * d'années et le mois courant. Absent ⇒ aucun raccourci retenu, et « En ce moment » n'ouvre
     * pas l'axe des mois.
     */
    raccourcis?: { params: ParametresRaccourcis; maintenant: Maintenant }
  }
): VueResolue {
  const lignee = {} as LigneeFiltre
  const posees: Array<[TaxonRangSupra, string[]]> = []
  for (const [rang, cle] of PARAMS_LIGNEE) {
    const demandees = brut.lignee[cle] ?? []
    const connues = demandees.length > 0 ? domaine(catalogue, RANG_TO_COL[rang]) : null
    const gardees = connues ? demandees.filter((v) => connues.has(v)) : []
    lignee[cle] = formeStore(gardees)
    if (gardees.length > 0) posees.push([rang, gardees])
  }
  const groupes = brut.groupe.length > 0 ? domaine(catalogue, 'group2_inpn') : null
  const groupe = formeStore(groupes ? brut.groupe.filter((v) => groupes.has(v)) : [])

  let racineZoom: SupraCoord | null = null
  if (brut.zoom && brut.zoom.rang !== 'famille') {
    const candidate: SupraCoord = { kind: 'supra', rang: brut.zoom.rang, lbNom: brut.zoom.lbNom }
    racineZoom = racineEffective(arbreTaxo, candidate, ciblesDepuisFiltre(lignee))
  }

  const noeudActif = posees.length === 1 && posees[0][1].length === 1 ? { rang: posees[0][0], nom: posees[0][1][0] } : null

  // Story 5 : le domaine n'est calculé que si le lien porte une Liste rouge ou un réglementaire.
  let lr: VueResolue['lr'] = null
  let regl: VueResolue['regl'] = null
  if (brut.lr || (brut.regl && brut.regl.length > 0)) {
    const statuts = resoudreStatutsArrivee(
      { lr: brut.lr ?? null, regl: brut.regl ?? [] },
      domaineStatutsCatalogue(catalogue),
      arbreFilterKeys
    )
    if (statuts.lr) {
      const categories = formeStore([...statuts.lr.categories])
      lr = categories === null ? null : { portee: statuts.lr.portee, region: statuts.lr.region, categories }
    }
    regl = formeStore(statuts.regl)
  }
  // Story 6 : un tri que le catalogue ne permet pas (années absentes du flux) est écarté aussi.
  const tri = brut.tri && triEffectif(brut.tri, arbreFilterKeys, trisOfferts(catalogue)) === brut.tri ? brut.tri : null
  // Story 7 : chaque axe d'observation n'est retenu que si l'admin active son entrée. Les codes de
  // lieu ne sont pas confrontés au catalogue (il n'a pas de lieu) : un code inconnu rend une
  // surcouche vide, que l'écran dit, jamais un catalogue non filtré.
  // Story 12 : quand seul le raccourci « En ce moment » ouvre l'axe des mois (entrée `mois` éteinte),
  // le mois courant qu'il a posé survit au rechargement, et lui seul (`moisAdmisParRaccourci`).
  let observation: VueResolue['observation'] = null
  if (brut.observation) {
    const maintenant = contexteRaccourcis?.maintenant
    if (maintenant) {
      const mois = moisAdmisParRaccourci(brut.observation.mois, arbreFilterKeys, maintenant)
      // `moisAdmisParRaccourci` a déjà tranché l'axe : l'entrée `mois` est réputée ouverte.
      const cles = mois.length > 0 && !arbreFilterKeys?.includes('mois') ? [...(arbreFilterKeys ?? []), 'mois' as const] : arbreFilterKeys
      observation = resoudreObservationArrivee({ ...brut.observation, mois }, cles, typesLieu)
    } else {
      observation = resoudreObservationArrivee(brut.observation, arbreFilterKeys, typesLieu)
    }
  }
  let raccourcis: FiltreRaccourcis | null = null
  if (brut.raccourcis && brut.raccourcis.length > 0 && contexteRaccourcis) {
    const seuils = seuilsRaccourcis(contexteRaccourcis.maintenant, contexteRaccourcis.params)
    const proposes = raccourcisProposes(catalogue, raccourcisActives(arbreFilterKeys), seuils)
    const r = resoudreRaccourcisArrivee(brut.raccourcis, proposes, seuils, contexteRaccourcis.maintenant)
    raccourcis = r.filtre
    if (r.mois !== null) observation = observationSuivante(observation, { mois: [...(observation?.mois ?? []), r.mois] })
  }
  return { lignee, groupe, racineZoom, noeudActif, lr, regl, tri, observation, raccourcis }
}

// ─── Retrait ─────────────────────────────────────────────────────────────────

/**
 * L'URL courante sans les paramètres de LIEN (`zoom`, `PARAMS_LIEN_SEULS`). Les filtres restent :
 * ils sont l'état de la page (story `backlog-filtres-especes-1-etat-url`). Pur : rend la chaîne,
 * n'écrit rien.
 *
 * ⚠️ **Part de l'URL COMPLÈTE et ne retire QUE ces paramètres** (garantie BAS-1bis, D8, comme
 * `urlSansOpen`) : `preview` et `repr` y restent, `preview` présent et UNIQUE. ⛔ Ne jamais
 * reconstruire l'URL depuis une liste blanche de paramètres connus : le preview disparaîtrait de
 * la barre d'adresse, et un doublon `?preview=a&preview=b` est refusé EN BLOC par le middleware.
 */
export function urlSansVueLien(href: string): string {
  const url = new URL(href)
  for (const p of PARAMS_LIEN_SEULS) url.searchParams.delete(p)
  return url.toString()
}
