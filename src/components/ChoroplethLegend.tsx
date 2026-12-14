// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useRef } from 'react'
import type * as maplibregl from 'maplibre-gl'
import { AlertTriangle, EyeOff, Info, ZoomOut } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { formatNombreCompact } from '@/utils/formatters'
import { CHOROPLETH_RAMPS, choroplethClasses, type ChoroplethStyle } from '@/lib/choroplethColors'
import { getAnalyse, type ChoroplethAnalysisId } from '@/lib/choropleth/analyses'
import { effectiveRampId, rampStopsFor } from '@/lib/choropleth/rampLibrary'
import { resolveChoroplethLegendState } from '@/lib/choroplethLegendState'
import { CHOROPLETH_FIT_MAX_ZOOM } from '@/lib/choroplethConstants'
import { isOpacityMasked } from '@/lib/choroplethOpacity'
import { useChoroplethZoomMasked } from '@/hooks/useChoroplethZoomMasked'
import { useMapPitched } from '@/hooks/useMapPitched'
import { POSITION_LEGENDE_CHOROPLETHE } from '@/lib/carte/positionBasDeCarte'
import { libelleFiltreChoroplethe } from '@/lib/choroplethNoms'

function niceMax(rawMax: number): number {
  if (rawMax <= 0) return 10
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)))
  return Math.ceil(rawMax / magnitude) * magnitude
}

interface ChoroplethLegendProps {
  /**
   * Ref MapLibre — sert UNIQUEMENT à savoir si le zoom a franchi le seuil (AC6).
   * Optionnelle : la légende est rendue sans props par `a11y-sweep.test.tsx`, et une carte
   * absente doit simplement rendre le masquage par le zoom inatteignable, jamais planter.
   */
  mapRef?: React.RefObject<maplibregl.Map | null>
  /**
   * La carte est-elle chargée ? La ref est encore `null` au premier rendu et **une ref ne
   * déclenche aucun re-render** : sans ce drapeau, l'abonnement au zoom ne serait jamais posé.
   */
  mapReady?: boolean
  /**
   * La carte a-t-elle refusé de peindre la couche ? (story
   * `backlog-choropleth-h-cycle-de-vie-couche`, AC1.)
   *
   * ⚠️ **Ce câblage était nommément laissé à `-h` par `-g1`** (« cette story ne FUSIONNE pas
   * les deux gardes — ce serait toucher au cycle de vie de la couche »), et il n'est pas un
   * confort : sans lui, AC1 remplace un mensonge par un autre. La carte cesse d'affirmer
   * « zéro observation partout » — et la légende, qui ne lit que le store, continue d'afficher
   * tranquillement des seuils quantiles au-dessus d'une carte que plus rien ne peint. C'est
   * *littéralement* la capture d'écran à l'origine du lot, avec le gris en moins.
   *
   * ⚠️ Se combine avec la sélection de territoire (`selectedCommune`/`selectedZone`) : ce sont
   * **deux raisons différentes** de ne rien peindre, et la légende n'a pas à les distinguer —
   * dans les deux cas elle se tait. La distinction, elle, vit dans le `console.warn` d'AC6.
   *
   * ⚠️ Volontairement **absent du chemin `loading`** côté `Map.tsx` : `paintSuppressed` est
   * évalué AVANT `loading` dans le réducteur, donc le lever pendant un chargement
   * remplacerait le squelette par du silence.
   */
  paintBlocked?: boolean
  /**
   * La carte peint-elle au moins une zone en gris d'absence (`aDesZonesGrises`) ? Faux par
   * défaut : sans cette information, la légende tait la mention plutôt que de décrire une
   * couleur qui n'est peut-être nulle part à l'écran.
   */
  zonesGrises?: boolean
}

