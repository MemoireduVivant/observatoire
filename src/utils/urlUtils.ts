// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { isExcludableFilterKey, isUnknownTaxon } from './filterHelpers'
import type { FilterState } from '../types'
import { fragmentSectionOuverte } from '@/store/accordeonStore'
import { makeChoroplethFiltre, type ChoroplethFiltre, type ChoroplethDim } from '@/lib/choroplethTaxo'
// ⚠️ Import de VALEUR assumé : `CHOROPLETH_RAMPS` est la whitelist d'ids serveur-safe
// (`choroplethColors.ts` ne prend qu'un `import type` du registre d'analyses, donc pas de
// `lucide-react` tiré ici).
import { CHOROPLETH_RAMPS, type ChoroplethMetric } from '@/lib/choroplethColors'
// Catalogue de rampes — whitelist de `?ramp=`. Module PUR : aucun `d3-*` dans son graphe
// (ADR-02), donc l'importer ici n'alourdit aucun bundle.
import { getRamp } from '@/lib/choropleth/rampLibrary'
import type { ChoroplethDefaultResolved } from '@/lib/choroplethDefault'

/**
 * Helpers d'encodage URL : share links territoire, embed graphiques, comparaison.
 *
 * `setFilter` exposé par le store Zustand est typé strict ici via le generic
 * `SetFilterFn` (associe la clé à son type de valeur via `FilterState[K]`),
 * pour éviter les casts non-typés dans le bootstrap URL → store.
 */

type FilterKey = keyof FilterState
type FilterValue = FilterState[FilterKey]

/**
 * Signature type-safe de la fonction `setFilter` du store : pour chaque clé K,
 * la valeur doit respecter le type `FilterState[K]`. `opts.force` permet de
 * contourner la garde `isViewLocked` pour les bootstraps (URL restore, etc.).
 */
export type SetFilterFn = <K extends FilterKey>(
  key: K,
  value: FilterState[K],
  opts?: { force?: boolean }
) => void

/**
 * Sous-ensemble URL-restorable de FilterKey : exclut les clés dérivées
 * (`activeFilters` = état dérivé recalculé côté store, jamais encodé en URL).
 */
type URLRestorableFilterKey = Exclude<FilterKey, 'activeFilters' | ClesAccueilEspeceSeul>

/**
 * Clés propres à l'accueil Espèce (backlog-filtres-especes-5, 6 pour le tri, 7 pour les filtres d'observation) : le territoire ne
 * les pose jamais, et l'adresse de l'accueil a sa propre grammaire (`lr=nationale:VU`, `filtresAccueilUrl.ts`).
 */
type ClesAccueilEspeceSeul =
  | 'selectedLrPortee'
  | 'selectedLrRegion'
  | 'selectedTriEspeces'
  | 'selectedObservationEspeces'
  | 'selectedRaccourcisEspeces'

/**
 * Whitelist exhaustive des clés URL-restorables. Le type `Record<URLRestorableFilterKey, true>`
 * force TypeScript à signaler tout ajout à `FilterState` qui n'a pas été propagé ici
 * (sauf clés dérivées dans `Exclude<...>` ci-dessus). Évite le drift silencieux d'un futur
 * filtre ajouté à `FilterState` sans être restorable depuis l'URL.
 */
const URL_RESTORABLE_KEYS: Record<URLRestorableFilterKey, true> = {
  selectedGroupe: true,
  selectedGroup2: true,
  selectedMois: true,
  selectedRegne: true,
  selectedPhylum: true,
  selectedClasse: true,
  selectedOrdre: true,
  selectedFamille: true,
  selectedAnnee: true,
  selectedRedListCategory: true,
  selectedStatutReglementaire: true,
  selectedEspece: true,
  selectedDate: true,
  selectedDiffusion: true,
  anneeDebut: true,
  anneeFin: true,
  excludeIncompleteYear: true,
}

const FILTER_KEYS_SET: ReadonlySet<URLRestorableFilterKey> = new Set(
  Object.keys(URL_RESTORABLE_KEYS) as URLRestorableFilterKey[]
)

function isFilterKey(key: string): key is URLRestorableFilterKey {
  return FILTER_KEYS_SET.has(key as URLRestorableFilterKey)
}

