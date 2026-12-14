// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État de la légende choroplèthe — **réducteur pur** (story
 * `backlog-choropleth-g1-legende-dit-vrai`, AC1 / D3).
 *
 * Module volontairement sans dépendance de rendu ni de store : il ne connaît que des
 * booléens et des nombres. La légende ne fait que **rendre** son résultat.
 *
 * ⚠️ **Le problème qu'il résout n'est pas un bug de rendu, c'est une CONFUSION.** Trois
 * causes produisaient exactement le même écran — seuil de zoom franchi, données absentes,
 * échec de chargement — et rien ne les distinguait à l'œil. Pire, la légende avait deux
 * défauts symétriques : quand elle parlait, elle affirmait ce qu'elle ne savait pas (des
 * seuils chiffrés justes au-dessus d'une carte fausse, parce qu'elle ignorait
 * `choroplethLoading`/`choroplethError`) ; quand elle se taisait, elle taisait ce qu'elle
 * savait (le **vrai zéro** — « ici, personne n'a rien observé » — rendu par un `return null`
 * indistinguable d'une analyse éteinte).
 *
 * ⚠️ **L'ordre de priorité vit ICI, jamais dans le rendu** (AC-NEG-2). Plusieurs de ces
 * conditions sont vraies en même temps en pratique ; les départager dans le JSX, c'est se
 * garantir que le prochain état ajouté le sera au mauvais rang, sans qu'aucun test ne le voie.
 *
 * ⚠️ `-g1` déclarait et calculait **six** états en n'en rendant que cinq pleinement (D3) :
 * `zoom-masked` n'avait que sa version simple. `-g2` a livré sa version actionnable (bouton
 * « Revenir au niveau de comparaison », contrôles `disabled`) et ajouté le **septième** état,
 * `opacity-masked`. Le pari de `-g1` — écrire le réducteur entier plutôt qu'à moitié — a
 * tenu : l'ajout de `-g2` est une ligne de priorité et un champ optionnel, pas une réécriture.
 */
import { CHOROPLETH_MAX_ZOOM, isChoroplethVisibleAt } from './choroplethConstants'

/**
 * Les six états mutuellement exclusifs de la légende.
 *
 * - `hidden` — rien à dire : analyse éteinte, ou peinture supprimée par la carte elle-même.
 * - `loading` — une requête est en vol : squelette, **jamais** de seuils chiffrés (AC2).
 * - `ready` — la carte peint : rampe + seuils, seul état qui a le droit de les montrer (AC5).
 * - `empty` — la requête a réussi et il n'y a rien : le **vrai zéro**, verbalisé (AC4).
 * - `error` — le chargement a échoué : bandeau + réessai (AC3).
 * - `zoom-masked` — au-delà du seuil produit, la comparaison n'a plus de sens (AC6).
 * - `opacity-masked` — le visiteur a mis l'opacité à 0 (story `-g2`, AC1). **C'est cet état
 *   qui rend le plancher 0 % tenable** : sans lui, une carte invisible redeviendrait
 *   indistinguable d'une analyse désactivée — l'argument même qui avait motivé le plancher
 *   50 % de `backlog-choropleth-c`. La frontière n'a pas disparu, elle a changé de porteur.
 */
export type ChoroplethLegendState =
  | 'hidden'
  | 'loading'
  | 'ready'
  | 'empty'
  | 'error'
  | 'zoom-masked'
  | 'opacity-masked'

