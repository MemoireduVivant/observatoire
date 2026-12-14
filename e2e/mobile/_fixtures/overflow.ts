// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Détecteur de débordement horizontal — story 28-0.2, outillage de la règle **R6**
 * de la doctrine responsive (Epic 28) et de la garde **G1**.
 *
 * ── La seule question à laquelle il répond ───────────────────────────────────
 * « Quel élément sort du viewport, et pourquoi ? » — avec, pour chaque coupable, la
 * chaîne de ses ancêtres jusqu'à `<main>`, CHACUN annoté de son propre dépassement.
 * Un chemin non annoté nomme l'icône et cache la rangée : c'est le reproche exact que
 * l'Epic fait au premier cadrage (« aucun des quatre nœuds annoncés n'était le bon »).
 *
 * ── Le repère est la largeur DEMANDÉE, calculée hors du navigateur (D1) ──────
 * `page.viewportSize()!.width`, passé en ARGUMENT à `page.evaluate`. C'est le seul
 * endroit où la largeur demandée existe encore : une fois dans la page, toutes les
 * valeurs disponibles sont des largeurs CONSTATÉES, et sous `isMobile` elles mentent.
 * Mesuré en navigateur le 2026-09-04 (Chromium, 390×844, `isMobile: true`) :
 *
 *   | repère candidat                    | page clippée | page non clippée | sans <meta viewport> |
 *   | page.viewportSize().width          | 390 ✅       | 390 ✅            | 390 ✅                |
 *   | window.innerWidth                  | 390          | **399** ⛔        | 1200 ⛔               |
 *   | documentElement.clientWidth        | 390          | 390               | **980** ⛔            |
 *   | documentElement.scrollWidth        | **390** ⛔   | 399               | 1200                  |
 *
 * ⛔ `documentElement.scrollWidth` a rendu **390 pendant qu'une card sortait de 22 px** :
 *    le `<main>` des deux accueils porte `overflow-hidden`, il CLIPPE au lieu de faire
 *    défiler (fait M4 de l'Epic). C'est la raison d'être de R6, et le mode d'échec est
 *    MUET — un détecteur qui y retomberait resterait vert partout. La garde statique
 *    `src/lib/__tests__/overflowDetecteurCablage.test.ts` interdit les trois repères
 *    dans CE fichier (valve `overflow-repere-exempt: <raison>`, bornée à la ligne).
 *
 * ── Aucun import depuis `src/**` (D2) ────────────────────────────────────────
 * Le détecteur mesure ce que le NAVIGATEUR REND, pas ce que le code prétend. Importer
 * `PETIT_MAX` ou une classe de `src/` fabriquerait un test qui se prouve vrai à lui-même.
 *
 * ── Le corps évalué ne capture RIEN (D2) ─────────────────────────────────────
 * Playwright sérialise la fonction en chaîne : toute référence à une variable de portée
 * supérieure (helper de module, constante importée) lève `ReferenceError` À L'EXÉCUTION,
 * jamais à la compilation. Les sous-fonctions sont donc déclarées DANS le corps évalué,
 * et `tsc` ne peut pas garder cette règle : le seul filet est de ne pas l'oublier.
 */
import type { Page } from '@playwright/test'

/** Un maillon du chemin DOM, annoté de SON propre dépassement (D4). */
export interface MaillonChemin {
  readonly balise: string
  readonly classes: string
  readonly depassement: number
}

/** Un élément qui sort du viewport, avec la chaîne de ses ancêtres jusqu'à `<main>`. */
export interface Coupable {
  readonly balise: string
  /** Jamais `undefined` : lu par `classList`, qui existe aussi sur un nœud SVG (D11). */
  readonly classes: string
  readonly depassement: number
  readonly cote: 'gauche' | 'droite'
  readonly rect: { left: number; right: number; width: number }
  readonly chemin: readonly MaillonChemin[]
}

/**
 * Interrupteurs des exemptions : les trois de D3, plus E4 (story 28-1.2).
 *
 * ⛔ **Réservé à l'auto-test d'AC3**, qui doit mesurer que chacun des filtres est
 * NÉCESSAIRE (sans quoi un filtre mort resterait vert à jamais). Un consommateur de G1
 * qui désactiverait un filtre fabriquerait un faux positif permanent : les trois premiers
 * retirés, la page A rend **4 coupables** au lieu de 1, et les trois faux positifs sont
 * exactement les trois pièges relevés par 28-0.3 ; E4 retiré, la page E en rend **3** au
 * lieu de 2 — le label de frange clippé de la Couronne, qu'aucun pixel ne peint dehors.
 */
export interface FiltresOverflow {
  /** E1 — descendant d'un scroller réel (R6). */
  readonly scroller?: boolean
  /** E2 — sous un ancêtre invisible (`opacity: 0`, `visibility: hidden`, `display: none`). */
  readonly invisible?: boolean
  /** E3 — l'élément qui PORTE `.container-hover-safe` (fait M5). */
  readonly hoverSafe?: boolean
  /** E4 — descendant d'un viewport pan/zoom déclaré (story 28-1.2). */
  readonly panzoom?: boolean
}

export interface OptionsOverflow {
  readonly filtres?: FiltresOverflow
  /**
   * Repère de largeur IMPOSÉ, en pixels.
   *
   * ⛔ **N'existe QUE pour l'auto-test d'AC5**, qui doit prouver que la largeur CONSTATÉE
   * dans la page (mesurée à **399** sur un viewport de 390, sous `isMobile`) rate le cas
   * des 9 px de la fiche espèce : 0 coupable au lieu de 1. Le défaut — la largeur DEMANDÉE
   * de `page.viewportSize()` — est le seul repère juste (D1).
   *
   * ⚠️ **C'est l'AUTO-TEST qui mesure le mauvais repère et le passe ici, jamais ce module.**
   * L'inverse aurait fait vivre `window.innerWidth` dans le fichier même que la garde d'AC2
   * surveille : elle serait restée verte par la valve, c'est-à-dire aveugle à la seule chose
   * qu'elle existe pour voir.
   */
  readonly repereForce?: number
}

/** Ce qui traverse `page.evaluate` : sérialisable, donc plat. */
interface ArgumentsDetecteur {
  largeurViewport: number
  tolerance: number
  filtres: { scroller: boolean; invisible: boolean; hoverSafe: boolean; panzoom: boolean }
}

/**
 * Le corps évalué DANS la page. Auto-suffisant : aucune fermeture, aucun import (D2).
 *
 * ⚠️ Ne pas extraire `estScrollerReel` / `masqueParUnAncetre` / `depassement` au niveau
 * du module « pour la lisibilité » : Playwright ne sérialise que cette fonction-ci.
 */
function detecteurDansLaPage(a: ArgumentsDetecteur) {
  // Le repère arrive de Node, TOUJOURS. Aucune largeur n'est lue dans la page (D1/D6).
  const largeur = a.largeurViewport

  /** Les classes, lisibles aussi sur un nœud SVG (`className` y est un `SVGAnimatedString`). */
  const classesDe = (el: Element): string => Array.from(el.classList).join('.')

  /**
   * Dépassement BILATÉRAL (D5). Le côté gauche compte, et **un seul** nœud de la page
   * fixture l'exige réellement — la précision a son importance, elle a été corrigée en
   * revue adverse le 2026-09-04 :
   *
   *   - `div.popover-corps` : `left −14`, `right 106` ⇒ **invisible à droite**. C'est LUI,
   *     et lui seul, qu'un détecteur écrit à la va-vite exempterait sans le savoir.
   *   - `.container-hover-safe` : `left −16`, `right 406` ⇒ il déborde des **DEUX** côtés,
   *     de 16 px chacun (`margin: -16px` ⇒ largeur 390 + 32 = 422). Un détecteur unilatéral
   *     le verrait très bien. ⚠️ Corollaire à ne pas relire de travers : `cote` l'étiquette
   *     `'droite'`, parce que le départage est strict (`-left > right - largeur`, soit
   *     `16 > 16`, faux). Ce n'est pas une erreur, c'est le seul choix possible à égalité.
   *
   * Un seul cas suffit à rendre le terme `-r.left` nécessaire : sans lui, le popover
   * disparaît et le filtre E2 devient vert pour la mauvaise raison — donc inerte le jour
   * où un vrai débordement gauche apparaît. C'est ce que la page C mesure avec `.gauche`.
   * ⚠️ Le débordement VERTICAL n'est pas mesuré : une page défile verticalement, c'est son métier.
   */
  const depassementDe = (r: DOMRect): number => Math.max(r.right - largeur, -r.left, 0)

  /**
   * E1 — un ancêtre qui défile RÉELLEMENT à l'horizontale.
   * ⚠️ Exempte les DESCENDANTS d'un scroller, jamais le scroller lui-même : un conteneur
   * à défilement qui sort du viewport est un vrai défaut ; c'est son CONTENU qui a le droit
   * d'être plus large que lui.
   *
   * ⚠️ **ANGLE MORT ASSUMÉ ET NOMMÉ** (revue adverse, 2026-09-04) : E1 teste l'ASCENDANCE,
   * pas le CLIPPAGE. Un descendant en `position: fixed` — ou un `absolute` dont le bloc
   * conteneur est AU-DESSUS du scroller — n'est pas clippé par ce scroller et sort donc
   * réellement du viewport, mais il est exempté quand même. C'est un FAUX NÉGATIF, donc
   * muet, donc de la classe que tout ce fichier combat.
   * ⛔ Il n'est pas corrigé ICI, et c'est délibéré : le resserrer (comparer le rect de
   * l'élément à celui du scroller) change ce que le détecteur trouve sur les sept écrans, et
   * cette story ne pose AUCUNE assertion sur une route réelle (D10). Le faire à l'aveugle
   * serait faire le travail de la Phase 1 dans un commit de harnais. Aucune fixture ne
   * l'exerce aujourd'hui — c'est écrit ici pour que le prochain lecteur ne prenne pas le
   * silence pour une preuve. Consigné au travail différé.
   */
  const sousUnScrollerReel = (el: Element): boolean => {
    let p = el.parentElement
    // ⛔ **La remontée s'arrête AVANT `<body>` et `<html>`, et c'est la règle R6 elle-même.**
    // Un défilement horizontal AU NIVEAU DU DOCUMENT n'est pas une région de défilement
    // légitime : c'est LE défaut que tout l'Epic 28 mesure. Sans cette borne, il suffirait
    // qu'un `body { overflow-x: auto }` apparaisse pour que E1 exempte **la page entière** —
    // le détecteur resterait vert partout, sans un mot.
    // ⚠️ Ce n'est pas un cas d'école : « mettre `overflow-x: auto` sur le body » est le
    // mauvais correctif le PLUS TENTANT de la Phase 1, et il désactiverait le gardien censé
    // le refuser. `globals.css` pose aujourd'hui `overflow-x: hidden` sur `body` — ce qui
    // rend la borne inerte à cet instant, et c'est précisément pourquoi elle doit être
    // écrite maintenant plutôt que découverte après. Verrou : page fixture D.
    // ⚠️ La borne est écrite sur `tagName`, JAMAIS sur `document.documentElement` : la
    // garde statique d'AC2 (rideau R2) interdit cet objet dans TOUT le fichier, y compris
    // en comparaison d'identité, et elle a raison de le faire — un alias d'une ligne
    // (`const de = document.documentElement`) rouvrirait le repère faux qu'elle ferme.
    // Poser la valve `overflow-repere-exempt:` ici aurait appris au prochain lecteur que la
    // valve sert à faire taire du code correct : c'est le reproche que la garde se fait à
    // elle-même sur son rideau R3. Même borne, sans l'objet interdit.
    while (p && p.tagName !== 'BODY' && p.tagName !== 'HTML') {
      const ox = getComputedStyle(p).overflowX
      if ((ox === 'auto' || ox === 'scroll') && p.scrollWidth > p.clientWidth) return true
      p = p.parentElement
    }
    return false
  }

  /**
   * E2 — l'élément ou l'un de ses ancêtres est invisible.
   * ⚠️ Remonte les ancêtres, et ce n'est pas une commodité : l'opacité calculée NE S'HÉRITE
   * PAS. `getComputedStyle(enfant).opacity` vaut `'1'` sous un parent à `opacity: 0`. Un
   * filtre écrit sur le seul élément laisserait passer les 3 faux positifs par carte de
   * fiche relevés par 28-0.3.
   */
  const masqueParUnAncetre = (el: Element): boolean => {
    let p: Element | null = el
    while (p) {
      const s = getComputedStyle(p)
      if (s.opacity === '0' || s.visibility === 'hidden' || s.display === 'none') return true
      p = p.parentElement
    }
    return false
  }

  /**
   * E3 — `.container-hover-safe` (fait M5), sur l'élément qui PORTE la classe, LUI SEUL.
   * La règle CSS pose `padding: 16px; margin: -16px` : la boîte déborde de 16 px, son
   * contenu revient exactement à sa position d'origine. Exempter le sous-arbre masquerait
   * un vrai débordement de l'INTÉRIEUR d'une card.
   * ⛔ C'est la seule exemption par nom de classe que R6 autorise — et c'est une RÈGLE CSS,
   * pas un nom de composant. Aucune exemption par `data-testid`, par sélecteur de graphique
   * ni par liste de classes Tailwind.
   */
  const estHoverSafe = (el: Element): boolean => el.classList.contains('container-hover-safe')

  /**
   * E4 — un ancêtre est un VIEWPORT PAN/ZOOM déclaré (story 28-1.2).
   *
   * ⚠️ **Le discriminant n'est pas « ça clippe », c'est « le visiteur peut déplacer la
   * fenêtre ».** La différence porte : le `<main>` des deux accueils est `overflow-hidden`
   * (fait M4). Un filtre écrit sur le clippage exempterait donc les deux accueils, la fiche
   * et tout le reste — le détecteur serait vert PARTOUT, et en silence. C'est la panne
   * exacte que R6 existe pour interdire.
   *
   * Ce qu'il traite, mesuré sur la Couronne de `/especes` le 2026-09-05 — un **double
   * clip**, et un rectangle qui ment :
   *   1. les labels de frange sont posés HORS de la boîte du `<svg>` par construction
   *      (décision 26-11ter, `overflow="visible"` assumé et verrouillé par un test) ;
   *   2. le viewport pan/zoom les CLIPPE (`overflow-hidden`) — clip nommé légitime dans
   *      cette même décision : « c'est la fenêtre de pan/zoom, elle doit couper » ;
   *   3. `getBoundingClientRect()` **ignore le clippage**, donc le détecteur mesurait un
   *      rectangle qui sort du repère alors qu'AUCUN pixel n'est peint hors du cadre et
   *      que le document ne défile pas. Le visiteur glisse le doigt et le label vient :
   *      c'est un scroller par TRANSFORMATION, que R6 exempte déjà structurellement — E1
   *      ne pouvait simplement pas le voir, puisqu'il teste `overflowX ∈ {auto, scroll}`.
   *
   * ⛔ **L'ancre est un ATTRIBUT DE CONTRAT, jamais une classe Tailwind ni une signature CSS
   * devinée.** `data-panzoom-viewport` est émis par le seul `PanZoomViewport.tsx`, et une
   * garde statique (`src/components/dashboards/__tests__/panzoomViewportContrat.test.ts`)
   * rend tout second émetteur BRUYANT. C'est ce qui le distingue de ce que R6 bannit : un
   * identifiant qu'un refactoring renomme en silence. L'option « détecter un ancêtre
   * `overflow:hidden` dont un enfant porte une transform non identitaire » a été écartée —
   * elle est fausse dans les deux sens sans faire de bruit (une animation d'entrée pose une
   * transform le temps de sa durée ; un futur viewport changeant de `transform-origin`
   * sortirait du filtre sans qu'aucun test ne rougisse).
   *
   * ⚠️ Exempte les DESCENDANTS, jamais le porteur — décalque exact de la règle d'E1, et pour
   * la même raison : un viewport qui sort de la page EST un vrai défaut, sur les cinq
   * représentations zoomables. Départ à `el.parentElement`, verrou : page fixture E.
   *
   * ⛔ **PÉRIMÈTRE RÉEL DE L'EXEMPTION — plus large que la story qui l'a posée**, relevé en
   * revue adverse le 2026-09-05 et écrit ici parce que c'est le seul endroit où il sera relu.
   * E4 est ACTIF PAR DÉFAUT (`panzoom: f.panzoom ?? true`), donc sur **toute** surface mesurée
   * par G1, présente et à venir. Or `PanZoomViewport` n'est pas monté que par la Couronne de
   * `/especes` : il l'est par les **5 représentations zoomables** (`ZOOMABLE_REPRESENTATION_IDS`)
   * ET par `TreeTaxonomique` (`src/components/dashboards/TreeTaxonomique.tsx`), qui est une stat
   * de la **fiche territoire** (`ZoneDashboards`) et de la **comparaison** (`ComparisonStatsGrid`).
   * ⇒ Les stories 28-2.x / 28-3.x, qui mesureront ces deux surfaces avec la même garde, ne
   * verront **jamais** un débordement né SOUS l'un de ces viewports. C'est correct par contrat
   * (le contenu y est atteignable au doigt) et c'est **exactement** ce qui le rend silencieux :
   * une future garde verte sur la fiche territoire ne prouve rien sur l'intérieur de l'arbre
   * taxonomique. Item `28-1.2-E` du travail différé.
   *
   * ⚠️ **ANGLE MORT HÉRITÉ D'E1, nommé plutôt que tu** : le filtre teste l'ASCENDANCE, pas
   * le CLIPPAGE. Un descendant en `position: fixed` — ou un `absolute` dont le bloc conteneur
   * est au-dessus du viewport — n'est pas clippé par lui, sort donc réellement du viewport,
   * et se trouve exempté quand même. Faux négatif, donc muet. Déjà consigné au travail différé
   * par 28-0.2 pour E1 : ce n'est pas une découverte neuve, et le remède est le même (comparer
   * le rect de l'élément à celui du viewport), à faire pour les deux filtres à la fois.
   */
  const sousUnViewportPanZoom = (el: Element): boolean => {
    let p = el.parentElement
    // Même borne que E1, écrite sur `tagName` : la garde statique interdit `documentElement`
    // dans tout ce fichier, y compris en comparaison d'identité.
    while (p && p.tagName !== 'BODY' && p.tagName !== 'HTML') {
      if (p.hasAttribute('data-panzoom-viewport')) return true
      p = p.parentElement
    }
    return false
  }

  // ⚠️ **DEUX angles morts de la collecte, nommés en revue adverse (2026-09-04).**
  // 1. `<body>` n'est jamais candidat : une page dont le `body` porte un `min-width` plus
  //    large que le viewport, SANS qu'aucun descendant ne déborde, rend 0 coupable. Le cas
  //    est étroit (un enfant en flux hérite de la largeur du parent et déborde donc avec
  //    lui, ce que la page fixture D mesure) mais il n'est pas vide.
  // 2. La mesure est relative au DÉFILEMENT COURANT (`getBoundingClientRect`). Aucune
  //    remise à zéro n'est faite : sur une page déjà défilée latéralement, `left`/`right`
  //    sont décalés. C'est acceptable ici parce que chaque consommateur mesure juste après
  //    le chargement — mais une story qui INTERAGIT avant de mesurer doit le savoir.
  const bruts: Element[] = []
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    const r = el.getBoundingClientRect()
    // Un nœud de dimension nulle ne déborde de rien (et `<script>`/`<style>` en sont).
    if (r.width === 0 && r.height === 0) continue
    if (depassementDe(r) <= a.tolerance) continue
    if (a.filtres.scroller && sousUnScrollerReel(el)) continue
    if (a.filtres.invisible && masqueParUnAncetre(el)) continue
    if (a.filtres.hoverSafe && estHoverSafe(el)) continue
    if (a.filtres.panzoom && sousUnViewportPanZoom(el)) continue
    bruts.push(el)
  }

  // Filtre feuille (D4) : ne garder que le nœud le plus profond de chaque branche.
  const feuilles = bruts.filter(e => !bruts.some(o => o !== e && e.contains(o)))

  return feuilles.map(el => {
    const r = el.getBoundingClientRect()
    const d = depassementDe(r)
    // Le chemin, de `<main>` (ou `<body>` en repli) jusqu'à l'élément — chaque maillon
    // annoté de SON dépassement. `<main>` existe sur les 6 surfaces visiteur (fait F6) ;
    // le repli borne l'ascendance sur une page de service, jamais une boucle infinie.
    const chemin: { balise: string; classes: string; depassement: number }[] = []
    let n: Element | null = el
    while (n) {
      const rn = n.getBoundingClientRect()
      chemin.unshift({
        balise: n.tagName.toLowerCase(),
        classes: classesDe(n),
        depassement: Math.round(depassementDe(rn) * 100) / 100,
      })
      if (n.tagName === 'MAIN' || n.tagName === 'BODY') break
      n = n.parentElement
    }
    return {
      balise: el.tagName.toLowerCase(),
      classes: classesDe(el),
      depassement: Math.round(d * 100) / 100,
      cote: (-r.left > r.right - largeur ? 'gauche' : 'droite') as 'gauche' | 'droite',
      rect: {
        left: Math.round(r.left * 100) / 100,
        right: Math.round(r.right * 100) / 100,
        width: Math.round(r.width * 100) / 100,
      },
      chemin,
    }
  })
}