/**
 * Type laxe pour le param `filters` des helpers `generate*ShareLink` / `generateEmbedUrl`.
 *
 * `FilterState` direct (cas nominal — call-sites Zustand) **ou** `Partial<FilterState>`
 * (cas vide `{}` dans ShareExportModal). La branche `Record<string, unknown>` couvre
 * les cas exceptionnels où l'appelant veut sérialiser des clés non-FilterState ; toutes
 * les entrées tombent dans `searchParams.set(key, String(value))` via `encodeFiltersToParams`.
 * Pour les options de partage (`action`, `cite`, etc.), utiliser le 6e arg `shareOptions`
 * typé strictement (`ShareLinkOptions`).
 */
export type ShareLinkFilters = FilterState | Partial<FilterState> | Record<string, unknown>

// ─── Shim d'URL du filtre choroplèthe 1D (story backlog-choropleth-b, AC13/D3) ──────
//
// L'état choroplèthe voyage dans le lien de partage. Des liens LEGACY portant
// le quadruplet cascade (`?group2=&ordre=&famille=&cd_ref=`) sont déjà dans la nature
// (mails, PDF, QR). Le shim est NON NÉGOCIABLE (D3) :
//  - LECTURE : nouveau format prioritaire ; sinon legacy → on prend le niveau le plus
//    PROFOND non vide et on le replie en `{ rang, valeur }` (une famille implique son
//    ordre : le plus profond porte toute l'information) ;
//  - ÉCRITURE : format neuf UNIQUEMENT.

const CHORO_RANG_PARAM = 'choroRang'
const CHORO_VALEUR_PARAM = 'choroValeur'
const CHORO_LABEL_PARAM = 'choroLabel'

// Params legacy ordonnés du plus PROFOND au plus général (deepest wins). `cd_ref` →
// dimension `espece` ; `group2` → dimension `groupe`. La cascade UI est morte, mais ses
// liens survivent : cette table est la seule chose qui les empêche de régresser.
const CHORO_LEGACY_DEEPEST: { param: string; rang: ChoroplethDim }[] = [
  { param: 'cd_ref', rang: 'espece' },
  { param: 'famille', rang: 'famille' },
  { param: 'ordre', rang: 'ordre' },
  { param: 'group2', rang: 'groupe' },
]

/**
 * ÉCRITURE — format neuf UNIQUEMENT (D3). Sérialise un {@link ChoroplethFiltre} en
 * `?choroRang=&choroValeur=&choroLabel=`. Le label est encodé pour que le round-trip
 * préserve le nom d'espèce (≠ de l'id `cd_ref_sp`, non reconstructible autrement).
 */
export function encodeChoroplethFiltreToParams(filtre: ChoroplethFiltre): URLSearchParams {
  const sp = new URLSearchParams()
  sp.set(CHORO_RANG_PARAM, filtre.rang)
  sp.set(CHORO_VALEUR_PARAM, String(filtre.id))
  sp.set(CHORO_LABEL_PARAM, filtre.label)
  return sp
}

/**
 * LECTURE — shim (D3). Nouveau format prioritaire ; à défaut, replie le quadruplet
 * legacy sur le niveau le plus profond non vide. Retourne `null` si aucun filtre
 * exploitable. Un niveau profond INVALIDE (ex. `?cd_ref=abc`) ne bloque pas : on
 * retombe gracieusement sur le niveau plus général suivant (jamais de cul-de-sac).
 */
export function parseChoroplethFiltreFromParams(params: URLSearchParams): ChoroplethFiltre | null {
  const rang = params.get(CHORO_RANG_PARAM)
  const valeur = params.get(CHORO_VALEUR_PARAM)
  if (rang && valeur) {
    const label = params.get(CHORO_LABEL_PARAM) ?? valeur
    const f = makeChoroplethFiltre(rang, valeur, label)
    if (f) return f
  }
  for (const { param, rang: r } of CHORO_LEGACY_DEEPEST) {
    const v = params.get(param)?.trim()
    if (!v || isUnknownTaxon(v)) continue
    const f = makeChoroplethFiltre(r, v, v)
    if (f) return f
  }
  return null
}

