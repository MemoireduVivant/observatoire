// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pages fixtures de l'auto-test du détecteur (story 28-0.2, T3).
 *
 * Elles ne sont PAS des maquettes décoratives : chaque nœud y existe pour qu'un filtre
 * précis ait quelque chose à exempter, et les deux pièges de calibrage de F9 y sont
 * reproduits **exprès** — sans eux, l'auto-test est vert et deux filtres sur trois n'ont
 * jamais été exercés. C'est le seul piège de la story qui ne fait AUCUN bruit.
 *
 * ⚠️ Chaque page porte son propre `<meta name="viewport">` (D8) : mesuré le 2026-09-04,
 * sous `isMobile: true` et SANS cette balise, Chromium pose un viewport de mise en page de
 * **980 px** et met la page à l'échelle — toute la géométrie serait fausse, et une rangée
 * de 396 px ne déborderait de rien. Les pages RÉELLES n'ont pas ce problème : Next injecte
 * la balise par défaut et `src/app/layout.tsx` ne l'écrase pas (fait F7).
 */

/** La règle de `src/styles/globals.css:587`, recopiée VERBATIM — c'est elle qui déborde. */
const CSS_HOVER_SAFE = `.container-hover-safe { padding: 16px; margin: -16px; overflow: visible; }`

const ENTETE = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; font: 12px system-ui, sans-serif; }
  ${CSS_HOVER_SAFE}
</style></head><body>`

const PIED = `</body></html>`

/**
 * **Page A — clippée.** Reproduit la rangée KPI de l'accueil territoire sous le
 * `<main class="overflow-hidden">` des deux accueils (faits M4 et M15).
 *
 * Un seul VRAI coupable : la feuille `path` à **+2,67**, sous une card à **+22,00** — le
 * chemin annoté de D4 est ce qui permet de lire « la rangée est le défaut, l'icône est le
 * symptôme ». Plus **trois faux positifs**, un par filtre :
 *
 *   - `div.piste` à **+326** — contenu d'un scroller légitime ⇒ E1 ;
 *   - `div.popover` à **+14 PAR LA GAUCHE**, et son enfant ⇒ E2 ;
 *   - `div.container-hover-safe` à **+16** ⇒ E3.
 *
 * ⚠️ **Piège de calibrage 1 (F9)** : `.container-hover-safe` est placé dans un bloc PLEINE
 * LARGEUR. Dans un conteneur qui a lui-même 16 px de padding, sa marge négative le ramène
 * exactement à la bordure — il ne déborde de rien, et l'AC qui mesure E3 devient tautologique.
 *
 * ⚠️ **Piège de calibrage 2 (F9)** : le popover sort RÉELLEMENT, par un `left: -30px` sur une
 * ancre étroite décalée de 16 px. À `right: 0` dans un conteneur normal il reste dans le
 * viewport, et E2 est vert pour rien. Son `opacity: 0` est porté par l'ANCRE, jamais par le
 * popover : l'opacité calculée ne s'hérite pas, donc c'est le seul montage qui prouve que E2
 * doit remonter les ancêtres.
 */
export const PAGE_A_CLIPPEE = `${ENTETE}
<main style="width:390px; overflow:hidden">

  <!-- 1 · La rangée KPI. Seul VRAI coupable de la page. -->
  <div class="rangee" style="width:390px; height:44px; position:relative">
    <div class="card" style="position:absolute; left:0; top:0; width:412px; height:44px; background:#eee">
      <button class="lib" style="position:absolute; left:379px; top:0; width:20px; height:20px; padding:0; border:0">
        <svg style="position:absolute; left:5.67px; top:0" width="8" height="8" viewBox="0 0 8 8" aria-hidden="true">
          <path d="M0 0 H8 V8 H0 Z" fill="#333"></path>
        </svg>
      </button>
    </div>
  </div>

  <!-- 2 · E1 — un scroller RÉEL. Sa piste a le droit d'être plus large que lui. -->
  <div style="width:390px; overflow-x:auto">
    <div class="piste" style="width:716px; height:20px; background:#ddd"></div>
  </div>

  <!-- 3 · E3 — la classe qui déborde de 16 px par construction, dans un bloc PLEINE LARGEUR. -->
  <div style="width:390px">
    <div class="container-hover-safe" style="height:20px; background:#dfd"></div>
  </div>

  <!-- 4 · E2 — un popover invisible, sorti PAR LA GAUCHE, sous une ancre à opacity 0. -->
  <div style="width:390px; height:20px; position:relative">
    <div class="ancre" style="position:absolute; left:16px; top:0; width:24px; height:20px; opacity:0">
      <div class="popover" style="position:absolute; left:-30px; top:0; width:120px; height:20px; background:#fdd">
        <div class="popover-corps" style="width:120px; height:20px"></div>
      </div>
    </div>
  </div>