/**
 * Tolérance de D5 : **strictement 1 px**, des deux côtés, jamais « au plus N ».
 *
 * ⚠️ **Ce que le seuil de 1 px achète, et ce qu'il coûterait de le monter** — la rédaction
 * d'origine tenait le raisonnement à l'envers, corrigé en revue adverse le 2026-09-04.
 * 1 px absorbe les arrondis sous-pixel du rendu : le cas mesuré de la card d'accueil à
 * **+0,8 px à 412** est donc tenu pour **CORRIGÉ**, et c'est voulu. Monter le seuil ne
 * ferait pas disparaître ce cas-là (il est déjà écarté) : il ferait disparaître les
 * dépassements **réels** juste au-dessus — le +1,2 px que la page C mesure, et dès 3 px
 * l'icône à +2,67 px de la page A, qui est le coupable que tout le fichier existe pour
 * nommer. C'est le seuil qui distingue « corrigé » de « presque », par le haut.
 */
export const TOLERANCE_PX = 1

/**
 * Collecte les éléments qui sortent du viewport de `page`.
 *
 * Rend des DONNÉES (D11) : le message d'échec est `formaterCoupables`, fonction pure à
 * part, testable sans navigateur — et parce que ce qui traverse `page.evaluate` doit être
 * sérialisable (ni `Element`, ni `DOMRect` d'origine, ni fonction).
 */
