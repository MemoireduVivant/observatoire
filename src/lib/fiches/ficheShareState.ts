// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sérialiseur + parseur d'ÉTAT COMPLET de la fiche explorable (Epic 17, story 17-7 — T1,
 * D-DURC.1/3). « Partager exactement sa vue » : état de filtre fiche + ordre des stats
 * ⇄ `URLSearchParams`.
 *
 * FOYER UNIQUE (AC-7.4) : RÉUTILISE le sérialiseur/parseur temporel de la carte 17-6
 * (`serializeGeoFilters` / `parseGeoFilterSearchParams` — `mois`/`annee_min`/`annee_max`/
 * `annees`) et l'ÉTEND aux axes propres à la fiche (`lieu`/`taxo`/`lr`/`regl`) + `?stats=`.
 * Il n'y a PAS de 2ᵉ sérialiseur temporel.
 *
 * DIVERGENCE ASSUMÉE vs territoire (D-DURC.3) : ce module n'importe et n'appelle JAMAIS
 * `encodeFiltersToParams`/`applyFiltersFromURL` de `src/utils/urlUtils.ts` (axes
 * `taxo`/`lr`/`regl` inexistants côté territoire ; store factory isolé vs singleton
 * `useAppStore`, interdiction AD1/CS4). On MIRROIR le principe `?stats=key1,key2` + les
 * noms de params partagés (`mois`/`annee_*`/`annees`), sans réutiliser le code territoire.
 *
 * PUR (zéro I/O, zéro React, zéro store) — testable hors React, importable au montage du
 * provider client. État vide ⇒ `URLSearchParams` VIDE ⇒ URL canonique nue (AC-7.1,
 * non-régression du `generateFicheShareLink` stateless V1).
 *
 * ANTI-VIDE A5 (AC-7.3) : le parseur ne VALIDE PAS le domaine de l'axe `taxo` (les `rows`
 * ne sont pas chargées au montage) — un `?taxo=<hors-domaine>` est désérialisé tel quel ;
 * c'est l'invariant `reduceSingle` (DANS le réducteur, story 17-1/17-5) qui le neutralise
 * à la 1ʳᵉ interaction, et la Phase 1 (UNION lieu/mois/année) garde TOUJOURS la page
 * non vide. `?taxo=` (vide) ⇒ axe OMIS (défaut « tout »).
 */
import type { FicheFilterState, FicheContext } from './types'
import { isTaxoFilterCol } from './types'
import { EMPTY_FICHE_FILTERS } from './filterEngine'
import {
  serializeGeoFilters,
  parseGeoFilterSearchParams,
} from './geoFilterParams'
import { availableContextsForKey } from '@/lib/visu/toggleableVisu'
import { MAX_CODES_LIEU, MAX_VALEURS_PAR_CLE, TYPES_LIEU_ACCUEIL } from '@/lib/especes/filtresAccueilUrl'
// Story `backlog-statuts-s2` — l'axe `listeRouge` porte des clés d'identité ; leur
// canonisation vit dans le module pur de S1, jamais ici.
import {
  cleStatutFiltrable,
  parseStatutFiltrable,
  estCleSansStatutLr,
  CLE_SANS_STATUT_LR,
} from '@/lib/statutsNomenclature'

/**
 * Clé de statut CANONISÉE, ou `null` si la chaîne n'en est pas une (lien forgé/tronqué) **ou si
 * elle nomme une portée**.
 *
 * ⚠️ **Le refus des clés à portée est DATÉ, pas définitif** (`backlog-statuts-s2`, option B) :
 * le moteur, le matcher et la sérialisation savent les traiter, mais **aucune surface de
 * sélection ne sait les représenter** tant que S3/S4 n'ont pas livré les blocs par portée. Une
 * clé `'LRR|INSEER32|VU'` entrée par l'URL laissait l'option « VU » du dropdown **non cochée**
 * alors que le filtre était actif ; la re-cliquer ajoutait `'VU'` **à côté** au lieu de la
 * retirer (la primitive de toggle compare des chaînes) ⇒ deux pastilles quasi identiques pour
 * un filtre qu'aucun geste du contrôle ne défait. N'admettre que ce qu'une surface sait rendre
 * ET défaire est la même règle que le rejet du syntaxiquement faux, un cran plus haut.
 * ⛔ À lever en S3/S4, dans le geste qui produit les premières clés portées.
 */
