// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **La légende du choroplèthe de mailles**, partagée par la carte de fiche et la carte de
 * territoire.
 *
 * Extraite de `EspeceMap.tsx` (story B10, AC10 à AC14) par
 * `backlog-perf-carte-mailles-territoire` (B12b, AC16). ⛔ **Extraite, jamais recopiée** : la
 * directive du dépôt (2026-06-30, mémoire `feedback_defork_chart_actions_export`) est parité
 * stricte et code partagé, et la revue adverse de B10 a laissé ici **quatre correctifs** dont
 * chacun aurait dû être ré-appliqué à la main dans un second exemplaire — c'est-à-dire quatre
 * occasions de diverger en silence. Ils sont commentés un par un plus bas.
 *
 * ⚠️ Elle vit dans `src/components/carte/**` comme `ObsPointTooltip`, l'autre brique partagée par
 * les deux cartes. ⛔ Cette zone est **interdite de défaut de mode carte** (AC24 de B10) : une
 * légende ne décide pas ce que la carte montre à l'ouverture, elle explique ce qu'elle montre.
 */
import { useId, useState } from 'react'
import { Info } from 'lucide-react'
import type { EchelleChoropleth } from '@/lib/carteMaillesEchelle'
import { formatRange } from '@/lib/carteMaillesEchelle'
import { COTE_MAILLE_SERVIE } from '@/lib/grilleMailles'
import { POSITION_BAS_GAUCHE } from '@/lib/carte/positionBasDeCarte'
import { CIBLE_TACTILE_ETENDUE } from '@/lib/responsive/touchTargets'
import { EXPORT_EXCLUDE_ATTR } from '@/utils/exportCaptureFilter'

export interface MaillesLegendeProps {
  /** L'échelle calculée — `null` quand la carte est vide (le composant ne rend alors rien). */
  scale: EchelleChoropleth | null
  /**
   * Ce que la couleur MESURE, en toutes lettres et au singulier de l'unité.
   *
   * ⚠️ Les deux mondes comptent la même chose (« Observations ») mais pourraient diverger un
   * jour ; la TAILLE de la maille, elle, est **toujours** {@link COTE_MAILLE_SERVIE} et n'est pas
   * paramétrable — c'est le produit qui la décide, pas l'appelant.
   */
  unite?: string
  /**
   * Classes de POSITIONNEMENT de l'encart.
   *
   * ⚠️ Le défaut est `POSITION_BAS_GAUCHE` (backlog-smartphone-1, D3, D11) : au ras du bas au
   * repos, crédits repliés ; il remonte de la hauteur mesurée de la mention quand le visiteur la
   * déplie, et s'arrête avant le (i). Le territoire, lui, doit **empiler** cette légende avec le sélecteur de fond
   * de plan — les deux visaient le coin bas-gauche et se seraient recouvertes. ⛔ Empiler plutôt
   * que décaler d'une valeur magique : la hauteur de l'un dépend du nombre de classes, celle de
   * l'autre du nombre de groupes présents, et aucun décalage fixe ne serait juste deux fois.
   */
  positionClass?: string
}

/**
 * ⚠️ **Toujours dépliée, jamais un accordéon** (AC10 de B10) : une légende qu'il faut ouvrir est
 * une légende que personne n'ouvre, et une carte de densité sans échelle est un joli aplat qui ne
 * dit rien. Le ⓘ de backlog-smartphone-13 (P4-5) n'en fait pas un accordéon : il ne range que la
 * méthode (« N classes (quantiles) ») ; le titre, la barre, les bornes et l'aveu restent montrés.
 * Un seul rendu pour tous les gabarits et les deux cartes (D3), pas de variante « téléphone ».
 *
 * ⚠️ **Rendue seulement s'il y a des classes**, et ce n'est pas une contradiction avec « toujours
 * visible » : sur une carte vide il n'y a aucune classe à nommer, et un encart à titre et à vide
 * est le pire des trois états (doctrine `isCouchesPanelVisible`). Le prédicat est **unique**,
 * pour l'encart ET son contenu.
 */