export interface ChoroplethLegendInput {
  /** Le visiteur a-t-il une analyse allumée ? */
  enabled: boolean
  /** Une requête est-elle en vol ? */
  loading: boolean
  /** Message d'erreur du store (`choroplethError`), ou `null`. */
  error: string | null
  /**
   * Valeurs de l'analyse **active**, une par zone — `null` = aucune réponse reçue.
   *
   * ⚠️ Des **valeurs**, pas les lignes brutes : seul l'appelant connaît le registre des
   * analyses (`analyse.valeur`), et c'est précisément la leçon de
   * `backlog-choroplethe-analyses-generiques` — un réducteur qui rouvrirait un
   * `metric === 'obs' ? …` lirait la mauvaise colonne pour la troisième analyse, en
   * silence. Il lui suffit ici de savoir s'il existe au moins une valeur positive.
   */
  values: readonly number[] | null
  /**
   * Sortie de `nextZoomMasked` — un **booléen**, pas un zoom brut.
   *
   * ⚠️ L'hystérésis d'AC6b a une **mémoire** (sortie à `CHOROPLETH_MAX_ZOOM`, retour à
   * `CHOROPLETH_ZOOM_UNMASK`) : aucune fonction pure d'un seul zoom ne peut la décider.
   * Le champ porte donc l'état déjà résolu ; le nommer `zoom` en lui passant un booléen
   * aurait été le pire des deux mondes.
   */
  zoomMasked: boolean
  /**
   * Le visiteur a-t-il mis l'opacité à 0 ? (story `-g2`, AC1.)
   *
   * ⚠️ **Optionnel, et par défaut `false`** : les appelants de `-g1` ne le passaient pas, et
   * un défaut « masqué » ferait annoncer « analyse masquée » au-dessus de cartes peintes.
   *
   * ⚠️ Un **booléen**, pas l'opacité brute — comme `zoomMasked`, et pour une raison de même
   * famille : le seuil « à partir de quand une opacité masque » est une décision qui vit dans
   * `isOpacityMasked` (`choroplethOpacity.ts`), pas dans un `< 0.01` réécrit ici.
   */
  opacityMasked?: boolean
  /**
   * La carte a retiré le layer pour une raison **externe à l'analyse** — aujourd'hui : un
   * territoire est sélectionné (`selectedCommune` / `selectedZone`, garde de peinture de
   * `Map.tsx`).
   *
   * ⚠️ Sans cette entrée, AC5 est violé dans le cas le plus banal de l'application :
   * l'utilisateur clique une zone, le layer disparaît, et la légende continue de décrire
   * une rampe que plus rien n'applique — exactement la capture « légende peuplée + carte
   * grise » qui a motivé la story.
   */
  paintSuppressed: boolean
}

/**
 * Décide **ce que la légende a le droit de dire**, dans cet ordre et pas un autre.
 *
 * Justification de chaque précédence (elles ont toutes coûté quelque chose) :
 *  1. `enabled` d'abord — une analyse éteinte ne commente pas le zoom d'une couche que le
 *     visiteur a lui-même coupée.
 *  2. `paintSuppressed` ensuite — plus rien n'est peint, et pour une raison qui n'est PAS le
 *     zoom : se taire, jamais décrire une rampe morte ni en imputer la disparition au zoom.
 *
 *     ⚠️ **Ce rang est le fruit d'une revue, il ne se permute pas.** `zoomMasked` était
 *     évalué en premier ; or sélectionner un territoire déclenche `zoomToCommune`, qui cadre
 *     à `maxZoom: 14` — au-delà de `CHOROPLETH_MAX_ZOOM` (11). Le clic le plus banal de
 *     l'application produisait donc « Choroplèthe masqué à ce niveau de zoom » alors que la
 *     cause réelle est la **sélection**, et dézoomer — la seule action que ce bandeau
 *     suggère — ne ramenait rien. Un message actionnable qui désigne la mauvaise cause est
 *     pire que le silence : c'est le mensonge que la story existe pour supprimer, déplacé.
 *
 *  3. `zoomMasked`, **avant** `loading`/`error`/`empty` (AC-NEG-2) : parmi les états de
 *     DONNÉES, c'est le seul message actionnable. Réessayer ne répare rien tant qu'on est
 *     au-delà du seuil. AC-NEG-2 arbitre entre le zoom et les états de données ; il n'a
 *     jamais arbitré entre le zoom et une peinture supprimée pour une autre raison.
 *
 *  4. `opacityMasked`, **juste sous le zoom** (story `-g2`, AC-NEG-2). Deux règles, et il
 *     faut les deux :
 *     - **sous le zoom**, parce qu'entre les deux causes actionnables le zoom est la plus
 *       actionnable : remonter le curseur d'opacité au-delà du seuil ne peint toujours rien,
 *       et le visiteur aurait réglé la mauvaise chose ;
 *     - **au-dessus des états de données**, pour la raison qui a placé le zoom là : réessayer
 *       ou lire des seuils ne montre rien tant que la peinture est à 0 %.
 *
 *  5. `loading` — « ça arrive » ne doit jamais pouvoir se lire « il n'y a rien » (AC2).
 *  6. **la donnée reçue l'emporte sur une erreur résiduelle** — voir ci-dessous.
 */
