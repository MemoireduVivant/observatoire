// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/useAppStore'
import type { ChoroplethStyle } from '@/lib/choroplethColors'
import { CHOROPLETH_ANALYSES, type ChoroplethAnalysisId } from '@/lib/choropleth/analyses'
import { resolveChoroplethStyle, resolveOutlineWidthFactor } from '@/lib/choroplethStyle'
import {
  loadChoroplethFiltered,
  loadChoroplethStats,
  loadChoroplethUiConfig,
} from '@/lib/data/choropleth'
import { isChoroplethFiltre } from '@/lib/choroplethTaxo'
import {
  parseChoroplethUrlState,
  decideChoroplethBootstrap,
  parseChoroplethRampFromParams,
} from '@/utils/urlUtils'
import { resolveVisitorRamps } from '@/lib/choropleth/rampLibrary'
import {
  gateTerrainDefault,
  isLayerBlockVisible,
  resolveLayersConfig,
  type LayerBlockId,
} from '@/lib/layersConfig'
import { isTerrainAvailable } from '@/lib/terrainSource'
import { OPACITY_DOMAIN_ADMIN, clampOpacity, shouldSeedOpacity } from '@/lib/choroplethOpacity'

/**
 * Cycle de données du choroplèthe ACCUEIL — story backlog-choropleth-d.
 *
 * ⚠️ Ce hook DOIT être monté dans une couche TOUJOURS présente à l'accueil (`HomePageClient`),
 * PAS dans `ChoroplethSection` : cette dernière n'est montée que lorsque l'utilisateur DÉPLIE la
 * card « Couches » de la sidebar (elle était derrière un panneau à ouvrir avant la story 25-5 —
 * même conséquence, autre geste). Or l'auto-activation par défaut (D) exige que la carte se
 * peigne DÈS le chargement, sans clic — donc que le fetch de données vive hors de la section.
 * `ChoroplethSection` est de l'UI pure (contrôles + recherche), consommant l'état du store que
 * ce hook alimente.
 *
 * Il possède :
 *  1. le style de la carte (couleurs des swatches + config de peinture), servi par
 *     `/api/choropleth-ui` au bootstrap, et son RÉESSAI ;
 *  2. le BOOTSTRAP (une fois) — précédence URL > défaut admin > OFF (D2), auto-activation ;
 *  3. les deux fetch de données (non filtré / filtré 1D) qui alimentent `choroplethData`.
 *
 * Les effets 3/4 sont repris VERBATIM de l'ex-panneau du choroplèthe (aujourd'hui
 * `ChoroplethSection`, qui n'en porte plus le fetch ; cicatrices conservées : deux
 * `AbortController` distincts pour ne pas rejouer le self-abort du piège 2, reset loading au
 * cleanup pour le store Zustand persistant).
 */

/**
 * Le style servi par `/api/choropleth-ui`, indexé par le REGISTRE des analyses, ou `null` si la
 * réponse n'en porte pas (serveur d'une version antérieure à la story `backlog-admin-05`).
 *
 * ⚠️ Repassé par le résolveur, comme `layers` l'est par `resolveLayersConfig` : la route sert
 * déjà la valeur résolue, mais une réponse tronquée ou ancienne ne doit jamais faire peindre un
 * hex cassé à MapLibre (la couche disparaîtrait en silence).
 * ⚠️ Construit EN ITÉRANT le registre (story backlog-choroplethe-analyses-generiques) : une
 * analyse ajoutée demain a un style résolu sans toucher à ce hook.
 */
function styleParAnalyse(servi: unknown): Record<ChoroplethAnalysisId, ChoroplethStyle> | null {
  if (typeof servi !== 'object' || servi === null) return null
  const resolu = resolveChoroplethStyle(servi)
  return Object.fromEntries(CHOROPLETH_ANALYSES.map((a) => [a.id, resolu[a.id]])) as Record<
    ChoroplethAnalysisId,
    ChoroplethStyle
  >
}

/** Lignes des swatches de la sidebar (`ChoroplethSection`), tirées du MÊME style que la carte. */
const lignesDe = (style: Record<ChoroplethAnalysisId, ChoroplethStyle>) =>
  CHOROPLETH_ANALYSES.map((a) => ({ metric: a.id, ...style[a.id] }))