/**
 * Légende du choroplèthe — story `backlog-choropleth-g1-legende-dit-vrai`.
 *
 * ⚠️ **Ce composant ne DÉCIDE plus rien : il REND un état** (AC1). Toute la logique vit dans
 * `resolveChoroplethLegendState` (module pur, testé sur la table complète des croisements).
 * Rouvrir ici un `if (choroplethLoading)` rétablirait deux sources de vérité, et le
 * désaccord serait **muet** : les tests de rendu resteraient verts pendant que la priorité
 * réelle diverge de celle qui est documentée. Le verrou est `ChoroplethLegend.test.tsx`
 * §câblage.
 *
 * ⚠️ **La légende est le seul organe visible en permanence qui connaisse l'état de
 * l'analyse** (D1). Le canal historique des erreurs — `ChoroplethSection`, dans la sidebar —
 * n'est monté que si la card « Couches » est **dépliée** : une erreur affichée là est
 * invisible dans le cas nominal. C'est pourquoi le message vit ici, à l'endroit exact où le
 * visiteur regarde pour comprendre ce que la carte lui montre, et pas dans un toast qui
 * disparaît dans un coin sans rapport.
 *
 * ⚠️ **Les seuils chiffrés et la rampe n'apparaissent que dans `ready`** (AC5). C'est
 * l'invariant qui aurait empêché la capture d'écran à l'origine de la story : une légende
 * peuplée au-dessus d'une carte grise. Ne jamais les sortir du bloc `ready`.
 */