// ─── Défaut choroplèthe accueil : marqueur ?choro=none + précédence (story -d, D2/D3) ──
//
// La couche d'ÉCRITURE des liens accueil (générer `?metric=`/`?choro=none`) reste différée
// (deferred-work:2211 / story E). Ce qui vit ICI est la couche de LECTURE nécessaire à la
// PRÉCÉDENCE (AC3) : honorer une URL déjà porteuse d'un signal choroplèthe, et le distinguer de
// l'absence de signal (D3 : présence ≠ absence — même piège que `tabs:[]` dans share_config).

const CHORO_METRIC_PARAM = 'metric'
/** ?choro=none — marqueur EXPLICITE « aucun filtre » (D3). Distinct de « pas de paramètre ». */
const CHORO_NONE_PARAM = 'choro'
const CHORO_NONE_VALUE = 'none'

/**
 * `?ramp=<id>` — palette choisie par le visiteur (story
 * `backlog-rampes-librairie-et-selecteur`, T6 / ADR-07). Une carte partagée qui change de
 * couleur selon le poste du destinataire est un bug de partage : la palette voyage donc
 * dans le lien, jamais dans un `localStorage`.
 */
const CHORO_RAMP_PARAM = 'ramp'

/** État choroplèthe lu dans une URL accueil. Les quatre champs sont indépendants. */
export interface ChoroplethUrlState {
  /** `?metric=obs|species`, ou `null` si absent/illisible. */
  metric: ChoroplethMetric | null
  /** Filtre 1D (format neuf `?choroRang=…` ou legacy replié), ou `null`. */
  filtre: ChoroplethFiltre | null
  /** `?choro=none` présent ET aucun filtre concurrent (D3 : un filtre présent prime). */
  none: boolean
  /**
   * `?ramp=<id>` validé contre le CATALOGUE (jamais contre la curation tenant — celle-ci
   * n'est connue qu'au bootstrap, cf. `useChoroplethData`). `null` si absent ou inconnu.
   */
  ramp: string | null
}

/**
 * Lit `?metric=` (whitelist stricte : les ids qui ont une rampe), `null` sinon.
 *
 * ⚠️ Appartenance à `CHOROPLETH_RAMPS` et non `m === 'obs' || m === 'species'` (story
 * backlog-choroplethe-analyses-generiques, revue adverse) : les deux littéraux codés en dur
 * faisaient qu'un lien partagé sur une troisième analyse s'ouvrait SILENCIEUSEMENT sur le
 * défaut admin — le destinataire voyait une autre carte que l'expéditeur, sans un mot.
 * `CHOROPLETH_RAMPS` reste une whitelist explicite (une analyse sans rampe ne compile pas) :
 * la porte ne s'ouvre pas plus grand, elle cesse d'ignorer ce qui est déjà déclaré.
 */
export function parseChoroplethMetricFromParams(params: URLSearchParams): ChoroplethMetric | null {
  const m = params.get(CHORO_METRIC_PARAM)
  return m !== null && Object.hasOwn(CHOROPLETH_RAMPS, m) ? (m as ChoroplethMetric) : null
}

/**
 * Lit l'état choroplèthe complet d'une URL accueil. `none` n'est vrai que SANS filtre concurrent :
 * un `?choro=none&choroRang=famille&choroValeur=Canidae` a un filtre ⇒ le filtre gagne, `none=false`
 * (présence ≠ absence, D3). L'ÉCRITURE `?choro=none` est différée (2211) ; la LECTURE existe pour la
 * précédence (AC3).
 */
export function parseChoroplethUrlState(params: URLSearchParams): ChoroplethUrlState {
  const filtre = parseChoroplethFiltreFromParams(params)
  const metric = parseChoroplethMetricFromParams(params)
  const none = filtre === null && params.get(CHORO_NONE_PARAM) === CHORO_NONE_VALUE
  return { metric, filtre, none, ramp: parseChoroplethRampFromParams(params) }
}

