// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Sentinelle de MONTAGE PARESSEUX — story `28-5.2` (Epic 28, Phase 5).
 *
 * Elle ne monte ses enfants que lorsque le lecteur les APPROCHE, et rend d'ici là le
 * `placeholder` qu'on lui donne. Écrite pour des cibles **mesurées**, une par une : la carte
 * d'occurrence de la fiche espèce, qui pèse 82 % du CPU de la page et 31 % de sa durée
 * vécue (`docs/perf/runs/2026-09-06T12-14Z.md`, 215 runs) ; puis la carte de la fiche taxon
 * (story `backlog-sommaire-2`, `mesures/2026-10-18-sommaire-2/releve.md`), dont le canvas
 * monté d'office se faisait composer, puis relire à chaque image par un compositeur logiciel,
 * dès qu'il entrait dans la marge de peinture du navigateur (fenêtre + 4 000 px à 1 440 × 900).
 *
 * ⛔ **Ce n'est PAS un moteur de rendu paresseux générique, et il ne doit pas le
 * devenir.** Le différentiel `?stats=` de 28-5.1 a mesuré que l'appliquer aux
 * graphiques achèterait **3,1 %** en 3G : acheter un moteur pour 3 %, c'est la mauvaise
 * branche parce que la plus intuitive. Sa liste d'importeurs est donc **gardée**
 * (`montageAuDefilementCablage.28-5.2.test.ts`, R2, égalité stricte) : le jour où une
 * nouvelle cible est proposée, la garde rougit et OBLIGE à décider sur mesure, au lieu de
 * laisser un moteur se répandre sans mesure.
 *
 * ⛔ **Aucune condition de largeur, de gabarit ni d'appareil ici, jamais** (D4 de la
 * story, D6/D7 de l'Epic) : le comportement est IDENTIQUE sur tous les écrans. Un
 * `if (isMobile)` serait une composition dépendante du viewport déguisée en
 * optimisation. Le gain, lui, est mesuré sur téléphone — c'est la MESURE qui est
 * mobile, pas le CODE. Verrouillé par la règle R1 de la même garde.
 *
 * ⚠️ **Mécanique M-A, et c'est la MESURE qui l'a choisie**, pas la prudence : T0 place
 * le bord haut de la carte à **5 114 px** sur un document de 5 718 px
 * (`docs/perf/runs/2026-09-07T12-37Z.md`), soit cinq écrans et demi sous le premier.
 * Un `IntersectionObserver` seul suffit donc, et le report au repos de la branche M-B
 * aurait rendu la carte plus tardive pour tout le monde sans rien acheter.
 *
 * ⛔ **`rootMargin` MODESTE, et il ne se gonfle pas.** Une marge qui couvrirait le
 * premier écran EST un montage immédiat, écrit de façon à ne pas se voir.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Anticipation du montage. 200 px = un quart d'écran de téléphone : de quoi laisser le
 * chunk et le style partir avant que la carte n'entre vraiment dans le champ, sans
 * jamais entamer le premier écran (844 px).
 */
export const MARGE_ANTICIPATION_MONTAGE = '200px'

export interface MontageAuDefilementProps {
  /**
   * Rendu tant que la sentinelle n'a pas déclenché.
   *
   * ⚠️ **Il doit avoir une HAUTEUR, et ce n'est pas une question de confort visuel.**
   * `ancresMesurables()` (`useCurrentSection.ts:101-107`) EXCLUT du compte du sommaire
   * toute ancre de hauteur nulle dès qu'une ancre de la page en a une. Un placeholder
   * vide ferait tomber la section « Carte » à 0 dans le `k/N` du sommaire de 28-3.2,
   * **sans que rien ne rougisse** : le repli du même helper est « pas de mesure
   * disponible ⇒ on compte », et jsdom rend toutes les boîtes à 0. Le défaut se voit
   * en navigateur, ou pas du tout.
   */
  placeholder: ReactNode
  children: ReactNode
}

