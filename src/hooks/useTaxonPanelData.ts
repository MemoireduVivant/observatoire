// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook du **cadre 2** — la fiche taxon inline de l'arbre du vivant en mode Tableau
 * (story 26-12, ADR-26-13). Charge en parallèle les trois seules routes dont les blocs du
 * cadre ont besoin : `/stats/` (les 4 KPI), `/especes/` (la liste d'espèces descendantes +
 * son total) et `/statuts/` (le cube d'où se compose la « Répartition Liste rouge », story
 * `backlog-cadre-statuts-b`).
 *
 * ⚠️ **Pourquoi ce fichier existe alors que `useFicheTaxonData` fait « presque » ça.**
 * Parce que `useFicheTaxonData` sert `/taxon/[rang]/[id]` **en production** et charge, en
 * plus, la matière territoriale et trois cubes lazy dont le cadre 2 n'a que faire. Le
 * paramétrer (`options.skip`) y créerait un chemin dont l'échec est **MUET** : un bloc privé
 * de ses données rend **vide**, pas rouge — et aucun test actuel ne vérifie « tous les blocs
 * ont reçu leurs données ». Un hook neuf de ~60 lignes a une surface de régression nulle ;
 * une prop conditionnelle dans un hook de production n'en a aucune borne. Décision D10.
 *
 * Discipline **identique** à `useFicheTaxonData` sur tout le reste :
 *  - **aucune écriture ni lecture du store Zustand** (contexte de lecture isolé, Epic 8/9) —
 *    l'identité `(rang, cdRef)` arrive en argument, dérivée d'`activeNode` par le conteneur ;
 *  - `AbortController` au cleanup : quitter le mode Tableau démonte le cadre, donc annule ;
 *  - **slash final** sur les trois URLs (anti-308, INV-C) ;
 *  - refetch piloté par la SEULE identité `(rang, cdRef)`.
 *
 * ⛔ **Aucun filtre ne part d'ici** (AC-12f). Les routes taxon sont **absolues** : l'écart de
 * périmètre avec l'écran filtrant est NOMMÉ par le chip « Toutes zones · toutes périodes »
 * du conteneur, jamais résorbé en étendant les routes (ADR-26-13 : « 2 j deviennent 10 j »).
 *
 * ⛔ **`/statuts/` en particulier est appelée NUE** (story `backlog-cadre-statuts-b`, AC8). Elle
 * ACCEPTE des paramètres géo/temporels (story 17-7) — et c'est précisément pour ça qu'il faut
 * l'écrire : une URL nue est ce qui garde le SQL sur le chemin FROID VM-first
 * (`observatoire_taxon_especes`, ~70 ms sur `Aves` contre 739 ms en live). Le jour où quelqu'un
 * « passe juste les filtres », le cadre change de plan d'exécution sans qu'aucun test de rendu
 * ne bronche. C'est aussi ce que la pastille « Non filtré » du bloc PROMET au visiteur.
 */

import { useEffect, useState } from 'react'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type {
  TaxonStatsPayload,
  TaxonEspecesPayload,
  TaxonStatsKpi,
  TaxonEspeceItem,
  TaxonStatutsCubePayload,
  TaxonStatutCubeEspece,
} from '@/types/fiche-taxon'
import { avecPreviewFetch } from '@/lib/previewFetch'

export interface TaxonPanelState {
  /**
   * `/stats/` **et** `/especes/` sont-elles en vol ? ⚠️ **Sémantique STRICTEMENT celle d'avant la
   * story B** — la route de statuts n'y entre PAS (cf. `loadingStatuts` et l'en-tête).
   */
  loading: boolean
  /** `/statuts/` est-elle en vol ? Pilote le seul squelette du bloc « Répartition Liste rouge ». */
  loadingStatuts: boolean
  /**
   * ⚠️ **Un drapeau d'erreur PAR ROUTE, jamais un seul pour les deux** (AC-12h : « message
   * d'erreur **borné au bloc concerné** »). Les deux routes sont indépendantes — `/especes/`
   * peut retomber sur son fallback live et expirer pendant que `/stats/` a déjà répondu. Un
   * `error` unique ferait alors afficher « Chiffres momentanément indisponibles » AU-DESSUS de
   * chiffres qui sont arrivés intacts : le cadre mentirait exactement là où il prétend borner.
   */
  errorKpi: string | null
  errorEspeces: string | null
  errorStatuts: string | null
  /** KPI absolus du taxon (`/stats` → `payload.kpi`). `null` au repos, en vol ou en erreur. */
  kpi: TaxonStatsKpi | null
  /** Espèces descendantes (`/especes` → `payload.especes`), payload complet (pas de LIMIT). */
  especes: TaxonEspeceItem[]
  /** Total réel d'espèces présentes — `statutsAgreges.nbTotal`, comme la fiche taxon. */
  total: number
  /**
   * Cube statuts BRUT (`/statuts` → `payload.especes`) — story `backlog-cadre-statuts-b`.
   *
   * ⛔ **Servi tel quel, jamais composé ici.** `construireRepartitionLr` est une fonction de
   * COMPOSITION : elle vit dans un `useMemo` au site de rendu, comme dans le binding de fiche.
   * L'appeler dans le hook la rendrait invisible au site où le bug se produit et empêcherait
   * toute future auto-exclusion d'axe de s'y greffer.
   *
   * ⚠️ Le tableau VIDE n'est PAS une erreur : c'est ce que rend `STATUTS_CUBE_VIDE` sur une
   * instance mdv sans `taxonomie.v_bdc_status` (fallback gracieux `PG_UNDEFINED`, INV-005 —
   * la route répond 200, jamais 500). `BlocRepartitionLr` ne rend alors rien du tout (AC11).
   */
  statutsCube: TaxonStatutCubeEspece[]
}

