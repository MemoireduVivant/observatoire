// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hooks — **la surcouche des comptes de l'accueil Espèce** sous filtre d'années, de mois ou de
 * lieux (story `backlog-filtres-especes-7-surcouche-observations`).
 *
 * `useSurcoucheObservations(filtres)` interroge `POST /api/especes/surcouche` ; `useCatalogueObservations()`
 * compose le catalogue (`useCatalogueEspeces`) et cette surcouche en un **catalogue sous
 * observation**, celui que lisent la liste, les cards, les KPI et les comptes des champs.
 *
 * Patron de `useFicheStatsRefetch` (anti-rebond 300 ms, `AbortController`) et de
 * `useCatalogueEspeces` (requête en vol PARTAGÉE au niveau du module) :
 *  - **AC3** : aucune requête tant qu'aucun axe d'observation n'est posé (`corpsSurcouche` nul) ;
 *  - **AC4, une requête par état** : la clé est le corps NORMALISÉ (ordre des mois et des lieux
 *    indifférent). Les montages concurrents de la page (liste ×2, champs de filtre, KPI) rejoignent
 *    la même requête en vol ; une rafale de changements n'en émet qu'une, après 300 ms de calme ;
 *    un état quitté abandonne sa requête, annulée (`abort`) quand son dernier montage la quitte ;
 *  - un **cache de résultats borné** (8 états) rend instantané le retour à un état déjà vu ;
 *    il est cloisonné par preview (D7 de BAS-2) : la clé porte la valeur publiée ;
 *  - **AC7** : pendant le calcul, l'état rend la DERNIÈRE réponse affichée, que la page atténue ;
 *  - **AC8** : un échec est un état nommé (`indisponible`, `delai`, `reseau`), jamais un catalogue
 *    non filtré présenté comme filtré.
 *
 * ⚠️ Frontière données (AD4, comme le catalogue) : la surcouche vit ICI, jamais dans le store
 * Zustand. Le store ne porte que les FILTRES (`selectedObservationEspeces`), que ce hook lit.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { avecPreviewFetch, previewCourant } from '@/lib/previewFetch'
import { useAppStore } from '@/store/useAppStore'
import { useCatalogueEspeces } from '@/hooks/useCatalogueEspeces'
import {
  appliquerSurcouche,
  cleSurcouche,
  corpsSurcouche,
  filtresObservationDepuisStore,
  lireReponseSurcouche,
  type CorpsSurcouche,
  type FiltresObservation,
  type ReponseSurcouche,
} from '@/lib/especes/surcoucheObservations'
import type { EspeceCatalogue, LibellesPorteesLr } from '@/types/espece-catalogue'

export const DEBOUNCE_SURCOUCHE_MS = 300
const URL_SURCOUCHE = '/api/especes/surcouche/'
/** États gardés en cache : de quoi revenir sur ses pas sans payer une requête. */
const CACHE_MAX = 8

export type MotifEchecSurcouche = 'indisponible' | 'delai' | 'reseau'

export type EtatSurcouche =
  /** Aucun filtre d'observation : le catalogue s'affiche tel quel (AC3). */
  | { statut: 'inactif' }
  /** Calcul en cours ; `precedente` = la dernière réponse affichée, ou `null` (AC7). */
  | { statut: 'chargement'; precedente: ReponseSurcouche | null }
  | { statut: 'pret'; reponse: ReponseSurcouche }
  /** Filtre d'observation NON appliqué (AC8). */
  | { statut: 'erreur'; motif: MotifEchecSurcouche }

const INACTIF: EtatSurcouche = Object.freeze({ statut: 'inactif' })

class EchecSurcouche extends Error {
  constructor(readonly motif: MotifEchecSurcouche) {
    super(`surcouche: ${motif}`)
  }
}

// ─── Requêtes partagées (module) ─────────────────────────────────────────────

interface RequetePartagee {
  promise: Promise<ReponseSurcouche>
  controller: AbortController
  refCount: number
}

/** Requêtes en vol, par clé (preview + corps normalisé). Libérées dès leur résolution. */
const enVol = new Map<string, RequetePartagee>()
/** Résultats, par clé ; l'ordre d'insertion sert d'ordre d'ancienneté (le plus ancien sort). */
const resultats = new Map<string, ReponseSurcouche>()

function cleModule(cle: string): string {
  return `${previewCourant() ?? ''}|${cle}`
}

function memoriser(cle: string, reponse: ReponseSurcouche): void {
  resultats.delete(cle)
  resultats.set(cle, reponse)
  while (resultats.size > CACHE_MAX) {
    const plusAncienne = resultats.keys().next().value
    if (plusAncienne === undefined) break
    resultats.delete(plusAncienne)
  }
}