export default function MaillesLegende({
  scale,
  unite = 'Observations',
  positionClass = POSITION_BAS_GAUCHE,
}: MaillesLegendeProps) {
  // backlog-smartphone-13 (D8) : l'ouverture du ⓘ est un état d'interface éphémère, local au
  // composant, jamais un état global. Les hooks précèdent le retour anticipé (règle des hooks).
  const [methodeOuverte, setMethodeOuverte] = useState(false)
  const idMethode = useId()
  if (!scale || scale.colors.length === 0) return null

  return (
    <div className={`${positionClass} max-w-[min(20rem,calc(100%-1.5rem))] bg-white/95 rounded-lg shadow-md px-3 py-2`}>
      {/* AC11 — l'unité en toutes lettres. ⛔ C'est ICI, et nulle part ailleurs, que vit la taille
          de la grille : la sortir du bouton est ce qui permet à une maille adaptative de la faire
          varier sans rendre le contrôle lui-même instable.
          ⚠️ Depuis B12b elle est DÉRIVÉE de `grilleMailles.ts` et n'est plus écrite en toutes
          lettres : la garde de B13' cherche les CODES (`'M10'`), pas la prose « 10 km », donc une
          bascule de grille laissait cette phrase mentir sur une carte par ailleurs juste.
          backlog-smartphone-13 (D8) — le ⓘ vit sur CETTE ligne, jamais sur celle de l'aveu. C'est
          un bouton, pas un survol (R-1) : un doigt n'a pas de survol. Sa cible de 44 × 44 est
          ÉTENDUE par un pseudo-élément (`CIBLE_TACTILE_ETENDUE`) : un plancher `min-w`/`min-h`
          gonflerait la ligne et la légende, que P4-5 veut plus basse. Exclu des captures PNG
          (`EXPORT_EXCLUDE_ATTR`) : la carte du territoire s'exporte, un bouton n'a rien à y faire. */}
      {/* `gap-1` et non `gap-2` : sur la carte du territoire à 360, la légende est plafonnée par sa
          pile (254 px) et le titre (203,5 px) ne tenait plus sur une ligne avec 8 px d'écart. */}
      <div className="flex items-center justify-between gap-1">
        <p className="text-xs font-semibold text-gray-700">
          {unite} par maille de {COTE_MAILLE_SERVIE}
        </p>
        <button
          type="button"
          aria-label="Méthode des classes"
          aria-expanded={methodeOuverte}
          aria-controls={idMethode}
          onClick={() => setMethodeOuverte((o) => !o)}
          {...{ [EXPORT_EXCLUDE_ATTR]: '' }}
          className={`${CIBLE_TACTILE_ETENDUE} shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full text-gray-500 hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-offset-1`}
        >
          <Info size={14} aria-hidden="true" />
        </button>
      </div>

      {/* La MÉTHODE, derrière le ⓘ (P4-5) : la distribution est très dissymétrique, des classes de
          largeur égale rendraient une carte presque uniforme (AC12 de B10). `hidden` tant que le
          ⓘ est fermé : ni vue, ni lue ; l'énumération `sr-only` plus bas dit déjà le nombre de
          classes au lecteur d'écran. */}
      <p id={idMethode} hidden={!methodeOuverte} className="text-xs leading-snug text-gray-500 mt-1">
        {scale.colors.length} classe{scale.colors.length > 1 ? 's' : ''} (quantiles)
      </p>

      {/* AC12/AC13 — barre graduée aux BORNES RÉELLES (jamais un dégradé anonyme), sur la rampe du
          choroplèthe existant, aucune palette nouvelle. Format d'atlas : les nombres sont posés
          sous les FRONTIÈRES de classe, pas au centre des segments.
          ⚠️ `text-xs` (12 px) et non `text-[10px]` : le plancher typographique de 28-1.6 est un
          plancher, pas une préférence, et une échelle qu'on ne lit pas ne remplit aucune de ces
          fonctions. La largeur de colonne (`w-11`) en découle : elle tient cinq chiffres sans que
          deux bornes se chevauchent. `overflow-x-auto` est la soupape des cas extrêmes — la barre
          défile, elle ne pousse jamais la carte. */}
      <div className="mt-1.5 overflow-x-auto" aria-hidden="true">
        <div className="flex w-max">
          {scale.colors.map((color, i) => {
            const borneInf = i === 0 ? scale.min : scale.breaks[i - 1]
            return (
              <div key={i} className="flex flex-col w-11">
                <span className="h-2.5" style={{ backgroundColor: color }} />
                <span className="text-xs leading-tight tabular-nums text-gray-600">
                  {borneInf.toLocaleString('fr-FR')}
                </span>
              </div>
            )
          })}
          {/* ⚠️ La borne haute n'est posée QUE si elle diffère de la borne basse : sur une carte à
              maille unique — **2 426 taxons sur 11 437 (21,2 %)** sur une base réelle — min et max sont la
              même valeur, et la barre affichait « 3 » puis « 3 », c'est-à-dire un intervalle là où
              il n'y a qu'un nombre. */}
          {scale.max > scale.min && (
            <div className="flex flex-col items-end">
              <span className="h-2.5 w-0" />
              <span className="text-xs leading-tight tabular-nums text-gray-600">
                {scale.max.toLocaleString('fr-FR')}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* La barre est GRAPHIQUE (`aria-hidden`) : elle serait lue comme une file de nombres nus.
          Les mêmes classes, énoncées.
          ⛔ Le commentaire d'origine promettait « les mêmes classes, énoncées » — il mentait, et la
          revue adverse de B10 l'a mesuré : `formatRange` rendait la dernière classe « ≥ borne
          basse », si bien que le MAXIMUM (4 000 dans le cas mesuré) était lu par tout voyant sur la
          barre et n'existait pour AUCUN lecteur d'écran. Les deux surfaces énoncent désormais les
          mêmes bornes, depuis le même calcul. */}
      <p className="sr-only">
        {scale.colors.length} classe{scale.colors.length > 1 ? 's' : ''} :{' '}
        {scale.colors
          .map((_, i) =>
            formatRange(
              i === 0 ? scale.min : scale.breaks[i - 1],
              i < scale.breaks.length ? scale.breaks[i] : scale.max,
            ),
          )
          .join(' ; ')}
      </p>

      {/* AC12 — le nombre de classes est DÉCLARÉ, et la méthode avec lui : depuis
          backlog-smartphone-13 (P4-5), ils sont derrière le ⓘ, plus haut.
          AC14 — ⛔ et l'aveu qui compte le plus. Une maille sans observation n'est pas dessinée
          (la requête ne rend que des mailles qui en portent), donc la carte montre des trous.
          Absence de DONNÉE n'est pas absence d'ESPÈCE, et c'est le mensonge qu'une carte de mailles
          produit dès qu'on ne l'écrit pas.
          ⛔ backlog-smartphone-13 (D2, D9) : l'aveu est réduit à UNE ligne, mais il reste ÉCRIT, à
          toutes les tailles, sur les deux cartes. Jamais en `sr-only`, jamais derrière le ⓘ : ce
          qu'on range, c'est la méthode, pas l'avertissement. Gardien :
          `src/components/carte/__tests__/MaillesLegende.test.tsx`. */}
      <p className="text-xs leading-snug text-gray-500 mt-1">Mailles sans observation non affichées</p>
    </div>
  )
}