/**
 * Lit `?ramp=` et le valide contre le CATALOGUE de rampes. Un id inconnu rend `null` —
 * **ignoré silencieusement, jamais une erreur ni un toast** (ADR-07/AC12).
 *
 * ⚠️ La validation contre la CURATION du tenant (une rampe décurée depuis que le lien a été
 * partagé) n'a PAS lieu ici : `layers_config` n'est connue qu'au retour de
 * `/api/choropleth-ui`. Elle se fait au bootstrap (`useChoroplethData`), et le repli final
 * est de toute façon tenu par `rampStopsFor`. Trois filets, aucun n'affiche d'erreur : on
 * ne casse jamais une carte pour une couleur.
 */
export function parseChoroplethRampFromParams(params: URLSearchParams): string | null {
  const brut = params.get(CHORO_RAMP_PARAM)?.trim()
  return brut && getRamp(brut) ? brut : null
}

/**
 * Encode `?ramp=<id>` (round-trip).
 *
 * ⚠️ **Aucun appelant côté produit aujourd'hui** : l'ÉCRITURE des liens de partage de
 * l'accueil est différée (deferred-work:2211), exactement comme `encodeChoroplethNoneParam`
 * — l'accueil n'a pas de bouton « Partager », et `generateTerritoireShareLink` sert les
 * pages TERRITOIRE, qui n'ont pas de choroplèthe. Poser `?ramp=` dessus créerait un
 * paramètre que rien ne relit. La LECTURE, elle, est complète et branchée (AC12).
 */
export function encodeChoroplethRampParam(id: string): URLSearchParams {
  const sp = new URLSearchParams()
  sp.set(CHORO_RAMP_PARAM, id)
  return sp
}

/** Encode le marqueur `?choro=none` (round-trip). Écriture réelle des liens différée (2211/E). */
export function encodeChoroplethNoneParam(): URLSearchParams {
  const sp = new URLSearchParams()
  sp.set(CHORO_NONE_PARAM, CHORO_NONE_VALUE)
  return sp
}

/**
 * L'URL porte-t-elle un signal choroplèthe (filtre, métrique, ou `?choro=none`) ?
 *
 * ⚠️ **`ramp` n'en fait PAS partie, et ce n'est pas un oubli.** Une palette est une
 * PRÉSENTATION, pas une analyse : un `?ramp=viridis` seul ne doit jamais AUTO-ACTIVER le
 * choroplèthe d'une instance qui l'a laissé éteint. Le destinataire verrait une carte
 * colorée que l'expéditeur n'a jamais partagée. La palette s'applique à la carte QUAND elle
 * s'allume, elle ne l'allume pas.
 */
export function hasChoroplethUrlSignal(state: ChoroplethUrlState): boolean {
  return state.filtre !== null || state.metric !== null || state.none
}

/** État choroplèthe à appliquer au bootstrap accueil (auto-activé). */
export interface ChoroplethBootstrap {
  metric: ChoroplethMetric
  filtre: ChoroplethFiltre | null
}

/**
 * Décide l'état choroplèthe du bootstrap accueil — PRÉCÉDENCE STRICTE `URL > défaut admin > OFF`
 * (D2). Fonction PURE (le vrai risque de la story — testée aux 3 cas d'AC3). Retourne :
 *  - un état auto-activé si l'URL porte un signal (l'URL gagne ENTIÈREMENT, défaut ignoré — AC3
 *    cas 2/3) OU si un défaut admin est configuré (AC3 cas 1) ;
 *  - `null` si ni l'un ni l'autre ⇒ le bootstrap ne fait rien (choroplèthe OFF, vierge, AC7).
 *
 * ⚠️ `?choro=none` est un SIGNAL : il gagne sur le défaut admin et rend « choroplèthe sans filtre »
 * (`filtre: null`), ce qui est le seul moyen de partager « sans filtre » depuis une instance qui en
 * applique un par défaut (D3). Sans ce marqueur, une URL sans filtre serait indistinguable de
 * « pas de paramètre » et le défaut admin l'écraserait — régression silencieuse (D2).
 */
export function decideChoroplethBootstrap(
  url: ChoroplethUrlState,
  adminDefault: ChoroplethDefaultResolved | null,
): ChoroplethBootstrap | null {
  if (hasChoroplethUrlSignal(url)) {
    return { metric: url.metric ?? 'obs', filtre: url.filtre }
  }
  if (adminDefault) {
    return { metric: adminDefault.metric, filtre: adminDefault.filtre }
  }
  return null
}

