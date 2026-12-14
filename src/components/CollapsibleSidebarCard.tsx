// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

/**
 * Fenêtre de SORTIE : délai entre « la card est déclarée fermée » et « la région
 * quitte le DOM ». 180 ms de transition + 20 ms de marge (D5).
 *
 * ⚠️ EXPORTÉE PARCE QUE LES TESTS L'IMPORTENT — jamais un `200` en dur dans une
 * assertion (AC2). Un test qui code le nombre en dur devient faux à la première
 * retouche de la signature, et son échec ressemble alors à un bug de produit.
 *
 * ⚠️ Elle doit rester ≥ à la durée de sortie CSS (`--collapse-duration`, définie
 * dans `globals.css`, qui reste la source de vérité de la signature) : c'est la
 * marge qui garantit qu'on ne retire pas le nœud pendant sa dernière image.
 */
export const EXIT_MS = 200

/** Layout effect côté navigateur, `useEffect` au rendu serveur (pas de warning SSR). */
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * Card de sidebar repliable — le moteur de dépli des cards « Couches » (25-2) puis
 * « À propos » côté espèces (25-3).
 *
 * ⚠️ Ce composant NE COMPOSE PAS `share/ui/Disclosure.tsx` (décision D1 de la story
 * 25-2, qui amende ADR-25-04) : `Disclosure` est non contrôlable par construction
 * (`useState(defaultOpen)`, aucune prop de pilotage), porte en dur son enveloppe
 * `rounded-xl border bg-white/40` et un header `text-sm font-medium` de tiroir de
 * modale. Le paramétrer pour cet usage aurait un blast radius sur toute la modale
 * Partager (6 call-sites + 3 composants qui dépendent de son démontage au repli),
 * pour ~25 lignes de logique. On RECOPIE donc son contrat a11y — sciemment, pas par
 * ignorance :
 *   - `<button type="button">` porteur d'`aria-expanded` + `aria-controls` ;
 *   - région révélée identifiée par cet id ;
 *   - chevron décoratif (`aria-hidden`), l'état étant porté par `aria-expanded` ;
 *   - contenu DÉMONTÉ au repli (pas `hidden`, pas `opacity-0`).
 * Règle de trois : si une 3ᵉ surface réclame ce moteur, extraire alors un hook
 * partagé. Pas avant.
 *
 * ⚠️ Le composant NE PORTE PAS `.modern-card` (décision D2) : l'enveloppe glassmorphic
 * reste chez l'appelant, qui l'a déjà dans les deux call-sites. L'ajouter ici
 * produirait une double enveloppe côté `/especes`.
 *
 * ⚠️ Le slot `footer` est rendu dans les DEUX états (décision D3 de 25-2) : la
 * signature « Une production Mémoire du Vivant » doit rester lisible card repliée.
 * ⚠️ Cette décision vaut pour la card QUI A un footer — elle n'oblige aucune autre
 * card à s'en donner un (amendement AC6 de 25-7 : la card « Territoires » n'en a pas).
 *
 * ⚠️ DÉGEL CHIRURGICAL (25-7 / D5) — l'AC12 de 25-5 gelait ce fichier. Ce gel est
 * levé pour DEUX modifications, et deux seulement :
 *   1. `contentClassName` — permet à la zone dépliable d'être `flex-1 min-h-0` dans
 *      une card `flex-col`. C'est ce qui tue le `max-h-[30vh]` de 25-5 (D4).
 *   2. `headerAccessory` — un nœud rendu EN FRÈRE du bouton de disclosure.
 * ⚠️ Une TROISIÈME (`labelHidden`) a existé le temps d'une revue navigateur, puis a
 * été RETIRÉE : le sélecteur de territoire est redescendu dans le corps de sa card,
 * et le libellé d'en-tête n'avait plus rien à céder. Le compte est donc bien de deux,
 * et ADR-25-02 n'est plus amendé.
 * Ont été explicitement REFUSÉS (D5/D6) : une prop `badge` (décorative — elle
 * n'agit sur rien, contrairement à l'accessoire qui porte le seul accès au choix du
 * type card repliée), le passage du démontage `{open && …}` à `hidden`, et un
 * `footer` pour les cards qui n'en ont pas. Ne pas rentrer par la fenêtre ce qui est
 * sorti par la porte : glisser un compteur dans `headerAccessory` REFAIT le `badge`.
 *
 * ⚠️ Sites d'appel (relevés le 2026-09-30, story backlog-mobile-2) : Territoires et Couches
 * (`Sidebar.tsx`), À propos espèce (`PanneauDescription`, monté aux deux gabarits), et Filtres
 * du tiroir étroit de `/especes` (`EspecesPageClient`, mode contrôlé, contrat inchangé). Le
 * « TROIS instances » qui figurait ici oubliait « Territoires » : toute modification de son
 * contrat se propage au monde espèce. C'est
 * pourquoi les deux ajouts sont des slots OPTIONNELS non rendus par défaut — le DOM
 * des call-sites qui ne les passent pas est inchangé.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * Le repos fermé = DÉMONTÉ. La sortie a un délai borné (EXIT_MS, `inert` pendant).
 * Test d'admission d'une future variante : « existe-t-il un état de REPOS où la
 * région est encore dans le DOM ? » Si oui → refusé (c'est `hidden` déguisé, D5/25-7).
 * Ne pas rentrer par la fenêtre ce qui est sorti par la porte.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * ⚠️ Ce que le différé N'EST PAS : `hidden`, `display: none`, `visibility: hidden`,
 * `content-visibility: hidden` ou `.sr-only` créent un état STATIONNAIRE — le
 * contenu vit indéfiniment dans le DOM et l'invariant « la région fermée n'existe
 * pas » est détruit, rien ne le rétablit. Le différé crée un état TRANSITOIRE et
 * AUTO-TERMINANT : l'invariant survit, affaibli d'une constante de temps.
 *
 * ⚠️ Le démontage est GARANTI, jamais conditionnel : aucun chemin ne laisse la
 * région montée si `open === false` au-delà du délai — y compris en
 * `prefers-reduced-motion`, où le délai vaut 0 et où l'on démonte SANS passer par
 * `closing` (D2). La règle universelle de `globals.css` neutralise le CSS ; elle ne
 * connaît pas le `setTimeout`, et un contenu fantôme qui traîne un cinquième de
 * seconde chez qui a demandé MOINS de mouvement est une régression d'a11y livrée au
 * nom du confort visuel.
 *
 * ⚠️ La machine vit EN CLAIR ici, pas dans un hook partagé (D7) : les 3 instances
 * ne réclament pas un moteur *partagé*, elles consomment déjà le même composant —
 * `CollapsibleSidebarCard` EST l'abstraction. Extraire depuis l'unique point de
 * partage ajouterait une indirection sans réduire aucune duplication. Le vrai
 * déclencheur à surveiller est le jour où `share/ui/Disclosure.tsx` voudrait la
 * même fenêtre de sortie ; ses trois consommateurs dépendent aujourd'hui du
 * remontage IMMÉDIAT, la lui imposer serait un changement fonctionnel gratuit.
 *
 * ⚠️ Aucune prop d'opt-in (`animated?: boolean`) — D6. Ce serait exactement ce que
 * D5 de 25-7 a refusé : ajouter une prop pour éviter de trancher un comportement.
 */

interface BaseProps {
  /** Libellé texte du déclencheur — accompagne TOUJOURS le chevron (ADR-25-02 :
   *  jamais un chevron nu, qui se confondrait avec le combobox territoire). */
  label: string
  /** Icône décorative devant le libellé. */
  icon?: React.ReactNode
  children: React.ReactNode
  /** Rendu dans les DEUX états, sous la région repliable (D3 de 25-2). */
  footer?: React.ReactNode
  /**
   * Contrôle rendu dans l'en-tête, EN FRÈRE du bouton de disclosure (25-7 / D3).
   *
   * ⚠️ FRÈRE, jamais ENFANT : un `<button>` dans un `<button>` est du HTML invalide
   * et casse le clavier (l'imbriqué devient inatteignable, l'externe intercepte
   * l'activation). C'est ce qui a tué la sortie « passer le sélecteur COMME titre de
   * la card » : le `label` est rendu DEDANS.
   *
   * ⚠️ Slot FONCTIONNEL, pas décoratif — il porte un contrôle que l'utilisateur ne
   * peut atteindre autrement quand la card est repliée. Un compteur (« · 142 ») y
   * serait le `badge` refusé par D5, réintroduit par une autre porte.
   */
  headerAccessory?: React.ReactNode
  /**
   * Card FIGÉE OUVERTE — plus un accordéon (story backlog-couches-composition-admin / ADR-07).
   *
   * ⚠️ TROISIÈME dégel chirurgical de ce fichier, et le seul admis depuis 25-7. Justification :
   * **un accordéon à UN SEUL membre n'est plus un accordéon**. Quand un tenant masque la card
   * « Couches », « Territoires » reste seule ; lui laisser son chevron et son `aria-expanded`
   * permettrait à l'utilisateur de replier la seule card restante et de regarder un écran vide,
   * sans rien pour la rouvrir. Ce n'est pas une variante cosmétique : c'est le retrait d'une
   * affordance qui n'a plus d'objet.
   *
   * ⚠️ Quand il est vrai : la région est TOUJOURS rendue, le heading n'est plus un `<button>`
   * (donc plus d'`aria-expanded`, plus d'`aria-controls`, plus de cible de clic), et le chevron
   * disparaît. Retirer le chevron en gardant le bouton laisserait un contrôle invisible mais
   * actionnable au clavier — le pire des deux mondes.
   *
   * ⚠️ Il PRIME sur `isExpanded`/`defaultOpen` : ce n'est pas une seconde source de vérité
   * concurrente mais un court-circuit, et l'appelant n'a donc rien à restructurer pour l'activer.
   * Côté `Sidebar` la cohérence est de toute façon garantie en amont — la normalisation
   * d'`expandedCard` rend `'couches'` inatteignable, donc `isExpanded` vaut déjà `true`.
   */
  staticOpen?: boolean
  /** Niveau du heading qui enveloppe le bouton. Défaut 4 (card « Couches »). */
  headingLevel?: 2 | 3 | 4
  className?: string
  /**
   * Classes de la RÉGION RÉVÉLÉE (25-7 / D4). Sans elle, la zone dépliable est un
   * `<div>` sans classe : dans une card `flex-col` elle prend sa hauteur de contenu
   * et ne peut pas absorber la place libre, ce qui obligeait 25-5 à plafonner le
   * choroplèthe en `max-h-[30vh]` (pansement mesuré, dissous par l'accordéon strict).
   * Passer `flex-1 min-h-0` ici, et la card ouverte occupe la hauteur disponible.
   */
  contentClassName?: string
}

/** Piloté par le parent (`expandedCard` côté Sidebar) — l'état ne vit PAS ici. */
type ControlledProps = { isExpanded: boolean; onToggle: () => void; defaultOpen?: never }
/**
 * Autonome — l'état vit ici.
 *
 * ⚠️ `defaultOpen` n'est lu QU'AU MONTAGE (sémantique React standard de `useState`,
 * mais SILENCIEUSE ici) : le changer sur un composant déjà monté ne rouvre ni ne
 * referme rien, sans erreur, sans warning et sans qu'aucun type ne bronche. Un
 * `defaultOpen={!isMobile}` se comporterait donc bien au premier rendu puis
 * ignorerait tout changement de viewport. Pour un dépli réellement PILOTÉ, passer
 * au mode contrôlé (`isExpanded` + `onToggle`) — c'est ce que fait `Sidebar`.
 * Verrouillé par le test « `defaultOpen` est figé au montage » (non-réaction au
 * `rerender`).
 */
type UncontrolledProps = { isExpanded?: never; onToggle?: never; defaultOpen: boolean }

/**
 * Union discriminante : « contrôlé ET non contrôlé » et « ni l'un ni l'autre » ne
 * sont pas des états représentables. C'est la traduction typée de « `defaultOpen`
 * obligatoire » (ADR-25-04) sans créer deux sources de vérité — aucun garde-fou
 * runtime, aucun `console.warn` : le compilateur est le seul gardien.
 */
export type CollapsibleSidebarCardProps = BaseProps & (ControlledProps | UncontrolledProps)

export default function CollapsibleSidebarCard({
  label,
  icon,
  children,
  footer,
  headerAccessory,
  staticOpen = false,
  headingLevel = 4,
  className,
  contentClassName,
  isExpanded,
  onToggle,
  defaultOpen,
}: CollapsibleSidebarCardProps) {
  // Appelé INCONDITIONNELLEMENT (règle des hooks) : en mode contrôlé il reste inerte.
  // ⚠️ Ne jamais le basculer aussi en mode contrôlé — deux sources de vérité
  // divergeraient dès que le parent refuse le toggle (cas réel : `Sidebar` résout
  // `onToggle` vers `null` OU vers `'couches'` selon l'état précédent).
  const [internalOpen, setInternalOpen] = useState(defaultOpen ?? false)
  const regionId = useId()

  // ⚠️ `staticOpen` court-circuite les deux modes (ADR-07) — voir la prop.
  const open = staticOpen || (isExpanded ?? internalOpen)
  const toggle = onToggle ?? (() => setInternalOpen((v) => !v))

  // ── Machine à TROIS états de la région dépliable (D1) ──────────────────────
  //
  //   `mounted` = la région est-elle dans le DOM ?      `phase` = comment elle s'y tient.
  //   open   : mounted=true,  phase='open'      (repos ouvert)
  //   entrée : mounted=true,  phase='entering'  → 'open' à l'image suivante
  //   sortie : mounted=true,  phase='closing'   → démontage après EXIT_MS
  //   fermé  : mounted=false                    (repos fermé — DÉMONTÉ, cf. en-tête)
  //
  // ⚠️ `phase` est initialisé à 'open' et JAMAIS à 'entering' au montage : une card
  // déjà ouverte au premier rendu (`defaultOpen`, ou `isExpanded` initial) ne doit
  // pas faire son entrée en fondu au chargement de la page. On anime des BASCULES,
  // pas des apparitions.
  const prefersReducedMotion = usePrefersReducedMotion()
  // ⚠️ Le SEUL endroit où `prefers-reduced-motion` entre dans le moteur (D2).
  const animated = !prefersReducedMotion
  const [mounted, setMounted] = useState(open)
  const [phase, setPhase] = useState<'entering' | 'open' | 'closing'>('open')

  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const enterRafRef = useRef<number | null>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useIsomorphicLayoutEffect(() => {
    if (open) {
      // Ré-ouverture PENDANT la sortie : on annule le timer et on reprend le nœud
      // en place — jamais de démontage/remontage, qui perdrait l'état des enfants
      // et ferait clignoter la région.
      if (exitTimerRef.current !== null) {
        clearTimeout(exitTimerRef.current)
        exitTimerRef.current = null
      }
      // La hauteur figée d'AC-NEG-2 doit être rendue au flux, sinon la région
      // rouverte reste bloquée à la taille qu'elle avait au moment du repli.
      if (innerRef.current) innerRef.current.style.height = ''
      if (!mounted) {
        setMounted(true)
        setPhase(animated ? 'entering' : 'open')
        return
      }
      // ⚠️ `=== 'closing'` et NON `!== 'open'` : cet effect re-tourne à chaque
      // changement de `phase`, donc `!== 'open'` écraserait le `'entering'` que la
      // branche juste au-dessus vient de poser — l'entrée ne s'animerait JAMAIS,
      // sans erreur et sans qu'aucun test de présence ne rougisse. La seule phase
      // qu'une ouverture doit annuler est une sortie en cours.
      if (phase === 'closing') setPhase('open')
      return
    }

    if (!mounted || phase === 'closing') return

    // ── AC5 — sauvetage du focus AVANT la pose d'`inert` ─────────────────────
    //
    // ⚠️ Sans ça, `inert` arrache le focus vers `<body>` et le `Tab` suivant
    // repart du haut du document.
    //
    // ⚠️ CIBLE = LE DÉCLENCHEUR DE CETTE CARD, pas celui de la card qui s'ouvre.
    // L'AC nomme la seconde ; l'atteindre exigerait que le composant connaisse son
    // FRÈRE, ce que D4 lui interdit (`PanneauDescription` l'utilise hors accordéon,
    // sans frère du tout). Le cas visé par l'AC se résout de lui-même : replier
    // « Territoires » depuis le clavier passe forcément par l'activation d'un
    // en-tête, donc le focus est DÉJÀ sur le bon bouton et la garde ci-dessous ne
    // se déclenche pas. Elle ne mord que sur les fermetures d'origine externe
    // (changement de config tenant, pilotage par le parent), où l'AC est muette et
    // où le déclencheur local est la seule cible honnête à portée.
    const inner = innerRef.current
    const actif = document.activeElement
    if (inner && actif instanceof HTMLElement && inner.contains(actif)) {
      triggerRef.current?.focus()
    }

    // ── AC-NEG-2 — pas de défilement parasite ────────────────────────────────
    //
    // À hauteur décroissante, le navigateur CLAMPE `scrollTop` : sans ce gel, la
    // liste des communes se voit remonter pendant que la fenêtre se referme. On
    // fige la hauteur du contenu en pixels : c'est la FENÊTRE qui se ferme (la
    // piste du grid), le contenu ne se comprime pas.
    //
    // ⚠️ SEULEMENT depuis le repos ouvert. Fermer pendant une ENTRÉE (rage-click :
    // ouvrir puis refermer en moins de deux images) mesurerait une région encore
    // clippée à `0fr`, donc figerait la hauteur à ~0 px — la sortie n'aurait plus
    // rien à parcourir et paraîtrait instantanée. Sans gel, l'item reste étiré par
    // la piste et la sortie repart honnêtement de là où l'entrée en était.
    // ⚠️ Le gel EXIGE le clip sur `.collapse-region` (globals.css) : une hauteur
    // explicite sur un item de grid l'emporte sur la piste, donc l'item déborde.
    if (inner && phase === 'open') inner.style.height = `${inner.offsetHeight}px`

    if (!animated) {
      // D2 — délai 0 : on démonte SANS passer par `closing`. Un `setTimeout(…, 0)`
      // est une macro-tâche, donc une image peut être peinte avec le contenu
      // encore là — exactement le fantôme qu'AC-NEG-5 interdit.
      setMounted(false)
      setPhase('open')
      return
    }

    setPhase('closing')
    exitTimerRef.current = setTimeout(() => {
      exitTimerRef.current = null
      setMounted(false)
      setPhase('open')
    }, EXIT_MS)
  }, [open, animated, mounted, phase])

  // Entrée : monter D'ABORD, animer à l'image SUIVANTE. Sans ce découplage, le
  // navigateur regroupe l'insertion et l'état final dans le même recalcul de style
  // et il n'y a pas de transition du tout. Double `rAF` — le patron déjà en place
  // dans `exportUtils.ts` pour `setChartRenderMode('export-capture')`.
  useEffect(() => {
    if (phase !== 'entering') return
    enterRafRef.current = requestAnimationFrame(() => {
      enterRafRef.current = requestAnimationFrame(() => {
        enterRafRef.current = null
        setPhase((p) => (p === 'entering' ? 'open' : p))
      })
    })
    return () => {
      if (enterRafRef.current !== null) {
        cancelAnimationFrame(enterRafRef.current)
        enterRafRef.current = null
      }
    }
  }, [phase])

  // ⚠️ Nettoyage au DÉMONTAGE, dans un effect séparé à dépendances vides : le
  // cleanup de l'effect principal ci-dessus s'exécuterait à chaque changement de
  // `phase` et tuerait le timer de sortie qu'il vient d'armer.
  useEffect(
    () => () => {
      if (exitTimerRef.current !== null) clearTimeout(exitTimerRef.current)
      if (enterRafRef.current !== null) cancelAnimationFrame(enterRafRef.current)
    },
    [],
  )

  const H = `h${headingLevel}` as 'h2' | 'h3' | 'h4'

  // Contenu du heading, IDENTIQUE dans les deux modes hors chevron : c'est ce qui garantit
  // que le passage en `staticOpen` ne change QUE l'affordance, jamais la lecture.
  const headingContent = (
    <>
      {/* Neutralisation a11y PORTÉE PAR LE WRAPPER, pas déléguée au call-site :
          `lucide-react` pose `aria-hidden` tout seul, mais un futur
          `icon={<img alt=…>}` (25-3) polluerait le nom accessible du bouton
          — « Carte du monde Couches » — sans qu'aucun test ne rougisse. */}
      {icon && <span aria-hidden="true" className="shrink-0 flex">{icon}</span>}
      {/* ⚠️ TOUJOURS visible — ADR-25-02 (« jamais un chevron nu, qui se
          confondrait avec le combobox territoire ») tient sans amendement. La
          prop `labelHidden` ajoutée en cours de 25-7 a été RETIRÉE quand le
          sélecteur de territoire est redescendu dans le corps de sa card : elle
          n'existait que pour éviter la redondance d'un en-tête où les deux
          cohabitaient. Ne pas la réintroduire sans rouvrir l'ADR. */}
      <span className="text-gradient">{label}</span>
    </>
  )

  return (
    <div className={className}>
      {/* Rangée d'en-tête : le heading porteur du disclosure, PUIS l'accessoire — deux
          FRÈRES (25-7 / D3). Le `mb-3` a migré du heading vers cette rangée, et le
          heading est `flex-1` : sans accessoire, le rendu est byte-pour-byte celui
          d'avant (heading pleine largeur, même marge basse) — les 3 instances
          existantes ne bougent pas. */}
      <div className="flex items-center gap-2 mb-3">
      {/* ⚠️ `flex-1 min-w-0` est OBLIGATOIRE, et son absence produit un DÉBORDEMENT
          SILENCIEUX — constaté à l'écran en 25-7. Le bouton est `w-full`, donc sans
          `flex-1` la largeur intrinsèque du heading est indéterminée (son unique
          enfant se dimensionne en POURCENTAGE de lui) : le moteur la résout au
          minimum et le libellé déborde par-dessus l'accessoire. */}
      <H className="text-lg font-bold flex-1 min-w-0">
        {staticOpen ? (
          // ⚠️ Un `<span>`, PAS un `<button>` sans chevron : retirer l'ornement en gardant
          // la cible laisserait un contrôle invisible mais actionnable au clavier et à la
          // commande vocale — qui replierait la seule card restante (ADR-07 / AC4).
          <span className="w-full flex items-center gap-2 text-left">{headingContent}</span>
        ) : (
          <button
            ref={triggerRef}
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={regionId}
            className="w-full flex items-center gap-2 text-left rounded-lg hover:bg-white/10 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light)"
          >
            {headingContent}
            {/* Chevron NU et neutre, en header de card accompagné de son libellé — à ne
                pas confondre avec celui du sélecteur de territoire, qui vit dans une
                pastille `w-6 h-6 rounded-md border border-field-border/50` (ADR-25-02 :
                les deux grammaires — disclosure vs combobox — restent distinctes). */}
            {/* ⚠️ `collapse-chevron` remplace `transition-transform duration-200` :
                le chevron s'ALIGNE sur la signature (180 ms, même courbe), il ne la
                dicte plus. À 200 ms il finissait APRÈS son panneau — un chevron qui
                promet une transition que rien d'autre n'honore est le défaut d'origine. */}
            <ChevronDown
              size={18}
              strokeWidth={2.5}
              aria-hidden="true"
              className={`ml-auto shrink-0 text-gray-500 collapse-chevron ${open ? 'rotate-180' : ''}`}
            />
          </button>
        )}
      </H>
      {headerAccessory}
      </div>
      {/* Région révélée — DEUX niveaux, et le second n'est pas décoratif.
          L'extérieur est le grid dont la piste s'ouvre et se referme
          (`1fr` ↔ `0fr`) ; l'intérieur est l'élément de piste, celui qui porte le
          fondu, la translation et le clip. Les fusionner est impossible :
          `grid-template-rows` s'anime sur le CONTENEUR, l'opacité doit s'appliquer
          au CONTENU, et le clip doit valoir pour le contenu sans rogner le grid.
          ⚠️ `contentClassName` reste sur l'EXTÉRIEUR (c'est lui qui doit absorber la
          hauteur de la card en `flex-1 min-h-0`) — un appelant qui a besoin d'un
          contexte flex pour ses enfants pose son propre wrapper, cf. `Sidebar`. */}
      {mounted && (
        <div
          id={regionId}
          className={contentClassName ? `collapse-region ${contentClassName}` : 'collapse-region'}
          data-collapse-state={phase}
          // ⚠️ MÊME TICK que le passage à fermé, jamais en fin d'animation (AC3) :
          // `inert` retire l'arbre de l'ordre de tabulation ET de l'arbre
          // d'accessibilité — c'est ce qui préserve, pendant la fenêtre de sortie,
          // les deux propriétés que le démontage garantissait.
          inert={phase === 'closing'}
        >
          <div ref={innerRef} className="collapse-region-inner">
            {children}
          </div>
        </div>
      )}
      {footer}
    </div>
  )
}
