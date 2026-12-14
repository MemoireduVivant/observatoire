// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Où le lecteur se trouve dans une page longue, combien d'ancres porte chaque section, et
 * comment y sauter (story 28-3.2, D7 / D8 / D9 / D11).
 *
 * ⛔ **Ce hook n'importe RIEN de `src/lib/charts/sections.ts`, et c'est une DÉCISION** (D3,
 * piège n°2). Il lit un attribut DOM, dont la valeur est déjà une chaîne : typer son état
 * `SectionId` en ferait un référent du module, et la garde de câblage de 28-3.0 rougirait sur
 * un fichier qui n'est ni un site d'ancre, ni un afficheur de libellé. Le typage fort
 * appartient au composant, qui consomme `SECTION_LABELS` et `SECTION_ORDER`. Ici, les
 * sections sont des **chaînes opaques**.
 *
 * ⛔ **UN SEUL observateur par page** (D11). Si deux formes du sommaire coexistent, masquées
 * par CSS, l'observation vit **au-dessus** d'elles. Deux observateurs ne cassent rien de
 * visible : ils doublent le coût et peuvent afficher deux sections courantes différentes
 * pendant un défilement rapide — le mode d'échec silencieux de la Phase 3.
 *
 * ⛔ **Le saut n'écrit RIEN** (D13 / AC10) : ni `?stats=`, ni l'historique, ni le store. Il
 * lit le DOM et fait défiler. `visibleStats` et `statsOrder` sont encodés dans le lien de
 * partage : une composition qui dépendrait d'un geste de navigation casserait l'identité
 * d'une URL partagée (D6 de l'Epic).
 *
 * ## Le saut est SORTI du hook (story 28-3.4, D6)
 *
 * `sauterVersSection` est une fonction **autonome de ce module**, appelable sans monter quoi
 * que ce soit. Le hook l'expose toujours sous `sauterVers` (même signature, même
 * comportement) ; le chipset groupé l'appelle **directement**.
 *
 * ⛔ **La raison est la règle « un seul observateur »** ci-dessus : appeler `useCurrentSection()`
 * depuis le chipset pour n'en tirer que le saut monterait un SECOND `IntersectionObserver` sur
 * une page de 26 000 px, alors que `SectionTOC` en tient déjà un. Deux observateurs ne cassent
 * rien de visible — ils doublent le coût et peuvent afficher deux sections courantes
 * différentes pendant un défilement rapide.
 *
 * ⚠️ **Les trois états du saut sont donc des états de MODULE, plus des `useRef`** : le saut est
 * un geste de PAGE (il n'y en a qu'un à la fois, quel que soit le contrôle qui l'a déclenché),
 * exactement comme la pile de fermeurs Escape l'est déjà ailleurs dans le dépôt. Le hook s'y
 * **abonne** pour tenir sa section courante à jour, et remet l'état à zéro à son démontage —
 * la garantie que porte déjà l'effet de nettoyage d'aujourd'hui.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

/**
 * Classe de surbrillance posée sur le **nœud d'ancre**, jamais sur la card.
 *
 * ⚠️ `.modern-card` porte `transition: all 0.4s` (fait F7) : une surbrillance posée sur elle
 * serait animée par cette transition-là et non par la sienne. Les ancres ne sont pas des
 * cards (fait F12) — elles les contiennent.
 *
 * Le style vit dans `globals.css`, en un seul endroit, avec le `scroll-margin-top`.
 */
export const CLASSE_SURBRILLANCE = 'section-visee'

/** Durée de la surbrillance après un saut (D7). */
const SURBRILLANCE_MS = 1_200

/**
 * Gel de l'observateur pendant un saut programmatique (D11).
 *
 * ⚠️ Sans lui, le défilement animé **traverse** les sections intermédiaires et le sommaire
 * clignote : le lecteur voit passer trois noms avant que le sien ne s'affiche.
 */
const GEL_SAUT_MS = 600

/**
 * Bande de lecture au tiers haut. `threshold: 0` : une ancre « entre » dès qu'elle touche la
 * bande, sans exiger de proportion visible — une ancre plus haute que la bande n'atteindrait
 * jamais un seuil non nul.
 */
const BANDE_LECTURE = '-40% 0px -55% 0px'

const SELECTEUR_ANCRE = '[data-section]'

export interface SommaireDom {
  /** Section courante, ou `null` tant qu'aucune ancre n'est entrée dans la bande. */
  readonly courante: string | null
  /** Nombre d'ancres **mesurables** par section (D8). */
  readonly comptes: Readonly<Record<string, number>>
  /** Saute à la première ancre de la section en ordre DOM, et surligne toutes les autres. */
  sauterVers(section: string): void
}

/**
 * Les ancres qui COMPTENT.
 *
 * ⚠️ **D8 — une ancre peut exister et ne rien peindre.** `FicheCrossFilterBindingBase` émet
 * un `<div>` de cellule inconditionnel (le packing `ficheGetColSpan` en dépend) : quand
 * `renderStat` sort `null` depuis l'intérieur, l'ancre reste, de hauteur nulle. Mesuré sur la
 * fiche taxon supra : la section `presentation` porte `[140, 0, 463]` px (T0). Un
 * `IntersectionObserver` ignore nativement `display:none` — **pas** une boîte de hauteur 0.
 *
 * ⛔ **Le repli est « pas de mesure disponible ⇒ ON COMPTE ».** En jsdom toutes les boîtes
 * sont nulles ; le repli inverse rendrait la suite entière verte sur un sommaire vide.
 * Le discriminant est donc « au moins une ancre a une hauteur », jamais « cette ancre en a une ».
 */
function ancresMesurables(toutes: readonly HTMLElement[]): HTMLElement[] {
  const hauteurs = toutes.map((el) => el.getBoundingClientRect().height)
  const misEnPage = hauteurs.some((h) => h > 0)
  if (!misEnPage) return [...toutes]
  return toutes.filter((_, i) => hauteurs[i] > 0)
}

function lireAncres(): HTMLElement[] {
  if (typeof document === 'undefined') return []
  // `querySelectorAll` rend l'ORDRE DU DOCUMENT — c'est ce que D7 exige, et c'est pourquoi la
  // cible n'est jamais dérivée d'un index de registre (fait F11 : les ancres d'une même
  // section ne sont pas contiguës, l'ordre du flux est l'ordre de clic du visiteur).
  return ancresMesurables(Array.from(document.querySelectorAll<HTMLElement>(SELECTEUR_ANCRE)))
}

const sectionDe = (el: HTMLElement): string | null => el.getAttribute('data-section')

/* ────────────────────────────────────────────────────────────────────────────
 * L'ÉTAT DU SAUT — de MODULE, parce que le saut est un geste de PAGE (28-3.4, D6)
 * ──────────────────────────────────────────────────────────────────────────── */

/** Vrai pendant les `GEL_SAUT_MS` qui suivent un saut programmatique. */
let geleSaut = false
/**
 * Les minuteurs du saut COURANT, et d'aucun autre.
 *
 * ⛔ **Deux handles NOMMÉS, jamais une pile qui s'empile** (revue adverse 2026-09-06). La
 * première version poussait deux `setTimeout` par saut dans un tableau et n'annulait rien
 * avant le démontage. Deux sauts rapprochés — rouvrir le sommaire et changer d'avis est le
 * geste NOMINAL — produisaient alors deux pannes, toutes deux silencieuses :
 *
 * 1. à 600 ms, le minuteur de gel du PREMIER saut remettait `gele = false` pendant que le
 *    défilement du SECOND traversait encore les sections intermédiaires ⇒ le déclencheur
 *    défilait sur trois noms, c'est-à-dire très exactement le clignotement que `GEL_SAUT_MS`
 *    existe pour supprimer ;
 * 2. à 1 200 ms, le `demarquer` du PREMIER retirait la surbrillance du SECOND avant l'heure
 *    ⇒ le repère de D7 disparaissait au bout de quelques dizaines de millisecondes.
 *
 * Un saut ANNULE donc le précédent. Corollaire : plus de croissance sans borne du tableau
 * (deux entrées par saut, jamais purgées, sur une page qu'on parcourt longtemps).
 */
let timerSurbrillance: ReturnType<typeof setTimeout> | null = null
let timerGel: ReturnType<typeof setTimeout> | null = null
/** Les nœuds actuellement surlignés, pour pouvoir les démarquer au démontage. */
let surlignes: HTMLElement[] = []

/**
 * Les hôtes qui veulent savoir qu'un saut vient d'être demandé.
 *
 * ⚠️ **Un `Set`, et non une référence unique**, alors que D11 n'autorise qu'UN observateur par
 * page : les deux ne parlent pas de la même chose. L'observateur est coûteux et doit rester
 * unique ; l'abonnement, lui, doit survivre à un remontage (React 18 en mode strict monte,
 * démonte et remonte). Une référence unique perdrait l'abonné survivant au démontage du
 * premier — panne muette, et seulement en développement.
 */
const abonnesSaut = new Set<(section: string) => void>()

function demarquerTout(): void {
  for (const el of surlignes) el.classList.remove(CLASSE_SURBRILLANCE)
  surlignes = []
}

/** Le saut est-il en cours de gel ? Lu par l'observateur du hook. */
function sautGele(): boolean {
  return geleSaut
}

/**
 * Remet l'état du saut à zéro — appelé au démontage de l'hôte de l'observateur.
 *
 * ⚠️ Le gel est relâché ICI : sa valeur survivrait à un remontage rapide du composant (les deux
 * formes d'un même hôte, une navigation douce), et l'observateur neuf naîtrait gelé sans que
 * rien ne le dégèle jamais.
 */
function reinitialiserSaut(): void {
  if (timerSurbrillance !== null) clearTimeout(timerSurbrillance)
  if (timerGel !== null) clearTimeout(timerGel)
  timerSurbrillance = null
  timerGel = null
  geleSaut = false
  demarquerTout()
}

/**
 * **Y a-t-il, dans le DOM, au moins une ancre MESURABLE de cette section ?** (28-3.4, D7)
 *
 * ⛔ C'est la question que doit poser tout contrôle qui propose « aller à cette section », et
 * elle ne se répond **jamais** par la présence de la section dans un registre : la page de
 * comparaison rend un chipset complet et **zéro** `[data-section]` (mesuré, T0.3). Un en-tête
 * qui proposerait d'y sauter serait une affordance inerte, ce qui est pire que pas d'affordance.
 *
 * Même définition de « mesurable » que les comptes du sommaire (D8) : le repli « aucune boîte
 * n'est mesurée ⇒ on compte tout » vaut ici aussi, sans quoi le prédicat serait faux en jsdom
 * et toute la suite verte sur un contrôle qui n'existe pas.
 */
export function sectionAAncreMesurable(section: string): boolean {
  return lireAncres().some((el) => sectionDe(el) === section)
}

/**
 * **Toutes les sections ANCRÉES dans le DOM, en UNE SEULE lecture** (revue adverse du
 * 2026-09-12).
 *
 * ⚠️ **La réponse est la même que celle du prédicat ci-dessus, le coût ne l'est pas.**
 * `sectionAAncreMesurable` appelée en boucle refait, à chaque appel, un `querySelectorAll` **et
 * un `getBoundingClientRect()` par ancre de la page** — c'est-à-dire un reflow synchrone forcé.
 * Sur le territoire, 7 groupes × ~27 ancres × 5 passes de balayage = **~945 lectures de boîte**
 * dans les six secondes où la grille se monte, et ×2 sur la page de comparaison, qui monte deux
 * chipsets. Le plafond que la série de délais promet borne le NOMBRE DE PASSES ; il ne bornait
 * pas le facteur « une relecture complète par groupe ».
 *
 * Tout appelant qui a plus d'une section à tester doit donc passer par ici.
 */
export function sectionsAncrees(): ReadonlySet<string> {
  const vues = new Set<string>()
  for (const el of lireAncres()) {
    const s = sectionDe(el)
    if (s !== null) vues.add(s)
  }
  return vues
}

/**
 * Saute à la première ancre de la section **en ordre DOM**, surligne toutes les siennes, et
 * gèle l'observateur le temps du défilement.
 *
 * Fonction **autonome** : elle ne monte rien, n'observe rien, et peut être appelée depuis un
 * composant qui n'a pas de sommaire (D6 de 28-3.4). Sans ancre, elle ne fait **rien** — c'est
 * le même refus que le prédicat ci-dessus, à la dernière milliseconde.
 */
export function sauterVersSection(section: string): void {
  const ancres = lireAncres().filter((el) => sectionDe(el) === section)
  if (ancres.length === 0) return

  // ⛔ Un saut ANNULE le précédent — voir les deux minuteurs ci-dessus. Sans ces deux
  // `clearTimeout`, le saut d'il y a 500 ms dégèle l'observateur au milieu de celui-ci et lui
  // retire sa surbrillance avant l'heure.
  if (timerSurbrillance !== null) clearTimeout(timerSurbrillance)
  if (timerGel !== null) clearTimeout(timerGel)

  demarquerTout()
  for (const el of ancres) el.classList.add(CLASSE_SURBRILLANCE)
  surlignes = ancres
  timerSurbrillance = setTimeout(() => {
    timerSurbrillance = null
    demarquerTout()
  }, SURBRILLANCE_MS)

  for (const abonne of abonnesSaut) abonne(section)
  geleSaut = true
  timerGel = setTimeout(() => {
    timerGel = null
    geleSaut = false
  }, GEL_SAUT_MS)

  // ⛔ **`behavior` PILOTÉ, lu AU MOMENT DU GESTE** (D9). `globals.css` force
  // `scroll-behavior: auto !important` sous `prefers-reduced-motion`, mais un
  // `behavior: 'smooth'` passé en JS **l'emporte** sur cette règle : le code sortirait de
  // la garantie site-wide en ayant l'air de la respecter (leçon écrite à
  // `BlocStatutsEspece.tsx:284-291`).
  // ⚠️ Lecture DIRECTE de `matchMedia` plutôt que `usePrefersReducedMotion()` : la valeur
  // n'est lue qu'une fois par geste, elle ne dépend d'aucun cycle de rendu, et l'abonnement
  // du hook coûterait un re-rendu à chaque changement de préférence système pour une valeur
  // que personne n'affiche.
  const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  // ⚠️ Appel OPTIONNEL : `scrollIntoView` est absent de jsdom.
  ;(enTeteDe(section) ?? ancres[0]).scrollIntoView?.({ behavior: reduit ? 'auto' : 'smooth', block: 'start' })
}

/**
 * L'en-tête de la section en mode « titres dans la page » (story `backlog-sommaire-13a`, AC16), ou
 * `null` : le saut vise alors la première ancre, comme avant. `data-section-entete` n'est pas une
 * ancre (ni comptée, ni surlignée) ; il se lit par `getAttribute`, jamais par un sélecteur construit
 * (l'`id` d'un groupe de racine peut contenir un point : `racine:fiche.kpi`).
 */
function enTeteDe(section: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>('[data-section-entete]')) {
    if (el.getAttribute('data-section-entete') === section) return el
  }
  return null
}