function cleStatutFiltrableOuNull(brut: string): string | null {
  const s = parseStatutFiltrable(brut)
  if (s === null) return null
  if (s.cd_type_statut !== null || s.cd_sig !== null) return null
  return cleStatutFiltrable(s)
}

/** Résultat du parsing d'une URL de partage fiche. */
export interface FicheShareState {
  /** Sous-ensemble de `FicheFilterState` à injecter en état initial du store (T2). */
  filters: Partial<FicheFilterState>
  /** Ordre/visibilité des stats (`?stats=`) — vide ⇒ pas de restauration de l'ordre. */
  statsOrder: string[]
}

/** Normalise une valeur d'axe (scalaire | tableau | null) en tableau de chaînes. */
function toStringArray(v: string | string[] | null | undefined): string[] {
  if (v == null) return []
  return (Array.isArray(v) ? v : [v]).map((s) => String(s)).filter((s) => s !== '')
}

/** Découpe un CSV de chaînes en filtrant les vides (parseur sûr — lien forgé, AC-7.14). */
function parseCsvStrings(raw: string | null): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

// ─── Sérialisation (état fiche → URLSearchParams) ───────────────────────────

/**
 * Encode l'état COMPLET de la fiche (filtres + ordre des stats) en `URLSearchParams`.
 * Chaque axe non contraint est OMIS (état vide ⇒ params vides ⇒ URL canonique, AC-7.1).
 *
 * Réutilise `serializeGeoFilters` pour `mois`/`annee_min`/`annee_max`/`annees` (foyer
 * temporel 17-6) puis ajoute `lieu`/`taxo`/`lr`/`regl`/`stats`.
 */
export function serializeFicheShareState(
  filters: FicheFilterState,
  statsOrder: readonly string[] = [],
): URLSearchParams {
  // Base temporelle (mois/annee_min/annee_max/annees) — FOYER UNIQUE 17-6 (AC-7.4).
  const params = serializeGeoFilters(filters)

  // lieu (geographic, CSV de code_zone) + son type (story `backlog-filtres-especes-8`, AC2) : même
  // grammaire que l'accueil Espèce et que le re-fetch stats. Sans type dans l'état, aucun
  // `type_lieu` : le lien se relit comme avant la story.
  const lieu = toStringArray(filters.geographic)
  if (lieu.length > 0) {
    params.set('lieu', lieu.join(','))
    if (filters.typeLieu) params.set('type_lieu', filters.typeLieu)
  }

  // taxo (axe single — forme array 1-élément ; on encode le scalaire), et la colonne qu'il vise
  // (story `backlog-filtres-especes-11-heritage-fiche` : un ordre hérité sous une classe). Même nom
  // que le re-fetch des stats ; jamais de colonne sans valeur.
  const taxo = toStringArray(filters.taxo)
  if (taxo.length > 0) {
    params.set('taxo', taxo[0])
    if (filters.taxoCol) params.set('taxo_col', filters.taxoCol)
  }

  // groupe (`group2_inpn`, CSV multi), même grammaire que le re-fetch des stats (story 11).
  const groupe = toStringArray(filters.groupe)
  if (groupe.length > 0) params.set('groupe', groupe.join(','))

  // lr (listeRouge, CSV multi).
  const lr = toStringArray(filters.listeRouge)
  if (lr.length > 0) params.set('lr', lr.join(','))

  // regl (statutReglementaire, CSV multi).
  const regl = toStringArray(filters.statutReglementaire)
  if (regl.length > 0) params.set('regl', regl.join(','))

  // ?stats= (ordre d'affichage = ordre de clic, miroir territoire).
  if (statsOrder.length > 0) params.set('stats', statsOrder.join(','))

  return params
}

// ─── Parsing (URLSearchParams → état fiche) ─────────────────────────────────

