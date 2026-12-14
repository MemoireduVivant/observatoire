// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-1-etat-url` : **l'état des filtres de l'accueil Espèce, tel que
 * l'adresse le porte.** Module PUR : aucun React, aucun `window`, aucun store. Deux fonctions
 * réciproques, `serialiser(etat) → URLSearchParams` et `analyser(params) → etat`, et
 * `analyser(serialiser(e)) ≡ e` pour tout état canonique (AC2).
 *
 * L'adresse est la SOURCE DE VÉRITÉ des filtres (AC4) : la page la lit à l'arrivée et la réécrit
 * (`replaceState`) à chaque changement. ⚠️ C'est un renversement assumé de la doctrine « adresse
 * nue à l'état stable » du lien de vue (`lienVueEspeces.ts`, story
 * `backlog-especes-partage-vue-filtree`) : décision de produit, « converger ». Seul
 * `zoom` reste un paramètre de LIEN (lu à l'arrivée puis retiré), parce que la racine du dessin est
 * de la présentation, pas un filtre ; elle vit dans `history.state` avec le reste de la vue.
 *
 * Grammaire, une règle par nature de valeur :
 *  - **valeurs libres** (noms latins, groupe INPN, libellés de statut réglementaire) : paramètre
 *    RÉPÉTÉ (`classe=Aves&classe=Insecta`). Un libellé peut contenir une virgule ; c'est aussi la
 *    grammaire du lien de vue livré le 2026-09-30, reprise telle quelle (même noms, même sens) ;
 *  - **codes** (mois, codes de lieu, raccourcis) : CSV (`mois=4,5`), comme `geoFilterParams.ts`,
 *    dont les noms `mois`, `annee_min`, `annee_max` sont repris pour que l'héritage par la fiche
 *    (story 11) soit une traduction et pas une conversion ;
 *  - `lr` : `<portée>:<cat>,<cat>` (`lr=nationale:VU,EN`), une portée active à la fois (story 5) ;
 *    la portée régionale d'un tenant à plusieurs régions désigne la sienne par `@<cd_sig>`
 *    (`lr=regionale@INSEER32:VU`). Un tenant à une seule région n'écrit pas de région.
 *
 * ⛔ Le groupe s'écrit `groupe`, pas `group2_inpn` : la story parlait de la colonne, le lien de vue
 * avait déjà fixé le paramètre. Deux noms pour une même chose seraient pires qu'un nom imparfait.
 *
 * Analyse (AC3) : une clé inconnue, une valeur hors domaine (mois 13, année non numérique,
 * `type_lieu` hors whitelist) est IGNORÉE, jamais levée. Le domaine des valeurs TAXO n'est PAS
 * validé ici (le catalogue n'est pas chargé à l'arrivée) : la page les confronte au catalogue
 * ensuite (`resoudreLienVueEspeces`), même principe « anti-vide » que `ficheShareState.ts`.
 *
 * Les axes des stories suivantes (années, mois, lieux, tri, raccourcis) sont DÉCLARÉS ici (AC1) ;
 * la page transporte : taxonomie, Liste rouge et réglementaire (story 5), tri de la liste (story
 * 6), années, mois et lieux (story 7, la surcouche ; leurs contrôles arrivent avec la story 9),
 * raccourcis-filtres (story 12).
 */
import type { TaxoLineageKey } from '@/store/slices/types'
import { isUnknownTaxon } from '@/utils/filterHelpers'

// ─── Domaines ────────────────────────────────────────────────────────────────

/** Les 6 clés taxonomiques, dans l'ordre d'écriture : la lignée du règne à la famille, puis le groupe. */
export const CLES_TAXO_ACCUEIL = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'groupe'] as const
export type CleTaxoAccueil = (typeof CLES_TAXO_ACCUEIL)[number]

/** Clé du store (`FilterState`) de chaque clé taxonomique de l'adresse. */
export const CLE_STORE_TAXO: Record<CleTaxoAccueil, TaxoLineageKey | 'selectedGroup2'> = {
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
  groupe: 'selectedGroup2',
}