export async function collectOverflowers(
  page: Page,
  options: OptionsOverflow = {},
): Promise<Coupable[]> {
  const largeur = page.viewportSize()?.width
  if (largeur === undefined) {
    throw new Error(
      '[collectOverflowers] viewport non défini : le repère de D1 est la largeur DEMANDÉE ' +
        '(`page.viewportSize()`). Déclarer `test.use({ viewport })` ou exécuter dans le projet `mobile`.',
    )
  }
  const f = options.filtres ?? {}
  return page.evaluate(detecteurDansLaPage, {
    largeurViewport: options.repereForce ?? largeur,
    tolerance: TOLERANCE_PX,
    filtres: {
      scroller: f.scroller ?? true,
      invisible: f.invisible ?? true,
      hoverSafe: f.hoverSafe ?? true,
      panzoom: f.panzoom ?? true,
    },
  })
}

/** `div.rangee[+0.00] > div.card[+22.00] > path[+2.67]` — annoté, pas seulement listé (D4). */
function formaterChemin(chemin: readonly MaillonChemin[]): string {
  return chemin
    .map(m => `${m.balise}${m.classes ? `.${m.classes}` : ''}[+${m.depassement.toFixed(2)}]`)
    .join(' > ')
}

/**
 * Message d'échec lisible (AC7). Jamais `undefined`, jamais `[object Object]` : sur une
 * liste vide, rend une phrase explicite — un message vide se lirait comme un bug du helper.
 */
export function formaterCoupables(coupables: readonly Coupable[], contexte: string): string {
  if (coupables.length === 0) return `${contexte} : aucun coupable (0 débordement horizontal).`
  const lignes = coupables.map(c => {
    const tete = `${c.balise}${c.classes ? `.${c.classes}` : ''}`
    return (
      `  • ${tete} déborde de ${c.depassement.toFixed(2)} px par la ${c.cote} ` +
      `(left ${c.rect.left}, right ${c.rect.right}, width ${c.rect.width})\n` +
      `    ${formaterChemin(c.chemin)}`
    )
  })
  return (
    `${contexte} : ${coupables.length} débordement(s) horizontal(aux).\n` +
    `${lignes.join('\n')}\n` +
    `  ⚠️ Le coupable nommé est la FEUILLE ; la rangée responsable est le maillon du chemin ` +
    `dont le dépassement est le plus grand.`
  )
}