/**
 * Le nœud où le saut vers `section` atterrit : son en-tête dans la page, sinon sa première ancre
 * en ordre DOM, sinon `null`. Le menu de la page (story backlog-bandeau-3, AC14) y met le focus
 * après le saut : la même cible que le défilement, jamais une seconde recherche.
 */
export function cibleDuSaut(section: string): HTMLElement | null {
  return enTeteDe(section) ?? lireAncres().find((el) => sectionDe(el) === section) ?? null
}

/**
 * Le focus sur le titre d'une section (règle 2 de l'accordéon, story `backlog-bandeau-4`) : le `h2`
 * de son en-tête dans la page (`tabindex=-1`), sinon la cible du saut, rendue focalisable le temps
 * du focus. `preventScroll` : le défilement est fait par l'appelant. Rend `false` sans cible.
 */
export function focaliserTitreSection(section: string): boolean {
  const cible = cibleDuSaut(section)
  if (!cible) return false
  const titre = cible.querySelector<HTMLElement>('h2') ?? cible
  if (!titre.hasAttribute('tabindex')) {
    titre.setAttribute('tabindex', '-1')
    titre.addEventListener('blur', () => titre.removeAttribute('tabindex'), { once: true })
  }
  titre.focus({ preventScroll: true })
  return true
}

