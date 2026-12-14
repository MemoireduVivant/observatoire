// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef, useState } from 'react'
import { EyeOff, X } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { choroplethClasses, styleFromRow } from '@/lib/choroplethColors'
import {
  CHOROPLETH_ROW_GUTTER_CLASS,
  CHOROPLETH_ROW_ICON_SIZE,
  CHOROPLETH_ROW_PADDING_CLASS,
} from '@/lib/choroplethLayout'
import {
  CHOROPLETH_ANALYSES,
  analysesTriees,
  getAnalyse,
  type ChoroplethAnalyse,
} from '@/lib/choropleth/analyses'
import {
  effectiveRampId,
  rampStopsFor,
  resolveVisitorRamps,
  TENANT_RAMP_ID,
} from '@/lib/choropleth/rampLibrary'
import AnalyseActionsRow from './choropleth/AnalyseActionsRow'
import ChoroplethTaxoSearch from './ChoroplethTaxoSearch'
import RampGallery from './shared/RampGallery'
import {
  OPACITY_DOMAIN_VISITEUR,
  opacityValueText,
  restoreOpacity,
} from '@/lib/choroplethOpacity'

export type ChoroplethConfig = {
  metric: string
  color_start: string
  color_end: string
  // Rampe multi-stop = SOURCE DE VÉRITÉ de ce que la carte peint (story
  // backlog-choropleth-e). Optionnelle : une instance non migrée ne porte que les deux
  // endpoints legacy — le repli est celui de `styleFromRow`, jamais un second repli maison.
  ramp?: readonly string[] | null
}

interface ChoroplethControlsProps {
  /** Rampes de couleurs résolues côté orchestrateur (admin config + fallback). */
  configs: ChoroplethConfig[]
  /** Fallback de couleurs si `configs` ne contient pas une métrique donnée. */
  defaultConfigs: ChoroplethConfig[]
  /**
   * Registre des analyses à rendre. Défaut = le registre réel — c'est la SEULE
   * concession d'architecture au test de généricité (ADR-05), et elle est bon marché :
   * sans elle, « générique » resterait une intention invérifiable.
   */
  analyses?: readonly ChoroplethAnalyse[]
  /**
   * Blocs ENFANTS du bloc `choropleth` dans la composition tenant (story
   * backlog-couches-composition-admin, ADR-05). Défaut `true` = statu quo.
   *
   * ⚠️ Le gate est AU RENDU, jamais à l'écriture : la valeur d'opacité et le filtre
   * continuent d'exister dans le store, ils dorment. Le parent n'allume jamais, il éteint —
   * même figure que le gate à sens unique `beta_features`/`share_config`.
   */
  showOpacity?: boolean
  showFiltres?: boolean
}

