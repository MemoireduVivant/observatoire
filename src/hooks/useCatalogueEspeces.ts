// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook — charge le catalogue d'espèces global **une seule fois** au montage et
 * expose un faceting 100 % client-side.
 *
 * Story 10-5 (architecture §AD4 store/hook + §AD5 hook). Pattern emprunté à
 * `useFicheEspeceData` (`useEffect` + `AbortController` + `useState`).
 *
 * ⚠️ Frontière données (AD4) : le catalogue (~9,5k) vit ICI (état local), **JAMAIS**
 * dans `store.speciesData/communeData` (propriété territoire → zéro pollution). Ce
 * hook n'importe NI n'écrit le store Zustand global ; l'état de filtrage (chips)
 * est porté par `filtersSlice` et câblé en 10-8. Le faceting (filtre en mémoire)
 * réutilise `isValueInFilter` de `filterHelpers` — pas de refetch.
 *
 * ⚠️ **Dédoublonnage module-level (backlog-fiches-cache-24h-dedup-catalogue,
 * 2026-08-27)** : ce hook est monté simultanément par 3 composants de `/especes`
 * (`EspecesPageClient`, `FiltresTaxoDropdowns`, `Zone5Especes`) — 3 instances
 * indépendantes de ce hook, donc 3 `useEffect` indépendants. Sans partage, chaque
 * montage déclenche son propre `fetch('/api/especes/catalogue/')`, soit
 * jusqu'à 3× le transfert pour un seul atterrissage sur la page.
 *
 * ⚠️ **Le chiffre de 398 Ko qui figurait ici était PÉRIMÉ, pas faux à l'origine** (corrigé par
 * la story B2, AC20) : il datait de l'écriture de la dédup, avant l'enrichissement `lr_*`. Mesuré
 * sur une base réelle le 2026-09-16, la route rendait **5 076 100 octets décodés** et **≈ 367 Ko transférés**
 * (zstd-3) — soit, à trois montages, près de 15 Mo à parser. ⛔ La conclusion de la dédup ne
 * bouge pas d'un pouce (trois montages restent trois fois trop) ; c'est la phrase qui était
 * fausse, pas le raisonnement.
 *
 * ⭐ **Chiffre COURANT, story B4 (`backlog-perf-catalogue-coupe-verticale`, 2026-09-19)** : la
 * route sert désormais une **forme compacte** (dictionnaire de 912 lignées taxonomiques + lignes
 * positionnelles) — **878 251 octets décodés** (− 82,6 %) et **245 517 en zstd-3** (− 37,5 %).
 * ⚠️ Le tenant sert donc ~245 Ko, pas ~367. La dédup reste tout aussi nécessaire : trois montages
 * restent trois fois trop, et le `JSON.parse` du navigateur est payé trois fois.
 * ⚠️ Ce hook n'a rien à faire de la forme compacte : `loadCatalogueEspeces` la traduit, et le
 * type `EspeceCatalogue` n'a pas changé (D2). `acquireCatalogueRequest`
 * ci-dessous fait partager une **unique promesse en vol** (variable de module, pas
 * `useState`) entre tous les montages concurrents — respecte la frontière AD4
 * ci-dessus (aucune écriture Zustand). La dédup ne vaut que pour la fenêtre où la
 * requête est **en vol** : `sharedCatalogueRequest` est libéré dès que la promesse
 * se résout (succès ou échec), donc pas de cache de données résolues ici — seulement
 * un anti-doublon de requêtes concurrentes.
 */
import { useCallback, useEffect, useState } from 'react'
import { loadCatalogueAccueil, type CatalogueAccueil } from '@/utils/csvLoader'
import { isValueInFilter } from '@/utils/filterHelpers'
import { previewCourant } from '@/lib/previewFetch'
import type { EspeceCatalogue, LibellesPorteesLr } from '@/types/espece-catalogue'
import { PORTEES_LR_ACCUEIL, type PorteeLrAccueil } from '@/lib/especes/filtresAccueilUrl'
import { especeRetenueLr, especeRetenueRegl, type FiltreLr } from '@/lib/especes/filtresStatutsAccueil'
import { especeRetenueRaccourcis, filtreRaccourcisActif, type FiltreRaccourcis } from '@/lib/especes/raccourcisAccueil'