/** Les attributs qui nomment la carte d'une statistique : fiche, graphique de territoire, table. */
const ATTRIBUTS_DE_CARTE = ['data-visu', 'data-chart-key', 'data-stat-key'] as const

/**
 * Fait défiler jusqu'à la carte d'une statistique et la surligne (règle 3 de l'accordéon, story
 * `backlog-bandeau-4`) : la pilule d'une section fermée ouvre la section, puis atterrit ici. La carte
 * est l'ancre `[data-section]` qui contient le nœud nommé ; une pilule (aucune ancre autour) n'en
 * est jamais une. Comparaison par `getAttribute`, jamais un sélecteur construit. Rend `false` sans
 * carte rendue.
 */
export function sauterVersStat(cle: string): boolean {
  if (typeof document === 'undefined') return false
  let ancre: HTMLElement | null = null
  for (const attribut of ATTRIBUTS_DE_CARTE) {
    for (const el of document.querySelectorAll<HTMLElement>(`[${attribut}]`)) {
      if (el.getAttribute(attribut) !== cle) continue
      ancre = el.closest<HTMLElement>('[data-section]')
      if (ancre) break
    }
    if (ancre) break
  }
  if (!ancre) return false

  if (timerSurbrillance !== null) clearTimeout(timerSurbrillance)
  demarquerTout()
  ancre.classList.add(CLASSE_SURBRILLANCE)
  surlignes = [ancre]
  timerSurbrillance = setTimeout(() => {
    timerSurbrillance = null
    demarquerTout()
  }, SURBRILLANCE_MS)
  const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  ancre.scrollIntoView?.({ behavior: reduit ? 'auto' : 'smooth', block: 'start' })
  return true
}