export default function ChoroplethLegend({
  mapRef,
  mapReady = false,
  paintBlocked = false,
  zonesGrises = false,
}: ChoroplethLegendProps) {
  const {
    choroplethEnabled,
    choroplethMetric,
    choroplethData,
    choroplethLoading,
    choroplethError,
    choroplethColorConfig,
    choroplethFiltre,
    choroplethRamp,
    choroplethRampPreview,
    choroplethOpacity,
    selectedCommune,
    selectedZone,
    retryChoroplethLoad,
  } = useAppStore()

  const zoomMasked = useChoroplethZoomMasked(mapRef, mapReady)
  // ⚠️ Booléen dérivé du PITCH de la carte, pas du toggle « Relief 3D » du store — cf. la note
  // du hook et celle du rendu plus bas. Un visiteur peut incliner la vue à la main.
  const vueInclinee = useMapPitched(mapRef, mapReady)

  /**
   * Story backlog-choropleth-g2 (AC6) — **ramène le zoom sous le seuil de comparaison**.
   *
   * ⚠️ Cible `CHOROPLETH_FIT_MAX_ZOOM` et non `CHOROPLETH_ZOOM_UNMASK` : ce dernier est le
   * point de RETOUR de l'hystérésis, c'est-à-dire une frontière (`zoom <= …`). Y atterrir
   * pile expose au flottant d'une animation — un `easeTo` qui rend 10.800000000000001
   * laisserait le bandeau affiché **après** que son propre bouton a fini son travail, sans
   * qu'aucun test de zoom ne le voie. `CHOROPLETH_FIT_MAX_ZOOM` est déjà défini comme
   * « strictement dans la zone où le choroplèthe est rendu », et c'est exactement l'intention.
   *
   * ⚠️ Aucun `setChoroplethZoomMasked` ici : c'est le mouvement de carte qui doit démasquer,
   * via l'abonnement `zoom` du hook. Le faire à la main désynchroniserait l'hystérésis de la
   * carte réelle — le bandeau disparaîtrait pendant que la carte, elle, serait encore au-dessus.
   */
  const revenirAuNiveauDeComparaison = () => {
    mapRef?.current?.easeTo({ zoom: CHOROPLETH_FIT_MAX_ZOOM, duration: 600 })
  }

  // ⚠️ Le bouton « Réessayer » se DÉTRUIT lui-même au clic : le jeton relance le fetch, le
  // store repasse en `loading`, et la branche `error` — donc le bouton focalisé — est
  // démontée dans le même commit. Sans reprise, le focus retombe sur `<body>` et un
  // utilisateur clavier repart du début du document à chaque tentative, sans jamais
  // entendre le résultat de son action. On le déplace donc sur la région de statut, qui
  // survit à la transition et porte le message suivant.
  const liveRef = useRef<HTMLDivElement>(null)
  const onRetry = () => {
    retryChoroplethLoad()
    liveRef.current?.focus()
  }

  // ⚠️ Colonne lue ET titre viennent du REGISTRE des analyses (story
  // backlog-choroplethe-analyses-generiques) : les deux ternaires `=== 'obs'` qui vivaient
  // ici auraient donné à une troisième analyse les valeurs ET le titre de la deuxième —
  // une légende fausse, sans qu'aucun type ne bronche.
  const analyse = getAnalyse(choroplethMetric)

  // ⚠️ `(d) => analyse.valeur(d)` et non `.map(analyse.valeur)` : `Array.map` passe
  // (élément, index, tableau) — un second paramètre ajouté demain au contrat `valeur`
  // recevrait silencieusement l'index de la zone.
  const values = choroplethData ? choroplethData.map((d) => analyse.valeur(d)) : null

  const state = resolveChoroplethLegendState({
    enabled: choroplethEnabled,
    loading: choroplethLoading,
    error: choroplethError,
    values,
    zoomMasked,
    // ⚠️ Story backlog-choropleth-g2 (AC1) — **c'est CE champ qui rend le plancher 0 %
    // tenable.** Le plancher 50 % de `backlog-choropleth-c` reposait sur « une carte
    // invisible est indistinguable de désactivé » ; cet argument n'était juste que tant que
    // le curseur était le seul indice d'état. La légende porte désormais la frontière : sans
    // cette entrée, descendre à 0 % rendrait un écran strictement identique à une analyse
    // éteinte, et le renversement de D1 serait une régression.
    opacityMasked: isOpacityMasked(choroplethOpacity),
    // ⚠️ Les MÊMES drapeaux que la garde de peinture de `Map.tsx` (`selectedCommune ||
    // selectedZone`), qui retire le layer dès qu'un territoire est sélectionné. En lire un
    // seul laisserait la légende décrire une rampe morte dans l'autre cas — sans un mot.
    // `-g1` verrouillait leur accord par un test ; `-h` (AC1) ajoute la troisième raison,
    // celle que la légende ne peut PAS déduire du store : la carte a refusé de peindre
    // parce que la jointure n'a pas eu lieu. Cf. `paintBlocked` ci-dessus.
    paintSuppressed: Boolean(selectedCommune || selectedZone || paintBlocked),
  })

  const baseTitle = analyse.legendTitle
  // backlog-noms-fr-2 (D2-5) : le nom affiché du filtre, recalculé depuis l'`id` pour un supra.
  const title = choroplethFiltre ? `${baseTitle} · ${libelleFiltreChoroplethe(choroplethFiltre)}` : baseTitle

  return (
    // ⚠️ `role="status"` + `aria-live="polite"` — JAMAIS `assertive` (AC7) : on ne coupe pas
    // la parole à un lecteur d'écran pour une couche de carte. La zone vit sur le conteneur
    // EXTÉRIEUR, commun à TOUS les états : une région live montée en même temps que son
    // contenu n'annonce rien, c'est le changement de contenu d'un nœud préexistant qui parle.
    //
    // ⚠️ **`hidden` ne fait donc PAS `return null`** (correctif de revue). Le composant
    // rendait cette région après un early-return, si bien qu'elle naissait AVEC son premier
    // message : toute sortie de `hidden` — activer l'analyse, désélectionner un territoire —
    // montait le nœud et son texte dans le même commit, et aucun lecteur d'écran n'annonçait
    // rien. Le commentaire ci-dessus décrivait une propriété que le code n'avait pas. La
    // région est désormais montée en permanence, vide dans `hidden` : un conteneur sans
    // contenu, `pointer-events-none`, strictement invisible à l'œil.
    //
    // ⛔ **La position vient de `POSITION_LEGENDE_CHOROPLETHE`** (backlog-smartphone-1, D3, D10,
    // D11) : au ras du bas au repos, crédits repliés derrière le (i) dès l'ouverture ; elle
    // remonte de la hauteur mesurée de la mention quand le visiteur la déplie. À droite dès
    // 640 px, elle se pose juste au-dessus du (i). Ne pas recopier de littéral ici.
    <div
      ref={liveRef}
      tabIndex={-1}
      className={`${POSITION_LEGENDE_CHOROPLETHE} pointer-events-none focus:outline-none`}
      role="status"
      aria-live="polite"
    >
      {state === 'hidden' ? null : (
      <div
        className="rounded-xl px-3 py-2 shadow-lg"
        style={{
          background: 'rgba(255,255,255,0.92)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(0,0,0,0.08)',
          minWidth: '140px',
          maxWidth: '200px',
        }}
      >
        {state === 'loading' && (
          <>
            <p className="text-xs font-semibold text-gray-700 mb-1.5 text-center leading-tight">
              Chargement de l’analyse…
            </p>
            {/* Squelette : la rampe et les seuils sont MASQUÉS (AC2). Réafficher les valeurs
                du fetch précédent pendant le vol du suivant, c'est décrire une carte fausse —
                et rendre « ça arrive » indistinguable de « il n'y a rien ».
                `animate-pulse` est une animation CSS, donc déjà gatée par la règle
                `prefers-reduced-motion` globale. */}
            <div className="h-3 rounded-full mb-1 bg-gray-200 animate-pulse" />
            <div className="h-2 rounded bg-gray-100 animate-pulse" />
          </>
        )}

        {state === 'empty' && (
          <>
            <p className="text-xs font-semibold text-gray-700 mb-1.5 text-center leading-tight">{title}</p>
            <p className="flex items-start gap-1.5 text-xs text-gray-600 leading-snug">
              <Info size={12} className="mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />
              {/* AC4 — le VRAI ZÉRO, verbalisé. Il était rendu par un `return null` :
                  un silence total, strictement indistinguable d'une analyse éteinte. Le
                  visiteur ne pouvait pas savoir si son filtre était légitimement vide ou si
                  l'application était cassée. */}
              <span>
                {choroplethFiltre
                  ? `Aucune observation de « ${libelleFiltreChoroplethe(choroplethFiltre)} » sur ce territoire.`
                  : 'Aucune donnée à afficher pour cette analyse.'}
              </span>
            </p>
          </>
        )}

        {state === 'error' && (
          // `pointer-events-auto` : le conteneur porte `pointer-events-none` pour laisser
          // passer le pan/zoom de la carte. Sans cette reprise, le bouton serait focusable
          // au clavier et MORT à la souris — un bouton qui ment, dans l'écran d'erreur.
          <div className="pointer-events-auto">
            <p className="flex items-start gap-1.5 text-xs font-semibold text-red-800 leading-tight">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>Analyse indisponible</span>
            </p>
            {/* ⚠️ AC3 — le message du store (`choroplethError`) n'est PAS affiché : il porte
                du texte technique (« fetch failed »). Un visiteur n'a rien à faire d'un code
                d'erreur ; il a besoin de savoir que ce n'est pas lui, et quoi faire. */}
            <p className="mt-1 text-xs text-gray-600 leading-snug">
              Les données n’ont pas pu être chargées.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-1.5 w-full rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              Réessayer le chargement
            </button>
          </div>
        )}

        {state === 'zoom-masked' && (
          // ⚠️ `pointer-events-auto` est porté par le SEUL `<button>` ci-dessous, jamais par
          // ce conteneur (correctif de revue `-g2`) : le bandeau laisse délibérément passer le
          // pan/zoom de la carte, et l'envelopper entier absorbait le glisser commencé sur le
          // texte — c'est-à-dire sur l'essentiel de sa hauteur, et sur l'écran précis où l'on
          // demande au visiteur de changer de niveau de zoom. Le bouton, lui, doit le porter :
          // sans quoi il serait focusable au clavier et MORT à la souris (leçon `error`).
          <div>
            <p className="flex items-start gap-1.5 text-xs font-semibold text-gray-700 leading-tight">
              <ZoomOut size={13} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
              <span>Choroplèthe masqué à ce niveau de zoom</span>
            </p>
            {/* La phrase dit la RAISON, qui est une décision produit (au-delà du seuil, une
                seule zone remplit l'écran). `-g1` s'arrêtait là ; `-g2` (AC6) ajoute l'action,
                parce qu'un message qui explique sans permettre de sortir laisse le visiteur
                chercher lui-même le bon niveau de zoom, à tâtons, sans savoir où il est. */}
            <p className="mt-1 text-xs text-gray-600 leading-snug">
              La comparaison entre territoires n’a plus de sens quand un seul remplit l’écran.
            </p>
            {/* AC6 — un VRAI `<button>`, focusable. Rendu inconditionnellement : `mapRef` peut
                être absent (la légende est rendue sans props par `a11y-sweep.test.tsx`), et le
                handler est alors un no-op silencieux. Le masquer selon la présence de la ref
                ferait dépendre la présence d'une affordance d'un détail de montage. */}
            <button
              type="button"
              onClick={revenirAuNiveauDeComparaison}
              className="pointer-events-auto mt-1.5 w-full rounded-lg border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
            >
              Revenir au niveau de comparaison
            </button>
          </div>
        )}

        {state === 'opacity-masked' && (
          <>
            <p className="flex items-start gap-1.5 text-xs font-semibold text-gray-700 leading-tight">
              <EyeOff size={13} className="mt-0.5 shrink-0 text-gray-500" aria-hidden="true" />
              {/* ⚠️ AC1 — le pourcentage est DANS le message, et c'est ce qui le distingue
                  d'une analyse éteinte : une légende de choroplèthe désactivé n'existe pas du
                  tout (`hidden` ne rend aucun encart). Le visiteur voit donc que quelque chose
                  est allumé, et pourquoi il ne le voit pas. */}
              <span>Analyse masquée (opacité 0 %)</span>
            </p>
            <p className="mt-1 text-xs text-gray-600 leading-snug">
              Remontez l’opacité pour réafficher l’analyse.
            </p>
          </>
        )}

        {state === 'ready' && <LegendeChiffree
          values={values as readonly number[]}
          title={title}
          analyseId={analyse.id}
          colorConfig={choroplethColorConfig}
          ramp={choroplethRamp}
          rampPreview={choroplethRampPreview}
          zonesGrises={zonesGrises}
        />}

        {/* Vue inclinée — story `backlog-carte-terrain-3d`, garde-fou UX n°3.
            ⚠️ **Accroché au PITCH, pas au toggle « Relief 3D »** : le biais vient de la
            PERSPECTIVE, pas du relief. Une commune au premier plan occupe trois fois plus de
            pixels qu'une commune identique au fond, et l'œil lit « plus grand = plus
            important » avant de lire la couleur — sur un choroplèthe de nombre d'observations,
            déjà biaisé par la pression d'observation, on empile un second biais visuel. Le
            visiteur peut incliner à la main sans relief : la mention doit le suivre, lui.
            ⚠️ Rendue AVEC la légende chiffrée (état `ready`) et pas à sa place : c'est une
            précision sur ce qui est lu, pas un état d'empêchement. La rendre dans les autres
            états ajouterait une phrase à un écran qui, lui, ne montre aucune surface.
            ⚠️ **Une ligne, jamais une modale.** Un avertissement modal sur un geste de caméra
            serait ignoré au premier passage puis désactivé mentalement — et il ne dit rien au
            lecteur du PDF, qui est le destinataire réel du problème (une carte de démo est
            exactement celle qu'on met en pause, capture, et colle dans un rapport). */}
        {state === 'ready' && vueInclinee && (
          <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-snug text-gray-600">
            <Info size={11} className="mt-px shrink-0 text-gray-500" aria-hidden="true" />
            <span>Vue inclinée&nbsp;: les surfaces apparentes ne sont pas proportionnelles.</span>
          </p>
        )}
      </div>
      )}
    </div>
  )
}