export default function MontageAuDefilement({ placeholder, children }: MontageAuDefilementProps) {
  const [monte, setMonte] = useState(false)
  const ancre = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    // ⛔ **Une fois monté, on ne redescend JAMAIS.** Démonter la carte quand elle
    // ressort du viewport ferait re-payer, à chaque aller-retour de défilement,
    // l'instanciation WebGL, le style MapTiler distant, les tuiles et les deux appels
    // `/api/especes/[cd_ref]/{points,mailles}` (F11 de la story).
    //
    // ⚠️ **Le chunk `maplibre-gl` n'est PAS de la liste, et le croire est l'erreur que
    // cette story a failli graver** (corrigé en revue adverse le 2026-09-07 ; F11 et le
    // rapport l'affirmaient tous deux). `EspeceMapClientLoader.tsx:17` importe
    // `ESPECE_MAP_HEIGHT_CLASSES` **depuis `EspeceMap`** — un import de VALEUR, donc une
    // arête de module statique vers `import * as maplibregl from 'maplibre-gl'`. `next/dynamic`
    // diffère le **rendu**, jamais la découverte du module : le chunk part au chargement,
    // montage paresseux ou non. C'est l'objet de l'item différé `28-5.2-F`, et c'est
    // précisément la classe d'erreur que F7 de la story dénonce chez `28-3.6-G` : une
    // mécanique affirmée par raisonnement, jamais vérifiée dans le graphe de modules.
    if (monte) return

    // ⛔ **Pas d'`IntersectionObserver` disponible ⇒ ON MONTE** (D3, patron
    // `useCurrentSection.ts:284` et `ChoroplethTaxoSearch.tsx:267`). Le repli inverse
    // ferait disparaître la carte en jsdom, en rendu serveur et sur tout navigateur sans
    // IO — **silencieusement**, et il emporterait avec lui les deux assertions
    // `espece-map` de `FicheEspeceContent.test.tsx`.
    //
    // ⚠️ Le calcul est fait DANS l'effet et non en état initial : posé en initialiseur
    // paresseux, il vaudrait `true` au rendu serveur (Node n'a pas d'IO) et `false` à
    // l'hydratation, c'est-à-dire une divergence d'hydratation sur le seul nœud que ce
    // composant existe pour contrôler.
    if (typeof IntersectionObserver === 'undefined') {
      setMonte(true)
      return
    }

    const el = ancre.current
    if (!el) return

    const observateur = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          if (e.isIntersecting) {
            setMonte(true)
            return
          }
        }
      },
      { rootMargin: MARGE_ANTICIPATION_MONTAGE, threshold: 0 },
    )
    observateur.observe(el)
    return () => observateur.disconnect()
  }, [monte])

  // ⚠️ **Un élément TRUTHY, toujours, jamais `null` — mais PAS pour la raison qu'on croit.**
  // La story (F4, condition 1) et ses tests affirmaient que rendre `null` ferait disparaître
  // l'ancre `data-section="cartographie"` du sommaire. **C'est faux au point d'accrochage
  // retenu** (D2), et la mutation le prouve : le `data-section` conditionnel de
  // `FicheCrossFilterBindingBase.tsx:609-613` teste ce que rend `renderStat('fiche.map')`,
  // or `FicheCrossFilterBinding.tsx:310-329` retourne la `<EspeceCarteOccurrenceSection>`
  // INCONDITIONNELLEMENT — la sentinelle vit à l'intérieur, ce qu'elle rend n'entre jamais
  // dans ce test. (Relevé en revue adverse le 2026-09-07 : sentinelle mutée en `null`, le
  // test d'AC4 restait vert.)
  //
  // ⛔ **La règle reste vraie, et elle vaut pour DEUX raisons qui, elles, mordent** : (1) un
  // `null` laisserait la grille rendre une cellule vide et **sans hauteur**, ce qui exclut
  // l'ancre du compte du sommaire par `ancresMesurables()` — le défaut réel, et il est muet ;
  // (2) elle redeviendrait la raison affichée ci-dessus le jour où la sentinelle remonterait
  // au niveau de la grille. Ne pas déplacer la sentinelle sans relire ce paragraphe.
  //
  // `data-montage` n'est pas décoratif : le placeholder est, par construction, le MÊME markup
  // que celui du `loading:` de `EspeceMapClientLoader` (hauteur, `role="status"`, `aria-busy`).
  // Sans ce discriminant, une spec E2E qui vérifie « placeholder présent, carte absente » reste
  // **verte après retrait de la sentinelle**, pendant le simple chargement du chunk : elle
  // témoignerait d'un montage paresseux disparu (relevé en revue adverse le 2026-09-07).
  return (
    <div ref={ancre} data-montage={monte ? 'fait' : 'differe'}>
      {monte ? children : placeholder}
    </div>
  )
}
