// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Hook du **cadre 2 en mode espèce** — le pendant strict de `useTaxonPanelData` au grain
 * espèce (story `backlog-cadre-2`, T5). Deux routes : `/api/especes/{cdRef}/stats/` (dont on
 * ne consomme que `kpi`) et `/api/especes/{cdRef}/identite/` (dont on ne consomme que
 * `statuts`).
 *
 * ⚠️ **Pourquoi UN hook frère, et non un paramètre de `useFicheEspeceData`** (D10 de 26-12,
 * réaffirmée par la story). `useFicheEspeceData` sert `/espece/[cd_ref]` **en production** et
 * charge en plus `/observations` — c'est-à-dire le gros dataset grain-ligne dont le cadre 2
 * n'a rigoureusement aucun usage. L'y court-circuiter par une option créerait un chemin dont
 * l'échec est **MUET** : un bloc privé de ses données rend *vide*, pas *rouge*, et aucun test
 * ne vérifie « tous les blocs ont reçu leurs données ». Un hook neuf de ~50 lignes a une
 * surface de régression nulle ; une prop conditionnelle dans un hook de production n'en a
 * aucune borne.
 *
 * ⚠️ **DEUX blocs à données depuis `backlog-cadre-statuts-b`, donc UN drapeau PAR ROUTE.** La
 * version d'origine n'en portait qu'un et disait pourquoi : « le jour où un second bloc à
 * données entrerait ici, il faudrait *rouvrir le cadrage des six blocs*, pas ajouter un
 * `Promise.allSettled` en douce ». Ce cadrage a été rouvert, et c'est la story B — le bloc
 * « Détail des statuts » est le **cinquième des six**, pas un septième. La règle du jumeau
 * taxon s'applique donc mot pour mot (AC-12h) : `/stats/` et `/identite/` sont
 * **indépendantes**, un drapeau unique ferait afficher « Chiffres momentanément
 * indisponibles » AU-DESSUS de chiffres arrivés intacts.
 *
 * ⛔ **Et le raisonnement vaut POUR `loading` AUTANT QUE POUR `error`** (correctif de revue
 * adverse, 2026-08-06). La première version bornait les erreurs par route et gardait un
 * `Promise.allSettled` — donc un `loading` UNIQUE, qui ne retombe qu'une fois les DEUX routes
 * rentrées. Le bloc KPI, qui existait avant la story et n'avait rien demandé, se mettait ainsi
 * à attendre `/identite` : régression de latence pure, invisible en test et payée à chaque clic
 * d'espèce. Les deux routes sont donc **deux chaînes indépendantes**, chacune pilotant son
 * drapeau de chargement et son drapeau d'erreur ; `loading` retrouve exactement la sémantique
 * qu'il avait avant la story (« `/stats` est en vol »). ⚠️ Corollaire d'écriture : les deux
 * chaînes écrivent le MÊME état en concurrence ⇒ `setState` **fonctionnel** obligatoire, jamais
 * un objet complet, sinon la plus lente efface le résultat de la plus rapide.
 *
 * ⚠️ **Second `fetch`, JAMAIS un élargissement de `/stats`.** `/stats` sert aussi la fiche
 * espèce, qui reçoit **déjà** ces lignes par `/identite` : l'élargir ferait payer la même
 * donnée deux fois sur la surface la plus chaude, au bénéfice d'une seule surface froide.
 * Arbitrage tranché le 2026-08-06, après comptage des consommateurs.
 *
 * Discipline **identique** à `useTaxonPanelData` sur tout le reste :
 *  - **aucune écriture ni lecture du store Zustand** (contexte de lecture isolé, Epic 8/9) —
 *    l'identité `cdRef` arrive en argument, dérivée d'`activeNode` par le conteneur ;
 *  - `AbortController` au cleanup (AC-B9 : quitter le mode Tableau démonte le cadre, donc
 *    annule les requêtes en vol) ;
 *  - **slash final** sur l'URL (anti-308, INV-C) ;
 *  - **reset SYNCHRONE** au changement d'identité (voir plus bas) ;
 *  - refetch piloté par la SEULE identité `cdRef`.
 *
 * ⛔ **Aucun filtre ne part d'ici** (clause locale 3 du cadrage). La route espèce ACCEPTE des
 * paramètres de filtre (`parseGeoFilterParams`) : une URL nue rend l'agrégat **absolu**, et
 * c'est exactement ce qu'on veut. L'écart de périmètre avec l'écran filtrant est assumé et
 * documenté dans `CadreTaxonInline` — il n'est plus *nommé* à l'écran depuis D4.
 */

import { useEffect, useState } from 'react'
import type {
  EspeceStatsPayload,
  EspeceStatsKpi,
  EspeceIdentitePayload,
  EspeceStatutBdc,
} from '@/types/fiche-espece'
import { avecPreviewFetch } from '@/lib/previewFetch'