/**
 * Les quatre portées de Liste rouge que l'admin peut activer (F4 : `lr_regionale` … `lr_mondiale`).
 * ⚠️ Pas `PORTEES_LR` de `statutsNomenclature.ts` : celui-là classe les lignes de la base
 * (« régionale autre », « inconnue »), celle-ci nomme ce qu'un visiteur peut choisir.
 */
export const PORTEES_LR_ACCUEIL = ['regionale', 'nationale', 'europeenne', 'mondiale'] as const
export type PorteeLrAccueil = (typeof PORTEES_LR_ACCUEIL)[number]

/** Catégories UICN, `CR*` (présumée éteinte) comprise. */
export const CATEGORIES_LR_ACCUEIL = ['EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE'] as const
export type CategorieLrAccueil = (typeof CATEGORIES_LR_ACCUEIL)[number]

/**
 * Types de territoire admis pour `type_lieu`. ⚠️ Copie de `TERRITOIRE_ORDER`
 * (`territoireConfig.ts`), que ce module client ne peut pas importer (il tire `dbSchema`). Les
 * deux listes sont tenues égales par `filtresAccueilUrl.test.ts`.
 */
export const TYPES_LIEU_ACCUEIL = ['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'] as const
export type TypeLieuAccueil = (typeof TYPES_LIEU_ACCUEIL)[number]

/** Tris de la liste (story 6). Le premier est le tri actuel, le défaut : il ne s'écrit jamais. */
export const TRIS_ACCUEIL = ['observations', 'communes', 'derniere_observation', 'liste_rouge', 'alphabetique'] as const
export type TriAccueil = (typeof TRIS_ACCUEIL)[number]
export const TRI_ACCUEIL_DEFAUT: TriAccueil = 'observations'

/** Raccourcis réglés par l'admin (story 12, entrées `raccourci_*` de la story 2). */
export const RACCOURCIS_ACCUEIL = ['patrimoniales', 'eee', 'non_revues', 'nouvelles', 'en_ce_moment'] as const
export type RaccourciAccueil = (typeof RACCOURCIS_ACCUEIL)[number]

/** Tous les paramètres que ce module possède : la page les retire avant de réécrire l'état. */
export const PARAMS_FILTRES_ACCUEIL: readonly string[] = [
  ...CLES_TAXO_ACCUEIL,
  'lr',
  'regl',
  'annee_min',
  'annee_max',
  'mois',
  'type_lieu',
  'lieu',
  'tri',
  'raccourci',
]

/** Au-delà, une valeur libre est écartée (un nom latin fait au plus quelques dizaines de caractères). */
export const MAX_LONGUEUR_VALEUR = 100
/** Au-delà de la 20ᵉ valeur retenue d'une même clé, les suivantes sont écartées. */
export const MAX_VALEURS_PAR_CLE = 20
/** Au-delà du 50ᵉ code de lieu retenu, les suivants sont écartés. */
export const MAX_CODES_LIEU = 50
/** Borne de l'adresse d'accueil filtré admise en `?from=` par `parseFromHref` (au-delà : repli sur `/especes`). */
export const MAX_HREF_ACCUEIL_ESPECES = 1500

/** Bornes d'une année plausible : l'adresse et le corps de la surcouche (story 7) les partagent. */
export const ANNEE_MIN_PLAUSIBLE = 1800
export const ANNEE_MAX_PLAUSIBLE = 2200
/** Même alphabet que les codes de territoire de `parseFromHref`. */
export const CODE_LIEU = /^[A-Za-z0-9_-]{1,30}$/

// ─── État ────────────────────────────────────────────────────────────────────

export interface EtatFiltresAccueil {
  /** Valeurs de chaque clé taxonomique, dans l'ordre de pose. `[]` = pas de filtre. */
  taxo: Readonly<Record<CleTaxoAccueil, readonly string[]>>
  /**
   * Liste rouge : une portée et ses catégories cochées, ou rien. `region` (`cd_sig`) n'existe que
   * pour la portée régionale d'un tenant à plusieurs régions (story 5, AC4).
   */
  lr: { portee: PorteeLrAccueil; region?: string; categories: readonly CategorieLrAccueil[] } | null
  /** Types de statut réglementaire (libellés, story 5). */
  regl: readonly string[]
  anneeMin: number | null
  anneeMax: number | null
  /** Mois 1 à 12, croissants, sans doublon. */
  mois: readonly number[]
  /** Plusieurs lieux d'UN même type (F6), ou rien. */
  lieu: { type: TypeLieuAccueil; codes: readonly string[] } | null
  tri: TriAccueil
  raccourcis: readonly RaccourciAccueil[]
}

