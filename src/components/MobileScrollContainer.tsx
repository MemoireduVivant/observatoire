// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useRef, useState, useCallback, useEffect, type ReactNode } from 'react'
import { useSyncScroll } from '@/hooks/useSyncScroll'
import { EtatVideProvider } from '@/contexts/EtatVideChartContext'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'

interface MobileScrollContainerProps {
  minWidth?: number
  syncGroup?: string
  children: ReactNode
}

/**
 * Tolérance, en pixels, sur les deux extrémités du défilement.
 *
 * ⚠️ **Une seule constante pour les deux bords.** Le seuil de 2 px existait déjà pour le
 * bord droit (« a-t-on atteint la fin ? ») ; le bord gauche le reprend à l'identique
 * plutôt que d'en inventer un second. Deux seuils voisins qui divergent d'un pixel
 * produisent une asymétrie que personne ne sait expliquer six mois plus tard.
 */
const SEUIL_BORD_PX = 2

/**
 * Wrapper de défilement horizontal pour un graphique qui déclare une largeur minimale.
 *
 * Le défilement s'active **par la MESURE**, jamais par un seuil d'écran (story 28-1.4,
 * décision D5) : dès que la boîte est plus étroite que le minimum du graphique, elle
 * défile ; sinon elle est totalement transparente (aucune classe, aucun `min-width`).
 *
 * ⛔ **Le critère est `clientWidth < minWidth`, PAS `scrollWidth > clientWidth`.**
 * `scrollWidth` a l'air plus naturel — il est même déjà lu par `mesurerAffordance` juste
 * en dessous — mais une fois le `min-width` inline posé sur la piste, il reste supérieur
 * à `clientWidth` tant que la classe est là : le critère se prouve vrai à lui-même et le
 * retour en arrière n'arrive JAMAIS quand la fenêtre s'élargit. `clientWidth` du scroller
 * est la largeur de la BOÎTE, indépendante de son contenu : le seul repère stable.
 *
 * ⚠️ **Pourquoi la mesure et pas `sm:` (640px).** La version d'origine coupait le
 * défilement par classe CSS dès 640px, alors qu'entre 640 et 1023 la zone graphique fait
 * 544 à 672px pour des `mobileMinWidth` déclarés jusqu'à 700 : dans tout le gabarit moyen,
 * un graphique était comprimé SANS aucun défilement — l'état que la règle R4 de l'Epic 28
 * existe pour interdire. Aucun test ne pouvait le voir : le rendu était valide.
 *
 * ⚠️ **`overflow-x-auto` doit rester une CLASSE, jamais un `style={{ overflowX }}`** :
 * `e2e/responsive-mobile.spec.ts` sélectionne `.overflow-x-auto` pour prouver le
 * défilement. Le passer en style inline rendrait ce test rouge sans raison lisible, et le
 * réflexe serait de « réparer le sélecteur » — c'est-à-dire de perdre la seule preuve E2E
 * qui existe sur ce composant.
 *
 * ── L'affordance (story 28-2.4, règle R4 « avec affordance visible ») ────────
 * Trois signaux, tous conditionnés à `actif` (la boîte défile ET son contenu n'est pas un
 * état vide) : un gradient à gauche dès qu'on a laissé du contenu derrière soi, un
 * gradient à droite tant qu'il en reste devant, et une barre de position qui dit quelle
 * fraction de la largeur on regarde. Avant elle, le seul signal était le gradient droit :
 * rien ne disait qu'on avait défilé, ni où on en était.
 */