/**
 * ⚠️ **Tableaux vides GELÉS et partagés** (correctif de revue adverse) : `{ ...REPOS }` copie la
 * RÉFÉRENCE, donc un `.sort()`/`.push()` en aval contaminerait l'état de repos de toutes les
 * instances du hook pour toute la durée de vie de la page. `freeze` en fait une `TypeError`
 * immédiate au lieu d'un bug silencieux.
 */
const AUCUNE_ESPECE = Object.freeze([]) as unknown as TaxonEspeceItem[]
const AUCUN_CUBE = Object.freeze([]) as unknown as TaxonStatutCubeEspece[]

const REPOS: TaxonPanelState = {
  loading: false,
  loadingStatuts: false,
  errorKpi: null,
  errorEspeces: null,
  errorStatuts: null,
  kpi: null,
  especes: AUCUNE_ESPECE,
  total: 0,
  statutsCube: AUCUN_CUBE,
}

/** Identité sérialisée — `null` = repos. Sert de clé de reset SYNCHRONE (voir plus bas). */
function identiteKey(rang: TaxonRangSupra | null, cdRef: number | null): string | null {
  return rang === null || cdRef === null ? null : `${rang}:${cdRef}`
}

const MSG_KPI = 'Erreur chargement des chiffres du taxon'
const MSG_ESPECES = 'Erreur chargement de la liste d’espèces'
const MSG_STATUTS = 'Erreur chargement des statuts du taxon'