/**
 * @param revision valeur qui change quand la composition de la page change (l'ordre des
 *   graphiques rendus, typiquement). Elle déclenche un nouveau balayage du DOM.
 *   ⛔ Ce n'est PAS une lecture de store : c'est l'hôte qui la fournit, et le hook ne sait
 *   pas d'où elle vient. Un `MutationObserver` ferait la même chose au prix d'un second
 *   observateur permanent sur une page de 26 000 px.
 */
export function useCurrentSection(revision?: unknown): SommaireDom {
  const [courante, setCourante] = useState<string | null>(null)
  const [comptes, setComptes] = useState<Readonly<Record<string, number>>>({})

  /**
   * ⚠️ **L'abonnement est monté AVANT l'observateur, et il ne dépend PAS de `revision`** : un
   * saut déclenché depuis un autre contrôle (le chipset groupé de 28-3.4) doit poser la section
   * courante, même si la composition de la page n'a pas bougé depuis le montage.
   */
  useEffect(() => {
    abonnesSaut.add(setCourante)
    return () => {
      abonnesSaut.delete(setCourante)
    }
  }, [])

  useEffect(() => {
    const ancres = lireAncres()

    const parSection: Record<string, number> = {}
    for (const el of ancres) {
      const s = sectionDe(el)
      if (s) parSection[s] = (parSection[s] ?? 0) + 1
    }
    setComptes(parSection)
    setCourante((prec) => (prec && prec in parSection ? prec : null))

    // ⚠️ Garde `typeof` — patron `ChoroplethTaxoSearch.tsx:267`. Sans elle, tout rendu hors
    // navigateur (jsdom sans le helper de test, un runtime de rendu serveur) lève depuis un
    // effet, et le message ne désigne ni le hook, ni l'appelant.
    if (typeof IntersectionObserver === 'undefined') return

    const observateur = new IntersectionObserver(
      (entrees) => {
        if (sautGele()) return
        // ⛔ « la DERNIÈRE ancre ENTRÉE », jamais « la dernière entrée reçue » : une salve où
        // rien n'entre (deux sorties) ne doit RIEN changer (AC7).
        let derniere: string | null = null
        for (const e of entrees) {
          if (!e.isIntersecting) continue
          const s = sectionDe(e.target as HTMLElement)
          if (s) derniere = s
        }
        if (derniere) setCourante(derniere)
      },
      { rootMargin: BANDE_LECTURE, threshold: 0 },
    )
    for (const el of ancres) observateur.observe(el)
    return () => observateur.disconnect()
  }, [revision])

  // Le démontage de l'hôte de l'observateur remet l'état du saut à zéro (voir
  // `reinitialiserSaut` : minuteurs annulés, gel relâché, surbrillance retirée).
  useEffect(() => reinitialiserSaut, [])

  /**
   * ⚠️ **Simple délégation** : le geste vit dans `sauterVersSection`, hors du hook (D6 de
   * 28-3.4). La `courante` est posée par l'abonnement ci-dessus, pas ici — c'est ce qui fait
   * que le saut d'un AUTRE contrôle met ce hook à jour exactement comme le sien.
   */
  const sauterVers = useCallback((section: string) => sauterVersSection(section), [])

  // L'observateur PUBLIE la section courante pour les lecteurs sans observateur (le menu de la
  // page, `useSectionCouranteObservee`), et la retire à son démontage.
  useEffect(() => {
    publierCourante(courante)
  }, [courante])
  useEffect(() => () => publierCourante(null), [])

  return { courante, comptes, sauterVers }
}