export function useChoroplethData() {
  const {
    choroplethEnabled,
    choroplethFiltre,
    choroplethMetric,
    choroplethColorConfig,
    // Story backlog-choropleth-g2 (AC2) — gate du seed d'opacité ci-dessous.
    choroplethOpacityTouched,
    activeTerritoireType,
    // Story backlog-choropleth-g1 (AC3) — jeton incrémenté par le bouton « Réessayer » de
    // la légende. Présent dans les deps des DEUX effets de fetch ci-dessous.
    choroplethReloadToken,
    setChoroplethData,
    setChoroplethLoading,
    setChoroplethError,
    setChoroplethColorConfig,
    setChoroplethOutlineWidthFactor,
    setChoroplethConfigRows,
    setChoroplethAllowedRanks,
    setChoroplethMetric,
    setChoroplethFiltre,
    setChoroplethEnabled,
    setChoroplethOpacity,
    setChoroplethRamp,
    setChoroplethRampsAllowed,
    setLayersConfig,
  } = useAppStore()

  // 2 refs distincts : un par useEffect de fetch. Partager un seul ref faisait qu'une transition
  // `choroplethFiltre` null→{…} pouvait aborter le controller du nouveau useEffect (self-abort —
  // piège 2, cicatrice conservée).
  const fetchControllerNoFilterRef = useRef<AbortController | null>(null)
  const fetchControllerFilterRef = useRef<AbortController | null>(null)
  // Bootstrap une seule fois : ne jamais écraser une interaction ultérieure de l'utilisateur.
  const bootstrappedRef = useRef(false)

  // ─── 1. Style de la carte : le RÉESSAI (story backlog-admin-05).
  // Le style arrive avec la policy, par `/api/choropleth-ui`, au bootstrap (effet 2) : un seul
  // aller-retour, et c'est la seule porte qu'un visiteur ANONYME franchit. Il vivait sur
  // `/api/admin/choropleth-config`, en 401 sans session : la carte publique peignait les rampes
  // par défaut, jamais celles du tenant, et seul l'admin connecté voyait ses couleurs.
  // ⛔ Ne jamais revenir à une route `/api/admin` depuis l'accueil public (ni 401, ni preview :
  // le middleware efface le header sur cette branche).
  //
  // Cet effet ne fetch donc QUE si le style manque alors que la carte est affichée : bootstrap
  // en échec (coupure réseau), ou bouton « Réessayer ». ⚠️ `choroplethReloadToken` dans les
  // deps, et c'est la raison d'être de l'effet : sans lui, une coupure au chargement laissait
  // `choroplethColorConfig` à `null` pour toute la session pendant que les chiffres revenaient
  // au réessai, carte et légende peintes à la rampe PAR DÉFAUT sans le moindre signal.
  // ⚠️ L'état est lu LIVE (`getState`) : une closure verrait le style d'avant le bootstrap.
  useEffect(() => {
    if (!choroplethEnabled || useAppStore.getState().choroplethColorConfig) return
    let cancelled = false
    loadChoroplethUiConfig()
      .then((data) => {
        if (cancelled) return
        // Même réponse que le bootstrap : l'épaisseur revient avec le style (backlog-admin-26),
        // posée avant le retour précoce pour qu'une réponse sans style la ramène à 1.
        setChoroplethOutlineWidthFactor(resolveOutlineWidthFactor(data))
        const style = styleParAnalyse(data?.choropleth_style)
        if (!style) return
        setChoroplethColorConfig(style)
        setChoroplethConfigRows(lignesDe(style))
      })
      .catch(() => { /* repli : rampes par défaut, le bouton « Réessayer » relancera */ })
    return () => { cancelled = true }
  }, [choroplethEnabled, choroplethReloadToken, setChoroplethColorConfig, setChoroplethConfigRows, setChoroplethOutlineWidthFactor])

  // ─── 1bis. Seed de l'opacité visiteur depuis l'opacité admin de la métrique active
  // (story backlog-choropleth-e, E4 — décision A). À l'ACTIVATION et au CHANGEMENT DE
  // MÉTRIQUE, `choroplethOpacity` (curseur visiteur backlog-c) est (re)posé sur la valeur
  // `fill_opacity` réglée par l'admin pour l'analyse courante. Le curseur visiteur reprend
  // ensuite la main : ce seed pose le POINT DE DÉPART, il ne verrouille pas (E6/D4).
  // ⚠️ `choroplethOpacity` VOLONTAIREMENT HORS des deps : un ajustement visiteur ne doit
  // pas rejouer le seed (sinon le curseur reviendrait au défaut admin à chaque cran).
  //
  // ⚠️⚠️ **Story backlog-choropleth-g2 (AC2) — CE SEED EST LE SEUL CALL-SITE QUI ÉCRIT
  // L'OPACITÉ HORS ACTION UTILISATEUR, et il l'écrasait.** Le laisser sans garde ne
  // « posait » pas le point de départ : il le REPOSAIT à chaque fois que l'identité de
  // `choroplethColorConfig` changeait — or cet objet est reconstruit par un
  // `Object.fromEntries(...)` dans le `.then()` de l'effet 1 ci-dessus, donc son identité
  // change SANS que ses valeurs changent. Le visiteur réglait 30 %, un fetch de config
  // résolvait, et le curseur remontait tout seul. C'est reproduit par le test AC2b
  // (`useChoroplethData.test.tsx`), qui était ROUGE avant cette ligne.
  //
  // ⚠️ La garde est délibérément **une règle de comportement, pas un correctif de cause**
  // (D2) : elle rend le saut impossible par TOUT chemin passant par ce seed, y compris ceux
  // qu'on n'a pas identifiés. Ne pas la remplacer par une comparaison de valeurs (« ne
  // réécris que si la valeur diffère ») : le seed d'une AUTRE métrique diffère
  // légitimement, et la protection sauterait au premier changement d'analyse.
  //
  // ⚠️ `setChoroplethOpacity` — le setter PLAT — et surtout pas `setChoroplethOpacityByUser` :
  // ce dernier armerait `choroplethOpacityTouched`, c'est-à-dire le drapeau qu'on vient de
  // lire. Le seed se verrouillerait lui-même au premier passage et le réglage admin ne
  // s'appliquerait plus jamais, sur aucune instance. Même piège que `setShow3D` (ADR-08).
  useEffect(() => {
    if (!choroplethEnabled) return
    const style = choroplethColorConfig?.[choroplethMetric]
    if (!shouldSeedOpacity({ touched: choroplethOpacityTouched, hasStyle: Boolean(style) })) return
    // ⚠️ AC4 — clampé au domaine ADMIN (plancher 0,5), jamais servi brut. Rien ne bornait
    // `style.fill_opacity` : un admin qui posait 0,2 produisait un `<input min=… value={0.2}>`,
    // c'est-à-dire un curseur affiché au plancher au-dessus d'une peinture à 0,2 — deux
    // organes qui affirment deux choses différentes. Le plancher visiteur (0) ne s'applique
    // PAS ici : il autorise un geste temporaire, pas un état de départ livré à tous.
    setChoroplethOpacity(clampOpacity(style?.fill_opacity, OPACITY_DOMAIN_ADMIN))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choroplethEnabled, choroplethMetric, choroplethColorConfig, choroplethOpacityTouched])

  // ─── 2. Bootstrap (une fois) : policy `allowed_ranks` + auto-activation par précédence (D2).
  // Précédence URL partagée > défaut admin > OFF — décidée par la fonction PURE
  // `decideChoroplethBootstrap` (testée aux 3 cas d'AC3). L'URL est lue de façon SYNCHRONE au
  // moment où le fetch résout ; une instance vierge (`choropleth_default` null) sans signal URL
  // laisse le choroplèthe OFF (comportement actuel, AC7).
  useEffect(() => {
    if (bootstrappedRef.current) return
    let cancelled = false
    const controller = new AbortController()
    loadChoroplethUiConfig(controller.signal)
      .then((data) => {
        if (cancelled || bootstrappedRef.current) return
        bootstrappedRef.current = true
        if (Array.isArray(data?.allowed_ranks)) setChoroplethAllowedRanks(data.allowed_ranks)

        // ─── Style de la carte (story backlog-admin-05), AVANT toute sortie anticipée
        // ci-dessous : la garde anti-clobber rend la main dès qu'un choroplèthe est engagé, et
        // le style doit être posé dans tous les cas.
        const style = styleParAnalyse(data?.choropleth_style)
        if (style) {
          setChoroplethColorConfig(style)
          setChoroplethConfigRows(lignesDe(style))
        }
        // ─── Épaisseur des contours (story backlog-admin-26), même endroit, même raison : elle
        // s'applique que le choroplèthe soit actif ou non (c'est la couche des zones).
        // ⚠️ Repassée par le résolveur : la réponse porte le champ à sa racine, comme la clé, et
        // un serveur antérieur qui ne le sert pas donne 1, jamais `undefined` peint par MapLibre.
        setChoroplethOutlineWidthFactor(resolveOutlineWidthFactor(data))

        // ─── Composition du panneau « Couches » (story backlog-couches-composition-admin).
        // ⚠️ `resolveLayersConfig(data?.layers)` et NON `data?.layers` brut : la route sert
        // déjà la valeur résolue, mais une réponse d'un serveur antérieur à cette story (ou
        // tronquée) n'a pas la clé — le repli doit alors être le STATU QUO, pas un panneau
        // vide. Passer par le résolveur est le seul repli qui ne mente jamais.
        const layers = resolveLayersConfig(data?.layers)
        setLayersConfig(layers)

        // ⚠️ Corollaire d'ADR-04, côté SESSION : si le bloc `choropleth` n'est pas exposé et
        // qu'un choroplèthe est DÉJÀ actif (navigation SPA, retour arrière), on l'ÉTEINT
        // (AC9). Arbitrage produit assumé : mieux vaut une carte nue qu'un visiteur coincé
        // devant une carte colorée sans aucune affordance pour l'éteindre.
        // ⚠️ Placé AVANT la garde anti-clobber ci-dessous, qui sort tôt quand le choroplèthe
        // est engagé : l'y mettre après le rendrait mort exactement dans le cas qu'il vise.
        // ⚠️ `isLayerBlockVisible` et NON `blocks.includes` : `enabled: false` laisse `blocks`
        // à son défaut (5 blocs) — l'admin n'a pas eu à vider le tableau pour masquer l'encart.
        const choroplethExpose = isLayerBlockVisible(layers, 'choropleth')
        if (!choroplethExpose && useAppStore.getState().choroplethEnabled) {
          setChoroplethEnabled(false)
        }

        // ─── Défaut tenant du toggle « Bâtiments 3D » (ADR-08).
        // ⚠️ Écriture DIRECTE via `setState`, surtout pas `setShow3D` : ce dernier arme
        // `show3DTouched`, le drapeau qu'on vient de consulter — le défaut se prendrait
        // lui-même pour une interaction utilisateur et se verrouillerait au premier passage.
        // ⚠️ `show3DTouched` protège les DEUX cas : l'utilisateur qui a décoché puis remonté
        // le panneau (le toggle ne se recoche jamais tout seul), et un futur état partagé par
        // URL, qui l'emporte toujours sur le défaut tenant.
        if (!useAppStore.getState().show3DTouched) {
          useAppStore.setState({ show3D: layers.defaults.buildings3d })
        }

        // ─── Défaut tenant du toggle « Relief 3D » (story `backlog-carte-terrain-3d`, D5/D6).
        //
        // ⚠️ **Le gate est ICI et nulle part ailleurs**, à la différence de son cousin
        // `choropleth_default` qui est gaté DANS la route. La raison est concrète : la seconde
        // condition — « cette instance a-t-elle une source d'altitude ? » — n'est **pas connue du
        // serveur** de la même manière que du client, et c'est elle qui décide si le bloc est
        // réellement exposé. Gater en deux endroits avec deux jeux de conditions ferait
        // exactement les DEUX VÉRITÉS que `suppressed` a été créé pour supprimer. Un seul
        // prédicat décide — le même que celui du rendu de la sidebar.
        //
        // ⚠️ **Sans le gate** : l'admin coche « allumé par défaut » sans cocher « visible », et
        // le visiteur reçoit une carte INCLINÉE EN RELIEF sans aucun interrupteur pour
        // l'éteindre — le pitch n'étant pas restauré (D9), il n'a même pas de geste de
        // rattrapage. Cul-de-sac complet, et l'admin ne voit pas de problème : il a deux cases
        // cochées, ça lui semble cohérent (son écran l'avertit).
        //
        // ⚠️ **Écriture DIRECTE via `setState`, surtout pas `setTerrain3D`** : ce dernier arme
        // `terrain3dTouched`, le drapeau qu'on vient de consulter — le défaut se prendrait pour
        // une interaction et se verrouillerait au premier passage, le réglage tenant ne
        // s'appliquant alors PLUS JAMAIS, sur aucune instance, sans un message d'erreur.
        const terrainSupprime: LayerBlockId[] = isTerrainAvailable(layers.relief) ? [] : ['terrain3d']
        const terrainExpose = isLayerBlockVisible(layers, 'terrain3d', terrainSupprime)
        if (!useAppStore.getState().terrain3dTouched) {
          useAppStore.setState({ terrain3d: gateTerrainDefault(layers, terrainExpose) })
        }
        // ─── Palette visiteur (story backlog-rampes-librairie-et-selecteur).
        // ⚠️ `?? null` et NON `?? []` : `null` = aucune curation ⇒ sélection par défaut
        // (7 rampes) ; `[]` = curation vide ⇒ aucun sélecteur (AC7). Coercer l'absence en
        // tableau vide couperait le sélecteur de toute instance vierge, silencieusement.
        const rampsAllowed = data?.ramps_allowed ?? null
        setChoroplethRampsAllowed(rampsAllowed)
        // ⚠️ `?ramp=` s'applique HORS de `decideChoroplethBootstrap` : une palette est une
        // PRÉSENTATION, pas une analyse — elle ne doit ni auto-activer le choroplèthe, ni
        // gagner sur le défaut tenant en matière d'analyse (cf. `hasChoroplethUrlSignal`).
        //
        // ⚠️ Second filet ICI, et le seul qui connaisse la CURATION : une rampe valide au
        // catalogue mais DÉCURÉE par le tenant depuis que le lien a été partagé est ignorée
        // (AC12). Silencieusement — jamais d'erreur ni de toast pour une couleur. Le filet
        // final reste `rampStopsFor`, qui retombe sur la rampe tenant quoi qu'il arrive.
        const proposees = resolveVisitorRamps(rampsAllowed)
        const dejaChoisie = useAppStore.getState().choroplethRamp
        if (dejaChoisie && !proposees.some((r) => r.id === dejaChoisie)) {
          // La curation s'est resserrée pendant la session (l'admin a retiré cette rampe) :
          // on retombe sur les couleurs du tenant. Sans cela, la carte continuait de peindre
          // une palette explicitement décurée, ET la galerie n'avait plus AUCUNE cellule
          // `aria-checked` — un radiogroup sans radio coché pendant que la carte, elle,
          // affichait bien quelque chose.
          setChoroplethRamp(null)
        } else if (!dejaChoisie) {
          // ⚠️ `?ramp=` ne s'applique QUE si le visiteur n'a rien choisi — même règle que la
          // garde anti-clobber ci-dessous, et pour la même raison : `bootstrappedRef` meurt au
          // remount de `HomePageClient` (nav SPA aller/retour sur `/`) alors que le store
          // SURVIT. Sans ce test, un lien `?ramp=viridis` réimposait viridis à chaque retour
          // sur l'accueil, effaçant en silence la palette que le visiteur avait choisie depuis.
          const rampUrl = parseChoroplethRampFromParams(new URLSearchParams(window.location.search))
          if (rampUrl && proposees.some((r) => r.id === rampUrl)) setChoroplethRamp(rampUrl)
        }
        // ⚠️ Ne JAMAIS écraser un choroplèthe DÉJÀ engagé. `bootstrappedRef` protège du
        // double-bootstrap DANS un montage, mais il MEURT au remount de `HomePageClient` (nav SPA
        // aller/retour sur `/`) alors que le store Zustand (singleton module) SURVIT. Sans cette
        // garde, un retour sur l'accueil rejouerait le bootstrap et écraserait le filtre choisi en
        // session — perte silencieuse. Idem pour une interaction pendant le vol du fetch (TOCTOU).
        // On lit l'état LIVE (`getState`) car la closure de cet effet `[]` capture l'état du montage.
        if (useAppStore.getState().choroplethEnabled) return
        // ⚠️ Un LIEN PARTAGÉ rallume ce que l'extinction ci-dessus vient d'éteindre — c'est le
        // trou par lequel le cul-de-sac d'ADR-04 revenait. `choroplethEnabled` part à `false`
        // (mapSlice), donc sur un chargement à froid depuis `?metric=`/`?choroRang=` la branche
        // d'extinction est un NO-OP, la garde anti-clobber laisse passer, et
        // `decideChoroplethBootstrap` auto-active sur le seul signal URL. Le gate SERVEUR de
        // `/api/choropleth-ui` ne protège que `choropleth_default`, jamais l'URL : ce n'est
        // qu'ici qu'on peut la refuser. Silencieusement — une URL périmée n'est pas une erreur.
        if (!choroplethExpose) return
        const urlState = parseChoroplethUrlState(new URLSearchParams(window.location.search))
        const decision = decideChoroplethBootstrap(urlState, data?.choropleth_default ?? null)
        if (decision) {
          setChoroplethMetric(decision.metric)
          setChoroplethFiltre(decision.filtre)
          setChoroplethEnabled(true)
        }
      })
      .catch(() => { /* fallback : store defaults (choroplèthe OFF) */ })
    return () => { cancelled = true; controller.abort() }
    // Bootstrap au montage uniquement — l'URL et le défaut ne changent pas en cours de session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── 3. Fetch choroplèthe SANS filtre (enable / changement de territoire).
  // choroplethMetric exclu des deps : les données non-filtrées contiennent les deux métriques.
  useEffect(() => {
    if (!choroplethEnabled || isChoroplethFiltre(choroplethFiltre)) return

    fetchControllerNoFilterRef.current?.abort()
    const controller = new AbortController()
    fetchControllerNoFilterRef.current = controller
    let cancelled = false

    setChoroplethLoading(true)
    setChoroplethData(null)
    setChoroplethError(null)

    loadChoroplethStats(activeTerritoireType, controller.signal)
      .then((data) => {
        if (cancelled) return
        if (!Array.isArray(data)) throw new Error('Invalid response')
        setChoroplethData(data)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof Error && err.name === 'AbortError') return
        // ⚠️ Story backlog-choropleth-g1 : le message ne dit plus « désactivez puis
        // réactivez » — cette manœuvre EFFACE le filtre du visiteur (`setChoroplethEnabled`).
        // La légende expose désormais un vrai bouton « Réessayer » (`retryChoroplethLoad`).
        setChoroplethError('Impossible de charger les données du choroplèthe.')
      })
      .finally(() => {
        if (!cancelled) setChoroplethLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
      setChoroplethLoading(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choroplethEnabled, choroplethFiltre, activeTerritoireType, choroplethReloadToken])

  // ─── 4. Fetch choroplèthe AVEC filtre 1D (enable / filtre / changement de territoire).
  // ⚠️ Piège 2 (cicatrice VIVANTE) : la transition `filtre null → {…}` bascule d'un useEffect à
  // l'autre. On CONSERVE deux `AbortController` distincts — les fusionner rejouerait le self-abort.
  useEffect(() => {
    if (!choroplethEnabled || !isChoroplethFiltre(choroplethFiltre)) return
    const filtre = choroplethFiltre

    fetchControllerFilterRef.current?.abort()
    const controller = new AbortController()
    fetchControllerFilterRef.current = controller
    let cancelled = false

    setChoroplethLoading(true)
    setChoroplethData(null)
    setChoroplethError(null)

    loadChoroplethFiltered({ type: activeTerritoireType, filtre }, controller.signal)
      .then((data) => {
        if (cancelled) return
        if (!Array.isArray(data)) throw new Error('Invalid response')
        setChoroplethData(data)
        // ⚠️ Story backlog-choropleth-g1 (AC4) — **le vrai zéro n'est PLUS une erreur.**
        // Ces trois lignes posaient « Aucune observation de « X » sur ce territoire » dans
        // `choroplethError` : un résultat parfaitement légitime (un taxon du catalogue
        // global peut n'avoir aucune observation ici) s'affichait en bandeau ROUGE, et
        // surtout `empty` devenait indistinguable d'`error` À LA SOURCE — aucun organe en
        // aval ne pouvait plus les séparer. Le vide est désormais lu dans la DONNÉE par
        // `resolveChoroplethLegendState` et verbalisé par la légende, à l'endroit exact où
        // le visiteur cherche à comprendre ce que la carte lui montre (D1).
        // ⛔ Ne pas ré-ajouter d'écriture d'absence ici : le canal `choroplethError` est
        // réservé aux ÉCHECS, et c'est ce qui rend le bouton « Réessayer » honnête.
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof Error && err.name === 'AbortError') return
        setChoroplethError('Impossible de charger les données filtrées.')
      })
      .finally(() => {
        if (!cancelled) setChoroplethLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
      setChoroplethLoading(false)
    }
  }, [
    choroplethEnabled,
    choroplethFiltre,
    activeTerritoireType,
    // ⚠️ Le jeton doit être dans les deps des DEUX effets. Ne le câbler que sur le fetch
    // non filtré rendrait le bouton « Réessayer » inerte exactement quand un filtre est
    // actif — c'est-à-dire dans le cas le plus fréquent d'un écran vide.
    choroplethReloadToken,
    setChoroplethData, setChoroplethLoading, setChoroplethError,
  ])
}