</main>${PIED}`

/**
 * **Page B — non clippée.** Reproduit l'en-tête de carte de la fiche espèce : les 9 px de M15,
 * sans aucun ancêtre qui clippe.
 *
 * C'est la page qui piège `window.innerWidth` : le document y est plus large que le viewport,
 * et sous `isMobile` Chromium élargit `innerWidth` au document. Mesuré à **399** pour un
 * viewport de **390** ⇒ un détecteur qui prendrait `innerWidth` pour repère rendrait **0
 * coupable** là où il y en a **1**.
 */
export const PAGE_B_NON_CLIPPEE = `${ENTETE}
<main style="width:390px">
  <div class="entete" style="width:390px; height:40px; position:relative">
    <div class="actions" style="position:absolute; left:339px; top:0; width:60px; height:40px">
      <button style="width:60px; height:40px; padding:0; border:0">…</button>
    </div>
  </div>
</main>${PIED}`

/**
 * **Page C — les trois seuils de la tolérance (D5).** Trois frères, aucun imbriqué : le filtre
 * feuille ne masque donc aucun d'eux, et ce que le détecteur rend est exactement ce que la
 * tolérance décide.
 *
 *   - `.tolere` sort de **+0,8** ⇒ sous la tolérance, ce n'est PAS un coupable ;
 *   - `.droite` sort de **+1,2** ⇒ coupable ;
 *   - `.gauche` sort de **+1,2 par la gauche** ⇒ coupable, et c'est le côté qu'un détecteur
 *     écrit à la va-vite oublie (les deux faux positifs de la page A sortent par la gauche).
 */
export const PAGE_C_TOLERANCE = `${ENTETE}
<main style="width:390px">
  <div class="tolere" style="position:absolute; left:0;     top:0;  width:390.8px; height:10px"></div>
  <div class="droite" style="position:absolute; left:0;     top:20px; width:391.2px; height:10px"></div>
  <div class="gauche" style="position:absolute; left:-1.2px; top:40px; width:10px;    height:10px"></div>