/* ── La section courante, publiée par l'observateur (story backlog-bandeau-3, D3-12) ──────────
 *
 * Le menu de la page (sous 1024 px) montre la même liste que le panneau du Sommaire, avec la même
 * section courante. ⛔ Il ne monte pas un second `useCurrentSection` : la règle « UN SEUL
 * observateur par page » (D11, en tête de ce module) vaut pour lui comme pour le chipset. Le seul
 * observateur, celui de `SectionTOC`, publie donc sa `courante` dans un état de MODULE, comme le
 * saut : le menu s'y abonne et ne lit que cela. Sans observateur monté (aucune section), la valeur
 * est `null`. Cet état n'écrit rien non plus : ni store, ni `?stats=`, ni historique.
 */
let couranteObservee: string | null = null
const abonnesCourante = new Set<() => void>()

function publierCourante(section: string | null): void {
  if (section === couranteObservee) return
  couranteObservee = section
  for (const abonne of abonnesCourante) abonne()
}

function abonnerCourante(abonne: () => void): () => void {
  abonnesCourante.add(abonne)
  return () => {
    abonnesCourante.delete(abonne)
  }
}

const lireCourante = (): string | null => couranteObservee
const lireCouranteServeur = (): string | null => null

/** La section courante telle que l'unique observateur de la page la voit, sans en monter un. */
export function useSectionCouranteObservee(): string | null {
  return useSyncExternalStore(abonnerCourante, lireCourante, lireCouranteServeur)
}