async function interroger(corps: CorpsSurcouche, signal: AbortSignal): Promise<ReponseSurcouche> {
  let res: Response
  try {
    res = await fetch(avecPreviewFetch(URL_SURCOUCHE), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      signal,
    })
  } catch (err) {
    if ((err as { name?: string } | null)?.name === 'AbortError') throw err
    throw new EchecSurcouche('reseau')
  }
  if (!res.ok) {
    let motif: MotifEchecSurcouche = 'reseau'
    try {
      const corpsErreur = (await res.json()) as { erreur?: unknown }
      if (corpsErreur.erreur === 'indisponible' || corpsErreur.erreur === 'delai') motif = corpsErreur.erreur
    } catch {
      // Corps illisible : l'échec reste nommé, le motif générique.
    }
    throw new EchecSurcouche(motif)
  }
  const reponse = lireReponseSurcouche(await res.json())
  if (reponse === null) throw new EchecSurcouche('reseau')
  return reponse
}

function rejoindre(cle: string, corps: CorpsSurcouche): RequetePartagee {
  let req = enVol.get(cle)
  if (!req) {
    const controller = new AbortController()
    const promise = interroger(corps, controller.signal)
      .then((reponse) => {
        memoriser(cle, reponse)
        return reponse
      })
      .finally(() => {
        if (enVol.get(cle)?.promise === promise) enVol.delete(cle)
      })
    req = { promise, controller, refCount: 0 }
    enVol.set(cle, req)
  }
  req.refCount++
  return req
}

/** Quitte une requête partagée ; l'annule quand plus aucun montage ne l'attend. */
function quitter(cle: string, req: RequetePartagee): void {
  req.refCount--
  if (req.refCount <= 0 && enVol.get(cle) === req) {
    req.controller.abort()
    enVol.delete(cle)
  }
}

/** Tests seulement : vide les requêtes et le cache du module. */
export function __viderSurcouche(): void {
  for (const req of enVol.values()) req.controller.abort()
  enVol.clear()
  resultats.clear()
}

// ─── Hook de la surcouche ────────────────────────────────────────────────────

export function useSurcoucheObservations(filtres: FiltresObservation): EtatSurcouche {
  const corps = useMemo(() => corpsSurcouche(filtres), [filtres])
  // La clé, une chaîne : deux objets de filtres équivalents ne relancent rien.
  const cle = cleSurcouche(corps)
  /**
   * L'état de la DERNIÈRE clé traitée par l'effet, et la dernière réponse AFFICHÉE (`derniere`) :
   * ce que l'écran garde, atténué, pendant le calcul suivant (AC7). Retirer le filtre l'oublie :
   * l'écran montrait alors le catalogue, ce n'est plus un « état précédent » filtré.
   */
  const [suivi, setSuivi] = useState<{ cle: string | null; etat: EtatSurcouche; derniere: ReponseSurcouche | null }>({
    cle: null,
    etat: INACTIF,
    derniere: null,
  })
  const corpsRef = useRef(corps)
  corpsRef.current = corps

  useEffect(() => {
    if (cle === null || corpsRef.current === null) {
      setSuivi({ cle: null, etat: INACTIF, derniere: null })
      return
    }
    const cleM = cleModule(cle)
    const enCache = resultats.get(cleM)
    if (enCache) {
      setSuivi({ cle, etat: { statut: 'pret', reponse: enCache }, derniere: enCache })
      return
    }
    setSuivi((s) => ({ cle, etat: { statut: 'chargement', precedente: s.derniere }, derniere: s.derniere }))
    const corpsCourant = corpsRef.current
    let annule = false
    let req: RequetePartagee | null = null
    const minuterie = setTimeout(() => {
      req = rejoindre(cleM, corpsCourant)
      req.promise
        .then((reponse) => {
          if (!annule) setSuivi({ cle, etat: { statut: 'pret', reponse }, derniere: reponse })
        })
        .catch((err: unknown) => {
          if (annule || (err as { name?: string } | null)?.name === 'AbortError') return
          const motif = err instanceof EchecSurcouche ? err.motif : 'reseau'
          // L'écran montre alors le catalogue, signalé non filtré : plus d'état précédent filtré.
          setSuivi({ cle, etat: { statut: 'erreur', motif }, derniere: null })
        })
    }, DEBOUNCE_SURCOUCHE_MS)
    return () => {
      annule = true
      clearTimeout(minuterie)
      if (req) quitter(cleM, req)
    }
  }, [cle])

  // Entre un changement de filtre et le passage de l'effet, l'état suivi est celui de l'ancienne
  // clé : il ne doit jamais être rendu pour la nouvelle (un rendu « inactif » sous un filtre posé
  // montrerait le catalogue comme s'il n'y avait pas de filtre).
  if (cle === null) return INACTIF
  if (suivi.cle === cle) return suivi.etat
  const enCache = resultats.get(cleModule(cle))
  return enCache ? { statut: 'pret', reponse: enCache } : { statut: 'chargement', precedente: suivi.derniere }
}