const TAXO_VIDE: Readonly<Record<CleTaxoAccueil, readonly string[]>> = Object.freeze({
  regne: [],
  phylum: [],
  classe: [],
  ordre: [],
  famille: [],
  groupe: [],
})

/** L'état sans aucun filtre : il se sérialise en une adresse nue (AC2). */
export const ETAT_FILTRES_ACCUEIL_VIDE: EtatFiltresAccueil = Object.freeze({
  taxo: TAXO_VIDE,
  lr: null,
  regl: [],
  anneeMin: null,
  anneeMax: null,
  mois: [],
  lieu: null,
  tri: TRI_ACCUEIL_DEFAUT,
  raccourcis: [],
})

// ─── Sérialisation ───────────────────────────────────────────────────────────

/**
 * Valeurs écrivables, dans l'ordre : mêmes bornes que `analyser` (trim, longueur, plafond par clé,
 * « inconnu » rejeté), pour que `analyser(serialiser(e))` rende ce que l'écran applique et que
 * l'adresse ne soit jamais plus large que l'état relu.
 */
function nonVides(valeurs: readonly string[]): string[] {
  const out: string[] = []
  for (const brute of valeurs) {
    const v = typeof brute === 'string' ? valeurLibre(brute) : null
    if (v === null || isUnknownTaxon(v) || out.includes(v)) continue
    out.push(v)
    if (out.length === MAX_VALEURS_PAR_CLE) break
  }
  return out
}

/**
 * L'état en paramètres d'adresse. Chaque axe non contraint est OMIS : l'état vide donne des
 * paramètres vides, donc l'adresse nue `/especes` (AC2). Ordre stable : taxo (règne → groupe),
 * puis les axes dans l'ordre de `PARAMS_FILTRES_ACCUEIL`.
 */
export function serialiser(etat: EtatFiltresAccueil): URLSearchParams {
  const params = new URLSearchParams()
  for (const cle of CLES_TAXO_ACCUEIL) {
    for (const v of nonVides(etat.taxo[cle] ?? [])) params.append(cle, v)
  }
  if (etat.lr && etat.lr.categories.length > 0) {
    const region = regionLr(etat.lr.portee, etat.lr.region)
    params.set('lr', `${etat.lr.portee}${region ? `@${region}` : ''}:${etat.lr.categories.join(',')}`)
  }
  for (const v of nonVides(etat.regl)) params.append('regl', v)
  if (etat.anneeMin !== null) params.set('annee_min', String(etat.anneeMin))
  if (etat.anneeMax !== null) params.set('annee_max', String(etat.anneeMax))
  if (etat.mois.length > 0) params.set('mois', etat.mois.join(','))
  if (etat.lieu && etat.lieu.codes.length > 0) {
    params.set('type_lieu', etat.lieu.type)
    params.set('lieu', etat.lieu.codes.join(','))
  }
  if (etat.tri !== TRI_ACCUEIL_DEFAUT) params.set('tri', etat.tri)
  if (etat.raccourcis.length > 0) params.set('raccourci', etat.raccourcis.join(','))
  return params
}

// ─── Analyse ─────────────────────────────────────────────────────────────────

function dans<T extends string>(domaine: readonly T[], v: string): v is T {
  return (domaine as readonly string[]).includes(v)
}

/** Une valeur libre lisible et plausible, ou `null` : vide, trop longue. */
function valeurLibre(brute: string): string | null {
  const v = brute.trim()
  return v === '' || v.length > MAX_LONGUEUR_VALEUR ? null : v
}