interface SharedCatalogueRequest {
  promise: Promise<CatalogueAccueil>
  controller: AbortController
  refCount: number
  /**
   * Le preview sous lequel cette requête a été ÉMISE (BAS-2, D7/AC9). Un montage survenant
   * sous une autre valeur ne rejoint pas la requête en vol : il en ouvre une nouvelle.
   */
  preview: string | null
}

/** Variable de module (PAS Zustand) : une seule requête catalogue en vol, partagée
 * par tous les montages concurrents du hook. Cf. note AD4 ci-dessus. */
let sharedCatalogueRequest: SharedCatalogueRequest | null = null

/** Rejoint la requête catalogue en vol (la crée si aucune n'est en cours). */
function acquireCatalogueRequest(): SharedCatalogueRequest {
  // ⛔ **Le partage s'arrête à la frontière du preview** — story BAS-2, décision D7 (AC9).
  //
  // L'autre cache module du lot (`orgName`) est purement et simplement CONTOURNÉ sous
  // preview (`statutsCache` l'était aussi, parti avec `/api/data/statuts`) : ce sont des
  // caches de RÉSULTATS, de durée de vie longue (`_cachedOrgName` n'est jamais invalidé), et y laisser une réponse prévisualisée est
  // la faute que `CACHE_PREVIEW_PRIVE` existe pour empêcher.
  //
  // ⚠️ **Celui-ci est d'une autre nature, et le contourner de la même façon serait payer une
  // régression pour zéro correction.** Ce n'est pas un cache de résultats : `sharedCatalogueRequest`
  // est libéré dès que la promesse se résout, et ses trois adhérents (`EspecesPageClient`,
  // `FiltresTaxoDropdowns`, `Zone5Especes`) sont montés dans le MÊME rendu de la MÊME page, donc
  // sous la même valeur publiée. Le supprimer sous preview rendrait 3 × 245 Ko au lieu d'un (B4 ; 3 × 398 Ko à l'écriture de cette note) — sur
  // `/especes`, c'est-à-dire précisément la surface de démonstration la plus dense du produit.
  //
  // ⇒ La propriété que D7 protège (deux previews ⇒ deux résultats, jamais l'un servi pour
  // l'autre) est tenue par la frontière ci-dessous ; le seul cas qu'elle ferme est le
  // **changement de preview pendant que la requête est en vol**, que le producteur de liens de
  // BAS-4 rendra ordinaire. Sans preview, le comportement est byte-identique à avant (AC10).
  const preview = previewCourant()
  if (sharedCatalogueRequest && sharedCatalogueRequest.preview !== preview) {
    sharedCatalogueRequest = null
  }
  if (!sharedCatalogueRequest) {
    const controller = new AbortController()
    const promise = loadCatalogueAccueil(controller.signal).finally(() => {
      // Résolue (succès ou échec) → la dédup ne porte que sur le vol, pas sur le résultat.
      if (sharedCatalogueRequest?.promise === promise) sharedCatalogueRequest = null
    })
    sharedCatalogueRequest = { promise, controller, refCount: 0, preview }
  }
  sharedCatalogueRequest.refCount++
  return sharedCatalogueRequest
}

/** Quitte la requête partagée ; abort le fetch réseau seulement quand le DERNIER
 * consommateur encore monté se démonte avant résolution. */
function releaseCatalogueRequest(request: SharedCatalogueRequest): void {
  request.refCount--
  if (request.refCount <= 0 && sharedCatalogueRequest === request) {
    request.controller.abort()
    sharedCatalogueRequest = null
  }
}