export interface EspecePanelState {
  /**
   * `/stats/` est-elle en vol ? ⚠️ **Sémantique STRICTEMENT celle d'avant la story B** : le bloc
   * KPI ne doit pas se mettre à attendre la route de statuts (cf. en-tête du fichier).
   */
  loading: boolean
  /** `/identite/` est-elle en vol ? Pilote le seul squelette du bloc « Détail des statuts ». */
  loadingStatuts: boolean
  /**
   * ⚠️ **Un drapeau d'erreur PAR ROUTE, jamais un seul pour les deux** (AC-12h, repris du
   * jumeau taxon) : `/stats/` et `/identite/` sont indépendantes, l'une peut répondre pendant
   * que l'autre échoue. Un drapeau unique ferait mentir le cadre là où il prétend borner.
   */
  errorKpi: string | null
  errorStatuts: string | null
  /** KPI absolus de l'espèce (`/stats` → `payload.kpi`). `null` au repos, en vol, en erreur. */
  kpi: EspeceStatsKpi | null
  /**
   * Lignes brutes de `taxonomie.v_bdc_status` (`/identite` → `payload.statuts`). **Jamais
   * composées ici** : `construireBlocStatuts` est une fonction de composition, elle vit au site
   * de rendu (cf. la même règle sur `construireRepartitionLr` dans le jumeau taxon).
   *
   * ⚠️ Le tableau VIDE est le cas MAJORITAIRE, pas un état d'erreur : 72,5 % des 9 549 espèces
   * du catalogue d'une base réelle ne portent aucune ligne LR / protection / ZNIEFF (mesuré 2026-08-06).
   * Un payload illisible retombe donc ici aussi sur `[]` — le bloc n'est pas rendu, ce que le
   * visiteur voit déjà trois fois sur quatre. C'est l'inverse de la règle `kpi` ci-dessous, où
   * l'absence n'a AUCUN état légitime et doit donc rougir.
   */
  statuts: EspeceStatutBdc[]
}

/**
 * ⚠️ **Le tableau vide est GELÉ, et il est partagé par tous les états de repos** (correctif de
 * revue adverse). `{ ...REPOS }` copie la RÉFÉRENCE : sans `freeze`, un `.sort()` ou un `.push()`
 * en aval — l'accident classique sur une liste de statuts qu'on veut trier par gravité —
 * contaminerait l'état de repos de toutes les instances du hook, pour toute la durée de vie de
 * la page. `freeze` transforme ce bug silencieux en `TypeError` immédiate.
 */
const AUCUN_STATUT = Object.freeze([]) as unknown as EspeceStatutBdc[]

const REPOS: EspecePanelState = {
  loading: false,
  loadingStatuts: false,
  errorKpi: null,
  errorStatuts: null,
  kpi: null,
  statuts: AUCUN_STATUT,
}

const MSG_KPI = 'Erreur chargement des chiffres de l’espèce'
const MSG_STATUTS = 'Erreur chargement des statuts de l’espèce'

/**
 * Identité sérialisée — `null` = repos. **Clé de reset synchrone, et garde `NaN`** (correctif
 * de code-review) : le jumeau `useTaxonPanelData` compare une CHAÎNE (`identiteKey`), ce hook
 * comparait le nombre nu. Or `NaN !== NaN` est toujours vrai ⇒ `setState` à chaque rendu ⇒
 * *« Too many re-renders »*, page blanche. Inatteignable depuis `Zone5Especes` aujourd'hui,
 * mais le hook est exporté et sa seule garde documentée était `cdRef !== null`.
 * ⚠️ `0` n'est PAS filtré ici : c'est un `cd_ref` invalide, il doit produire un 404 visible
 * (« Chiffres momentanément indisponibles ») et non un cadre muet.
 */
function identiteKey(cdRef: number | null): string | null {
  return cdRef === null || !Number.isFinite(cdRef) ? null : String(cdRef)
}