export default function ChoroplethControls({
  configs,
  defaultConfigs,
  analyses = CHOROPLETH_ANALYSES,
  showOpacity = true,
  showFiltres = true,
}: ChoroplethControlsProps) {
  const {
    choroplethEnabled,
    choroplethMetric,
    choroplethData,
    choroplethOpacity,
    choroplethRamp,
    choroplethRampPreview,
    choroplethRampsAllowed,
    choroplethZoomMasked,
    selectedCommune,
    selectedZone,
    setChoroplethEnabled,
    setChoroplethMetric,
    setChoroplethOpacity,
    setChoroplethOpacityByUser,
    setChoroplethRamp,
    setChoroplethRampPreview,
  } = useAppStore()

  /**
   * Story backlog-choropleth-g2 (AC7) — les contrôles d'opacité sont-ils devenus inopérants,
   * et **pour quelle raison** ?
   *
   * Quand la carte ne rend plus la couche, régler son opacité ne produit strictement rien à
   * l'écran. Un contrôle actif et sans effet est un contrôle qui ment — c'est ce que tout le
   * lot `-f/-g/-h` existe pour supprimer.
   *
   * ⚠️ **DEUX causes, jamais une** (correctif de revue `-g2`). La première version ne lisait
   * que `choroplethZoomMasked` et annonçait donc « Sans effet à ce niveau de zoom » dans le
   * cas le plus banal de l'application : sélectionner une commune déclenche `zoomToCommune`,
   * qui cadre à `maxZoom: 14` — au-delà du seuil — alors que la cause réelle est la
   * **sélection**, et que dézoomer ne ramène rien tant qu'elle tient. C'est EXACTEMENT le
   * mensonge que `-g1` avait dû corriger dans le réducteur de la légende
   * (`choroplethLegendState.ts`, rang de `paintSuppressed` au-dessus de `zoomMasked`), rejoué
   * ici dans la sidebar. La sidebar doit lire les MÊMES drapeaux que la garde de peinture de
   * `Map.tsx` (`selectedCommune || selectedZone`), et les départager dans le MÊME ordre.
   *
   * ⚠️ Ils sont `disabled` mais **jamais retirés du DOM** (AC7) : les démonter ferait sauter
   * la hauteur de la sidebar au franchissement du seuil, et le visiteur qui redescend
   * retrouverait une mise en page qui a bougé sous ses yeux, sans comprendre pourquoi.
   */
  const causeInoperance: 'selection' | 'zoom' | null = (selectedCommune || selectedZone)
    ? 'selection'
    : choroplethZoomMasked
      ? 'zoom'
      : null
  const controlesInoperants = causeInoperance !== null

  /**
   * Valeur d'opacité à restaurer au relâchement de l'« aperçu » (AC3).
   *
   * ⚠️ Une **ref**, pas un state : elle est écrite et relue dans le même geste (pointerdown →
   * pointerup), et un state déclencherait un rendu au milieu — pendant lequel un `onBlur`
   * pourrait restaurer à partir d'une valeur pas encore commitée. Elle ne pilote aucun rendu.
   */
  const opaciteAvantApercu = useRef<number | null>(null)

  const apercuMasquer = () => {
    // ⚠️ Idempotent : `pointerdown` puis un `keydown` (ou l'inverse) ne doivent pas mémoriser
    // 0 comme « valeur précédente » — le relâchement restaurerait alors le masquage lui-même.
    if (opaciteAvantApercu.current !== null) return
    opaciteAvantApercu.current = choroplethOpacity
    // ⚠️ **Le setter PLAT, pas `…ByUser`** (correctif de revue `-g2`). L'aperçu est un geste
    // dont toute la promesse est d'être TEMPORAIRE : il repose la valeur exacte au
    // relâchement, donc il n'exprime aucune préférence d'opacité. Armer
    // `choroplethOpacityTouched` ici coupait le seed admin pour toute la session — un tenant
    // qui règle `obs: 0.6` / `especes: 1.0` ne servait plus jamais son 1,0 au visiteur qui
    // avait effleuré l'œil une fois, sans qu'aucun organe ne le signale. AC2 nomme d'ailleurs
    // « l'action appelée depuis LE CURSEUR », pas depuis ce bouton.
    setChoroplethOpacity(0)
  }

  const apercuRestaurer = () => {
    const precedente = opaciteAvantApercu.current
    if (precedente === null) return
    opaciteAvantApercu.current = null
    // `restoreOpacity` porte le cas limite : une valeur précédente de 0 remonte au défaut,
    // sinon le bouton serait indistinguable d'un bouton mort sur une carte déjà masquée.
    // Setter plat, même raison qu'à la pose ci-dessus.
    setChoroplethOpacity(restoreOpacity(precedente))
  }

  /**
   * Filets **hors DOM** de l'aperçu (correctif de revue `-g2`).
   *
   * ⚠️ Les cinq filets câblés sur le bouton (`pointerup`/`leave`/`cancel`, `keyup`, `blur`)
   * partagent tous le même angle mort : ils supposent que **le bouton reçoit encore des
   * événements**. Or un `<button disabled>` n'en dispatche plus AUCUN, et un composant
   * démonté encore moins. Deux chemins atteignables laissaient donc la carte à 0 % pour de
   * bon, avec en prime un premier ré-appui muet (la garde d'idempotence voyait une ref
   * non-nulle) :
   *   1. la carte franchit le seuil / une zone est sélectionnée **pendant** l'appui (pincement
   *      à deux doigts, `easeTo` d'une sélection, molette) → le bouton passe `disabled` ;
   *   2. le bloc disparaît pendant l'appui — repli de la card « Couches », arrivée tardive de
   *      la composition tenant qui retire `opacity` de `layers_config`, démontage de la vue.
   *
   * La ref de fonction évite de remettre l'effet dans les deps à chaque rendu tout en
   * restaurant depuis la valeur COURANTE de la ref d'opacité.
   */
  const apercuRestaurerRef = useRef(apercuRestaurer)
  apercuRestaurerRef.current = apercuRestaurer
  useEffect(() => {
    if (controlesInoperants) apercuRestaurerRef.current()
  }, [controlesInoperants])
  useEffect(() => () => apercuRestaurerRef.current(), [])

  // Dépliage INLINE du sélecteur de palettes (ADR-09). Pas de popover : la sidebar est
  // étroite, un popover se placerait PAR-DESSUS LA CARTE — c'est-à-dire par-dessus
  // exactement ce que l'utilisateur regarde pendant qu'il choisit. Le dépliage pousse le
  // contenu vers le bas dans le conteneur scrollable existant, la carte reste entièrement
  // visible, et le comportement mobile est gratuit (pas de placement, pas de collision,
  // pas de scroll-lock).
  const [rampPickerOuvert, setRampPickerOuvert] = useState(false)

  // Rampes réellement proposées (curation tenant, ADR-04). ⚠️ Vide ⇒ AUCUN sélecteur : le
  // chevron ne se rend pas (AC7), et la rampe reste affichée. Pas de « réparation »
  // silencieuse vers le défaut — un tenant qui coupe tout veut que ce soit coupé.
  const rampesVisiteur = resolveVisitorRamps(choroplethRampsAllowed)
  const rampSelectionnable = rampesVisiteur.length > 0

  const fermerRampPicker = () => {
    setRampPickerOuvert(false)
    setChoroplethRampPreview(null)
  }

  /**
   * ⚠️ UN SEUL chemin d'état pour éteindre — décision PO (ADR-02), contre
   * la proposition initiale de deux transitions distinctes (« vider l'analyse » ≠
   * « éteindre la couche »). Justification PO : « pas forcément intuitif pour
   * l'utilisateur moyen ». Trois affordances (re-clic, croix, « Désactiver la carte
   * choroplèthe »), un seul réducteur : `setChoroplethEnabled(false)`.
   *
   * ⚠️ Ce n'est PAS un raccourci d'implémentation à « corriger » en second réducteur en
   * revue : c'est une décision, verrouillée par un test d'égalité d'ÉTAT (AC7).
   */
  const eteindre = () => setChoroplethEnabled(false)

  const triees = analysesTriees(analyses)

  /**
   * Id de l'analyse RÉELLEMENT active, résolu par la MÊME fonction que la carte et la
   * légende (`getAnalyse`), et non par une égalité brute sur `choroplethMetric`.
   *
   * ⚠️ Ce n'est pas une élégance : la croix, la ligne d'actions (donc le filtre ET
   * « Désactiver la carte choroplèthe ») et le curseur d'opacité vivent tous derrière
   * `active`. Sur un `choroplethMetric` absent de la liste rendue — analyse retirée du
   * registre entre deux déploiements, ou sous-ensemble filtré par la composition admin à
   * venir — une égalité brute les éteint TOUS pendant que `Map` continue de peindre
   * (elle, replie). Le visiteur verrait une carte colorée sans aucune affordance pour
   * l'éteindre. Replier ici, c'est tenir le panneau et la carte sur le même id.
   */
  const idActif = choroplethEnabled ? getAnalyse(choroplethMetric, triees).id : null

  const handleSelectAnalysis = (id: ChoroplethAnalyse['id']) => {
    // ⚠️ Le dépliage est rendu DANS le bloc de l'analyse active : changer d'analyse le
    // démonte ici pour le remonter là-bas, avec `rampPickerOuvert` resté vrai. Il se
    // rouvrait donc tout seul sous la nouvelle analyse, ET son effet de montage ARRACHAIT
    // le focus du bouton que le visiteur venait de cliquer pour le poser dans la grille —
    // en y déclenchant au passage un aperçu que personne n'avait demandé.
    fermerRampPicker()
    if (idActif === id) {
      eteindre()
      return
    }
    setChoroplethMetric(id)
    if (!choroplethEnabled) {
      setChoroplethEnabled(true)
      // Le fetch est déclenché par l'useEffect sur choroplethEnabled
    }
  }

  /**
   * Style de l'analyse : config admin, sinon défaut de MÊME id, sinon premier défaut.
   *
   * ⚠️ Le dernier repli n'est pas décoratif : une analyse fraîchement ajoutée au registre
   * n'a pas encore de ligne dans `choropleth_config` ni de défaut, et un `undefined` ici
   * ferait planter tout le panneau au lieu de peindre une rampe provisoire.
   */
  const configOf = (a: ChoroplethAnalyse) =>
    configs.find((c) => c.metric === a.id) ??
    defaultConfigs.find((c) => c.metric === a.id) ??
    defaultConfigs[0]

  // ⚠️ `styleFromRow` et NON une lecture directe de `cfg.ramp` : c'est LUI qui porte la
  // tolérance legacy (`ramp` absente ou < 2 stops ⇒ `[color_start, color_end]`), déjà
  // utilisée par la carte et la légende. La dupliquer ici ferait diverger le swatch de ce
  // que la carte peint.
  //
  // ⚠️ …et le nombre de blocs NE VAUT PAS `ramp.length` : la carte peint autant de classes
  // que `quantileBreaks` en produit sur les DONNÉES courantes (seuils ≤ 1 exclus), avec des
  // couleurs RÉÉCHANTILLONNÉES qui ne sont plus des stops de la rampe dès que ce nombre
  // descend — cas courant sur « espèces » et sous filtre taxonomique. D'où le MÊME
  // `choroplethClasses` que `Map.tsx` et `ChoroplethLegend` (`minClasses: 2`, valeur des
  // légendes). Sans données (fetch en vol), la rampe configurée est le seul repli honnête.
  //
  // ⚠️ La valeur lue dans la ligne vient du REGISTRE (`a.valeur`), plus d'un
  // `metric === 'obs' ? nb_obs : nb_esp` : ce ternaire aurait peint la troisième analyse
  // avec les chiffres de la deuxième, sans qu'aucun type ne bronche.
  /** Rampe TENANT de l'analyse (celle réglée en `/admin/carte`), avant choix visiteur. */
  const rampTenantOf = (a: ChoroplethAnalyse) => styleFromRow(configOf(a)).ramp

  const rampOf = (a: ChoroplethAnalyse) => {
    // ⚠️ `rampStopsFor` — POINT DE RÉSOLUTION UNIQUE, partagé avec `Map` et
    // `ChoroplethLegend` (story backlog-rampes-librairie-et-selecteur). Recopier ce repli
    // ici est exactement ce qui a déjà fait mentir le swatch une fois.
    const ramp = [
      ...rampStopsFor(
        rampTenantOf(a),
        effectiveRampId(choroplethRamp, choroplethRampPreview),
      ),
    ]
    if (!choroplethData?.length) return ramp
    // ⚠️ `(d) => a.valeur(d)` et non `.map(a.valeur)` : `Array.map` passe (élément, index,
    // tableau) — un second paramètre ajouté demain au contrat `valeur` recevrait
    // silencieusement l'index de la zone.
    return choroplethClasses(choroplethData.map((d) => a.valeur(d)), ramp, 2).colors
  }

  // ⚠️ La rampe est une LÉGENDE : elle n'est rendue QUE là où elle décrit une donnée
  // affichée (story backlog-couches-panneau-cosmetique, ADR-01). Énoncé en termes d'ÉTAT
  // (analyse active) et non de bouton, pour que toute analyse ajoutée demain hérite du
  // comportement sans toucher à cette règle.
  const estActive = (a: ChoroplethAnalyse) => a.id === idActif

  return (
    <div className="flex flex-col gap-2 shrink-0">
      {triees.map((a) => {
        const active = estActive(a)
        const Icone = a.icon
        return (
          <div key={a.id}>
            {/* ⚠️ Conteneur `div` + DEUX boutons FRÈRES, et non une croix imbriquée dans
                le bouton d'analyse : un `<button>` dans un `<button>` est du HTML invalide
                (T4, sortie (a) — le bouton d'analyse reste un vrai bouton, seule sa boîte
                change). Le fond d'état/survol migre sur le conteneur pour couvrir les deux. */}
            <div
              className={`flex items-stretch rounded-xl transition-colors duration-150 ${
                active ? 'bg-amber-50/50' : 'hover:bg-amber-50/40'
              }`}
            >
              <button
                // `type="button"` explicite, comme la croix et les deux boutons de la
                // ligne d'actions : la valeur par défaut est `submit`, et ce bloc est
                // désormais un motif réutilisable qui peut atterrir sous un `<form>`.
                type="button"
                onClick={() => handleSelectAnalysis(a.id)}
                // `aria-pressed` et pas seulement `bg-amber-50/50` : l'état actif d'un
                // bouton à bascule ne doit pas reposer sur la seule couleur de fond.
                aria-pressed={active}
                className={`flex-1 min-w-0 text-left ${CHOROPLETH_ROW_PADDING_CLASS} py-3`}
              >
                <span className={CHOROPLETH_ROW_GUTTER_CLASS}>
                  {/* `shrink-0` : un libellé sur deux lignes écraserait sinon l'icône. */}
                  <span className="shrink-0 flex">
                    <Icone size={CHOROPLETH_ROW_ICON_SIZE} color="var(--color-accent-ink-site)" />
                  </span>
                  {/* ⚠️ Pas de `truncate` : dans une sidebar de ~250 px, « Nombre
                      d'observations » se faisait couper en « Nombre d'observati… » dès
                      que la croix prenait sa place (constaté en revue navigateur). Le
                      libellé d'une analyse doit se lire en entier — il passe à la ligne. */}
                  <span className="text-sm text-gradient">{a.label}</span>
                </span>
              </button>

              {/* Croix de vidage — sur l'analyse ACTIVE seulement (pas de contrôle mort),
                  et jamais un « ✕ » nu : l'`aria-label` nomme l'analyse qu'elle éteint. */}
              {active && (
                <button
                  type="button"
                  onClick={eteindre}
                  aria-label={`Désactiver l'analyse « ${a.label} »`}
                  className="shrink-0 min-w-11 flex items-center justify-center pr-3 pl-1 text-(--color-accent-ink-site) hover:opacity-70 transition-opacity"
                >
                  <X size={CHOROPLETH_ROW_ICON_SIZE} aria-hidden="true" />
                </button>
              )}
            </div>

            {active && (
              <>
                {/* ADR-04 — la ligne se rend SOUS l'analyse active, DANS LE FLUX : pas de
                    position absolue, pas de portail. Elle pousse le contenu vers le bas
                    dans le conteneur scrollable existant de la sidebar. */}
                <AnalyseActionsRow
                  stops={rampOf(a)}
                  analyseLabel={a.label}
                  onDisable={eteindre}
                  // ⚠️ `ChoroplethTaxoSearch` a DÉMÉNAGÉ ici depuis `ChoroplethSection`
                  // (T3) — déplacement, pas duplication. Il ne doit subsister nulle part
                  // ailleurs : deux champs de filtre branchés sur le même état du store
                  // se contrediraient à l'écran.
                  // ⚠️ Prop ABSENTE (et non un champ désactivé) quand le tenant a retiré le
                  // bloc `choropleth_filters` : un filtre qui ne filtre rien est un contrôle
                  // mort — même doctrine que le curseur d'opacité et que le chevron de rampe.
                  filtres={showFiltres ? <ChoroplethTaxoSearch className="" /> : undefined}
                  // ⚠️ Prop ABSENTE quand aucune rampe n'est proposée (AC7) : le chevron
                  // n'est alors pas rendu du tout — pas de contrôle mort qui ouvrirait le
                  // vide. La rampe, elle, reste affichée : c'est la légende de la carte.
                  onOpenRampPicker={
                    rampSelectionnable
                      ? () => (rampPickerOuvert ? fermerRampPicker() : setRampPickerOuvert(true))
                      : undefined
                  }
                  rampPickerOuvert={rampPickerOuvert}
                />

                {/* Sélecteur de palettes — DÉPLIAGE INLINE (ADR-09). Monté seulement à
                    l'ouverture : c'est ce montage qui porte le focus initial sur la rampe
                    active (ADR-10), et le démonter au repli remet le clavier au propre. */}
                {rampPickerOuvert && rampSelectionnable && (
                  <div className="px-3 pt-2">
                    <RampGallery
                      ramps={rampesVisiteur}
                      // `TENANT_RAMP_ID` quand le visiteur n'a rien choisi : l'entrée
                      // épinglée est cochée, et elle est le défaut (ADR-08).
                      value={choroplethRamp ?? TENANT_RAMP_ID}
                      onChange={(id) => {
                        // `TENANT_RAMP_ID` ⇒ `null` : « pas de choix visiteur », et non
                        // « un choix qui se trouve valoir la rampe tenant ». Stocker
                        // l'id figerait les couleurs si l'admin changeait les siennes.
                        setChoroplethRamp(id === TENANT_RAMP_ID ? null : id)
                        fermerRampPicker()
                      }}
                      onPreview={setChoroplethRampPreview}
                      onEscape={fermerRampPicker}
                      pinned={{
                        id: TENANT_RAMP_ID,
                        label: "Couleurs de l'observatoire",
                        description: 'les couleurs choisies par cet observatoire',
                        stops: rampTenantOf(a),
                      }}
                      variant="public"
                      ariaLabel={`Palette de couleurs de « ${a.label} »`}
                    />
                  </div>
                )}

                {/* T5 — le curseur reste SOUS la ligne d'actions, pas dedans (trois zones,
                    pas quatre : il a besoin de la largeur). Le job est la LISIBILITÉ :
                    atténuer le dégradé pour revoir routes/rivières/noms de communes dessous.
                    Fraction [0, 1] côté VISITEUR.

                    ⚠️⚠️ **DÉCISION PRODUIT — le plancher a été renversé, ne le restaurez pas
                    de bonne foi.** Un plancher de 50 % a été posé le 2026-07-22
                    (`backlog-choropleth-c`, AC1 — cf. son Change Log, « curseur borné
                    [0.5, 1] ») pour protéger la lisibilité d'une lecture STATIQUE, avec un
                    second argument : « une carte invisible est indistinguable de désactivé ».
                    Il est descendu à 0 le 2026-08-03 (`backlog-choropleth-g2`, D1 tranché par
                    le porteur), pour deux
                    raisons — il faut les deux :
                      1. l'AC d'origine optimisait la lecture statique et INTERDISAIT le geste
                         dynamique, qui est le job réel : « je retire le voile une seconde pour
                         voir le terrain dessous, puis je remonte » ;
                      2. son second argument n'était juste que TANT QUE le curseur était le seul
                         indice d'état. Depuis `-g1` la légende dit l'état en permanence, et
                         `-g2` lui ajoute `opacity-masked` (« Analyse masquée (opacité 0 %) »).
                         La frontière n'a pas disparu, elle a changé de porteur.
                    ⛔ Le plancher qui protège une instance est celui de l'ADMIN
                    (`OPACITY_DOMAIN_ADMIN`, 0,5) — un admin ne doit pas pouvoir livrer une
                    instance dont l'analyse est invisible par défaut à tous ses visiteurs. La
                    dissymétrie visiteur/admin EST le design (AC-NEG-3), pas un oubli.

                    ⚠️ Masquable par la composition tenant (ADR-05) : la valeur du store
                    n'est PAS remise au défaut pour autant — elle dort, et la carte
                    continue de la respecter. C'est le curseur qui disparaît, pas le
                    réglage. */}
                {showOpacity && (
                <div className="px-3 pt-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-gray-600">
                      Opacité {Math.round(choroplethOpacity * 100)} %
                    </span>
                    {/* AC3 — l'« aperçu » : masquer le temps du geste, restaurer au
                        relâchement. C'est ce bouton qui fait du plancher 0 un GESTE plutôt
                        qu'un réglage à remonter à la main cran par cran. */}
                    <button
                      type="button"
                      // ⚠️ **Filtre du bouton de pointeur** (correctif de revue `-g2`) : un
                      // clic DROIT ou milieu émet bien `pointerdown`, mais le menu contextuel
                      // natif s'ouvre et aucun `pointerup` n'est délivré ; le clic droit ne
                      // donne pas non plus le focus, donc `blur` ne rattrape rien. Sans ce
                      // filtre, un mis-clic à deux doigts masquait la carte pour de bon.
                      //
                      // ⚠️ **`setPointerCapture`** : la cible fait 13 px dans une sidebar
                      // étroite — sortir du bouton en gardant l'appui y est le cas NOMINAL,
                      // pas le cas limite. Sans capture, `pointerleave` se déclenchait au
                      // premier tressaillement de main et l'aperçu clignotait au lieu de tenir.
                      // Avec elle, le `pointerup` revient TOUJOURS à ce bouton ; les filets
                      // `leave`/`cancel` restent en place pour le cas où la capture échoue.
                      //
                      // ⚠️ `button !== 0` SEUL, jamais `!e.isPrimary` en plus : `isPrimary`
                      // vaut `false` par défaut dans un `PointerEvent` construit, donc le
                      // tester ferait passer la suite au vert sur un bouton mort en test tout
                      // en marchant en navigateur — le pire des deux.
                      onPointerDown={(e) => {
                        if (e.button !== 0) return
                        // jsdom n'implémente pas la capture, et un navigateur la refuse sur un
                        // `pointerId` déjà relâché : l'aperçu ne doit pas dépendre de sa réussite.
                        try {
                          e.currentTarget.setPointerCapture?.(e.pointerId)
                        } catch {
                          /* capture indisponible : les filets leave/cancel prennent le relais */
                        }
                        apercuMasquer()
                      }}
                      onPointerUp={apercuRestaurer}
                      // ⚠️ `pointerleave` ET `pointercancel` : sortir du bouton en gardant le
                      // doigt/la souris enfoncés n'émet PAS de `pointerup` sur lui quand la
                      // capture n'a pas pu être posée. Sans ces deux filets, la carte restait
                      // masquée jusqu'au prochain clic — un bouton « aperçu » qui cache la
                      // carte pour de bon.
                      onPointerLeave={apercuRestaurer}
                      onPointerCancel={apercuRestaurer}
                      // ⚠️ Le clavier ne produit pas de `pointerdown` : sans ces deux
                      // handlers, l'affordance serait focusable et strictement inerte —
                      // exactement le « bouton qui ment » que le lot entier combat.
                      // `e.repeat` est ignoré : maintenir Espace émet des `keydown` en rafale,
                      // et chacun re-mémoriserait 0 comme « valeur précédente ».
                      onKeyDown={(e) => {
                        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) apercuMasquer()
                      }}
                      onKeyUp={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') apercuRestaurer()
                      }}
                      // Filet de dernier recours : perdre le focus pendant l'appui (Alt+Tab,
                      // clic ailleurs) ne doit jamais laisser la carte masquée sans que rien
                      // n'ait l'air d'être en cours.
                      onBlur={apercuRestaurer}
                      disabled={controlesInoperants}
                      aria-disabled={controlesInoperants}
                      title="Masquer l’analyse le temps du geste"
                      className="rounded p-0.5 text-gray-500 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                    >
                      <EyeOff size={13} aria-hidden="true" />
                      <span className="sr-only">Aperçu sans l’analyse</span>
                    </button>
                  </div>
                  <input
                    type="range"
                    // ⚠️ AC1 / D1 — voir le bloc de décision ci-dessus avant de remonter ce 0.
                    min={OPACITY_DOMAIN_VISITEUR.min}
                    max={OPACITY_DOMAIN_VISITEUR.max}
                    step={0.05}
                    value={choroplethOpacity}
                    // ⚠️ `setChoroplethOpacityByUser`, JAMAIS `setChoroplethOpacity` (AC2) :
                    // c'est lui qui arme `choroplethOpacityTouched` et empêche le seed admin
                    // de reposer sa valeur par-dessus au prochain changement de métrique — ou
                    // à la prochaine résolution de `choroplethColorConfig`, dont l'identité
                    // change sans que ses valeurs changent. Se tromper de setter ne casse rien
                    // de visible : le curseur se remet simplement à sauter, un jour.
                    onChange={(e) => setChoroplethOpacityByUser(parseFloat(e.target.value))}
                    disabled={controlesInoperants}
                    aria-disabled={controlesInoperants}
                    aria-label="Opacité du choroplèthe"
                    // ⚠️ AC8 — `aria-valuetext` et non la seule valeur : un lecteur d'écran
                    // qui annonce « zéro » laisse l'utilisateur dans EXACTEMENT l'ambiguïté
                    // que l'AC d'origine craignait (masqué ? désactivé ?), celle que la
                    // légende ne lève que pour les voyants.
                    aria-valuetext={opacityValueText(choroplethOpacity)}
                    // ⚠️ AC7 × AC9 — `disabled` retire le curseur de l'ordre de tabulation :
                    // sans ce rattachement, l'utilisateur clavier ne rencontrait JAMAIS le
                    // contrôle et la phrase qui explique son inertie n'était annoncée à
                    // personne. La story reproche exactement ça au plancher 50 % au titre
                    // d'AC8 — le même reproche vaut ici.
                    aria-describedby={controlesInoperants ? 'choropleth-opacite-inerte' : undefined}
                    className="w-full accent-[var(--color-accent)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  {/* AC7 — les contrôles restent VISIBLES, jamais retirés du DOM : les cacher
                      ferait sauter la mise en page au franchissement du seuil et rendrait le
                      retour désorientant. On dit pourquoi ils sont inertes, on ne les efface pas.

                      ⚠️ **Le message nomme la VRAIE cause** (correctif de revue `-g2`) : dire
                      « à ce niveau de zoom » quand la cause est une sélection de territoire
                      envoie le visiteur dézoomer, ce qui ne ramène rien — c'est le mensonge
                      actionnable que `-g1` a supprimé de la légende, et qu'il ne faut pas
                      réintroduire un cran plus loin dans la sidebar. */}
                  {causeInoperance !== null && (
                    <p
                      id="choropleth-opacite-inerte"
                      className="mt-1 text-xs text-gray-500 leading-snug"
                    >
                      {causeInoperance === 'zoom'
                        ? 'Sans effet à ce niveau de zoom : l’analyse est masquée.'
                        : 'Sans effet tant qu’un territoire est sélectionné : l’analyse est masquée.'}
                    </p>
                  )}
                </div>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