/** Valeurs retenues d'une clé répétée : nettoyées, dédoublonnées (la première gagne), bornées. */
function valeursRepetees(params: URLSearchParams, nom: string, estRejetee: (v: string) => boolean = () => false): string[] {
  const out: string[] = []
  for (const brute of params.getAll(nom)) {
    const v = valeurLibre(brute)
    if (v === null || estRejetee(v) || out.includes(v)) continue
    out.push(v)
    if (out.length === MAX_VALEURS_PAR_CLE) break
  }
  return out
}

/** Jetons d'un CSV : coupés, nettoyés, dédoublonnés (le premier gagne). */
function jetonsCsv(brut: string | null): string[] {
  if (!brut) return []
  const out: string[] = []
  for (const j of brut.split(',')) {
    const t = j.trim()
    if (t !== '' && !out.includes(t)) out.push(t)
  }
  return out
}

/** Entier écrit en chiffres seuls (`2010`, pas `2e3` ni `2010.0`), ou `null`. */
function entier(brut: string | null): number | null {
  if (brut === null) return null
  const t = brut.trim()
  return /^\d{1,4}$/.test(t) ? Number(t) : null
}

function annee(brut: string | null): number | null {
  const n = entier(brut)
  return n !== null && n >= ANNEE_MIN_PLAUSIBLE && n <= ANNEE_MAX_PLAUSIBLE ? n : null
}

/** La région écrivable d'une portée : un `cd_sig` plausible, et seulement pour la régionale. */
function regionLr(portee: PorteeLrAccueil, region: string | null | undefined): string | null {
  if (portee !== 'regionale' || typeof region !== 'string') return null
  const r = region.trim()
  return CODE_LIEU.test(r) ? r : null
}

/** L'état Liste rouge, forme canonique : `region` absente quand aucune n'est désignée. */
function etatLr(portee: PorteeLrAccueil, region: string | null, categories: CategorieLrAccueil[]): EtatFiltresAccueil['lr'] {
  // Une portée sans catégorie ne filtre rien : ce n'est pas un état à transporter.
  if (categories.length === 0) return null
  return region ? { portee, region, categories } : { portee, categories }
}

function analyserLr(brut: string | null): EtatFiltresAccueil['lr'] {
  if (brut === null) return null
  const i = brut.indexOf(':')
  if (i <= 0) return null
  const [tete, ...reste] = brut.slice(0, i).split('@')
  const portee = tete.trim()
  if (!dans(PORTEES_LR_ACCUEIL, portee)) return null
  // Une région illisible, ou posée sur une autre portée, est écartée ; la portée reste.
  const region = reste.length === 1 ? regionLr(portee, reste[0]) : null
  const categories = jetonsCsv(brut.slice(i + 1)).filter((c): c is CategorieLrAccueil => dans(CATEGORIES_LR_ACCUEIL, c))
  return etatLr(portee, region, categories)
}

function analyserLieu(params: URLSearchParams): EtatFiltresAccueil['lieu'] {
  const type = params.get('type_lieu')?.trim() ?? ''
  if (!dans(TYPES_LIEU_ACCUEIL, type)) return null
  const codes = jetonsCsv(params.get('lieu')).filter((c) => CODE_LIEU.test(c)).slice(0, MAX_CODES_LIEU)
  // ⚠️ Un code sans type est ambigu d'un type à l'autre (story 8) ; un type sans code ne filtre rien.
  return codes.length > 0 ? { type, codes } : null
}

/**
 * Les paramètres d'une adresse en état de filtres. Ne lève jamais : `URLSearchParams` tolère tout,
 * et chaque valeur hors domaine est écartée en silence (AC3). Les paramètres étrangers (`repr`,
 * `preview`, `zoom`…) sont ignorés.
 */