/**
 * Parse une chaîne de recherche (`window.location.search` ou `URLSearchParams`) en
 * `FicheShareState`. Tous les nombres sont BORNÉS (mois 1-12, années plausibles, CSV
 * filtrés des non-numériques) — aucune confiance dans l'entrée (lien forgé, AC-7.14).
 *
 * Un axe absent/vide est OMIS du `Partial<FicheFilterState>` (pas de clé `=> undefined`),
 * pour que l'injection au store ne pose QUE ce qui est réellement contraint.
 */
export function parseFicheShareState(search: string | URLSearchParams): FicheShareState {
  const sp = typeof search === 'string' ? new URLSearchParams(search) : search

  // Base temporelle bornée (FOYER UNIQUE 17-6).
  const geo = parseGeoFilterSearchParams(sp)

  const filters: Partial<FicheFilterState> = {}

  // temporal (mois) — scalaire si 1 valeur, tableau si plusieurs (parité forme store).
  if (geo.mois.length === 1) filters.temporal = geo.mois[0]
  else if (geo.mois.length > 1) filters.temporal = geo.mois

  // annee (borne de cadrage) — posée ssi au moins une borne contrainte.
  if (geo.anneeMin !== null || geo.anneeMax !== null) {
    filters.annee = { min: geo.anneeMin, max: geo.anneeMax }
  }

  // selectedAnnees (set cliqué).
  if (geo.annees.length > 0) filters.selectedAnnees = geo.annees

  // lieu (geographic) + type (story `backlog-filtres-especes-8-lieu-pluriel-fiche`, AC1/AC2) :
  //  - lien TYPÉ (`type_lieu` connu) : TOUS les codes, un seul type. Sous plusieurs lieux, la fiche
  //    somme les zones (Q3 option A, tranchée sur la mesure de la story 0,
  //    même forme que la surcouche de l'accueil) et le DIT (`MENTION_SOMME_LIEUX`) ;
  //  - lien SANS type (d'avant la story) ou type hors liste : lu COMME AVANT, le premier code seul
  //    (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D2) : sans type, deux codes
  //    peuvent appartenir à deux types et viser deux VM.
  // Codes dédoublonnés, au plus `MAX_CODES_LIEU` (plafond partagé avec l'accueil, AC7).
  const lieu = [...new Set(parseCsvStrings(sp.get('lieu')))].slice(0, MAX_CODES_LIEU)
  const typeLieu = sp.get('type_lieu')?.trim() ?? ''
  if (lieu.length > 0) {
    if ((TYPES_LIEU_ACCUEIL as readonly string[]).includes(typeLieu)) {
      filters.geographic = lieu.length === 1 ? lieu[0] : lieu
      filters.typeLieu = typeLieu
    } else {
      filters.geographic = lieu[0]
    }
  }

  // taxo (single, forme array 1-élément — AC-9.4 / mode-agnostique). Vide ⇒ omis (A5).
  const taxoRaw = sp.get('taxo')?.trim()
  if (taxoRaw) {
    filters.taxo = [taxoRaw]
    // Colonne visée (story 11) : liste blanche, et seulement avec une valeur. Hors liste, la valeur
    // reste sur le sous-niveau immédiat, comme un lien d'avant la story.
    const col = sp.get('taxo_col')?.trim() ?? ''
    if (isTaxoFilterCol(col)) filters.taxoCol = col
  }

  // groupe (multi, story 11) : dédoublonné, borné comme les valeurs libres de l'accueil.
  const groupe = [...new Set(parseCsvStrings(sp.get('groupe')))].slice(0, MAX_VALEURS_PAR_CLE)
  if (groupe.length > 0) filters.groupe = groupe

  // listeRouge (multi) — toujours tableau (OR intra-axe).
  //
  // ⚠️ Story `backlog-statuts-s2` — les valeurs sont des CLÉS D'IDENTITÉ, donc **normalisées et
  // validées** ici, au seul point où une valeur non fabriquée par le code entre dans l'état.
  // Deux raisons, et aucune n'est cosmétique :
  //   1. CANONISATION — `'|  |vu'` et `'VU'` désignent le même filtre. Laisser deux formes
  //      coexister casserait le toggle-off (re-cliquer la valeur ne la retirerait pas, puisque
  //      la primitive compare des chaînes) : filtre posé, impossible à enlever.
  //   2. REJET DU SYNTAXIQUEMENT FAUX — un lien tronqué ou forgé (`'a|b'`, `'a|b|c|d'`)
  //      installerait un filtre qui ne matche rien : **zéro espèce, sans un mot**. C'est
  //      exactement le mode de panne que la story invoque pour tenir `rq_statut` hors de l'URL.
  // ⛔ On ne valide PAS la catégorie elle-même : les codes dépendent du référentiel du tenant
  // (une base belge en porte qu'une base française ignore). Whitelister ici viderait l'observatoire d'un
  // autre tenant, en silence — la faute inverse, plus grave.
  const lr = parseCsvStrings(sp.get('lr'))
    .map((v) => (estCleSansStatutLr(v) ? CLE_SANS_STATUT_LR : cleStatutFiltrableOuNull(v)))
    .filter((v): v is string => v !== null)
  if (lr.length > 0) filters.listeRouge = lr

  // statutReglementaire (multi).
  const regl = parseCsvStrings(sp.get('regl'))
  if (regl.length > 0) filters.statutReglementaire = regl

  // Périmètre de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`) : `sse=1`,
  // lu par le parseur partagé. Posé ssi présent ; sa DISPONIBILITÉ (fiche espèce qui a des
  // sous-espèces) est tranchée au montage par `buildFicheRestoreOptions`, qui connaît le contexte.
  if (geo.sousEspeces) filters.perimetreEspece = 'avec_sous_especes'

  // ?stats= — ordre des stats (CSV de clés registre).
  const statsOrder = parseCsvStrings(sp.get('stats'))

  return { filters, statsOrder }
}