</main>${PIED}`

/**
 * **Page D — le défilement horizontal AU NIVEAU DU DOCUMENT n'est pas une exemption.**
 *
 * `body` y porte `overflow-x: auto` et déborde réellement. Si E1 remontait jusqu'au `<body>`,
 * il y trouverait un « scroller réel » (`scrollWidth > clientWidth`) et exempterait **tout
 * descendant de la page**, c'est-à-dire tout : le détecteur serait vert partout, en silence.
 *
 * ⚠️ Le mauvais correctif le plus tentant de la Phase 1 est précisément « poser
 * `overflow-x: auto` sur le body ». Il ne corrige rien (la page défile latéralement, ce que R6
 * appelle le défaut) et il désactiverait le gardien censé le refuser. `globals.css` pose
 * aujourd'hui `overflow-x: hidden` : la borne est donc **inerte à cet instant**, et c'est la
 * raison pour laquelle elle doit être verrouillée maintenant plutôt que découverte après.
 */
export const PAGE_D_SCROLL_DOCUMENT = `${ENTETE}
<style>body { overflow-x: auto; }</style>
<div class="large" style="width:520px; height:30px; background:#eee"></div>
${PIED}`

/**
 * **Page E — le viewport pan/zoom (story 28-1.2, filtre E4).**
 *
 * Reproduit la chaîne de rendu de la Couronne de `/especes`, mesurée le 2026-09-05 :
 * un conteneur `overflow: hidden` qui porte `data-panzoom-viewport`, un calque enfant
 * déplacé par une `transform` (`transform-origin: 0 0`), et un label de frange posé
 * **hors** de la boîte visible. `getBoundingClientRect()` IGNORE le clippage : le label
 * mesure donc un rectangle qui sort du repère alors qu'aucun pixel n'est peint hors du
 * cadre et que le document ne défile pas. Le visiteur, lui, glisse le doigt et le label
 * vient — c'est un scroller par transformation, que R6 exempte structurellement.
 *
 * ── Pourquoi une page à part, et pas une section de la page A ────────────────
 * La page A est calibrée au nœud près, et ses deux assertions de compte (« 1 coupable
 * avec les filtres, 4 sans aucun ») sont sa seule protection contre le décalibrage. Y
 * ajouter deux nœuds ferait bouger les deux chiffres au moment même où l'on ajoute un
 * filtre : on ne saurait plus lequel des deux changements les explique. Ici les comptes
 * ne mesurent QUE E4.
 *
 * Trois nœuds, et chacun répond à une question différente :
 *
 *   - `div.temoin` — déborde de 40 px et ne vit sous AUCUN viewport ⇒ **coupable dans
 *     les deux régimes**. Sans lui, « 1 coupable au lieu de 2 » se lirait aussi bien
 *     comme « E4 a tout éteint » : le témoin est ce qui distingue un filtre d'un
 *     interrupteur général.
 *   - `div.frange` — sort de **236 px** DEPUIS L'INTÉRIEUR d'un viewport bien placé
 *     ⇒ exemptée par E4, et **elle seule** revient quand on coupe le filtre (le calque
 *     qui la porte déborde aussi, mais le filtre feuille l'élimine : le compte augmente
 *     donc exactement de 1, jamais de 2).
 *   - `div.viewport-egare` — un viewport dont le **propre** rectangle sort de 50 px
 *     ⇒ **coupable malgré les quatre filtres** (D5). Il est laissé VIDE exprès : un
 *     descendant qui déborderait le masquerait par le filtre feuille, et l'assertion
 *     d'AC4 deviendrait verte pour la mauvaise raison.
 *
 * ⛔ Si `div.viewport-egare` cessait d'être compté, E4 ne serait plus un filtre mais un
 * interrupteur : les cinq représentations zoomables pourraient sortir de la page sans
 * que rien ne rougisse.
 */
export const PAGE_E_PANZOOM = `${ENTETE}
<main style="width:390px; overflow:hidden">

  <!-- 1 · TÉMOIN — un vrai débordement, hors de tout viewport. Coupable dans les deux régimes. -->
  <div class="temoin" style="width:430px; height:20px; background:#eee"></div>

  <!-- 2 · Un viewport BIEN PLACÉ (left 16, right 374) dont le contenu clippé sort du repère.
           Le calque porte la transform et l'origine de la Couronne ; la frange court dehors. -->
  <div style="width:390px; height:120px; padding:0 16px">
    <div data-panzoom-viewport="" class="viewport-cadre"
         style="position:relative; width:358px; height:120px; overflow:hidden; background:#f6f6f6">
      <div class="calque"
           style="width:600px; height:120px; transform:translate(40px, 0px) scale(1); transform-origin:0 0">
        <div class="frange" style="margin-left:420px; width:150px; height:16px; background:#dcd"></div>
      </div>
    </div>
  </div>

  <!-- 3 · Un viewport ÉGARÉ (left 80, width 360 ⇒ right 440) : c'est LUI qui déborde, pas son
           contenu. Il reste coupable, et c'est ce qui empêche E4 d'être un interrupteur (D5). -->
  <div style="width:390px; height:60px; position:relative">
    <div data-panzoom-viewport="" class="viewport-egare"
         style="position:absolute; left:80px; top:0; width:360px; height:60px; overflow:hidden; background:#eef"></div>
  </div>

</main>${PIED}`