export function analyser(source: URLSearchParams | string): EtatFiltresAccueil {
  const params = typeof source === 'string' ? new URLSearchParams(source) : source
  const taxo = {} as Record<CleTaxoAccueil, readonly string[]>
  for (const cle of CLES_TAXO_ACCUEIL) taxo[cle] = valeursRepetees(params, cle, isUnknownTaxon)

  let anneeMin = annee(params.get('annee_min'))
  let anneeMax = annee(params.get('annee_max'))
  // Bornes croisées : la paire est hors domaine (elle viderait la page), les deux sont écartées.
  if (anneeMin !== null && anneeMax !== null && anneeMin > anneeMax) {
    anneeMin = null
    anneeMax = null
  }

  const mois = jetonsCsv(params.get('mois'))
    .map((m) => entier(m))
    .filter((m): m is number => m !== null && m >= 1 && m <= 12)
  const tri = params.get('tri')?.trim() ?? ''

  return {
    taxo,
    lr: analyserLr(params.get('lr')),
    regl: valeursRepetees(params, 'regl'),
    anneeMin,
    anneeMax,
    mois: [...new Set(mois)].sort((a, b) => a - b),
    lieu: analyserLieu(params),
    tri: dans(TRIS_ACCUEIL, tri) ? tri : TRI_ACCUEIL_DEFAUT,
    raccourcis: jetonsCsv(params.get('raccourci')).filter((r): r is RaccourciAccueil => dans(RACCOURCIS_ACCUEIL, r)),
  }
}

/** Vrai si l'adresse porte au moins un paramètre de filtre, même vide ou hors domaine. */
export function porteDesFiltres(params: URLSearchParams): boolean {
  return PARAMS_FILTRES_ACCUEIL.some((p) => params.has(p))
}

// ─── Pont avec le store ──────────────────────────────────────────────────────

/**
 * Sous-ensemble du store que la page transporte : les 5 clés de lignée, le groupe, depuis la
 * story 5 la Liste rouge (portée, région, catégories) et le réglementaire, depuis la story 6 le tri.
 */
export type FiltresTaxoStore = Partial<Record<TaxoLineageKey | 'selectedGroup2', string | string[] | null | undefined>> & {
  selectedRedListCategory?: string | string[] | null
  selectedLrPortee?: string | null
  selectedLrRegion?: string | null
  selectedStatutReglementaire?: string | string[] | null
  selectedTriEspeces?: string | null
  /** Story 7 : les filtres d'observation (années, mois, lieux). */
  selectedObservationEspeces?: {
    anneeMin: number | null
    anneeMax: number | null
    mois: readonly number[]
    lieu: { type: string; codes: readonly string[] } | null
  } | null
  /** Story 12 : les raccourcis-filtres posés (« En ce moment » n'en est pas, il pose un mois). */
  selectedRaccourcisEspeces?: { ids: readonly string[] } | null
}

const enListe = (v: string | string[] | null | undefined): string[] =>
  v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]

/**
 * Les axes d'observation du store, sous la forme de l'état d'adresse : mêmes bornes que `analyser`
 * (années plausibles et non croisées, mois 1 à 12 triés sans doublon, type de lieu admis, codes
 * lisibles), pour que l'adresse ne porte jamais plus que ce que la surcouche applique.
 */