/**
 * Sous-ensemble taxo de `FilterState` consommé par le faceting. Toutes les
 * valeurs sont `string | string[] | null` (cf. contrat `filterHelpers`). Une clé
 * `null` / `[]` ne filtre pas (passe-tout).
 */
export interface CatalogueTaxoFilters {
  selectedRegne?: string | string[] | null
  selectedPhylum?: string | string[] | null
  selectedClasse?: string | string[] | null
  selectedOrdre?: string | string[] | null
  selectedFamille?: string | string[] | null
  selectedGroup2?: string | string[] | null
  /*
   * Story `backlog-filtres-especes-5` : Liste rouge (portée, région, catégories) et statut
   * réglementaire. Le nom du type est resté « taxo » pour ne pas déplacer ses gardes ; il porte
   * désormais tout ce que filtre l'accueil, et c'est ce qui fait réagir la liste, les KPI et les
   * comptes des champs sans un site de plus (AC10).
   */
  selectedRedListCategory?: string | string[] | null
  selectedLrPortee?: string | null
  selectedLrRegion?: string | null
  selectedStatutReglementaire?: string | string[] | null
  /**
   * Story `backlog-filtres-especes-12` : les raccourcis qui sont un filtre nommé (Patrimoniales,
   * Exotiques envahissantes, Non revues, Nouvelles), seuils d'années compris. « En ce moment »
   * n'en est pas : il pose un mois (surcouche, story 7).
   */
  selectedRaccourcisEspeces?: FiltreRaccourcis | null
}

/**
 * Les filtres du store (`FilterState`, ou tout objet qui porte ces clés) que facette le catalogue
 * de l'accueil, sans les clés étrangères. ⛔ SITE UNIQUE de cette projection :
 * la page, la liste et les champs la lisent ici. Trois copies à la main (l'état d'avant la story 5)
 * auraient laissé la liste filtrer sur la Liste rouge et les KPI l'ignorer, sans un bruit.
 */
export function filtresCatalogueDepuisStore(filters: CatalogueTaxoFilters): CatalogueTaxoFilters {
  return {
    selectedRegne: filters.selectedRegne,
    selectedPhylum: filters.selectedPhylum,
    selectedClasse: filters.selectedClasse,
    selectedOrdre: filters.selectedOrdre,
    selectedFamille: filters.selectedFamille,
    selectedGroup2: filters.selectedGroup2,
    selectedRedListCategory: filters.selectedRedListCategory,
    selectedLrPortee: filters.selectedLrPortee,
    selectedLrRegion: filters.selectedLrRegion,
    selectedStatutReglementaire: filters.selectedStatutReglementaire,
    selectedRaccourcisEspeces: filters.selectedRaccourcisEspeces,
  }
}

function enListe(v: string | string[] | null | undefined): string[] {
  if (v === null || v === undefined) return []
  return Array.isArray(v) ? v : [v]
}

/**
 * Le filtre Liste rouge actif, ou `null` : il faut une portée connue ET au moins une catégorie.
 * Une portée seule est un choix d'affichage du contrôle, pas un filtre.
 */
export function filtreLrActif(filters: CatalogueTaxoFilters): FiltreLr | null {
  const portee = PORTEES_LR_ACCUEIL.find((p) => p === filters.selectedLrPortee) as PorteeLrAccueil | undefined
  const categories = enListe(filters.selectedRedListCategory)
  if (!portee || categories.length === 0) return null
  return { portee, region: portee === 'regionale' ? (filters.selectedLrRegion ?? null) : null, categories }
}

/** Les valeurs réglementaires cochées (OU). `[]` : pas de filtre. */
export function filtreReglActif(filters: CatalogueTaxoFilters): string[] {
  return enListe(filters.selectedStatutReglementaire)
}

/** `true` si la facette est active (valeur non vide), `false` si passe-tout (null/[]).
 * Type-guard : narrow `filterValue` à `string | string[]` quand actif. */