// ─── Le catalogue sous observation ───────────────────────────────────────────

/**
 * Mémo de MODULE à une entrée, même raison que `facetPartage` (`catalogueDerivation.ts`) : les
 * montages de la page lisent le même catalogue (même référence, issue de la même requête
 * partagée) et la même réponse ; le premier calcule, les suivants lisent. Clé = les deux
 * RÉFÉRENCES, jamais une longueur ni un hachage.
 */
let memo: { catalogue: readonly EspeceCatalogue[]; reponse: ReponseSurcouche; resultat: EspeceCatalogue[] } | null = null

export function surcouchePartagee(catalogue: EspeceCatalogue[], reponse: ReponseSurcouche): EspeceCatalogue[] {
  if (memo && memo.catalogue === catalogue && memo.reponse === reponse) return memo.resultat
  const resultat = appliquerSurcouche(catalogue, reponse)
  memo = { catalogue, reponse, resultat }
  return resultat
}

export interface UseCatalogueObservationsState {
  /** Le catalogue servi, ENTIER : domaines des filtres, valeur unique (F11), arbre, tris offerts. */
  catalogue: EspeceCatalogue[]
  /**
   * Le catalogue sous filtre d'observation : les espèces présentes et LEURS comptes (AC5). Égal à
   * `catalogue` (même référence) sans filtre d'observation, et en cas d'échec (AC8, le filtre est
   * alors signalé comme non appliqué). Pendant un premier calcul, `catalogue` aussi : `comptesFiltres`
   * est faux et l'écran ne présente pas ces comptes comme filtrés.
   */
  catalogueObs: EspeceCatalogue[]
  loading: boolean
  error: string | null
  surcouche: EtatSurcouche
  /** Un filtre d'observation est posé (AC3). */
  filtreObservation: boolean
  /**
   * Les comptes de `catalogueObs` sont ceux d'un filtre d'observation (le courant, ou pendant un
   * calcul le précédent, AC7). Faux sans filtre, pendant un premier calcul et en échec.
   */
  comptesFiltres: boolean
  /** Calcul en cours : l'écran atténue ce qu'il montre et l'indique (AC7). */
  enCalcul: boolean
  /** Les comptes affichés sont des sommes de plusieurs lieux : la mention est due (AC2). */
  sommeLieux: boolean
  /** Noms de lieux des portées Liste rouge, passés tels quels (story `backlog-lr-regionale-noms-de-lieux`). */
  libellesLr: LibellesPorteesLr | null
}

/**
 * Le catalogue de l'accueil Espèce, sous les filtres d'observation du store. ⛔ Tout consommateur
 * qui AFFICHE un compte lit `catalogueObs` ; tout consommateur qui calcule un DOMAINE (valeurs
 * proposées, filtre à valeur unique, structure de l'arbre) lit `catalogue`.
 *
 * Seul appelant de `useCatalogueEspeces()` (garde `surcoucheCablage.test.ts`) : un composant qui
 * lirait le catalogue brut afficherait, sous « mai 2020 », des totaux toutes périodes sans un bruit.
 */
// INV-010 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-010
// @invariant-unchanged:INV-010 : les noms de lieux passent à côté, aucun compte n'en dépend.
export function useCatalogueObservations(): UseCatalogueObservationsState {
  const { catalogue, loading, error, libellesLr } = useCatalogueEspeces()
  const obs = useAppStore((s) => s.filters.selectedObservationEspeces)
  const filtres = useMemo(() => filtresObservationDepuisStore(obs), [obs])
  const surcouche = useSurcoucheObservations(filtres)

  const reponse =
    surcouche.statut === 'pret' ? surcouche.reponse : surcouche.statut === 'chargement' ? surcouche.precedente : null
  const catalogueObs = useMemo(
    () => (reponse && !loading && !error ? surcouchePartagee(catalogue, reponse) : catalogue),
    [catalogue, reponse, loading, error]
  )
  return {
    catalogue,
    catalogueObs,
    loading,
    error,
    surcouche,
    filtreObservation: surcouche.statut !== 'inactif',
    comptesFiltres: reponse !== null,
    enCalcul: surcouche.statut === 'chargement',
    sommeLieux: reponse?.somme_lieux ?? false,
    libellesLr: libellesLr ?? null,
  }
}