export default function MobileScrollContainer({
  minWidth,
  syncGroup,
  children,
}: MobileScrollContainerProps) {
  /**
   * Les deux gradients, en deux booléens SÉPARÉS.
   *
   * ⛔ Ils démarrent tous deux à `false` : au premier rendu, la piste n'a pas encore son
   * `min-width`, donc rien ne déborde — affirmer « il y a du contenu à droite » serait une
   * prémisse fausse, et la barre de position en dépend désormais. (`showGradient`
   * démarrait à `true` ; c'était sans effet visible, `defile` démarrant à `false`, mais
   * c'était faux.)
   */
  const [gradientGauche, setGradientGauche] = useState(false)
  const [gradientDroite, setGradientDroite] = useState(false)
  /** La boîte est-elle trop étroite pour le minimum déclaré ? Mesuré, jamais déduit. */
  const [defile, setDefile] = useState(false)
  /**
   * Combien d'enfants se déclarent « état vide » (28-2.4/D4).
   *
   * ⚠️ Un COMPTEUR, pas un booléen : rien n'interdit à une carte de monter deux états
   * vides (un par sous-graphique). Avec un booléen, le démontage du premier rendrait le
   * défilement alors que le second est encore là.
   */
  const [nbVides, setNbVides] = useState(0)
  const internalRef = useRef<HTMLDivElement>(null)
  /**
   * La BOÎTE mesurée : l'enveloppe extérieure, que rien de ce composant n'élargit.
   *
   * ⛔ **Pas le scroller.** Dans une stat sans cadre, sous 640 px, le scroller s'élargit au
   * bord de l'écran QUAND il défile (`data-defile-bord`, règle de `globals.css`, story
   * backlog-smartphone-12). Mesuré, il ferait dépendre la décision de son propre effet : un
   * plancher entre la largeur de la zone et celle de l'écran (374 < 380 ≤ 390 à 390 px)
   * ferait basculer le défilement à chaque image. L'enveloppe a la largeur de la zone, avant
   * comme après.
   */
  const boiteRef = useRef<HTMLDivElement>(null)
  const pouceRef = useRef<HTMLDivElement>(null)
  const syncRef = useSyncScroll(syncGroup)

  const contenuVide = nbVides > 0
  /** La seule condition de rendu de tout ce qui suit : nommée une fois, lue partout. */
  const actif = defile && !contenuVide
  /**
   * Le défileur va-t-il au bord de l'écran (`data-defile-bord`, backlog-smartphone-12) ?
   *
   * ⛔ **Jamais pendant la capture PNG.** `toPng` peint la zone graphe à sa boîte : un défileur
   * élargi de 8 px de chaque côté, piste à 16 px, y laisserait une bande vide de 8 px à gauche
   * (AC9). Le bord est un geste d'écran ; en `export-capture`, la zone se peint comme avant.
   */
  const { mode } = useChartRenderMode()
  const auBord = actif && mode !== 'export-capture'

  // Combine internal ref and sync ref
  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      ;(internalRef as React.MutableRefObject<HTMLDivElement | null>).current = node
      if (syncRef && 'current' in syncRef) {
        ;(syncRef as React.MutableRefObject<HTMLDivElement | null>).current = node
      }
    },
    [syncRef]
  )

  /**
   * ⛔ **Référence STABLE (`[]`), publiée telle quelle comme valeur du Provider.**
   * Un objet littéral (`value={{ signaler }}`) serait recréé à chaque rendu et ferait
   * re-rendre les 48 consommateurs de `NoDataAnimation` à chaque frame de défilement —
   * le défaut exact que 28-2.3 vient de fermer sur `ChartRenderProvider`.
   */
  const signalerEtatVide = useCallback((vide: boolean) => {
    setNbVides((n) => (vide ? n + 1 : Math.max(0, n - 1)))
  }, [])

  /**
   * Le point de vérité unique de l'affordance : les deux gradients ET la barre.
   *
   * ⛔ **La barre s'écrit par `ref`, jamais par un `setState`.** Un défilement au doigt
   * émet ~60 événements par seconde. Les gradients ne changent qu'aux deux extrémités
   * (donc un `setState` rare, acceptable) ; la barre change à CHAQUE frame. L'écriture
   * directe du style coûte zéro rendu React, sur les trois surfaces à la fois. Le
   * raccourci « React bailera de toute façon, `children` est la même référence » est vrai
   * aujourd'hui et cesserait de l'être le jour où ce composant recevrait une prop dérivée
   * d'un état parent.
   */
  const mesurerAffordance = useCallback(() => {
    const el = internalRef.current
    if (!el) return
    const { scrollLeft, scrollWidth, clientWidth } = el

    // ⛔ **`scrollLeft` est BORNÉ avant tout calcul, et ce n'est pas de la prudence
    // décorative.** Sur iOS Safari, et au trackpad sur macOS, l'**overscroll élastique**
    // sort la valeur de ses bornes pendant TOUT le geste : négative au bord gauche,
    // supérieure à la course au bord droit. Le pouce recevrait alors un `left` négatif, ou
    // un `left + width > 100 %` — et sa piste ne porte aucun `overflow-hidden` : il sortirait
    // visiblement de la carte, sur la cible même de l'Epic 28 (un téléphone).
    //
    // ⚠️ C'est aussi ce qui rend la borne `left + width ≤ 100 %` vraie INCONDITIONNELLEMENT,
    // et non « vraie tant que le navigateur reste dans ses bornes ». L'analyse statique de
    // F10 (baseline du détecteur de débordement tenue à 0) repose sur cette borne : sans le
    // clamp, elle n'était démontrée que sur le cas au repos, c'est-à-dire jamais pendant le
    // geste qu'elle décrit.
    //
    // ⚠️ Dans les bornes — donc dans tous les tests et sur tout défilement au repos — le
    // clamp est l'IDENTITÉ : il ne change aucun comportement existant, il en ferme un
    // inatteignable en jsdom, où `scrollLeft` est un getter que le test pose lui-même.
    const course = Math.max(0, scrollWidth - clientWidth)
    const position = Math.min(Math.max(scrollLeft, 0), course)

    setGradientGauche(position > SEUIL_BORD_PX)
    setGradientDroite(position < course - SEUIL_BORD_PX)

    const pouce = pouceRef.current
    if (!pouce || scrollWidth <= 0) return
    // ⛔ Le `left` est `position / scrollWidth`, JAMAIS `position / (scrollWidth -
    // clientWidth)` : cette seconde formule normalise la PROGRESSION (0 à 1), pas la
    // position, et fait sortir le pouce de la piste par la droite en fin de course.
    pouce.style.width = `${(clientWidth / scrollWidth) * 100}%`
    pouce.style.left = `${(position / scrollWidth) * 100}%`
  }, [])

  // Check gradient visibility on mount and resize
  useEffect(() => {
    if (!minWidth) return
    const el = boiteRef.current
    if (!el) return

    const mesurer = () => {
      // ⛔ La BOÎTE contre le minimum du graphique — voir la docstring : `scrollWidth`
      // ici rendrait la décision irréversible, et le scroller la rendrait instable (`boiteRef`).
      setDefile(el.clientWidth < minWidth)
      mesurerAffordance()
    }

    mesurer()

    const observer = new ResizeObserver(mesurer)
    observer.observe(el)
    return () => observer.disconnect()
  }, [minWidth, mesurerAffordance])

  // ⚠️ **Second passage, APRÈS que `actif` a posé (ou retiré) le `min-width`.** Sans lui
  // le gradient ne s'afficherait JAMAIS au premier rendu : à ce moment la piste n'a pas
  // encore son `min-width`, donc `scrollWidth === clientWidth`, donc « rien ne déborde » —
  // et le `ResizeObserver` ne rattrape rien, puisque c'est la piste INTERNE qui s'élargit,
  // pas la boîte observée. L'affordance n'apparaissait qu'au premier geste de défilement,
  // c'est-à-dire après le moment où elle sert. (Avant 28-1.4, la classe CSS posait le
  // `min-width` dès le premier rendu, et la question ne se posait pas.)
  //
  // ⚠️ La dépendance est `actif`, pas `defile` : un état vide qui apparaît (ou disparaît)
  // pose ou retire le `min-width` exactement comme le fait `defile`, et il le fait SANS
  // qu'aucune boîte ne change de taille — le `ResizeObserver` ne le verrait pas non plus.
  // C'est aussi cette passe qui remplit la barre la première fois : le pouce n'existe dans
  // le DOM qu'une fois `actif` vrai, donc après le rendu que ce même passage suit.
  useEffect(() => {
    if (!minWidth) return
    mesurerAffordance()
  }, [actif, minWidth, mesurerAffordance])

  // If no minWidth, render children directly (no scroll wrapper needed)
  if (!minWidth) {
    return <>{children}</>
  }

  return (
    <div ref={boiteRef} className="h-full">
    {/* `data-defile-bord` : sous 640 px, dans une stat sans cadre, la règle de `globals.css`
        porte cette racine jusqu'au bord de l'écran, voiles et barre compris, et fait commencer
        la piste à 16 px (P4-2, backlog-smartphone-12). Posé seulement quand il défile : un
        graphique qui tient reste aligné sur le contenu fixe. Partout ailleurs, sans effet. */}
    <div className="relative h-full" {...(auBord ? { 'data-defile-bord': '' } : {})}>
      <div
        ref={setRefs}
        onScroll={mesurerAffordance}
        // ⛔ `role="group"`, JAMAIS `role="region"` : un `region` nommé est un LANDMARK, et
        // une fiche monte jusqu'à 29 cartes. Leur donner à toutes le même nom fabriquerait
        // 29 repères de navigation identiques — le défaut exact que la story 28-3.8 existe
        // pour interdire (garde G9 / item différé D22). `group` porte le nom sans créer de
        // repère. Le rôle est nécessaire : un `aria-label` sur un `div` générique est, par
        // la spec ARIA, ignorable par les technologies d'assistance.
        //
        // Conditionnel, parce que poser `tabIndex={0}` inconditionnellement ajouterait 29
        // arrêts de tabulation sur un écran large où RIEN ne défile.
        {...(actif
          ? { tabIndex: 0, role: 'group', 'aria-label': 'Graphique défilable horizontalement' }
          : {})}
        // ⚠️ `overflow-y-clip` est délibéré et ne se retire pas (28-2.4/D5) : c'est lui qui
        // garantit que le geste vertical de page n'est jamais capturé par le scroller. Si un
        // contenu paraît coupé en bas, le remède est une hauteur de carte, pas un changement
        // d'`overflow` — `overflow-x: auto` + `overflow-y: visible` est de toute façon
        // illégal en CSS (le `visible` y est calculé en `auto`).
        className={`h-full${actif ? ' overflow-x-auto overflow-y-clip' : ''} scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100`}
      >
        <div className="h-full" style={actif ? { minWidth: `${minWidth}px` } : undefined} {...(auBord ? { 'data-piste-defile': '' } : {})}>
          <EtatVideProvider value={signalerEtatVide}>{children}</EtatVideProvider>
        </div>
      </div>
      {/* Gradient GAUCHE — visible dès qu'on a laissé du contenu derrière soi.
          ⛔ Sa classe de direction (`bg-linear-to-r`) DOIT différer de celle du gradient
          droit (`bg-linear-to-l`) : les deux assertions historiques de
          `MobileScrollContainer.test.tsx` sélectionnent le gradient PAR sa direction. Leur
          donner la même classe rendrait le témoin « aucun gradient » vert par accident, et
          ferait perdre à l'autre la capacité de dire LEQUEL des deux il a trouvé. */}
      {actif && gradientGauche && (
        <div className="pointer-events-none absolute left-0 inset-y-0 w-6 bg-linear-to-r from-white/50 to-transparent" />
      )}
      {/* Gradient DROIT — visible tant qu'il reste du contenu devant. `w-6` et non `w-8` :
          8 px rendus au graphique sur une boîte de 310, c'est une colonne d'étiquettes.
          `from-white/50` et non `/80` : la carte est un verre (`.modern-card`) posé sur un
          fond animé, un blanc à 80 % y fait un pansement opaque au lieu d'un fondu. */}
      {actif && gradientDroite && (
        <div className="pointer-events-none absolute right-0 inset-y-0 w-6 bg-linear-to-l from-white/50 to-transparent" />
      )}
      {/* Barre de position — HORS du scroller (dedans, elle défilerait avec le contenu).
          Couleurs neutres : elle n'encode aucune donnée, elle n'emprunte donc ni
          `--color-primary` ni `--color-accent`, réservés au sens. */}
      {actif && (
        <div className="pointer-events-none absolute bottom-0 inset-x-0 h-0.5 bg-black/5">
          <div
            ref={pouceRef}
            className="absolute top-0 h-full bg-black/20 rounded-full"
            style={{ width: 0 }}
          />
        </div>
      )}
    </div>
    </div>
  )
}