/**
 * Encode un objet JSON en base64url (RFC 4648 — sans padding)
 */
export function encodeMetaToBase64url(content: object): string {
  const json = JSON.stringify(content)
  const base64 = btoa(unescape(encodeURIComponent(json)))
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Décode une chaîne base64url en objet JSON — retourne null si le décodage échoue
 */
export function decodeMetaFromBase64url(param: string): object | null {
  try {
    const base64 = param.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '=='.slice(0, (4 - base64.length % 4) % 4)
    const json = decodeURIComponent(escape(atob(padded)))
    return JSON.parse(json)
  } catch {
    return null
  }
}

/**
 * Encode une chaîne de texte brut en base64url (RFC 4648 — sans padding)
 * Utilisé pour le paramètre ?cite= (différent de encodeMetaToBase64url qui encode du JSON)
 */
export function encodeCiteToBase64url(text: string): string {
  if (!text?.trim()) return ''
  const bytes = new TextEncoder().encode(text)
  const binary = Array.from(bytes).map((b) => String.fromCharCode(b)).join('')
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Décode une chaîne base64url en texte brut — retourne null si le décodage échoue
 */
export function decodeCiteFromBase64url(param: string): string | null {
  try {
    if (!param?.trim()) return null
    const base64 = param.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '=='.slice(0, (4 - base64.length % 4) % 4)
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}

/**
 * Options avancées pour la génération d'un lien de partage (Story 5.2b)
 */
export interface ShareLinkOptions {
  cite?: string          // texte brut (encodé via encodeCiteToBase64url)
  viewPresent?: boolean  // ajoute ?view=present
  lock?: boolean         // ajoute ?lock=1
  expiresMs?: number     // ajoute ?expires=<timestamp Unix ms>
  pinHash?: string       // ajoute ?pin=<hash SHA-256 hex> (déjà hashé côté appelant)
  action?: 'pdf' | 'synthese' | 'donnees'  // ajoute ?action=
  from?: string          // email expéditeur (encodé via encodeCiteToBase64url) — ajoute ?from=
}

function encodeFiltersToParams(filters: ShareLinkFilters): URLSearchParams {
  const monthNames = [
    'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
    'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
  ]
  const searchParams = new URLSearchParams()
  // Cast vers Record<string, unknown> pour avoir un type stable côté Object.entries
  // (l'union ShareLinkFilters n'a pas de signature d'index commune).
  Object.entries(filters as Record<string, unknown>).forEach(([key, value]) => {
    if (value !== null && value !== undefined && !isExcludableFilterKey(key)) {
      if (Array.isArray(value)) {
        if (key === 'selectedMois') {
          const monthNumbers = (value as Array<string | number>).map((monthName) => {
            if (typeof monthName !== 'string') return String(monthName)
            const index = monthNames.indexOf(monthName)
            return index !== -1 ? (index + 1).toString() : monthName
          })
          searchParams.set(key, monthNumbers.join(','))
        } else {
          searchParams.set(key, value.join(','))
        }
      } else {
        if (key === 'selectedMois') {
          const index = typeof value === 'string' ? monthNames.indexOf(value) : -1
          const monthValue = index !== -1 ? (index + 1).toString() : String(value)
          searchParams.set(key, monthValue)
        } else {
          searchParams.set(key, String(value))
        }
      }
    }
  })
  return searchParams
}

/**
 * Génère un lien de partage pour un territoire avec les filtres et stats actives
 */
export function generateTerritoireShareLink(
  type: string,
  code: string,
  filters: ShareLinkFilters,
  statsOrder?: string[],
  metaContent?: object,
  shareOptions?: ShareLinkOptions
): string {
  const baseUrl = window.location.origin
  const currentPath = `/territoire/${type}/${code}`
  const searchParams = encodeFiltersToParams(filters)
  if (statsOrder && statsOrder.length > 0) {
    searchParams.set('stats', statsOrder.join(','))
  }
  if (metaContent) {
    const metaStr = encodeMetaToBase64url(metaContent)
    if (metaStr.length > 0) {
      searchParams.set('meta', metaStr)
    }
  }
  if (shareOptions) {
    if (shareOptions.cite?.trim()) {
      const citeStr = encodeCiteToBase64url(shareOptions.cite)
      if (citeStr.length > 0) {
        searchParams.set('cite', citeStr)
      }
    }
    if (shareOptions.viewPresent) {
      searchParams.set('view', 'present')
    }
    if (shareOptions.lock) {
      searchParams.set('lock', '1')
    }
    if (shareOptions.expiresMs !== undefined) {
      searchParams.set('expires', String(shareOptions.expiresMs))
    }
    if (shareOptions.pinHash) {
      searchParams.set('pin', shareOptions.pinHash)
    }
    if (shareOptions.action) {
      searchParams.set('action', shareOptions.action)
    }
    if (shareOptions.from?.trim()) {
      const fromStr = encodeCiteToBase64url(shareOptions.from)
      if (fromStr.length > 0) {
        searchParams.set('from', fromStr)
      }
    }
  }
  const queryString = searchParams.toString()
  // Story `backlog-bandeau-4` (D4-10) : la section ouverte de l'accordéon voyage dans le fragment
  // (vide hors accordéon actif) ; jamais l'interrupteur.
  const fragment = fragmentSectionOuverte(currentPath)
  return (queryString ? `${baseUrl}${currentPath}?${queryString}` : `${baseUrl}${currentPath}`) + fragment
}

/**
 * Génère une URL d'embed pour un graphique unique, avec les filtres actifs
 */
export function generateEmbedUrl(
  type: string,
  code: string,
  statKey: string,
  filters: ShareLinkFilters
): string {
  const baseUrl = window.location.origin
  const currentPath = `/embed/${type}/${code}/${statKey}`
  const searchParams = encodeFiltersToParams(filters)
  const queryString = searchParams.toString()
  return queryString ? `${baseUrl}${currentPath}?${queryString}` : `${baseUrl}${currentPath}`
}

/**
 * Génère un lien de partage pour un écran de comparaison de territoires
 */
export function generateComparisonShareLink(
  type: string,
  codeBase: string,
  codeComparison: string | null,
  filters: ShareLinkFilters
): string {
  const baseUrl = window.location.origin
  const currentPath = `/territoire/${type}/${codeBase}/comparaison`
  const searchParams = encodeFiltersToParams(filters)
  if (codeComparison) {
    searchParams.set('compareWith', codeComparison)
  }
  const queryString = searchParams.toString()
  return queryString ? `${baseUrl}${currentPath}?${queryString}` : `${baseUrl}${currentPath}`
}

/**
 * Applique les filtres et les stats depuis les paramètres URL.
 *
 * @param setFilter - Action `setFilter` du store, typée via `SetFilterFn`
 * @param setStatsFromURL - Optionnel : restaure l'ordre `?stats=key1,key2,...`
 */
export function applyFiltersFromURL(
  setFilter: SetFilterFn,
  setStatsFromURL?: (keys: string[]) => void,
  /**
   * Story `backlog-sensibilite-11` (D11-9, AC14) : `false` quand le signal `encart` de
   * `diffusion_affichage` est coupé. Le paramètre `selectedDiffusion` est alors ignoré : aucun
   * filtre ne s'applique sans commande visible, la page s'ouvre sur « Toutes ».
   */
  { diffusionFiltrable = true }: { diffusionFiltrable?: boolean } = {},
): void {
  const urlParams = new URLSearchParams(window.location.search)

  // Restaurer les stats actives depuis ?stats=key1,key2,...
  if (setStatsFromURL) {
    const statsParam = urlParams.get('stats')
    if (statsParam) {
      const statsKeys = statsParam.split(',').map(k => k.trim()).filter(k => k.length > 0)
      if (statsKeys.length > 0) {
        setStatsFromURL(statsKeys)
      }
    }
  }

  // Params choroplèthe → filtres territoire (propagation carte → page territoire).
  // L'émetteur (Map.tsx:buildChoroplethQuery) émet la cascade complète quand un niveau est actif.
  // Précédence : si cd_ref présent, il pilote selectedEspece et écrase un éventuel selectedEspece
  // de la même URL pour éviter les conflits silencieux ; idem pour group2/ordre/famille.
  const group2Param  = urlParams.get('group2')
  const ordreParam   = urlParams.get('ordre')
  const familleParam = urlParams.get('famille')
  const cdRefParam   = urlParams.get('cd_ref')
  // Bootstrap URL → store : passer `{ force: true }` pour contourner la garde
  // `isViewLocked` (vue figée `?lock=1`). Sans cette option, l'URL `?lock=1`
  // bloquerait sa propre restauration de filtres.
  const bootstrap = { force: true }

  // Lot 1 hardening URL — sanitize cascade choroplèthe :
  // (AC1) skip 'Inconnu' (filtre silencieux à zéro résultat) ;
  // (AC3) supporter le comma-split `?ordre=A,B` → array (alignement loop générique) ;
  // (AC5) coercition `String()` sur cd_ref pour bloquer un futur producer numérique.
  const sanitizeCascadeValue = (raw: string): string | string[] | null => {
    if (raw.includes(',')) {
      const parts = raw.split(',').map(p => p.trim()).filter(p => p.length > 0 && !isUnknownTaxon(p))
      if (parts.length === 0) return null
      return parts.length === 1 ? parts[0] : parts
    }
    // Single-value : trim et empty-check (post code-review : `?ordre=%20%20%20`
    // posait un filtre = whitespace string sans cette garde).
    const trimmed = raw.trim()
    if (trimmed.length === 0 || isUnknownTaxon(trimmed)) return null
    return trimmed
  }

  const group2Value  = group2Param  ? sanitizeCascadeValue(group2Param)  : null
  const ordreValue   = ordreParam   ? sanitizeCascadeValue(ordreParam)   : null
  const familleValue = familleParam ? sanitizeCascadeValue(familleParam) : null
  // AC5 : `selectedEspece` est string | string[] — `String()` neutralise un futur producer numérique.
  const cdRefSanitized = cdRefParam ? sanitizeCascadeValue(cdRefParam) : null
  const cdRefValue: string | string[] | null = cdRefSanitized === null
    ? null
    : Array.isArray(cdRefSanitized) ? cdRefSanitized.map(String) : String(cdRefSanitized)

  if (group2Value  !== null) setFilter('selectedGroup2',  group2Value  as FilterState['selectedGroup2'],  bootstrap)
  if (ordreValue   !== null) setFilter('selectedOrdre',   ordreValue   as FilterState['selectedOrdre'],   bootstrap)
  if (familleValue !== null) setFilter('selectedFamille', familleValue as FilterState['selectedFamille'], bootstrap)
  if (cdRefValue   !== null) setFilter('selectedEspece',  cdRefValue,                                     bootstrap)

  // hasChoroplethCascade : value-based (post code-review 2026-05-02). Si un param est
  // sanitisé en null (ex. `?cd_ref=Inconnu`), il ne pose aucun filtre cascade — donc
  // pas de raison de bloquer un `selectedEspece=12345` legitime du même URL via la
  // gate ci-dessous. Sinon on cumule deux silent zeros (cascade non-posé + URL
  // bloquée), exactement ce que le hardening AC1 cherche à éviter.
  const hasChoroplethCascade = Boolean(
    group2Value !== null || ordreValue !== null || familleValue !== null || cdRefValue !== null
  )

  // Parcourir tous les paramètres URL et appliquer les filtres correspondants
  urlParams.forEach((value, key) => {
    if (
      !value
      || key === 'activeFilters'
      || key === 'stats'
      || key === 'meta'
      || key === 'cite'
      || key === 'view'
      || key === 'lock'
      || key === 'viewPresent'
      || key === 'expires'
      || key === 'pin'
      || key === 'action'
      || key === 'from'
      || key === 'group2'
      || key === 'ordre'
      || key === 'famille'
      || key === 'cd_ref'
      // Quand la cascade choroplèthe est active, ne pas laisser un selectedEspece/Group2/etc.
      // de la même URL écraser ce qu'on vient d'appliquer (cd_ref a la priorité).
      || (hasChoroplethCascade && (key === 'selectedEspece' || key === 'selectedGroup2' || key === 'selectedOrdre' || key === 'selectedFamille'))
      || !isFilterKey(key)
    ) {
      return
    }

    let filterValue: FilterValue = value as FilterValue

    // Lot 1 hardening URL (AC2) — `excludeIncompleteYear` est l'unique boolean
    // de FilterState (cf. src/types/index.ts:108). Branche AVANT le comma-split
    // (post code-review : `?excludeIncompleteYear=true,false` tombait sinon dans
    // la branche array et injectait un string array dans un boolean field).
    // Tout payload non-`true`/`false` (case-insensitive trim) est skip.
    if (key === 'excludeIncompleteYear') {
      const v = value.trim().toLowerCase()
      if (v === 'true')       filterValue = true as FilterValue
      else if (v === 'false') filterValue = false as FilterValue
      else return
    }
    // Story backlog-sensibilite-7 : une seule valeur légale, `ici`. Toute autre est écartée,
    // jamais coercée (un lien forgé ne doit pas poser un filtre que l'écran ne sait pas nommer).
    else if (key === 'selectedDiffusion') {
      if (!diffusionFiltrable || value.trim() !== 'ici') return
      filterValue = 'ici' as FilterValue
    }
    // Gérer les filtres multiples (séparés par des virgules)
    else if (value.includes(',')) {
      const parts = value.split(',')

      // Conversion spéciale pour les mois (garder en numéros pour cohérence avec le store)
      if (key === 'selectedMois') {
        const months = parts
          .map((monthNum: string) => parseInt(monthNum.trim(), 10))
          .filter((n: number) => n >= 1 && n <= 12)
        if (months.length === 0) return
        filterValue = months as FilterValue
      } else if (key === 'selectedAnnee') {
        // Les années du store sont des nombres : restaurées en chaînes, elles ne valent aucune ligne.
        const years = parts.map((y: string) => parseInt(y.trim(), 10)).filter((n: number) => Number.isInteger(n))
        if (years.length === 0) return
        filterValue = years as FilterValue
      } else {
        // Lot 1 hardening URL (AC1) — retirer le bucket 'Inconnu' du tableau
        // (jamais matché côté store, produirait un filtre silencieux à zéro résultat).
        const cleaned = parts.map(p => p.trim()).filter(p => p.length > 0 && !isUnknownTaxon(p))
        if (cleaned.length === 0) return
        filterValue = cleaned as FilterValue
      }
    }
    // Gérer les nombres
    else if (key === 'anneeDebut' || key === 'anneeFin' || key === 'selectedAnnee') {
      const parsed = parseInt(value, 10)
      if (isNaN(parsed)) return
      filterValue = parsed
    }
    // Conversion pour un seul mois (garder en numéro)
    else if (key === 'selectedMois') {
      const num = parseInt(value.trim(), 10)
      if (num < 1 || num > 12) return
      filterValue = num
    }
    // Lot 1 hardening URL (AC1) — sanitize valeur unique 'Inconnu' (toutes clés taxo).
    else if (isUnknownTaxon(value)) {
      return
    }

    // Appliquer le filtre. Cast nécessaire : le generic `K extends FilterKey` se
    // résout en `K = FilterKey` en l'absence d'inférence par clé spécifique, et
    // TypeScript exige alors `FilterState[FilterKey]` (intersection des types par
    // clé) au lieu de l'union. On encadre par le guard `isFilterKey(key)` ci-dessus.
    //
    // TODO(post-v0.1.0): refactorer en dispatcher `switch (key)` per-key pour
    // éliminer le cast widening. Décision du 2026-05-01 : defer car
    // le cast est encadré par `isFilterKey()` runtime guard (R6 AC4) — pas
    // de bug runtime, ROI faible avant freeze v0.1.0. Le refactor structurel
    // mérite sa propre story typage strict global, pas un cleanup ciblé.
    // Cf. backlog-cleanup-filter-slice-coherence AC4 (b).
    ;(setFilter as (
      k: FilterKey,
      v: FilterValue,
      opts?: { force?: boolean }
    ) => void)(key, filterValue, bootstrap)
  })
}