export function useEspecePanelData(cdRef: number | null): EspecePanelState {
  const key = identiteKey(cdRef)
  // ⚠️ `loading` vrai DÈS le premier rendu quand une identité est fournie (initialiseur
  // paresseux, patron `useTaxonMedia`/`useTaxonPanelData`). Sans lui, le paint qui précède
  // l'effet rendrait `{loading:false, kpi:null}` ⇒ le bloc KPI disparaîtrait une frame avant
  // de réapparaître : un saut de layout, pas un chargement.
  const [state, setState] = useState<EspecePanelState>(() => ({
    ...REPOS,
    loading: key !== null,
    loadingStatuts: key !== null,
  }))

  // ⚠️ **Reset SYNCHRONE au changement d'identité** (patron React « ajuster l'état pendant le
  // rendu »). L'identité change à CHAQUE clic d'espèce dans la colonne de droite : sans ce
  // reset, le rendu qui suit le clic afficherait le NOUVEAU nom au-dessus des ANCIENS chiffres,
  // avant que l'effet ne repasse en squelette. Un état qui décrit une autre espèce que son
  // titre est un mensonge, pas un délai.
  const [stateKey, setStateKey] = useState<string | null>(key)
  if (stateKey !== key) {
    setStateKey(key)
    setState({ ...REPOS, loading: key !== null, loadingStatuts: key !== null })
  }

  useEffect(() => {
    if (key === null) {
      setState(REPOS)
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    setState({ ...REPOS, loading: true, loadingStatuts: true })

    /**
     * ⚠️ **Mise à jour PARTIELLE et FONCTIONNELLE** — les deux chaînes rentrent dans un ordre
     * quelconque et écrivent le même état. Un `setState(objet)` ferait de la dernière arrivée
     * l'unique vérité : la route lente effacerait le payload de la rapide, et le symptôme
     * (« les KPI ont clignoté puis disparu ») ne désignerait aucun coupable.
     */
    const maj = (patch: Partial<EspecePanelState>) => {
      if (signal.aborted) return
      setState((prev) => ({ ...prev, ...patch }))
    }

    const base = `/api/especes/${key}`

    // ── `/stats/` → les 4 cartes KPI. Slash final (anti-308, INV-C), aucune query string :
    //    agrégats ABSOLUS. Cette chaîne, et elle seule, pilote `loading`.
    fetch(avecPreviewFetch(`${base}/stats/`), { signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`stats HTTP ${res.status}`)
        return (await res.json()) as EspeceStatsPayload
      })
      .then((payload) => {
        // ⚠️ **Un `200` sans `kpi` est une ERREUR, pas un état vide** (correctif de code-review).
        // Écrire `kpi: payload?.kpi ?? null` rendait `{loading:false, errorKpi:null, kpi:null}` —
        // un état atteignable SANS erreur (corps tronqué, proxy/CDN interposé, route dégradée) sur
        // lequel le bloc KPI du cadre 2 ne rend NI squelette, NI message, NI cartes : un conteneur
        // vide et muet, sous un `aDonnees` qui affirme le contraire. Un bloc privé de ses données
        // doit rendre ROUGE, jamais vide (même doctrine que D10 : « son échec serait MUET »).
        const kpi = payload?.kpi ?? null
        if (kpi === null) {
          console.error('Payload /stats sans `kpi` (cadre espèce inline):', payload)
        }
        maj({ loading: false, kpi, errorKpi: kpi === null ? MSG_KPI : null })
      })
      .catch((raison) => {
        if (signal.aborted) return
        console.error('Erreur chargement KPI cadre espèce inline:', raison)
        maj({ loading: false, kpi: null, errorKpi: MSG_KPI })
      })

    // ── `/identite/` → les lignes de `v_bdc_status`. Pilote `loadingStatuts` seul.
    fetch(avecPreviewFetch(`${base}/identite/`), { signal })
      .then(async (res) => {
        // ⛔ **Un `404` n'est PAS une panne, et le peindre en rouge serait un mensonge
        // PERMANENT** (correctif de revue adverse). La route rend `404` dès que
        // `taxonomie.taxref` n'a pas de ligne pour ce `cd_ref` — un catalogue en retard d'un
        // refresh, un `cd_ref` devenu synonyme après un import TaxRef. Le bloc afficherait alors
        // « Statuts **momentanément** indisponibles » à chaque visite, pour toujours, sur un
        // taxon qui n'a simplement aucun statut à montrer. Même arbitrage que le `200` sans
        // tableau ci-dessous : seule la panne de TRANSPORT allume le drapeau.
        if (res.status === 404) return null
        if (!res.ok) throw new Error(`identite HTTP ${res.status}`)
        return (await res.json()) as EspeceIdentitePayload
      })
      .then((payload) => {
        // ⚠️ **Ici c'est l'INVERSE de `kpi`, délibérément** : un `/identite` à `200` sans tableau
        // `statuts` retombe sur `[]`, jamais sur une erreur. Le vide est l'état NOMINAL de trois
        // espèces sur quatre — le peindre en rouge apprendrait au visiteur à ignorer le message,
        // et le lui apprendrait sur le cas courant. Même arbitrage que `especes` dans le jumeau
        // taxon.
        maj({
          loadingStatuts: false,
          errorStatuts: null,
          statuts: Array.isArray(payload?.statuts) ? payload.statuts : AUCUN_STATUT,
        })
      })
      .catch((raison) => {
        if (signal.aborted) return
        console.error('Erreur chargement statuts cadre espèce inline:', raison)
        maj({ loadingStatuts: false, errorStatuts: MSG_STATUTS, statuts: AUCUN_STATUT })
      })

    return () => { controller.abort() }
  }, [key])

  return state
}
