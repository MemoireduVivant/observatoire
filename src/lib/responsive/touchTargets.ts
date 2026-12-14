// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V2, D8) — **le vocabulaire des cibles tactiles, nommé UNE FOIS.**
 *
 * Avant cette story le dépôt n'avait **aucune** infrastructure : ni token, ni constante
 * partagée, ni `@media (pointer: coarse)`. La seule constante nommée était **locale**
 * (`HAUTEUR_LIGNE` dans `BlocRepartitionLr.tsx`), et six motifs « 44 px » vivaient en
 * littéraux dispersés, dont trois seulement produisaient réellement une cible 44 × 44.
 *
 * ⛔ **Pourquoi une constante TypeScript et pas un token CSS ni une règle globale.** Le dépôt
 * exprime ses tailles en classes Tailwind ; une seconde vérité en CSS serait désynchronisable,
 * et `globals.css` a déjà montré ce que cela coûte (les six classes surchargeantes de F6, qui
 * battent silencieusement un utilitaire selon le bloc de couche où elles vivent).
 *
 * ⛔ **Et pas `@media (pointer: coarse)` non plus** : le dépôt n'en a aucune occurrence, deux
 * items différés l'appellent déjà et sont explicitement regroupés en une story dédiée. En
 * introduire la première ici ouvrirait un **troisième canal de décision** à côté des trois
 * gabarits de R1 et de la doctrine « la réponse est le viewport, pas l'appareil ».
 *
 * ## ⚠️ Exception datée du 2026-10-07 : le GESTE, pour ce qui dépend du survol (R-1)
 *
 * La doctrine « la réponse est le viewport, pas l'appareil » a UNE exception, arbitrée en
 * R-1 : **ce qui dépend du survol se décide par le geste**,
 * lu au `pointerdown` (`src/lib/responsive/geste.ts`), jamais par la largeur ni par une media
 * query. Une tour à la souris sous 1024 garde son popover au survol ; un doigt reçoit le calque
 * à toute largeur. ⛔ Le geste ne décide jamais d'une mise en page (R-2 : la largeur décide), et
 * `(pointer: coarse)` reste refusé : il lit l'appareil, pas le geste.
 *
 * Deux usages à ce jour, un seul lecteur : l'entonnoir des stats (calque au doigt, story
 * backlog-smartphone-8) et l'ÉTIQUETTE TACTILE des graphiques (story backlog-smartphone-10,
 * `useEtiquetteTactile`) : au doigt, le premier toucher montre la valeur, le filtre attend son
 * bouton ; à la souris, le clic filtre comme avant, à toute largeur.
 *
 * ## Les deux cibles, et pourquoi il y en a DEUX
 *
 * WCAG distingue deux situations, et les confondre produit deux fautes opposées :
 *
 * - **{@link CIBLE_TACTILE_ISOLEE} — 44 × 44** (WCAG 2.5.5, AAA). Un contrôle qui vit seul :
 *   une croix de fermeture, un chevron de carrousel, un lien d'action. C'est le cas par défaut.
 * - **{@link CIBLE_TACTILE_GROUPEE} — 24 × 24** (WCAG 2.5.8, AA, exception « inline / groupe »).
 *   Un contrôle **membre d'une rangée dense** dont les voisins immédiats font la même chose :
 *   les puces d'un carrousel. ⚠️ Leur imposer 44 ne les rendrait pas plus atteignables : à cinq
 *   puces et plus la rangée déborderait de l'écran, et le remède recréerait le défaut que la
 *   Phase 1 vient de fermer. La règle n'est pas « plus gros vaut mieux », c'est « atteignable ».
 *
 * ## ⚠️ Deux exceptions DÉJÀ ARBITRÉES, que cette story ne touche pas
 *
 * Elles appartiennent à la seconde catégorie et leurs tests **sont l'expression exécutable de
 * l'exception**, pas des dettes :
 *
 * - `PiluleStatutCarte` (44 × 24) — 44 px de HAUT couvrirait la card entière (68 px) et
 *   volerait au bouton de sélection les clics du titre. Verrous : `PiluleStatutCarte.test.tsx`,
 *   qui interdit `min-h-11` **et** `h-11` (sous-chaîne : attrape aussi `sm:h-11`), plus un
 *   second test fermant la voie de contournement par `absolute` — « le même bug par l'autre
 *   porte ».
 * - `AxeSwitch` (36 px) — WCAG 2.5.5 « cédé sciemment » : deux pastilles à 44 imposeraient au
 *   bandeau un plancher de 88 px. Verrous : `AxeSwitch.test.tsx`.
 *
 * ⛔ **Ne pas les « harmoniser »** en leur appliquant les constantes ci-dessous : les deux
 * suites de tests rougiraient, et elles ont raison.
 */