function isFilterActive(
  filterValue: string | string[] | null | undefined
): filterValue is string | string[] {
  if (filterValue === null || filterValue === undefined) return false
  if (Array.isArray(filterValue)) return filterValue.length > 0
  return true
}

/** `true` si le filtre est vide (passe-tout) OU si la valeur de l'espèce matche. */
function matchFilter(
  filterValue: string | string[] | null | undefined,
  value: string | null
): boolean {
  if (!isFilterActive(filterValue)) return true
  return isValueInFilter(filterValue, value ?? '')
}

/**
 * Filtre le catalogue selon l'état de filtrage (intersection AND des facettes actives : rangs,
 * Liste rouge, réglementaire). Fonction pure, testable hors React, réutilisable côté zones.
 */
export function facetCatalogue(
  catalogue: EspeceCatalogue[],
  filters: CatalogueTaxoFilters
): EspeceCatalogue[] {
  const {
    selectedRegne,
    selectedPhylum,
    selectedClasse,
    selectedOrdre,
    selectedFamille,
    selectedGroup2,
  } = filters

  const lr = filtreLrActif(filters)
  const regl = filtreReglActif(filters)
  const raccourcis = filtreRaccourcisActif(filters.selectedRaccourcisEspeces)

  // Fast-path : aucune facette active → catalogue intégral (référence inchangée).
  const hasAny =
    isFilterActive(selectedRegne) ||
    isFilterActive(selectedPhylum) ||
    isFilterActive(selectedClasse) ||
    isFilterActive(selectedOrdre) ||
    isFilterActive(selectedFamille) ||
    isFilterActive(selectedGroup2) ||
    lr !== null ||
    regl.length > 0 ||
    raccourcis !== null
  if (!hasAny) return catalogue

  return catalogue.filter(
    (e) =>
      matchFilter(selectedRegne, e.regne) &&
      matchFilter(selectedPhylum, e.phylum) &&
      matchFilter(selectedClasse, e.classe) &&
      matchFilter(selectedOrdre, e.ordre) &&
      matchFilter(selectedFamille, e.famille) &&
      matchFilter(selectedGroup2, e.group2_inpn) &&
      (lr === null || especeRetenueLr(e, lr)) &&
      especeRetenueRegl(e, regl) &&
      especeRetenueRaccourcis(e, raccourcis)
  )
}

export interface UseCatalogueEspecesState {
  /** Catalogue global complet (non filtré). */
  catalogue: EspeceCatalogue[]
  loading: boolean
  error: string | null
  /** Faceting client-side : applique l'état de filtrage taxo, sans refetch. */
  facet: (filters: CatalogueTaxoFilters) => EspeceCatalogue[]
  /** Noms de lieux des portées Liste rouge (story `backlog-lr-regionale-noms-de-lieux`). `null` : libellés génériques. */
  libellesLr: LibellesPorteesLr | null
}

export function useCatalogueEspeces(): UseCatalogueEspecesState {
  const [catalogue, setCatalogue] = useState<EspeceCatalogue[]>([])
  const [libellesLr, setLibellesLr] = useState<LibellesPorteesLr | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    setLoading(true)
    setError(null)

    const request = acquireCatalogueRequest()

    request.promise
      .then((data) => {
        if (cancelled) return
        setCatalogue(data.especes)
        setLibellesLr(data.libellesLr)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        if ((err as { name?: string } | null)?.name === 'AbortError') return
        console.error('Erreur chargement catalogue espèces:', err)
        setError('Erreur chargement du catalogue')
        setLoading(false)
      })

    return () => {
      cancelled = true
      releaseCatalogueRequest(request)
    }
  }, [])

  const facet = useCallback(
    (filters: CatalogueTaxoFilters) => facetCatalogue(catalogue, filters),
    [catalogue]
  )

  return { catalogue, loading, error, facet, libellesLr }
}