export function useTaxonPanelData(
  rang: TaxonRangSupra | null,
  cdRef: number | null
): TaxonPanelState {
  const key = identiteKey(rang, cdRef)

  // ⚠️ `loading` vrai DÈS le premier rendu quand une identité est fournie (initialiseur
  // paresseux, patron `useTaxonMedia`/`useFicheTaxonData`). Sans lui, le paint qui précède
  // l'effet rendrait `{loading:false, especes:[], total:0}` ⇒ « Espèces de ce taxon (0) —
  // aucune espèce identifiée » pendant une frame : l'état vide MENT, et c'est précisément
  // ce que les squelettes existent pour éviter.
  const [state, setState] = useState<TaxonPanelState>(() => ({
    ...REPOS,
    loading: key !== null,
    loadingStatuts: key !== null,
  }))

  // ⚠️ **Reset SYNCHRONE au changement d'identité** (patron React « ajuster l'état pendant le
  // rendu »). Ici l'identité change à CHAQUE clic de nœud — contrairement à `useFicheTaxonData`,
  // qui sert une page dont l'identité ne bouge pas sans remontage. Sans ce reset, le rendu qui
  // suit le clic afficherait le NOUVEAU nom au-dessus des ANCIENS chiffres et de l'ANCIENNE
  // liste (Aves → Insecta : « Insectes » + 604 oiseaux), avant que l'effet ne repasse en
  // squelettes. Un état qui décrit un autre taxon que son titre est un mensonge, pas un délai.
  const [stateKey, setStateKey] = useState<string | null>(key)
  if (stateKey !== key) {
    setStateKey(key)
    setState({ ...REPOS, loading: key !== null, loadingStatuts: key !== null })
  }

  useEffect(() => {
    if (rang === null || cdRef === null) {
      setState(REPOS)
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    setState({ ...REPOS, loading: true, loadingStatuts: true })

    const base = `/api/taxons/${rang}/${cdRef}`

    /**
     * ⚠️ **Mise à jour PARTIELLE et FONCTIONNELLE.** Deux groupes de routes rentrent dans un
     * ordre quelconque et écrivent le même état ; un `setState(objet)` ferait de la dernière
     * arrivée l'unique vérité et effacerait le payload de l'autre.
     */
    const maj = (patch: Partial<TaxonPanelState>) => {
      if (signal.aborted) return
      setState((prev) => ({ ...prev, ...patch }))
    }

    // ── Le COUPLE préexistant : `/stats/` + `/especes/`, `allSettled`, un seul `loading`.
    //    Slash final → anti-308 (trailingSlash, INV-C). Aucune query string : routes ABSOLUES.
    //    ⚠️ `allSettled` et non `all` : une route en panne ne doit pas emporter le payload de
    //    l'autre (AC-12h, cf. commentaire de `errorKpi`/`errorEspeces`).
    const run = async () => {
      const [statsOut, especesOut] = await Promise.allSettled([
        fetch(avecPreviewFetch(`${base}/stats/`), { signal }).then(async (res) => {
          if (!res.ok) throw new Error(`stats HTTP ${res.status}`)
          return (await res.json()) as TaxonStatsPayload
        }),
        fetch(avecPreviewFetch(`${base}/especes/`), { signal }).then(async (res) => {
          if (!res.ok) throw new Error(`especes HTTP ${res.status}`)
          return (await res.json()) as TaxonEspecesPayload
        }),
      ])

      if (signal.aborted) return

      const stats = statsOut.status === 'fulfilled' ? statsOut.value : null
      const especesPayload = especesOut.status === 'fulfilled' ? especesOut.value : null

      if (statsOut.status === 'rejected') {
        console.error('Erreur chargement KPI cadre taxon inline:', statsOut.reason)
      }
      if (especesOut.status === 'rejected') {
        console.error('Erreur chargement espèces cadre taxon inline:', especesOut.reason)
      }

      maj({
        loading: false,
        errorKpi: statsOut.status === 'rejected' ? MSG_KPI : null,
        errorEspeces: especesOut.status === 'rejected' ? MSG_ESPECES : null,
        kpi: stats?.kpi ?? null,
        especes: Array.isArray(especesPayload?.especes) ? especesPayload.especes : AUCUNE_ESPECE,
        // `?? 0` et non `especes.length` : le compteur du titre est le total RÉEL de la
        // descendance ; un payload sans `statutsAgreges` (route dégradée) doit rendre 0,
        // pas un total inventé depuis la liste servie.
        total: especesPayload?.statutsAgreges?.nbTotal ?? 0,
      })
    }
    run()

    // ── La route NEUVE, en chaîne INDÉPENDANTE (correctif de revue adverse, 2026-08-06).
    //    ⛔ **Elle ne doit RIEN faire attendre au reste du cadre.** La première version la
    //    glissait dans le `Promise.allSettled` ci-dessus : les KPI et la liste d'espèces, qui
    //    existaient avant la story et n'avaient rien demandé, se mettaient alors à attendre
    //    `/statuts/` — soit ~70 ms sur le chemin froid VM-first, mais 739 ms sur `Aves` pour une
    //    instance sans `observatoire_taxon_especes`, c'est-à-dire exactement le tenant dont le
    //    bloc de statuts ne rendra de toute façon rien (cube vide, INV-005). Le bornage par
    //    route promis par AC-12h vaut pour la LATENCE autant que pour l'erreur.
    //    ⛔ URL NUE — aucun paramètre de filtre, jamais (AC8, cf. en-tête du fichier).
    fetch(avecPreviewFetch(`${base}/statuts/`), { signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`statuts HTTP ${res.status}`)
        return (await res.json()) as TaxonStatutsCubePayload
      })
      .then((payload) => {
        // ⚠️ `[]` sur un payload illisible, JAMAIS un drapeau d'erreur : le cube vide est
        // l'état NOMINAL d'une instance sans `v_bdc_status` (INV-005). Seule la panne de
        // transport (rejet, HTTP ≠ 2xx) allume `errorStatuts`.
        maj({
          loadingStatuts: false,
          errorStatuts: null,
          statutsCube: Array.isArray(payload?.especes) ? payload.especes : AUCUN_CUBE,
        })
      })
      .catch((raison) => {
        if (signal.aborted) return
        console.error('Erreur chargement statuts cadre taxon inline:', raison)
        maj({ loadingStatuts: false, errorStatuts: MSG_STATUTS, statutsCube: AUCUN_CUBE })
      })

    return () => { controller.abort() }
  }, [rang, cdRef])

  return state
}
