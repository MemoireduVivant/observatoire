// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE SOMMAIRE PAR SECTION : le bouton Sommaire flottant et le panneau plein écran qu'il ouvre, sur
 * la page territoire et sur les deux fiches. Il donne le plan que l'admin a rangé dans
 * `layout_config` (ADR-SOMMAIRE-01, `docs/adr/sommaire-layout-config-sections.md` ; règles
 * visiteur : `docs/admin-config/layout-config.md` § « Le sommaire »).
 *
 * ## Ce qu'il lit
 *
 * Les entrées prêtes à rendre que lui passe son hôte (`sections`, tirées de la sortie unique de la
 * page, `segmentsDeLaSurface` puis `entreesDuSommaire`) : pour chaque section, son bloc résolu
 * (titre, description), ce que la page en affiche (la pastille) et ses pilules. Dans l'ordre de
 * l'admin, jamais dans l'ordre de clic. Les réglages `presentation.sommaire` arrivent par le
 * dispositif du monde (`dispositif.sommaire`), jamais `titres`. **Zéro import de store de
 * composition** ; le seul store lu est celui de l'étiquette tactile, qui masque le bouton quand elle
 * occupe le bas de l'écran.
 *
 * ## Quand il se monte
 *
 * Dès qu'une section est présente (`sommaireActif` sur le monde, puis au moins une entrée) : créer
 * une section, c'est vouloir un sommaire, sur tous les appareils. Aucune section : ni bouton, ni
 * panneau, ni observateur, ni réserve. Jamais en mode présentation (`masquePresentation`).
 *
 * ## Sous 1024 px, le menu de la page le remplace (story backlog-bandeau-3, D-S21)
 *
 * Sous 1024 px, le bouton flottant et la réserve de hauteur sont masqués en CSS (`max-lg:hidden`) :
 * la même liste (`ListeSommaire`) est rendue dans le menu plein écran de la page (`MenuPage`),
 * avec les filtres. Le composant reste MONTÉ à toutes les largeurs, parce qu'il porte l'unique
 * `IntersectionObserver` de la page (D11) : le menu lit la section courante qu'il publie
 * (`useSectionCouranteObservee`), sans en monter un second. Le panneau ne s'ouvre donc qu'à partir
 * de 1024 px (son déclencheur n'existe pas en dessous) : jamais deux dialogues.
 *
 * ## Ce qu'il n'écrit jamais
 *
 * ⛔ La navigation n'écrit rien : ouvrir, sauter vers une section, défiler et l'`IntersectionObserver`
 * qui suit la section courante ne touchent ni le store, ni `?stats=`, ni l'historique.
 * `visibleStats` et `statsOrder` voyagent dans le lien de partage : une composition qui dépendrait
 * d'un geste de navigation casserait l'identité d'une URL partagée.
 *
 * ## Sa seule écriture : la pilule
 *
 * Quand l'admin les permet, les pilules (`PilulesSection`) affichent ou masquent un graphique par le
 * rappel de l'hôte (`onBasculer`), qui est la bascule même de la case de l'encart « Statistiques » :
 * même état, même lien, une seule mesure d'audience. Le panneau ne se ferme pas au clic.
 *
 * ## La position du bouton
 *
 * `presentation.sommaire.position_bouton` le place à gauche, au centre ou à droite, à partir de
 * 1024 px, la seule largeur où il existe encore (story backlog-bandeau-3, D-S22 ; c'était 640 px
 * avec la story 12). C'est du CSS (`CLASSES_POSITION` : base centrée, puis `lg:`), jamais
 * `useGabarit`, dont le `null` du premier rendu ferait sauter le bouton à l'hydratation. La
 * variation est inscrite à la liste fermée de `docs/conventions/variation-par-gabarit.md`.
 *
 * ## Les collisions
 *
 * La pile de toasts (`Toaster`, `z-9999`) remonte au-dessus du bouton tant qu'il est monté, à partir
 * de 1024 px (dessous, il est masqué) : règle hors couche `body:has(> [data-sommaire-flottant])
 * [data-toaster]` de `globals.css`, sur `--sommaire-flottant-reserve`, la valeur que la réserve de
 * hauteur lit aussi.
 * L'indicateur de développement de Next est réglé en haut à gauche (`next.config.js`). La pastille
 * de `PresentationOverlay`, au centre bas, est mutuellement exclusive avec le sommaire.
 *
 * ## Pourquoi un bouton flottant et non un rail latéral (mesuré)
 *
 * Un rail `sticky` dans le flux a été mesuré en navigateur le 2026-09-06, à 1280 et 1440 px : les
 * trois surfaces sont des piles pleine largeur, la grille est `lg:grid-cols-2`, et une colonne de
 * rail se retire donc de **chacune des deux colonnes**. Au plus petit rail candidat (200 px + 24 de
 * gouttière), la boîte d'une carte `half` tombe de 556 à 444 px à 1280 et de 636 à 524 px à 1440,
 * sous le `mobileMinWidth` déclaré de plusieurs clés, ce qui allume `MobileScrollContainer` et donc
 * un défilement horizontal sur un écran de bureau. Chaque plancher `half` ajouté depuis rétrécit
 * encore la largeur de rail admissible : la conclusion ne peut que se renforcer. La forme du sommaire
 * est la même sur les trois gabarits.
 *
 * ## Quand il paraît : une fois le cadre de tête SORTI de l'écran
 *
 * Visible dès l'arrivée, le bouton recouvrait le premier écran de toute fiche. Il reste MONTÉ, mais
 * ne se montre qu'une fois `[data-tete-fiche]` (le cadre de tête unique des trois pages) sorti de
 * l'écran, et se masque quand il y revient.
 *
 * ⛔ **Pas de prédicat sur `courante`** : `useCurrentSection` ignore les SORTIES et ne remet
 * jamais la section courante à `null` en remontant. « Visible dès qu'une section est lue »
 * laisserait le bouton sur le premier écran après un retour en haut de page.
 * ⛔ **Pas le KPI** comme repère : il peut être épinglé, dans le flux, masqué par le visiteur ou
 * absent (`DonneesLimitees`) ; la tête, elle, existe toujours.
 * ⚠️ Masqué par `invisible` (`visibility: hidden`) : hors du focus et de l'arbre d'accessibilité,
 * sans démonter le portail. Sans `[data-tete-fiche]` dans la page : visible (repli, on ne perd
 * jamais la navigation), et aucun second observateur n'est monté.
 *
 * ## La page réserve sa hauteur
 *
 * Sans réserve, en bas de défilement, la dernière ligne pouvait rester sous le bouton. Un
 * espaceur en flux (`data-sommaire-reserve`) est rendu dans le MÊME portail : dernier enfant de
 * `<body>`, `flex-shrink: 0`, de la hauteur `--sommaire-flottant-reserve` (bas du bouton, cible de
 * 44 px, respiration). Il suit le MONTAGE, jamais la visibilité : aucune hauteur de document ne
 * change pendant le défilement. ⚠️ Pas de `padding-bottom` sur `<body>` : `body` porte
 * `height: 100%` et le contenu déborde de sa boîte, un padding n'y allonge rien (mesuré : +0 px).
 * Pas sur le pied de page non plus : `Footer` rend `null` quand le texte admin est vide.
 *
 * ## Le portail
 *
 * Mesuré : un `position: fixed` inséré dans `<main>` ou dans le `.space-y-6` des explorables rend
 * bien 1280 × 900 à (0, 0) sur les trois surfaces, aucun containing block parasite. Le portail est
 * gardé quand même : le coût est nul, le composant n'a pas à connaître le contexte d'empilement de
 * son point de montage, et il fait du bouton un enfant direct de `<body>`, que la remontée des
 * toasts vise. `.modern-card` porte `backdrop-filter`, donc fait containing block des descendants
 * `fixed` : c'est ce qui a rétréci un panneau voisin à 342 px, défaut qu'aucun test unitaire n'a vu
 * (jsdom n'a aucun contexte d'empilement) et que seul un gate visuel a trouvé.
 */

import React, { useCallback, useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { List } from 'lucide-react'
import EnteteFeuille from '@/components/ui/EnteteFeuille'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import { useCurrentSection } from '@/hooks/useCurrentSection'
import { useGabarit } from '@/hooks/useGabarit'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'
import { useTeteHorsEcran } from '@/hooks/useTeteHorsEcran'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import { sommaireActif, type DispositifSections } from '@/lib/layoutMonde'
import type { PositionBouton } from '@/lib/layoutConfig'
import type { EntreeSommaire } from '@/lib/charts/composerAffichage'
import ListeSommaire, { ETIQUETTE_SOMMAIRE } from './ListeSommaire'
import { brancherAccordeon, couranteDuSommaire, enAccordeon as accordeonActif } from './sommaireBranche'

/** Libellé du déclencheur tant qu'aucune ancre n'est entrée dans la bande de lecture. */
const LIBELLE_PAR_DEFAUT = 'Sommaire'

/**
 * La place du bouton Sommaire, par `presentation.sommaire.position_bouton` (story
 * `backlog-sommaire-12`, AC9, seuil porté à 1024 px par `backlog-bandeau-3`, D-S22). Sous 1024 px le
 * bouton n'existe pas (le menu de la page le remplace) ; la base reste centrée, et la position réglée
 * s'applique à partir de `lg:`, en CSS, jamais par `useGabarit` (son `null` du premier rendu ferait
 * sauter le bouton à l'hydratation). Classes écrites en entier : Tailwind ne compile que ce qu'il
 * lit. Les marges latérales suivent les encoches. Variation inscrite à la liste fermée de
 * `docs/conventions/variation-par-gabarit.md`.
 */
const CLASSES_POSITION: Record<PositionBouton, string> = {
  gauche: 'left-1/2 -translate-x-1/2 lg:left-[calc(1rem_+_env(safe-area-inset-left))] lg:translate-x-0',
  centre: 'left-1/2 -translate-x-1/2',
  droite: 'left-1/2 -translate-x-1/2 lg:left-auto lg:right-[calc(1rem_+_env(safe-area-inset-right))] lg:translate-x-0',
}

/** Une valeur absente ou inconnue (layout plus récent que ce code) vaut `'centre'`. */
function positionDe(valeur: unknown): PositionBouton {
  return typeof valeur === 'string' && Object.hasOwn(CLASSES_POSITION, valeur) ? (valeur as PositionBouton) : 'centre'
}

export interface SectionTOCProps {
  /**
   * Le dispositif de sections du monde de la page, dérivé une fois par monde (`deriverDispositif`,
   * story `backlog-sommaire-11a`). Requis : il décide si le sommaire existe (`sommaireActif`).
   */
  dispositif: DispositifSections
  /**
   * Les entrées du sommaire, dans l'ordre du layout, jamais dans l'ordre de clic : une par section de
   * la SORTIE UNIQUE de la surface (`segmentsDeLaSurface` puis `entreesDuSommaire`, story
   * `backlog-sommaire-12`), la même valeur qui groupe le chipset. Chaque entrée porte son bloc de
   * section résolu (titre, description), les statistiques qu'elle montre en ce moment (la pastille)
   * et ses pilules.
   *
   * ⛔ La liste dit quelles sections la surface PEUT peupler, jamais lesquelles sont allumées (D4) :
   * filtrée sur la visibilité courante, elle changerait de longueur à chaque clic, et l'entrée
   * grisée, le seul indice qu'une section EXISTE et qu'elle est vide, disparaîtrait exactement quand
   * elle sert. Une section dont le visiteur a tout éteint garde son entrée, à 0.
   */
  sections: readonly EntreeSommaire[]
  /**
   * La bascule d'une statistique, celle des cases du chipset (`toggleStatVisibility` sur territoire,
   * `toggleStat` sur fiche). Seule écriture du sommaire, par les pilules ; absente, aucune pilule.
   */
  onBasculer?: (cle: string) => void
  /**
   * Valeur qui change quand la composition RENDUE change (l'ordre des cartes, typiquement) :
   * elle déclenche un nouveau balayage des ancres. Le composant ne sait pas d'où elle vient.
   */
  revision?: unknown
  /**
   * Le MODE PRÉSENTATION est-il actif ? (`?view=present`, territoire uniquement)
   *
   * ⚠️ **C'était un `{!isPresenting && <SectionTOC/>}` au call-site, et il est devenu une prop**
   * (story `backlog-groupement-sections-par-gabarit`, AC13). La condition finale a DEUX termes,
   * et un terme laissé au call-site aurait été recopié aux trois : le précédent
   * exact est `kpiBandeauEpingle`, où la condition recopiée donnait « trois bandeaux, ou zéro ».
   * Ici elle aurait donné « le sommaire réapparaît en mode présentation sur la fiche espèce ».
   *
   * ⚠️ Les deux fiches ne le passent pas (défaut `false`) : `PresentationOverlay` n'existe que
   * sur le territoire. Ce n'est pas un oubli, c'est le périmètre du mode kiosque.
   */
  masquePresentation?: boolean
  /**
   * L'accordéon des sections de la page (story `backlog-bandeau-4`, disposition `lateral`). Actif :
   * la liste est l'arbre de l'accordéon (nœuds `aria-expanded`), choisir une entrée OUVRE sa section,
   * la section courante est la section ouverte ; l'interrupteur « Une à la fois » en tête de liste
   * quand la règle le propose. Absent ou inactif : comportement d'aujourd'hui.
   */
  accordeon?: AccordeonPage
  /**
   * Le bouton flottant et son panneau (story `backlog-bandeau-5`, D5-7). Faux en disposition
   * `lateral` : l'arbre est dans le bandeau latéral (à partir de 1024 px) et dans le menu de la page
   * (en dessous). Le composant reste MONTÉ pour l'unique `IntersectionObserver` de la page (D11),
   * sans bouton, sans panneau, sans réserve de hauteur ni `data-sommaire-flottant` (les toasts
   * restent en bas). Défaut vrai : `classique` inchangé.
   */
  boutonFlottant?: boolean
}

export default function SectionTOC({
  dispositif,
  sections,
  revision,
  masquePresentation = false,
  onBasculer,
  accordeon,
  boutonFlottant = true,
}: SectionTOCProps) {
  /**
   * **LA CONDITION FINALE, NOMMÉE UNE FOIS** (AC13) : deux termes, deux raisons distinctes.
   *
   *  1. `!masquePresentation` : un conflit de **RÔLE**. `?view=present` pilote lui-même le
   *     défilement, et deux systèmes de navigation concurrents désorientent au lieu d'orienter.
   *  2. `sommaireActif(dispositif)` : un choix de **TENANT** (story `backlog-sommaire-11a`, D-S4,
   *     D-S8). Créer une section suffit à dire « je veux un sommaire », sur tous les appareils ;
   *     sans section, aucun sommaire, sur aucun appareil.
   *
   * ⛔ **En tête, AVANT tout hook** (AC3) : sans section, ni déclencheur, ni portail, ni espaceur
   * `data-sommaire-reserve`, ni `IntersectionObserver`, et aucun calcul. Le composant ne porte
   * aucun hook à ce niveau ; ceux du sommaire vivent dans `SommaireMonte`.
   */
  if (masquePresentation || !sommaireActif(dispositif)) return null

  /**
   * ⛔ **UN SEUL prédicat, pour le déclencheur ET pour le contenu** (doctrine
   * `isCouchesPanelVisible`) : jamais une card à titre et à vide.
   *
   * ⚠️ **Une seule section suffit** (story `backlog-sommaire-12`, AC3) : créer une section, c'est
   * dire « je veux un sommaire », et l'ancien refus d'une liste à une ligne cède devant ce choix du
   * tenant. Le chipset, lui, reste à plat avec une seule section (`grouperLesCases` exige deux
   * groupes) : les deux ne répondent pas à la même question.
   *
   * ⚠️ La sortie anticipée est ici, AVANT `useCurrentSection` : sans section après filtrage, ni
   * bouton, ni panneau, ni `IntersectionObserver`, ni réserve de hauteur, sans violer les règles
   * des hooks (le sous-composant porte les siens).
   */
  if (sections.length < 1) return null

  return (
    <SommaireMonte
      sections={sections}
      revision={revision}
      description={dispositif.sommaire.description}
      onBasculer={dispositif.sommaire.pilules ? onBasculer : undefined}
      position={positionDe(dispositif.sommaire.position_bouton)}
      accordeon={accordeon}
      boutonFlottant={boutonFlottant}
    />
  )
}

interface SommaireMonteProps {
  sections: readonly EntreeSommaire[]
  revision?: unknown
  /** `presentation.sommaire.description` : la description de chaque section sous son titre. */
  description: boolean
  /** Posé si et seulement si l'admin permet les pilules ET que l'hôte en fournit la bascule. */
  onBasculer?: (cle: string) => void
  /** `presentation.sommaire.position_bouton`, normalisée. */
  position: PositionBouton
  accordeon?: AccordeonPage
  boutonFlottant: boolean
}

function SommaireMonte({ sections, revision, description, onBasculer, position, accordeon, boutonFlottant }: SommaireMonteProps) {
  const [ouvert, setOuvert] = useState(false)
  /**
   * ⚠️ **`ouvert` entre dans la clé de balayage, et ce n'est pas une commodité.** Les ancres
   * d'une fiche apparaissent en DEUX temps : le flux est monté immédiatement (UX §7.3), puis
   * `renderedStatsOrder` retire les clés gatées par les données quand le `fetch` répond
   * (`FicheCrossFilterBindingBase`, story 18-17). L'hôte ne peut pas toujours nommer ce
   * moment ; l'ouverture du panneau, si. Les comptes sont donc RE-MESURÉS à l'instant précis
   * où quelqu'un les lit.
   *
   * ⛔ Le remède alternatif — un `MutationObserver` sur `document.body` en `subtree` — a été
   * écarté : il ferait un second observateur permanent sur une page de 26 000 px, pour une
   * information qui n'est lue qu'à l'ouverture.
   */
  const { courante: observee, sauterVers } = useCurrentSection(`${String(revision)}~${ouvert}`)
  // Story `backlog-bandeau-4` (D4-16) : en accordéon actif, la section courante est la section
  // ouverte ; l'observateur reste l'unique de la page (racine, « Toutes »).
  const enAccordeon = accordeonActif(accordeon)
  const courante = couranteDuSommaire(accordeon, observee)
  const idPanneau = useId()
  const teteHorsEcran = useTeteHorsEcran(revision)
  // Story backlog-smartphone-10 (P3-4, AC9) : une étiquette tactile ouverte occupe le bas de
  // l'écran, la pilule s'efface tant qu'elle y est.
  const etiquetteOuverte = useEtiquetteTactileStore((s) => s.ouverte !== null)
  // Panneau ouvert : le déclencheur reste là (c'est lui qui reçoit le focus au retour).
  const masque = (!teteHorsEcran || etiquetteOuverte) && !ouvert

  const fermer = useCallback(() => setOuvert(false), [])

  // Story `backlog-bandeau-4` (D4-15, constat différé de la revue de `backlog-bandeau-3`) : sous
  // 1024 px, le déclencheur est masqué et le menu de la page le remplace ; un panneau resté ouvert
  // ferait deux dialogues et rendrait le focus à un bouton masqué. Le gabarit ne sert qu'à FERMER,
  // en forme positive (G11) : sur `null`, rien ne se ferme.
  // Le déclencheur est alors masqué : le focus ne lui revient pas (il tomberait sur `<body>`), il va
  // au bouton du menu de la page, qui le remplace (AC17).
  const gabarit = useGabarit()
  // On ferme au PASSAGE sous 1024 px (le gabarit change), jamais à l'ouverture.
  const fermeParGabarit = React.useRef(false)
  const ouvertRef = React.useRef(ouvert)
  useEffect(() => {
    ouvertRef.current = ouvert
  }, [ouvert])
  useEffect(() => {
    if (!(gabarit === 'petit' || gabarit === 'moyen') || !ouvertRef.current) return
    fermeParGabarit.current = true
    setOuvert(false)
  }, [gabarit])
  useEffect(() => {
    if (ouvert || !fermeParGabarit.current) return
    fermeParGabarit.current = false
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-menu-page-barre] button[aria-haspopup="dialog"]')?.focus())
  }, [ouvert])

  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, le watcher ferme le Sommaire sur
  // Escape ET sur le retour d'Android ; l'écouteur ne reste qu'en repli (Safari).
  useFermetureFeuille(ouvert, fermer)
  useEffect(() => {
    if (!ouvert || closeWatcherDisponible()) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fermer()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [ouvert, fermer])

  const choisir = useCallback(
    (section: string, actif: boolean) => {
      // ⛔ L'entrée à zéro carte est GRISÉE, pas retirée (D4/AC3) : elle reste focusable
      // (`aria-disabled`, jamais `disabled`) et son clic ne fait rien.
      if (!actif) return
      setOuvert(false)
      // Accordéon actif : la section s'ouvre, la page remonte en haut de la section et le focus va
      // sur son titre (règle 2) ; le focus ne revient pas au déclencheur.
      if (enAccordeon) accordeon!.ouvrirParGeste(section)
      else sauterVers(section)
    },
    [sauterVers, enAccordeon, accordeon],
  )

  /**
   * ⛔ **Le libellé n'est retenu que si la section est AU SOMMAIRE** : `courante` vient d'un
   * attribut DOM lu par `useCurrentSection` sur `document` entier, c'est-à-dire d'une **chaîne
   * opaque** que rien ne contraint aux sections reçues. On cherche donc la section par son `id`
   * dans la liste : jamais une table indexée par la chaîne lue (l'ancienne table de libellés
   * héritait de `Object.prototype`, et `'constructor'` y rendait la fonction `Object`). Sans ce
   * filtre, le bouton pouvait nommer une section absente de la liste qu'il ouvre, et
   * `aria-current` ne se posait sur rien.
   */
  const sectionCourante = courante === null ? undefined : sections.find((e) => e.section.id === courante)?.section
  const couranteAuSommaire = sectionCourante !== undefined
  const libelleCourant = sectionCourante ? sectionCourante.titre : LIBELLE_PAR_DEFAUT

  // Story `backlog-bandeau-5` (D5-7) : en `lateral`, ni bouton, ni panneau, ni réserve. Les hooks
  // ci-dessus restent appelés : l'observateur est celui de toute la page (D11).
  if (!boutonFlottant) return null

  // ⚠️ Le composant n'est rendu que par des Client Components montés en `ssr: false` ; la
  // garde ne sert qu'à ne jamais surprendre un rendu serveur (patron `FilterSheet`).
  if (typeof document === 'undefined') return null

  return createPortal(
    <>
      <button
        type="button"
        onClick={() => setOuvert((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={ouvert}
        aria-controls={ouvert ? idPanneau : undefined}
        data-testid="section-toc-trigger"
        data-sommaire-flottant
        data-position={position}
        /* Cible tactile ≥ 44 px (R4 de l'Epic) : `min-h-11` = 44 px, jamais un padding qui
           « fait à peu près ». `max-lg:hidden` : sous 1024 px, le menu de la page le remplace
           (backlog-bandeau-3). Position : `CLASSES_POSITION` (voir la docstring).
           `env(safe-area-inset-bottom)` pour la barre d'accueil iOS. ⛔ `max-w-[70vw]` + `truncate` sur le libellé : « Dans le
           temps » ne doit pas pouvoir élargir le bouton jusqu'à toucher les bords.

           ⛔ **`sidebar-overlay-solid`, et surtout PAS `modern-card-solid`** — relevé en revue
           adverse sur les captures d'AC13 (2026-09-06). La règle du dépôt est
           `.modern-card.modern-card-solid` : un **sélecteur COMPOSÉ**. Les six autres
           call-sites écrivent donc les DEUX classes (`ObsPointTooltip`, les quatre
           `Representation*`, `FiltresOverlay`) ; écrite seule, `modern-card-solid` n'applique
           **rien**, et le seul contrôle de navigation de la story était TRANSPARENT au-dessus
           du contenu — le texte du chipset se lisait à travers le bouton. Silencieux de bout
           en bout : jsdom n'applique aucun style, et le gate visuel a regardé la POSITION.
           ⛔ Ne pas « réparer » en ajoutant `modern-card` : elle porte `padding: 1rem` et
           `backdrop-filter`, donc elle regrossirait la cible et referait de ce bouton un
           containing block. `sidebar-overlay-solid` est **autonome**, opaque
           (`color-mix(..., white)`), et c'est déjà la surface du panneau juste en dessous.

           ⛔ **`z-40` sur le DÉCLENCHEUR, `z-50` sur le PANNEAU, et l'écart est délibéré**
           (revue adverse 2026-09-06). Le déclencheur vit dans un PORTAIL, donc en enfant
           TARDIF de `<body>` : à `z-50`, il passait devant les huit surfaces `fixed inset-0
           z-50` que le dépôt rend DANS l'arbre de page (`ShareExportModal`, `WelcomePopup`,
           `ShareWelcomePopup`, `PinModal`, le menu mobile…), l'égalité de `z-index` étant
           tranchée par l'ordre du DOM. La pastille flottait au-dessus de la modale Partager et
           restait cliquable : un clic y empilait un second `FocusLock` et un second écouteur
           `keydown`, et une seule frappe Escape refermait les deux surfaces. `z-40` le remet
           au-dessus du CONTENU (les cards sont à `z-1`) et au-dessous des DIALOGUES. Le
           panneau, lui, est le dialogue actif quand il est ouvert : il garde `z-50`.

           Couleurs (story backlog-sommaire-3a) : `.sommaire-declencheur` porte le texte du
           sommaire et l'anneau de focus à son accent, `.sommaire-icone` l'accent de l'icône
           (lucide peint en `currentColor`). Aucune couleur codée ici : liste blanche de
           `SectionTOCCouleurs.test.tsx`. */
        className={`sommaire-declencheur fixed bottom-(--sommaire-flottant-bas) ${CLASSES_POSITION[position]} z-40 max-lg:hidden inline-flex min-h-11 max-w-[70vw] items-center gap-2 rounded-full border border-field-border/50 sidebar-overlay-solid px-4 shadow-xl transition-opacity focus-visible:outline-2 focus-visible:outline-offset-1${masque ? ' invisible opacity-0 pointer-events-none' : ''}`}
      >
        <List size={18} strokeWidth={2.5} className="sommaire-icone" aria-hidden="true" />
        {/* ⚠️ Préfixe `sr-only` plutôt qu'un `aria-label` : un `aria-label` REMPLACERAIT le
            texte visible dans le nom accessible, et le lecteur d'écran n'entendrait plus le
            nom de la section affiché à l'écran. Deux-points, jamais un tiret cadratin (texte
            lu à voix haute = texte user-facing).

            ⚠️ **Le préfixe est CONDITIONNEL** (revue adverse 2026-09-06) : tant qu'aucune ancre
            n'est entrée dans la bande de lecture — c'est-à-dire à l'arrivée sur TOUTE page —
            le libellé visible retombe sur « Sommaire », et le nom accessible se lisait
            « Sommaire de la page, section actuelle : Sommaire ». Annoncer une information qui
            n'existe pas encore est pire que ne rien annoncer. */}
        <span className="sr-only">
          {couranteAuSommaire ? 'Sommaire de la page, section actuelle : ' : 'Sommaire de la page. '}
        </span>
        {/* Couleur unie, héritée du bouton : l'extrémité accent de l'ancien dégradé ne tenait pas
            4,5:1 sur la surface du panneau (story backlog-sommaire-3a). */}
        <span className="truncate text-sm font-bold">{libelleCourant}</span>
      </button>

      {ouvert && (
        <FocusLock returnFocus={() => !fermeParGabarit.current}>
          <div
            id={idPanneau}
            role="dialog"
            aria-modal="true"
            aria-label={ETIQUETTE_SOMMAIRE}
            data-testid="section-toc-panel"
            /* Ancre de focus initial (docs/accessibility.md §3) : le CONTENEUR, pas le premier
               tabbable — qui serait la croix, affichée cerclée comme si elle était choisie. */
            tabIndex={-1}
            data-autofocus
            /* `h-[100dvh]` en plus d'`inset-0` : sur mobile la barre d'URL rétractable fait
               varier la hauteur du viewport. ⛔ Jamais `vh` (G4). */
            className="sommaire-panneau fixed inset-0 z-50 flex h-[100dvh] flex-col sidebar-overlay-solid focus:outline-none"
          >
            {/* L'en-tête de toute feuille plein écran est tiré d'ici (backlog-smartphone-2, P5-1) :
                il vit désormais dans `EnteteFeuille`, réserve haute de zone sûre comprise (D3).
                `peinture="sommaire"` : filet, titre, icônes et X aux jetons du sommaire, sans
                toucher les autres feuilles (story backlog-sommaire-3a). */}
            <EnteteFeuille
              peinture="sommaire"
              titre="Sommaire"
              icone={List}
              etiquetteFermer="Fermer le sommaire"
              onFermer={fermer}
              testIdFermer="section-toc-close"
            />

            {/* ⚠️ `overscroll-contain` est la CONTREPARTIE du refus du scroll-lock (D10), pas
                une décoration : sans lui, iOS et Android CHAÎNENT le défilement au document
                dès que cette liste atteint sa butée. Le visiteur pousse les entrées jusqu'en
                bas, poursuit son geste, et c'est la page derrière qui défile de plusieurs
                écrans — il ferme le sommaire très loin d'où il était, sans savoir pourquoi,
                c'est-à-dire exactement la désorientation que cette story existe pour supprimer. */}
            {/* ⚠️ **`env(safe-area-inset-bottom)` sur la LISTE, et son absence était un défaut**
                (revue adverse 2026-09-06). D10 cite la safe-area dans le contrat de modale, et
                le déclencheur la portait — pas le panneau. Le patron `FilterSheet` la porte par
                son PIED (`FilterSheetFooter`) ; ce sommaire n'a pas de pied, donc plus rien ne
                la portait, et sur un iPhone à encoche la DERNIÈRE entrée passait sous la barre
                d'accueil. C'est l'un des deux points que la story déclare non vérifiés faute
                d'appareil physique : raison de plus pour que la réserve soit posée. */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(0.5rem_+_env(safe-area-inset-bottom))]">
              {/* ⛔ UN SEUL `<nav aria-label>`, et il n'existe que panneau OUVERT : 28-3.8
                  démarre sa garde G9 à « 0 doublon » et s'arrête si la CI en remonte un (D12).
                  La liste est partagée avec le menu de la page (`ListeSommaire`, backlog-bandeau-3). */}
              <ListeSommaire
                sections={sections}
                courante={courante}
                description={description}
                onBasculer={onBasculer}
                onChoisir={choisir}
                idBase={idPanneau}
                {...brancherAccordeon(accordeon, courante)}
              />
            </div>
          </div>
        </FocusLock>
      )}

      {/* Réserve de hauteur (D8) : bas du déclencheur + cible de 44 px + respiration. La valeur est
          `--sommaire-flottant-reserve`, que la remontée des toasts lit aussi (`globals.css`).
          `max-lg:hidden` : sous 1024 px, pas de bouton, donc rien à réserver (backlog-bandeau-3). */}
      <div aria-hidden="true" data-sommaire-reserve className="shrink-0 h-(--sommaire-flottant-reserve) max-lg:hidden" />
    </>,
    document.body,
  )
}