export function resolveChoroplethLegendState({
  enabled,
  loading,
  error,
  values,
  zoomMasked,
  opacityMasked = false,
  paintSuppressed,
}: ChoroplethLegendInput): ChoroplethLegendState {
  if (!enabled) return 'hidden'
  if (paintSuppressed) return 'hidden'
  if (zoomMasked) return 'zoom-masked'
  if (opacityMasked) return 'opacity-masked'
  if (loading) return 'loading'

  // Rien reçu : c'est l'erreur qui tranche, sinon une requête est sur le point de partir
  // (fenêtre entre l'activation et le premier tick de l'effet de fetch). « Il n'y a rien »
  // serait faux, et c'est le mensonge que la story existe pour supprimer.
  if (values === null) return error ? 'error' : 'loading'

  // ⚠️ **La donnée reçue l'emporte sur `error`** — et ce n'est pas une commodité.
  // Le fetch filtré posait le vrai zéro DANS `choroplethError` (« Aucune observation de
  // « Amphibiens » sur ce territoire ») : un réducteur qui lirait l'erreur en premier
  // rebaptiserait en PANNE un résultat légitime, c'est-à-dire referait la confusion.
  // Cette story coupe aussi la cause à la source (`useChoroplethData`), mais la règle
  // reste le filet : tout fetch en échec passe d'abord par `setChoroplethData(null)`,
  // donc lire la donnée d'abord ne masque **aucune** panne réelle.
  // ⚠️ `Number.isFinite` en plus de `> 0` — MÊME garde que la carte (`Map.tsx`, layer
  // choroplèthe). Une analyse déployée avant son SQL sert des lignes sans sa colonne :
  // `analyse.valeur(row)` vaut alors `undefined`, et `undefined > 0` suffirait déjà à
  // renvoyer `empty`. La garde explicite ne change pas le verdict, elle empêche qu'un
  // futur `values` de `NaN` (ou une comparaison réécrite en `!(v <= 0)`) le fasse basculer
  // en `ready` — c'est-à-dire décrire des seuils au-dessus d'une carte que la carte, elle,
  // peint au gris d'absence.
  if (!values.some((v) => Number.isFinite(v) && v > 0)) return 'empty'

  return 'ready'
}

/**
 * Zoom auquel le bandeau de masquage se **retire**. Strictement sous le seuil de sortie :
 * c'est l'écart qui EST l'hystérésis.
 *
 * ⚠️ Dérivé de `CHOROPLETH_MAX_ZOOM`, jamais recopié — même discipline que
 * `CHOROPLETH_FIT_MAX_ZOOM` (D5 de `-f`). Un littéral `10.8` ici survivrait à tout
 * déplacement futur du seuil produit, en silence.
 */
export const CHOROPLETH_ZOOM_UNMASK = CHOROPLETH_MAX_ZOOM - 0.2

/**
 * Hystérésis du masquage par le zoom (AC6b) — **fonction pure de (état précédent, zoom)**.
 *
 * Sortie à `CHOROPLETH_MAX_ZOOM` (frontière **fermée**, cf. `isChoroplethVisibleAt` : le
 * layer n'est déjà plus rendu à ce zoom), retour à `CHOROPLETH_ZOOM_UNMASK`. Entre les deux,
 * l'état ne dépend que de son passé.
 *
 * ⚠️ Sans cette zone morte, un tremblement de trackpad autour du seuil fait **clignoter** le
 * bandeau : on remplacerait un écran muet par un écran qui bégaie. C'est pourquoi l'AC6b
 * reste dans `-g1` et n'est pas différé avec le reste du confort de manipulation.
 *
 * ⚠️ La garde `Number.isFinite` n'est pas décorative : MapLibre expose `getZoom()` pendant
 * des transitions, et un `NaN` rendrait les deux comparaisons fausses — l'état basculerait
 * alors à `false` (démasqué) au lieu de rester stable, c'est-à-dire ferait exactement le
 * clignotement que la fonction existe pour empêcher.
 */
export function nextZoomMasked(previous: boolean, zoom: number): boolean {
  if (!Number.isFinite(zoom)) return previous
  if (!isChoroplethVisibleAt(zoom)) return true
  if (zoom <= CHOROPLETH_ZOOM_UNMASK) return false
  return previous
}