function observationDepuisStore(
  obs: FiltresTaxoStore['selectedObservationEspeces']
): Pick<EtatFiltresAccueil, 'anneeMin' | 'anneeMax' | 'mois' | 'lieu'> {
  if (!obs) return { anneeMin: null, anneeMax: null, mois: [], lieu: null }
  const plausible = (n: number | null): number | null =>
    n !== null && Number.isInteger(n) && n >= ANNEE_MIN_PLAUSIBLE && n <= ANNEE_MAX_PLAUSIBLE ? n : null
  let anneeMin = plausible(obs.anneeMin)
  let anneeMax = plausible(obs.anneeMax)
  if (anneeMin !== null && anneeMax !== null && anneeMin > anneeMax) {
    anneeMin = null
    anneeMax = null
  }
  const mois = [...new Set(obs.mois.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b)
  let lieu: EtatFiltresAccueil['lieu'] = null
  if (obs.lieu && dans(TYPES_LIEU_ACCUEIL, obs.lieu.type)) {
    const codes = [...new Set(obs.lieu.codes.filter((c) => CODE_LIEU.test(c)))].slice(0, MAX_CODES_LIEU)
    if (codes.length > 0) lieu = { type: obs.lieu.type, codes }
  }
  return { anneeMin, anneeMax, mois, lieu }
}

/**
 * L'état d'adresse des filtres du store : la taxonomie, la Liste rouge, le réglementaire, le tri,
 * depuis la story 7 les années, les mois et les lieux, depuis la story 12 les raccourcis-filtres.
 * ⚠️ « En ce moment » ne s'écrit jamais en `raccourci=` : il a posé un mois, que `mois=` porte
 * déjà. L'écrire aussi ferait deux sources pour un même filtre (retirer la pilule du mois
 * laisserait le raccourci dans l'adresse). Il reste LISIBLE à l'arrivée (`raccourci=en_ce_moment`
 * pose le mois courant).
 * ⚠️ Le tri est écrit tel que le store le porte : c'est la résolution d'arrivée et le contrôle
 * (rendu seulement si l'admin active `tri`) qui garantissent qu'un tri éteint n'y entre pas.
 */
export function etatDepuisFiltres(filtres: FiltresTaxoStore): EtatFiltresAccueil {
  const taxo = {} as Record<CleTaxoAccueil, readonly string[]>
  for (const cle of CLES_TAXO_ACCUEIL) taxo[cle] = nonVides(enListe(filtres[CLE_STORE_TAXO[cle]]))
  const portee = PORTEES_LR_ACCUEIL.find((p) => p === filtres.selectedLrPortee)
  const categories = [
    ...new Set(enListe(filtres.selectedRedListCategory).filter((c): c is CategorieLrAccueil => dans(CATEGORIES_LR_ACCUEIL, c))),
  ]
  return {
    ...ETAT_FILTRES_ACCUEIL_VIDE,
    taxo,
    lr: portee ? etatLr(portee, regionLr(portee, filtres.selectedLrRegion), categories) : null,
    regl: nonVides(enListe(filtres.selectedStatutReglementaire)),
    tri: TRIS_ACCUEIL.find((t) => t === filtres.selectedTriEspeces) ?? TRI_ACCUEIL_DEFAUT,
    ...observationDepuisStore(filtres.selectedObservationEspeces),
    raccourcis: [
      ...new Set(
        (filtres.selectedRaccourcisEspeces?.ids ?? []).filter(
          (r): r is RaccourciAccueil => r !== 'en_ce_moment' && dans(RACCOURCIS_ACCUEIL, r)
        )
      ),
    ],
  }
}

// ─── Adresses ────────────────────────────────────────────────────────────────

/**
 * L'adresse RELATIVE de l'accueil pour cet état : la valeur du `?from=` des liens vers une fiche
 * (AC5). `repr` n'y figure que s'il diffère du défaut du tenant (même règle que la page).
 *
 * ⛔ Construite depuis l'état, JAMAIS depuis `window.location` : ni `preview` (que le lien sortant
 * reçoit déjà par `avecPreviewHref` ; un doublon `?preview=a&preview=b` est refusé en bloc par le
 * middleware), ni un paramètre inconnu ne peuvent y passer.
 * ⚠️ Chemin NON slashé : c'est la forme que `parseFromHref` admet pour l'accueil.
 */
export function hrefAccueilEspeces(etat: EtatFiltresAccueil, repr?: { courante: string; defaut: string }): string {
  const params = serialiser(etat)
  if (repr && repr.courante !== repr.defaut) params.set('repr', repr.courante)
  const q = params.toString()
  const href = q ? `/especes?${q}` : '/especes'
  return href.length > MAX_HREF_ACCUEIL_ESPECES ? '/especes' : href
}

/**
 * L'adresse courante avec l'état donné à la place des filtres qu'elle porte. Pur : rend la chaîne,
 * n'écrit rien.
 *
 * ⚠️ **Part de l'adresse COMPLÈTE et ne remplace QUE les paramètres de filtre** (garantie BAS-1bis,
 * D8, comme `urlSansOpen`) : `preview`, `repr` et tout autre paramètre y restent, `preview` présent
 * et UNIQUE (AC6). ⛔ Ne jamais reconstruire l'adresse depuis une liste blanche : le preview
 * disparaîtrait de la barre d'adresse.
 */
export function urlAvecFiltres(href: string, etat: EtatFiltresAccueil): string {
  const url = new URL(href)
  for (const p of PARAMS_FILTRES_ACCUEIL) url.searchParams.delete(p)
  for (const [cle, valeur] of serialiser(etat)) url.searchParams.append(cle, valeur)
  return url.toString()
}