/**
 * Le rendu chiffré — **le seul endroit qui a le droit d'afficher une rampe et des seuils**
 * (AC5). Extrait pour que cette exclusivité soit visible à l'œil nu dans le composant parent :
 * un bloc, un état.
 *
 * Son contenu est repris VERBATIM du composant d'avant la story (rampe multi-stop tenant,
 * calque d'aperçu de session, `choroplethClasses` partagée avec la carte) : `-g1` ne change
 * rien à ce que la légende dit **quand elle a le droit de parler**.
 */
function LegendeChiffree({
  values,
  title,
  analyseId,
  colorConfig,
  ramp: rampChoisie,
  rampPreview,
  zonesGrises,
}: {
  values: readonly number[]
  title: string
  analyseId: ChoroplethAnalysisId
  colorConfig: Record<ChoroplethAnalysisId, ChoroplethStyle> | null
  ramp: string | null
  rampPreview: string | null
  zonesGrises: boolean
}) {
  // Le réducteur a déjà garanti qu'il existe au moins une valeur positive (`empty` sinon) —
  // `Math.max(...[])` = -Infinity ne peut donc plus arriver ici.
  const nonZero = values.filter((v) => v > 0)
  const rawMax = Math.max(...nonZero)
  const maxVal = niceMax(rawMax)
  // Story E — rampe multi-stop = source de vérité (repli CHOROPLETH_RAMPS si config non chargée).
  // ⚠️ Indexé sur `analyse.id` et NON sur `choroplethMetric` brut : `getAnalyse` replie sur
  // la première analyse quand le store porte l'id d'une analyse retirée du registre — mais
  // `CHOROPLETH_RAMPS[choroplethMetric]` serait alors `undefined` et `[...undefined]`
  // jetterait, dans le scénario exact que ce repli prétend couvrir.
  const cfg = colorConfig?.[analyseId]
  const rampTenant = cfg?.ramp?.length ? cfg.ramp : [...CHOROPLETH_RAMPS[analyseId]]
  // ⚠️ Story backlog-rampes-librairie-et-selecteur — calque de session du VISITEUR, résolu
  // par le point UNIQUE `rampStopsFor` (le même que `Map` et le swatch de la sidebar). La
  // légende décrit ce que la carte peint : si elle ne suivait pas l'aperçu à chaud, elle
  // mentirait pendant tout le survol.
  const ramp = rampStopsFor(rampTenant, effectiveRampId(rampChoisie, rampPreview))

  // ⚠️ Classes calculées par `choroplethClasses` — MÊME fonction que la carte et que le
  // swatch de la sidebar. Recopier le calcul ici l'a déjà fait diverger une fois.
  // `minClasses: 2` — toujours ≥ 2 bandes dans la légende pour montrer l'étendue de la
  // rampe (clair → foncé), même quand il n'y a qu'une seule classe de valeurs positives.
  const { breaks: effectiveBreaks, colors } = choroplethClasses(nonZero, ramp, 2)
  // Nombre de classes ANNONCÉ en pied de légende = celui que la CARTE peint (donc sans le
  // plancher à 2 des bandes) : dire « 2 classes » quand la carte n'en peint qu'une serait
  // le même mensonge, en toutes lettres.
  const numClasses = effectiveBreaks.length + 1
  // « gris = aucune observation » seulement s'il y a du gris à l'écran : sur un territoire couvert
  // partout, la mention décrirait une couleur que la carte ne peint nulle part.
  const piedDeLegende = `${numClasses} classes · quantiles${zonesGrises ? ' · gris = aucune observation' : ''}`

  // Abrégées (`1,8k`, `90k`) : six étiquettes en chiffres pleins ne tiennent pas dans ~174 px.
  const tickLabels = ['0', ...effectiveBreaks.map(formatNombreCompact), formatNombreCompact(maxVal)]

  return (
    <>
      {/* AC9 (story E) — le filtre actif (chip) apparaît AUSSI dans la légende : un
          screenshot de la carte pour une réunion doit lire « Observations · Aves »,
          sinon le chiffre ment. */}
      <p className="text-xs font-semibold text-gray-700 mb-1.5 text-center leading-tight">{title}</p>

      {/* ⚠️ `data-choropleth-ramp` — ancre STABLE pour les assertions négatives d'AC5
          (« aucune bande de rampe hors `ready` »). Elles ciblaient `div.flex-1`, une classe
          Tailwind purement cosmétique : passer la barre en `grid` aurait rendu quatre
          `expect(...).toBe(false)` vertes POUR TOUJOURS, sans qu'aucun test ne rougisse —
          le même faux-négatif permanent que le helper `\b(100|200|50)\b` déjà corrigé dans
          ce fichier de tests. Un attribut sans effet visuel ne peut pas disparaître par
          refactor de style. */}
      <div className="flex h-3 rounded-full overflow-hidden mb-1" data-choropleth-ramp="">
        {colors.map((c, i) => (
          <div key={i} className="flex-1" style={{ background: c }} />
        ))}
      </div>

      {/* ⛔ `flex-wrap` — le filet, pas un ornement (relevé en revue adverse de 28-1.6).
          La carte de légende est bornée à `maxWidth: 200px` (soit ~174 px utiles après
          `px-3`), et cette rangée porte SIX étiquettes : `['0', …4 seuils…, max]`. Le
          plancher typographique les a fait passer de 9 à 12 px, soit +33 % de largeur, et
          `formatNumberFull` sépare les milliers par une espace fine INSÉCABLE (U+202F) :
          chaque étiquette est indivisible, sa largeur minimale est sa largeur entière. Sur
          une base aux valeurs à cinq chiffres, la rangée réclamait ~200 px pour 174, et
          débordait de la carte, par-dessus la carte géographique — le défaut même que la
          Phase 1 vient de fermer, réintroduit par la story qui la clôt. Le repli à la ligne
          est préférable au débordement : il reste lisible, et il ne ment pas.
          Le repli à la ligne restait moche (« 90 000 » seul sur sa ligne) : les étiquettes
          passent donc par `formatNombreCompact` (`1,8k`, `90k`), et le repli redevient le
          filet qu'il devait être. */}
      <div className="flex flex-wrap justify-between gap-x-1.5 text-xs text-gray-500 font-medium" data-choropleth-ticks="">
        {tickLabels.map((label, i) => (
          <span key={i}>{label}</span>
        ))}
      </div>

      <div className="text-xs text-gray-400 text-center mt-1">
        {piedDeLegende}
      </div>
    </>
  )
}