/** `true` si la chaîne de recherche ne porte AUCUN état fiche restaurable (URL nue). */
export function isFicheShareSearchEmpty(search: string | URLSearchParams): boolean {
  const { filters, statsOrder } = parseFicheShareState(search)
  return Object.keys(filters).length === 0 && statsOrder.length === 0
}

// ─── Restauration au montage (URL → options de store, story 17-7 T2) ─────────

/**
 * Options d'init du store factory fiche dérivées d'une URL de partage (AC-7.2).
 * Chaque champ n'est posé QUE si l'URL le contraint réellement — un champ absent
 * laisse le seed registre/admin s'appliquer (non-régression).
 */
export interface FicheRestoreOptions {
  /** État de filtre COMPLET (forme explicite) — posé ssi l'URL porte ≥1 axe. */
  filters?: FicheFilterState
  /** Ordre des stats restauré (`?stats=`) — posé ssi l'URL porte `?stats=`. */
  statsOrder?: string[]
  /** Visibilité dérivée de `?stats=` (les clés restaurées = visibles). */
  visibleStats?: Record<string, boolean>
  /** `true` ssi `?stats=` était présent ⇒ le store naît `statsDirty` (re-partage encode l'ordre). */
  statsDirty?: boolean
}

/**
 * Calcule les `CreateFicheStoreOptions` partiels à injecter au montage depuis
 * `window.location.search` (story 17-7, T2). PUR (la lecture de `window` reste au
 * call-site provider). Règles :
 *  - aucun axe d'URL ⇒ `filters` ABSENT (le défaut admin année s'applique, AC2/AC3
 *    via `resolveInitialFicheFilters`) ; ≥1 axe ⇒ état EXPLICITE complet (le défaut
 *    admin est ignoré — la vue partagée fait foi) ;
 *  - `?stats=` absent ⇒ `statsOrder`/`visibleStats` ABSENTS (seed registre conservé) ;
 *    présent ⇒ ordre restauré + visibilité = exactement ces clés (sémantique `?stats=`).
 *
 * GARDE URL PAR CONTEXTE (story 18-2, AC1/AC3) : quand `context` est fourni
 * (`'espece'`/`'taxon'`, connu seulement du provider/Content), le `statsOrder`
 * restauré est filtré aux clés VALIDES dans ce contexte — `availableContextsForKey(k)`
 * (résolveur capability UNIQUE, `@/lib/visu/toggleableVisu`) doit inclure `context`.
 * Une URL forgée `?stats=sunburstTaxo` sur une fiche espèce se restaure SANS cette clé
 * (drop gracieux : pas d'erreur, pas de chip fantôme), l'ordre des clés valides étant
 * préservé. `context` absent (tests / échappatoire) ⇒ AUCUN filtrage (rétrocompat dure).
 * `visibleStats`/`statsDirty` sont dérivés du `statsOrder` FILTRÉ. Cf. verdict 18-0
 * (`18-0-matrice-couverture-filtres-fiche.md`).
 */