/**
 * **44 × 44** — tout contrôle **isolé** (WCAG 2.5.5, AAA).
 *
 * ⚠️ `min-w-*` / `min-h-*` et non `w-*` / `h-*` : la cible est un **plancher**, jamais une
 * taille imposée. Un bouton qui porte déjà son propre contenu (un libellé, une icône plus un
 * texte) doit pouvoir grandir ; le figer le tronquerait.
 *
 * ⚠️ À composer avec `inline-flex items-center justify-center` au site d'usage quand le
 * contrôle n'a qu'une icône : sans centrage, le plancher agrandit la boîte et laisse l'icône
 * collée dans un coin — la cible est atteinte, et le rendu est faux.
 */
export const CIBLE_TACTILE_ISOLEE = 'min-w-11 min-h-11'

/**
 * **24 × 24** — un contrôle membre d'une **rangée dense** de contrôles équivalents
 * (WCAG 2.5.8, AA, exception « inline / groupe »).
 *
 * ⛔ Réservé aux rangées où la contrainte de 44 déborderait l'écran. Dans le doute, prendre
 * {@link CIBLE_TACTILE_ISOLEE} : l'exception se justifie, la règle non.
 */
export const CIBLE_TACTILE_GROUPEE = 'min-w-6 min-h-6'

/**
 * **44 × 44 SANS grossir la boîte visuelle** — pour un contrôle logé dans un contenant plus
 * petit que la cible : une croix dans un champ de saisie, une croix dans une pilule de filtre.
 *
 * ⛔ **Pourquoi cette troisième forme existe, et ce qu'elle répare.** La première livraison de
 * 28-1.6 appliquait {@link CIBLE_TACTILE_ISOLEE} partout, y compris dans ces deux contenants.
 * Le plancher est un `min-height` : il ne déplace pas le glyphe, il **gonfle la boîte**, et
 * la boîte pousse son contenant. Trois revues indépendantes ont mesuré la même conséquence :
 *
 * - `TypeaheadShell` — le champ fait 38 px de haut (`py-2 text-sm`) et réserve `pr-9` (36 px)
 *   à droite. Une croix de 44 px ancrée à `right-2` occupe **52 px** : elle dépasse le champ
 *   de 3 px en haut et en bas, et **recouvre 16 px de la zone de saisie**. Le symptôme n'est
 *   pas esthétique : un appui pour placer le curseur en fin de saisie **efface la recherche**.
 * - `ChoroplethTaxoSearch` — la pilule du filtre actif est un `inline-flex` sans hauteur
 *   propre : elle prend celle de son plus haut enfant. La croix la faisait passer de **26 à
 *   52 px**, dans la sidebar visiteur, sur la surface même que la Phase 1 vient de désencombrer.
 *
 * ⇒ La zone tactile est portée par un **pseudo-élément centré** : elle appartient au bouton
 * (donc elle reçoit les appuis), et elle ne participe pas au flux (donc elle ne pousse rien).
 *
 * ⚠️ **Deux conditions d'emploi, sans lesquelles la cible est un mensonge.** (1) Aucun
 * ancêtre `overflow-hidden` entre le contrôle et la zone : le pseudo-élément serait rogné.
 * (2) ⛔ **`boundingBox()` d'un test E2E mesure la boîte VISUELLE, pas le pseudo-élément** :
 * un cliquet qui exigerait 44 px sur un contrôle portant cette classe rougirait à tort. Se
 * mesure au doigt, ou par `elementFromPoint` sur les coins de la zone.
 *
 * ⛔ **Ne pas en faire le cas par défaut** : une zone tactile invisible qui déborde de son
 * contrôle peut recouvrir un voisin cliquable. Elle se justifie quand le contenant est
 * structurellement plus petit que la cible, pas pour éviter de revoir une mise en page.
 */
export const CIBLE_TACTILE_ETENDUE =
  "relative after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"

/**
 * **La même cible étendue, pour un contrôle DÉJÀ positionné `absolute`** : la croix logée dans
 * un champ de saisie (`TypeaheadShell`).
 *
 * ⛔ **Pourquoi {@link CIBLE_TACTILE_ETENDUE} ne convient pas ici.** Elle commence par
 * `relative`, et deux utilitaires `position` sur un même élément ne s'additionnent pas :
 * Tailwind émet `relative` après `absolute`, le second gagne. La croix rentrait dans le flux
 * sous le champ, le conteneur grandissait et la loupe (`top-1/2`) descendait avec lui
 * (constaté le 2026-09-30, story `backlog-typeahead-croix-relative`).
 *
 * Un élément `absolute` est déjà le bloc conteneur de son `::after` : le `relative` n'a rien
 * à apporter, il suffit de l'ôter. Garde : `ciblesTactiles.garde.test.ts` refuse tout site
 * qui cumule la forme `relative` avec `absolute`, `fixed` ou `sticky`.
 */
export const CIBLE_TACTILE_ETENDUE_ABSOLUE =
  "after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-['']"