export function buildFicheRestoreOptions(
  search: string | URLSearchParams,
  context?: FicheContext,
  opts: {
    /**
     * Le choix « avec ses sous-espèces » existe-t-il sur CETTE fiche ? (story
     * `backlog-fiche-espece-perimetre-sous-especes`, AC4). `true` seulement sur une fiche espèce
     * dont l'identité déclare au moins une sous-espèce observée. Absent/`false` ⇒ un `sse=1` d'URL
     * est IGNORÉ : sur une fiche sans sous-espèce (ou de sous-espèce, ou taxon), sa pastille
     * annoncerait un périmètre que rien ne sert.
     */
    perimetreEspeceDisponible?: boolean
  } = {},
): FicheRestoreOptions {
  const parsed = parseFicheShareState(search)
  const { statsOrder } = parsed
  const filters = { ...parsed.filters }
  if (!(context === 'espece' && opts.perimetreEspeceDisponible === true)) delete filters.perimetreEspece
  const out: FicheRestoreOptions = {}

  if (Object.keys(filters).length > 0) {
    // État EXPLICITE : Partial fusionné sur l'état non contraint → forme complète.
    out.filters = { ...EMPTY_FICHE_FILTERS, ...filters }
  }
  // Drop par contexte (18-2) : sans `context`, l'ordre est conservé tel quel (rétrocompat).
  // Dédoublonné : un lien `?stats=a,a,b` ne doit pas rendre deux fois `a`.
  const uniqueOrder = Array.from(new Set(statsOrder))
  const restoredOrder = context
    ? uniqueOrder.filter((k) => availableContextsForKey(k).includes(context))
    : uniqueOrder
  if (restoredOrder.length > 0) {
    out.statsOrder = restoredOrder
    out.visibleStats = Object.fromEntries(restoredOrder.map((k) => [k, true]))
    out.statsDirty = true
  }
  return out
}

/**
 * Réconcilie un ordre de stats RESTAURÉ (`?stats=`) avec l'ordre COMPOSÉ par le flux
 * taxon (story 17-7, T2). Le corps taxon recompose `statsOrder` UNE fois à l'arrivée des
 * cubes (`composeStats`) — cette recomposition écraserait l'ordre restauré. On HONORE
 * donc l'ordre de partage : les clés restaurées encore présentes dans l'ensemble composé
 * passent en TÊTE (ordre du lien), suivies des clés composées restantes (clés résolues
 * nouvelles). `restored` vide ⇒ ordre composé VERBATIM (non-régression exacte).
 *
 * Divergence taxon assumée (vs espèce) : la VISIBILITÉ taxon reste pilotée par le compose
 * (catalogue résolu complet) ; seul l'ORDRE honore `?stats=` (l'espèce, elle, restaure
 * ordre ET visibilité, faute de compose).
 */
export function reconcileStatsOrder(
  restored: readonly string[],
  composed: readonly string[],
): string[] {
  if (restored.length === 0) return [...composed]
  const composedSet = new Set(composed)
  const restoredKept = restored.filter((k) => composedSet.has(k))
  const restoredSet = new Set(restoredKept)
  const rest = composed.filter((k) => !restoredSet.has(k))
  return [...restoredKept, ...rest]
}
